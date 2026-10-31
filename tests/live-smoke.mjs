// Explicitly invoked live integration check. Uses configured keys and incurs provider usage.
// Only loopback app endpoints are allowed; user microphone audio is never recorded.
import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { parseEnv } from "node:util";
const base = process.env.TEST_BASE_URL || "http://127.0.0.1:5173";
if (!["localhost", "127.0.0.1"].includes(new URL(base).hostname)) throw new Error("Live test is limited to the local preview.");
const env = parseEnv(await readFile(".env", "utf8"));
const report = { at: new Date().toISOString(), checks: [] };
const prepareOnly = process.argv.includes("--prepare-only");
const regression = process.argv.includes("--regression");
const redact = text => Object.entries(env).filter(([key, value]) => key.endsWith("_KEY") && value).reduce((value, [, secret]) => value.split(secret).join("[redacted]"), String(text)).replace(/sk-(?:or-)?[\w-]{15,}/g, "[redacted]");
const log = (check, detail) => { report.checks.push({ check, ...detail }); console.log(JSON.stringify({ check, ...detail })); };
const signIn = await fetch(`${base}/signin-with-chatgpt?return_to=/`, { redirect: "manual" });
const cookie = signIn.headers.getSetCookie().map(item => item.split(";")[0]).join("; ");
async function api(path, { data, form } = {}) {
  const response = await fetch(`${base}/api/v1/${path}`, { method: data || form ? "POST" : "GET", headers: { Cookie: cookie, ...(data ? { "Content-Type": "application/json" } : {}) }, body: form || (data ? JSON.stringify(data) : undefined), signal: AbortSignal.timeout(130000) });
  const body = await response.json();
  if (!response.ok) throw new Error(`${path}: ${response.status}: ${redact(body.error || "Request failed")}`);
  return body;
}
try {
  const config = await api("config");
  log("configured", { llm: config.llm, speech: config.speech, ocr: config.ocr, teacher: config.teacher, model: config.model, embeddingModel: config.embeddingModel });
  assert.ok(config.teacher, "The local mock teacher needs allowlist access.");
  const classes = await api("classrooms");
  let classroom, books;
  const candidates = classes.filter(c => c.grade === 8 && c.subject.toLowerCase() === "english" && c.document_count > 0).sort((a, b) => Number(b.name === "The Curious Classroom") - Number(a.name === "The Curious Classroom"));
  for (const item of candidates) {
    const found = await api(`textbooks?classroomId=${item.id}`);
    if (found.some(b => /poorvi|hepr103/i.test(b.title))) { classroom = item; books = found; break; }
  }
  assert.ok(classroom, "Import the Poorvi sample in a Class 8 English classroom first.");
  if (config.llm) {
    for (const book of books.filter(b => b.status === "ready")) {
      let remaining = 1, batches = 0;
      while (remaining && batches < 15) { const indexed = await api(`documents/${book.id}/index`, { data: {} }); remaining = indexed.remaining; batches++; }
      assert.equal(remaining, 0); log("embeddings", { status: "passed", batches, documentId: book.id, classroom: classroom.name });
    }
  }
  await mkdir("work/live-verification", { recursive: true });
  const questions = regression ? [["en", "What is the book about?"]] : [["en", "Who is Encyclopedia Brown?"], ["hi", "एनसाइक्लोपीडिया ब्राउन कौन है?"]];
  for (const [language, question] of prepareOnly ? [] : questions) {
    let transcript = question;
    if (config.speech) {
      const response = await fetch("https://api.sarvam.ai/text-to-speech", { method: "POST", headers: { "api-subscription-key": env.SARVAM_API_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ text: question, language_code: language === "hi" ? "hi-IN" : "en-IN", model: env.SARVAM_TTS_MODEL || "bulbul:v3", pace: .95 }), signal: AbortSignal.timeout(45000) });
      const speech = await response.json();
      if (!response.ok || !speech.audios?.[0]) throw new Error(`Sarvam test-question generation: ${response.status}: ${redact(speech.error?.message || speech.error || speech.message || "No audio")}`);
      const bytes = Buffer.from(speech.audios[0], "base64");
      const form = new FormData(); form.set("classroomId", classroom.id); form.set("language", language); form.set("file", new File([bytes], `test-question-${language}.wav`, { type: "audio/wav" }));
      const recognized = await api("speech/transcribe", { form }); transcript = recognized.transcript;
      assert.ok(transcript.length > 8); log(`speech-to-text-${language}`, { status: "passed", language: recognized.language, transcript });
    }
    const topic = await api("topics", { data: { classroomId: classroom.id, title: `Live verification · ${language}` } });
    const answer = await api("qa", { data: { topicId: topic.id, question: transcript, language: "auto" } });
    assert.equal(answer.mode, "ai"); assert.equal(answer.language, language); assert.ok(answer.sources.length > 0); assert.ok(answer.content.length > 50);
    assert.doesNotMatch(answer.content, /source preview|explanations aren't connected/i);
    log(`grounded-answer-${language}`, { status: "passed", citations: answer.sources.length, answerability: answer.answerability, latency_ms: answer.latency_ms, answer: answer.content });
    if (config.speech) {
      const result = await api("speech/synthesize", { data: { messageId: answer.id } });
      const bytes = Buffer.from(result.audios[0], "base64"); assert.ok(bytes.length > 1000);
      await writeFile(`work/live-verification/answer-${language}.wav`, bytes);
      log(`answer-speech-${language}`, { status: "passed", bytes: bytes.length });
    }
  }
  if (config.ocr && !prepareOnly && !regression) {
    const bytes = await readFile("work/live-verification/ocr-page.pdf");
    const form = new FormData(); form.set("file", new File([bytes], "ocr-page.pdf", { type: "application/pdf" }));
    const result = await api("documents/ocr", { form });
    assert.match(result.markdown, /anagram|mystery|magic|case/i); log("firecrawl-ocr", { status: "passed", pages: result.pages.length, characters: result.markdown.length });
  }
} catch (error) {
  log("failure", { message: redact(error.message) }); process.exitCode = 1;
} finally { await mkdir("work/live-verification", { recursive: true }); await writeFile(`work/live-verification/${prepareOnly ? "report-prepare" : regression ? "report-regression" : "report"}.json`, JSON.stringify(report, null, 2)); }
