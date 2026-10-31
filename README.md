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

Copy `.dev.vars.example` to `.dev.vars` and fill in your credentials. Restart the preview after changes. Set the same values using Sites runtime environment settings for hosting, then redeploy. Never put keys in frontend code, source control, the hosting manifest, or a browser form.

| Setting | Purpose |
| --- | --- |
| `OPENROUTER_API_KEY` | Query rewriting, answers and embeddings |
| `OPENROUTER_MODEL` | Chat model; prototype default `openrouter/auto`, pin a benchmarked model for repeatability |
| `EMBEDDING_MODEL` | Default `openai/text-embedding-3-small` through OpenRouter |
| `SARVAM_API_KEY` | Recorded-question transcription and spoken answers |
| `FIRECRAWL_API_KEY` | OCR fallback for scanned PDFs |
| `TEACHER_EMAILS` | Comma-separated teacher email allowlist |

Without OpenRouter, answers are explicitly labeled **source previews**. They return real retrieved passages, never fabricated AI explanations. Hindi cross-language retrieval and generated explanations require OpenRouter. Without Sarvam, typing still works and answers can be read using an available device voice; no browser speech-recognition service is used implicitly. The microphone is never continuously active, recordings stop after 25 seconds, and audio is sent to Sarvam without being saved in application storage.

## Try the complete flow

1. Open Teacher Studio and sign in.
2. Create a classroom with grade and subject, or use **Use the sample textbook**, which creates a Class 8 English classroom if none exists.
3. Upload an English PDF of up to 25 MB, or import the included `hepr103.pdf` sample.
4. Processing adds readable passages automatically. Textbook originals, Markdown and page text are separate storage objects.
5. With OpenRouter connected, semantic indexing runs in batches; incomplete indexing can be retried from the shelf. Keyword retrieval remains available.
6. Open Student Classroom. Share the classroom code with the shared classroom device. Sessions last two hours.
7. Ask a question, inspect the sources, start a new topic, or request a simpler explanation. With Sarvam connected, record a question, confirm its transcript, and hear the answer while the owl talks.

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

The original persistent FastAPI/Supabase plan was adapted for the requested Sites hosting and short-lived prototype. There is no standalone Python backend, pgvector database, permanent student profile, or production-grade ingestion queue. Closing Teacher Studio can interrupt embedding batches; **Index search** resumes them. There are no durability guarantees after the two-hour demo window, though the database does not automatically delete data at that time.

## Verification

```powershell
npx tsc --noEmit
node --test tests/learning.test.mjs
node tests/smoke.mjs
npm run build
```

The smoke test requires the running loopback preview and creates disposable test classrooms. It tests a real sample upload, duplicate detection, PDF/Markdown access, retrieval, topic persistence, unsupported-query handling, teacher authorization, classroom isolation and foreign-origin rejection. It does not call paid services when keys are absent. Provider quality, children's speech, noisy classrooms, and latency targets require live credentials and evaluation; passing these tests does not certify educational correctness.

## References

- [AnyDoc](https://github.com/firecrawl/anydoc) and [browser bindings](https://github.com/firecrawl/anydoc/tree/main/wasm)
- [OpenRouter embeddings API](https://openrouter.ai/docs/api/api-reference/embeddings/submit-an-embedding-request)
- [Sarvam speech APIs](https://docs.sarvam.ai/api-reference/speech-to-text/transcribe)
- [Firecrawl Parse](https://docs.firecrawl.dev/api-reference/endpoint/parse)
- [Google Open Knowledge Format v0.2](https://github.com/GoogleCloudPlatform/open-knowledge-format/blob/main/SPEC.md)
- [Sites hosting](https://learn.chatgpt.com/docs/sites)
