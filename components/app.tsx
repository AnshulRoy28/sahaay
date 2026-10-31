"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, BookOpen, Check, CircleHelp, GraduationCap, Hash, Heart, LoaderCircle, LogOut, Menu, MessageCircle, Plus, X } from "lucide-react";
import { api, post } from "@/lib/client";
import type { Classroom, Config, Textbook, Topic } from "@/lib/types";
import { Owl } from "./owl";
import { ClassroomView } from "./classroom";
import { Studio } from "./studio";

const initialConfig: Config = { llm: false, speech: false, ocr: false, teacher: false, user: null };
export function SahaayApp() {
  const [view, setView] = useState<"classroom" | "teacher">("classroom"), [config, setConfig] = useState(initialConfig), [classrooms, setClassrooms] = useState<Classroom[]>([]), [classroom, setClassroom] = useState<Classroom | null>(null), [books, setBooks] = useState<Textbook[]>([]), [topics, setTopics] = useState<Topic[]>([]), [topic, setTopic] = useState<Topic | null>(null);
  const [error, setError] = useState(""), [booting, setBooting] = useState(true), [joining, setJoining] = useState(false), [joinBusy, setJoinBusy] = useState(false), [code, setCode] = useState(""), [mobileNav, setMobileNav] = useState(false), [copied, setCopied] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null), activeId = useRef<string | null>(null), loadGeneration = useRef(0);
  const onError = useCallback((text: string) => setError(text), []);
  const loadClassroom = useCallback(async (selected: Classroom) => {
    const generation = ++loadGeneration.current;
    activeId.current = selected.id; setClassroom(selected); setBooks([]); setTopics([]); setTopic(null);
    sessionStorage.setItem("sahaay.classroom.v1", selected.id);
    const [documents, conversations] = await Promise.all([api<Textbook[]>(`textbooks?classroomId=${selected.id}`), api<Topic[]>(`topics?classroomId=${selected.id}`)]);
    if (generation !== loadGeneration.current) return;
    setBooks(documents); setTopics(conversations); setTopic(conversations[0] || null);
  }, []);
  const refreshTopics = useCallback(async () => { const id = activeId.current; if (!id) return; const rows = await api<Topic[]>(`topics?classroomId=${id}`); if (activeId.current === id) setTopics(rows); }, []);
  const refresh = useCallback(async () => {
    const id = activeId.current;
    const [cfg, docs] = await Promise.all([api<Config>("config"), id ? api<Textbook[]>(`textbooks?classroomId=${id}`) : Promise.resolve([])]);
    setConfig(cfg); if (activeId.current === id) setBooks(docs);
    if (cfg.teacher) setClassrooms(await api<Classroom[]>("classrooms"));
  }, []);
  useEffect(() => {
    let live = true;
    if (new URLSearchParams(location.search).get("view") === "teacher") setView("teacher");
    (async () => {
      try {
        const cfg = await api<Config>("config"); if (!live) return; setConfig(cfg);
        const own = cfg.teacher ? await api<Classroom[]>("classrooms") : []; if (!live) return; setClassrooms(own);
        const saved = sessionStorage.getItem("sahaay.classroom.v1");
        let selected = own.find(c => c.id === saved) || own[0];
        if (!selected && saved) { try { selected = await api<Classroom>(`classrooms/${saved}`); } catch { sessionStorage.removeItem("sahaay.classroom.v1"); } }
        if (selected && live) await loadClassroom(selected);
      } catch (e) { if (live) onError(e instanceof Error ? e.message : "The classroom could not open."); }
      finally { if (live) setBooting(false); }
    })();
    return () => { live = false; };
  }, [loadClassroom, onError]);
  useEffect(() => { if (joining) dialog.current?.showModal(); else dialog.current?.close(); }, [joining]);
  async function join(event: React.FormEvent) {
    event.preventDefault(); setJoinBusy(true); setError("");
    try { const selected = await post<Classroom>("classrooms/join", { code }); await loadClassroom(selected); setJoining(false); setCode(""); setView("classroom"); }
    catch (e) { onError(e instanceof Error ? e.message : "The classroom couldn't be joined."); }
    finally { setJoinBusy(false); }
  }
  async function selectClassroom(selected: Classroom) { try { await loadClassroom(selected); await refresh(); } catch (e) { onError(e instanceof Error ? e.message : "Could not open this classroom."); } }
  function changeView(next: "classroom" | "teacher") { setView(next); setMobileNav(false); history.replaceState(null, "", next === "teacher" ? "?view=teacher" : "/"); }
  function newConversation() { setTopic(null); changeView("classroom"); }
  return <div className="app-shell">
    <aside className={`sidebar ${mobileNav ? "mobile-open" : ""}`}><a className="brand" href="/" aria-label="Sahaay home"><div className="brand-mark"><Owl size={43} /></div><div><strong>sahaay<span>✦</span></strong><small>A LITTLE HELP. A LOT OF WONDER.</small></div></a><button className="mobile-close icon-button" aria-label="Close navigation" onClick={() => setMobileNav(false)}><X size={20} /></button>
      <div className="nav-caption">LET’S MAKE ROOM FOR CURIOSITY</div><nav className="main-nav" aria-label="Main navigation"><button className={view === "classroom" ? "active" : ""} onClick={() => changeView("classroom")}><MessageCircle size={19} /><span>Student Classroom</span>{view === "classroom" ? <span className="nav-active-dot" /> : null}</button><button className={view === "teacher" ? "active" : ""} onClick={() => changeView("teacher")}><GraduationCap size={21} /><span>Teacher Studio</span>{view === "teacher" ? <span className="nav-active-dot" /> : null}</button></nav>
      <section className="sidebar-classroom"><div className="sidebar-card-label"><span className="live-dot" /> OUR CLASSROOM <button aria-label="Join another classroom" onClick={() => setJoining(true)}><Plus size={15} /></button></div>{classroom ? <><h2>{classroom.name}</h2><p>Class {classroom.grade} <span>·</span> {classroom.subject}</p><div className="classroom-divider" /><div className="classroom-book-count"><BookOpen size={14} /><span>{books.filter(b => b.status === "ready").length} textbook{books.length === 1 ? "" : "s"} to explore</span><span className="small-arrow">↗</span></div></> : <><h2>A seat for every curious mind.</h2><p>Your classroom is one code away.</p><button className="sidebar-join" onClick={() => setJoining(true)}>Join with a code <ArrowRight size={14} /></button></>}</section>
      <div className="topics-heading"><span>OUR DISCOVERIES</span><button aria-label="Start a new topic" onClick={newConversation}><Plus size={17} /></button></div><div className="topic-list">{topics.length ? topics.map(t => <button key={t.id} className={topic?.id === t.id && view === "classroom" ? "selected" : ""} onClick={() => { setTopic(t); changeView("classroom"); }}><MessageCircle size={14} /><span>{t.title}</span></button>) : <p>A new topic, a new adventure.<br />Your conversations will live here.</p>}</div>
      <div className="sidebar-bottom"><div className="curiosity-note"><div className="little-flower">✽</div><p>You don’t have to know.<br /><strong>You just have to wonder.</strong></p></div><div className="sidebar-footer"><span className="footer-avatar">{config.user?.name.slice(0, 1).toUpperCase() || "S"}</span><div><strong>{config.teacher ? "Teacher workspace" : "Our learning space"}</strong><small>{config.teacher ? config.user?.email : "Made for curious minds"}</small></div>{config.user ? <a href="/signout-with-chatgpt?return_to=/" target="_top" aria-label="Sign out" title="Sign out"><LogOut size={16} /></a> : <Heart size={15} />}</div></div>
    </aside>
    {mobileNav ? <button className="nav-backdrop" aria-label="Close navigation" onClick={() => setMobileNav(false)} /> : null}
    <div className="main-shell"><header className="topbar"><div className="breadcrumb"><button className="mobile-menu icon-button" onClick={() => setMobileNav(true)} aria-label="Open navigation"><Menu size={21} /></button><span className="breadcrumb-icon">{view === "classroom" ? <MessageCircle size={17} /> : <GraduationCap size={20} />}</span><span>{view === "classroom" ? "Student Classroom" : "Teacher Studio"}</span><span className="breadcrumb-slash">/</span><strong>{classroom ? `Class ${classroom.grade} ${classroom.subject}` : "Welcome to Sahaay"}</strong></div><div className="topbar-right">{classroom?.code ? <button className="topbar-code" onClick={async () => { try { await navigator.clipboard.writeText(classroom.code!); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { setError(`Classroom code: ${classroom.code}`); } }}><Hash size={13} />{copied ? "Copied!" : classroom.code}{copied ? <Check size={12} /> : null}</button> : null}<span className="availability"><i /> Here whenever you’re curious</span></div></header>
      {error ? <div className="error-banner" role="alert"><CircleHelp size={18} /><span>{error}</span><button aria-label="Dismiss message" onClick={() => setError("")}><X size={17} /></button></div> : null}
      <main>{booting ? <div className="boot-state"><Owl size={120} state="reading" /><p><LoaderCircle size={16} className="spin" /> Opening a world of discovery…</p></div> : view === "teacher" ? <Studio config={config} classroom={classroom} classrooms={classrooms} books={books} onClassroom={selectClassroom} onRefresh={refresh} onError={onError} /> : <ClassroomView classroom={classroom} config={config} books={books} topic={topic} onTopic={setTopic} onTopicsRefresh={refreshTopics} onJoin={() => setJoining(true)} onStudio={() => changeView("teacher")} onError={onError} />}</main>
      <footer className="app-footer"><span>sahaay <span>✦</span> Learning feels better together.</span><span>Made with a little care, for a lot of curiosity.</span></footer>
    </div>
    <dialog ref={dialog} className="join-dialog" onCancel={() => setJoining(false)} onClick={e => { if (e.target === e.currentTarget) setJoining(false); }}><form onSubmit={join}><button className="dialog-close icon-button" type="button" onClick={() => setJoining(false)} aria-label="Close join classroom"><X size={20} /></button><div className="join-owl"><Owl size={100} /></div><span className="eyebrow">THERE’S A PLACE FOR YOU HERE</span><h2>Come on in, curious mind.</h2><p>Enter the classroom code your teacher shared.</p><label htmlFor="classroom-code">Classroom code</label><input id="classroom-code" value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder="e.g. A1B2C3D4" maxLength={20} minLength={4} required autoComplete="off" spellCheck={false} autoFocus /><button className="primary-button" disabled={joinBusy}>{joinBusy ? <LoaderCircle className="spin" size={18} /> : <>Let’s explore <ArrowRight size={18} /></>}</button>{error ? <p className="dialog-error" role="alert">{error}</p> : null}<small>No student account needed. Just a little curiosity.</small></form></dialog>
  </div>;
}
