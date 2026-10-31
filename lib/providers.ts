import { env } from "cloudflare:workers";

export class AppError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export const settings = () => ({
  llm: !!env.OPENROUTER_API_KEY, speech: !!env.SARVAM_API_KEY, ocr: !!env.FIRECRAWL_API_KEY,
  model: env.OPENROUTER_MODEL || "google/gemini-2.5-flash", // openrouter/auto measured ~2.5x slower per call
  embeddingModel: env.EMBEDDING_MODEL || "openai/text-embedding-3-small",
});
async function providerFetch(url: string, init: RequestInit, label: string, timeout = 40000) {
  try {
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(timeout) });
    if (!response.ok) throw new AppError(502, `${label} could not complete the request (${response.status}). Please retry or check its configuration.`);
    return response;
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(502, `${label} is unavailable or timed out. Please try again.`);
  }
}
export async function chat(messages: { role: string; content: string }[], json = true) {
  if (!env.OPENROUTER_API_KEY) throw new AppError(503, "OpenRouter is not configured yet.");
  const response = await providerFetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST", headers: { Authorization: `Bearer ${env.OPENROUTER_API_KEY}`, "Content-Type": "application/json", "X-Title": "Sahaay Classroom" },
    body: JSON.stringify({ model: settings().model, messages, temperature: .2, max_tokens: 1200,
      ...(json ? { response_format: { type: "json_object" } } : {}) }),
  }, "OpenRouter");
  const body = await response.json() as { choices?: { message: { content: string } }[] };
  const text = body.choices?.[0]?.message.content;
  if (!text) throw new AppError(502, "The answer provider returned an empty response.");
  if (!json) return text;
  try { return JSON.parse(text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")); }
  catch { throw new AppError(502, "The answer provider returned an unreadable response. Please retry."); }
}
export async function embed(input: string[]) {
  if (!env.OPENROUTER_API_KEY) throw new AppError(503, "Embeddings are not configured.");
  const response = await providerFetch("https://openrouter.ai/api/v1/embeddings", {
    method: "POST", headers: { Authorization: `Bearer ${env.OPENROUTER_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: settings().embeddingModel, input, encoding_format: "float" }),
  }, "Embedding provider");
  const body = await response.json() as { data?: { index: number; embedding: number[] }[] };
  const data = body.data?.sort((a, b) => a.index - b.index);
  if (!data || data.length !== input.length || data.some(x => !Array.isArray(x.embedding) || !x.embedding.length || !x.embedding.every(Number.isFinite))) throw new AppError(502, "The embedding provider returned invalid vectors.");
  return data.map(x => x.embedding);
}
export async function transcribe(file: File, language: string) {
  if (!env.SARVAM_API_KEY) throw new AppError(503, "Voice input needs a Sarvam API key. You can still type a question.");
  // MediaRecorder adds codec parameters (e.g. audio/webm;codecs=opus).
  // Sarvam checks an exact MIME allowlist and rejects those valid browser labels.
  // Keep the original bytes/name, but send the container's base MIME type.
  const contentType = file.type.split(";", 1)[0].trim().toLowerCase() || "application/octet-stream";
  const upload = new File([file], file.name, { type: contentType });
  const form = new FormData(); form.set("file", upload); form.set("model", env.SARVAM_STT_MODEL || "saaras:v3");
  form.set("mode", "transcribe"); if (language === "hi" || language === "en") form.set("language_code", language === "hi" ? "hi-IN" : "en-IN");
  const response = await providerFetch("https://api.sarvam.ai/speech-to-text", {
    method: "POST", headers: { "api-subscription-key": env.SARVAM_API_KEY }, body: form,
  }, "Speech recognition");
  const body = await response.json() as { transcript?: string; language_code?: string };
  if (!body.transcript?.trim()) throw new AppError(422, "I couldn't hear a clear question. Please try again.");
  return { transcript: body.transcript, language: body.language_code?.startsWith("hi") ? "hi" : "en" };
}
// The first sentence alone (short = fast to synthesize, so speech starts sooner), then groups of up to ~280 chars.
export function speechParts(text: string) {
  const sentences = (text.match(/[^.!?।]+[.!?।]+["')]*\s*|[^.!?।]+$/g) || [text]).map(s => s.trim()).filter(Boolean);
  return sentences.reduce<string[]>((parts, sentence) => {
    const last = parts.length - 1;
    if (last >= 1 && parts[last].length + sentence.length <= 280) parts[last] += " " + sentence; else parts.push(sentence);
    return parts;
  }, []);
}
export async function synthesize(text: string, language: string) {
  if (!env.SARVAM_API_KEY) throw new AppError(503, "Sarvam voice is not configured.");
  const response = await providerFetch("https://api.sarvam.ai/text-to-speech", {
    method: "POST", headers: { "api-subscription-key": env.SARVAM_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ text, language_code: language === "hi" ? "hi-IN" : "en-IN", model: env.SARVAM_TTS_MODEL || "bulbul:v3",
      speaker: env.SARVAM_TTS_SPEAKER || "priya", pace: 1, temperature: .7, speech_sample_rate: 24000, output_audio_codec: "mp3" }),
  }, "Speech synthesis");
  const body = await response.json() as { audios?: string[] };
  if (!body.audios?.[0]) throw new AppError(502, "Speech synthesis returned no audio.");
  return body.audios;
}
export async function ocr(file: File) {
  if (!env.FIRECRAWL_API_KEY) throw new AppError(503, "This PDF needs OCR. Configure Firecrawl or upload a text-based PDF.");
  const form = new FormData(); form.set("file", file);
  form.set("options", JSON.stringify({ formats: [{ type: "markdown" }], parsers: [{ type: "pdf", mode: "auto" }] }));
  const response = await providerFetch("https://api.firecrawl.dev/v2/parse", {
    method: "POST", headers: { Authorization: `Bearer ${env.FIRECRAWL_API_KEY}` }, body: form,
  }, "Firecrawl OCR", 90000);
  const body = await response.json() as { success: boolean; data?: { markdown?: string; pages?: { pageNumber: number; markdown: string }[] } };
  if (!body.success || !body.data?.markdown) throw new AppError(422, "OCR could not read this document. Please try a different PDF.");
  const pages = body.data.pages?.map(p => ({ page: p.pageNumber, label: String(p.pageNumber), text: p.markdown })) || [];
  return { markdown: body.data.markdown, pages: pages.length ? pages : [{ page: 0, label: "Page unavailable", text: body.data.markdown }] };
}
