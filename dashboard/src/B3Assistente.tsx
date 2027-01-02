import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { AssistantStateView, ChatResponse, PendingConfirmation, SavedPanel, Widget, WidgetKind } from "../../src/b3/assistente/types.js";
import type { Who } from "../../src/b3/opinion/brains.js";
import { WIDGET_LABELS, WidgetCard } from "./B3AssistenteWidgets";
import { useAssistenteVoice, type SttMode } from "./assistenteVoice";
import type { B3Snapshot } from "./B3Feed";
import { Head, Login } from "./B3Shell";

interface ChatMsg {
  role: "user" | "assistant";
  text: string;
  tools?: string[];
  openRoute?: string | null;
}

const DEFAULT_WIDGETS: Widget[] = [
  { id: "w-rel", kind: "relogios", cols: 2, rows: 1 },
  { id: "w-cot", kind: "cotacao", cols: 1, rows: 1 },
  { id: "w-plc", kind: "placar", cols: 2, rows: 1 },
];

const SUGGESTIONS = [
  "Mini índice em 5 minutos, placar das abelhas e resumo de ontem",
  "Como está o leitor e as cotações agora?",
  "Resumo das notícias de hoje",
  "Abre a tela de dados",
];

export function B3Assistente() {
  const [state, setState] = useState<AssistantStateView | null>(null);
  const [snap, setSnap] = useState<B3Snapshot | null>(null);
  const [needLogin, setNeedLogin] = useState(false);
  const [brain, setBrain] = useState<Who | "">("");
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [err, setErr] = useState<string | null>(null);

  const [panels, setPanels] = useState<SavedPanel[]>([]);
  const [panelId, setPanelId] = useState<string>("");
  const [panelName, setPanelName] = useState("Painel ao vivo");
  const [widgets, setWidgets] = useState<Widget[]>(DEFAULT_WIDGETS);
  const [addKind, setAddKind] = useState<WidgetKind>("candles");
  const [confirmDelete, setConfirmDelete] = useState<SavedPanel | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingConfirmation | null>(null);
  const voice = useAssistenteVoice();

  const load = useCallback(async () => {
    try {
      const [rEstado, rPaineis, rSnap] = await Promise.all([
        fetch("/b3/assistente/estado", { cache: "no-store" }),
        fetch("/b3/assistente/paineis", { cache: "no-store" }),
        fetch("/b3/snapshot", { cache: "no-store" }),
      ]);
      if (rEstado.status === 401 || rPaineis.status === 401) {
        setNeedLogin(true);
        return;
      }
      if (!rEstado.ok) {
        setErr("Não foi possível carregar o Assistente.");
        return;
      }
      const data = (await rEstado.json()) as AssistantStateView;
      setNeedLogin(false);
      setState(data);
      setBrain((prev) => prev || data.brains.find((b) => b.configured)?.id || "claude");
      if (rPaineis.ok) {
        const p = (await rPaineis.json()) as { panels: SavedPanel[] };
        setPanels(p.panels);
      }
      if (rSnap.ok) setSnap((await rSnap.json()) as B3Snapshot);
    } catch {
      setErr("O Beebots B3 não respondeu.");
    }
  }, []);

  useEffect(() => {
    document.title = "Beebots B3 · Assistente";
    void load();
    const t = setInterval(async () => {
      const r = await fetch("/b3/snapshot", { cache: "no-store" }).catch(() => null);
      if (r?.ok) setSnap((await r.json()) as B3Snapshot);
    }, 5000);
    return () => clearInterval(t);
  }, [load]);

  const send = async (text: string) => {
    const msg = text.trim();
    if (!msg || sending) return;
    setErr(null);
    setSending(true);
    setMessages((m) => [...m, { role: "user", text: msg }]);
    setInput("");
    try {
      const r = await fetch("/b3/assistente/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message: msg, brain: brain || undefined }),
      });
      if (r.status === 401) {
        setNeedLogin(true);
        return;
      }
      const data = (await r.json()) as ChatResponse & { error?: string };
      if (!r.ok) {
        setErr(data.error ?? "Erro ao responder.");
        return;
      }
      setMessages((m) => [...m, { role: "assistant", text: data.reply, tools: data.toolsUsed, openRoute: data.openRoute }]);
      if (data.pendingConfirmation) setPendingAction(data.pendingConfirmation);
      if (state?.voice?.configured && !voice.prefs.textOnly) void voice.speak(data.reply);
      if (data.panel) {
        setPanelName(data.panel.name);
        setWidgets(data.panel.widgets);
      }
      if (data.openRoute && data.openRoute !== "#/b3/assistente") {
        location.hash = data.openRoute;
      }
      void load();
    } catch {
      setErr("O Beebots B3 não respondeu.");
    } finally {
      setSending(false);
    }
  };

  const onConfirmAction = async (confirmed: boolean) => {
    if (!pendingAction) return;
    const id = pendingAction.id;
    setPendingAction(null);
    const r = await fetch("/b3/assistente/confirmar", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id, confirmed }),
    });
    const res = (await r.json().catch(() => null)) as { message?: string; error?: string } | null;
    setMessages((m) => [...m, { role: "assistant", text: res?.message ?? res?.error ?? (confirmed ? "Confirmado." : "Cancelado.") }]);
    void load();
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void send(input);
  };

  const saveCurrentPanel = async () => {
    const name = prompt("Nome do painel:", panelName)?.trim();
    if (!name) return;
    const r = await fetch("/b3/assistente/paineis", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: panelId || undefined, name, widgets }),
    });
    if (r.ok) {
      const saved = (await r.json()) as SavedPanel;
      setPanelId(saved.id);
      setPanelName(saved.name);
      void load();
    }
  };

  const renameCurrent = async () => {
    if (!panelId) return;
    const name = prompt("Novo nome do painel:", panelName)?.trim();
    if (!name) return;
    const r = await fetch("/b3/assistente/paineis/acao", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "rename", id: panelId, name }),
    });
    if (r.ok) {
      setPanelName(name);
      void load();
    }
  };

  const duplicateCurrent = async () => {
    if (!panelId) return;
    const name = prompt("Nome da cópia:", `${panelName} (cópia)`)?.trim();
    if (!name) return;
    const r = await fetch("/b3/assistente/paineis/acao", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "duplicate", id: panelId, name }),
    });
    if (r.ok) void load();
  };

  const doDeleteConfirmed = async () => {
    if (!confirmDelete) return;
    const r = await fetch("/b3/assistente/paineis/acao", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "delete", id: confirmDelete.id, confirmed: true }),
    });
    if (r.ok) {
      setConfirmDelete(null);
      setPanelId("");
      setPanelName("Painel ao vivo");
      void load();
    }
  };

  const moveWidget = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= widgets.length) return;
    const next = [...widgets];
    [next[idx], next[target]] = [next[target]!, next[idx]!];
    setWidgets(next);
  };

  if (needLogin) {
    return (
      <main className="b3">
        <Head tab="assistente" />
        <Login onDone={() => void load()} />
      </main>
    );
  }

  return (
    <main className="b3" style={{ maxWidth: "1440px" }}>
      <Head tab="assistente" onLeft={() => setNeedLogin(true)}>
        {state && (
          <p className="b3-muted">
            IA hoje: US$ {state.spentTodayUsd.toFixed(4)} / US$ {state.dailyUsdCap.toFixed(2)} ({state.callsToday})
            {state.voice && ` · Voz hoje: US$ ${state.voice.spentTodayUsd.toFixed(4)} / US$ ${state.voice.dailyUsdCap.toFixed(2)}`}
          </p>
        )}
      </Head>

      {state && !state.readerConnected && (
        <p className="b3-warning" role="alert">
          ■ O leitor de preços (MT5) está parado. Os números em tempo real podem estar desatualizados.
        </p>
      )}
      {err && (
        <p className="b3-warning" role="alert">
          {err}
        </p>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "minmax(320px, 420px) 1fr", gap: "1rem", alignItems: "start" }}>
        {/* CHAT (esquerda) */}
        <section style={{ background: "rgba(255,255,255,0.02)", border: "1px solid var(--axis, #2a2d3a)", borderRadius: "10px", padding: "1rem" }}>
          <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap", marginBottom: "0.75rem" }}>
            <h2 style={{ margin: 0, fontSize: "1.05em" }}>Assistente</h2>
            {state && (
              <select aria-label="Cérebro" value={brain} onChange={(e) => setBrain(e.target.value as Who)} style={{ marginLeft: "auto" }}>
                {state.brains.map((b) => (
                  <option key={b.id} value={b.id} disabled={!b.configured}>
                    {b.label} ({b.vendor}){b.configured ? "" : " — sem chave"}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap", marginBottom: "0.75rem" }}>
            {SUGGESTIONS.map((s) => (
              <button key={s} type="button" disabled={sending} onClick={() => void send(s)} style={{ fontSize: "0.8em", padding: "4px 8px" }}>
                {s}
              </button>
            ))}
          </div>

          <div
            aria-live="polite"
            style={{
              border: "1px solid var(--axis, #2a2d3a)",
              borderRadius: "8px",
              padding: "0.75rem",
              minHeight: "320px",
              maxHeight: "480px",
              overflowY: "auto",
              display: "flex",
              flexDirection: "column",
              gap: "0.6rem",
              marginBottom: "0.75rem",
            }}
          >
            {messages.length === 0 && <p className="b3-muted">Peça quadros ("mini índice em 5 minutos e placar") ou informações da B3.</p>}
            {messages.map((m, idx) => (
              <div
                key={idx}
                style={{
                  alignSelf: m.role === "user" ? "flex-end" : "flex-start",
                  maxWidth: "90%",
                  padding: "0.55rem 0.75rem",
                  borderRadius: "8px",
                  background: m.role === "user" ? "rgba(79, 195, 247, 0.14)" : "rgba(255, 255, 255, 0.05)",
                  whiteSpace: "pre-wrap",
                  fontSize: "0.92em",
                }}
              >
                <strong>{m.role === "user" ? "Você" : "Assistente"}:</strong> {m.text}
                {m.tools && m.tools.length > 0 && (
                  <div className="b3-muted" style={{ fontSize: "0.78em", marginTop: "0.25rem" }}>
                    Ferramentas: {m.tools.join(", ")}
                  </div>
                )}
              </div>
            ))}
          </div>

          {pendingAction && (
            <div role="alert" style={{ padding: "0.75rem", marginBottom: "0.75rem", borderRadius: "8px", border: "1px solid #fbbf24", background: "rgba(251, 191, 36, 0.1)" }}>
              <strong>{pendingAction.title}</strong>
              <div style={{ fontSize: "0.88em", marginTop: "0.25rem" }}>Antes: {pendingAction.before}</div>
              <div style={{ fontSize: "0.88em" }}>Depois: {pendingAction.after}</div>
              <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.5rem" }}>
                <button type="button" onClick={() => void onConfirmAction(true)}>
                  Confirmar
                </button>
                <button type="button" onClick={() => void onConfirmAction(false)}>
                  Cancelar
                </button>
              </div>
            </div>
          )}

          <form onSubmit={onSubmit} style={{ display: "flex", gap: "0.5rem" }}>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Pergunte ou peça um painel..."
              disabled={sending}
              maxLength={2000}
              style={{ flex: 1, padding: "0.55rem 0.75rem" }}
            />
            <button
              type="button"
              onPointerDown={() => void voice.startListening((t) => void send(t))}
              onPointerUp={voice.stopListening}
              onPointerCancel={voice.stopListening}
              title="Segurar para falar"
            >
              {voice.listening ? "Ouvindo..." : "Voz"}
            </button>
            <button type="submit" disabled={sending || !input.trim()}>
              {sending ? "..." : "Enviar"}
            </button>
          </form>
          {voice.voiceError && <p className="b3-muted" style={{ marginTop: "0.4rem", fontSize: "0.82em" }}>{voice.voiceError}</p>}
          {state?.voice && (
            <details style={{ marginTop: "0.65rem", fontSize: "0.85em" }}>
              <summary>Voz (ElevenLabs {state.voice.configured ? "ligada" : "sem chave em Dados"})</summary>
              <div style={{ display: "grid", gap: "0.45rem", marginTop: "0.5rem" }}>
                <label>
                  <input type="checkbox" checked={voice.prefs.textOnly} onChange={(e) => voice.setPrefs((p) => ({ ...p, textOnly: e.target.checked }))} /> Só texto
                </label>
                <label>
                  Voz PT-BR:{" "}
                  <select value={voice.prefs.voiceId} onChange={(e) => voice.setPrefs((p) => ({ ...p, voiceId: e.target.value }))}>
                    {state.voice.voices.map((v) => (
                      <option key={v.id} value={v.id}>{v.label}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Transcrição:{" "}
                  <select value={voice.prefs.stt} onChange={(e) => voice.setPrefs((p) => ({ ...p, stt: e.target.value as SttMode }))}>
                    <option value="browser">Navegador (grátis)</option>
                    <option value="scribe" disabled={!state.voice.configured}>ElevenLabs Scribe</option>
                  </select>
                </label>
                <label>
                  Velocidade ({voice.prefs.speed.toFixed(1)}×):{" "}
                  <input type="range" min={0.7} max={1.2} step={0.1} value={voice.prefs.speed} onChange={(e) => voice.setPrefs((p) => ({ ...p, speed: Number(e.target.value) }))} />
                </label>
                <label>
                  Volume ({Math.round(voice.prefs.volume * 100)}%):{" "}
                  <input type="range" min={0} max={1} step={0.1} value={voice.prefs.volume} onChange={(e) => voice.setPrefs((p) => ({ ...p, volume: Number(e.target.value) }))} />
                </label>
              </div>
            </details>
          )}
        </section>

        {/* PAINEL LIVRE (direita) */}
        <section style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}>
          <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", alignItems: "center", padding: "0.75rem", border: "1px solid var(--axis, #2a2d3a)", borderRadius: "10px", background: "rgba(255,255,255,0.02)" }}>
            <strong>{panelName}</strong>
            <select
              aria-label="Painéis salvos"
              value={panelId}
              onChange={(e) => {
                const found = panels.find((p) => p.id === e.target.value);
                setPanelId(e.target.value);
                if (found) {
                  setPanelName(found.name);
                  setWidgets(found.widgets);
                }
              }}
            >
              <option value="">Painel atual</option>
              {panels.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <button type="button" onClick={() => void saveCurrentPanel()}>
              Salvar
            </button>
            {panelId && (
              <>
                <button type="button" onClick={() => void renameCurrent()}>
                  Renomear
                </button>
                <button type="button" onClick={() => void duplicateCurrent()}>
                  Duplicar
                </button>
                <button type="button" onClick={() => setConfirmDelete(panels.find((p) => p.id === panelId) ?? null)}>
                  Apagar
                </button>
              </>
            )}
            <div style={{ marginLeft: "auto", display: "flex", gap: "0.35rem", alignItems: "center" }}>
              <select aria-label="Tipo do novo quadro" value={addKind} onChange={(e) => setAddKind(e.target.value as WidgetKind)}>
                {(Object.keys(WIDGET_LABELS) as WidgetKind[]).map((k) => (
                  <option key={k} value={k}>
                    {WIDGET_LABELS[k]}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() =>
                  setWidgets((ws) => [...ws, { id: `w-${Date.now().toString(36)}`, kind: addKind, asset: "WIN", timeframe: "5m", cols: addKind === "candles" ? 2 : 1, rows: 1 }])
                }
              >
                + Quadro
              </button>
            </div>
          </div>

          {confirmDelete && (
            <div role="alert" style={{ padding: "0.85rem", borderRadius: "8px", border: "1px solid #ef4d5e", background: "rgba(239, 77, 94, 0.1)" }}>
              <strong>Confirmar exclusão do painel?</strong>
              <div>Antes: painel "{confirmDelete.name}" salvo com {confirmDelete.widgets.length} quadro(s).</div>
              <div>Depois: painel removido permanentemente.</div>
              <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.5rem" }}>
                <button type="button" onClick={() => void doDeleteConfirmed()}>
                  Confirmar
                </button>
                <button type="button" onClick={() => setConfirmDelete(null)}>
                  Cancelar
                </button>
              </div>
            </div>
          )}

          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: "0.85rem" }}>
            {widgets.map((w, idx) => (
              <WidgetCard
                key={w.id}
                w={w}
                snap={snap}
                onMove={(dir) => moveWidget(idx, dir)}
                onChange={(next) => setWidgets((ws) => ws.map((x) => (x.id === w.id ? next : x)))}
                onClose={() => setWidgets((ws) => ws.filter((x) => x.id !== w.id))}
              />
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
