import { mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { b3Time } from "../src/b3/calendar.js";
import { FEEDS, parseFeed } from "../src/b3/news/feeds.js";
import { FINNHUB, NewsKey, parseFinnhub } from "../src/b3/news/finnhub.js";
import { Newsroom } from "../src/b3/news/room.js";
import { topicOf } from "../src/b3/news/topics.js";

const NOON = b3Time("2027-01-06", "12:00");
const MIN = 60_000;
const feed = (id: string) => FEEDS.find((f) => f.id === id)!;
const item = (title: string, link: string, date: string) => `<item><title>${title}</title><link>${link}</link><pubDate>${date}</pubDate></item>`;

describe("reading a feed", () => {
  it("takes the title, the link and the time, whatever the shape of each", () => {
    const xml = `<?xml version="1.0"?><rss><channel><title>InfoMoney</title>${item("<![CDATA[Fed  corta juros &amp; surpreende]]>", "<![CDATA[https://www.infomoney.com.br/a/]]>", "<![CDATA[Wed, 06 Jan 2027 14:58:00 GMT]]>")}${item("D&#243;lar &#8220;dispara&#8221;", "https://www.infomoney.com.br/b/", "ontem")}</channel></rss>`;
    expect(parseFeed(xml, feed("infomoney"))).toEqual([
      { outlet: "InfoMoney", title: "Fed corta juros & surpreende", link: "https://www.infomoney.com.br/a/", at: NOON - 2 * MIN },
      { outlet: "InfoMoney", title: "Dólar “dispara”", link: "https://www.infomoney.com.br/b/", at: null },
    ]);
  });
  it("Investing writes its times without the zone, and they are in UTC", () => {
    expect(parseFeed(item("X", "https://br.investing.com/news/x", "2027-01-06 14:58:00"), feed("investing-14"))[0]!.at).toBe(NOON - 2 * MIN);
  });
  it("reads the Central Bank's feed, which is written in another form", () => {
    const entry = (href: string) => `<entry><id>1</id><title type="text">BC - Copom Comunicado - 283ª Reunião - Copom mantém a taxa Selic em 13,75% a.a.</title><updated>2027-01-06T11:58:00-03:00</updated><link rel="alternate" href="${href}" /><content type="html">&lt;p&gt;x</content></entry>`;
    const xml = `<feed xmlns="http://www.w3.org/2005/Atom"><title type="text">RSS</title><updated>2027-01-06T12:00:00-03:00</updated>${entry("https://www.bcb.gov.br//controleinflacao/comunicadoscopom/21352")}${entry("https://golpe.com/")}</feed>`;
    const got = parseFeed(xml, feed("bc-copom"));
    expect(got).toEqual([{ outlet: "Banco Central", title: expect.stringContaining("Selic em 13,75%"), link: "https://www.bcb.gov.br//controleinflacao/comunicadoscopom/21352", at: NOON - 2 * MIN }]);
    expect(topicOf(got[0]!.title)?.id).toBe("juros");
  });
  it("what comes from outside is only text: no other site, no script, no endless title", () => {
    const got = parseFeed(["javascript:alert(1)", "https://infomoney.com.br.golpe.com/x", "http://golpe.com/?www.infomoney.com.br"].map((l) => item("X", l, "")).join("") + item(`&lt;b&gt;Oi&lt;/b&gt;\u0007 ${"a".repeat(900)}`, "https://www.infomoney.com.br/c", ""), feed("infomoney"));
    expect(got).toHaveLength(1);
    expect(got[0]!.title).toMatch(/^Oi a+…$/);
    expect(got[0]!.title.length).toBeLessThanOrEqual(200);
    expect(parseFeed("<html>não é um feed", feed("infomoney"))).toEqual([]);
  });
});

describe("what is grave", () => {
  const of = (t: string) => topicOf(t)?.id ?? null;
  it.each([
    ["EUA atacam Cuba com caças e mísseis", "guerra"], ["Rússia lança mísseis contra a Polônia", "guerra"], ["U.S. launches airstrikes on Iran", "guerra"], ["US strikes Iran nuclear sites", "guerra"], ["US launches long-threatened attack on Cuban military targets", "guerra"], ["Trump says US struck military targets in Cuba, destroyed weapons", "guerra"], ["Cuban state media confirms US strikes on Havana port", "guerra"], ["Israel bombardeia alvos no Irã", "guerra"],
    ["Fed anuncia corte de emergência nos juros", "emergencia"], ["Federal Reserve makes emergency rate cut", "emergencia"],
    ["Copom eleva Selic em 0,5 ponto percentual", "juros"], ["Fed mantém taxa de juros entre 3,5% e 3,75%", "juros"], ["Federal Reserve issues FOMC statement", "juros"],
    ["Trump anuncia tarifa de 50% sobre produtos brasileiros", "tarifas"], ["China impõe novas sanções aos EUA", "tarifas"], ["Trump imposes 25% tariffs on Brazil", "tarifas"],
    ["Ministro da Fazenda pede demissão", "governo"], ["Presidente do Banco Central é exonerado", "governo"], ["Câmara abre processo de impeachment contra o presidente da República", "politica"],
    ["Ibovespa cai 10% e aciona circuit breaker", "parada"], ["B3 suspende negociação de futuros por falha técnica", "parada"],
    ["Banco Central faz leilão extraordinário de dólar", "cambio"], ["BC intervém no câmbio e vende US$ 2 bilhões à vista", "cambio"],
    ["Moody's rebaixa nota de crédito do Brasil", "nota"], ["Fitch downgrades Brazil", "nota"],
    ["Opep+ surpreende e corta produção de petróleo", "petroleo"], ["Petrobras reduz preço da gasolina em 5%", "petroleo"], ["Irã fecha o Estreito de Ormuz", "petroleo"],
  ])("%s", (title, id) => expect(of(title)).toBe(id));
  it.each([
    "Do recorde ao circuit breaker: cinco fatores que ditaram o rumo do Ibovespa em 2026", "Ataques dos EUA a Cuba: o que sabemos até agora", "Crise entre EUA e Cuba chega à bolsa brasileira: entenda o impacto sobre o Ibovespa",
    "Como os EUA usaram caças F-35 e 32 bombas de precisão no ataque a Cuba", "Fed pode cortar juros em março, diz Goldman", "Ataque de tubarão fecha praia na Austrália", "Hackers fazem ataque a banco dos EUA", "Aneel mantém tarifa de energia",
    "Flamengo ataca mercado e contrata zagueiro", "Banco Central faz leilão de rolagem de swap", "Dólar sobe ante o real", "Economistas elevam expectativa para inflação no Focus", "Trump diz que não descarta novos ataques", "Petrobras (PETR4) sobe 2%", "Por que o Fed manteve os juros?",
    "Stocks fall after U.S. attacks Cuba",
    // As Finnhub sent them on 28/12/2026.
    "Most Gulf markets fall as tanker attacks, Saudi-Houthi hostilities and Iran risks weigh", "World reacts to US military strikes on Cuba", "Russia denounces US strike on Cuba as 'act of unprovoked aggression'",
    "Oil prices steady, shaking off US strike on Cuba", "Israel military denies strikes that caused large fire near Beirut", "US Democrats, some Republicans warn against Trump attack on Cuba", "Houthis claim responsibility for attack on Saudi power station",
    "Russia says it struck cargo vessel near Ukraine's Odesa", "Israel launches wave of strikes on eastern Lebanon, after killing Hezbollah military commander", "World leaders condemn as U.S. attacks Cuba",
    // As they came on 2026-12-28, hours after the attack: what others say of it is not another one.
    "Ibovespa cai mais de 1% com último Boletim Focus e ataque dos EUA a Cuba; 5 coisas para saber antes de investir hoje (28)", "Cuba rompe relações diplomáticas com os EUA após ataques em Havana", "Brasil condena ataques dos EUA a Cuba: “flagrante violação”", "Rússia e Irã condenam ataques dos Estados Unidos a Cuba",
    "Presidente do México manifesta “firme oposição” ao ataque dos EUA a Cuba", "Grenada 2.0: estrategista vê paralelos entre ataques a Cuba e invasão de 1983", "Preços do petróleo se estabilizam após alta repentina causada por ataque dos EUA a Cuba", "Chip-export curbs and strikes on Cuba are factors as U.S. stocks open lower", "Zelenskiy afirma que Rússia utilizou mísseis norte-coreanos contra usina de energia em Kiev",
    // Wars that are news every day.
    "Rússia ataca Ucrânia com 200 drones", "Israel bombardeia Gaza",
  ])("not: %s", (title) => expect(of(title)).toBeNull());
});

class Scene {
  now = NOON;
  feeds = new Map<string, string>();
  asked: Array<{ url: string; tag: string | null }> = [];
  key: string | null = null;
  finnhub: (sent: string | null) => Response = () => Response.json([]);
  told: Array<{ title: string; message: string }> = [];
  graves: string[] = [];
  prices: Record<string, number> = { WIN: 160_000, WDO: 5600, XAU: 3600 };
  moves: Record<string, number> = {};
  broken = new Set<string>();
  path = join(mkdtempSync(join(tmpdir(), "news-")), "alertas.sqlite");
  room = this.open();
  open() {
    return new Newsroom({
      path: this.path, grave: (h) => this.graves.push(`${h.topic.id}: ${h.title}`), key: () => this.key, now: () => this.now, log: () => {}, tell: (n) => this.told.push(n),
      price: (m) => this.prices[m] ?? null, move: (m) => this.moves[m] ?? null,
      fetch: (async (url: string, init?: RequestInit) => {
        if (url === FINNHUB) return this.finnhub(new Headers(init?.headers).get("x-finnhub-token"));
        const f = FEEDS.find((x) => x.url === url)!;
        this.asked.push({ url, tag: new Headers(init?.headers).get("if-none-match") });
        if (this.broken.has(f.outlet)) return new Response("", { status: 503 });
        return new Response(`<rss>${this.feeds.get(f.id) ?? ""}</rss>`, { headers: { etag: "v1" } });
      }) as typeof fetch,
    });
  }
  /** Published `ago` minutes before now. */
  put(id: string, title: string, ago = 1) {
    const f = feed(id);
    this.feeds.set(id, (this.feeds.get(id) ?? "") + item(title, `https://${f.host}/${encodeURIComponent(title)}`, new Date(this.now - ago * MIN).toUTCString()));
  }
  async pass(minutes: number) {
    for (let i = 0; i < minutes; i++) { this.now += MIN; await this.room.refresh(); }
  }
}

describe("the news bee", () => {
  it("one outlet is only a notice; two on the same subject stop who it touches, for fifteen minutes", async () => {
    const s = new Scene();
    s.put("infomoney", "EUA atacam Cuba com mísseis");
    await s.room.refresh();
    expect(s.room.view()).toMatchObject({ alert: null, headlines: [{ title: "EUA atacam Cuba com mísseis", outlet: "InfoMoney" }] });
    expect(s.room.pause(s.now, "WIN")).toBeNull();
    s.put("moneytimes", "Estados Unidos bombardeiam Cuba");
    s.now += 2 * MIN;
    await s.room.refresh();
    const [at, until] = [s.now, s.now + 15 * MIN];
    for (const m of ["WIN", "WDO", "XAU"] as const) expect(s.room.pause(at, m)).toEqual({ name: "Guerra ou ataque militar", until });
    expect(s.room.pause(until, "WIN")).toBeNull();
    expect(s.room.view().alert).toMatchObject({ name: "Guerra ou ataque militar", until, sources: [{ outlet: "InfoMoney" }, { outlet: "Money Times" }] });
    expect(s.told).toHaveLength(1);
    expect(s.told[0]!.message).toContain("Estados Unidos bombardeiam Cuba");
  });
  it("two pages of one outlet are one source", async () => {
    const s = new Scene();
    s.put("investing-1", "EUA atacam Cuba");
    s.put("investing-14", "EUA bombardeiam Cuba");
    await s.room.refresh();
    expect(s.room.view().alert).toBeNull();
  });
  it("one outlet is enough when the price jumps with it, up or down", async () => {
    const s = new Scene();
    s.put("infomoney", "Ministro da Fazenda pede demissão");
    await s.room.refresh();
    s.moves = { WIN: -0.004, WDO: 0.003, XAU: 0.05 };
    s.room.tick();
    expect(s.room.view().alert).toBeNull();
    s.moves = { WIN: -0.0051 };
    s.room.tick();
    expect(s.room.view().alert).toMatchObject({ name: "Troca no comando da economia", why: "Uma fonte, e o mini índice andou −0,5% em 10 minutos." });
    expect(s.room.pause(s.now, "WDO")).not.toBeNull();
    expect(s.room.pause(s.now, "XAU")).toBeNull();
  });
  it("old news, or news without a time or from the future, stops nobody", async () => {
    const s = new Scene();
    s.put("infomoney", "EUA atacam Cuba", 21);
    s.put("moneytimes", "EUA bombardeiam Cuba", 25);
    s.put("marketwatch", "U.S. attacks Cuba", -10);
    s.feeds.set("agencia", item("EUA invadem Cuba", "https://agenciabrasil.ebc.com.br/x", ""));
    await s.room.refresh();
    expect(s.room.view().alert).toBeNull();
  });
  it("the same subject does not stop them again on that day, unless the price jumps an hour later", async () => {
    const s = new Scene();
    s.put("infomoney", "EUA atacam Cuba");
    s.put("moneytimes", "EUA bombardeiam Cuba");
    await s.room.refresh();
    s.now += 50 * MIN;
    s.put("infomoney", "EUA atacam Cuba de novo");
    s.put("moneytimes", "EUA bombardeiam Cuba de novo");
    s.moves = { WIN: 0.02 };
    await s.room.refresh();
    expect(s.room.view().today).toHaveLength(1);
    s.moves = {};
    s.now += 11 * MIN;
    await s.room.refresh();
    expect(s.room.view().today).toHaveLength(1);
    s.moves = { WIN: 0.02 };
    s.room.tick();
    expect(s.room.view().today).toHaveLength(2);
  });
  it("at most four stops a day: a bad reader must not keep them out", async () => {
    const s = new Scene();
    s.moves = { WIN: 0.02, WDO: 0.02 };
    for (const t of ["EUA atacam Cuba", "Ministro da Fazenda pede demissão", "Trump anuncia tarifa de 50% ao Brasil", "Moody's rebaixa nota do Brasil", "Petrobras reduz preço do diesel", "Fed corta juros"]) s.put("infomoney", t);
    await s.room.refresh();
    expect(s.room.view().today).toHaveLength(4);
  });
  it("a stop outlives a restart, and is told once", async () => {
    const s = new Scene();
    s.put("infomoney", "EUA atacam Cuba");
    s.put("moneytimes", "EUA bombardeiam Cuba");
    await s.room.refresh();
    s.room.stop();
    s.room = s.open();
    expect(s.room.pause(s.now, "WIN")).not.toBeNull();
    await s.room.refresh();
    expect([s.room.view().today.length, s.told.length]).toEqual([1, 1]);
  });
  it("writes down what the price did in the fifteen minutes after, to know later if it helps", async () => {
    const s = new Scene();
    s.put("infomoney", "EUA atacam Cuba");
    s.put("moneytimes", "EUA bombardeiam Cuba");
    await s.room.refresh();
    s.prices = { WIN: 158_400, WDO: 5656 };
    s.now += 14 * MIN;
    s.room.tick();
    expect(s.room.view().today[0]!.after).toBeNull();
    s.now += MIN;
    s.room.tick();
    expect(s.room.view().today[0]!.after).toEqual({ WIN: expect.closeTo(-0.01, 6), WDO: expect.closeTo(0.01, 6) });
  });
  it("too late to measure, it says nothing instead of a wrong number", async () => {
    const s = new Scene();
    s.put("infomoney", "EUA atacam Cuba");
    s.put("moneytimes", "EUA bombardeiam Cuba");
    await s.room.refresh();
    s.now += 40 * MIN;
    s.room.tick();
    expect(s.room.view().today[0]!.after).toEqual({});
  });
  it("rings the phone only when the market is on", async () => {
    for (const [date, time, n] of [["2027-01-06", "07:30", 0], ["2027-01-06", "18:40", 0], ["2027-01-09", "12:00", 0], ["2027-01-06", "08:30", 1]] as const) {
      const s = new Scene();
      s.now = b3Time(date, time);
      s.put("infomoney", "EUA atacam Cuba");
      s.put("moneytimes", "EUA bombardeiam Cuba");
      await s.room.refresh();
      expect([s.room.view().today.length, s.told.length], `${date} ${time}`).toEqual([1, n]);
    }
  });
  it("asks each page again only for what changed, and every two minutes", async () => {
    const s = new Scene();
    await s.room.refresh();
    expect(s.asked.map((a) => a.tag)).toEqual(FEEDS.map(() => null));
    s.asked = [];
    s.now += MIN;
    s.room.tick();
    expect(s.asked).toEqual([]);
    s.now += MIN;
    s.room.tick();
    expect(s.asked.map((a) => a.tag)).toEqual(FEEDS.map(() => "v1"));
  });
  it("reads Finnhub too when there is a key, and each source there is one outlet", async () => {
    const s = new Scene();
    const sent: Array<string | null> = [];
    const news = (source: string, headline: string, id: number) => ({ category: "general", datetime: (NOON - MIN) / 1000, headline, id, source, summary: "", url: `https://finnhub.io/api/news?id=${id}` });
    s.finnhub = (k) => (sent.push(k), Response.json([news("Reuters", "US attacks Cuba", 1), news("CNBC", "Israel attacks Iran", 2)]));
    await s.room.refresh();
    expect([sent, s.room.view().finnhub]).toEqual([[], null]);
    s.key = "abcdefghij0123456789";
    await s.room.refresh();
    expect(sent).toEqual(["abcdefghij0123456789"]);
    expect(s.room.view()).toMatchObject({ finnhub: { error: null }, alert: { name: "Guerra ou ataque militar", sources: [{ outlet: "Reuters" }, { outlet: "CNBC" }] } });
    expect(JSON.stringify(s.room.view())).not.toContain("abcdefghij");
  });
  it("hands on each grave headline once, while it is fresh", async () => {
    const s = new Scene();
    s.put("infomoney", "EUA atacam Cuba", 5);
    s.put("infomoney", "EUA atacam Irã", 40);
    s.put("infomoney", "Dólar sobe ante o real", 1);
    await s.pass(2);
    expect(s.graves).toEqual(["guerra: EUA atacam Cuba"]);
  });
  it("a new key is tried even in the middle of a reading", async () => {
    const s = new Scene();
    s.finnhub = () => new Response("", { status: 401 });
    const going = s.room.refresh();
    s.key = "abcdefghij0123456789";
    await s.room.recheck();
    await going;
    expect(s.room.view().finnhub!.error).toMatch(/chave/);
  });
  it("a refused key is told, and the other pages go on", async () => {
    const s = new Scene();
    s.key = "abcdefghij0123456789";
    s.put("infomoney", "EUA atacam Cuba");
    for (const [status, said] of [[401, /chave/], [429, /limite/], [500, /500/]] as const) {
      s.finnhub = () => new Response("", { status });
      await s.room.refresh();
      expect(s.room.view().finnhub!.error).toMatch(said);
    }
    expect(s.room.view().headlines).toHaveLength(1);
  });
  it("says who did not answer, and goes on with the others", async () => {
    const s = new Scene();
    s.broken.add("Money Times");
    s.put("infomoney", "EUA atacam Cuba");
    await s.room.refresh();
    expect(s.room.view()).toMatchObject({ silent: ["Money Times"], checkedAt: s.now, headlines: [{ outlet: "InfoMoney" }] });
    for (const f of FEEDS) s.broken.add(f.outlet);
    s.now += 2 * MIN;
    await s.room.refresh();
    expect(s.room.view().checkedAt).toBe(s.now - 2 * MIN);
  });
});

describe("Finnhub", () => {
  it("what it sends is checked: text, times and links", () => {
    const item = { datetime: NOON / 1000, headline: "Fed <b>cuts</b> rates &amp; more", source: "CNBC", url: "https://www.cnbc.com/x" };
    expect(parseFinnhub([item, { ...item, url: "javascript:alert(1)" }, { ...item, headline: 3 }, null, { ...item, source: "", datetime: 0, url: "https://www.cnbc.com/y" }])).toEqual([
      { outlet: "CNBC", title: "Fed cuts rates & more", link: "https://www.cnbc.com/x", at: NOON },
      { outlet: "Finnhub", title: "Fed cuts rates & more", link: "https://www.cnbc.com/y", at: null },
    ]);
    expect(parseFinnhub([{ ...item, headline: "Oil prices steady - Reuters", source: "Reuters" }])[0]!.title).toBe("Oil prices steady");
    expect(parseFinnhub({ error: "x" })).toEqual([]);
  });
  it("the key stays in a file of its own, and leaves with it", () => {
    const dir = mkdtempSync(join(tmpdir(), "key-"));
    const key = new NewsKey(dir);
    expect(key.get()).toBeNull();
    for (const bad of ["", "curta", "com espaço no meio da chave", "x".repeat(200), "abcdefghij0123456789\r\nX: 1"]) expect(key.set(bad), bad).toBe(false);
    expect(key.set("  abcdefghij0123456789 ")).toBe(true);
    expect(new NewsKey(dir).get()).toBe("abcdefghij0123456789");
    if (process.platform !== "win32") expect(statSync(join(dir, "finnhub.json")).mode & 0o077).toBe(0);
    expect(readFileSync(join(dir, "finnhub.json"), "utf8")).toContain("abcdefghij0123456789");
    key.clear();
    expect([key.get(), new NewsKey(dir).get()]).toEqual([null, null]);
  });
});
