import { errorMessage } from "@/lib/errors";
import { readSkillJob, startSkillJob } from "@/lib/skill-author";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const files = (form: FormData, field: string) => form.getAll(field).filter((item): item is File => item instanceof File);
const text = (form: FormData, field: string) => String(form.get(field) ?? "");

// Form alanları: name, prompt, strict, mode (standard | detailed), model, effort, videos[], images[]
export async function POST(request: Request) {
  try {
    const form = await request.formData();
    const job = await startSkillJob({
      videos: files(form, "videos"),
      images: files(form, "images"),
      prompt: text(form, "prompt"),
      name: text(form, "name"),
      strict: form.get("strict") !== "false",
      mode: form.get("mode") === "detailed" ? "detailed" : "standard",
      model: text(form, "model") || null,
      effort: text(form, "effort") || null,
    });
    return Response.json(job);
  } catch (error) {
    const message = errorMessage(error, "Analiz başlatılamadı.");
    const status = message.includes("sürüyor") ? 409 : 400;
    return Response.json({ error: message }, { status });
  }
}

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id");
  if (!id) return Response.json({ error: "İş kimliği gerekli." }, { status: 400 });
  const job = await readSkillJob(id);
  if (!job) return Response.json({ error: "İş bulunamadı." }, { status: 404 });
  return Response.json(job);
}
