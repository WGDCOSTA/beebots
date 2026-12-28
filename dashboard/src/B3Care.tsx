// The notices on the phone, the safety copy and the key of the news, on #/b3/dados.
import { useEffect, useState } from "react";
import { useAnswer } from "./B3Shell";

interface Care {
  phone: { topic: string | null; last: { at: number; error: string | null } | null };
  copies: { dest: string; apart: boolean; busy: boolean; last: number | null; days: number; error: string | null };
  news: { on: boolean; error: string | null };
}
type Action = "celular" | "teste" | "copia" | "noticias";
const when = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const at = (ts: number) => when.format(ts).replace(",", " às");

export function B3Care() {
  const [first] = useAnswer<Care>("/b3/avisos");
  const [care, setCare] = useState<Care | null>(null);
  const [busy, setBusy] = useState<Action | null>(null);
  const [failed, setFailed] = useState(false);
  const [key, setKey] = useState("");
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
  const { phone, copies, news } = care;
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
      <article>
        <h2>Notícias da Finnhub</h2>
        <p>
          <strong>{!news.on ? "○ Sem chave" : news.error ? "■ Com problema" : "● Ligada"}</strong>
        </p>
        {news.error && <p className="b3-warning">■ {news.error}</p>}
        <p>Junta as manchetes internacionais da Finnhub às dos sites brasileiros que a Gazeta já lê.</p>
        {news.on ? (
          <button type="button" disabled={busy !== null} onClick={() => void act("noticias", { key: null })}>
            Apagar a chave
          </button>
        ) : (
          <form
            className="b3-buttons"
            onSubmit={(e) => {
              e.preventDefault();
              void act("noticias", { key });
              setKey("");
            }}
          >
            <label htmlFor="b3-key">API Key da sua conta na finnhub.io</label>
            <input id="b3-key" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} />
            <button type="submit" disabled={busy !== null || !key.trim()}>
              {busy === "noticias" ? "Salvando…" : "Salvar"}
            </button>
          </form>
        )}
        <p className="b3-muted">A chave fica só neste computador, vai só para a Finnhub e não aparece mais na tela. Não a envie por mensagem a ninguém.</p>
      </article>
      {failed && (
        <p className="b3-warning" role="alert">
          ■ Não foi possível concluir. Se colou uma chave, veja se ela está inteira. Confira também se o Beebots B3 está aberto e tente de novo.
        </p>
      )}
    </section>
  );
}
