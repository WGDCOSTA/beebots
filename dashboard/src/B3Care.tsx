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
  cloud: { on: boolean; url: string | null; busy: boolean; last: number | null; bytes: number; free: number; error: string | null; tables: { state: "faltam" | "antigas" | "ok"; at: number } | null };
  news: Key;
  note: Key;
  jev: Key;
  elevenlabs?: Key;
  ais: Record<Ai, Key>;
}
type Ai = "openai" | "kimi" | "zai";
type Action = "celular" | "teste" | "copia" | "nuvem" | "noticias" | "nota" | "jev" | "elevenlabs" | Ai;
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
  const sending = care?.cloud.busy ?? false;
  useEffect(() => {
    if (!sending) return;
    const t = setInterval(() => void fetch("/b3/avisos", { cache: "no-store" }).then(async (r) => r.ok && setCare((await r.json()) as Care)).catch(() => undefined), 5_000);
    return () => clearInterval(t);
  }, [sending]);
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
  const { phone, copies, cloud, news, note, jev, elevenlabs, ais } = care;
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
          <p className="b3-warning">▲ A cópia está no mesmo disco dos dados: se ele quebrar, as duas se perdem. {cloud.on ? "A do Supabase, ao lado, protege disso." : "Ligue a cópia no Supabase, ao lado, ou veja em docs/B3_FASE1.md como escolher um pen drive."}</p>
        )}
        <button type="button" disabled={busy !== null} onClick={() => void act("copia")}>
          {busy === "copia" ? "Copiando…" : "Copiar agora"}
        </button>
      </article>
      <CloudCard cloud={cloud} busy={busy} save={act} />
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
      {elevenlabs && (
        <KeyCard title="Voz do Assistente (ElevenLabs)" label="API Key da sua conta em elevenlabs.io (pode ser restrita só para voz)" to="a ElevenLabs" of={elevenlabs} busy={busy} what="elevenlabs" save={act}>
          <p>Dá voz em português ao Assistente (modelo Flash v2.5) e transcrição opcional pelo Scribe. Fica só neste servidor local e nunca vai para o navegador, logs ou cópia de segurança.</p>
          <p className="b3-muted">Sem esta chave, o chat, os painéis e a transcrição pelo navegador continuam funcionando normalmente.</p>
        </KeyCard>
      )}
      {failed && (
        <p className="b3-warning" role="alert">
          ■ Não foi possível concluir. Se colou uma chave, veja se ela está inteira. Confira também se o Beebots B3 está aberto e tente de novo.
        </p>
      )}
    </section>
  );
}

const megas = (bytes: number) => `${(bytes / 1024 ** 2).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;
const NEAR_FULL = 0.8;

/** The copy that survives this computer, in the owner's own Supabase. */
function CloudCard({ cloud, busy, save }: { cloud: Care["cloud"]; busy: Action | null; save: (what: Action, body?: object) => Promise<void> }) {
  const [place, setPlace] = useState({ url: "", key: "" });
  return (
    <article>
      <h2>Cópia no Supabase</h2>
      <p role="status">
        <strong>{!cloud.on ? "○ Desligada" : cloud.error ? "■ Com problema" : cloud.busy ? "● Enviando…" : cloud.last ? `● Última em ${at(cloud.last)}` : "○ Ainda não enviada"}</strong>
        {cloud.last !== null && ` · ${megas(cloud.bytes)}`}
      </p>
      {cloud.error && <p className="b3-warning">■ {cloud.error}</p>}
      {cloud.bytes > NEAR_FULL * cloud.free && <p className="b3-warning">▲ Passou de 80% do espaço do plano grátis, que é de 1 GB. Sem espaço, o envio para.</p>}
      <p>Depois de cada cópia de segurança, o que for novo vai para um espaço privado do seu projeto. Se este computador quebrar, dá para trazer tudo de volta em outro.</p>
      {cloud.on ? (
        <>
          <p className="b3-muted">
            Projeto: <code>{cloud.url}</code>
          </p>
          <div className="b3-buttons">
            <button type="button" disabled={busy !== null || cloud.busy} onClick={() => void save("copia")}>
              Copiar e enviar agora
            </button>
            <button type="button" disabled={busy !== null} onClick={() => void save("nuvem", { apagar: true })}>
              Apagar a chave
            </button>
          </div>
          <CloudTables url={cloud.url!} tables={cloud.tables} />
        </>
      ) : (
        <form
          className="b3-buttons"
          onSubmit={(e) => {
            e.preventDefault();
            void save("nuvem", place);
            setPlace({ ...place, key: "" });
          }}
        >
          <label htmlFor="b3-cloud-url">Endereço do projeto</label>
          <input id="b3-cloud-url" type="url" autoComplete="off" placeholder="https://….supabase.co" value={place.url} onChange={(e) => setPlace({ ...place, url: e.target.value })} />
          <label htmlFor="b3-cloud-key">Chave secreta (sb_secret_…)</label>
          <input id="b3-cloud-key" type="password" autoComplete="off" value={place.key} onChange={(e) => setPlace({ ...place, key: e.target.value })} />
          <button type="submit" disabled={busy !== null || !place.url.trim() || !place.key.trim()}>
            {busy === "nuvem" ? "Salvando…" : "Salvar e enviar"}
          </button>
        </form>
      )}
      <p className="b3-muted">Não vão as senhas, as chaves nem o canal do celular. A chave secreta abre o projeto inteiro: ela fica só neste computador. Use um projeto só para o Beebots.</p>
    </article>
  );
}

/** The tables that can be read on Supabase's site. Only the owner can make them there; the program fills them. */
function CloudTables({ url, tables }: { url: string; tables: Care["cloud"]["tables"] }) {
  const [copied, setCopied] = useState<"sim" | "nao" | null>(null);
  const project = new URL(url).hostname.split(".")[0];
  const copy = async () => {
    try {
      const r = await fetch("/b3/avisos/tabelas", { cache: "no-store" });
      if (!r.ok) throw new Error();
      await navigator.clipboard.writeText(((await r.json()) as { sql: string }).sql);
      setCopied("sim");
    } catch {
      setCopied("nao");
    }
  };
  return (
    <section aria-labelledby="b3-cloud-tables">
      <h3 id="b3-cloud-tables">Tabelas no Supabase</h3>
      <p>
        <strong>{!tables ? "○ Serão conferidas no próximo envio" : tables.state === "ok" ? `● Preenchidas em ${at(tables.at)}` : tables.state === "faltam" ? "▲ Ainda não foram criadas" : "▲ O programa mudou: faltam partes novas"}</strong>
      </p>
      {tables?.state !== "ok" && (
        <>
          <p>Com elas, você lê e pesquisa no site do Supabase os sinais, resultados, votos, conversas e testes. Só você pode criá-las:</p>
          <ol>
            <li>
              <button type="button" onClick={() => void copy()}>
                Copiar o comando
              </button>{" "}
              <span role="status">{copied === "sim" ? "● Copiado." : copied === "nao" ? "■ Não foi possível copiar. O mesmo texto está em supabase/tabelas-b3.sql, na pasta do programa." : ""}</span>
            </li>
            <li>
              Abra o{" "}
              <a href={`https://supabase.com/dashboard/project/${project}/sql/new`} target="_blank" rel="noreferrer">
                SQL Editor do seu projeto
              </a>
              , cole e aperte Run.
            </li>
            <li>Volte aqui e aperte “Copiar e enviar agora”. Depois disso elas se atualizam sozinhas, a cada cópia.</li>
          </ol>
        </>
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
