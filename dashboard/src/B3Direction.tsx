// Where the day may close: what the old days did when they were as far from the eve at the same time. Beside it, always,
// what is left from now on, which is close to a coin toss: this describes the day and is not a signal.
import type { AbroadSide, OutlookView } from "./B3Feed";
import { chance, hour, NAME, number, pct, type Asset } from "./B3Shell";

const THIS: Record<Asset, string> = { WIN: "o mini índice", WDO: "o mini dólar" };
const ABROAD: Record<AbroadSide, string> = { igual: "O S&P 500 aponta para o mesmo lado.", calmo: "O S&P 500 está quase parado.", contra: "O S&P 500 aponta para o outro lado." };
/** The dollar rises when the S&P falls. */
const DOLLAR: Record<AbroadSide, string> = { ...ABROAD, igual: "O S&P 500 vai para o lado contrário, como costuma ser com o dólar.", contra: "O S&P 500 vai para o mesmo lado, o que é menos comum com o dólar." };

export function Direction({ asset, o }: { asset: Asset; o: OutlookView | null }) {
  const up = o?.side === 1;
  return (
    <article className="b3-bee">
      <h3>{NAME[asset]}</h3>
      {!o && <p>○ Aparece às {hour("09:30")}, com o pregão aberto e as cotações ao vivo.</p>}
      {o && !o.day && (
        <>
          <p className="b3-direction">○ Sem direção</p>
          <p>
            {THIS[asset][0]!.toUpperCase() + THIS[asset].slice(1)} está a {number(Math.abs(100 * o.move), 2)}% do fechamento anterior. Abaixo de 0,3%, o dia ainda pode ir para qualquer lado.
          </p>
        </>
      )}
      {o?.day && o.rest && (
        <>
          <p className="b3-direction">
            {up ? "▲ Fecha em alta" : "▼ Fecha em baixa"}: {chance(o.day.share)}
          </p>
          <p className="b3-muted">
            de {number(o.day.n)} dias parecidos às {hour(o.from)}. Conforme a época, {chance(o.day.low)} a {chance(o.day.high)}.
          </p>
          <p>
            Agora {THIS[asset]} está em {o.move < 0 ? "−" : "+"}
            {number(Math.abs(100 * o.move), 2)}% desde o fechamento anterior. {o.abroad && (asset === "WIN" ? ABROAD : DOLLAR)[o.abroad]}
          </p>
          <p>
            <strong>Daqui até o fim do pregão:</strong> continuou {up ? "subindo" : "caindo"} em {pct(o.rest.share)} dos dias.{" "}
            {Math.abs(o.rest.share - 0.5) <= 0.06 ? "É quase cara ou coroa." : `Conforme a época, ${pct(o.rest.low)} a ${pct(o.rest.high)}: pouco para contar com isso.`}
          </p>
        </>
      )}
    </article>
  );
}

/** The same, in two lines, for the first page. */
export function DirectionBrief({ asset, o }: { asset: Asset; o: OutlookView | null }) {
  return (
    <div>
      <h4>{NAME[asset]}</h4>
      {!o && <p>○ Aparece às {hour("09:30")}, com as cotações ao vivo.</p>}
      {o && !o.day && <p>○ Sem direção: a menos de 0,3% do fechamento anterior.</p>}
      {o?.day && o.rest && (
        <>
          <p className="b3-badge">
            {o.side === 1 ? "▲ Fecha em alta" : "▼ Fecha em baixa"}: {chance(o.day.share)} dos dias parecidos
          </p>
          <p className="b3-muted">
            Daqui até o fim, continuou {o.side === 1 ? "subindo" : "caindo"} em {pct(o.rest.share)}
            {Math.abs(o.rest.share - 0.5) <= 0.06 ? ": quase cara ou coroa." : "."}
          </p>
        </>
      )}
    </div>
  );
}
