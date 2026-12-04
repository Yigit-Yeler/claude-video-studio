import { spawn } from "node:child_process";
import path from "node:path";

/** `scripts/video-tools/vt.mjs` aracının yolu. Video ve skill ajanları da bu aracı kullanır. */
export const VT_PATH = path.join(process.cwd(), "scripts", "video-tools", "vt.mjs");

/** vt aracını çalıştırır ve standart çıktısını döndürür; hata olursa son satırlarıyla fırlatır. */
export function runVt(args: string[], cwd = process.cwd()): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [VT_PATH, ...args], { cwd, windowsHide: true });
    let stdout = "";
    let stderr = "";
    child.stdout?.on("data", (chunk: Buffer) => (stdout += chunk.toString()));
    child.stderr?.on("data", (chunk: Buffer) => (stderr = (stderr + chunk.toString()).slice(-4000)));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve(stdout);
      else reject(new Error(stderr.trim().split(/\r?\n/).slice(-6).join("\n") || `vt ${args[0]} başarısız.`));
    });
  });
}

/** vt'nin JSON yazan komutları için: çıktıdaki ilk JSON nesnesini ayrıştırır. */
export function parseVtJson<T>(stdout: string): T {
  const start = stdout.indexOf("{");
  const end = stdout.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("vt beklenen JSON'u döndürmedi.");
  return JSON.parse(stdout.slice(start, end + 1)) as T;
}
