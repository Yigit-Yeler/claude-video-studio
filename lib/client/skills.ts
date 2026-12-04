import type { AnalysisMode, StyleSkillSpec } from "@/lib/style-skill";
import { api, sleep } from "./api";

export type SkillJob = {
  id: string;
  status: "analyzing" | "success" | "error";
  mode?: AnalysisMode;
  stage?: string | null;
  error: string | null;
  skill: StyleSkillSpec | null;
  modelName: string | null;
  startedAt: string;
};

export type SkillRequest = {
  name: string;
  prompt: string;
  strict: boolean;
  mode: AnalysisMode;
  videos: File[];
  /** Yalnızca detaylı analizde gönderilir. */
  images: File[];
  model: string | null;
  effort: string | null;
};

const POLL_INTERVAL_MS = 2000;

/** Referansları yükleyip analizi başlatır, bitene kadar bekler. Her durum yanıtında `onProgress` çağrılır. */
export async function generateSkill(request: SkillRequest, onProgress: (job: SkillJob) => void): Promise<SkillJob> {
  const detailed = request.mode === "detailed";
  const body = new FormData();
  body.set("name", request.name.trim());
  body.set("prompt", request.prompt);
  body.set("strict", String(request.strict));
  body.set("mode", request.mode);
  for (const video of request.videos) body.append("videos", video);
  if (detailed) {
    for (const image of request.images) body.append("images", image);
    if (request.model) body.set("model", request.model);
    if (request.effort) body.set("effort", request.effort);
  }
  const job = await api.post<SkillJob>("/api/skills/generate", body, "Analiz başlatılamadı.");
  onProgress(job);
  return waitForSkill(job.id, onProgress);
}

async function waitForSkill(id: string, onProgress: (job: SkillJob) => void): Promise<SkillJob> {
  for (;;) {
    await sleep(POLL_INTERVAL_MS);
    const job = await api.get<SkillJob>(`/api/skills/generate?id=${encodeURIComponent(id)}`, "Durum alınamadı.");
    onProgress(job);
    if (job.status === "success") return job;
    if (job.status === "error") throw new Error(job.error ?? "Analiz başarısız.");
  }
}
