// The agent's account, under the live signals: one made-up contract. What it left alone is shown with the reason.
import type { AgentView, Signals } from "./B3Feed";
import { date, money, NAME, Num, number, Table } from "./B3Shell";

const clock = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
const plain = (reais: number) => money(reais).replace("+", "");
const gain = (reais: number) => (reais === 0 ? plain(0) : money(reais));

export function B3Agent({ a, signals }: { a: AgentView; signals: Signals }) {
  const facts: Array<[string, string, string]> = [
    ["Saldo", gain(a.balance), `desde ${date(a.from)}, com custos`],
    ["Operações", number(a.trades), a.trades ? `${number((100 * a.wins) / a.trades)}% com lucro` : "nenhuma encerrada"],
    ["Média por dia operado", a.sessions ? gain(a.balance / a.sessions) : "—", `meta: ${plain(a.goal)} ou mais`],
    ["Dias na meta", `${number(a.reached)} de ${number(a.sessions)}`, "dias com operação"],
    ["Pior dia", a.sessions ? gain(a.worst) : "—", `maior queda: ${plain(a.fall)}`],
  ];
  return (
    <section>
      <h2>Agente: 1 contrato fictício</h2>
      <p className="b3-lead">Segue sozinho os sinais das seis regras, com uma posição por ativo. É simulação: nada é enviado à corretora.</p>
      {a.error && (
        <p className="b3-warning" role="alert">
          ■ {a.error}
        </p>
      )}
      <dl className="b3-facts">
        {facts.map(([label, value, under]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              {value}
              <span className="b3-muted b3-sub">{under}</span>
            </dd>
          </div>
        ))}
      </dl>
      <Table head={["Hoje", "Situação", "Resultado"]}>
        {a.assets.map((x) => {
          const now = x.position && signals.rules.find((r) => r.method === x.position!.method)?.signal?.now;
          return (
            <tr key={x.asset} className="b3-row">
              <th scope="row" className="b3-name">
                {NAME[x.asset]}
              </th>
              <td data-label="Situação" className="b3-num b3-name">
                {x.position
                  ? `${x.position.side > 0 ? "▲ comprado" : "▼ vendido"} a ${number(x.position.entry, x.asset === "WIN" ? 0 : 1)} desde ${clock.format(x.position.signalAt)} · ${x.position.name}${now == null ? "" : ` · agora ${money(now)}`}`
                  : x.stopped
                    ? `■ parado: ${x.stopped}`
                    : "de fora, esperando sinal"}
              </td>
              <Num label="Resultado">{x.trades > (x.position ? 1 : 0) ? gain(x.reais) : "—"}</Num>
            </tr>
          );
        })}
      </Table>
      {a.retired.map((r) => (
        <p key={r.method} className="b3-warning">
          ■ {r.name}: aposentada em {date(r.date)}, depois de cair {plain(r.fall)}.
        </p>
      ))}
      {a.last.length > 0 && (
        <details>
          <summary>Últimas decisões</summary>
          <Table head={["Sinal", "Decisão", "Resultado"]} caption={a.last.some((x) => x.example) ? `Antes de ${date(a.from)} é ensaio: não entra no saldo.` : undefined}>
            {a.last.map((x) => (
              <tr key={`${x.name}${x.signalAt}`} className="b3-row">
                <th scope="row" className="b3-name">
                  {date(x.date)} {clock.format(x.signalAt)}
                  <span className="b3-muted b3-sub">
                    {x.asset} · {x.name}
                    {x.example && " · ensaio"}
                  </span>
                </th>
                <td data-label="Decisão" className="b3-num b3-name">
                  {x.skipped ? `não entrou: ${x.skipped}` : x.side > 0 ? "▲ comprou" : "▼ vendeu"}
                </td>
                <Num label="Resultado">{x.skipped ? "—" : !x.result ? "aberta" : x.result.why === "sem dados" ? "sem dados" : `${money(x.result.reais)} · ${x.result.why}`}</Num>
              </tr>
            ))}
          </Table>
        </details>
      )}
      <details>
        <summary>Limites que o agente nunca muda, e o que esperar da meta</summary>
        <p className="b3-lead">Em cada ativo: para no dia ao perder R$ 500, depois de 3 stops seguidos ou de 20 operações. Uma regra que cai mais que o limite dela sai para sempre.</p>
        <p className="b3-lead">Nos anos antigos, com 1 contrato, estas regras renderam em média R$ 50 por dia, somando os dois ativos. É cerca de um décimo da meta de R$ 500, e nem isso está provado em dias novos.</p>
      </details>
    </section>
  );
}
