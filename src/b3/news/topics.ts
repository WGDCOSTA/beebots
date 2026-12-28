// Which headlines are grave enough to matter to the bees. Fixed words, written before seeing whether they help: they say
// what a headline is about, never where the price goes. Analyses, forecasts and looks back are left out.
export type Market = "WIN" | "WDO" | "XAU";
export interface Topic {
  id: string;
  name: string;
  /** Whom it touches. */
  markets: readonly Market[];
}

const HERE = ["WIN", "WDO"] as const;
const ALL = ["WIN", "WDO", "XAU"] as const;
const PLACE = /\b(eua|us|ira|iran|iranian|israel|russia|ucrania|ukraine|china|taiwan|coreia|korea|cuba|cuban|venezuela|otan|nato|libano|siria|iemen|polonia|poland|india|paquistao|pakistan|arabia|brasil|colombia|mexico|groenlandia)\b/;
const CENTRAL = /\b(fed|fomc|federal reserve|copom|banco central|bc)\b/;

/** Every pattern of `all` must be there, and `not` must not. The first topic that fits is the one. */
const TOPICS: ReadonlyArray<Topic & { all: RegExp[]; not?: RegExp }> = [
  { id: "parada", name: "Bolsa parada", markets: HERE, all: [/circuit breaker|\b(b3|bolsa|ibovespa)\b.*\b(suspende|interrompe|paralisa)\w*.*\b(negocia|preg)|\btrading halt/] },
  { id: "emergencia", name: "Juros fora de hora", markets: ALL, all: [/extraordinari|emergenc|emergency/, /\b(juros?|selic|rates?)\b/, CENTRAL] },
  { id: "juros", name: "Decisão de juros", markets: ALL, all: [/issues fomc statement|\b(eleva|aumenta|corta|reduz|mantem|sobe|hikes?|cuts?|raises?|holds?)\b.*\b(juros?|selic|rates?)\b/, CENTRAL] },
  { id: "guerra", name: "Guerra ou ataque militar", markets: ALL, all: [/\b(atacam?|atacaram|atacou|bombarde(ia|iam|ou|aram)|invad(e|em|iu|iram)|(lanca|dispara)(m|ram)? (misseis|ataques?)|(launch(es|ed)?|fires?|fired) ([\w-]+ ){0,3}(air)?(strikes?|missiles?|attacks?)|attacks|(eua|us|israel|iran|russia|china) (strikes|struck)|invades?|declaram? guerra|declares? war)\b/, PLACE],
    // What others say of it afterwards, and the wars that are news every day.
    not: /\b(apos|depois|after|condemn\w*|denounc\w*|reacts?|denies|markets?|stocks?|shares|prices?|houthis?|lebanon|condena\w*|repudia\w*|ucrania|ukraine|kiev|kyiv|gaza|hamas|libano|hezbollah)\b/ },
  { id: "tarifas", name: "Tarifas ou sanções", markets: ALL, all: [/\b(tarifas?|tarifaco|sanc(ao|oes)|tariffs?|sanctions?|embargo)\b/, /\b(anunciam?|impoem?|impos|aplicam?|elevam?|assina|imposes?|announces?|raises?)\b/, /\b(trump|eua|china|uniao europeia|brasil\w*|brazil|russia)\b/] },
  { id: "governo", name: "Troca no comando da economia", markets: HERE, all: [/\b(ministro da fazenda|ministra da fazenda|presidente do (banco central|bc))\b/, /\b(demissao|demitid[oa]|demite|renuncia|exonerad[oa]|deixa o cargo|sai do governo|afastad[oa])\b/] },
  { id: "politica", name: "Crise política", markets: HERE, all: [/\b(impeachment|renuncia|morre|afastad[oa]|atentado|internad[oa]|resigns|assassinat\w+)\b/, /\b(presidente (da republica|do brasil|dos eua|lula|trump)|lula|trump|planalto)\b/] },
  { id: "nota", name: "Nota de crédito do país", markets: HERE, all: [/\b(moody'?s|fitch|s&p)\b/, /\b(rebaixa|eleva|corta|downgrades?|upgrades?|cuts?)\b/, /\b(brasil|brazil|eua)\b/] },
  { id: "bancos", name: "Crise em bancos", markets: ALL, all: [/\b(bancos?|banks?)\b/, /\b(quebra|falencia|corrida bancaria|collapses?|fails|bailout|liquidacao extrajudicial|intervencao no banco)\b/] },
  { id: "cambio", name: "Banco Central no câmbio", markets: ["WDO"], all: [/\b(banco central|bc)\b/, /\bintervem\b|\bleilao (extraordinario|surpresa|a vista)\b|\bvende us\$.*\ba vista\b/] },
  { id: "petroleo", name: "Petróleo ou Petrobras", markets: ["WIN"], all: [/\b(opep\+?|opec\+?)(?!\w).*\b(corta|eleva|aumenta|reduz|cuts?|raises?|hikes?)\b|\bpetrobras\b.*\b(eleva|reduz|aumenta|corta|reajusta)\b.*\b(precos?|gasolina|diesel)\b|\b(fecha|bloqueia|closes|blocks)\b.*\b(ormuz|hormuz)\b/] },
];

/** Analyses, forecasts, looks back, and other kinds of attack. */
const TALK =
  /\?|\b(entenda|por que|o que|saiba|veja|confira|relembre|retrospectiva|fatores|licoes|opiniao|analise|podcast|aniversario|ha um ano|(em|de) 20\d\d|podem?|poderiam?|poderia|deve|devem|espera\w*|projeta\w*|preve\w*|estima\w*|aposta\w*|teme\w*|risco de|se (o|a|os|as)|(nao|sem) descarta|ameaca\w*|explains?|why|what|how|could|may|might|expects?|hackers?|ciberneticos?|tubarao|cardiaco)\b|^(como|quem|quando|onde)\b/;

export const plainOf = (title: string) =>
  title.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[’`]/g, "'").replace(/\bu\.s\.(?!\w)|\bestados unidos\b|\bunited states\b/g, "eua");

export function topicOf(title: string): Topic | null {
  const text = plainOf(title);
  if (TALK.test(text)) return null;
  const found = TOPICS.find((t) => t.all.every((r) => r.test(text)) && !t.not?.test(text));
  return found ? { id: found.id, name: found.name, markets: found.markets } : null;
}
