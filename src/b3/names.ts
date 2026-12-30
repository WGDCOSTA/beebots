// The name of each bee, by its rule. The screens draw their faces.
const NAMES: Record<string, string> = {
  "recuo-dia-estreito": "Mola",
  "engolfo-manha": "Aurora",
  "varrida-queda": "Faísca",
  "varrida-abaixo": "Trovão",
  "macd-manha": "Serena",
  "ifr2-topo": "Pico",
  "di-meio-dia": "Sol",
  "vwap-contra": "Teimosa",
  "macd-topo": "Rainha",
  "di-contra": "Zangão",
  "varrida-queda-larga": "Gigante",
  "ifr3-topo": "Suspiro",
  "repique-21": "Pipoca",
  "macd-contra": "Rebelde",
  "repique-200": "Alpina",
  "minima-contra": "Mergulho",
  "macd-vwap": "Bússola",
  camarilla: "Bailarina",
  "vwap-2dp": "Ioiô",
  "camarilla-vwap": "Turbina",
  "vwap-aperto": "Sanfona",
  "camarilla-volume": "Corneta",
  "vwap-topo": "Astronauta",
  "estocastico-topo": "Gangorra",
  "dia-decidido": "Timoneira",
  noticias: "Gazeta",
  "noite-sp500": "Coruja",
  "redondo-10": "Garimpeira",
  "redondo-50": "Pepita",
  "elastico-20h": "Elástica",
  "elastico-4h": "Bumerangue",
  "ifr2-diario": "Trampolim",
  minha: "Minha versão",
  "vwap-macd": "Pirata",
};

/** An idea born from a rule is its young: `parent~what changed`. */
export const familyOf = (method: string): string => (method.startsWith("minha-") ? "minha" : method.split("~")[0]!);
export function beeName(method: string): string {
  const name = NAMES[familyOf(method)];
  return !name ? method : method.includes("~") ? `${name} · cria` : name;
}
