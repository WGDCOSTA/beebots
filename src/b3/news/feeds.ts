// The public news feeds that the news bee reads, and how it reads them. What they say comes from outside: it is only ever
// text, shown with its source, and a link that does not lead to the outlet's own site is thrown away.
export interface Feed {
  id: string;
  outlet: string;
  url: string;
  /** The site its links lead to. */
  host: string;
  /** Writes its times without the zone, in UTC. */
  bare?: boolean;
}
/** All of them answer programs, without an account. Valor, g1 and CNN Brasil do not. */
export const FEEDS: readonly Feed[] = [
  { id: "infomoney", outlet: "InfoMoney", url: "https://www.infomoney.com.br/feed/", host: "www.infomoney.com.br" },
  { id: "moneytimes", outlet: "Money Times", url: "https://www.moneytimes.com.br/feed/", host: "www.moneytimes.com.br" },
  ...["14", "1", "11", "25", "95"].map((n) => ({ id: `investing-${n}`, outlet: "Investing", url: `https://br.investing.com/rss/news_${n}.rss`, host: "br.investing.com", bare: true })),
  { id: "marketwatch", outlet: "MarketWatch", url: "https://feeds.content.dowjones.io/public/rss/mw_bulletins", host: "www.marketwatch.com" },
  ...["100003114", "100727362"].map((n) => ({ id: `cnbc-${n}`, outlet: "CNBC", url: `https://www.cnbc.com/id/${n}/device/rss/rss.html`, host: "www.cnbc.com" })),
  { id: "agencia", outlet: "Agência Brasil", url: "https://agenciabrasil.ebc.com.br/rss/ultimasnoticias/feed.xml", host: "agenciabrasil.ebc.com.br" },
  { id: "fed", outlet: "Fed", url: "https://www.federalreserve.gov/feeds/press_monetary.xml", host: "www.federalreserve.gov" },
  ...[["copom", "comunicadoscopom"], ["notas", "notasImprensa"]].map(([id, path]) => ({ id: `bc-${id}`, outlet: "Banco Central", url: `https://www.bcb.gov.br/api/feed/sitebcb/sitefeeds/${path}`, host: "www.bcb.gov.br" })),
];

export interface Headline {
  outlet: string;
  title: string;
  link: string;
  /** When it was published, by its own account. Null when it does not say. */
  at: number | null;
}

const LONGEST = 200;
const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = (s: string) =>
  s.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(\w{2,6}));/gi, (all, dec: string | undefined, hex: string | undefined, name: string | undefined) => {
    if (name) return NAMED[name.toLowerCase()] ?? all;
    const code = dec ? Number(dec) : parseInt(hex!, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });
const field = (item: string, tag: string) => (new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i").exec(item)?.[1] ?? "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").trim();

/** Plain text, without tags or control characters, and not too long. */
export function titleOf(raw: string): string {
  // Tags may come written as text, so they are taken out after decoding.
  const text = decode(raw).replace(/<[^>]*>/g, "").replace(/[\p{C}\s]+/gu, " ").trim();
  return text.length > LONGEST ? `${text.slice(0, LONGEST - 1)}…` : text;
}

function linkOf(raw: string, host: string): string | null {
  try {
    const url = new URL(decode(raw));
    return url.protocol === "https:" && url.hostname === host ? url.href : null;
  } catch {
    return null;
  }
}

/** RSS, or Atom, which the Central Bank uses. */
export function parseFeed(xml: string, feed: Feed): Headline[] {
  return [...xml.matchAll(/<(item|entry)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi)].flatMap(([, , item]) => {
    const [title, link] = [titleOf(field(item!, "title")), linkOf(field(item!, "link") || (/<link\s[^>]*href="([^"]*)"/i.exec(item!)?.[1] ?? ""), feed.host)];
    if (!title || !link) return [];
    const said = field(item!, "pubDate") || field(item!, "updated");
    const at = Date.parse(feed.bare ? `${said.replace(" ", "T")}Z` : said);
    return [{ outlet: feed.outlet, title, link, at: Number.isFinite(at) ? at : null }];
  });
}
