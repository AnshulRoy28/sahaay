"use client";
import { useEffect, useRef, useState } from "react";
import { api, post } from "@/lib/client";
import type { Message } from "@/lib/types";

export function useVoice(classroomId: string | undefined, language: string, sarvam: boolean, onTranscript: (text: string) => void, onError: (text: string) => void) {
  const [recording, setRecording] = useState(false), [transcribing, setTranscribing] = useState(false), [speaking, setSpeaking] = useState<string | null>(null);
  const recorder = useRef<MediaRecorder | null>(null), stream = useRef<MediaStream | null>(null), timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null), mounted = useRef(true), generation = useRef(0);
  function stopSpeaking() { generation.current++; audio.current?.pause(); audio.current = null; window.speechSynthesis?.cancel(); setSpeaking(null); }
  function stopRecording() { if (recorder.current?.state === "recording") recorder.current.stop(); if (timer.current) clearTimeout(timer.current); setRecording(false); }
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false; generation.current++;
      if (timer.current) clearTimeout(timer.current);
      if (recorder.current) recorder.current.onstop = null;
      if (recorder.current?.state === "recording") recorder.current.stop();
      stream.current?.getTracks().forEach(t => t.stop()); audio.current?.pause(); window.speechSynthesis?.cancel();
    };
  }, []);
  useEffect(() => { stopSpeaking(); stopRecording(); stream.current?.getTracks().forEach(t => t.stop()); }, [classroomId]); // Stop media on classroom changes.
  async function record() {
    if (recording) { stopRecording(); return; }
    if (!sarvam) { onError("Voice input will be available when Sarvam is connected. You can type your question below."); return; }
    if (!classroomId || transcribing) return;
    stopSpeaking();
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error("This browser doesn't support microphone recording. Please type your question.");
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find(t => MediaRecorder.isTypeSupported(t));
      const media = new MediaRecorder(stream.current, mimeType ? { mimeType } : undefined);
      recorder.current = media;
      const parts: Blob[] = [];
      media.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
      media.onstop = async () => {
        stream.current?.getTracks().forEach(t => t.stop());
        if (!mounted.current) return;
        setRecording(false); setTranscribing(true);
        const form = new FormData(); form.set("classroomId", classroomId); form.set("language", language);
        form.set("file", new Blob(parts, { type: media.mimeType }), media.mimeType.includes("mp4") ? "question.mp4" : "question.webm");
        try { const result = await api<{ transcript: string }>("speech/transcribe", { method: "POST", body: form }); if (mounted.current) onTranscript(result.transcript); }
        catch (e) { if (mounted.current) onError(e instanceof Error ? e.message : "Recording could not be transcribed."); }
        finally { if (mounted.current) setTranscribing(false); }
      };
      media.start(); setRecording(true); timer.current = setTimeout(stopRecording, 25000);
    } catch (error) { stream.current?.getTracks().forEach(t => t.stop()); onError(error instanceof Error ? error.message : "Microphone access wasn't available."); }
  }
  async function play(message: Message) {
    if (speaking === message.id) { stopSpeaking(); return; }
    stopSpeaking(); const current = generation.current;
    try {
      if (sarvam) {
        const result = await post<{ audios: string[] }>("speech/synthesize", { messageId: message.id });
        for (const encoded of result.audios) {
          if (generation.current !== current || !mounted.current) return;
          const element = new Audio(`data:audio/wav;base64,${encoded}`); audio.current = element;
          element.onplaying = () => { if (generation.current === current) setSpeaking(message.id); };
          await new Promise<void>((resolve, reject) => { element.onended = () => resolve(); element.onerror = () => reject(new Error("Audio could not play.")); element.play().catch(reject); });
        }
      } else {
        if (!window.speechSynthesis) throw new Error("Read-aloud isn't available in this browser.");
        if (generation.current !== current || !mounted.current) return;
        const utterance = new SpeechSynthesisUtterance(message.content);
        utterance.onstart = () => { if (generation.current === current) setSpeaking(message.id); };
        utterance.lang = message.language === "hi" ? "hi-IN" : "en-IN"; utterance.rate = .9;
        const voices = speechSynthesis.getVoices();
        const voice = voices.find(v => v.lang.startsWith(message.language)); if (voice) utterance.voice = voice;
        if (message.language === "hi" && !voice) throw new Error("This device has no Hindi reading voice. Connect Sarvam for Hindi audio.");
        await new Promise<void>((resolve, reject) => { utterance.onend = () => resolve(); utterance.onerror = e => e.error === "canceled" || e.error === "interrupted" ? resolve() : reject(new Error("Read-aloud was interrupted.")); speechSynthesis.speak(utterance); });
      }
    } catch (e) { if (generation.current === current) onError(e instanceof Error ? e.message : "Audio could not play."); }
    finally { if (mounted.current && generation.current === current) setSpeaking(null); }
  }
  return { recording, transcribing, speaking, record, play, stopSpeaking };
}
