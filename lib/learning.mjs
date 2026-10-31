// Pure, provider-independent text processing. PDF pages remain the citation boundary.
export function cleanText(text) {
  return text.replace(/Unit\s+\d+\.indd[^\n]*/gi, "")
    .replace(/Reprint\s+20\d\d[^\n]*/gi, "")
    .replace(/[\t ]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

export function chunkPages(pages, documentId) {
  const result = [];
  for (const page of pages) {
    const text = cleanText(page.text);
    if (text.length < 35) continue;
    let start = 0;
    while (start < text.length) {
      let end = Math.min(start + 2200, text.length);
      if (end < text.length) {
        const boundary = text.lastIndexOf(". ", end);
        if (boundary > start + 1000) end = boundary + 1;
      }
      result.push({ id: `${documentId}_${result.length}`, documentId,
        page: page.page, pageLabel: page.label || String(page.page), content: text.slice(start, end).trim() });
      if (end === text.length) break;
      start = end - 220;
    }
  }
  return result;
}

const stop = new Set("a an the is are was were be been being do does did what who why when where how which that this these those it its to of in on for from and or as with about can could would should tell explain me please you your he she they them their his her i we us my our".split(" "));
export function tokens(text) {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [])
    .filter(t => t.length > 1 && !stop.has(t)).map(t => t.replace(/(ing|ed|es|s)$/, ""));
}
export function languageOf(question) {
  return /[\u0900-\u097f]/u.test(question) || /\b(kya|kaise|kyun|samjhao|hota|hoti|batao|matlab|samjha|hai)\b/i.test(question) ? "hi" : "en";
}
export function cosine(a, b) {
  if (!a || !b || a.length !== b.length) return -1;
  let dot = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; aa += a[i] ** 2; bb += b[i] ** 2; }
  return aa && bb ? dot / Math.sqrt(aa * bb) : -1;
}
/** @param {any[]} chunks @param {string} query @param {number[] | null} vector @param {string} model */
export function retrieve(chunks, query, vector = null, model = "") {
  const terms = [...new Set(tokens(query))];
  const sets = chunks.map(c => tokens(c.content));
  const df = new Map(terms.map(t => [t, sets.filter(s => s.includes(t)).length]));
  const lexical = chunks.map((c, i) => {
    const words = sets[i];
    let score = terms.reduce((sum, t) => {
      const tf = words.filter(w => w === t).length;
      return sum + (tf ? Math.log(1 + (chunks.length + 1) / (1 + df.get(t))) * tf / (tf + 1.2 * (.25 + .75 * words.length / 280)) : 0);
    }, 0);
    const normalized = c.content.toLowerCase().replace(/\s+/g, " ");
    if (score && terms.length > 1 && normalized.includes(terms.join(" "))) score += 1.8;
    if (score && /\b(who|what)\b/i.test(query) && terms.length && new RegExp(`\\b${terms.at(-1)}\\s+(is|are|means|refers to)\\b`).test(normalized)) score += 2;
    return { c, score };
  }).filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 12);
  const semantic = vector ? chunks.filter(c => c.embeddingModel === model && c.embedding)
    .map(c => ({ c, score: cosine(vector, typeof c.embedding === "string" ? JSON.parse(c.embedding) : c.embedding) }))
    .filter(x => x.score >= .28).sort((a, b) => b.score - a.score).slice(0, 12) : [];
  const fused = new Map();
  for (const list of [lexical, semantic]) list.forEach(({ c }, rank) => {
    const prior = fused.get(c.id);
    fused.set(c.id, { ...c, score: (prior?.score || 0) + 1 / (60 + rank + 1) });
  });
  return [...fused.values()].sort((a, b) => b.score - a.score).slice(0, 6);
}
export function validateAnswer(value, evidence) {
  const ids = new Set(evidence.map(c => c.id));
  if (!value || typeof value.answer !== "string" || !["supported", "partial", "unsupported"].includes(value.answerability)) throw new Error("Invalid answer format");
  const cited = [...new Set(Array.isArray(value.source_chunk_ids) ? value.source_chunk_ids : [])];
  if (cited.some(id => !ids.has(id))) throw new Error("Answer contained an unknown source");
  if (value.answerability !== "unsupported" && cited.length === 0) throw new Error("Answer had no supporting source");
  return { answer: value.answer.slice(0, 6000), answerability: value.answerability,
    source_chunk_ids: value.answerability === "unsupported" ? [] : cited,
    suggested_follow_up: typeof value.suggested_follow_up === "string" ? value.suggested_follow_up.slice(0, 240) : "" };
}
