"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, post } from "@/lib/client";
import { createPushToTalk } from "@/lib/push-to-talk.mjs";
import type { Classroom, Config, Message, Textbook, Topic } from "@/lib/types";
import { BookOpen, Mic, Sparkles } from "lucide-react";
import { speechLevel } from "@/lib/speech-level";
import { Owl } from "./owl";
import { useVoice, type Caption } from "./voice";

export function ClassroomView({ classroom, config, books, topic, onTopic, onTopicsRefresh, onError, booting = false, setupError = "" }: {
  classroom: Classroom | null; config: Config; books: Textbook[]; topic: Topic | null; booting?: boolean; setupError?: string;
  onTopic: (topic: Topic) => void; onTopicsRefresh: () => Promise<void>; onError: (message: string) => void;
}) {
  const [pending, setPending] = useState(false), [error, setError] = useState("");
  const [question, setQuestion] = useState(""), [answer, setAnswer] = useState<Message | null>(null);
  const [typing, setTyping] = useState<string | null>(null); // "/" opens a typed question: a fallback when the mic misbehaves
  const sending = useRef(false), active = useRef(true), sessionGeneration = useRef(0), queryAbort = useRef<AbortController | null>(null);
  const selectedTopic = useRef<Topic | null>(topic), askRef = useRef<(text: string) => void>(() => {});
  const scope = useRef({ classroomId: classroom?.id, topicId: topic?.id });
  const ready = books.some(book => book.status === "ready");
  const report = useCallback((message: string) => {
    if (!active.current) return;
    setError(message); onError(message);
    sessionStorage.setItem("sahaay.voice-diagnostic.v1", JSON.stringify({ message, at: Date.now() }));
  }, [onError]);
  const voice = useVoice(classroom?.id, "auto", config.speech, text => askRef.current(text), report);

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; sessionGeneration.current++; queryAbort.current?.abort(); };
  }, []);
  useEffect(() => {
    const changedClass = scope.current.classroomId !== classroom?.id;
    const changedTopic = scope.current.topicId !== topic?.id;
    const internalTopic = !changedClass && topic?.id === selectedTopic.current?.id;
    scope.current = { classroomId: classroom?.id, topicId: topic?.id };
    if (changedClass || changedTopic && !internalTopic) {
      sessionGeneration.current++; queryAbort.current?.abort(); sending.current = false;
      voice.cancelRecording(); voice.stopSpeaking(); setPending(false); setError(""); setQuestion(""); setAnswer(null);
    }
    selectedTopic.current = topic;
  }, [classroom?.id, topic, voice.cancelRecording, voice.stopSpeaking]);
  useEffect(() => { if (error) void voice.sayFeedback(error); }, [error, voice.sayFeedback]);
  useEffect(() => { if (setupError) setError(setupError); }, [setupError]);

  async function ask(text: string) {
    const question = text.trim();
    if (sending.current || !classroom || !question) return;
    sending.current = true; setPending(true); setError(""); voice.stopSpeaking(); setQuestion(question); setAnswer(null);
    let selected = selectedTopic.current;
    const classId = classroom.id;
    const initialEpoch = sessionGeneration.current;
    try {
      if (!selected) {
        selected = await post<Topic>("topics", { classroomId: classId, title: "A new discovery" });
        if (!active.current || initialEpoch !== sessionGeneration.current) return;
        // Record the new topic locally before informing the shell. Its id change
        // must not cancel the first question which created this conversation.
        selectedTopic.current = selected; onTopic(selected);
      }
      const epoch = sessionGeneration.current;
      const controller = new AbortController(); queryAbort.current = controller;
      const answer = await api<Message>("qa", { method: "POST", body: JSON.stringify({ topicId: selected.id, question, language: "auto" }), signal: controller.signal });
      if (!active.current || controller.signal.aborted || epoch !== sessionGeneration.current) return;
      if (answer.mode !== "ai") throw new Error("My explanations aren't connected yet. Please ask your teacher to connect the AI service.");
      if (selected.title === "A new discovery") { selected = { ...selected, title: question.slice(0, 75) }; selectedTopic.current = selected; onTopic(selected); }
      void onTopicsRefresh().catch(() => {});
      if (active.current && !controller.signal.aborted && epoch === sessionGeneration.current) { setAnswer(answer); void voice.play(answer); }
    } catch (exception) {
      if (active.current && !(exception instanceof DOMException && exception.name === "AbortError")) report(exception instanceof Error ? exception.message : "I couldn't answer that just now. Please try again.");
    } finally { if (active.current) { sending.current = false; setPending(false); } }
  }
  useEffect(() => { askRef.current = text => { void ask(text); }; });

  const actions = useRef<{ start: () => void; stop: () => void; cancel: () => void; enabled: () => boolean }>({ start: () => {}, stop: () => {}, cancel: () => {}, enabled: () => true });
  useEffect(() => {
    actions.current = {
      start: () => {
        setError("");
        if (!classroom) { report("Please ask your teacher to open a classroom for me first."); return; }
        if (!ready) { report("I need a textbook before we can begin. Please ask your teacher to add one."); return; }
        if (!config.llm) { report("My explanations aren't connected yet. Please ask your teacher to connect the AI service."); return; }
        void voice.startRecording();
      },
      stop: voice.stopRecording, cancel: voice.cancelRecording,
      enabled: () => !booting && !sending.current && !voice.transcribing && !voice.starting,
    };
  });
  useEffect(() => {
    const keyboard = createPushToTalk({ start: () => actions.current.start(), stop: () => actions.current.stop(), cancel: () => actions.current.cancel(), enabled: () => actions.current.enabled() });
    const hidden = () => { if (document.hidden) { keyboard.cancel(); actions.current.cancel(); } };
    const blur = () => { keyboard.cancel(); actions.current.cancel(); };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") { keyboard.cancel(); actions.current.cancel(); voice.stopSpeaking(); setTyping(null); }
      if (event.key === "/" && !(event.target as HTMLElement | null)?.closest?.("input, textarea")) { event.preventDefault(); setTyping(""); }
    };
    window.addEventListener("keydown", keyboard.keyDown); window.addEventListener("keyup", keyboard.keyUp);
    window.addEventListener("keydown", escape); window.addEventListener("blur", blur); document.addEventListener("visibilitychange", hidden);
    return () => {
      keyboard.cancel(); actions.current.cancel();
      window.removeEventListener("keydown", keyboard.keyDown); window.removeEventListener("keyup", keyboard.keyUp);
      window.removeEventListener("keydown", escape); window.removeEventListener("blur", blur); document.removeEventListener("visibilitychange", hidden);
    };
  }, [voice.stopSpeaking]);

  const state = voice.speaking ? "talking" : voice.recording ? "listening" : pending || voice.transcribing || voice.starting ? "thinking"
    : voice.preparingSpeech ? "happy" : error ? "confused" : "idle"; // happy = answer found, voice loading
  const status = error || (voice.recording ? "Listening. Release Space to ask your question." : pending || voice.transcribing || voice.preparingSpeech ? "Thinking about your question." : "Hold Space to talk to Sahaay. Release to send. Escape stops playback.");
  const answering = voice.speaking && voice.speaking !== "feedback";
  const phase = voice.recording ? "listening" : voice.transcribing || voice.starting ? "hearing" : pending ? "searching" : voice.preparingSpeech ? "found" : answering ? "speaking" : "ready";
  const source = answer?.sources[0];
  return <main className="student-stage" aria-label="Sahaay classroom. Hold Space to talk, release to send." aria-busy={booting || pending || voice.transcribing}>
    <header className="stage-top">
      <span className="stage-brand">sahaay<span>✦</span></span>
      {classroom && <span className="stage-class"><strong>{classroom.name}</strong><span>Class {classroom.grade} · {classroom.subject}</span>
        {ready && <span className="stage-books"><BookOpen size={14} /> {books.filter(book => book.status === "ready").length} textbook{books.filter(book => book.status === "ready").length === 1 ? "" : "s"}</span>}</span>}
    </header>
    <section className="stage-center">
      {question && <p className="ask-bubble" key={question}><small>You asked</small>{question}</p>}
      <Owl state={state} size={question ? "min(36vh, 64vw, 400px)" : "min(52vh, 72vw, 460px)"} />
    </section>
    <section className="stage-say" aria-hidden>
      {error ? <p className="stage-note" key={error}>{error}</p>
        : voice.caption ? <Subtitle caption={voice.caption} />
        : answer && !pending ? <div className="stage-after" key={answer.id}>
          {answer.suggested_follow_up && <p className="follow-up">Try asking: <b>{answer.suggested_follow_up}</b></p>}
        </div> : null}
      {source && !error && <a className="source-chip" key={source.id} href={source.url} target="_blank" rel="noreferrer"><BookOpen size={14} /> From {source.title}, page {source.pageLabel}</a>}
    </section>
    <footer className="talk-bar">
      {typing !== null ? <form className="talk-button talk-type" onSubmit={event => { event.preventDefault(); if (typing.trim()) void ask(typing); setTyping(null); }}>
        <input autoFocus value={typing} onChange={event => setTyping(event.target.value)} placeholder="Type a question, then press Enter" aria-label="Type a question" maxLength={300} />
      </form> : <button type="button" className="talk-button" data-phase={phase} disabled={booting}
        onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); if (actions.current.enabled()) actions.current.start(); }}
        onPointerUp={() => actions.current.stop()} onPointerCancel={() => actions.current.cancel()}>
        {phase === "listening" ? <><LevelMeter /> Listening… let go to send</>
          : phase === "hearing" ? <><Working /> Catching your words</>
          : phase === "searching" ? <><Working /> Looking through your textbook</>
          : phase === "found" ? <><Sparkles size={16} /> Found it!</>
          : phase === "speaking" ? <><kbd>Esc</kbd> to stop</>
          : <><kbd>Space</kbd> Hold to ask Sahaay <Mic size={16} /></>}
      </button>}
    </footer>
    <span className="visually-hidden" role="status" aria-live="polite">{status}</span>
  </main>;
}

// Words light up in step with the voice: each word's delay is its share of the characters before it.
function Subtitle({ caption }: { caption: Caption }) {
  const words = caption.text.split(/\s+/).filter(Boolean);
  const total = words.reduce((sum, word) => sum + word.length + 1, 0);
  const starts = words.map((_, i) => words.slice(0, i).reduce((sum, word) => sum + word.length + 1, 0) / total * caption.duration);
  return <p className="stage-caption" key={caption.key}>{words.map((word, i) => <span key={i} style={{ animationDelay: `${starts[i]}s` }}>{word} </span>)}</p>;
}
function LevelMeter() {
  const meter = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let frame = 0;
    const tick = () => { frame = requestAnimationFrame(tick); meter.current?.style.setProperty("--level", String(speechLevel() ?? 0)); };
    tick(); return () => cancelAnimationFrame(frame);
  }, []);
  return <span className="level-meter" ref={meter} aria-hidden>{[0, 1, 2, 3, 4].map(i => <i key={i} />)}</span>;
}
const Working = () => <span className="working" aria-hidden><i /><i /><i /></span>;
