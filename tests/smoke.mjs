// Local-only integration test. Creates disposable classrooms in the preview database.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const base = process.env.TEST_BASE_URL || "http://127.0.0.1:5173";
if (!new URL(base).hostname.match(/^(127\.0\.0\.1|localhost)$/)) throw new Error("Run smoke tests only against a loopback preview.");
const signIn = await fetch(`${base}/signin-with-chatgpt?return_to=/`, { redirect: "manual" });
const teacherCookie = signIn.headers.getSetCookie().map(c => c.split(";")[0]).join("; ");
assert.ok(teacherCookie, "local mock authentication must supply a cookie");
async function request(path, { cookie = teacherCookie, method = "GET", data, form, expected = 200, headers = {} } = {}) {
  const response = await fetch(`${base}/api/v1/${path}`, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(data ? { "Content-Type": "application/json" } : {}), ...headers }, body: form || (data ? JSON.stringify(data) : undefined) });
  assert.equal(response.status, expected, `${method} ${path}: ${await response.clone().text()}`);
  return { response, data: response.headers.get("content-type")?.includes("application/json") ? await response.json() : null };
}
const config = (await request("config")).data; assert.equal(config.teacher, true);
await request("classrooms", { cookie: "", expected: 401 });
await request("classrooms", { method: "POST", data: { name: "Invalid", grade: 3, subject: "English" }, expected: 400 });
await request("classrooms", { method: "POST", data: { name: "Blocked", grade: 8, subject: "English" }, headers: { Origin: "https://unrelated.example" }, expected: 403 });
const first = (await request("classrooms", { method: "POST", data: { name: "Smoke · English", grade: 8, subject: "English" }, expected: 201 })).data;
const second = (await request("classrooms", { method: "POST", data: { name: "Smoke · Separate classroom", grade: 7, subject: "Science" }, expected: 201 })).data;
const extracted = JSON.parse(await readFile("public/sample/poorvi.json", "utf8"));
const pdf = await readFile("public/sample/hepr103.pdf");
function upload() { const form = new FormData(); form.set("file", new File([pdf], "hepr103.pdf", { type: "application/pdf" })); form.set("metadata", JSON.stringify({ ...extracted, classroomId: first.id, title: "Poorvi · Unit 3" })); return form; }
const doc = (await request("textbooks", { method: "POST", form: upload(), expected: 201 })).data;
assert.ok(doc.chunks >= 54);
const duplicate = (await request("textbooks", { method: "POST", form: upload() })).data; assert.equal(duplicate.id, doc.id); assert.equal(duplicate.duplicate, true);
const joined = await request("classrooms/join", { cookie: "", method: "POST", data: { code: first.code.toLowerCase() } });
const studentCookie = joined.response.headers.getSetCookie().map(c => c.split(";")[0]).join("; "); assert.ok(studentCookie);
await request("classrooms", { cookie: studentCookie, expected: 401 });
await request(`classrooms/${second.id}`, { cookie: studentCookie, expected: 403 });
await request(`textbooks?classroomId=${second.id}`, { cookie: studentCookie, expected: 403 });
const topic = (await request("topics", { cookie: studentCookie, method: "POST", data: { classroomId: first.id }, expected: 201 })).data;
const answer = (await request("qa", { cookie: studentCookie, method: "POST", data: { topicId: topic.id, question: "Who is Encyclopedia Brown?" } })).data;
assert.ok(answer.sources.length); assert.ok(answer.sources.every(s => s.url.includes(doc.id) && s.page > 0));
if (!config.llm) assert.equal(answer.mode, "source-preview");
const source = await request(`documents/${doc.id}/file`, { cookie: studentCookie }); assert.equal(source.response.headers.get("content-type"), "application/pdf");
assert.equal(new TextDecoder().decode((await source.response.arrayBuffer()).slice(0, 5)), "%PDF-");
await request(`documents/${doc.id}/file`, { cookie: "", expected: 403 });
const history = (await request(`topics/${topic.id}/messages`, { cookie: studentCookie })).data; assert.equal(history.length, 2);
await request(`documents/${doc.id}`, { cookie: studentCookie, method: "DELETE", expected: 401 });
if (!config.llm) {
  const unsupported = (await request("qa", { cookie: studentCookie, method: "POST", data: { topicId: topic.id, question: "quasar astrophysics nebula" } })).data;
  assert.equal(unsupported.answerability, "unsupported"); assert.equal(unsupported.sources.length, 0);
}
const md = await request(`documents/${doc.id}/file?format=markdown`); assert.match(await md.response.text(), /provenance:/);
console.log("PASS: real sample upload, duplicate protection, source retrieval, original PDF, Markdown, conversation persistence, classroom isolation, teacher authorization, and cross-origin protection.");
console.log(`Review classroom: ${first.name}; code ${first.code}`);
