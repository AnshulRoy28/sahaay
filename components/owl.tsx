"use client";
import { useEffect, useState } from "react";

export type OwlState = "idle" | "teaching" | "thinking" | "talking" | "listening" | "reading";
const frames: Record<OwlState, [number, number][]> = {
  idle: [[20, 57], [170, 57], [320, 57], [470, 57], [620, 57]],
  teaching: [[20, 248]],
  talking: [[20, 248], [170, 248], [320, 248], [470, 248], [620, 248]],
  thinking: [[785, 637], [925, 637], [785, 637]],
  listening: [[20, 57], [170, 57]],
  reading: [[20, 444], [170, 444], [320, 444], [470, 444], [620, 444]],
};
export function Owl({ state = "idle", size = 210 }: { state?: OwlState; size?: number | string }) {
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    setFrame(0);
    if (frames[state].length === 1 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => setFrame(n => (n + 1) % frames[state].length), state === "talking" ? 220 : state === "thinking" ? 850 : 900);
    return () => clearInterval(timer);
  }, [state]);
  const [x, y] = frames[state][frame % frames[state].length];
  const trimTop = state === "teaching" || state === "talking" ? "5%" : state === "thinking" ? "6%" : state === "reading" ? "3%" : "0%";
  return <div className={`owl owl-${state}`} role="img" aria-label={`Sahaay the owl, ${state}`} style={{ width: size, height: size }}>
    <div className="owl-frame" style={{ width: "100%", height: "100%", clipPath: `inset(${trimTop} 0 0 0)`, backgroundSize: `${1536 / 150 * 100}% ${1024 / 150 * 100}%`, backgroundPosition: `${x / (1536 - 150) * 100}% ${y / (1024 - 150) * 100}%` }} />
  </div>;
}
