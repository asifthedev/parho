// Small UI sounds made with Web Audio, so the app needs no audio files.

let ctx: AudioContext | null = null;

const MUTE_KEY = "parho:muted";

export function isMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setMuted(muted: boolean) {
  try {
    localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch {}
}

function audio(): AudioContext | null {
  if (typeof window === "undefined" || isMuted()) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq: number, start: number, duration: number, volume: number, type: OscillatorType = "sine") {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + start;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(volume, t + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  osc.connect(gain).connect(ac.destination);
  osc.start(t);
  osc.stop(t + duration + 0.02);
}

/** Two rising notes when the reader presses Talk. Call it from the click, so the browser allows audio. */
export function playStartChime() {
  tone(660, 0, 0.16, 0.08);
  tone(990, 0.1, 0.22, 0.07);
}

/** One falling note when the conversation ends. */
export function playEndChime() {
  tone(740, 0, 0.14, 0.06);
  tone(494, 0.09, 0.22, 0.05);
}

/** A soft, slow "thinking" pulse. Returns a function that stops it. */
export function startThinkingSound(): () => void {
  let step = 0;
  const notes = [523, 587];
  const beat = () => {
    tone(notes[step % notes.length], 0, 0.12, 0.035, "triangle");
    step++;
  };
  beat();
  const id = window.setInterval(beat, 520);
  return () => window.clearInterval(id);
}

/** A bright three-note "done" when a translation, explanation or upload finishes. */
export function playSuccess() {
  tone(784, 0, 0.12, 0.05);
  tone(988, 0.07, 0.12, 0.045);
  tone(1319, 0.14, 0.22, 0.04);
}

/** A low, gentle double note when something fails. Never harsh. */
export function playError() {
  tone(330, 0, 0.14, 0.05, "triangle");
  tone(262, 0.12, 0.2, 0.045, "triangle");
}

/** A very quiet paper-like tick when the page changes. */
export function playPageTurn() {
  tone(1800, 0, 0.04, 0.012, "triangle");
  tone(1200, 0.025, 0.05, 0.01, "triangle");
}

/** A soft pop for small taps (opening a book, saving settings). */
export function playTap() {
  tone(880, 0, 0.06, 0.03);
}
