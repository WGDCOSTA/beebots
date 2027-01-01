// #/b3/evolucao: the bees around what their rules look at, by generation, with what each one did in the old years and is
// doing in the days that count; and the ideas that they are testing by themselves.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { BeeFace, beeName } from "./B3Bee";
import { Ideas } from "./B3Ideas";
import { useFeed, type B3Snapshot } from "./B3Feed";
import { BEES, GENERATIONS, ring, spread, TOOLS, usersOf, type Origin, type ToolId } from "./b3Lineage";
import { Choice, date, Head, hour, Login, money, NAME, Num, number, pct, Table, useAnswer } from "./B3Shell";
import { Waiting } from "./B3Tape";

interface Report {
  from: string;
  sessions: { new: number };
  nextVerdict: number | null;
  rules: Array<{ method: string; fall: number; limit: number }>;
}
type Phase = "time" | "treino" | "fora";
type Look = "fase" | "antigos" | "novos";
type Shown = "todos" | Origin["market"];
interface Bee extends Origin {
  name: string;
  rule: string;
  phase: Phase;
  left: string | null;
  why: string;
  now: { balance: number; trades: number; wins: number };
  fall: { is: number; limit: number } | null;
}
interface Mark {
  tone: string;
  sign: string;
}

const PHASE: Record<Phase, { name: string; about: string } & Mark> = {
  time: { name: "No time", tone: "b3-buy", sign: "★", about: "O resultado entra na conta do time dela." },
  treino: { name: "Em treino", tone: "", sign: "○", about: "Opera com dinheiro fictício fora da conta do time. Ainda precisa provar que ganha em dias novos." },
  fora: { name: "Aposentada", tone: "b3-sell", sign: "■", about: "Largou a regra de vez." },
};
const GAIN: Mark = { tone: "b3-buy", sign: "▲" };
const LOSS: Mark = { tone: "b3-sell", sign: "▼" };
const NONE: Mark = { tone: "", sign: "–" };
const signOf = (x: number | null) => (x === null || x === 0 ? NONE : x > 0 ? GAIN : LOSS);
const LEGEND: Record<Look, Array<[Mark, string]>> = {
  fase: [[PHASE.time, "No time"], [PHASE.treino, "Em treino"], [PHASE.fora, "Aposentada"]],
  antigos: [[GAIN, "Ganhou nos anos antigos"], [LOSS, "Perdeu"], [NONE, "Sem conta em reais"]],
  novos: [[GAIN, "Ganhando nos dias novos"], [LOSS, "Perdendo"], [NONE, "Nenhuma operação encerrada"]],
};
/** Sessions before an idea may be judged. */
const IDEAS = 60;
const FIRST = 250;
const MARKET: Record<Origin["market"], string> = { ...NAME, XAU: "Ouro (XAUUSD)", FX: "Forex", IDX: "EUA e índices" };
const plain = (x: number) => money(x).replace("+", "");
const trades = (n: number) => `${number(n)} ${n === 1 ? "operação" : "operações"}`;
const sessions = (n: number) => `${number(n)} ${n === 1 ? "pregão" : "pregões"}`;

function beesOf(live: B3Snapshot, rules: Report["rules"]): Bee[] {
  return BEES.map((o) => {
    const [team, apart] = [live.team.bees.find((b) => b.method === o.id), [...live.gold.bees, ...live.forex.bees, ...live.indices.bees].find((b) => b.rule === o.id)];
    const got = team ?? apart ?? live.night.bee;
    const counted = rules.find((r) => r.method === o.id);
    return {
      ...o,
      name: beeName(o.id),
      rule: team?.name ?? apart?.name ?? "Volta do mini dólar depois da noite forte do S&P 500",
      phase: got.retired ? "fora" : (team && !team.training) || apart ? "time" : "treino",
      left: team?.retired?.date ?? null,
      why: team?.retired?.fall === null ? "Por decisão sua: não passou na prova de 2014 a 2018." : "Caiu além do limite dela.",
      now: got.account,
      fall: counted ? { is: counted.fall, limit: counted.limit } : null,
    };
  });
}

export function B3Evolution() {
  const { view, live, offline, ask } = useFeed();
  const [answer, again] = useAnswer<Report | { empty: true }>("/b3/scalp/diario");
  useEffect(() => {
    document.title = "Beebots B3 · Evolução";
  }, []);
  if (view === "login")
    return (
      <main className="b3">
        <Login
          onDone={() => {
            void ask();
            again();
          }}
        />
      </main>
    );
  const report = answer.kind === "ok" && "rules" in answer.data ? answer.data : null;
  return (
    <main className="b3 b3-wide">
      <Head tab="evolucao" onLeft={view === "data" ? () => void ask() : undefined} />
      {offline && (
        <p className="b3-warning" role="alert">
          ■ Sem conexão com o Beebots B3. Abra o atalho Beebots B3.
        </p>
      )}
      <h2>Evolução das abelhas</h2>
      <p className="b3-lead">
        De onde veio cada regra, o que ela olha e como está indo. Toda semana as abelhas criam <strong>ideias novas a partir das próprias regras</strong> e testam sozinhas, em pregões novos.
      </p>
      {live ? <Body bees={beesOf(live, report?.rules ?? [])} report={report} from={live.team.from} /> : !offline && <Waiting>Carregando</Waiting>}
      <footer className="b3-muted">Dinheiro fictício. Este programa não envia ordens.</footer>
    </main>
  );
}

function Body({ bees, report, from }: { bees: Bee[]; report: Report | null; from: string }) {
  const [look, setLook] = useState<Look>("fase");
  const [shown, setShown] = useState<Shown>("todos");
  const [picked, setPicked] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const markOf = (b: Bee) => (look === "fase" ? PHASE[b.phase] : signOf(look === "antigos" ? (b.old?.total ?? null) : b.now.trades ? b.now.balance : null));
  const days = report?.sessions.new ?? 0;
  return (
    <>
      <div className="b3-choices">
        <Choice label="Cor das abelhas" options={[["fase", "Fase"], ["antigos", "Anos antigos"], ["novos", "Dias novos"]]} value={look} onChange={setLook} />
        <Choice label="Mercado" options={[["todos", "Todos"], ["WIN", "Mini índice"], ["WDO", "Mini dólar"], ["XAU", "Ouro"], ["FX", "Forex"], ["IDX", "Índices"]]} value={shown} onChange={setShown} />
      </div>
      <div className="b3-tree">
        <section className="b3-panel">
          <ul className="b3-legend">
            {LEGEND[look].map(([m, name]) => (
              <li key={name}>
                <i className={`b3-key ${m.tone}`} aria-hidden /> {m.sign} {name} ({bees.filter((b) => markOf(b).sign === m.sign).length})
              </li>
            ))}
            <li>
              <i className="b3-key b3-dash" aria-hidden /> Nasceu da ideia de outra
            </li>
          </ul>
          <Ring {...{ bees, shown, markOf, days }} focus={over ?? picked} picked={picked} onPick={(id) => setPicked((p) => (p === id ? null : id))} onOver={setOver} />
        </section>
        <Told bees={bees} id={picked} onPick={setPicked} />
      </div>
      <Road bees={bees} days={days} from={from} report={report} />
      <Ideas />
      <details>
        <summary>Ver todas em tabela</summary>
        <Everyone bees={bees} />
      </details>
    </>
  );
}

const toolOf = (id: string | null) => TOOLS.find((t) => t.id === id);
/** Below this there is no room for the names around the circle. */
const ROOMY = 820;

function Ring({ bees, shown, markOf, days, focus, picked, onPick, onOver }: { bees: Bee[]; shown: Shown; markOf: (b: Bee) => Mark; days: number; focus: string | null; picked: string | null; onPick: (id: string) => void; onOver: (id: string | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => e && setWidth(e.contentRect.width));
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, []);
  const roomy = width >= ROOMY;
  const R = roomy ? Math.min(350, (width - 250) / 2) : width / 2 - 20;
  const height = roomy ? 2 * R + 170 : width;
  const face = roomy ? 40 : Math.max(28, Math.min(40, R * 0.15));
  const [cx, cy] = [width / 2, height / 2];
  const at = (angle: number, r: number): [number, number] => [cx + r * Math.sin(angle), cy - r * Math.cos(angle)];
  const places = ring(0.5);
  const tools = spread(places);
  const T = R * (roomy ? 0.6 : 0.52);
  /** Without room side by side, every other bee stands further in. */
  const reach = new Map(BEES.map((b, i) => [b.id, roomy || i % 2 === 0 ? R : R - face - 7]));
  const edge = (id: string) => at(places.get(id)!, reach.get(id)! - face / 2);
  const curve = ([x1, y1]: [number, number], [x2, y2]: [number, number], pull: number) => `M${x1} ${y1}Q${cx + ((x1 + x2) / 2 - cx) * pull} ${cy + ((y1 + y2) / 2 - cy) * pull} ${x2} ${y2}`;

  const here = (b: Bee) => shown === "todos" || b.market === shown;
  const seen = bees.filter(here);
  const lit = bees.find((b) => b.id === focus);
  /** What stays bright: the one in focus, what it uses, its parents and its children. */
  const near = focus === null ? null : new Set([focus, ...(lit ? [...lit.uses, ...lit.parents, ...bees.filter((b) => b.parents.includes(focus)).map((b) => b.id)] : usersOf(focus as ToolId).map((b) => b.id))]);
  const away = (id: string, inside: boolean) => (!inside || (near && !near.has(id)) ? " b3-away" : "");
  const on = (a: string, b: string) => (focus === a || focus === b ? "b3-on" : undefined);
  const say = (id: string) => ({ onClick: () => onPick(id), onPointerEnter: (e: { pointerType: string }) => e.pointerType === "mouse" && onOver(id), onPointerLeave: () => onOver(null), onFocus: (e: { currentTarget: Element }) => e.currentTarget.matches(":focus-visible") && onOver(id), onBlur: () => onOver(null), "aria-pressed": picked === id });
  const C = roomy ? 74 : R * 0.27;
  const long = 2 * Math.PI * C;
  return (
    <div ref={box} className={`b3-ring${near ? " b3-lit" : ""}`} style={{ height }} role="group" aria-label="Abelhas em volta, por geração, ligadas aos indicadores que usam. Toque em uma para ver os detalhes.">
      {width > 0 && (
        <>
          <svg width={width} height={height} aria-hidden>
            {seen.flatMap((b) => b.uses.map((t) => <path key={`${b.id}${t}`} className={on(b.id, t)} d={curve(edge(b.id), at(tools.get(t)!, T), 0.95)} />))}
            {seen.flatMap((b) => b.parents.filter((p) => seen.some((x) => x.id === p)).map((p) => <path key={`${b.id}${p}`} className={`b3-born ${on(b.id, p) ?? ""}`} d={curve(edge(p), edge(b.id), 0.88)} />))}
            {roomy &&
              GENERATIONS.map((g) => {
                const mine = BEES.filter((b) => b.from === g.id).map((b) => places.get(b.id)!);
                const [a, z] = [mine[0]! - 0.06, mine.at(-1)! + 0.06];
                const [r, half] = [R + 52, (a + z) / 2];
                const [[x1, y1], [x2, y2], [x, y]] = [at(a, r), at(z, r), at(half, r + 12)];
                const side = Math.sin(half);
                return (
                  <g key={g.id}>
                    <path className="b3-arc" d={`M${x1} ${y1}A${r} ${r} 0 0 1 ${x2} ${y2}`} />
                    <text x={x} y={y + 4 - 6 * Math.cos(half)} textAnchor={Math.abs(side) < 0.25 ? "middle" : side > 0 ? "start" : "end"}>
                      {Math.abs(side) >= 0.25 && g.name.includes(" ") ? g.name.replace(" ", "\n").split("\n").map((w, i) => <tspan key={w} x={x} dy={i * 15}>{w}</tspan>) : g.name}
                    </text>
                  </g>
                );
              })}
            <g className="b3-count">
              <circle cx={cx} cy={cy} r={C} />
              {days > 0 && <circle cx={cx} cy={cy} r={C} strokeDasharray={`${Math.min(1, days / FIRST) * long} ${long}`} transform={`rotate(-90 ${cx} ${cy})`} />}
              <text x={cx} y={cy + 2} className="b3-total">
                {number(days)}
              </text>
              <text x={cx} y={cy + 20}>
                {roomy ? "pregões novos" : "de 250"}
              </text>
              {roomy && (
                <text x={cx} y={cy + 36}>
                  de {FIRST}
                </text>
              )}
            </g>
          </svg>
          {TOOLS.map((t) => {
            const [x, y] = at(tools.get(t.id)!, T);
            const named = roomy || focus === t.id;
            return (
              <button key={t.id} type="button" {...say(t.id)} aria-label={t.name} className={`b3-tool${named ? "" : " b3-dot"}${near?.has(t.id) ? " b3-on" : ""}${away(t.id, usersOf(t.id).some((u) => seen.some((b) => b.id === u.id)))}`} style={{ left: x, top: y }}>
                {named ? t.name : "·"}
              </button>
            );
          })}
          {bees.map((b) => {
            const [x, y] = at(places.get(b.id)!, reach.get(b.id)!);
            const m = markOf(b);
            return (
              <button key={b.id} type="button" {...say(b.id)} aria-label={`${b.name}, ${PHASE[b.phase].name.toLowerCase()}`} className={`b3-node ${m.tone}${away(b.id, here(b))}`} style={{ left: x, top: y }}>
                <i>
                  <BeeFace method={b.id} size={face} />
                  <b aria-hidden>{m.sign}</b>
                </i>
                {roomy && <span>{b.name}</span>}
              </button>
            );
          })}
        </>
      )}
    </div>
  );
}

const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div>
    <dt>{label}</dt>
    <dd>{children}</dd>
  </div>
);
const Chips = ({ items, onPick }: { items: Array<{ id: string; name: string }>; onPick: (id: string) => void }) => (
  <div className="b3-chips">
    {items.map((x) => (
      <button key={x.id} type="button" onClick={() => onPick(x.id)}>
        {x.name}
      </button>
    ))}
  </div>
);

function Told({ bees, id, onPick }: { bees: Bee[]; id: string | null; onPick: (id: string) => void }) {
  const b = bees.find((x) => x.id === id);
  const tool = toolOf(id);
  if (tool) {
    const mine = bees.filter((x) => x.uses.includes(tool.id));
    return (
      <section className="b3-panel" aria-live="polite">
        <h3>{tool.name}</h3>
        <p className="b3-lead">{tool.about}</p>
        <dl>
          <Fact label={mine.length === 1 ? "1 abelha usa" : `${mine.length} abelhas usam`}>
            <Chips items={mine} onPick={onPick} />
          </Fact>
        </dl>
        <p className="b3-muted">Aparecer em muitas regras não quer dizer que o indicador acerta mais. O acerto de cada um está em <a href="#/b3/indicadores">Indicadores</a>.</p>
      </section>
    );
  }
  if (!b)
    return (
      <section className="b3-panel">
        <h3>Como ler</h3>
        <p className="b3-lead">Toque em uma abelha para ver de onde ela veio e como está indo. Toque em um indicador para ver quem o usa.</p>
        <p className="b3-lead">As abelhas estão na ordem em que nasceram, a partir do alto, no sentido do relógio. O número do centro é de pregões que ninguém tinha visto quando as regras foram escolhidas.</p>
      </section>
    );
  const g = GENERATIONS.find((x) => x.id === b.from)!;
  const [parents, children] = [bees.filter((x) => b.parents.includes(x.id)), bees.filter((x) => x.parents.includes(b.id))];
  return (
    <section className="b3-panel" aria-live="polite">
      <div className="b3-who-is">
        <BeeFace method={b.id} size={64} />
        <div>
          <h3>{b.name}</h3>
          <p>
            {MARKET[b.market]}
            <span className="b3-muted b3-sub">{b.rule}</span>
          </p>
        </div>
      </div>
      <dl>
        <Fact label="Fase">
          <strong>
            {PHASE[b.phase].sign} {PHASE[b.phase].name}
            {b.left && ` em ${date(b.left)}`}
          </strong>
          <span className="b3-muted b3-sub">{PHASE[b.phase].about}{b.left && ` ${b.why}`}</span>
        </Fact>
        <Fact label="De onde veio">
          {g.name}
          <span className="b3-muted b3-sub">{g.about}</span>
        </Fact>
        {parents.length > 0 && (
          <Fact label="Nasceu da ideia de">
            <Chips items={parents} onPick={onPick} />
          </Fact>
        )}
        {children.length > 0 && (
          <Fact label="Deu origem a">
            <Chips items={children} onPick={onPick} />
          </Fact>
        )}
        <Fact label="O que ela olha">
          <Chips items={TOOLS.filter((t) => b.uses.includes(t.id))} onPick={onPick} />
        </Fact>
        <Fact label="Anos antigos">
          {b.old && (
            <>
              <strong>
                {signOf(b.old.total).sign} {money(b.old.total)}
              </strong>{" "}
              em {trades(b.old.trades)}, {pct(b.old.hit)} com lucro
              <span className="b3-muted b3-sub">
                {PERIOD[b.market]}, 1 contrato, com custos.{b.old.total > 0 && " É otimista: a regra foi escolhida olhando estes anos."}
              </span>
            </>
          )}
          {b.note && <span className={b.old ? "b3-muted b3-sub" : undefined}>{b.note}</span>}
        </Fact>
        <Fact label="Dias novos">
          {b.now.trades ? (
            <>
              <strong>
                {signOf(b.now.balance).sign} {money(b.now.balance)}
              </strong>{" "}
              em {trades(b.now.trades)}, {pct(b.now.wins / b.now.trades)} com lucro
              <span className="b3-muted b3-sub">Na conta fictícia dela, com custos.</span>
            </>
          ) : (
            "Nenhuma operação encerrada"
          )}
        </Fact>
        {b.fall && b.phase !== "fora" && (
          <Fact label="Quanto falta para se aposentar">
            Caiu {plain(b.fall.is)} de {plain(b.fall.limit)}
            <span className="b3-muted b3-sub">Por contrato, desde o ponto mais alto.</span>
          </Fact>
        )}
      </dl>
    </section>
  );
}
const PERIOD: Record<Origin["market"], string> = { WIN: "De jun/2021 a out/2023", WDO: "De mai/2017 a jan/2021", XAU: "", FX: "", IDX: "" };

function Road({ bees, days, from, report }: { bees: Bee[]; days: number; from: string; report: Report | null }) {
  const gone = bees.filter((b) => b.left).sort((a, b) => a.left!.localeCompare(b.left!));
  const left = (n: number) => (days >= n ? "já chegou" : `faltam ${sessions(n - days)}`);
  return (
    <section>
      <h2>O caminho até aqui, e o que vem</h2>
      <ol className="b3-road">
        {GENERATIONS.map((g) => (
          <li key={g.id}>
            <strong>
              {date(g.date)} · {g.name}
            </strong>
            : {BEES.filter((b) => b.from === g.id).map((b) => beeName(b.id)).join(", ")}.<span className="b3-muted b3-sub">{g.about}</span>
          </li>
        ))}
        <li className={days ? undefined : "b3-ahead"}>
          <strong>{date(from)} · Começa a contagem</strong>
          <span className="b3-muted b3-sub">Só vale o que acontecer a partir daí. {days ? `Até agora, ${sessions(days)}.` : "O que veio antes já tinha sido visto."}</span>
        </li>
        {gone.map((b) => (
          <li key={b.id}>
            <strong>
              {date(b.left!)} · {b.name} se aposentou
            </strong>
            <span className="b3-muted b3-sub">{b.why}</span>
          </li>
        ))}
        <li className={days >= IDEAS ? undefined : "b3-ahead"}>
          <strong>
            {IDEAS} pregões novos · As primeiras ideias podem ser julgadas ({left(IDEAS)})
          </strong>
          <span className="b3-muted b3-sub">A partir daí, uma ideia que passe no estágio pode ocupar uma vaga livre no time.</span>
        </li>
        <li className={days >= FIRST ? undefined : "b3-ahead"}>
          <strong>
            {FIRST} pregões novos · Primeiro veredito ({left(FIRST)})
          </strong>
          <span className="b3-muted b3-sub">Cerca de um ano. Antes disso, um bom resultado ainda pode ser sorte.</span>
        </li>
      </ol>
      {!report && <p className="b3-muted">Os pregões novos são contados pelo diário. Rode pnpm b3:scalp diario toda noite, depois das {hour("21:00")}.</p>}
    </section>
  );
}

const Everyone = ({ bees }: { bees: Bee[] }) => (
  <Table head={["Abelha", "Geração", "Fase", "O que olha", "Anos antigos", "Dias novos"]} caption="Anos antigos: 1 contrato, com custos. Dias novos: a conta fictícia de cada uma.">
    {bees.map((b) => (
      <tr key={b.id} className="b3-row">
        <th scope="row" className="b3-name">
          {b.name}
          <span className="b3-muted b3-sub">{MARKET[b.market]}</span>
        </th>
        <Num label="Geração">{GENERATIONS.find((g) => g.id === b.from)!.name}</Num>
        <Num label="Fase">{PHASE[b.phase].name}</Num>
        <td data-label="O que olha" className="b3-num b3-name">
          {TOOLS.filter((t) => b.uses.includes(t.id)).map((t) => t.name).join(", ")}
        </td>
        <Num label="Anos antigos">{b.old ? money(b.old.total) : "—"}</Num>
        <Num label="Dias novos">{b.now.trades ? money(b.now.balance) : "—"}</Num>
      </tr>
    ))}
  </Table>
);
