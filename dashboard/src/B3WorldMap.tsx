// The map of the world with where it is night, which exchanges are open, and a clock with a countdown for each city.
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { clock, move, STATES, tone, whenOf, type Market, type State, type World } from "./B3Markets";
import { FEATURED, leftOf, nightOf, nightPath, PLACES, TALL, turnOf, WIDE, xOf, yOf, type Place } from "./b3Places";
import { PLACE } from "./b3Time";
import { LAND } from "./worldLand";

interface Spot extends Place {
  indexes: Market[];
  state: State;
  until: number | null;
  session: [number, number] | null;
}
/** Where a name goes so that it covers no neighbour: the side, and how many degrees away. */
const ASIDE: Record<string, { left?: boolean; up?: boolean; far?: number }> = { londres: { left: true, far: 10 }, frankfurt: { far: 25 }, riade: { up: true }, singapura: { left: true, far: 6 }, hongkong: { far: 11 }, xangai: { left: true }, sydney: { left: true } };
const RANK: Record<State, number> = { aberta: 0, almoco: 1, fechada: 2, feriado: 3, parada: 4 };
const MINUTE = 60_000;

/** The server's time, each second. */
function useNow(w: World): number {
  const ahead = useMemo(() => w.now - Date.now(), [w]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let timer = 0;
    const tick = () => {
      setNow(Date.now());
      // On the turn of the second, so that none is skipped.
      timer = window.setTimeout(tick, 1000 - ((Date.now() + ahead) % 1000) + 5);
    };
    tick();
    return () => clearTimeout(timer);
  }, [ahead]);
  return now + ahead;
}

const hoursText = ({ session }: Spot) => (session ? `${clock.format(session[0])} a ${clock.format(session[1])}` : "");
/** What the countdown counts to. */
const nextStep = (s: Spot) => (s.state === "aberta" ? (s.session && s.until !== null && s.until < s.session[1] ? "Almoço em" : "Fecha em") : s.state === "almoco" ? "Volta em" : "Abre em");

export function WorldMap({ w, onChange }: { w: World; onChange: () => void }) {
  const now = useNow(w);
  const [picked, setPicked] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const spots = useMemo(
    () =>
      PLACES.flatMap((p): Spot[] => {
        const indexes = w.markets.filter((m) => m.phase && p.markets.includes(m.id));
        const first = [...indexes].sort((a, b) => RANK[a.phase!.state] - RANK[b.phase!.state])[0];
        return first ? [{ ...p, indexes, ...first.phase!, session: first.session }] : [];
      }).sort((a, b) => RANK[a.state] - RANK[b.state] || (a.until ?? Infinity) - (b.until ?? Infinity)),
    [w],
  );
  // When a countdown ends, the exchanges are asked for again.
  const next = Math.min(...spots.map((s) => s.until ?? Infinity).filter((t) => t > w.now));
  useEffect(() => {
    if (next === Infinity) return;
    const timer = setTimeout(onChange, next - w.now + 1500);
    return () => clearTimeout(timer);
  }, [next, w, onChange]);
  const minute = Math.floor(now / MINUTE) * MINUTE;
  const night = useMemo(() => nightPath(minute), [minute]);
  const pick = (id: string) => setPicked((x) => (x === id ? null : id));
  const clocks = spots.filter((s) => all || FEATURED.includes(s.id) || s.id === picked);
  const told = spots.find((s) => s.id === picked);
  return (
    <section className="b3-map-of" aria-label="Mapa e relógios das bolsas">
      <div className="b3-panel">
        <div className="b3-map">
          <svg viewBox={`0 0 ${WIDE} ${TALL}`} aria-hidden>
            <path className="b3-land" d={LAND} />
            <path className="b3-night" d={night} />
          </svg>
          {[...spots].reverse().map((s) => (
            <button
              key={s.id}
              type="button"
              tabIndex={-1}
              aria-hidden
              title={`${s.name}: ${STATES[s.state].slice(2)}`}
              className={`b3-pin b3-is-${s.state}${s.id === picked ? " b3-picked" : ""}`}
              style={{ left: `${(100 * xOf(s.lon)) / WIDE}%`, top: `${(100 * yOf(s.lat)) / TALL}%` }}
              onClick={() => pick(s.id)}
            >
              <i />
              {(FEATURED.includes(s.id) || s.id === picked) && (
                <span className={`${ASIDE[s.id]?.left ? "b3-left" : ""}${ASIDE[s.id]?.up ? " b3-above" : ""}`} style={{ "--far": ASIDE[s.id]?.far ?? 0 } as CSSProperties}>
                  <b>{s.name}</b> {turnOf(now, s.tz).text}
                  <small>{hoursText(s)}</small>
                </span>
              )}
            </button>
          ))}
        </div>
        <p className="b3-legend">
          <span className="b3-is-aberta">
            <i /> Aberta
          </span>
          <span className="b3-is-almoco">
            <i /> Almoço
          </span>
          <span className="b3-is-fechada">
            <i /> Fechada
          </span>
          <span className="b3-is-feriado">
            <i /> Feriado
          </span>
          <span className="b3-is-parada">
            <i /> Sem negócios
          </span>
          <span className="b3-muted">Parte escura: onde é noite agora. Toque em um ponto para ver a praça.</span>
          <span className="b3-muted b3-named">Ao lado do nome, a hora de lá; embaixo, o pregão no seu horário ({PLACE}).</span>
        </p>
        {told && <Told s={told} now={now} />}
      </div>
      <div className={`b3-clocks${all ? " b3-all" : ""}`}>
        {clocks.map((s) => (
          <Dial key={s.id} s={s} now={now} picked={s.id === picked} onPick={() => pick(s.id)} />
        ))}
      </div>
      <button type="button" aria-expanded={all} onClick={() => setAll(!all)}>
        {all ? "Mostrar só as principais" : `Mostrar os ${spots.length} relógios`}
      </button>
    </section>
  );
}

function Told({ s, now }: { s: Spot; now: number }) {
  return (
    <p className="b3-told">
      <strong>{s.name}</strong>, {turnOf(now, s.tz).text} lá. {STATES[s.state]}.
      {s.until !== null && ` ${nextStep(s)} ${leftOf(s.until, now)}, ${whenOf(s.until, now)} no seu horário.`}
      {s.indexes.map((m) => (
        <span key={m.id}>
          {m.name} <span className={tone(m.day)}>{move(m.day)}</span>
        </span>
      ))}
    </p>
  );
}

const RING = 2 * Math.PI * 46;
/** The time there, and around it how much of the session has gone by. */
function Dial({ s, now, picked, onPick }: { s: Spot; now: number; picked: boolean; onPick: () => void }) {
  const t = turnOf(now, s.tz);
  const under = s.session && (s.state === "aberta" || s.state === "almoco") ? Math.min(1, Math.max(0, (now - s.session[0]) / (s.session[1] - s.session[0]))) : 0;
  const hand = (turn: number) => ({ transform: `rotate(${turn}deg)` });
  return (
    <button type="button" className={`b3-dial b3-is-${s.state}`} aria-pressed={picked} onClick={onPick}>
      <svg viewBox="0 0 100 100" aria-hidden className={nightOf(now, s.lon, s.lat) ? "b3-dial-dark" : undefined}>
        <circle className="b3-dial-ring" cx="50" cy="50" r="46" />
        {under > 0 && <circle className="b3-dial-gone" cx="50" cy="50" r="46" strokeDasharray={`${under * RING} ${RING}`} transform="rotate(-90 50 50)" />}
        <circle className="b3-dial-face" cx="50" cy="50" r="40" />
        {Array.from({ length: 12 }, (_, i) => (
          <line key={i} className="b3-dial-tick" x1="50" y1="14" x2="50" y2={i % 3 ? 17 : 21} transform={`rotate(${30 * i} 50 50)`} />
        ))}
        <line className="b3-dial-hour" x1="50" y1="54" x2="50" y2="30" style={hand(t.hour)} />
        <line className="b3-dial-minute" x1="50" y1="56" x2="50" y2="19" style={hand(t.minute)} />
        <line className="b3-dial-second" x1="50" y1="60" x2="50" y2="16" style={hand(t.second)} />
        <circle className="b3-dial-hub" cx="50" cy="50" r="2.5" />
      </svg>
      <span>
        <b>{s.name}</b>
        <span>
          {t.text} <em>{STATES[s.state]}</em>
        </span>
        <strong>
          <small>{s.until === null ? "" : nextStep(s)}</small> {s.until === null ? "—" : leftOf(s.until, now)}
        </strong>
        <span className="b3-muted">{PLACE}: {hoursText(s)}</span>
      </span>
    </button>
  );
}
