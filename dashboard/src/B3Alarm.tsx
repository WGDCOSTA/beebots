// The sound of a new signal, on any page with live data. The choice is kept in this browser; the browser itself only lets
// a page make sound after a click or a key.
import { useEffect, useState } from "react";
import type { Signals } from "./B3Feed";
import { audioReady, playOrder, unlockAudio } from "./sound";

const KEY = "b3-som";
const EVENT = "b3-som";
const wanted = () => {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};
const chime = () => {
  playOrder("open");
  setTimeout(() => playOrder("open"), 700);
};

/** The invitations already heard, or there when the program opened: a change of page does not repeat them. */
let heard: Set<string> | null = null;

export function useAlarm(signals: Signals | undefined) {
  const now = signals?.rules.filter((r) => !r.watch && r.signal?.invite).map((r) => `${r.method} ${r.signal!.signalAt}`).join();
  useEffect(() => {
    if (now === undefined) return;
    const keys = now.split(",").filter(Boolean);
    if (heard && wanted() && keys.some((k) => !heard!.has(k))) chime();
    heard = new Set([...(heard ?? []), ...keys]);
  }, [now]);
}

export function SoundButton() {
  const [on, setOn] = useState(wanted);
  const [ready, setReady] = useState(audioReady);
  useEffect(() => {
    const look = () => {
      if (wanted()) unlockAudio();
      setTimeout(() => setReady(audioReady()), 100);
    };
    window.addEventListener("pointerdown", look);
    window.addEventListener("keydown", look);
    const same = () => setOn(wanted());
    window.addEventListener(EVENT, same);
    return () => {
      window.removeEventListener("pointerdown", look);
      window.removeEventListener("keydown", look);
      window.removeEventListener(EVENT, same);
    };
  }, []);
  const turn = () => {
    const next = !on;
    try {
      localStorage.setItem(KEY, next ? "1" : "0");
    } catch {
      return;
    }
    window.dispatchEvent(new Event(EVENT));
    if (next && unlockAudio()) setTimeout(chime, 100);
  };
  // After the page opens again, the first click anywhere is enough.
  if (on && !ready)
    return (
      <button type="button" onClick={() => unlockAudio()}>
        Clique para ativar o som
      </button>
    );
  return (
    <button type="button" aria-pressed={on} onClick={turn}>
      Som: {on ? "ligado" : "desligado"}
    </button>
  );
}
