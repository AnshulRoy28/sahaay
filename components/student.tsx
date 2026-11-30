"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, post } from "@/lib/client";
import type { Classroom, Config, Textbook, Topic } from "@/lib/types";
import { ClassroomView } from "./classroom";
import { Owl } from "./owl";

const initialConfig: Config = { llm: false, speech: false, ocr: false, teacher: false, user: null };
const CODE_KEY = "sahaay.classcode.v1";
const savedCode = () => { try { return localStorage.getItem(CODE_KEY) || ""; } catch { return ""; } };
const message = (e: unknown) => e instanceof Error ? e.message : "Please ask your teacher to reopen this classroom.";

// Joins with a class code and remembers it on this device; forgets it only when the server rejects the code itself.
async function join(code: string) {
  try {
    const classroom = await post<Classroom>("classrooms/join", { code });
    try { localStorage.setItem(CODE_KEY, code); } catch { /* storage blocked: student re-enters next launch */ }
    return classroom;
  } catch (e) {
    if ([400, 404].includes((e as { status?: number }).status ?? 0)) try { localStorage.removeItem(CODE_KEY); } catch { /* ignore */ }
    throw e;
  }
}

// This page has no dependency on Teacher Studio or its navigation/layout.
export function StudentApp() {
  const [config, setConfig] = useState(initialConfig), [classroom, setClassroom] = useState<Classroom | null>(null);
  const [books, setBooks] = useState<Textbook[]>([]), [topic, setTopic] = useState<Topic | null>(null);
  const [booting, setBooting] = useState(true), [error, setError] = useState("");
  const [gate, setGate] = useState<{ code: string; error: string } | null>(null), [joining, setJoining] = useState(false);
  const active = useRef<string | null>(null);
  const onError = useCallback((message: string) => setError(message), []);
  const onTopicsRefresh = useCallback(async () => {}, []);
  const onTopic = useCallback((selected: Topic) => {
    setTopic(selected);
    if (active.current) sessionStorage.setItem(`sahaay.topic.v1.${active.current}`, selected.id);
  }, []);
  const enter = useCallback(async (selected: Classroom, live: () => boolean = () => true) => {
    const parameters = new URLSearchParams(location.search);
    active.current = selected.id; setClassroom(selected); sessionStorage.setItem("sahaay.classroom.v1", selected.id);
    const [documents, topics] = await Promise.all([api<Textbook[]>(`textbooks?classroomId=${selected.id}`), api<Topic[]>(`topics?classroomId=${selected.id}`)]);
    if (!live()) return;
    setBooks(documents);
    const wantedTopic = parameters.get("topic") || sessionStorage.getItem(`sahaay.topic.v1.${selected.id}`);
    setTopic(topics.find(t => t.id === wantedTopic) || topics[0] || null);
    // Remove the classroom access code once the scoped session is established.
    const clean = new URLSearchParams({ classroom: selected.id });
    if (parameters.get("topic")) clean.set("topic", parameters.get("topic")!);
    history.replaceState(null, "", `/student?${clean}`);
  }, []);
  useEffect(() => {
    let live = true;
    const parameters = new URLSearchParams(location.search);
    (async () => {
      try {
        const cfg = await api<Config>("config"); if (!live) return; setConfig(cfg);
        const code = parameters.get("code") || savedCode(), id = parameters.get("classroom");
        if (code) {
          try { const selected = await join(code); if (live) await enter(selected, () => live); }
          catch (exception) { if (live) setGate({ code, error: message(exception) }); }
        } else if (id) await enter(await api<Classroom>(`classrooms/${encodeURIComponent(id)}`), () => live); // teacher preview
        else setGate({ code: "", error: "" });
      } catch (exception) { if (live) onError(message(exception)); }
      finally { if (live) setBooting(false); }
    })();
    return () => { live = false; active.current = null; };
  }, [enter, onError]);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!gate?.code.trim() || joining) return;
    setJoining(true);
    try { const selected = await join(gate.code.trim()); setGate(null); setError(""); await enter(selected); }
    catch (exception) { setGate({ code: gate.code, error: message(exception) }); }
    finally { setJoining(false); }
  }
  if (gate) return <main className="student-stage gate-stage">
    <form className="class-gate" onSubmit={submit}>
      <Owl size="min(32vh, 240px)" />
      <h1 className="gate-title">sahaay<span>✦</span></h1>
      <p className="gate-tagline">A little help. A lot of wonder.</p>
      <label className="field-label">Class code
        <input value={gate.code} onChange={e => setGate({ code: e.target.value.toUpperCase(), error: "" })} placeholder="e.g. 4F7K2Q9B"
          autoFocus autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={20} aria-invalid={!!gate.error} />
      </label>
      {gate.error && <p role="alert">{gate.error}</p>}
      <button className="primary-button" disabled={joining || !gate.code.trim()}>{joining ? "Joining…" : "Join class"}</button>
    </form>
  </main>;
  return <ClassroomView classroom={classroom} config={config} books={books} topic={topic} onTopic={onTopic} onTopicsRefresh={onTopicsRefresh} onError={onError} booting={booting} setupError={error} />;
}
