import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import ffmpegPath from "ffmpeg-static";
import {
  CLAUDE_MODELS,
  claudeAuthStatus,
  claudeEnv,
  DEFAULT_CLAUDE_MODEL,
  DEFAULT_EFFORT,
  isEffortLevel,
  modelLabel,
  openClaudeLogin,
  resolveClaudeCommand,
} from "./claude-cli";
import { buildSkillInstruction } from "./skill-prompt";
import { researchReferences } from "./skill-research";
import { prepareVerifyWorkspace, type VerifyWorkspace } from "./skill-verify";
import { parseStyleSkillSpec, type AnalysisMode, type StyleSkillSpec } from "./style-skill";
import { errorMessage } from "./errors";

export type SkillJobState = {
  id: string;
  status: "analyzing" | "success" | "error";
  mode?: AnalysisMode;
  /** Şu anki adım (ör. "kareler çıkarılıyor"); arayüzde gösterilir. */
  stage?: string | null;
  error: string | null;
  skill: StyleSkillSpec | null;
  modelName: string | null;
  startedAt: string;
  finishedAt: string | null;
};

const VIDEO_EXTENSIONS = new Set([".mp4", ".webm", ".mov", ".mkv"]);
const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp"]);
const MAX_VIDEOS = 8;
const MAX_IMAGES = 12;
const MAX_BYTES = 150 * 1024 * 1024;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

let activeJobId: string | null = null;

function jobDirectory(id: string): string {
  return path.join(process.cwd(), "tmp", "skill-jobs", id);
}

function isJobId(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}

export async function readSkillJob(id: string): Promise<SkillJobState | null> {
  if (!isJobId(id)) return null;
  try {
    const raw = await fs.readFile(path.join(jobDirectory(id), "status.json"), "utf8");
    return JSON.parse(raw) as SkillJobState;
  } catch {
    return null;
  }
}

async function writeSkillJob(job: SkillJobState): Promise<void> {
  const directory = jobDirectory(job.id);
  await fs.mkdir(directory, { recursive: true });
  await fs.writeFile(path.join(directory, "status.json"), JSON.stringify(job, null, 2), "utf8");
}

export async function claudeAuthReady(force = false): Promise<{ ready: boolean; email: string | null; plan: string | null; error: string | null }> {
  const auth = await claudeAuthStatus(force);
  return { ready: auth.ready, email: auth.email, plan: auth.plan, error: auth.error };
}

export async function loginClaude(): Promise<{ opened: boolean; message: string }> {
  return openClaudeLogin();
}

export function skillsDirectory(): string {
  return path.join(process.cwd(), "data", "generated-skills");
}

export async function listGeneratedSkills(): Promise<StyleSkillSpec[]> {
  const directory = skillsDirectory();
  await fs.mkdir(directory, { recursive: true });
  const entries = await fs.readdir(directory);
  const skills: StyleSkillSpec[] = [];
  for (const entry of entries) {
    if (!entry.endsWith(".json")) continue;
    try {
      const raw = JSON.parse(await fs.readFile(path.join(directory, entry), "utf8")) as Record<string, unknown>;
      const guide = await fs
        .readFile(path.join(directory, entry.replace(/\.json$/, ".md")), "utf8")
        .catch(() => null);
      const parsed = parseStyleSkillSpec(guide ? { ...raw, guide } : raw);
      if (parsed) skills.push(parsed);
    } catch {
      continue;
    }
  }
  return skills.sort((a, b) => a.name.localeCompare(b.name, "tr"));
}

function slugify(name: string): string {
  const base = name
    .toLocaleLowerCase("tr")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  return base || "stil";
}

function videoDuration(binary: string, videoPath: string): Promise<number> {
  return new Promise((resolve) => {
    const child = spawn(binary, ["-hide_banner", "-i", videoPath], { windowsHide: true });
    let stderr = "";
    child.stderr?.on("data", (chunk: Buffer | string) => {
      stderr += chunk.toString();
    });
    child.on("error", () => resolve(0));
    child.on("close", () => {
      const match = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
      resolve(match ? Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]) : 0);
    });
  });
}

export async function extractFrames(videoPath: string, outputDirectory: string, count: number): Promise<string[]> {
  const binary = ffmpegPath;
  if (!binary) throw new Error("ffmpeg bulunamadı.");
  await fs.mkdir(outputDirectory, { recursive: true });
  const pattern = path.join(outputDirectory, "frame-%02d.jpg");
  const duration = await videoDuration(binary, videoPath);
  const rate = duration > 0 ? count / duration : 1;
  await new Promise<void>((resolve, reject) => {
    const child = spawn(
      binary,
      ["-y", "-i", videoPath, "-vf", `fps=${rate},scale=480:-2`, "-frames:v", String(count), pattern],
      { windowsHide: true },
    );
    let stderr = "";
    child.stderr?.on("data", (chunk: Buffer | string) => {
      stderr += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(stderr.trim().split(/\r?\n/).slice(-4).join("\n") || "Kare çıkarılamadı."));
    });
  });
  const files = (await fs.readdir(outputDirectory))
    .filter((name) => name.endsWith(".jpg"))
    .sort()
    .map((name) => path.join(outputDirectory, name));
  if (files.length === 0) throw new Error("Videodan kare alınamadı.");
  return files;
}

export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fenced?.[1] ?? text;
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("Model JSON döndürmedi.");
  return JSON.parse(raw.slice(start, end + 1)) as unknown;
}

async function writeSkillFiles(spec: StyleSkillSpec): Promise<void> {
  const directory = skillsDirectory();
  const componentDirectory = path.join(process.cwd(), "remotion", "skills", "generated");
  await fs.mkdir(directory, { recursive: true });
  await fs.mkdir(componentDirectory, { recursive: true });
  const { guide, ...rest } = spec;
  await fs.writeFile(path.join(directory, `${spec.id}.json`), JSON.stringify(rest, null, 2), "utf8");
  if (guide) await fs.writeFile(path.join(directory, `${spec.id}.md`), guide, "utf8");
  const component = `import spec from "../../../data/generated-skills/${spec.id}.json";
import type { StyleSkillSpec } from "../../../lib/style-skill";
import { StyleSkill } from "../StyleSkill";

const styleSpec = spec as StyleSkillSpec;

export const GeneratedStyleSkill: React.FC = () => {
  return <StyleSkill spec={styleSpec} />;
};
`;
  await fs.writeFile(path.join(componentDirectory, `${spec.id}.tsx`), component, "utf8");
}

/** Skill kılavuzunun yanında saklanan kareler; video ajanı render sırasında bunlara bakar. */
async function storeKeyFrames(id: string, frames: string[]): Promise<string[]> {
  const directory = path.join(skillsDirectory(), id);
  await fs.rm(directory, { recursive: true, force: true });
  await fs.mkdir(directory, { recursive: true });
  const names: string[] = [];
  for (const [index, frame] of frames.entries()) {
    const extension = path.extname(frame).toLowerCase() === ".png" ? ".png" : ".jpg";
    const name = `frame-${String(index + 1).padStart(2, "0")}${extension}`;
    await fs.copyFile(frame, path.join(directory, name));
    names.push(name);
  }
  return names;
}

async function setStage(id: string, stage: string): Promise<void> {
  const current = await readSkillJob(id);
  if (current?.status === "analyzing") await writeSkillJob({ ...current, stage });
}

type AgentResult = { status?: string; result?: string | null; error?: string | null; model?: { id: string } | null };

async function runSkillAgent(directory: string, input: Record<string, unknown>): Promise<AgentResult> {
  const inputPath = path.join(directory, "agent-input.json");
  const outputPath = path.join(directory, "agent-output.json");
  await fs.writeFile(inputPath, JSON.stringify(input), "utf8");
  const exit = await runAgentProcess(inputPath, outputPath);
  const output = (await fs
    .readFile(outputPath, "utf8")
    .then((raw) => JSON.parse(raw) as AgentResult)
    .catch(() => null)) ?? { status: "error", error: null };
  if (!output.result || output.status !== "finished") {
    throw new Error(output.error || (exit.code === 3221225477 ? "Model süreci çöktü. Analizi tekrar başlat." : "Analiz tamamlanamadı."));
  }
  return output;
}

async function analyze(id: string, options: SkillJobOptions): Promise<void> {
  const { prompt, strict, mode } = options;
  const directory = jobDirectory(id);
  const detailed = mode === "detailed";
  const listFiles = async (folder: string, extensions: Set<string>) =>
    (await fs.readdir(path.join(directory, folder)).catch(() => [] as string[]))
      .filter((name) => extensions.has(path.extname(name).toLowerCase()))
      .sort()
      .map((name) => path.join(directory, folder, name));
  const videos = await listFiles("videos", VIDEO_EXTENSIONS);
  const images = await listFiles("images", IMAGE_EXTENSIONS);

  const research = await researchReferences({
    videos,
    images,
    directory: path.join(directory, "research"),
    mode,
    onStage: (stage) => void setStage(id, stage),
  });

  let verify: VerifyWorkspace | null = null;
  if (detailed && research.references[0]) {
    await setStage(id, "Deneme için çalışma alanı hazırlanıyor");
    verify = await prepareVerifyWorkspace(research.references[0], directory);
  }

  await setStage(
    id,
    verify
      ? "Claude kılavuzu yazıyor, deneme üretip referansla karşılaştırıyor (uzun sürebilir)"
      : "Claude kareleri inceleyip kılavuzu yazıyor",
  );
  const instruction = buildSkillInstruction({ research, workDirectory: directory, prompt, strict, detailed, verify });
  await fs.writeFile(path.join(directory, "INSTRUCTION.md"), instruction, "utf8");
  const output = await runSkillAgent(directory, {
    instruction,
    claude: resolveClaudeCommand(),
    model: options.model,
    effort: options.effort,
    cwd: directory,
    tools: detailed ? ["Read", "Glob", "Grep", "Bash", "Write", "Edit"] : ["Read", "Glob", "Grep", "Bash"],
    maxTurns: detailed ? 300 : 150,
  });

  const modelName = modelLabel(output.model?.id);
  await setStage(id, "Skill kaydediliyor");
  const drafted = extractJson(output.result ?? "") as { name?: string; guide?: unknown; analysis?: unknown };
  const guide =
    typeof drafted.guide === "string" && drafted.guide.trim()
      ? drafted.guide
      : typeof drafted.analysis === "string"
        ? drafted.analysis
        : "";
  const skillId = `${slugify(options.name)}-${id.slice(0, 8)}`;
  const frames = await storeKeyFrames(skillId, research.keyFrames);
  const parsed = parseStyleSkillSpec({
    ...drafted,
    guide,
    strict,
    name: options.name,
    id: skillId,
    frames,
    analysisMode: mode,
    verification: verify ? (drafted as { verification?: unknown }).verification : undefined,
  });
  if (!parsed) throw new Error("Model geçersiz bir skill döndürdü.");
  if (strict && !parsed.guide) throw new Error("Model bağlayıcı kılavuz yazmadı. Analizi tekrar başlat.");
  await writeSkillFiles(parsed);
  const current = await readSkillJob(id);
  if (!current) return;
  await writeSkillJob({
    ...current,
    status: "success",
    stage: null,
    skill: parsed,
    modelName: modelName ?? current.modelName,
    error: null,
    finishedAt: new Date().toISOString(),
  });
  if (activeJobId === id) activeJobId = null;
}

export function runAgentProcess(inputPath: string, outputPath: string): Promise<{ code: number | null }> {
  const script = path.join(process.cwd(), "scripts", "run-skill-agent.mjs");
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, inputPath, outputPath], {
      cwd: process.cwd(),
      env: claudeEnv(),
      windowsHide: true,
    });
    child.stderr?.on("data", (chunk: Buffer) => {
      process.stderr.write(chunk);
    });
    child.on("error", reject);
    child.on("close", (code) => resolve({ code }));
  });
}

export type SkillJobOptions = {
  name: string;
  prompt: string;
  strict: boolean;
  mode: AnalysisMode;
  model: string;
  effort: string;
};

async function saveUploads(files: File[], directory: string, allowed: Set<string>, maxBytes: number, label: string): Promise<void> {
  if (files.length === 0) return;
  await fs.mkdir(directory, { recursive: true });
  for (const [index, file] of files.entries()) {
    const extension = path.extname(file.name).toLowerCase();
    if (!allowed.has(extension)) throw new Error(`Desteklenmeyen dosya: ${file.name}`);
    if (file.size > maxBytes) throw new Error(`${label} ${Math.round(maxBytes / 1024 / 1024)} MB sınırını aşıyor: ${file.name}`);
    await fs.writeFile(path.join(directory, `${String(index + 1).padStart(2, "0")}${extension}`), Buffer.from(await file.arrayBuffer()));
  }
}

export async function startSkillJob(input: {
  videos: File[];
  images: File[];
  prompt: string;
  name: string;
  strict: boolean;
  mode: AnalysisMode;
  model?: string | null;
  effort?: string | null;
}): Promise<SkillJobState> {
  const auth = await claudeAuthReady();
  const name = input.name.trim().slice(0, 60);
  const detailed = input.mode === "detailed";
  // Ekran görüntüsü ve model seçimi detaylı analize özeldir.
  const images = detailed ? input.images : [];
  if (!auth.ready) {
    throw new Error(auth.error ?? "Claude Code hazır değil. Önce \"Claude ile bağlan\" butonunu kullan.");
  }
  if (!name) throw new Error("Skill adı gerekli.");
  if (input.videos.length === 0 && images.length === 0) {
    throw new Error(detailed ? "En az bir video ya da ekran görüntüsü yükle." : "En az bir video yükle.");
  }
  if (input.videos.length > MAX_VIDEOS) throw new Error(`En fazla ${MAX_VIDEOS} video yüklenebilir.`);
  if (images.length > MAX_IMAGES) throw new Error(`En fazla ${MAX_IMAGES} ekran görüntüsü yüklenebilir.`);
  if (activeJobId) {
    const current = await readSkillJob(activeJobId);
    if (current?.status === "analyzing") throw new Error("Başka bir analiz sürüyor.");
    activeJobId = null;
  }

  const model = detailed && input.model && CLAUDE_MODELS.some((item) => item.id === input.model) ? input.model : DEFAULT_CLAUDE_MODEL;
  const effort = detailed && isEffortLevel(input.effort) ? input.effort : DEFAULT_EFFORT;

  const id = randomUUID();
  await saveUploads(input.videos, path.join(jobDirectory(id), "videos"), VIDEO_EXTENSIONS, MAX_BYTES, "Video");
  await saveUploads(images, path.join(jobDirectory(id), "images"), IMAGE_EXTENSIONS, MAX_IMAGE_BYTES, "Görsel");

  const job: SkillJobState = {
    id,
    status: "analyzing",
    mode: input.mode,
    stage: "Dosyalar hazırlanıyor",
    error: null,
    skill: null,
    modelName: modelLabel(model),
    startedAt: new Date().toISOString(),
    finishedAt: null,
  };
  await writeSkillJob(job);
  activeJobId = id;

  void analyze(id, { name, prompt: input.prompt, strict: input.strict, mode: input.mode, model, effort }).catch(async (error: unknown) => {
    const message = errorMessage(error, "Analiz başarısız.");
    const current = await readSkillJob(id);
    if (!current || current.status !== "analyzing") return;
    await writeSkillJob({ ...current, status: "error", stage: null, error: message, finishedAt: new Date().toISOString() });
    if (activeJobId === id) activeJobId = null;
  });

  return job;
}

