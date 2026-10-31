import { readFile, writeFile, rename } from "node:fs/promises";
import { parseEnv } from "node:util";
import path from "node:path";

const keys = ["OPENROUTER_API_KEY", "OPENROUTER_MODEL", "EMBEDDING_MODEL", "SARVAM_API_KEY", "SARVAM_STT_MODEL", "SARVAM_TTS_MODEL", "SARVAM_TTS_SPEAKER", "FIRECRAWL_API_KEY", "TEACHER_EMAILS"];
export function mergeLocalEnv(existing, dotenv) {
  const values = parseEnv(existing), overrides = parseEnv(dotenv);
  for (const key of keys) if (Object.hasOwn(overrides, key)) values[key] = overrides[key];
  return Object.entries(values).map(([key, value]) => `${key}=${JSON.stringify(value)}`).join("\n") + "\n";
}
export async function syncLocalEnv(root = process.cwd()) {
  let dotenv;
  try { dotenv = await readFile(path.join(root, ".env"), "utf8"); }
  catch (error) { if (error.code === "ENOENT") return; throw error; }
  const target = path.join(root, ".dev.vars");
  let existing = "";
  try { existing = await readFile(target, "utf8"); } catch (error) { if (error.code !== "ENOENT") throw error; }
  const merged = mergeLocalEnv(existing, dotenv);
  if (merged !== existing) { await writeFile(`${target}.tmp`, merged, { mode: 0o600 }); await rename(`${target}.tmp`, target); }
}
