import { useEffect, useState } from "react";
import type { Widget, WidgetKind } from "../../src/b3/assistente/types.js";
import { useBoard } from "./b3Board";
import type { B3Snapshot } from "./B3Feed";
import { digits, money, number, type Asset } from "./B3Shell";
import { TradeChart } from "./B3TradeChart";
import { BRASILIA, HERE } from "./b3Time";

export const WIDGET_LABELS: Record<WidgetKind, string> = {
  cotacao: "Cotação",
  candles: "Gráfico de candles",
  agressores: "Agressores",
  sinais: "Sinais",
  abelhas: "Abelhas e diário",
  placar: "Placar das abelhas",
  estatisticas: "Estatísticas",
  noticias: "Notícias",
  mundo: "Mercados do mundo",
  ouro_forex: "Ouro e forex",
  relogios: "Relógios (BRT / IE)",
  resumo: "Resumo em texto",
};

const fmtBrt = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", second: "2-digit" });
const fmtIe = new Intl.DateTimeFormat("pt-BR", { timeZone: "Europe/Dublin", hour: "2-digit", minute: "2-digit", second: "2-digit" });
const fmtTime = new Intl.DateTimeFormat("pt-BR", { timeZone: HERE, hour: "2-digit", minute: "2-digit" });

function CandlesCard({ w, snap }: { w: Widget; snap: B3Snapshot | null }) {
  const asset: Asset = w.asset === "WDO" ? "WDO" : "WIN";
  const minutes = (w.timeframe ?? "5m").replace("m", "");
  const [board, err] = useBoard(asset, minutes);
  if (err) return <p className="b3-muted">{err}</p>;
  if (!board) return <p className="b3-muted">Carregando candles de {asset} ({minutes}m)...</p>;
  return <TradeChart b={board} live={snap} d={digits(asset)} />;
}

function ClocksCard() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
      <div style={{ padding: "0.75rem", borderRadius: "8px", background: "rgba(255,255,255,0.03)", border: "1px solid var(--axis, #2a2d3a)" }}>
        <div className="b3-muted" style={{ fontSize: "0.8em" }}>Brasília ({BRASILIA})</div>
        <strong style={{ fontSize: "1.4em", fontVariantNumeric: "tabular-nums" }}>{fmtBrt.format(now)}</strong>
      </div>
      <div style={{ padding: "0.75rem", borderRadius: "8px", background: "rgba(255,255,255,0.03)", border: "1px solid var(--axis, #2a2d3a)" }}>
        <div className="b3-muted" style={{ fontSize: "0.8em" }}>Irlanda (Europe/Dublin)</div>
        <strong style={{ fontSize: "1.4em", fontVariantNumeric: "tabular-nums" }}>{fmtIe.format(now)}</strong>
      </div>
    </div>
  );
}

function WidgetBody({ w, snap }: { w: Widget; snap: B3Snapshot | null }) {
  if (w.kind === "relogios") return <ClocksCard />;
  if (w.kind === "resumo") {
    return <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{w.text || "Peça ao Assistente um resumo ou edite este quadro."}</p>;
  }
  if (w.kind === "candles") return <CandlesCard w={w} snap={snap} />;
  if (!snap) return <p className="b3-muted">Carregando dados da B3...</p>;

  switch (w.kind) {
    case "cotacao": {
      const list = snap.assets.filter((a) => !w.asset || a.root === w.asset);
      return (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(135px, 1fr))", gap: "0.5rem" }}>
          {list.map((a) => (
            <div key={a.root} style={{ padding: "0.5rem", borderRadius: "6px", background: "rgba(255,255,255,0.03)", border: "1px solid var(--axis, #2a2d3a)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85em" }}>
                <strong>{a.symbol ?? a.root}</strong>
                <span className="b3-muted">{a.state}</span>
              </div>
              <div style={{ fontSize: "1.1em", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
                {a.last !== null ? number(a.last, a.root === "WIN" ? 0 : 2) : "—"}
              </div>
              <div className="b3-muted" style={{ fontSize: "0.75em" }}>
                {a.quoteTs ? fmtTime.format(a.quoteTs) : "sem hora"}
              </div>
            </div>
          ))}
        </div>
      );
    }

    case "agressores": {
      const rows = snap.stats.filter((s) => !w.asset || s.asset === w.asset);
      return (
        <ul style={{ margin: 0, paddingLeft: "1.1rem" }}>
          {rows.map((s) => (
            <li key={s.asset}>
              <strong>{s.asset}</strong> · Dia: +{number(s.pressure.day.buy)} compra / -{number(s.pressure.day.sell)} venda
              {s.pressure.five ? ` (5m: ${number(s.pressure.five.buy - s.pressure.five.sell)})` : ""}
            </li>
          ))}
        </ul>
      );
    }

    case "sinais": {
      const active = snap.signals.rules.filter((r) => r.signal !== null);
      if (!active.length) return <p className="b3-muted">Nenhum sinal ativo agora.</p>;
      return (
        <ul style={{ margin: 0, paddingLeft: "1.1rem" }}>
          {active.slice(0, 6).map((r) => (
            <li key={r.method}>
              <strong>{r.name}</strong> ({r.asset}) · {r.signal!.side > 0 ? "▲ Compra" : "▼ Venda"}
              {r.signal!.entry !== null ? ` em ${number(r.signal!.entry, r.asset === "WIN" ? 0 : 1)}` : ""}
            </li>
          ))}
        </ul>
      );
    }

    case "abelhas":
    case "placar": {
      const bees = snap.team.bees;
      if (!bees.length) return <p className="b3-muted">Nenhuma abelha registrada ainda.</p>;
      return (
        <table style={{ width: "100%", fontSize: "0.9em", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              <th align="left">Abelha</th>
              <th align="right">Oper.</th>
              <th align="right">Ganhas</th>
              <th align="right">Líquido</th>
            </tr>
          </thead>
          <tbody>
            {bees.slice(0, 8).map((b) => (
              <tr key={b.method}>
                <td>{b.name}</td>
                <td align="right">{b.account.trades}</td>
                <td align="right">{b.account.wins}</td>
                <td align="right">{money(b.account.balance)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      );
    }

    case "estatisticas":
      return (
        <ul style={{ margin: 0, paddingLeft: "1.1rem" }}>
          <li>Leitor: {snap.reader.connected ? "● Ligado" : "■ Parado"}</li>
          <li>Atraso p50: {snap.latency?.n ? `${number(snap.latency.p50)} ms` : "—"}</li>
          <li>Recusados hoje: {snap.rejectsToday}</li>
        </ul>
      );

    case "noticias":
      return snap.room.headlines.length ? (
        <ul style={{ margin: 0, paddingLeft: "1.1rem" }}>
          {snap.room.headlines.slice(0, 5).map((n, i) => (
            <li key={i}>
              <strong>{n.outlet}:</strong> {n.title}
            </li>
          ))}
        </ul>
      ) : (
        <p className="b3-muted">Sem manchetes recentes.</p>
      );

    case "mundo":
      return (
        <ul style={{ margin: 0, paddingLeft: "1.1rem" }}>
          {snap.night.markets.slice(0, 6).map((m) => (
            <li key={m.id}>
              <strong>{m.id}:</strong> {m.change !== null ? `${number(m.change * 100, 2)}%` : "—"}
            </li>
          ))}
        </ul>
      );

    case "ouro_forex":
      return (
        <ul style={{ margin: 0, paddingLeft: "1.1rem" }}>
          <li>Ouro: {snap.gold.bees.length} abelha(s) · {money(snap.gold.bees.reduce((s, b) => s + b.account.balance, 0))}</li>
          <li>Forex: {snap.forex.bees.length} abelha(s) · {money(snap.forex.bees.reduce((s, b) => s + b.account.balance, 0))}</li>
          <li>Índices EUA: {snap.indices.bees.length} abelha(s) · {money(snap.indices.bees.reduce((s, b) => s + b.account.balance, 0))}</li>
        </ul>
      );
  }
}

export function WidgetCard({
  w,
  snap,
  onMove,
  onChange,
  onClose,
}: {
  w: Widget;
  snap: B3Snapshot | null;
  onMove: (dir: -1 | 1) => void;
  onChange: (next: Widget) => void;
  onClose: () => void;
}) {
  return (
    <article
      style={{
        gridColumn: `span ${w.cols}`,
        background: "rgba(255, 255, 255, 0.03)",
        border: "1px solid var(--axis, #2a2d3a)",
        borderRadius: "10px",
        padding: "0.85rem",
        display: "flex",
        flexDirection: "column",
        gap: "0.6rem",
      }}
    >
      <header style={{ display: "flex", gap: "0.35rem", alignItems: "center", flexWrap: "wrap", borderBottom: "1px solid rgba(255,255,255,0.06)", paddingBottom: "0.45rem" }}>
        <strong style={{ marginRight: "auto" }}>{w.title || WIDGET_LABELS[w.kind]}</strong>
        <select
          aria-label="Trocar quadro"
          value={w.kind}
          onChange={(e) => onChange({ ...w, kind: e.target.value as WidgetKind, title: undefined })}
          style={{ fontSize: "0.8em" }}
        >
          {(Object.keys(WIDGET_LABELS) as WidgetKind[]).map((k) => (
            <option key={k} value={k}>
              {WIDGET_LABELS[k]}
            </option>
          ))}
        </select>
        {(w.kind === "candles" || w.kind === "cotacao" || w.kind === "agressores") && (
          <select
            aria-label="Ativo"
            value={w.asset ?? "WIN"}
            onChange={(e) => onChange({ ...w, asset: e.target.value as Widget["asset"] })}
            style={{ fontSize: "0.8em" }}
          >
            {["WIN", "WDO", "PETR4", "VALE3", "ITUB4", "BBDC4", "BBAS3"].map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        )}
        {w.kind === "candles" && (
          <select
            aria-label="Tempo"
            value={w.timeframe ?? "5m"}
            onChange={(e) => onChange({ ...w, timeframe: e.target.value as Widget["timeframe"] })}
            style={{ fontSize: "0.8em" }}
          >
            {["1m", "2m", "5m", "15m"].map((tf) => (
              <option key={tf} value={tf}>
                {tf}
              </option>
            ))}
          </select>
        )}
        <button type="button" title="Mover para trás" onClick={() => onMove(-1)} style={{ padding: "2px 6px", fontSize: "0.8em" }}>
          ←
        </button>
        <button type="button" title="Mover para frente" onClick={() => onMove(1)} style={{ padding: "2px 6px", fontSize: "0.8em" }}>
          →
        </button>
        <button
          type="button"
          title="Redimensionar largura"
          onClick={() => onChange({ ...w, cols: w.cols >= 3 ? 1 : w.cols + 1 })}
          style={{ padding: "2px 6px", fontSize: "0.8em" }}
        >
          {w.cols}×
        </button>
        <button type="button" title="Fechar quadro" onClick={onClose} style={{ padding: "2px 6px", fontSize: "0.8em" }}>
          ×
        </button>
      </header>
      <WidgetBody w={w} snap={snap} />
    </article>
  );
}
