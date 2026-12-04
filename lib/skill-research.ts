import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import ffmpegPath from "ffmpeg-static";
import type { AnalysisMode } from "./style-skill";
import { parseVtJson, runVt } from "./video-tools";

/**
 * Skill analizinden önce, model çalışmadan yapılan ölçümler: sahne kesmeleri, yüksek çözünürlüklü kareler,
 * animasyonları görmek için ardışık kare dizileri, baskın renkler, kelime zamanlı transkript ve ses ritmi.
 * Model bunları hazır bulur; tahmin etmek yerine ölçülmüş değerlerle kılavuz yazar.
 */

export type VideoProbe = { durationInSeconds: number; width: number | null; height: number | null; fps: number | null; hasAudio: boolean };

export type ReferenceResearch = {
  label: string;
  video: string;
  probe: VideoProbe;
  cuts: number[];
  overview: string[];
  cutFrames: string[];
  bursts: string[];
  colors: ColorStats;
  transcript: string | null;
  wordStats: WordStats | null;
  rhythm: string | null;
  notes: string[];
};

export type ImageResearch = { label: string; image: string; colors: ColorStats };

export type ResearchResult = {
  references: ReferenceResearch[];
  images: ImageResearch[];
  factsPath: string;
  /** Skill'le birlikte saklanacak temsilci kareler. */
  keyFrames: string[];
};

type ColorStats = { dominant: string[]; accents: string[] };
type WordStats = { words: number; wordsPerSecond: number; averageWordSeconds: number; firstWordAt: number; language: string | null };

type Budget = { overview: number; cuts: number; bursts: number };

const FRAME_WIDTH = 1080;
const BURST_FRAMES = 6;
const BURST_SECONDS = 0.6;
const KEY_FRAME_LIMIT = 8;

/** Mod ve video sayısına göre kare bütçesi: çok video yüklenince her birinden daha az kare alınır. */
function budgetFor(mode: AnalysisMode, videoCount: number): Budget {
  const n = Math.max(1, videoCount);
  const detailed = mode === "detailed";
  const share = (total: number, min: number, max: number) => Math.max(min, Math.min(max, Math.floor(total / n)));
  return {
    overview: share(detailed ? 56 : 32, 4, detailed ? 14 : 10),
    cuts: share(detailed ? 40 : 24, 2, detailed ? 10 : 6),
    bursts: n <= 2 ? (detailed ? 4 : 3) : n <= 4 ? 2 : 1,
  };
}

/** Eşit aralıklı n zaman (başı ve sonu biraz içeriden). */
function spread(duration: number, count: number): number[] {
  if (duration <= 0 || count <= 0) return [];
  return Array.from({ length: count }, (_, i) => Number((((i + 0.5) / count) * duration).toFixed(2)));
}

/** Listeden eşit aralıklı en fazla n öğe seçer. */
function pick<T>(items: T[], count: number): T[] {
  if (items.length <= count) return items;
  return Array.from({ length: count }, (_, i) => items[Math.floor((i * items.length) / count)]);
}

async function frameAt(video: string, directory: string, seconds: number[]): Promise<string[]> {
  if (seconds.length === 0) return [];
  const stdout = await runVt(["frames", video, directory, seconds.join(","), "--width", String(FRAME_WIDTH)]);
  return JSON.parse(stdout.slice(stdout.indexOf("["), stdout.lastIndexOf("]") + 1)) as string[];
}

// ---------------------------------------------------------------------------
// Renk ölçümü: küçültülmüş karelerin piksellerinden histogram.

function hex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((value) => Math.round(value).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

function saturationAndValue(r: number, g: number, b: number): { s: number; v: number } {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return { s: max === 0 ? 0 : (max - min) / max, v: max / 255 };
}

/** Pikselleri 16 seviyeli kovalara toplar; her kovanın ortalama rengini ve payını döndürür. */
function topColors(pixels: Buffer, filter: (r: number, g: number, b: number) => boolean, limit: number): string[] {
  const buckets = new Map<number, { r: number; g: number; b: number; count: number }>();
  let total = 0;
  for (let i = 0; i + 2 < pixels.length; i += 3) {
    const r = pixels[i];
    const g = pixels[i + 1];
    const b = pixels[i + 2];
    if (!filter(r, g, b)) continue;
    total += 1;
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const bucket = buckets.get(key) ?? { r: 0, g: 0, b: 0, count: 0 };
    bucket.r += r;
    bucket.g += g;
    bucket.b += b;
    bucket.count += 1;
    buckets.set(key, bucket);
  }
  if (total === 0) return [];
  return [...buckets.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, limit)
    .map((bucket) => `${hex(bucket.r / bucket.count, bucket.g / bucket.count, bucket.b / bucket.count)} (%${((bucket.count / total) * 100).toFixed(1)})`);
}

function rawPixels(input: string, isVideo: boolean): Promise<Buffer> {
  const binary = ffmpegPath;
  if (!binary) return Promise.reject(new Error("ffmpeg bulunamadı."));
  const filter = isVideo ? "fps=2,scale=96:-2" : "scale=192:-2";
  return new Promise((resolve, reject) => {
    const child = spawn(binary, ["-hide_banner", "-loglevel", "error", "-i", input, "-vf", filter, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], {
      windowsHide: true,
    });
    const chunks: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve(Buffer.concat(chunks)) : reject(new Error("Renkler ölçülemedi."))));
  });
}

async function measureColors(input: string, isVideo: boolean): Promise<ColorStats> {
  try {
    const pixels = await rawPixels(input, isVideo);
    return {
      dominant: topColors(pixels, () => true, 8),
      // Canlı ve parlak pikseller: altyazı vurgusu, grafik ve kart renkleri için adaylar.
      accents: topColors(
        pixels,
        (r, g, b) => {
          const { s, v } = saturationAndValue(r, g, b);
          return s > 0.45 && v > 0.45;
        },
        6,
      ),
    };
  } catch {
    return { dominant: [], accents: [] };
  }
}

// ---------------------------------------------------------------------------
// Ses: kelime zamanlı transkript ve ritim (Python yoksa atlanır).

async function transcribe(video: string, output: string): Promise<{ path: string; stats: WordStats } | null> {
  try {
    await runVt(["transcribe", video, output]);
    const raw = JSON.parse(await fs.readFile(output, "utf8")) as { language?: string; words?: { start: number; end: number }[] };
    const words = raw.words ?? [];
    if (words.length === 0) return { path: output, stats: { words: 0, wordsPerSecond: 0, averageWordSeconds: 0, firstWordAt: 0, language: raw.language ?? null } };
    const span = Math.max(0.1, words[words.length - 1].end - words[0].start);
    const average = words.reduce((sum, word) => sum + Math.max(0, word.end - word.start), 0) / words.length;
    return {
      path: output,
      stats: {
        words: words.length,
        wordsPerSecond: Number((words.length / span).toFixed(2)),
        averageWordSeconds: Number(average.toFixed(2)),
        firstWordAt: Number(words[0].start.toFixed(2)),
        language: raw.language ?? null,
      },
    };
  } catch {
    return null;
  }
}

async function rhythm(video: string, output: string): Promise<string | null> {
  try {
    await runVt(["beats", video, output]);
    return output;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------

async function researchVideo(video: string, label: string, directory: string, budget: Budget, onStage: (stage: string) => void): Promise<ReferenceResearch> {
  const notes: string[] = [];
  const probe = parseVtJson<VideoProbe>(await runVt(["probe", video]));
  const duration = probe.durationInSeconds;

  onStage(`${label}: sahne kesmeleri bulunuyor`);
  const cuts = await runVt(["scenes", video, "--threshold", "0.3"])
    .then((stdout) => parseVtJson<{ times: number[] }>(stdout).times)
    .catch(() => [] as number[]);

  onStage(`${label}: kareler çıkarılıyor`);
  const overview = await frameAt(video, path.join(directory, "overview"), spread(duration, budget.overview));
  // Her kesmenin hemen öncesi ve sonrası: geçişin nasıl yapıldığı görünür.
  const cutMoments = pick(cuts.filter((t) => t > 0.2 && t < duration - 0.2), budget.cuts);
  const cutFrames = await frameAt(
    video,
    path.join(directory, "cuts"),
    cutMoments.flatMap((t) => [Number(Math.max(0, t - 0.12).toFixed(2)), Number(Math.min(duration - 0.05, t + 0.15).toFixed(2))]),
  );

  onStage(`${label}: ses yazıya dökülüyor`);
  const transcript = probe.hasAudio ? await transcribe(video, path.join(directory, "transcript.json")) : null;
  if (probe.hasAudio && !transcript) notes.push("Transkript alınamadı (Python/faster-whisper kurulu değil olabilir); altyazı zamanlamasını karelerden çıkar.");
  if (!probe.hasAudio) notes.push("Videoda ses yok.");
  const rhythmPath = probe.hasAudio ? await rhythm(video, path.join(directory, "rhythm.json")) : null;

  // Ardışık kare dizileri: kesme anlarında ve ilk konuşmada, altyazı ve geçiş animasyonları görünür.
  onStage(`${label}: animasyon dizileri çıkarılıyor`);
  const burstStarts = [
    ...(transcript && transcript.stats.words > 0 ? [Math.max(0, transcript.stats.firstWordAt - 0.1)] : []),
    ...cutMoments.map((t) => Math.max(0, t - 0.2)),
    ...spread(duration, budget.bursts),
  ]
    .filter((t) => t + BURST_SECONDS <= duration)
    .slice(0, budget.bursts);
  const bursts: string[] = [];
  for (const [index, start] of burstStarts.entries()) {
    const output = path.join(directory, "bursts", `burst-${index + 1}.jpg`);
    await runVt(["grid", video, output, "--count", String(BURST_FRAMES), "--cols", "3", "--from", start.toFixed(2), "--to", (start + BURST_SECONDS).toFixed(2)])
      .then(() => bursts.push(output))
      .catch(() => undefined);
  }

  onStage(`${label}: renkler ölçülüyor`);
  const colors = await measureColors(video, true);

  return {
    label,
    video,
    probe,
    cuts,
    overview,
    cutFrames,
    bursts,
    colors,
    transcript: transcript?.path ?? null,
    wordStats: transcript?.stats ?? null,
    rhythm: rhythmPath,
    notes,
  };
}

function describeVideo(item: ReferenceResearch): string {
  const { probe, cuts, wordStats } = item;
  const shots = cuts.length + 1;
  const lines = [
    `## ${item.label}`,
    `- Süre ${probe.durationInSeconds.toFixed(2)} sn · ${probe.width ?? "?"}x${probe.height ?? "?"} · ${probe.fps ?? "?"} fps · ses: ${probe.hasAudio ? "var" : "yok"}`,
    `- Sahne kesmesi: ${cuts.length} (ortalama çekim süresi ${(probe.durationInSeconds / shots).toFixed(2)} sn). Zamanlar: ${cuts.slice(0, 60).join(", ") || "yok"}`,
    `- Baskın renkler (piksel payı): ${item.colors.dominant.join(", ") || "ölçülemedi"}`,
    `- Canlı vurgu rengi adayları: ${item.colors.accents.join(", ") || "yok"}`,
  ];
  if (wordStats) {
    lines.push(
      `- Konuşma: ${wordStats.words} kelime, saniyede ${wordStats.wordsPerSecond} kelime, ortalama kelime süresi ${wordStats.averageWordSeconds} sn, ilk kelime ${wordStats.firstWordAt} sn, dil ${wordStats.language ?? "?"}`,
    );
  }
  if (item.transcript) lines.push(`- Kelime zamanlı transkript: \`${item.transcript}\``);
  if (item.rhythm) lines.push(`- Ses ritmi (tempo, vuruşlar, güçlü vurgular): \`${item.rhythm}\``);
  lines.push(`- Genel kareler (eşit aralıklı, ${FRAME_WIDTH} px): ${item.overview.map((f) => `\`${f}\``).join(", ")}`);
  if (item.cutFrames.length) lines.push(`- Kesme öncesi/sonrası kare çiftleri: ${item.cutFrames.map((f) => `\`${f}\``).join(", ")}`);
  if (item.bursts.length) lines.push(`- Animasyon dizileri (${BURST_SECONDS} sn içinde ${BURST_FRAMES} ardışık kare, üzerinde zaman damgası): ${item.bursts.map((f) => `\`${f}\``).join(", ")}`);
  lines.push(...item.notes.map((note) => `- Not: ${note}`));
  return lines.join("\n");
}

/** Tüm referansları (video ve görsel) ölçer, `facts.md` yazar. */
export async function researchReferences(input: {
  videos: string[];
  images: string[];
  directory: string;
  mode: AnalysisMode;
  onStage: (stage: string) => void;
}): Promise<ResearchResult> {
  const { videos, images, directory, mode, onStage } = input;
  const budget = budgetFor(mode, videos.length);
  const references: ReferenceResearch[] = [];
  for (const [index, video] of videos.entries()) {
    const label = `Referans video ${index + 1}`;
    references.push(await researchVideo(video, label, path.join(directory, `video-${index + 1}`), budget, onStage));
  }

  const imageResults: ImageResearch[] = [];
  for (const [index, image] of images.entries()) {
    onStage(`Ekran görüntüsü ${index + 1}: renkler ölçülüyor`);
    imageResults.push({ label: `Ekran görüntüsü ${index + 1}`, image, colors: await measureColors(image, false) });
  }

  const facts = [
    "# Ölçülmüş referans bilgileri",
    "Bu değerler araçlarla ölçüldü; kılavuzda tahmin yerine bunları kullan.",
    "",
    ...references.map(describeVideo),
    ...imageResults.map((item) =>
      [`## ${item.label}`, `- Dosya: \`${item.image}\``, `- Baskın renkler: ${item.colors.dominant.join(", ") || "ölçülemedi"}`, `- Canlı vurgu adayları: ${item.colors.accents.join(", ") || "yok"}`].join("\n"),
    ),
  ].join("\n\n");
  const factsPath = path.join(directory, "facts.md");
  await fs.writeFile(factsPath, facts, "utf8");

  const keyFrames = [...pick(references.flatMap((item) => item.overview), KEY_FRAME_LIMIT - Math.min(2, images.length)), ...images.slice(0, 2)];
  return { references, images: imageResults, factsPath, keyFrames };
}
