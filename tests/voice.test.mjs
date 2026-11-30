// Exercise the real hook's media lifecycle with a controlled browser surface.
// No microphone permission, recording of the user's audio, or paid provider call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import ts from "typescript";
const tick = () => new Promise(resolve => setImmediate(resolve));
function deferred() { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; }
function setup({ permission, response } = {}) {
  const effects = [], transcripts = [], errors = [], requests = [];
  let tracksStopped = 0, recorders = 0, now = 1000;
  const stream = { getTracks: () => [{ stop: () => tracksStopped++ }] };
  class Recorder {
    static isTypeSupported() { return true; }
    constructor(_stream, options) { recorders++; this.mimeType = options.mimeType; this.state = "inactive"; }
    start() { this.state = "recording"; }
    stop() { this.state = "inactive"; queueMicrotask(() => { this.ondataavailable?.({ data: new Blob(["synthetic test audio"]) }); this.onstop?.(); }); }
  }
  const exports = {};
  const code = ts.transpileModule(readFileSync(new URL("../components/voice.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const context = createContext({ exports, require: name => {
    if (name === "react") return { useCallback: fn => fn, useRef: current => ({ current }), useEffect: fn => effects.push(fn), useState: initial => [initial, () => {}] };
    if (name === "@/lib/client") return { api: async (path, options) => { requests.push({ path, options }); return response ? response.promise : { transcript: "Who is Leroy?" }; } };
    if (name === "@/lib/speech-level") return { setSpeechAnalyser: () => {} };
    throw new Error(name);
  }, navigator: { mediaDevices: { getUserMedia: () => permission ? permission.promise : Promise.resolve(stream) } },
  window: { MediaRecorder: Recorder, speechSynthesis: { cancel() {} } }, MediaRecorder: Recorder,
  performance: { now: () => now }, setTimeout, clearTimeout, AbortController, FormData, Blob, File, Error });
  runInContext(code, context);
  const hook = exports.useVoice("classroom-test", "auto", true, text => transcripts.push(text), text => errors.push(text));
  const cleanup = effects.map(effect => effect()).filter(Boolean);
  return { hook, stream, requests, transcripts, errors, recorders: () => recorders, tracksStopped: () => tracksStopped,
    elapse: () => { now += 800; }, cleanup: () => cleanup.reverse().forEach(fn => fn()) };
}
test("releasing Space before microphone permission resolves never starts a recorder", async () => {
  const permission = deferred(), h = setup({ permission });
  try {
    const starting = h.hook.startRecording(); h.hook.stopRecording(); permission.resolve(h.stream); await starting;
    assert.equal(h.recorders(), 0); assert.equal(h.requests.length, 0); assert.ok(h.tracksStopped() > 0);
  } finally { h.cleanup(); }
});
test("release after a real hold closes the stream and submits exactly one transcription", async () => {
  const h = setup();
  try {
    await h.hook.startRecording(); h.elapse(); h.hook.stopRecording(); h.hook.stopRecording(); await tick();
    assert.equal(h.recorders(), 1); assert.equal(h.requests.length, 1); assert.equal(h.requests[0].path, "speech/transcribe");
    assert.deepEqual(h.transcripts, ["Who is Leroy?"]); assert.ok(h.tracksStopped() > 0);
  } finally { h.cleanup(); }
});
test("focus-loss cancellation discards audio rather than submitting it", async () => {
  const h = setup();
  try {
    await h.hook.startRecording(); h.elapse(); h.hook.cancelRecording(); await tick();
    assert.equal(h.requests.length, 0); assert.ok(h.tracksStopped() > 0);
  } finally { h.cleanup(); }
});
test("late transcription after cancellation cannot ask a question in a stale classroom", async () => {
  const response = deferred(), h = setup({ response });
  try {
    await h.hook.startRecording(); h.elapse(); h.hook.stopRecording(); await tick();
    assert.equal(h.requests.length, 1); h.hook.cancelRecording();
    assert.equal(h.requests[0].options.signal.aborted, true);
    response.resolve({ transcript: "Must not be sent" }); await tick(); assert.equal(h.transcripts.length, 0);
  } finally { h.cleanup(); }
});
