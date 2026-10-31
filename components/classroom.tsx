"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, post } from "@/lib/client";
import { createPushToTalk } from "@/lib/push-to-talk.mjs";
import type { Classroom, Config, Message, Textbook, Topic } from "@/lib/types";
import { Owl } from "./owl";
import { useVoice } from "./voice";

export function ClassroomView({ classroom, config, books, topic, onTopic, onTopicsRefresh, onError, booting = false, setupError = "" }: {
  classroom: Classroom | null; config: Config; books: Textbook[]; topic: Topic | null; booting?: boolean; setupError?: string;
  onTopic: (topic: Topic) => void; onTopicsRefresh: () => Promise<void>; onError: (message: string) => void;
}) {
  const [pending, setPending] = useState(false), [error, setError] = useState("");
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
      voice.cancelRecording(); voice.stopSpeaking(); setPending(false); setError("");
    }
    selectedTopic.current = topic;
  }, [classroom?.id, topic, voice.cancelRecording, voice.stopSpeaking]);
  useEffect(() => { if (error) void voice.sayFeedback(error); }, [error, voice.sayFeedback]);
  useEffect(() => { if (setupError) setError(setupError); }, [setupError]);

  async function ask(text: string) {
    const question = text.trim();
    if (sending.current || !classroom || !question) return;
    sending.current = true; setPending(true); setError(""); voice.stopSpeaking();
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
      if (active.current && !controller.signal.aborted && epoch === sessionGeneration.current) void voice.play(answer);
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
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { keyboard.cancel(); actions.current.cancel(); voice.stopSpeaking(); } };
    window.addEventListener("keydown", keyboard.keyDown); window.addEventListener("keyup", keyboard.keyUp);
    window.addEventListener("keydown", escape); window.addEventListener("blur", blur); document.addEventListener("visibilitychange", hidden);
    return () => {
      keyboard.cancel(); actions.current.cancel();
      window.removeEventListener("keydown", keyboard.keyDown); window.removeEventListener("keyup", keyboard.keyUp);
      window.removeEventListener("keydown", escape); window.removeEventListener("blur", blur); document.removeEventListener("visibilitychange", hidden);
    };
  }, [voice.stopSpeaking]);

  const state = voice.speaking ? "talking" : voice.recording ? "listening" : pending || voice.transcribing || voice.starting || voice.preparingSpeech ? "thinking" : "teaching";
  const status = error || (voice.recording ? "Listening. Release Space to ask your question." : pending || voice.transcribing || voice.preparingSpeech ? "Thinking about your question." : "Hold Space to talk to Sahaay. Release to send. Escape stops playback.");
  return <main className="student-stage" aria-label="Sahaay classroom. Hold Space to talk, release to send." aria-busy={booting || pending || voice.transcribing}>
    <Owl state={state} size="min(76vmin, 520px)" />
    <span className="visually-hidden" role="status" aria-live="polite">{status}</span>
  </main>;
}
