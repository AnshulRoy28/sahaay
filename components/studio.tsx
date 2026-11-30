"use client";
import { useRef, useState } from "react";
import { ArrowRight, BookOpen, Check, CheckCircle2, FileText, FolderOpen, LoaderCircle, Plus, Trash2, Upload, X } from "lucide-react";
import { api, post } from "@/lib/client";
import type { Classroom, Config, Extracted, Textbook } from "@/lib/types";
import { Owl } from "./owl";

export function Studio({ config, classroom, classrooms, books, onClassroom, onRefresh, onError }: {
  config: Config; classroom: Classroom | null; classrooms: Classroom[]; books: Textbook[];
  onClassroom: (c: Classroom) => Promise<void>; onRefresh: () => Promise<void>; onError: (text: string) => void;
}) {
  const [creating, setCreating] = useState(false), [name, setName] = useState(""), [grade, setGrade] = useState(8), [subject, setSubject] = useState("English");
  const [busy, setBusy] = useState(false), [progress, setProgress] = useState(""), [title, setTitle] = useState(""), [dragging, setDragging] = useState(false);
  const [copied, setCopied] = useState<"" | "code" | "link">("");
  const copy = async (what: "code" | "link", text: string) => { await navigator.clipboard.writeText(text); setCopied(what); setTimeout(() => setCopied(""), 1800); };
  const input = useRef<HTMLInputElement>(null);
  async function create(event: React.FormEvent) {
    event.preventDefault(); setBusy(true);
    try { const c = await post<Classroom>("classrooms", { name, grade, subject }); await onClassroom(c); setCreating(false); setName(""); }
    catch (e) { onError(e instanceof Error ? e.message : "Classroom could not be created."); }
    finally { setBusy(false); }
  }
  async function index(id: string) {
    if (!config.llm) return;
    let remaining = 1;
    while (remaining > 0) {
      setProgress("Preparing multilingual search…");
      const result = await post<{ remaining: number }>(`documents/${id}/index`, {});
      remaining = result.remaining;
    }
  }
  async function save(file: File, extracted: Extracted, target: Classroom, bookTitle: string) {
    setProgress("Adding passages to your classroom…");
    const form = new FormData(); form.set("file", file);
    form.set("metadata", JSON.stringify({ ...extracted, classroomId: target.id, title: bookTitle }));
    const result = await api<{ id: string; duplicate?: boolean }>("textbooks", { method: "POST", body: form });
    await onRefresh();
    try { await index(result.id); }
    catch (e) { onError(`The textbook is saved and keyword search is ready. ${e instanceof Error ? e.message : "Semantic indexing can be retried below."}`); }
    await onRefresh();
    setProgress(result.duplicate ? "This textbook is already in your classroom." : "Your textbook is ready to explore!");
  }
  async function upload(file?: File) {
    if (!file || busy) return;
    if (!classroom) { onError("Create a classroom before adding a textbook."); return; }
    if (!file.name.toLowerCase().endsWith(".pdf")) { onError("Please choose a PDF textbook."); return; }
    setBusy(true); setProgress("Opening your textbook…");
    try {
      const { extractPdf } = await import("@/lib/pdf");
      let extracted: Extracted;
      try { extracted = await extractPdf(file, setProgress); }
      catch (e) {
        const error = e as Error & { needsOcr?: boolean; pageCount?: number };
        if (!error.needsOcr) throw error;
        if (!config.ocr) throw new Error("This PDF includes scanned pages. Connect Firecrawl for OCR, or choose a text-based PDF.");
        setProgress("This PDF needs OCR. Sending it securely to Firecrawl…");
        const form = new FormData(); form.set("file", file);
        const result = await api<{ markdown: string; pages: Extracted["pages"] }>("documents/ocr", { method: "POST", body: form });
        extracted = { ...result, pageCount: error.pageCount || result.pages.length, method: "Firecrawl OCR", warning: result.pages.some(p => p.page === 0) ? "OCR returned document text without page locations; references link to the full PDF." : undefined };
      }
      await save(file, extracted, classroom, title.trim() || file.name.replace(/\.pdf$/i, "")); setTitle("");
    } catch (e) { setProgress(""); onError(e instanceof Error ? e.message : "The PDF could not be processed."); }
    finally { setBusy(false); if (input.current) input.current.value = ""; }
  }
  async function sample() {
    if (busy) return; setBusy(true); setProgress("Opening the Poorvi sample textbook…");
    try {
      let target = classroom;
      if (!target) { target = await post<Classroom>("classrooms", { name: "The Curious Classroom", grade: 8, subject: "English" }); await onClassroom(target); }
      const [pdf, extracted] = await Promise.all([fetch("/sample/hepr103.pdf").then(r => { if (!r.ok) throw new Error("Sample PDF is unavailable."); return r.blob(); }), fetch("/sample/poorvi.json").then(r => { if (!r.ok) throw new Error("Sample content is unavailable."); return r.json() as Promise<Extracted>; })]);
      await save(new File([pdf], "hepr103.pdf", { type: "application/pdf" }), extracted, target, "Poorvi · Unit 3: Mystery and Magic");
    } catch (e) { onError(e instanceof Error ? e.message : "Sample could not be opened."); setProgress(""); }
    finally { setBusy(false); }
  }
  async function remove(book: Textbook) {
    if (!confirm(`Remove “${book.title}” from this classroom?`)) return;
    setBusy(true);
    try { await api(`documents/${book.id}`, { method: "DELETE" }); await onRefresh(); }
    catch (e) { onError(e instanceof Error ? e.message : "Could not remove this textbook."); }
    finally { setBusy(false); }
  }
  async function retryIndex(book: Textbook) {
    setBusy(true);
    try { await index(book.id); await onRefresh(); setProgress("Multilingual search is ready."); }
    catch (e) { onError(e instanceof Error ? e.message : "Indexing could not finish."); }
    finally { setBusy(false); }
  }
  if (!config.teacher) return <div className="studio-signin"><div className="icon-tile"><BookOpen size={30} /></div><h2>A little preparation.<br />A whole world to explore.</h2><p>Sign in to create a classroom and add the textbooks your students will learn from.</p><a className="primary-button" href="/signin-with-chatgpt?return_to=%2Fteacher" target="_top">Sign in to Teacher Studio <ArrowRight size={17} /></a><small>Teacher access uses your signed-in email. Classroom learners only need a classroom code.</small></div>;
  return <div className="studio-content">
    <div className="section-heading"><div><span className="eyebrow">A LITTLE PREPARATION, A LOT OF POSSIBILITY</span><h1>Your classroom, your curriculum.</h1><p>Add a textbook. Let curiosity take it from there.</p></div><button className="secondary-button" onClick={() => setCreating(!creating)} disabled={busy}>{creating ? <X size={17} /> : <Plus size={17} />} {creating ? "Cancel" : "New classroom"}</button></div>
    {creating ? <form className="create-form" onSubmit={create}><label>Classroom name<input required maxLength={100} value={name} onChange={e => setName(e.target.value)} placeholder="e.g. The Curious Classroom" autoFocus /></label><label>Grade<select value={grade} onChange={e => setGrade(Number(e.target.value))}>{[6, 7, 8, 9, 10, 11, 12].map(g => <option key={g} value={g}>Class {g}</option>)}</select></label><label>Subject<input required maxLength={80} value={subject} onChange={e => setSubject(e.target.value)} list="subjects" /><datalist id="subjects">{["English", "Science", "Mathematics", "Social Science", "Hindi"].map(s => <option key={s}>{s}</option>)}</datalist></label><button className="primary-button" disabled={busy}>{busy ? <LoaderCircle className="spin" size={18} /> : <Plus size={18} />} Create classroom</button></form> : null}
    {classrooms.length ? <div className="classroom-strip"><div><label htmlFor="studio-classroom" className="eyebrow">CURRENT CLASSROOM</label><select id="studio-classroom" value={classroom?.id || ""} onChange={e => { const c = classrooms.find(c => c.id === e.target.value); if (c) void onClassroom(c); }} disabled={busy}>{classrooms.map(c => <option value={c.id} key={c.id}>{c.name} · Class {c.grade} · {c.subject}</option>)}</select></div>{classroom?.code ? <button className="code-button" onClick={() => copy("code", classroom.code!).catch(() => onError(`Classroom code: ${classroom.code}`))}><span>CLASSROOM CODE</span><strong>{classroom.code}</strong>{copied === "code" ? <Check size={16} /> : <span className="copy-label">Copy</span>}</button> : null}</div> : null}
    <div className="studio-grid"><section className="upload-panel"><div className="panel-title"><div className="icon-tile"><Upload size={20} /></div><div><h2>Bring your textbook</h2><p>Official books. Familiar lessons. New possibilities.</p></div></div>
      <label className="field-label">Book or unit title <span>optional</span><input value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Poorvi · Mystery and Magic" maxLength={160} disabled={busy} /></label>
      <button className={`dropzone ${dragging ? "dragging" : ""}`} disabled={busy || !classroom} onClick={() => input.current?.click()} onDragOver={e => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={e => { e.preventDefault(); setDragging(false); if (!busy) void upload(e.dataTransfer.files[0]); }}><div className="upload-icon">{busy ? <LoaderCircle className="spin" size={27} /> : <FolderOpen size={29} />}</div><strong>{busy ? "Making room for new knowledge…" : classroom ? "Drop a textbook here" : "Create your first classroom above"}</strong><span>{busy ? progress : "or click to choose a PDF"}</span><small>PDF · up to 25 MB · English source material</small></button>
      <input ref={input} type="file" accept="application/pdf,.pdf" className="visually-hidden" aria-label="Upload a PDF textbook" onChange={e => void upload(e.target.files?.[0])} disabled={busy} />
      <p className="upload-note"><CheckCircle2 size={16} /> Text PDFs are read right here in your browser; scanned pages are read with OCR. Every answer cites its page.</p>
      {!busy && progress ? <p className="success-message" role="status"><Check size={16} /> {progress}</p> : null}
    </section><aside className="sample-panel"><span className="pill pale">TRY IT OUT</span><div className="sample-book"><BookOpen size={38} /><span>POORVI</span><small>CLASS VIII · ENGLISH</small></div><h3>A little mystery.<br />A little magic.</h3><p>Try Unit 3 of Poorvi, the NCERT Class 8 English reader. 54 pages, ready in seconds.</p><button className="text-button" onClick={() => void sample()} disabled={busy}>Use the sample textbook <ArrowRight size={17} /></button></aside></div>
    <section className="library"><div className="library-heading"><h2>Your textbook shelf <span>{books.length}</span></h2><span>Available across this classroom’s conversations</span></div>{books.length ? books.map(book => <article className="book-row" key={book.id}><div className="book-icon"><FileText size={24} /></div><div className="book-description"><h3>{book.title}</h3><p>{book.page_count} pages <span>·</span> {book.chunk_count} passages <span>·</span> {book.method}</p>{book.warning ? <small>{book.warning}</small> : null}</div><span className={`status-pill ${book.status === "ready" ? "ready" : ""}`}><span />{book.status === "ready" ? "Ready to explore" : book.status === "failed" ? "Processing failed" : "Processing"}</span><div className="book-actions"><a className="icon-button" title="Open original PDF" aria-label={`Open ${book.title}`} href={`/api/v1/documents/${book.id}/file`} target="_blank" rel="noreferrer"><BookOpen size={18} /></a><a className="icon-button" title="Download extracted Markdown" aria-label={`Download extracted Markdown for ${book.title}`} href={`/api/v1/documents/${book.id}/file?format=markdown`} target="_blank" rel="noreferrer"><FileText size={18} /></a>{config.llm && book.status === "ready" && book.embedded_count < book.chunk_count ? <button className="text-button small" disabled={busy} onClick={() => void retryIndex(book)}>Index search</button> : null}<button className="icon-button delete" aria-label={`Remove ${book.title}`} disabled={busy} onClick={() => void remove(book)}><Trash2 size={17} /></button></div></article>) : <div className="empty-shelf"><BookOpen size={26} /><div><strong>A new chapter starts here.</strong><p>Your uploaded textbooks will appear on this shelf.</p></div></div>}</section>
    {classroom ? <section className="student-launch"><Owl size={112} /><div><h2>Your class is ready to ask.</h2><p>Students join with this code, hold Space, and ask out loud. Sahaay answers from your textbook, in their language.</p></div>{classroom.code ? <div className="launch-code"><span>CLASS CODE</span><strong>{classroom.code}</strong></div> : null}<a className="primary-button" href={`/student?code=${encodeURIComponent(classroom.code || "")}`} target="_blank" rel="noreferrer">Launch classroom <ArrowRight size={16} /></a><button className="secondary-button" onClick={() => copy("link", `${location.origin}/student?code=${encodeURIComponent(classroom.code || "")}`).catch(() => onError("Copy the classroom code and use it in the student link."))}>{copied === "link" ? "Copied!" : "Copy student link"}</button></section> : null}
    <div className="connection-row"><span className="eyebrow">CONNECTIONS</span>{[["AI explanations", config.llm], ["Sarvam voice", config.speech], ["Firecrawl OCR", config.ocr]].map(([label, ready]) => <span key={String(label)} className={ready ? "connected" : ""}><i />{label}<small>{ready ? "Connected" : "Not configured"}</small></span>)}</div>
  </div>;
}
