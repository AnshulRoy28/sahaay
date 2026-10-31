# Sahaay

A shared classroom companion for Classes 6–12, with Hindi/English textbook Q&A and the supplied animated owl avatar. This is the two-hour prototype scope agreed in the conversation.

## Run locally

Node 22.13+ is required. From this directory:

```powershell
npm ci
node scripts/prepare-assets.mjs
npm run build
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_premium_talos.sql
npm run dev -- --port 5173
```

Apply the initial migration only once per local database. Open the URL printed by the server. Teacher Studio's sign-in simulates `seedy@sites.test` only in loopback development; this simulation is excluded from production. Hosted identity comes from ChatGPT Sites. Optional `TEACHER_EMAILS` restricts teacher operations by signed-in email. Keep hosting owner-private until that allowlist is configured; a classroom code does not make an owner-private Site publicly accessible.

## Provider setup

Copy `.env.example` to `.env` and fill in your credentials in `.env`. `npm run dev` copies only the supported server configuration keys into the ignored local `.dev.vars` file; `.env` takes precedence over existing values for those keys. Restart the preview after changes. The template itself is never loaded as credentials. Existing `.dev.vars` configuration still works when `.env` is absent. Set hosted values separately using Sites runtime environment settings when ready to redeploy. Never put keys in frontend code, source control, the hosting manifest, or a browser form.

| Setting | Purpose |
| --- | --- |
| `OPENROUTER_API_KEY` | Query rewriting, answers and embeddings |
| `OPENROUTER_MODEL` | Chat model; default `google/gemini-2.5-flash` (`openrouter/auto` measured ~2.5x slower). `SARVAM_TTS_SPEAKER` picks the bulbul:v3 voice (default `priya`) |
| `EMBEDDING_MODEL` | Default `openai/text-embedding-3-small` through OpenRouter |
| `SARVAM_API_KEY` | Recorded-question transcription and spoken answers |
| `FIRECRAWL_API_KEY` | OCR fallback for scanned PDFs |
| `TEACHER_EMAILS` | Comma-separated teacher email allowlist |

Without OpenRouter, Q&A returns a clear 503 setup error; it never substitutes a source-preview message for a spoken answer. The student hears setup errors using an available device voice. OpenRouter is required for explanations and cross-language retrieval. Sarvam is required for student voice input/output; no browser speech-recognition service is used implicitly. The microphone is never continuously active, recordings stop after 25 seconds, and audio is sent to Sarvam without being saved in application storage.

## Try the complete flow

1. Open `/teacher` for Teacher Studio and sign in.
2. Create a classroom with grade and subject, or use **Use the sample textbook**, which creates a Class 8 English classroom if none exists.
3. Upload an English PDF of up to 25 MB, or import the included `hepr103.pdf` sample.
4. Processing adds readable passages automatically. Textbook originals, Markdown and page text are separate storage objects.
5. With OpenRouter connected, semantic indexing runs in batches; incomplete indexing can be retried from the shelf. Keyword retrieval remains available.
6. Choose **Launch classroom** in Teacher Studio, or copy its student link to the shared classroom device. The link joins the classroom using its code, creates a two-hour access session, and removes the code from the address bar after joining.
7. The student page shows only the teaching owl on a plain background. Hold **Space** to record, then release it to transcribe, submit the question, and play the answer automatically. The owl listens, thinks, and talks; transcripts, navigation, buttons, and citations are not displayed on this screen. Answers and references remain stored with the topic on the backend. Screen-reader status and answer text are retained invisibly.
8. Start/select topics and manage textbooks from Teacher Studio. **Escape** stops speech and cancels an active recording. Switching away from the page cancels recording. Questions are limited to 25 seconds; holding Space does not trigger repeated recordings. If Space is released before microphone permission resolves, the stream is closed without recording. A teacher must handle the browser microphone permission on the shared device.

The student page is a separate route at `/student` and intentionally has no touch microphone button; this iteration requires a keyboard or physical Space input. Teacher Studio stays available directly at `/teacher`. The student page does not render Teacher Studio, navigation, conversations, transcripts, citations, or answer text. Missing setup/provider errors are spoken using an available device voice and exposed to screen readers. Existing root links redirect to `/student`; legacy `/?view=teacher` links redirect to `/teacher`.

The supplied sample is Poorvi Unit 3, 54 PDF pages beginning at printed page 101. Both printed and PDF page locations are preserved. The sample contains the user's provided NCERT content; the spritesheet is also user-supplied. The static sample assets are part of the demonstration and are not private classroom uploads.

## Architecture

- Next-compatible React/TypeScript app using Vinext, adapted to the Sites Worker runtime.
- D1 (SQLite-compatible) for classrooms, access sessions, document metadata, chunks, embeddings, topics, messages and rate limits.
- R2 for original PDFs, extracted Markdown and page mappings. Private uploads are served through authorized API routes.
- Official `@firecrawl/anydoc-wasm` runs in a browser worker. PDF.js supplies page-by-page text and citation locations. No clone, native Rust daemon, or Python service is needed for the hosted build.
- Scanned/empty pages require Firecrawl OCR; PDFs are not silently published with unreadable pages. OCR can send the full PDF to Firecrawl. Missing page mapping produces a full-document citation, never a guessed page number.
- Keyword relevance and optional embedding cosine ranking are fused using reciprocal rank fusion. School-scale pgvector infrastructure is deliberately deferred; this prototype caps each classroom at 800 passages and performs vector scoring in the Worker.
- Query rewriting resolves topic follow-ups. Answer generation receives scoped textbook evidence and returns structured output. The backend rejects invented citation IDs and supported answers without citations.
- Knowledge Markdown follows OKF v0.2 frontmatter with `type`, `sources`, `generated`, and lifecycle `status`, plus education and checksum extensions. No human verification is claimed. Raw extracted Markdown is stored separately. Reuploads of an identical PDF within a classroom are deduplicated; changing a PDF creates a new immutable document ID. Content editing/review UI is outside the revised scope.
- Every response gets a trace ID. Provider errors are sanitized. No provider secrets or student recordings are logged.
- The original owl sheet is preserved. The app uses a smoothed, 2× Real-ESRGAN export at 3072×2048 with transparency. See `docs/avatar-assets.md` for the generation prompt, processing command, and source details.

The original persistent FastAPI/Supabase plan was adapted for the requested Sites hosting and short-lived prototype. There is no standalone Python backend, pgvector database, permanent student profile, or production-grade ingestion queue. Closing Teacher Studio can interrupt embedding batches; **Index search** resumes them. There are no durability guarantees after the two-hour demo window, though the database does not automatically delete data at that time.

## Verification

```powershell
npx tsc --noEmit
node --test tests/learning.test.mjs
node tests/smoke.mjs
npm run build
```

The smoke test requires the running loopback preview and creates disposable test classrooms. It tests a real sample upload, duplicate detection, PDF/Markdown access, retrieval, topic persistence, unsupported-query handling, teacher authorization, classroom isolation and foreign-origin rejection. It does not call paid services when keys are absent. Provider quality, children's speech, noisy classrooms, and latency targets require live credentials and evaluation; passing these tests does not certify educational correctness.

`node tests/live-smoke.mjs` explicitly runs paid-provider checks using `.env`: real embeddings, synthesized English/Hindi test questions → transcription → grounded answers → spoken answers, and a one-page scanned PDF through Firecrawl. The OCR fixture is expected at `work/live-verification/ocr-page.pdf`; results and synthetic answer audio are saved only under ignored `work/live-verification/`. It never records the user's microphone. `--prepare-only` indexes existing textbooks without repeating voice and OCR checks.

## References

- [AnyDoc](https://github.com/firecrawl/anydoc) and [browser bindings](https://github.com/firecrawl/anydoc/tree/main/wasm)
- [OpenRouter embeddings API](https://openrouter.ai/docs/api/api-reference/embeddings/submit-an-embedding-request)
- [Sarvam speech APIs](https://docs.sarvam.ai/api-reference/speech-to-text/transcribe)
- [Firecrawl Parse](https://docs.firecrawl.dev/api-reference/endpoint/parse)
- [Google Open Knowledge Format v0.2](https://github.com/GoogleCloudPlatform/open-knowledge-format/blob/main/SPEC.md)
- [Sites hosting](https://learn.chatgpt.com/docs/sites)
