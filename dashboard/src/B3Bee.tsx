// The team's faces: one bee for each frozen rule, drawn here, with something of its rule on its head.
import type { ReactNode } from "react";

interface Bee {
  name: string;
  /** Behind it. */
  back: string;
  brow: "calm" | "angry" | "up";
  wears: ReactNode;
}
const INK = "#1b1a24";
const bolt = (x: number, y: number, k = 1) => <path d={`M${x} ${y}l${-9 * k} ${15 * k}h${8 * k}l${-4 * k} ${13 * k}l${15 * k} ${-18 * k}h${-8 * k}l${5 * k} ${-10 * k}z`} fill="#ffe066" stroke={INK} strokeWidth="2" strokeLinejoin="round" />;
const glasses = (fill: string) => (
  <g fill={fill} stroke={INK} strokeWidth="3">
    <rect x="33" y="55" width="23" height="17" rx="7" />
    <rect x="64" y="55" width="23" height="17" rx="7" />
    <path d="M56 61h8" />
  </g>
);

const BEES: Record<string, Bee> = {
  "recuo-dia-estreito": { name: "Mola", back: "#2f7f6f", brow: "up", wears: <g fill="none" stroke="#d8dee6" strokeWidth="4" strokeLinecap="round"><path d="M50 37c12 2 20-1 20-4s-20-2-20-6 20-2 20-6-20-2-20-6 20-2 20-6" /></g> },
  "engolfo-manha": { name: "Aurora", back: "#c4632c", brow: "calm", wears: <g><path d="M27 48a33 33 0 0 1 66 0z" fill="#ff9d5c" stroke={INK} strokeWidth="2.5" /><path d="M22 48h76c-6 9-70 9-76 0z" fill="#ffd9a8" stroke={INK} strokeWidth="2.5" /><circle cx="60" cy="33" r="7" fill="#fff3c4" /></g> },
  "varrida-queda": { name: "Faísca", back: "#7a3fa0", brow: "angry", wears: bolt(62, 14, 1.1) },
  "varrida-abaixo": { name: "Trovão", back: "#3a5a8c", brow: "angry", wears: <g>{bolt(63, 36, 0.8)}<path d="M36 40c-12 0-13-15-2-16 1-12 18-15 24-6 8-7 23-3 22 7 13 0 13 15 1 15z" fill="#dfe7f2" stroke={INK} strokeWidth="2.5" /></g> },
  "macd-manha": { name: "Serena", back: "#2f6fb0", brow: "calm", wears: <g><path d="M27 62a33 36 0 0 1 66 0" fill="none" stroke="#e9eef5" strokeWidth="6" /><rect x="19" y="56" width="13" height="23" rx="6" fill="#4fc3f7" stroke={INK} strokeWidth="2.5" /><rect x="88" y="56" width="13" height="23" rx="6" fill="#4fc3f7" stroke={INK} strokeWidth="2.5" /></g> },
  "ifr2-topo": { name: "Pico", back: "#46737f", brow: "up", wears: <g strokeLinejoin="round" stroke={INK} strokeWidth="2.5"><path d="M29 47l31-37 31 37z" fill="#8296a8" /><path d="M60 10l-13 16 7-2 6 5 6-5 7 2z" fill="#fff" /></g> },
  "di-meio-dia": { name: "Sol", back: "#a88317", brow: "calm", wears: <g><g stroke="#ffe066" strokeWidth="5" strokeLinecap="round"><path d="M60 6v14M36 12l6 12M84 12l-6 12M18 30l12 8M102 30l-12 8" /></g>{glasses("#15141d")}</g> },
  "vwap-contra": { name: "Teimosa", back: "#a03a4a", brow: "angry", wears: <g stroke={INK} strokeWidth="2.5"><path d="M89 44l17-7-5 12 7 8-19-5z" fill="#c62f3f" /><path d="M28 44c16-9 48-9 64 0v9c-16-8-48-8-64 0z" fill="#ef4d5e" /></g> },
  "macd-topo": { name: "Rainha", back: "#6b4fb3", brow: "calm", wears: <g stroke={INK} strokeWidth="2.5" strokeLinejoin="round"><path d="M34 43l-5-27 16 13 15-19 15 19 16-13-5 27z" fill="#ffd34d" /><circle cx="60" cy="33" r="4" fill="#ef4d5e" /></g> },
  "di-contra": { name: "Zangão", back: "#4b4a5c", brow: "up", wears: <g stroke={INK} strokeWidth="2.5"><path d="M41 42V10h38v32z" fill="#2b2a38" stroke="#8a8894" /><path d="M41 31h38v7H41z" fill="#ef4d5e" /><path d="M28 42h64v5H28z" fill="#2b2a38" stroke="#8a8894" /><circle cx="76" cy="64" r="11" fill="none" stroke="#ffd34d" /><path d="M85 71l5 19" fill="none" stroke="#ffd34d" /></g> },
  "varrida-queda-larga": { name: "Gigante", back: "#3f7a45", brow: "calm", wears: <g stroke={INK} strokeWidth="2.5"><path d="M29 46a31 31 0 0 1 62 0z" fill="#ff8f3a" /><path d="M54 15h12v31H54z" fill="#ffb877" /><path d="M23 45h74v7H23z" fill="#ff8f3a" /></g> },
};
const BROW = { calm: "M36 52q8-5 15 0M69 52q7-5 15 0", up: "M35 50q8-9 16-3M69 47q8-6 16 3", angry: "M36 48l16 6M84 48l-16 6" };

export const beeName = (method: string) => BEES[method]?.name ?? method;

/** Decoration: its name is always written beside it. */
export function BeeFace({ method, size }: { method: string; size: number }) {
  const bee = BEES[method];
  return (
    <svg className="b3-face" viewBox="0 0 120 120" width={size} height={size} aria-hidden>
      <rect width="120" height="120" rx="22" fill={bee?.back ?? INK} />
      <g fill="#fff" fillOpacity=".45" stroke="#fff" strokeOpacity=".7" strokeWidth="2">
        <ellipse cx="19" cy="88" rx="22" ry="13" transform="rotate(24 19 88)" />
        <ellipse cx="101" cy="88" rx="22" ry="13" transform="rotate(-24 101 88)" />
      </g>
      <path d="M36 120c0-22 48-22 48 0z" fill="#f5b81f" />
      <path d="M38 111c6-6 38-6 44 0v7H38z" fill={INK} />
      <g fill="none" stroke={INK} strokeWidth="4" strokeLinecap="round">
        <path d="M44 38c-3-12-10-17-17-17M76 38c3-12 10-17 17-17" />
      </g>
      <g fill={INK}>
        <circle cx="27" cy="21" r="5" />
        <circle cx="93" cy="21" r="5" />
      </g>
      <ellipse cx="60" cy="68" rx="35" ry="32" fill="#ffc933" stroke={INK} strokeWidth="2.5" />
      <g fill="#fff" stroke={INK} strokeWidth="2">
        <ellipse cx="45" cy="65" rx="9" ry="10" />
        <ellipse cx="75" cy="65" rx="9" ry="10" />
      </g>
      <g fill={INK}>
        <circle cx="47" cy="66" r="5" />
        <circle cx="73" cy="66" r="5" />
      </g>
      <g fill="#fff">
        <circle cx="49" cy="64" r="1.8" />
        <circle cx="75" cy="64" r="1.8" />
      </g>
      <g fill="#ff9d5c" fillOpacity=".7">
        <circle cx="35" cy="80" r="5" />
        <circle cx="85" cy="80" r="5" />
      </g>
      <path d="M49 82q11 10 22 0" fill="none" stroke={INK} strokeWidth="3.5" strokeLinecap="round" />
      {bee?.wears}
      {bee && <path d={BROW[bee.brow]} fill="none" stroke={INK} strokeWidth="3.5" strokeLinecap="round" />}
    </svg>
  );
}
