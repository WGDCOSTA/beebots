// #/b3/noticias, #/b3/exterior, #/b3/ouro and #/b3/forex: what the first page shows in short, whole.
import { useEffect } from "react";
import { useFeed } from "./B3Feed";
import { Forex } from "./B3Forex";
import { Gold } from "./B3Gold";
import { Newsroom } from "./B3Newsroom";
import { Abroad } from "./B3Night";
import { Head, Login } from "./B3Shell";

const TITLE = { noticias: "Notícias", exterior: "Lá fora", ouro: "Ouro", forex: "Forex" };

export function B3More({ name }: { name: keyof typeof TITLE }) {
  const { view, live, offline, ask } = useFeed();
  useEffect(() => {
    document.title = `${TITLE[name]} · Beebots B3`;
  }, [name]);
  if (view === "login")
    return (
      <main className="b3">
        <Login onDone={() => void ask()} />
      </main>
    );
  return (
    <main className="b3">
      <Head tab="inicio" onLeft={view === "data" ? () => void ask() : undefined} />
      <a className="b3-back" href="#/b3">
        ← Início
      </a>
      {offline && (
        <p className="b3-warning" role="alert">
          ■ Sem conexão com o Beebots B3. Abra o atalho Beebots B3.
        </p>
      )}
      {live && name === "noticias" && <Newsroom r={live.room} c={live.critic} />}
      {live && name === "exterior" && <Abroad n={live.night} />}
      {live && name === "forex" && <Forex f={live.forex} />}
      {live && name === "ouro" && <Gold g={live.gold} />}
      <footer className="b3-muted">Dinheiro fictício. Este programa não envia ordens.</footer>
    </main>
  );
}
