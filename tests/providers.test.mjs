import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import ts from "typescript";

function provider(mock, overrides = {}) {
  const exports = {};
  const code = ts.transpileModule(readFileSync(new URL("../lib/providers.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const env = { OPENROUTER_API_KEY: "test-openrouter-secret", SARVAM_API_KEY: "test-sarvam-secret", FIRECRAWL_API_KEY: "test-firecrawl-secret", ...overrides };
  const context = createContext({ exports, require: name => { assert.equal(name, "cloudflare:workers"); return { env }; }, fetch: mock, AbortSignal, FormData, File, Error, JSON, Number });
  runInContext(code, context); return exports;
}
test("OpenRouter requests use server credentials and preserve embedding index order", async () => {
  const calls = [];
  const p = provider(async (url, init) => { calls.push({ url, init }); return Response.json(url.endsWith("embeddings") ? { data: [{ index: 1, embedding: [0, 1] }, { index: 0, embedding: [1, 0] }] } : { choices: [{ message: { content: '{"query":"Encyclopedia Brown"}' } }] }); });
  assert.equal((await p.chat([{ role: "user", content: "Who is Leroy?" }])).query, "Encyclopedia Brown");
  assert.equal(JSON.stringify(await p.embed(["first", "second"])), "[[1,0],[0,1]]");
  assert.ok(calls.every(c => c.init.headers.Authorization === "Bearer test-openrouter-secret"));
});
test("Sarvam preserves Hindi transcription and sends the current TTS language contract", async () => {
  const calls = [];
  const p = provider(async (url, init) => { calls.push({ url, init }); return Response.json(url.endsWith("speech-to-text") ? { transcript: "यह कहानी क्या है?", language_code: "hi-IN" } : { audios: ["base64-audio"] }); });
  const result = await p.transcribe(new File(["audio"], "question.webm"), "hi");
  assert.equal(result.language, "hi"); assert.match(result.transcript, /कहानी/);
  assert.equal(calls[0].init.body.get("language_code"), "hi-IN");
  await p.synthesize("यह एक कहानी है।", "hi");
  const body = JSON.parse(calls[1].init.body); assert.equal(body.language_code, "hi-IN"); assert.equal(body.model, "bulbul:v3");
});
test("spoken answers start with one short sentence and keep every word in order", () => {
  const p = provider(async () => Response.json({}));
  const text = "Leroy is a boy. His father is the Chief of Police! " + "He solves mysteries at the dinner table. ".repeat(10) + "यह एक कहानी है। Can you guess why";
  const parts = p.speechParts(text);
  assert.equal(parts[0], "Leroy is a boy.");
  assert.ok(parts.every(part => part.length <= 280));
  assert.equal(parts.join(" ").replace(/\s+/g, " "), text.trim().replace(/\s+/g, " "));
});
test("Firecrawl OCR preserves supplied pages and never invents missing page numbers", async () => {
  let options;
  const p = provider(async (_url, init) => { options = JSON.parse(init.body.get("options")); return Response.json({ success: true, data: { markdown: "Readable text" } }); });
  const result = await p.ocr(new File(["%PDF-test"], "scan.pdf"));
  assert.equal(result.pages[0].page, 0); assert.equal(options.parsers[0].type, "pdf");
});
test("provider failures cannot leak upstream error bodies or API keys", async () => {
  const p = provider(async () => new Response("private upstream details test-openrouter-secret", { status: 401 }));
  await assert.rejects(p.chat([]), e => e.status === 502 && !e.message.includes("secret") && !e.message.includes("private"));
});
