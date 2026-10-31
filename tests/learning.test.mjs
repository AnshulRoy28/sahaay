import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chunkPages, languageOf, retrieve, validateAnswer } from "../lib/learning.mjs";

const sample = JSON.parse(readFileSync(new URL("../public/sample/poorvi.json", import.meta.url), "utf8"));
const chunks = chunkPages(sample.pages, "sample");
test("sample extraction preserves PDF and printed-page citation locations", () => {
  assert.equal(sample.pageCount, 54); assert.ok(chunks.length >= 54);
  assert.equal(chunks[0].page, 1); assert.equal(chunks[0].pageLabel, "101");
  assert.ok(chunks.every(c => c.content && c.page >= 1 && c.page <= 54));
});
test("retrieval finds actual NCERT evidence rather than a generic answer", () => {
  const result = retrieve(chunks, "Who is Encyclopedia Brown?");
  assert.ok(result.length); assert.match(result[0].content, /Encyclopedia Brown is a young boy/);
  assert.ok(retrieve(chunks, "What is an anagram?").some(c => /rearranging/i.test(c.content)));
  assert.equal(retrieve(chunks, "quasar astrophysics nebula").length, 0);
});
test("hybrid search only compares embeddings from the configured model", () => {
  const rows = [{ id: "a", content: "Leroy is a detective.", embedding: "[1,0]", embeddingModel: "old" }, { id: "b", content: "A mystery.", embedding: "[1,0]", embeddingModel: "new" }];
  assert.deepEqual(retrieve(rows, "unmatched", [1, 0], "new").map(x => x.id), ["b"]);
});
test("invented and missing evidence IDs cannot become supported citations", () => {
  assert.throws(() => validateAnswer({ answer: "Something", answerability: "supported", source_chunk_ids: ["invented"] }, chunks));
  assert.throws(() => validateAnswer({ answer: "Something", answerability: "supported", source_chunk_ids: [] }, chunks));
  const answer = validateAnswer({ answer: "I don't know.", answerability: "unsupported", source_chunk_ids: [] }, []);
  assert.equal(answer.answerability, "unsupported");
});
test("Hindi, English and romanized classroom questions choose the expected language", () => {
  assert.equal(languageOf("यह कहानी किसके बारे में है?"), "hi");
  assert.equal(languageOf("anagram kya hota hai?"), "hi");
  assert.equal(languageOf("Who is Leroy?"), "en");
});
