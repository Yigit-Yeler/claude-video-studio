import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import ffmpegPath from "ffmpeg-static";
import type { ReferenceResearch } from "./skill-research";

/**
 * Detaylı analizin deneme çalışma alanı: referans videonun kısa bir kesiti, üzerindeki yazı ve grafikler
 * okunmayacak kadar bulanıklaştırılıp arka plan yapılır. Ajan bu arka planın üstüne, yazdığı kılavuza göre
 * aynı tarzı Remotion ile kurar, kareleri render edip aynı anlardaki gerçek referans kareleriyle karşılaştırır.
 */

export type VerifyWorkspace = {
  directory: string;
  seconds: number;
  fps: number;
  frames: number;
  hasWords: boolean;
};

const WIDTH = 1080;
const HEIGHT = 1920;
const FPS = 30;
const MAX_SECONDS = 6;

function ffmpeg(args: string[]): Promise<void> {
  const binary = ffmpegPath;
  if (!binary) return Promise.reject(new Error("ffmpeg bulunamadı."));
  return new Promise((resolve, reject) => {
    const child = spawn(binary, ["-hide_banner", "-loglevel", "error", "-y", ...args], { windowsHide: true });
    let stderr = "";
    child.stderr?.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(stderr.trim().slice(-400) || "ffmpeg başarısız."))));
  });
}

const COVER = `scale=${WIDTH}:${HEIGHT}:force_original_aspect_ratio=increase,crop=${WIDTH}:${HEIGHT},fps=${FPS}`;

const ROOT = (frames: number) => `import React from "react";
import { Composition } from "remotion";
import { Video } from "./Video";

// Boyut, fps ve süre sabittir; değiştirme.
export const Root: React.FC = () => (
  <Composition id="Main" component={Video} durationInFrames={${frames}} fps={${FPS}} width={${WIDTH}} height={${HEIGHT}} />
);
`;

const PLACEHOLDER = `import React from "react";
import { AbsoluteFill, OffthreadVideo, staticFile } from "remotion";

// Arka plan: referansın bulanıklaştırılmış kesiti. Tarzı bunun üstüne kur.
export const Video: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: "black" }}>
    <OffthreadVideo src={staticFile("background.mp4")} muted style={{ width: "100%", height: "100%", objectFit: "cover" }} />
  </AbsoluteFill>
);
`;

const TSCONFIG = {
  compilerOptions: {
    target: "ES2022",
    lib: ["dom", "dom.iterable", "esnext"],
    module: "esnext",
    moduleResolution: "bundler",
    jsx: "react-jsx",
    strict: true,
    skipLibCheck: true,
    noEmit: true,
    resolveJsonModule: true,
    esModuleInterop: true,
    types: [],
  },
  include: ["src"],
};

/** Konuşmanın başladığı yerden (yoksa baştan) en fazla 6 saniyelik kesit. */
function chooseSegment(reference: ReferenceResearch): { start: number; seconds: number } {
  const duration = reference.probe.durationInSeconds;
  const start = Math.max(0, Math.min((reference.wordStats?.firstWordAt ?? 0) - 0.3, duration - 2));
  return { start: Number(start.toFixed(2)), seconds: Number(Math.min(MAX_SECONDS, duration - start).toFixed(2)) };
}

async function writeSegmentWords(reference: ReferenceResearch, start: number, seconds: number, output: string): Promise<boolean> {
  if (!reference.transcript) return false;
  try {
    const raw = JSON.parse(await fs.readFile(reference.transcript, "utf8")) as { words?: { word: string; start: number; end: number }[] };
    const words = (raw.words ?? [])
      .filter((word) => word.end > start && word.start < start + seconds)
      .map((word) => ({
        word: word.word.trim(),
        start: Number(Math.max(0, word.start - start).toFixed(3)),
        end: Number(Math.min(seconds, word.end - start).toFixed(3)),
      }));
    await fs.writeFile(output, JSON.stringify({ note: "Zamanlar bu kesitin başına göredir (sn).", words }, null, 2), "utf8");
    return words.length > 0;
  } catch {
    return false;
  }
}

export async function prepareVerifyWorkspace(reference: ReferenceResearch, root: string): Promise<VerifyWorkspace> {
  const directory = path.join(root, "verify");
  const publicDir = path.join(directory, "public");
  await fs.mkdir(path.join(directory, "src"), { recursive: true });
  await fs.mkdir(path.join(directory, "out"), { recursive: true });
  await fs.mkdir(publicDir, { recursive: true });

  const { start, seconds } = chooseSegment(reference);
  const segment = ["-ss", String(start), "-t", String(seconds), "-i", reference.video, "-an"];
  // Karşılaştırma için gerçek kesit ve üzerindeki her şey okunmayacak kadar bulanık arka plan.
  await ffmpeg([...segment, "-vf", COVER, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", path.join(publicDir, "reference.mp4")]);
  await ffmpeg([...segment, "-vf", `${COVER},boxblur=40:3,eq=saturation=0.9`, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "24", path.join(publicDir, "background.mp4")]);
  const hasWords = await writeSegmentWords(reference, start, seconds, path.join(directory, "words.json"));

  const frames = Math.max(1, Math.floor(seconds * FPS));
  const job = { entry: "src/index.ts", compositionId: "Main", publicDir: "public", output: "out/test.mp4", crf: 23, width: WIDTH, height: HEIGHT, fps: FPS, durationInFrames: frames };
  await fs.writeFile(path.join(directory, "job.json"), JSON.stringify(job, null, 2), "utf8");
  await fs.writeFile(path.join(directory, "tsconfig.json"), JSON.stringify(TSCONFIG, null, 2), "utf8");
  await fs.writeFile(path.join(directory, "src", "index.ts"), `import { registerRoot } from "remotion";\nimport { Root } from "./Root";\n\nregisterRoot(Root);\n`, "utf8");
  await fs.writeFile(path.join(directory, "src", "Root.tsx"), ROOT(frames), "utf8");
  await fs.writeFile(path.join(directory, "src", "Video.tsx"), PLACEHOLDER, "utf8");

  return { directory, seconds, fps: FPS, frames, hasWords };
}
