// What the page O Prédio says about each proof and each floor, apart from the drawing.
import type { Candidate, CareersView, Proof, ProofId } from "../../src/b3/careers.js";

export const PROOF: Record<ProofId, { short: string; name: string; why: string }> = {
  pregoes: { short: "Pregões", name: "Pregões que contam", why: "Dias que ninguém tinha visto quando as regras foram escolhidas." },
  operacoes: { short: "Operações", name: "Operações encerradas", why: "Com poucas operações, sorte e competência parecem iguais." },
  custo: { short: "Custo 2×", name: "Lucro com o custo em dobro", why: "Na conta real a entrada pode sair pior que no papel." },
  sorteio: { short: "Sorteio", name: "Melhor que entradas sorteadas", why: "Tem de ganhar de 95% das versões que entram em horas sorteadas." },
  queda: { short: "Queda", name: "Queda dentro do histórico", why: "Cair mais que o limite da regra a aposenta." },
  cofre: { short: "Cofre", name: "Prova final do cofre", why: "Meses guardados que ninguém olhou. Só você abre, uma vez para cada abelha." },
};
export const STATE: Record<Proof["state"], string> = { passou: "Passou", falta: "Em andamento", espera: "Espera", reprovou: "Não passou" };

/** The numbers of a proof, for its cell. */
export function said(p: Proof, reais: (x: number) => string): string {
  if (p.id === "pregoes" || p.id === "operacoes") return `${p.value} de ${p.goal}`;
  if (p.id === "custo") return p.value === null ? "–" : reais(p.value);
  if (p.id === "queda") return p.value === null ? `até ${reais(p.goal!)}` : `${reais(p.value)} de ${reais(p.goal!)}`;
  if (p.id === "sorteio") return p.value === null ? "a medir" : `${Math.floor(100 * p.value)}%`;
  return p.state === "espera" ? "fechado" : p.state;
}
/** From 0 to 1, for the bar of a proof. */
export const share = (p: Proof): number => (p.state === "passou" ? 1 : p.state === "falta" ? Math.min(1, p.value! / p.goal!) : p.id === "queda" && p.value !== null ? Math.min(1, p.value / p.goal!) : 0);

export type Source = "counting" | "rehearsal";
/** The sessions that count, once there is one. */
export const startOf = (v: CareersView): Source => (v.dates.counting.length ? "counting" : "rehearsal");
/** Closer to the interview first; at the same place, the one that made more. */
export const ranked = (list: Candidate[], source: Source): Candidate[] => [...list].sort((a, b) => Number(a.floor === "fora") - Number(b.floor === "fora") || b.passed - a.passed || b[source].total - a[source].total);
export const running = (days: number[]): number[] => {
  let sum = 0;
  return days.map((x) => Math.round(100 * (sum += x)) / 100);
};

export const FLOORS = [
  { n: "4º", id: "contratada", name: "Contratadas", about: "dinheiro real, até 5 contratos", tone: "var(--good)" },
  { n: "3º", id: "experiencia", name: "Contrato de experiência", about: "dinheiro real, 1 contrato", tone: "#c98500" },
  { n: "2º", id: "estagio", name: "Estágio", about: "ordens de verdade, na conta demonstração", tone: "#9085e9" },
  { n: "1º", id: "entrevista", name: "Entrevista", about: "passou nas 6 provas, espera a sua decisão", tone: "#3987e5" },
  { n: "T", id: "escola", name: "Escola", about: "dinheiro fictício", tone: "var(--muted)" },
] as const;
