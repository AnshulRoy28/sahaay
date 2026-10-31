"use client";
import { useEffect, useState } from "react";

export type OwlState = "idle" | "teaching" | "thinking" | "talking" | "listening" | "reading";
// Indexes into public/assets/owl-frames.png (built by scripts/build-owl-frames.py).
const FRAME_COUNT = 19;
const frames: Record<OwlState, number[]> = {
  idle: [0, 1, 2, 3, 4],
  teaching: [5],
  talking: [5, 6, 7, 8, 9],
  thinking: [15, 16, 17, 18],
  listening: [0, 1],
  reading: [10, 11, 12, 13, 14],
};
export function Owl({ state = "idle", size = 210 }: { state?: OwlState; size?: number | string }) {
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    setFrame(0);
    if (frames[state].length === 1 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => setFrame(n => (n + 1) % frames[state].length), state === "talking" ? 220 : state === "thinking" ? 850 : 900);
    return () => clearInterval(timer);
  }, [state]);
  const index = frames[state][frame % frames[state].length];
  return <div className={`owl owl-${state}`} role="img" aria-label={`Sahaay the owl, ${state}`} style={{ width: size, height: size }}>
    <div className="owl-frame" style={{ width: "100%", height: "100%", backgroundSize: `${FRAME_COUNT * 100}% 100%`, backgroundPosition: `${index / (FRAME_COUNT - 1) * 100}% 0` }} />
  </div>;
}
