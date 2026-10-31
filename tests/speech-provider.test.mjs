import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import ts from 'typescript';

function setup() {
  const requests = [], exports = {};
  const code = ts.transpileModule(readFileSync(new URL('../lib/providers.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  runInContext(code, createContext({ exports, require: name => {
    assert.equal(name, 'cloudflare:workers'); return { env: { SARVAM_API_KEY: 'test-key' } };
  }, File, FormData, AbortSignal, Error, fetch: async (url, options) => {
    requests.push({ url, options });
    return new Response(JSON.stringify({ transcript: 'Who is Encyclopedia Brown?', language_code: 'en-IN' }));
  } }));
  return { transcribe: exports.transcribe, requests };
}

test('browser WebM codec parameters are removed before Sarvam upload without changing audio', async () => {
  const { transcribe, requests } = setup();
  const input = new File([new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3])], 'question.webm', { type: 'audio/webm;codecs=opus' });
  const result = await transcribe(input, 'auto');
  const upload = requests[0].options.body.get('file');
  assert.equal(requests[0].url, 'https://api.sarvam.ai/speech-to-text');
  assert.equal(upload.type, 'audio/webm'); assert.equal(upload.name, 'question.webm');
  assert.deepEqual(await upload.arrayBuffer(), await input.arrayBuffer());
  assert.equal(requests[0].options.body.get('model'), 'saaras:v3');
  assert.equal(result.transcript, 'Who is Encyclopedia Brown?');
});

test('Safari MP4 parameters and unlabelled audio use accepted upload content types', async () => {
  const { transcribe, requests } = setup();
  for (const [type, expected] of [['audio/mp4;codecs=mp4a.40.2', 'audio/mp4'], ['', 'application/octet-stream']]) {
    await transcribe(new File(['audio bytes'], 'question.mp4', { type }), 'hi');
    const form = requests.at(-1).options.body;
    assert.equal(form.get('file').type, expected);
    assert.equal(form.get('language_code'), 'hi-IN');
  }
});
