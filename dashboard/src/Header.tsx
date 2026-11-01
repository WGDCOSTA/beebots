import { useEffect, useState } from "react";
import { money, signed } from "./BeeColumn";
import { HiveButton } from "./Hive";
import { ALL_BEES, PROFILE, type Snapshot, type SystemInfo } from "./types";
import { VisitorMap } from "./VisitorMap";

function Clock() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return <span className="num">{new Date(now).toISOString().slice(11, 19)} UTC</span>;
}

function Recon({ recon, mode }: { recon: Snapshot["recon"] | undefined; mode: Snapshot["mode"] | undefined }) {
  const paper = mode === "dry";
  // Paper trading has no exchange account to reconcile. Its quotes are still the live public OKX feed; only our
  // wallet, orders and fills are simulated. Keep that distinction visible instead of calling the whole feed simulated.
  const state = paper || !recon || recon.ok === null ? "idle" : recon.ok ? "ok" : "bad";
  const text =
    paper ? "live OKX prices · simulated money" : state === "ok" ? "books match OKX" : state === "bad" ? recon!.detail : "first check pending";
  return (
    <div className={`recon recon-${state}`} title={paper ? "Live public OKX market data; wallet, orders and fills are simulated." : recon?.detail}>
      <span className="recon-light" aria-hidden />
      <div>
        <div className="eyebrow">{paper ? "Market feed" : "Reconciliation"}</div>
        <div className="recon-text">
          {state === "ok" ? "✓ " : state === "bad" ? "✗ " : ""}
          {text}
          {state === "ok" && <span className="recon-more"> to the cent</span>}
        </div>
      </div>
    </div>
  );
}

function Counter({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "good" | "bad" }) {
  return (
    <div className="counter">
      <div className="eyebrow">{label}</div>
      <div className={`counter-value num ${tone ?? ""}`}>{value}</div>
      {sub && <div className="counter-sub num">{sub}</div>}
    </div>
  );
}

export function Header({ snap, connected, stalled, soundOn, onSound }: { snap: Snapshot | null; connected: boolean; stalled: boolean; soundOn: boolean; onSound: () => void }) {
  const day = snap?.startedAt ? Math.floor((Date.now() - snap.startedAt) / 86_400_000) + 1 : 1;
  const t = snap?.totals;
  const jev = snap?.jev;
  const orders = snap?.bees.reduce((a, b) => a + b.totals.orders, 0) ?? 0;
  const decisions = snap?.bees.reduce((a, b) => a + b.totals.decisions, 0) ?? 0;
  const live = connected && !stalled;
  const [map, setMap] = useState(false);
  return (
    <header className="top">
      <div className="brand">
        <div className="brand-row">
          <div className="logo" aria-label="Glitchbunny">
            Glitch<span>bunny</span>
          </div>
          <HiveButton />
          <a className="nav-pill" href="#/lab">
            Lab & warren memory
          </a>
          <a className="nav-pill" href="#/admin">
            Admin
          </a>
        </div>
        <div className="brand-sub">
          <span className={`mode mode-${snap?.mode ?? "dry"}`}>{snap?.mode === "live" ? "● LIVE MONEY" : snap?.mode === "demo" ? "OKX DEMO" : "PAPER TRADING"}{snap?.closed ? (snap.closed.flat ? " · ENDED" : " · CLOSING") : ""}</span>
          {snap?.update ? (
            <a className="update-pill" href={`${PROFILE.links?.code ?? "https://github.com/imikerussell/beebots"}/releases/latest`} target="_blank" rel="noopener" title={`You run ${snap.update.current}. See what's new and how to update.`}>
              Update available: {snap.update.latest} ↗
            </a>
          ) : null}
          <span className="dim">
            day {day} · {ALL_BEES.length} bunnies · OKX X-Perps · not financial advice
          </span>
        </div>
      </div>

      <div className="counters">
        <Counter label="Total P&L" value={t ? signed(t.pnlUsd) : "–"} tone={t ? (t.pnlUsd >= 0 ? "good" : "bad") : undefined} sub={`${orders} orders`} />
        <Counter label="Fees paid" value={t ? money(t.feesUsd) : "–"} sub="taker 0.05%" />
        <Counter label="Funding" value={t ? signed(t.fundingUsd) : "–"} sub="00 · 08 · 16 UTC" />
        <Counter
          label="Jev spend"
          value={t ? money(t.jevUsd, 4) : "–"}
          sub={jev ? `today ${money(jev.spentTodayUsd, 3)} of ${money(jev.dailyCapUsd, 0)} cap` : undefined}
        />
        <Counter label="Decisions" value={decisions.toLocaleString()} sub={jev?.down ? "Jev unreachable: holding" : jev?.capTripped ? "Jev cap hit: holding" : "every one recorded"} tone={jev?.down || jev?.capTripped ? "bad" : undefined} />
        <button className="counter" onClick={() => setMap(true)} title="See where visitors come from">
          <div className="eyebrow">Visitors 🌍</div>
          <div className="counter-value num">{snap?.visitors ? snap.visitors.total.toLocaleString() : "–"}</div>
          {snap?.visitors && <div className="counter-sub num">{snap.visitors.watching} watching now</div>}
        </button>
        {/* The Warren club: the members' side, where anyone builds their own bunny and races it on paper (the Arena). */}
        <a className="counter club" href="#/arena">
          <div className="eyebrow">The Warren club</div>
          <div className="club-row">
            <span aria-hidden>🐰</span>
            <span>Join</span>
          </div>
          <div className="counter-sub">Build your own bunny →</div>
        </a>
      </div>

      <div className="top-right">
        <Recon recon={snap?.recon} mode={snap?.mode} />
        <div className="conn">
          <span className={`conn-dot ${live ? "on" : "off"}`} />
          <span>{live ? "live" : connected ? "stalled" : "reconnecting"}</span>
          <Clock />
          <button className={`sound ${soundOn ? "on" : ""}`} onClick={onSound} aria-pressed={soundOn}>
            {soundOn ? "🔊" : "🔇"}
          </button>
        </div>
      </div>
      {map && <VisitorMap onClose={() => setMap(false)} />}
    </header>
  );
}

const BRAIN_NAME: Record<string, string> = { openai: "ChatGPT", claude: "Claude", kimi: "Kimi", zai: "GLM" };

/** The engine's intelligence at a glance: which brains are online and which features shape the bunnies right now. */
export function SystemBar({ snap }: { snap: Snapshot | null }) {
  const s = snap?.system;
  if (!s) return null;
  const flag = (on: boolean, label: string, title: string, detail?: string) => (
    <span className={`sys-flag ${on ? "on" : ""}`} title={title}>
      <i />
      {label}
      {detail ? <em>{detail}</em> : null}
    </span>
  );
  const up = s.brains.filter((b) => b.online).length;
  return (
    <div className="sysbar num" role="status">
      <span className="sys-group">
        <span className="sys-key">DECIDER</span>
        <span className="sys-val">Jev {s.jevModel}</span>
        <em>tick {Math.round((snap?.tickMs ?? 0) / 1000)}s</em>
      </span>
      <span className="sys-group" title="Strategic brains: they pick skills and coins; Jev still makes every trade decision">
        <span className="sys-key">BRAINS {up}/{s.brains.length}</span>
        {s.brains.map((b) => (
          <span key={b.id} className={`sys-flag ${b.online ? "on" : ""}`} title={b.online ? `${b.model}` : "no key or sign-in: rules pick"}>
            <i />
            {b.label ?? BRAIN_NAME[b.id] ?? b.id}
          </span>
        ))}
      </span>
      <span className="sys-group">
        <span className="sys-key">INTEL</span>
        {flag(s.labSignals, "lab votes", "Jev sees each bunny's backtested skill vote per coin")}
        {flag(s.watchlist && !s.broadScan, "AI watchlists", s.broadScan ? "Watchlists are advisory; all liquid crypto markets are scanned" : "Brains choose each bunny's coins from lab evidence")}
        {s.research && <details>
          <summary>Market scan: {s.research.scanned} coins · {s.research.opportunities} candidates</summary>
          <p>{s.research.ranked} ranked methods · {s.research.registered} registered. Updated {new Date(s.research.at).toLocaleTimeString()}. Candidates require confirmation by Jev; no validated edge means waiting.</p>
          <table><thead><tr><th>Coin</th><th>Methods checked</th><th>Eligible</th><th>Long / Short</th><th>Gate</th></tr></thead>
            <tbody>{s.research.rows.map((r) => <tr key={r.coin}><td>{r.coin}</td><td>{r.evaluated}</td><td>{r.eligible}</td><td>{r.longs} / {r.shorts}<small> · neutral {r.neutral ?? 0} · agreement {Math.round(100 * (r.agreement ?? 0))}%</small></td><td>{r.reason.replaceAll("_", " ")}{Object.entries(r.evidenceRejections ?? {}).map(([reason, count]) => <div key={reason}><small>{reason.replaceAll("_", " ")}: {count}</small></div>)}</td></tr>)}</tbody>
          </table>
        </details>}
        {flag(s.survival, "survival", "Health tiers, smaller size in danger, rescue councils")}
        {flag(s.rewards, "rewards", "Points and levels unlock skills, brains, limits")}
        {flag(s.maxPositions > 1 && s.rewards, "multi-orders", "Top performers hold several positions inside one leverage cap", `≤${s.maxPositions}`)}
      </span>
      {s.cmc && <MarketGroup cmc={s.cmc} />}
      <span className="sys-group">
        <span className="sys-key">RISK</span>
        <span className="sys-val">≤{s.maxLeverage}x lev</span>
        {s.scalp?.enabled && flag(s.scalp.gateOpen, "scalper", s.scalp.gateOpen ? `Open: ${s.scalp.reason}` : `Closed: ${s.scalp.reason}`, s.scalp.bees ? String(s.scalp.bees) : undefined)}
        {flag(s.macroTrading, "macro squad", s.macroTrading ? "Stocks and commodities trade in verified sessions" : "Macro bunnies watch and learn only (ALLOW_NON_CRYPTO off)", s.macroBees ? String(s.macroBees) : undefined)}
      </span>
    </div>
  );
}

/** A tiny inline trend line (no axes): the shape of a short series, read with the numbers beside it. */
function Spark({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 40},${12 - ((v - lo) / Math.max(1, hi - lo)) * 10 - 1}`).join(" ");
  return (
    <svg className="spark" width="40" height="12" viewBox="0 0 40 12" aria-hidden>
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

/** The whole crypto market at a glance (CoinMarketCap via the engine): Fear & Greed and its week, altcoin season, BTC
 * dominance, the market cap's day, the leading sector. Shared by the live site's system bar and the Arena's. */
export function MarketGroup({ cmc }: { cmc: NonNullable<SystemInfo["cmc"]> }) {
  return (
    <span className="sys-group" title={`CoinMarketCap, updated ${new Date(cmc.updatedAt).toLocaleTimeString()}`}>
      <span className="sys-key">MARKET</span>
      {cmc.fearGreed && (
        <span className={`sys-val ${cmc.fearGreed.value >= 55 ? "up" : cmc.fearGreed.value <= 45 ? "down" : ""}`} title="Fear & Greed (0 extreme fear, 100 extreme greed)">
          F&amp;G {cmc.fearGreed.value} <em>{cmc.fearGreed.label}</em>
        </span>
      )}
      {cmc.fearTrend && (
        <span className={`sys-val ${cmc.fearTrend.change > 0 ? "up" : cmc.fearTrend.change < 0 ? "down" : ""}`} title={`Fear & Greed over the last week: ${cmc.fearTrend.days.join(" → ")}`}>
          <Spark values={cmc.fearTrend.days} /> {cmc.fearTrend.change > 0 ? "▲" : cmc.fearTrend.change < 0 ? "▼" : "■"}
          {Math.abs(cmc.fearTrend.change)} 7d
        </span>
      )}
      {cmc.altSeason && cmc.altSeason.index !== null && (
        <span className={`sys-val ${cmc.altSeason.index >= 75 ? "up" : cmc.altSeason.index <= 25 ? "down" : ""}`} title={`Altcoin Season Index (0 bitcoin season … 100 altcoin season). Year range ${cmc.altSeason.yearlyLow ?? "?"}–${cmc.altSeason.yearlyHigh ?? "?"}`}>
          ALT {cmc.altSeason.index} <em>{cmc.altSeason.label}</em>
        </span>
      )}
      {cmc.btcDominancePct !== null && <span className="sys-val" title="Bitcoin dominance">BTC dom {cmc.btcDominancePct}%</span>}
      {cmc.mcapChange24hPct !== null && (
        <span className={`sys-val ${cmc.mcapChange24hPct >= 0 ? "up" : "down"}`} title="Total crypto market cap, 24h change">
          mcap {cmc.mcapChange24hPct >= 0 ? "+" : ""}
          {cmc.mcapChange24hPct}%
        </span>
      )}
      {cmc.sectors?.hot[0] && (
        <span className="sys-val up" title={`Leading sectors today: ${cmc.sectors.hot.map((x) => `${x.name} ${x.pct >= 0 ? "+" : ""}${x.pct}%`).join(", ")}`}>
          🔥 {cmc.sectors.hot[0].name}
        </span>
      )}
    </span>
  );
}
