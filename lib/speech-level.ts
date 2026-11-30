// Shared between voice playback (writer) and the owl (reader) so the beak follows the real audio.
let analyser: AnalyserNode | null = null;
let samples: Uint8Array<ArrayBuffer> | null = null;

/** Pass the analyser for metered playback, or null when audio plays without one (the owl then animates procedurally). */
export function setSpeechAnalyser(node: AnalyserNode | null) {
  analyser = node;
  samples = node ? new Uint8Array(node.fftSize) : null;
}

/** Loudness 0..1 of the answer audio right now, or null when playback isn't metered. */
export function speechLevel() {
  if (!analyser || !samples) return null;
  analyser.getByteTimeDomainData(samples);
  let sum = 0;
  for (const value of samples) { const x = (value - 128) / 128; sum += x * x; }
  return Math.min(1, Math.sqrt(sum / samples.length) * 4);
}
