// Stil skill analizi: Claude Code CLI'ını (`claude -p`) çalıştırır ve son yanıtı bir dosyaya yazar.
// Abonelik girişini kullanır, API anahtarı istemez.
// Girdi: { instruction, claude, model, effort, tools, cwd, maxTurns }
import { spawn } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const inputPath = process.argv[2];
const outputPath = process.argv[3];

if (!inputPath || !outputPath) {
  console.error("Kullanım: node scripts/run-skill-agent.mjs <girdi> <çıktı>");
  process.exit(1);
}

const input = JSON.parse(await readFile(path.resolve(inputPath), "utf8"));
const cli = input.claude ?? { command: "claude", shell: process.platform === "win32" };
const tools = Array.isArray(input.tools) && input.tools.length ? input.tools : ["Read"];
const cwd = input.cwd ? path.resolve(input.cwd) : process.cwd();

// Hafif mod: kullanıcının MCP sunucuları ve slash komutları yüklenmez, yalnızca istenen araçlar açılır.
// Eski Claude Code sürümleri bu bayrakları tanımazsa bayraksız yeniden denenir.
const LEAN_FLAGS = ["--strict-mcp-config", "--disable-slash-commands", "--tools", tools.join(",")];

function buildArgs(lean) {
  const args = [
    "-p",
    "--output-format",
    "json",
    "--permission-mode",
    "bypassPermissions",
    "--allowedTools",
    tools.join(","),
    "--disallowedTools",
    "AskUserQuestion",
    "--max-turns",
    String(input.maxTurns ?? 120),
  ];
  if (input.model && input.model !== "default") args.push("--model", input.model);
  if (input.effort && input.effort !== "auto") args.push("--effort", input.effort);
  if (lean) args.push(...LEAN_FLAGS);
  return args;
}

function runClaude(lean) {
  return new Promise((resolve) => {
    console.error(`agent: Claude Code başlatılıyor (araçlar: ${tools.join(", ")})`);
    const child = spawn(cli.command, buildArgs(lean), {
      cwd,
      env: process.env,
      shell: cli.shell,
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk.toString()));
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
      process.stderr.write(chunk);
    });
    child.stdin.on("error", () => undefined);
    child.stdin.end(String(input.instruction));
    child.on("error", (error) => resolve({ code: -1, stdout, stderr: `Claude Code başlatılamadı: ${error.message}` }));
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

function parse(stdout) {
  try {
    return JSON.parse(stdout.slice(stdout.indexOf("{"), stdout.lastIndexOf("}") + 1));
  } catch {
    return null;
  }
}

let run = await runClaude(true);
if (!parse(run.stdout) && /unknown option|unrecognized|invalid (option|value)|--tools|--strict-mcp-config|--disable-slash-commands/i.test(run.stderr)) {
  console.error("agent: hafif mod desteklenmiyor, normal modda yeniden deneniyor");
  run = await runClaude(false);
}

const parsed = parse(run.stdout);
const ok = parsed && !parsed.is_error && parsed.subtype === "success" && parsed.result;
const modelId = parsed?.modelUsage ? Object.keys(parsed.modelUsage)[0] : input.model;
const output = {
  status: ok ? "finished" : "error",
  result: parsed?.result ?? null,
  error: ok ? null : parsed?.result || run.stderr.trim() || `Claude Code ${run.code} koduyla kapandı.`,
  model: modelId ? { id: modelId } : null,
  usage: parsed?.usage ?? null,
  turns: parsed?.num_turns ?? null,
};
console.error(`agent: ${output.status} model=${modelId ?? "?"}`);
await writeFile(path.resolve(outputPath), JSON.stringify(output));
process.exit(ok ? 0 : 1);
