import { useCallback, useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from "react";
import type { ChatResponse, PendingConfirmation } from "../../src/b3/assistente/types.js";
import { useAssistenteVoice } from "./assistenteVoice";

export type SphereState = "parada" | "ouvindo" | "pensando" | "falando";
type Corner = "bottom-right" | "bottom-left" | "top-right" | "top-left";

interface Prefs {
  corner: Corner;
  minimized: boolean;
  hidden: boolean;
}

const STORAGE_KEY = "b3-assistente-sphere";
const STATE_LABEL: Record<SphereState, string> = {
  parada: "Parada",
  ouvindo: "Ouvindo",
  pensando: "Pensando...",
  falando: "Falando",
};
const STATE_COLOR: Record<SphereState, [string, string]> = {
  parada: ["#4fc3f7", "#6b4fb3"],
  ouvindo: ["#34d399", "#06b6d4"],
  pensando: ["#fbbf24", "#a855f7"],
  falando: ["#c084fc", "#38bdf8"],
};

function loadPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<Prefs>;
      const corner: Corner =
        p.corner === "top-left" || p.corner === "top-right" || p.corner === "bottom-left" || p.corner === "bottom-right"
          ? p.corner
          : "bottom-right";
      return { corner, minimized: Boolean(p.minimized), hidden: Boolean(p.hidden) };
    }
  } catch {
    /* ignore */
  }
  return { corner: "bottom-right", minimized: false, hidden: false };
}

function cornerStyle(corner: Corner): React.CSSProperties {
  const pad = 20;
  return {
    position: "fixed",
    zIndex: 900,
    ...(corner.includes("top") ? { top: pad } : { bottom: pad }),
    ...(corner.includes("left") ? { left: pad } : { right: pad }),
  };
}

export function AssistenteSphere() {
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs);
  const [state, setState] = useState<SphereState>("parada");
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [reply, setReply] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingConfirmation | null>(null);
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null);
  const volumeRef = useRef(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragOffset = useRef<{ dx: number; dy: number; moved: boolean } | null>(null);
  const micRef = useRef<{ stream: MediaStream; ctx: AudioContext; raf: number } | null>(null);
  const voice = useAssistenteVoice();

  useEffect(() => {
    if (voice.speaking) setState("falando");
    else if (voice.listening) setState("ouvindo");
    else setState((s) => (s === "falando" || s === "ouvindo" ? "parada" : s));
  }, [voice.speaking, voice.listening]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      /* ignore */
    }
  }, [prefs]);

  const sendText = useCallback(
    async (text: string) => {
      const msg = text.trim();
      if (!msg || state === "pensando") return;
      setState("pensando");
      setReply(null);
      try {
        const r = await fetch("/b3/assistente/chat", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ message: msg }),
        });
        if (r.status === 401) {
          setReply("Entre com a senha da B3 para conversar.");
          setState("parada");
          return;
        }
        const data = (await r.json()) as ChatResponse & { error?: string };
        if (!r.ok) {
          setReply(data.error ?? "Erro ao responder.");
          setState("parada");
          return;
        }
        setReply(data.reply);
        if (data.pendingConfirmation) setPending(data.pendingConfirmation);
        if (data.openRoute) location.hash = data.openRoute;
        if (!voice.prefs.textOnly) void voice.speak(data.reply);
        setState("parada");
      } catch {
        setReply("O Beebots B3 não respondeu.");
        setState("parada");
      }
    },
    [state, voice],
  );

  const stopMic = useCallback(() => {
    voice.stopListening();
    const m = micRef.current;
    if (m) {
      cancelAnimationFrame(m.raf);
      m.stream.getTracks().forEach((t) => t.stop());
      void m.ctx.close();
      micRef.current = null;
    }
    volumeRef.current = 0;
    setState((s) => (s === "ouvindo" ? "parada" : s));
  }, [voice]);

  const startMic = useCallback(async () => {
    if (micRef.current) return;
    setState("ouvindo");
    void voice.startListening((transcript) => {
      setOpen(true);
      void sendText(transcript);
    });
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const ctx = new AudioContext();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const buf = new Uint8Array(analyser.frequencyBinCount);
      let raf = 0;
      const tick = () => {
        analyser.getByteFrequencyData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) sum += buf[i]!;
        volumeRef.current = Math.min(1, sum / (buf.length * 80));
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
      micRef.current = { stream, ctx, raf };
    } catch {
      // Mic denied or unavailable: keep visual listening state without crashing.
      volumeRef.current = 0.35;
    }
  }, []);

  useEffect(() => stopMic, [stopMic]);

  // Keyboard shortcut: Alt+A restores/toggles quick chat, or holds voice when open.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === "a") {
        e.preventDefault();
        setPrefs((p) => (p.hidden ? { ...p, hidden: false, minimized: false } : p));
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Lightweight 2D canvas orb animation (pauses when hidden or tab inactive, respects prefers-reduced-motion).
  useEffect(() => {
    if (prefs.hidden || prefs.minimized) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    let raf = 0;
    let t0 = performance.now();

    const draw = (now: number) => {
      const dt = (now - t0) / 1000;
      const w = canvas.width;
      const h = canvas.height;
      const cx = w / 2;
      const cy = h / 2;
      ctx.clearRect(0, 0, w, h);

      const [c1, c2] = STATE_COLOR[state];
      const vol = state === "ouvindo" || state === "falando" ? Math.max(0.15, volumeRef.current) : 0;
      const pulse = reduced ? 0 : Math.sin(dt * (state === "pensando" ? 5 : 2.2)) * 2.5 + vol * 10;
      const baseR = 20 + pulse;

      // Outer neon glow
      const glow = ctx.createRadialGradient(cx, cy, baseR * 0.3, cx, cy, baseR + 14);
      glow.addColorStop(0, `${c1}cc`);
      glow.addColorStop(0.55, `${c2}55`);
      glow.addColorStop(1, "transparent");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, baseR + 14, 0, Math.PI * 2);
      ctx.fill();

      // Core orb
      const core = ctx.createLinearGradient(cx - baseR, cy - baseR, cx + baseR, cy + baseR);
      core.addColorStop(0, c1);
      core.addColorStop(1, c2);
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(12, baseR * 0.68), 0, Math.PI * 2);
      ctx.fill();

      // Orbital / voice ring
      ctx.strokeStyle = `${c1}dd`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      const startA = reduced ? 0 : dt * (state === "pensando" ? 4.2 : 1.4);
      ctx.arc(cx, cy, baseR * 0.92, startA, startA + Math.PI * (state === "ouvindo" ? 1.85 : 1.35));
      ctx.stroke();

      if (!reduced && !document.hidden) raf = requestAnimationFrame(draw);
    };

    const onVis = () => {
      if (!document.hidden && !reduced) {
        t0 = performance.now();
        raf = requestAnimationFrame(draw);
      }
    };
    document.addEventListener("visibilitychange", onVis);
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [state, prefs.hidden, prefs.minimized]);

  const sendQuick = async (e: FormEvent) => {
    e.preventDefault();
    const msg = input.trim();
    if (!msg || state === "pensando") return;
    setInput("");
    await sendText(msg);
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button, input, a")) return;
    const rect = e.currentTarget.getBoundingClientRect();
    dragOffset.current = { dx: e.clientX - rect.left, dy: e.clientY - rect.top, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragOffset.current;
    if (!d) return;
    d.moved = true;
    setDragPos({ x: e.clientX - d.dx, y: e.clientY - d.dy });
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragOffset.current;
    dragOffset.current = null;
    if (!d?.moved) return;
    const cx = e.clientX;
    const cy = e.clientY;
    const vert = cy < window.innerHeight / 2 ? "top" : "bottom";
    const horiz = cx < window.innerWidth / 2 ? "left" : "right";
    setDragPos(null);
    setPrefs((p) => ({ ...p, corner: `${vert}-${horiz}` as Corner }));
  };

  if (prefs.hidden) {
    return (
      <button
        type="button"
        onClick={() => setPrefs((p) => ({ ...p, hidden: false }))}
        title="Mostrar Assistente (Alt+A)"
        style={{
          position: "fixed",
          bottom: 14,
          right: 14,
          zIndex: 900,
          padding: "6px 10px",
          borderRadius: "999px",
          background: "rgba(18, 20, 29, 0.85)",
          border: "1px solid rgba(79, 195, 247, 0.45)",
          color: "#e6edf3",
          fontSize: "12px",
          cursor: "pointer",
        }}
      >
        Assistente (Alt+A)
      </button>
    );
  }

  const pos: React.CSSProperties = dragPos ? { position: "fixed", zIndex: 900, left: dragPos.x, top: dragPos.y } : cornerStyle(prefs.corner);
  const [c1] = STATE_COLOR[state];

  return (
    <aside aria-label="Esfera do Assistente" style={pos}>
      {open && (
        <div
          style={{
            marginBottom: "0.6rem",
            width: "300px",
            padding: "0.85rem",
            borderRadius: "14px",
            background: "rgba(16, 19, 28, 0.94)",
            backdropFilter: "blur(12px)",
            border: `1px solid ${c1}55`,
            boxShadow: "0 12px 32px rgba(0,0,0,0.45)",
            color: "#e6edf3",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.5rem" }}>
            <strong>Assistente · {STATE_LABEL[state]}</strong>
            <a href="#/b3/assistente" style={{ fontSize: "0.8em", color: c1 }}>
              Tela cheia
            </a>
          </div>
          {reply && <p style={{ fontSize: "0.86em", margin: "0 0 0.6rem", whiteSpace: "pre-wrap", maxHeight: "160px", overflowY: "auto" }}>{reply}</p>}
          {pending && (
            <div role="alert" style={{ padding: "0.55rem", marginBottom: "0.6rem", borderRadius: "8px", border: "1px solid #fbbf24", background: "rgba(251,191,36,0.12)", fontSize: "0.82em" }}>
              <strong>{pending.title}</strong>
              <div>Antes: {pending.before}</div>
              <div>Depois: {pending.after}</div>
              <div style={{ display: "flex", gap: "0.4rem", marginTop: "0.4rem" }}>
                <button
                  type="button"
                  onClick={async () => {
                    const id = pending.id;
                    setPending(null);
                    const r = await fetch("/b3/assistente/confirmar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, confirmed: true }) });
                    const d = (await r.json().catch(() => null)) as { message?: string } | null;
                    if (d?.message) setReply(d.message);
                  }}
                >
                  Confirmar
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const id = pending.id;
                    setPending(null);
                    await fetch("/b3/assistente/confirmar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, confirmed: false }) });
                    setReply("Alteração cancelada.");
                  }}
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}
          <form onSubmit={sendQuick} style={{ display: "flex", gap: "0.4rem" }}>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Pergunte algo..."
              maxLength={2000}
              style={{ flex: 1, padding: "0.45rem 0.6rem", borderRadius: "8px", border: "1px solid #2e3446", background: "#0d1018", color: "#e6edf3" }}
            />
            <button type="submit" disabled={state === "pensando" || !input.trim()}>
              Ir
            </button>
          </form>
        </div>
      )}

      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        style={{
          display: "flex",
          alignItems: "center",
          gap: "0.5rem",
          padding: prefs.minimized ? "6px 12px" : "6px 10px",
          borderRadius: "999px",
          background: "rgba(16, 19, 28, 0.88)",
          backdropFilter: "blur(12px)",
          border: `1px solid ${c1}66`,
          boxShadow: `0 6px 24px rgba(0,0,0,0.45), 0 0 14px ${c1}26`,
          cursor: "grab",
          userSelect: "none",
          color: "#e6edf3",
        }}
      >
        {!prefs.minimized && (
          <button
            type="button"
            aria-label={`Assistente: ${STATE_LABEL[state]}. Clique para abrir o chat.`}
            onClick={() => setOpen((o) => !o)}
            style={{ background: "transparent", border: "none", padding: 0, cursor: "pointer", display: "flex", alignItems: "center" }}
          >
            <canvas ref={canvasRef} width={68} height={68} style={{ width: 44, height: 44, display: "block" }} />
          </button>
        )}
        <span aria-live="polite" style={{ fontSize: "12px", fontWeight: 600, color: c1 }}>
          {STATE_LABEL[state]}
        </span>
        <button
          type="button"
          aria-label="Segurar para falar"
          title="Segurar para falar"
          onPointerDown={() => void startMic()}
          onPointerUp={stopMic}
          onPointerCancel={stopMic}
          onKeyDown={(e) => {
            if (e.key === " ") {
              e.preventDefault();
              void startMic();
            }
          }}
          onKeyUp={(e) => {
            if (e.key === " ") stopMic();
          }}
          style={{ padding: "3px 8px", borderRadius: "999px", fontSize: "12px", border: `1px solid ${c1}66`, background: state === "ouvindo" ? c1 : "transparent", color: state === "ouvindo" ? "#0b0e14" : "#e6edf3", cursor: "pointer" }}
        >
          Voz
        </button>
        <button
          type="button"
          aria-label={prefs.minimized ? "Expandir esfera" : "Minimizar esfera"}
          title={prefs.minimized ? "Expandir" : "Minimizar"}
          onClick={() => setPrefs((p) => ({ ...p, minimized: !p.minimized }))}
          style={{ padding: "2px 6px", fontSize: "12px", background: "transparent", border: "none", color: "#9aa4b2", cursor: "pointer" }}
        >
          {prefs.minimized ? "+" : "–"}
        </button>
        <button
          type="button"
          aria-label="Esconder esfera"
          title="Esconder (Alt+A para voltar)"
          onClick={() => {
            setOpen(false);
            setPrefs((p) => ({ ...p, hidden: true }));
          }}
          style={{ padding: "2px 6px", fontSize: "12px", background: "transparent", border: "none", color: "#9aa4b2", cursor: "pointer" }}
        >
          ×
        </button>
      </div>
    </aside>
  );
}
