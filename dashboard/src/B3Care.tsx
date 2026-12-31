// The notices on the phone, the safety copy and the keys of the news, on #/b3/dados.
import { useEffect, useState, type ReactNode } from "react";
import { useAnswer } from "./B3Shell";
import { HERE } from "./b3Time";

interface Key {
  on: boolean;
  error: string | null;
}
interface Care {
  phone: { topic: string | null; last: { at: number; error: string | null } | null };
  copies: { dest: string; apart: boolean; busy: boolean; last: number | null; days: number; error: string | null };
  news: Key;
  note: Key;
  jev: Key;
  ais: Record<Ai, Key>;
}
type Ai = "openai" | "kimi" | "zai";
type Action = "celular" | "teste" | "copia" | "noticias" | "nota" | "jev" | Ai;
const AIS: Array<{ id: Ai; name: string; vendor: string; site: string }> = [
  { id: "openai", name: "ChatGPT", vendor: "OpenAI", site: "platform.openai.com" },
  { id: "kimi", name: "Kimi", vendor: "Moonshot", site: "platform.kimi.ai" },
  { id: "zai", name: "GLM", vendor: "Z.ai", site: "z.ai" },
];
const when = new Intl.DateTimeFormat("pt-BR", { timeZone: HERE, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const at = (ts: number) => when.format(ts).replace(",", " às");

export function B3Care() {
  const [first] = useAnswer<Care>("/b3/avisos");
  const [care, setCare] = useState<Care | null>(null);
  const [busy, setBusy] = useState<Action | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (first.kind === "ok") setCare(first.data);
  }, [first]);
  if (!care) return null;

  const act = async (what: Action, body?: object) => {
    setBusy(what);
    setFailed(false);
    try {
      const r = await fetch(`/b3/avisos/${what}`, { method: "POST", ...(body ? { body: JSON.stringify(body) } : {}) });
      if (!r.ok) throw new Error();
      setCare((await r.json()) as Care);
    } catch {
      setFailed(true);
    }
    setBusy(null);
  };
  const { phone, copies, news, note, jev, ais } = care;
  return (
    <section className="b3-care">
      <article>
        <h2>Avisos no celular</h2>
        <p>
          <strong>{phone.topic ? "● Ligados" : "○ Desligados"}</strong>
        </p>
        {phone.topic ? (
          <>
            <ol>
              <li>
                Instale no celular o aplicativo grátis <strong>ntfy</strong> (Play Store ou App Store).
              </li>
              <li>
                Toque em <strong>+</strong> e digite este canal: <code>{phone.topic}</code>
              </li>
              <li>
                Toque em <strong>Enviar teste</strong> aqui. No Android, ligue a <strong>entrega instantânea</strong> do canal.
              </li>
            </ol>
            <p className="b3-muted">O canal funciona como senha: quem souber dele lê os avisos. Se vazar, desligue e ligue de novo para criar outro.</p>
            {phone.last && <p role="status">{phone.last.error ? `■ ${phone.last.error}` : `● Último aviso entregue ao ntfy em ${at(phone.last.at)}.`}</p>}
            <div className="b3-buttons">
              <button type="button" disabled={busy !== null} onClick={() => void act("teste")}>
                {busy === "teste" ? "Enviando…" : "Enviar teste"}
              </button>
              <button type="button" disabled={busy !== null} onClick={() => void act("celular", { on: false })}>
                Desligar
              </button>
            </div>
          </>
        ) : (
          <>
            <p>Receba na hora cada sinal novo, com entrada, stop e alvo, e também os problemas durante o pregão, como o leitor parado.</p>
            <p className="b3-muted">O texto do aviso passa pelo serviço ntfy.sh. Nada da sua conta vai junto.</p>
            <button type="button" disabled={busy !== null} onClick={() => void act("celular", { on: true })}>
              Ligar avisos
            </button>
          </>
        )}
      </article>
      <article>
        <h2>Cópia de segurança</h2>
        <p>
          <strong>{copies.last ? `● Última em ${at(copies.last)}` : "○ Nenhuma ainda"}</strong>
          {copies.days > 0 && ` · ${copies.days} ${copies.days === 1 ? "dia guardado" : "dias guardados"}`}
        </p>
        {copies.error && <p className="b3-warning">■ A última tentativa falhou: {copies.error}</p>}
        <p>Feita sozinha depois de cada pregão, com o diário, as leituras, os testes e os arquivos da B3.</p>
        <p className="b3-muted">
          Pasta: <code>{copies.dest}</code>
        </p>
        {!copies.apart && (
          <p className="b3-warning">▲ A cópia está no mesmo disco dos dados: se ele quebrar, as duas se perdem. Veja em docs/B3_FASE1.md como escolher um pen drive ou uma pasta na nuvem.</p>
        )}
        <button type="button" disabled={busy !== null} onClick={() => void act("copia")}>
          {busy === "copia" ? "Copiando…" : "Copiar agora"}
        </button>
      </article>
      <KeyCard title="Notícias da Finnhub" label="API Key da sua conta na finnhub.io" to="a Finnhub" of={news} busy={busy} what="noticias" save={act}>
        <p>Junta as manchetes internacionais da Finnhub às dos sites que a Gazeta já lê.</p>
      </KeyCard>
      <KeyCard title="Claude: nota de impacto e parecer" label="API Key da sua conta em console.anthropic.com" to="a Anthropic" of={note} busy={busy} what="nota" save={act}>
        <p>A cada notícia grave, o Claude dá uma nota de −1 a +1 para mini índice, mini dólar e ouro. Ela só é anotada, para medir se acerta. Nenhuma abelha usa.</p>
        <p>Com a mesma chave, o Claude responde ao botão Analisar da aba Indicadores.</p>
        <p className="b3-muted">É paga por uso, na sua conta da Anthropic: no máximo 20 notas e 12 pareceres por dia, fora a conversa da Colmeia, que tem teto próprio. Na nota vão só o título, o nome do site, a hora e o assunto da notícia. Coloque um limite de gasto lá.</p>
      </KeyCard>
      {AIS.map(({ id, name, vendor, site }) => (
        <KeyCard key={id} title={`${name}: parecer`} label={`API Key da sua conta em ${site}`} to={`a ${vendor}`} of={ais[id]} busy={busy} what={id} save={act}>
          <p>Com ela, o {name} também responde ao botão Analisar da aba Indicadores. Só quando você clica.</p>
          <p className="b3-muted">É paga por uso, na sua conta da {vendor}: no máximo 12 perguntas por dia, fora a conversa da Colmeia, que tem teto próprio. A assinatura do aplicativo não serve; é preciso colocar crédito na API. Coloque um limite de gasto lá.</p>
        </KeyCard>
      ))}
      <KeyCard title="Jev: segundo voto" label="API Key da sua conta em console.typesafe.ai/keys" to="a TypeSafe" of={jev} busy={busy} what="jev" save={act}>
        <p>A cada sinal das abelhas do mini índice e do mini dólar, o Jev diz se entraria ou ficaria de fora. O voto só é gravado, para medir se acerta. Nenhuma abelha usa.</p>
        <p className="b3-muted">
          É pago por uso, na sua conta da TypeSafe. Com a chave salva ele começa a votar, até o teto por dia escolhido em <a href="#/b3/colmeia/jev">Colmeia, Voto do Jev</a>. Vão só os dados do mercado e o resultado da regra.
        </p>
      </KeyCard>
      {failed && (
        <p className="b3-warning" role="alert">
          ■ Não foi possível concluir. Se colou uma chave, veja se ela está inteira. Confira também se o Beebots B3 está aberto e tente de novo.
        </p>
      )}
    </section>
  );
}

/** A key goes in and is never shown again. */
function KeyCard({ title, label, to, of, busy, what, save, children }: { title: string; label: string; to: string; of: Key; busy: Action | null; what: Action; save: (what: Action, body: object) => Promise<void>; children: ReactNode }) {
  const [key, setKey] = useState("");
  return (
    <article>
      <h2>{title}</h2>
      <p>
        <strong>{!of.on ? "○ Sem chave" : of.error ? "■ Com problema" : "● Ligada"}</strong>
      </p>
      {of.error && <p className="b3-warning">■ {of.error}</p>}
      {children}
      {of.on ? (
        <button type="button" disabled={busy !== null} onClick={() => void save(what, { key: null })}>
          Apagar a chave
        </button>
      ) : (
        <form
          className="b3-buttons"
          onSubmit={(e) => {
            e.preventDefault();
            void save(what, { key });
            setKey("");
          }}
        >
          <label htmlFor={`b3-key-${what}`}>{label}</label>
          <input id={`b3-key-${what}`} type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} />
          <button type="submit" disabled={busy !== null || !key.trim()}>
            {busy === what ? "Salvando…" : "Salvar"}
          </button>
        </form>
      )}
      <p className="b3-muted">A chave fica só neste computador, vai só para {to} e não aparece mais na tela. Não a envie por mensagem a ninguém.</p>
    </article>
  );
}
