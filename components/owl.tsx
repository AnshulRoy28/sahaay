"use client";
import { useEffect, useState } from "react";

export type OwlState = "idle" | "thinking" | "talking" | "listening" | "reading";
const frames: Record<OwlState, [number, number][]> = {
  idle: [[20, 57], [170, 57], [320, 57], [470, 57], [620, 57]],
  talking: [[20, 248], [170, 248], [320, 248], [470, 248], [620, 248]],
  thinking: [[785, 637], [925, 637], [785, 637]],
  listening: [[20, 57], [170, 57]],
  reading: [[20, 444], [170, 444], [320, 444], [470, 444], [620, 444]],
};
export function Owl({ state = "idle", size = 210 }: { state?: OwlState; size?: number }) {
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    setFrame(0);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => setFrame(n => (n + 1) % frames[state].length), state === "talking" ? 220 : state === "thinking" ? 850 : 900);
    return () => clearInterval(timer);
  }, [state]);
  const [x, y] = frames[state][frame % frames[state].length];
  return <div className={`owl owl-${state}`} role="img" aria-label={`Sahaay the owl, ${state}`} style={{ width: size, height: size }}>
    <div className="owl-frame" style={{ width: 150, height: 150, backgroundPosition: `-${x}px -${y}px`, transform: `scale(${size / 150})`, transformOrigin: "top left" }} />
  </div>;
}
