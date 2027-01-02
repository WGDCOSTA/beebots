import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { AssistantStateView, ChatResponse } from "../../src/b3/assistente/types.js";
import type { Who } from "../../src/b3/opinion/brains.js";
import { Head, Login } from "./B3Shell";

interface ChatMsg {
  role: "user" | "assistant";
  text: string;
  tools?: string[];
  openRoute?: string | null;
}

const SUGGESTIONS = [
  "Como está o leitor e as cotações agora?",
  "Qual o placar das abelhas?",
  "Resumo das notícias de hoje",
  "Abre a tela de dados",
];

export function B3Assistente() {
  const [state, setState] = useState<AssistantStateView | null>(null);
  const [needLogin, setNeedLogin] = useState(false);
  const [brain, setBrain] = useState<Who | "">("");
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/b3/assistente/estado", { cache: "no-store" });
      if (r.status === 401) {
        setNeedLogin(true);
        return;
      }
      if (!r.ok) {
        setErr("Não foi possível carregar o Assistente.");
        return;
      }
      const data = (await r.json()) as AssistantStateView;
      setNeedLogin(false);
      setState(data);
      setBrain((prev) => prev || data.brains.find((b) => b.configured)?.id || "claude");
    } catch {
      setErr("O Beebots B3 não respondeu.");
    }
  }, []);

  useEffect(() => {
    document.title = "Beebots B3 · Assistente";
    void load();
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

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void send(input);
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
    <main className="b3">
      <Head tab="assistente" onLeft={() => setNeedLogin(true)}>
        {state && (
          <p className="b3-muted">
            Gasto IA hoje: US$ {state.spentTodayUsd.toFixed(4)} / US$ {state.dailyUsdCap.toFixed(2)} ({state.callsToday} chamadas)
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

      <section className="b3-card">
        <div style={{ display: "flex", gap: "1rem", alignItems: "center", flexWrap: "wrap", marginBottom: "1rem" }}>
          <h2 style={{ margin: 0 }}>Assistente (Etapa 1 · Chat e Leitura)</h2>
          {state && (
            <label style={{ marginLeft: "auto", display: "flex", gap: "0.5rem", alignItems: "center" }}>
              <span>Cérebro:</span>
              <select value={brain} onChange={(e) => setBrain(e.target.value as Who)}>
                {state.brains.map((b) => (
                  <option key={b.id} value={b.id} disabled={!b.configured}>
                    {b.label} ({b.vendor}){b.configured ? "" : " — sem chave"}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginBottom: "1rem" }}>
          {SUGGESTIONS.map((s) => (
            <button key={s} type="button" className="b3-btn" disabled={sending} onClick={() => void send(s)}>
              {s}
            </button>
          ))}
        </div>

        <div
          aria-live="polite"
          style={{
            border: "1px solid var(--line, #2a2d3a)",
            borderRadius: "8px",
            padding: "1rem",
            minHeight: "260px",
            maxHeight: "460px",
            overflowY: "auto",
            display: "flex",
            flexDirection: "column",
            gap: "0.75rem",
            marginBottom: "1rem",
          }}
        >
          {messages.length === 0 && <p className="b3-muted">Pergunte sobre cotações, placar das abelhas, sinais, diário, notícias ou peça para abrir uma tela.</p>}
          {messages.map((m, idx) => (
            <div
              key={idx}
              style={{
                alignSelf: m.role === "user" ? "flex-end" : "flex-start",
                maxWidth: "85%",
                padding: "0.65rem 0.9rem",
                borderRadius: "8px",
                background: m.role === "user" ? "rgba(79, 195, 247, 0.14)" : "rgba(255, 255, 255, 0.05)",
                whiteSpace: "pre-wrap",
              }}
            >
              <strong>{m.role === "user" ? "Você" : "Assistente"}:</strong> {m.text}
              {m.tools && m.tools.length > 0 && (
                <div className="b3-muted" style={{ fontSize: "0.8em", marginTop: "0.35rem" }}>
                  Ferramentas: {m.tools.join(", ")}
                </div>
              )}
              {m.openRoute && (
                <div style={{ marginTop: "0.35rem" }}>
                  <a href={m.openRoute}>Ir para {m.openRoute}</a>
                </div>
              )}
            </div>
          ))}
        </div>

        <form onSubmit={onSubmit} style={{ display: "flex", gap: "0.5rem" }}>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Digite sua pergunta ou comando de leitura..."
            disabled={sending}
            maxLength={2000}
            style={{ flex: 1, padding: "0.6rem 0.8rem" }}
          />
          <button type="submit" className="b3-btn" disabled={sending || !input.trim()}>
            {sending ? "Pensando..." : "Enviar"}
          </button>
        </form>
      </section>

      {state && state.recentLog.length > 0 && (
        <details style={{ marginTop: "1rem" }}>
          <summary>Registro de ações recentes ({state.recentLog.length})</summary>
          <ul>
            {state.recentLog.map((entry) => (
              <li key={entry.id}>
                <code>{new Date(entry.ts).toLocaleTimeString("pt-BR")}</code> · <strong>{entry.tool}</strong> ({entry.status}) — {entry.requestSummary}
              </li>
            ))}
          </ul>
        </details>
      )}
    </main>
  );
}
