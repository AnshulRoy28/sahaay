"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, BookOpen, ChevronDown, Lightbulb, LoaderCircle, MessageCircle, Mic, Pause, Sparkles, Square, Volume2, VolumeX } from "lucide-react";
import { api, post } from "@/lib/client";
import type { Classroom, Config, Message, Textbook, Topic } from "@/lib/types";
import { Owl } from "./owl";
import { useVoice } from "./voice";

function AnswerText({ text }: { text: string }) {
  return <div className="answer-text">{text.split(/(\*\*[^*]+\*\*)/g).map((part, i) => part.startsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : part)}</div>;
}
export function ClassroomView({ classroom, config, books, topic, onTopic, onTopicsRefresh, onJoin, onStudio, onError }: {
  classroom: Classroom | null; config: Config; books: Textbook[]; topic: Topic | null;
  onTopic: (topic: Topic) => void; onTopicsRefresh: () => Promise<void>; onJoin: () => void; onStudio: () => void; onError: (message: string) => void;
}) {
  const [messages, setMessages] = useState<Message[]>([]), [question, setQuestion] = useState(""), [language, setLanguage] = useState("auto"), [pending, setPending] = useState(false), [loading, setLoading] = useState(false), [autoSpeak, setAutoSpeak] = useState(true);
  const [followUp, setFollowUp] = useState(""), [status, setStatus] = useState("");
  const end = useRef<HTMLDivElement>(null), textarea = useRef<HTMLTextAreaElement>(null), requestId = useRef(0), sending = useRef(false), topicRef = useRef<string | null>(null), currentClass = useRef(classroom?.id);
  const voice = useVoice(classroom?.id, language, config.speech, text => { setQuestion(text); setStatus("Your question is ready. Check the words, then press send."); textarea.current?.focus(); }, onError);
  const ready = books.some(b => b.status === "ready");
  useEffect(() => {
    currentClass.current = classroom?.id;
    const id = ++requestId.current;
    voice.stopSpeaking(); setQuestion(""); setFollowUp(""); setStatus("");
    if (!topic) { topicRef.current = null; setMessages([]); setLoading(false); return; }
    if (topicRef.current === topic.id) return;
    topicRef.current = topic.id; setLoading(true); setMessages([]);
    api<Message[]>(`topics/${topic.id}/messages`).then(rows => { if (requestId.current === id) setMessages(rows); }).catch(e => { if (requestId.current === id) onError(e.message); }).finally(() => { if (requestId.current === id) setLoading(false); });
    return () => { requestId.current++; };
  }, [topic?.id, classroom?.id]);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messages, pending]);
  async function ask(text = question, simpler = false) {
    const trimmed = text.trim();
    if (sending.current || loading || !trimmed) return;
    if (!classroom) { onJoin(); return; }
    if (!ready) { onError("Your teacher needs to add a textbook before we can explore this classroom."); return; }
    sending.current = true; setPending(true); setQuestion(""); setStatus(""); setFollowUp(""); voice.stopSpeaking();
    const classId = classroom.id;
    let selected = topic;
    const optimisticId = crypto.randomUUID();
    try {
      if (!selected) { selected = await post<Topic>("topics", { classroomId: classroom.id, title: "A new discovery" }); topicRef.current = selected.id; onTopic(selected); }
      setMessages(prior => [...prior, { id: optimisticId, role: "user", content: trimmed, language, sources: [], mode: "pending" }]);
      const answer = await post<Message & { retrievalWarning?: string }>("qa", { topicId: selected.id, question: trimmed, language, simpler });
      if (currentClass.current !== classId || topicRef.current !== selected.id) return;
      setMessages(prior => [...prior, answer]); setFollowUp(answer.suggested_follow_up || "");
      if (selected.title === "A new discovery") onTopic({ ...selected, title: trimmed.slice(0, 75) });
      if (answer.retrievalWarning) onError(answer.retrievalWarning);
      await onTopicsRefresh();
      if (autoSpeak && answer.mode === "ai") void voice.play(answer);
    } catch (e) { setMessages(prior => prior.filter(m => m.id !== optimisticId)); setQuestion(trimmed); onError(e instanceof Error ? e.message : "I couldn't answer that just now. Please try again."); }
    finally { sending.current = false; setPending(false); }
  }
  const owlState = voice.recording ? "listening" : voice.speaking ? "talking" : pending || voice.transcribing ? "thinking" : "idle";
  const prompts = classroom?.subject.toLowerCase() === "english" ? ["Who is Encyclopedia Brown?", "What is an anagram?", "Why is Leroy called Encyclopedia?"] : ["Help me understand the main idea", "Explain a difficult word", "Connect this to an earlier lesson"];
  return <div className="classroom-view">
    <div className="classroom-heading"><div><span className="eyebrow">YOUR DAILY DOSE OF DISCOVERY</span><h1>{messages.length ? topic?.title || "A new discovery" : "A little curiosity. A world of learning."}</h1><p>{messages.length ? "One question leads to another. Let’s keep exploring." : "Big questions, small questions, and every “why” in between. You’re in the right place."}</p></div><button className={`sound-toggle ${autoSpeak ? "enabled" : ""}`} aria-pressed={autoSpeak} onClick={() => { if (autoSpeak) voice.stopSpeaking(); setAutoSpeak(v => !v); }} title={autoSpeak ? "Turn automatic read-aloud off" : "Turn automatic read-aloud on"}>{autoSpeak ? <Volume2 size={18} /> : <VolumeX size={18} />}<span>Read aloud</span><i /></button></div>
    {messages.length || pending || loading ? <div className="conversation" aria-label="Classroom conversation" aria-busy={pending || loading}>
      <div className="conversation-intro"><span><BookOpen size={14} /> Grounded in your classroom textbooks</span><span>{classroom?.subject} · Class {classroom?.grade}</span></div>
      {loading ? <div className="loading-conversation"><LoaderCircle className="spin" size={22} /> Opening this discovery…</div> : null}
      {messages.map(message => message.role === "user" ? <div className="question-message" key={message.id}><div><span className="message-byline">OUR CLASSROOM</span><p lang={message.language}>{message.content}</p></div><span className="student-avatar"><MessageCircle size={18} /></span></div> : <article className="answer-message" key={message.id}><div className="answer-avatar"><Owl size={44} state={voice.speaking === message.id ? "talking" : "idle"} /></div><div className="answer-body"><div className="answer-byline"><strong>Sahaay</strong><span>{message.mode === "source-preview" ? "Textbook source preview" : "Your learning companion"}</span></div><div lang={message.language}><AnswerText text={message.content} /></div>
        {message.sources.length ? <details className="source-details" open={message.mode === "source-preview"}><summary><BookOpen size={14} /> {message.sources.length} textbook reference{message.sources.length > 1 ? "s" : ""}<ChevronDown size={14} /></summary><div className="source-list">{message.sources.map(source => <div className="source-card" key={source.id}><a href={source.url} target="_blank" rel="noreferrer"><BookOpen size={14} /><strong>{source.title}</strong><span>{source.page > 0 ? `p. ${source.pageLabel}` : "Full PDF"} <ArrowRight size={12} /></span></a><p>{source.excerpt}</p>{source.page > 0 && source.pageLabel !== String(source.page) ? <small>Textbook page {source.pageLabel} · PDF page {source.page}</small> : null}</div>)}</div></details> : null}
        <div className="answer-actions"><button onClick={() => void voice.play(message)} disabled={pending || voice.recording}><span>{voice.speaking === message.id ? <Pause size={14} /> : <Volume2 size={14} />}</span>{voice.speaking === message.id ? "Stop reading" : config.speech ? "Listen" : "Read with device voice"}</button><span>·</span><button onClick={() => void ask(message.language === "hi" ? "इसे और आसान शब्दों में समझाओ।" : "Explain that more simply.", true)} disabled={pending || loading || voice.recording}><Lightbulb size={14} /> Make it simpler</button></div>
      </div></article>)}
      {pending ? <div className="thinking-message" role="status"><Owl size={56} state="thinking" /><div><strong>Let me look that up…</strong><span>Finding the right pages in your textbooks <i className="thinking-dots">•••</i></span></div></div> : null}
      {followUp && !pending ? <button className="followup" onClick={() => void ask(followUp)}><Sparkles size={14} />{followUp}<ArrowRight size={14} /></button> : null}<div ref={end} />
    </div> : <><section className="companion-stage"><span className="stage-dot dot-one" /><span className="stage-dot dot-two" /><span className="stage-star star-one">✧</span><span className="stage-star star-two">✦</span><div className="stage-circle" /><div className="owl-pedestal" /><div className="hero-owl"><Owl size={225} state={owlState} /></div><div className="greeting-bubble"><span className="greeting-spark">✦</span> Namaste! I’m Sahaay.</div><div className="companion-caption"><h2>{voice.recording ? "I’m listening…" : "Your little companion for big discoveries."}</h2><p>{classroom ? "Ask me about your lesson. We’ll figure it out together." : "Join your classroom, pull up a chair, and let’s explore."}</p></div><span className="stage-label"><span /> ALWAYS CURIOUS. ALWAYS HERE.</span></section>
      {!classroom ? <div className="get-started"><button className="primary-button" onClick={onJoin}>Join your classroom <ArrowRight size={17} /></button><button className="text-button" onClick={onStudio}>I’m a teacher <ArrowRight size={15} /></button></div> : !ready ? <div className="lesson-empty"><BookOpen size={22} /><span>Your classroom is open. Add a textbook in Teacher Studio to start exploring.</span>{config.teacher ? <button className="text-button" onClick={onStudio}>Add a textbook <ArrowRight size={15} /></button> : null}</div> : <section className="starter-section"><div className="starter-heading"><Sparkles size={15} /><span>A LITTLE NUDGE TO GET YOU STARTED</span></div><div className="prompt-grid">{prompts.map((prompt, index) => <button className={`prompt-card prompt-${index}`} key={prompt} onClick={() => void ask(prompt)}><span className="prompt-icon">{index === 0 ? <BookOpen size={20} /> : index === 1 ? <Lightbulb size={20} /> : <MessageCircle size={20} />}</span><span><small>{["UNDERSTAND", "DISCOVER", "CONNECT"][index]}</small><strong>{prompt}</strong></span><ArrowRight size={16} /></button>)}</div></section>}</>}
    <div className="composer-area">
      {!config.llm && classroom && ready ? <div className="preview-notice"><span /> Source preview mode · Your teacher can connect AI explanations in settings.</div> : null}
      {voice.recording || voice.transcribing || status ? <div className={`recording-status ${voice.recording ? "live" : ""}`} role="status">{voice.recording ? <><span className="recording-dot" />Listening… press the microphone to finish. <small>25 seconds maximum</small></> : voice.transcribing ? <><LoaderCircle className="spin" size={15} /> Turning your voice into words…</> : status}</div> : null}
      <form className={`composer ${voice.recording ? "is-recording" : ""}`} onSubmit={e => { e.preventDefault(); void ask(); }}>
        <button className={`mic-button ${voice.recording ? "recording" : ""}`} type="button" aria-label={voice.recording ? "Stop recording" : "Ask with your voice"} aria-pressed={voice.recording} onClick={() => { if (!classroom) onJoin(); else void voice.record(); }} disabled={pending || voice.transcribing || !ready && !!classroom}>{voice.recording ? <Square size={22} fill="currentColor" /> : <Mic size={24} />}</button>
        <textarea ref={textarea} aria-label="Your question" placeholder={voice.recording ? "I’m listening to your question…" : "What are you curious about today?"} value={question} onChange={e => setQuestion(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void ask(); } }} maxLength={1200} rows={1} disabled={pending || voice.recording || voice.transcribing} />
        <div className="composer-controls"><label className="language-select"><span className="visually-hidden">Question language</span><select value={language} onChange={e => setLanguage(e.target.value)} disabled={pending || voice.recording}><option value="auto">Auto · EN / हिं</option><option value="en">English</option><option value="hi">हिन्दी</option></select><ChevronDown size={12} /></label><button className="send-button" type="submit" aria-label="Send question" disabled={!question.trim() || pending || voice.recording || voice.transcribing}>{pending ? <LoaderCircle className="spin" size={20} /> : <ArrowRight size={21} />}</button></div>
      </form><div className="composer-footnote"><span><Mic size={12} /> Tap to speak, or type your question · Hindi & English</span><span>Every question is a good question. <span className="tiny-star">✧</span></span></div>
    </div>
  </div>;
}
