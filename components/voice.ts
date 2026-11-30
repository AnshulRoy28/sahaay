"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import { setSpeechAnalyser } from "@/lib/speech-level";
import type { Message } from "@/lib/types";

/** The words being spoken right now and how long their audio lasts, for synced subtitles. */
export type Caption = { key: number; text: string; duration: number };
type Capture = { id: number; released: boolean; discard: boolean; startedAt: number; stream?: MediaStream; media?: MediaRecorder };

export function useVoice(classroomId: string | undefined, language: string, sarvam: boolean, onTranscript: (text: string) => void, onError: (text: string) => void) {
  const [recording, setRecording] = useState(false), [starting, setStarting] = useState(false), [transcribing, setTranscribing] = useState(false);
  const [speaking, setSpeaking] = useState<string | null>(null), [preparingSpeech, setPreparingSpeech] = useState(false);
  const [caption, setCaption] = useState<Caption | null>(null), captionKey = useRef(0);
  const showCaption = useCallback((text: string, duration: number) => setCaption({ key: ++captionKey.current, text, duration }), []);
  const callbacks = useRef({ onTranscript, onError });
  const capture = useRef<Capture | null>(null), captureId = useRef(0), timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sttAbort = useRef<AbortController | null>(null), ttsAbort = useRef<AbortController | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null), finishPlayback = useRef<(() => void) | null>(null), generation = useRef(0), mounted = useRef(false);
  const playbackContext = useRef<AudioContext | null>(null), playbackSource = useRef<AudioBufferSourceNode | null>(null), analyser = useRef<AnalyserNode | null>(null);
  useEffect(() => { callbacks.current = { onTranscript, onError }; }, [onTranscript, onError]);

  const stopSpeaking = useCallback(() => {
    generation.current++; ttsAbort.current?.abort(); ttsAbort.current = null;
    if (playbackSource.current) { try { playbackSource.current.stop(); } catch {} playbackSource.current.disconnect(); playbackSource.current = null; }
    if (audio.current) { audio.current.pause(); audio.current.removeAttribute("src"); audio.current = null; }
    finishPlayback.current?.(); finishPlayback.current = null;
    window.speechSynthesis?.cancel();
    if (mounted.current) { setSpeaking(null); setPreparingSpeech(false); setCaption(null); }
  }, []);
  const cancelRecording = useCallback(() => {
    captureId.current++;
    const current = capture.current; capture.current = null;
    if (timer.current) clearTimeout(timer.current);
    sttAbort.current?.abort(); sttAbort.current = null;
    if (current) {
      setSpeechAnalyser(null);
      current.discard = true; current.released = true;
      if (current.media) { current.media.onstop = null; if (current.media.state === "recording") current.media.stop(); }
      current.stream?.getTracks().forEach(track => track.stop());
    }
    if (mounted.current) { setRecording(false); setStarting(false); setTranscribing(false); }
  }, []);
  const stopRecording = useCallback(() => {
    const current = capture.current;
    if (!current) return;
    // This also marks a pending getUserMedia request as released. When permission
    // resolves, its tracks are closed instead of starting an unattended recorder.
    current.released = true;
    if (timer.current) clearTimeout(timer.current);
    if (current.media?.state === "recording") {
      if (performance.now() - current.startedAt < 250) current.discard = true;
      current.media.stop();
    }
    if (mounted.current) setRecording(false);
  }, []);

  const startRecording = useCallback(async () => {
    if (capture.current) return;
    stopSpeaking();
    if (!sarvam) { callbacks.current.onError("My voice connection isn't ready yet. Please ask your teacher to connect it."); return; }
    if (!classroomId) { callbacks.current.onError("Please ask your teacher to open a classroom for me first."); return; }
    // Unlock Web Audio in the Space key gesture, before permission/network awaits.
    // This lets a later synthesized answer play on browsers with autoplay limits.
    if (window.AudioContext) {
      try {
        if (!playbackContext.current || playbackContext.current.state === "closed") playbackContext.current = new AudioContext();
        void playbackContext.current.resume().catch(() => {});
      } catch { /* HTML audio remains a fallback if Web Audio is unavailable. */ }
    }
    const current: Capture = { id: ++captureId.current, released: false, discard: false, startedAt: 0 };
    capture.current = current; setStarting(true);
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error("This browser cannot record your microphone. Please ask your teacher for help.");
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true }); current.stream = stream;
      if (!mounted.current || current.released || capture.current !== current) {
        stream.getTracks().forEach(track => track.stop());
        if (capture.current === current) { capture.current = null; setStarting(false); }
        return;
      }
      const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find(type => MediaRecorder.isTypeSupported(type));
      const media = new MediaRecorder(stream, mimeType ? { mimeType } : undefined); current.media = media;
      // Meter the microphone (never routed to the speakers) so the stage can show the student's voice level.
      const context = playbackContext.current;
      if (context?.state === "running") { const meter = context.createAnalyser(); meter.fftSize = 512; context.createMediaStreamSource(stream).connect(meter); setSpeechAnalyser(meter); }
      const parts: Blob[] = [];
      media.ondataavailable = event => { if (event.data.size) parts.push(event.data); };
      media.onstop = async () => {
        setSpeechAnalyser(null);
        stream.getTracks().forEach(track => track.stop());
        if (timer.current) clearTimeout(timer.current);
        if (!mounted.current || capture.current !== current) return;
        setRecording(false); setStarting(false);
        const blob = new Blob(parts, { type: media.mimeType });
        if (current.discard || !blob.size) { capture.current = null; return; }
        setTranscribing(true);
        const controller = new AbortController(); sttAbort.current = controller;
        const form = new FormData(); form.set("classroomId", classroomId); form.set("language", language);
        form.set("file", blob, media.mimeType.includes("mp4") ? "question.mp4" : "question.webm");
        try {
          const result = await api<{ transcript: string }>("speech/transcribe", { method: "POST", body: form, signal: controller.signal });
          if (mounted.current && capture.current === current) callbacks.current.onTranscript(result.transcript);
        } catch (error) {
          if (mounted.current && !controller.signal.aborted && capture.current === current) callbacks.current.onError(error instanceof Error ? error.message : "I couldn't hear that. Please try again.");
        } finally {
          if (mounted.current && capture.current === current) { capture.current = null; setTranscribing(false); }
        }
      };
      current.startedAt = performance.now(); media.start(); setStarting(false); setRecording(true);
      timer.current = setTimeout(stopRecording, 25000);
    } catch (error) {
      current.stream?.getTracks().forEach(track => track.stop());
      if (mounted.current && capture.current === current) {
        capture.current = null; setStarting(false); setRecording(false);
        if (!current.released) callbacks.current.onError(error instanceof Error ? error.message : "Microphone access wasn't available.");
      }
    }
  }, [classroomId, language, sarvam, stopRecording, stopSpeaking]);

  const deviceSpeech = useCallback(async (text: string, languageCode: string, id: string, current: number) => {
    setSpeechAnalyser(null);
    if (!window.speechSynthesis) throw new Error("This device cannot play speech. Please ask your teacher for help.");
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = languageCode === "hi" ? "hi-IN" : "en-IN"; utterance.rate = .9;
    const voice = speechSynthesis.getVoices().find(item => item.lang.startsWith(languageCode)); if (voice) utterance.voice = voice;
    if (languageCode === "hi" && !voice) throw new Error("This device has no Hindi reading voice. Please connect Sarvam for Hindi audio.");
    utterance.onstart = () => { if (generation.current === current && mounted.current) { setPreparingSpeech(false); setSpeaking(id); } };
    await new Promise<void>((resolve, reject) => {
      finishPlayback.current = resolve;
      utterance.onend = () => resolve();
      utterance.onerror = event => event.error === "canceled" || event.error === "interrupted" ? resolve() : reject(new Error("Speech playback was interrupted. Please try again."));
      speechSynthesis.speak(utterance);
    });
  }, []);
  const play = useCallback(async (message: Message) => {
    stopSpeaking(); const current = generation.current; setPreparingSpeech(true);
    try {
      if (sarvam) {
        const controller = new AbortController(); ttsAbort.current = controller;
        const part = (index: number) => api<{ audios: string[]; parts: number; text: string }>("speech/synthesize", { method: "POST", body: JSON.stringify({ messageId: message.id, part: index }), signal: controller.signal });
        // Part 0 is a single short sentence: play it as soon as it lands while the remaining parts synthesize in parallel.
        const first = await part(0);
        const rest = Array.from({ length: first.parts - 1 }, (_, i) => part(i + 1));
        rest.forEach(pending => pending.catch(() => {})); // a stopped or failed answer must not leave unhandled rejections
        for (const pending of [Promise.resolve(first), ...rest]) {
         const { audios, text } = await pending;
         for (const encoded of audios) {
          if (generation.current !== current || !mounted.current) return;
          const context = playbackContext.current;
          if (context?.state === "running") {
            const bytes = Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
            const buffer = await context.decodeAudioData(bytes.buffer);
            if (generation.current !== current || !mounted.current) return;
            if (analyser.current?.context !== context) { analyser.current = context.createAnalyser(); analyser.current.fftSize = 1024; analyser.current.connect(context.destination); }
            setSpeechAnalyser(analyser.current);
            const source = context.createBufferSource(); source.buffer = buffer; source.connect(analyser.current); playbackSource.current = source;
            await new Promise<void>(resolve => {
              finishPlayback.current = resolve; source.onended = () => { source.disconnect(); resolve(); };
              source.start(); setPreparingSpeech(false); setSpeaking(message.id); showCaption(text, buffer.duration);
            });
            continue;
          }
          setSpeechAnalyser(null); // unmetered playback: the owl animates its beak on its own
          const element = new Audio(`data:audio/mpeg;base64,${encoded}`); audio.current = element;
          element.onplaying = () => { if (generation.current === current) { setPreparingSpeech(false); setSpeaking(message.id); showCaption(text, element.duration || text.length * .065); } };
          await new Promise<void>((resolve, reject) => { finishPlayback.current = resolve; element.onended = () => resolve(); element.onerror = () => reject(new Error("Audio could not play. Please try again.")); element.play().catch(reject); });
         }
        }
      } else { showCaption(message.content, message.content.length * .07); await deviceSpeech(message.content, message.language, message.id, current); }
    } catch (error) {
      if (mounted.current && generation.current === current) callbacks.current.onError(error instanceof Error ? error.message : "Audio could not play.");
    } finally { if (mounted.current && generation.current === current) { finishPlayback.current = null; setSpeaking(null); setPreparingSpeech(false); setCaption(null); } }
  }, [sarvam, stopSpeaking, deviceSpeech, showCaption]);
  const sayFeedback = useCallback(async (text: string) => {
    stopSpeaking(); const current = generation.current;
    try { await deviceSpeech(text, "en", "feedback", current); } catch { /* Screen-reader status remains available when device speech is unsupported. */ }
    finally { if (mounted.current && generation.current === current) setSpeaking(null); }
  }, [stopSpeaking, deviceSpeech]);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; cancelRecording(); stopSpeaking(); void playbackContext.current?.close().catch(() => {}); playbackContext.current = null; };
  }, [cancelRecording, stopSpeaking]);
  useEffect(() => { cancelRecording(); stopSpeaking(); return () => { cancelRecording(); stopSpeaking(); }; }, [classroomId, cancelRecording, stopSpeaking]);
  return { recording, starting, transcribing, speaking, preparingSpeech, caption, startRecording, stopRecording, cancelRecording, stopSpeaking, play, sayFeedback };
}
