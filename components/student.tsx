"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, post } from "@/lib/client";
import type { Classroom, Config, Textbook, Topic } from "@/lib/types";
import { ClassroomView } from "./classroom";

const initialConfig: Config = { llm: false, speech: false, ocr: false, teacher: false, user: null };

// This page has no dependency on Teacher Studio or its navigation/layout.
export function StudentApp() {
  const [config, setConfig] = useState(initialConfig), [classroom, setClassroom] = useState<Classroom | null>(null);
  const [books, setBooks] = useState<Textbook[]>([]), [topic, setTopic] = useState<Topic | null>(null);
  const [booting, setBooting] = useState(true), [error, setError] = useState("");
  const active = useRef<string | null>(null);
  const onError = useCallback((message: string) => setError(message), []);
  const onTopicsRefresh = useCallback(async () => {}, []);
  const onTopic = useCallback((selected: Topic) => {
    setTopic(selected);
    if (active.current) sessionStorage.setItem(`sahaay.topic.v1.${active.current}`, selected.id);
  }, []);
  useEffect(() => {
    let live = true;
    const parameters = new URLSearchParams(location.search);
    (async () => {
      try {
        const cfg = await api<Config>("config"); if (!live) return; setConfig(cfg);
        const code = parameters.get("code");
        const id = parameters.get("classroom") || sessionStorage.getItem("sahaay.classroom.v1");
        if (!code && !id) throw new Error("Please ask your teacher to open your classroom link first.");
        const selected = code ? await post<Classroom>("classrooms/join", { code }) : await api<Classroom>(`classrooms/${encodeURIComponent(id!)}`);
        if (!live) return;
        active.current = selected.id; setClassroom(selected); sessionStorage.setItem("sahaay.classroom.v1", selected.id);
        const [documents, topics] = await Promise.all([api<Textbook[]>(`textbooks?classroomId=${selected.id}`), api<Topic[]>(`topics?classroomId=${selected.id}`)]);
        if (!live) return;
        setBooks(documents);
        const wantedTopic = parameters.get("topic") || sessionStorage.getItem(`sahaay.topic.v1.${selected.id}`);
        setTopic(topics.find(t => t.id === wantedTopic) || topics[0] || null);
        // Remove the classroom access code once the scoped session is established.
        const clean = new URLSearchParams({ classroom: selected.id });
        if (parameters.get("topic")) clean.set("topic", parameters.get("topic")!);
        history.replaceState(null, "", `/student?${clean}`);
      } catch (exception) { if (live) onError(exception instanceof Error ? exception.message : "Please ask your teacher to reopen this classroom."); }
      finally { if (live) setBooting(false); }
    })();
    return () => { live = false; active.current = null; };
  }, [onError]);
  return <ClassroomView classroom={classroom} config={config} books={books} topic={topic} onTopic={onTopic} onTopicsRefresh={onTopicsRefresh} onError={onError} booting={booting} setupError={error} />;
}
