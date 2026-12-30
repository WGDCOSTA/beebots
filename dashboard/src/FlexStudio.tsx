// The workshop of B3-flex: a strategy as boxes and arrows, which the owner makes, tests on the past and follows live with
// made-up money. A bee is never changed: editing one makes a copy.
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Catalog, PieceNow, Recipe } from "../../src/b3/flex/recipe.js";
import type { Trial } from "../../src/b3/flex/trial.js";
import type { WorkshopView } from "../../src/b3/flex/workshop.js";
import { BeeFace, beeName } from "./B3Bee";
import { useAnswer } from "./B3Shell";
import { at } from "./Desk";
import type { FlowBox } from "./FlexFlow";
import { TrialView, VERDICT } from "./FlexTrial";
import { blockIn, boxesOf, fill, num, put, ruleIn, same, without, type BoxId } from "./flexModel";

const FlexFlow = lazy(() => import("./FlexFlow"));
const DRAFT = "b3-flex-rascunho";
const COLOR: Record<string, string> = { mercado: "#9085e9", gatilho: "#3987e5", filtro: "#199e70", horario: "#c98500", stop: "#e66767", saida: "#008300", conta: "#d55181" };
const STATES: Record<WorkshopView["strategies"][number]["state"], string> = { guardada: "○ Guardada", acompanhada: "● Acompanhando", começa: "○ Começa no próximo pregão", parada: "■ Parou" };

interface Draft {
  recipe: Recipe;
  /** The saved strategy that this is an edit of. */
  from: string | null;
}
async function ask<T>(what: string, body?: object): Promise<T | string> {
  try {
    const r = await fetch(`/b3/admin/oficina${what}`, body ? { method: "POST", body: JSON.stringify(body) } : { cache: "no-store" });
    const got = (await r.json()) as T & { error?: string };
    return r.ok ? got : (got.error ?? "Não deu certo. Tente de novo.");
  } catch {
    return "O Beebots B3 não respondeu. Tente de novo.";
  }
}

function useWorkshop() {
  const [w, setW] = useState<WorkshopView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const got = await ask<WorkshopView>("");
    if (typeof got === "string") setError(got);
    else [setW(got), setError(null)];
  }, []);
  const running = Boolean(w?.running);
  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), running ? 1500 : 15_000);
    return () => clearInterval(t);
  }, [load, running]);
  return { w, setW, error, load };
}

const Slider = ({ label, value, min, max, step, unit = "", onChange }: { label: string; value: number; min: number; max: number; step: number; unit?: string; onChange: (n: number) => void }) => {
  const set = (x: number) => Number.isFinite(x) && onChange(Math.round(Math.min(max, Math.max(min, min + Math.round((x - min) / step) * step)) * 100) / 100);
  return (
    <label className="fx-slider">
      <span>{label} <b className="num">{num(value)}{unit}</b></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => set(Number(e.target.value))} />
      <small className="dim num">{num(min)} a {num(max)}</small>
    </label>
  );
};
function Pick<T extends string | number>({ label, options, value, onChange }: { label: string; options: Array<readonly [T, string]>; value: T; onChange: (x: T) => void }) {
  return (
    <div className="fx-pick" role="group" aria-label={label}>
      <span className="small dim">{label}</span>
      <div className="chips">
        {options.map(([id, text]) => (
          <button key={id} type="button" className={`chip ${id === value ? "on" : ""}`} aria-pressed={id === value} onClick={() => onChange(id)}>{text}</button>
        ))}
      </div>
    </div>
  );
}

/** The numbers of the box that was touched. */
function Inspector({ box, r, c, set }: { box: BoxId; r: Recipe; c: Catalog; set: (r: Recipe) => void }) {
  const rule = ruleIn(c, r.trigger.id);
  if (box === "mercado")
    return rule ? <p className="small dim">Uma cópia usa o mesmo mercado e o mesmo tempo de candle da abelha: foi neles que a regra foi medida. Para mudar, comece em branco ou troque o gatilho.</p> : (
      <>
        <Pick label="Mercado" options={[["WIN", "Mini índice"], ["WDO", "Mini dólar"]]} value={r.asset} onChange={(asset) => set({ ...r, asset, minutes: c.sizes[asset].includes(r.minutes) ? r.minutes : c.sizes[asset].at(-1)! })} />
        <Pick label="Cada candle" options={c.sizes[r.asset].map((x) => [x, `${x} min`] as const)} value={r.minutes} onChange={(minutes) => set({ ...r, minutes })} />
        {r.asset === "WIN" && r.minutes === 1 && <p className="small dim">Em 1 minuto não há anos antigos para testar.</p>}
      </>
    );
  if (box === "gatilho" || box.startsWith("filtro:")) {
    if (box === "gatilho" && rule)
      return (
        <>
          <p className="small"><b>▲ Compra:</b> {rule.says.buy}</p>
          <p className="small"><b>▼ Venda:</b> {rule.says.sell}</p>
          <p className="small dim">A entrada é a regra da {beeName(rule.method)}, inteira. Você pode somar filtros e mudar horário, stop e saída. Para outro gatilho, escolha um na lista.</p>
        </>
      );
    const p = box === "gatilho" ? r.trigger : r.filters.find((f) => `filtro:${f.id}` === box);
    const b = p && blockIn(c, p.id);
    if (!b) return null;
    const change = (n: number) => set(box === "gatilho" ? { ...r, trigger: { ...r.trigger, n } } : { ...r, filters: r.filters.map((f) => (f.id === p.id ? { ...f, n } : f)) });
    return (
      <>
        <p className="small"><b>▲ Compra:</b> {fill(b.buy, p.n)}</p>
        <p className="small"><b>▼ Venda:</b> {fill(b.sell, p.n)}</p>
        {b.knob ? <Slider {...b.knob} value={p.n ?? b.knob.start} onChange={change} /> : <p className="small dim">Esta peça não tem número para ajustar.</p>}
        {box !== "gatilho" && <button className="pbtn ghost small" onClick={() => set(without(r, p.id))}>✕ Tirar este filtro</button>}
      </>
    );
  }
  if (box === "horario")
    return (
      <>
        <Pick label="Lado" options={[["ambos", "Compra e venda"], ["compra", "Só compra"], ["venda", "Só venda"]]} value={r.side} onChange={(side) => set({ ...r, side })} />
        <Slider label="Entra a partir das" value={r.from} min={9} max={17} step={1} unit="h" onChange={(from) => set({ ...r, from, until: Math.max(r.until, from + 1) })} />
        <Slider label="Só até as" value={r.until} min={10} max={18} step={1} unit="h" onChange={(until) => set({ ...r, until, from: Math.min(r.from, until - 1) })} />
        <Slider label="Operações por pregão, no máximo" value={r.most} min={1} max={20} step={1} onChange={(most) => set({ ...r, most })} />
        <p className="small dim">Horário de Brasília.</p>
      </>
    );
  if (box === "stop") {
    const s = r.stop;
    const start = { regra: 1, dia: 0.2, candles: 3, reais: 200 };
    return (
      <>
        <Pick label="Onde fica" options={[...(rule ? [["regra", "O da regra"] as const] : []), ["dia", "Parte do dia"], ["candles", "Atrás dos candles"], ["reais", "Em reais"]]} value={s.kind} onChange={(kind) => set({ ...r, stop: { kind, n: start[kind] } })} />
        {s.kind === "regra" && <Slider label="Vezes o da regra" value={s.n} min={0.5} max={3} step={0.25} onChange={(n) => set({ ...r, stop: { kind: "regra", n } })} />}
        {s.kind === "dia" && <Slider label="Parte de um dia comum" value={Math.round(100 * s.n)} min={5} max={100} step={5} unit="%" onChange={(n) => set({ ...r, stop: { kind: "dia", n: n / 100 } })} />}
        {s.kind === "candles" && <Slider label="Candles" value={s.n} min={1} max={20} step={1} onChange={(n) => set({ ...r, stop: { kind: "candles", n } })} />}
        {s.kind === "reais" && (
          <>
            <Slider label="Por contrato, R$" value={s.n} min={20} max={2000} step={10} onChange={(n) => set({ ...r, stop: { kind: "reais", n } })} />
            <p className="small dim num">{r.asset === "WIN" ? `${num(s.n / 0.2)} pontos do mini índice` : `${num(s.n / 10)} pontos do mini dólar`}, antes dos custos.</p>
          </>
        )}
      </>
    );
  }
  if (box === "saida") {
    const e = r.exit;
    const choose = (kind: typeof e.kind) => set({ ...r, exit: kind === "vezes" ? { kind, n: 2 } : kind === "lucro" ? { kind, n: 20 } : { kind } });
    return (
      <>
        <Pick label="Como sai com lucro" options={[...(rule ? [["regra", "Como a regra"] as const] : []), ["vezes", "Vezes o risco"], ["lucro", "Lucro curto"], ["surf", "Surf"]]} value={e.kind} onChange={choose} />
        {e.kind === "vezes" && <Slider label="Alvo, em vezes o risco" value={e.n} min={0.5} max={10} step={0.5} onChange={(n) => set({ ...r, exit: { kind: "vezes", n } })} />}
        {e.kind === "lucro" && <Pick label="Reais por contrato" options={c.profits.map((x) => [x, `R$ ${x}`] as const)} value={e.n as (typeof c.profits)[number]} onChange={(n) => set({ ...r, exit: { kind: "lucro", n } })} />}
        <label className="small">
          <input type="checkbox" checked={r.hold !== null} onChange={(x) => set({ ...r, hold: x.target.checked ? 20 : null })} /> Sair depois de um tempo
        </label>
        {r.hold !== null && <Slider label="Candles" value={r.hold} min={1} max={120} step={1} onChange={(hold) => set({ ...r, hold })} />}
      </>
    );
  }
  return (
    <>
      <Slider label="Maior queda aceita, R$ por contrato" value={r.fall} min={500} max={5000} step={100} onChange={(fall) => set({ ...r, fall })} />
      <p className="small dim">Se o saldo dela cair isso desde o topo, ela para de entrar.</p>
    </>
  );
}

function Palette({ c, r, add, start }: { c: Catalog; r: Recipe; add: (id: string) => void; start: (r: Recipe) => void }) {
  const [find, setFind] = useState("");
  const has = (x: string) => x.toLowerCase().includes(find.trim().toLowerCase());
  const list = (kind: "gatilho" | "filtro") => c.blocks.filter((b) => b.kind === kind && has(`${b.name} ${b.buy}`));
  return (
    <aside className="fx-palette" aria-label="Peças">
      <label className="small">
        Começar de
        <select
          className="pinput"
          value=""
          onChange={(e) => {
            const rule = c.rules.find((x) => x.method === e.target.value);
            start(rule ? { ...rule.recipe, name: `${beeName(rule.method)} do meu jeito` } : c.blank);
          }}
        >
          <option value="" disabled>Escolha…</option>
          <option value="branco">Em branco</option>
          {([["Equipe", false], ["Em treino", true]] as const).map(([label, watch]) => (
            <optgroup key={label} label={label}>
              {c.rules.filter((x) => x.watch === watch).map((x) => <option key={x.method} value={x.method}>Cópia da {beeName(x.method)} ({x.recipe.asset}, {x.recipe.minutes} min)</option>)}
            </optgroup>
          ))}
        </select>
      </label>
      <input className="pinput" type="search" placeholder="Procurar peça" aria-label="Procurar peça" value={find} onChange={(e) => setFind(e.target.value)} />
      {([["gatilho", "Gatilhos", "O que começa a operação. Só um."], ["filtro", "Filtros", `O que também precisa ser verdade. Até ${c.mostFilters}.`]] as const).map(([kind, title, about]) => (
        <details key={kind} open>
          <summary>{title}</summary>
          <p className="small dim">{about}</p>
          <ul>
            {list(kind).map((b) => {
              const on = r.trigger.id === b.id || r.filters.some((f) => f.id === b.id);
              return (
                <li key={b.id}>
                  <button type="button" className={`fx-piece ${kind} ${on ? "on" : ""}`} draggable onDragStart={(e) => e.dataTransfer.setData("text/x-peca", b.id)} onClick={() => add(b.id)} title={`Compra: ${fill(b.buy, b.knob?.start ?? null)}`}>
                    <span>{on ? "✓ " : "+ "}{b.name}</span>
                    <small className="dim">{fill(b.buy, b.knob?.start ?? null)}</small>
                  </button>
                </li>
              );
            })}
          </ul>
        </details>
      ))}
    </aside>
  );
}

function Shelf({ w, open, act, editing }: { w: WorkshopView; editing: string | null; open: (id: string) => void; act: (what: "acompanhar" | "arquivar", id: string, on: boolean) => void }) {
  const [old, setOld] = useState(false);
  const rows = w.strategies.filter((s) => old || !s.archived).reverse();
  const stored = w.strategies.filter((s) => s.archived).length;
  const followed = w.strategies.filter((s) => s.state === "acompanhada" || s.state === "começa").length;
  return (
    <section className="pcard cx-card">
      <div className="fx-detail-head">
        <div>
          <h3>Minhas estratégias</h3>
          <p className="dim small">Cada edição salva vira uma versão nova. {followed} de {w.most} acompanhadas ao vivo, com dinheiro fictício e conta separada.</p>
        </div>
        {stored > 0 && <button className="pbtn ghost small" onClick={() => setOld(!old)}>{old ? "Esconder arquivadas" : `Ver arquivadas (${stored})`}</button>}
      </div>
      {rows.length ? (
        <ul className="fx-shelf">
          {rows.map((s) => {
            const on = s.state === "acompanhada" || s.state === "começa";
            return (
              <li key={s.id} className={editing === s.id ? "on" : ""}>
                <BeeFace method={s.id} size={34} />
                <div>
                  <strong>{s.recipe.name}</strong> <span className="dim small">versão {s.version} · {s.recipe.asset} {s.recipe.minutes} min · {at(s.createdAt)}</span>
                  <div className="small">{STATES[s.state]}{s.archived && " · arquivada"} · {s.verdict ? VERDICT[s.verdict][0] : "ainda não testada"}</div>
                </div>
                <div className="fx-actions">
                  <button className="pbtn ghost small" onClick={() => open(s.id)}>Abrir</button>
                  {(on || s.state === "guardada") && !s.archived && <button className="pbtn small" onClick={() => act("acompanhar", s.id, !on)}>{on ? "Parar" : "Acompanhar"}</button>}
                  {!on && <button className="pbtn ghost small" onClick={() => act("arquivar", s.id, !s.archived)}>{s.archived ? "Desarquivar" : "Arquivar"}</button>}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="cx-empty">Nenhuma ainda. Monte uma no quadro acima e toque em Salvar.</div>
      )}
    </section>
  );
}

const readDraft = (): Draft | null => {
  try {
    const x = JSON.parse(localStorage.getItem(DRAFT) ?? "null") as Draft | null;
    return x && typeof x.recipe?.name === "string" && Array.isArray(x.recipe.filters) ? x : null;
  } catch {
    return null;
  }
};

function Board({ c, first, onDone }: { c: Catalog; /** A bee to copy, or a strategy to open. */ first: string | null; onDone: () => void }) {
  const { w, setW, error, load } = useWorkshop();
  const [{ recipe: r, from }, setDraft] = useState<Draft>(() => readDraft() ?? { recipe: c.blank, from: null });
  const [past, setPast] = useState<Recipe[]>([]);
  const [box, setBox] = useState<BoxId>("gatilho");
  const [said, setSaid] = useState<{ bad: boolean; text: string } | null>(null);
  const [pieces, setPieces] = useState<PieceNow[]>([]);
  const [kept, setKept] = useState<{ recipe: Recipe; at: number; trial: Trial } | null>(null);
  const result = useRef<HTMLDivElement>(null);

  const start = useCallback((recipe: Recipe, of: string | null) => {
    setDraft({ recipe, from: of });
    setPast([]);
    setSaid(null);
    setBox("gatilho");
  }, []);
  const set = (recipe: Recipe) => {
    setPast((p) => [...p.slice(-49), r]);
    setDraft({ recipe, from });
    setSaid(null);
  };
  const open = useCallback(async (id: string, of: WorkshopView) => {
    const s = of.strategies.find((x) => x.id === id);
    if (!s) return;
    start(s.recipe, id);
    const got = s.verdict ? await ask<{ at: number; trial: Trial }>(`/teste?id=${id}`) : null;
    setKept(got && typeof got !== "string" ? { recipe: s.recipe, ...got } : null);
  }, [start]);

  // What another part of the panel asked to edit.
  useEffect(() => {
    if (!first || !w) return;
    const rule = c.rules.find((x) => x.method === first);
    if (rule) start({ ...rule.recipe, name: `${beeName(first)} do meu jeito` }, null);
    else void open(first, w);
    onDone();
  }, [first, w, c, open, start, onDone]);
  useEffect(() => localStorage.setItem(DRAFT, JSON.stringify({ recipe: r, from })), [r, from]);
  useEffect(() => {
    let gone = false;
    const look = async () => {
      const got = await ask<{ pieces: PieceNow[] }>("/pecas", { receita: r });
      if (!gone) setPieces(typeof got === "string" ? [] : got.pieces);
    };
    const [soon, every] = [setTimeout(() => void look(), 500), setInterval(() => void look(), 15_000)];
    return () => {
      gone = true;
      clearTimeout(soon);
      clearInterval(every);
    };
  }, [r]);

  const { boxes: drawn, arrows } = useMemo(() => boxesOf(r, c, beeName), [r, c]);
  const boxes = useMemo(
    () =>
      drawn.map((b): FlowBox => {
        const kind = b.id.split(":")[0]!;
        const now = pieces.find((p) => p.id === (b.id === "gatilho" ? r.trigger.id : b.id.slice(7)));
        return {
          id: b.id, x: b.x, y: b.y, down: true, look: `piece ${kind}`, color: COLOR[kind]!, label: `${b.title}: ${b.text}`, selected: box === b.id, ends: b.id === "mercado" ? "start" : b.id === "conta" ? "end" : undefined,
          view: (
            <>
              <strong>{b.title}</strong>
              <span className="small fx-clamp">{b.other && <b>▲ </b>}{b.text}</span>
              {b.other && <span className="small dim fx-clamp"><b>▼ </b>{b.other}</span>}
              {now && (
                <span className="fx-now small">
                  <span className={now.buy ? "yes" : ""}>▲ {now.buy ? "sim" : "não"}</span>
                  <span className={now.sell ? "yes" : ""}>▼ {now.sell ? "sim" : "não"}</span>
                </span>
              )}
            </>
          ),
        };
      }),
    [drawn, pieces, box, r.trigger.id],
  );
  const add = (id: string) => {
    const got = put(r, blockIn(c, id)!, c);
    if (typeof got === "string") return setSaid({ bad: true, text: got });
    set(got);
    setBox(blockIn(c, id)!.kind === "gatilho" ? "gatilho" : `filtro:${id}`);
  };

  const send = async (what: string, body: object): Promise<WorkshopView | null> => {
    const got = await ask<WorkshopView>(`/${what}`, body);
    if (typeof got === "string") return setSaid({ bad: true, text: got }), null;
    setW(got);
    return got;
  };
  const test = async () => {
    setSaid(null);
    setKept(null);
    await send("testar", { receita: r, ...(from && { de: from }) });
    result.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };
  const source = w?.strategies.find((s) => s.id === from);
  const untouched = Boolean(source && same(source.recipe, r) && source.recipe.name === r.name);
  const save = async () => {
    const got = (await send("salvar", { receita: r, ...(from && { de: from }) })) as (WorkshopView & { saved: string }) | null;
    if (!got) return;
    setDraft({ recipe: r, from: got.saved });
    const v = got.strategies.find((s) => s.id === got.saved)!.version;
    setSaid({ bad: false, text: `Salva: ${r.name}, versão ${v}. Para vê-la operar com dinheiro fictício, toque em Acompanhar.` });
  };
  const act = async (what: "acompanhar" | "arquivar", id: string, on: boolean) => {
    const got = await send(what, { id, sim: on });
    if (!got || what === "arquivar") return;
    const s = got.strategies.find((x) => x.id === id)!;
    setSaid({ bad: false, text: on ? `${s.recipe.name} ${s.state === "começa" ? `começa no pregão de ${s.from!.split("-").reverse().join("/")}` : "já está sendo acompanhada"}. Ela aparece em Colmeia, no grupo Minhas versões.` : s.state === "parada" ? `${s.recipe.name} não entra em operações novas. O que estiver aberto segue até o fim.` : `${s.recipe.name} não vai mais começar.` });
  };
  // The newest answer of these exact numbers.
  const last = w?.last && same(w.last.recipe, r) ? w.last : null;
  const shown = last?.trial ? { recipe: last.recipe, at: last.at, trial: last.trial } : kept && same(kept.recipe, r) ? kept : null;
  const asked = w?.running;
  return (
    <div className="fx-studio">
      <section className="pcard fx-workbench">
        <div className="fx-studio-head">
          <label className="small">
            Nome
            <input className="pinput" value={r.name} maxLength={40} onChange={(e) => setDraft({ recipe: { ...r, name: e.target.value }, from })} />
          </label>
          <span className="small dim">{source ? `A partir de ${source.recipe.name}, versão ${source.version}` : "Ainda não salva"}</span>
          <div className="fx-actions">
            <button className="pbtn ghost small" disabled={!past.length} onClick={() => (setDraft({ recipe: past.at(-1)!, from }), setPast(past.slice(0, -1)))}>↶ Desfazer</button>
            <button className="pbtn" disabled={!w || Boolean(asked)} onClick={() => void test()}>{asked ? "Testando…" : "▶ Testar no passado"}</button>
            <button className="pbtn ghost" disabled={!w || untouched || !r.name.trim()} onClick={() => void save()}>{source && !untouched ? "Salvar nova versão" : "Salvar"}</button>
            {source && untouched && source.state === "guardada" && !source.archived && <button className="pbtn ghost" onClick={() => void act("acompanhar", source.id, true)}>Acompanhar ao vivo</button>}
          </div>
        </div>
        {(said || error) && <p className={(said?.bad ?? true) ? "b3-error" : "b3-good"} role={(said?.bad ?? true) ? "alert" : "status"}>{(said?.bad ?? true) ? "■" : "●"} {said?.text ?? error}</p>}
        <div className="fx-board">
          <Palette c={c} r={r} add={add} start={(x) => start(x, null)} />
          <div className="fx-canvas">
            <Suspense fallback={<div className="cx-empty" style={{ height: 460 }}>Abrindo o quadro…</div>}>
              <FlexFlow boxes={boxes} arrows={arrows.map(([a, b]) => ({ from: a, to: b }))} onPick={(id) => id && setBox(id as BoxId)} onDropPiece={(id) => blockIn(c, id) && add(id)} label="Quadro da estratégia" />
            </Suspense>
            <p className="small dim">Toque em uma caixa para ajustar. Arraste uma peça da lista para o quadro, ou toque nela. As ligações se arrumam sozinhas. {pieces.length ? "Sim e não mostram o que cada peça diz no último candle fechado." : ruleIn(c, r.trigger.id) ? "" : "Com o pregão aberto, cada peça mostra se está valendo agora."}</p>
          </div>
          <aside className="fx-inspector" aria-label="Ajustes da caixa">
            <h4>{drawn.find((b) => b.id === box)?.title ?? "Ajustes"}</h4>
            <Inspector key={box} box={drawn.some((b) => b.id === box) ? box : "gatilho"} r={r} c={c} set={set} />
          </aside>
        </div>
      </section>
      <div ref={result}>
        {asked && <p className="pcard" role="status">⏳ Testando {asked.name} nos pregões guardados e nos anos antigos. Costuma levar menos de um minuto; você pode continuar usando a página.</p>}
        {!asked && last?.error && <p className="b3-error" role="alert">■ O teste não terminou: {last.error}</p>}
        {shown && !asked && <TrialView t={shown.trial} r={shown.recipe} when={shown.at} attempts={w?.attempts ?? 0} />}
        {!shown && !asked && !last?.error && <div className="cx-empty">O resultado do teste aparece aqui.{kept || w?.last?.trial ? " Você mudou a estratégia depois do último teste: teste de novo." : ""}</div>}
      </div>
      {w && <Shelf w={w} editing={from} open={(id) => void open(id, w)} act={(what, id, on) => void act(what, id, on)} />}
      {!w && !error && <button className="pbtn ghost small" onClick={() => void load()}>Carregar minhas estratégias</button>}
    </div>
  );
}

export function Studio(p: { first: string | null; onDone: () => void }) {
  const [answer, again] = useAnswer<Catalog>("/b3/admin/oficina/catalogo");
  if (answer.kind === "loading") return <p className="dim">Abrindo a Oficina…</p>;
  if (answer.kind !== "ok") return <p className="b3-error" role="alert">■ A Oficina não abriu. <button className="linkbtn" onClick={again}>Tentar de novo</button></p>;
  return <Board c={answer.data} {...p} />;
}
