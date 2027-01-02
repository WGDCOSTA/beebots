import type { B3Market } from "../market.js";
import type { Newsroom } from "../news/room.js";
import type { GoldAgent } from "../gold/agent.js";
import type { ForexAgent } from "../forex/agent.js";
import type { IndexAgent } from "../indices/agent.js";
import type { LiveSignals } from "../scalp/live.js";
import type { Team } from "../scalp/team.js";
import type { DiaryStore } from "../scalp/diary-store.js";
import { wrapExternalData } from "./safety.js";
import type { AssistantStore } from "./store.js";
import { ALLOWED_ROUTES, type AllowedRoute, type ToolCall, type Widget } from "./types.js";

const BRT_FMT = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});
const IE_FMT = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "Europe/Dublin",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

export const formatClocks = (ts: number) => ({
  brasilia: BRT_FMT.format(ts),
  irlanda: IE_FMT.format(ts),
});

export interface ToolDeps {
  store: AssistantStore;
  market: B3Market;
  signals: LiveSignals;
  team: Team;
  diary: () => ReturnType<DiaryStore["days"]>;
  newsroom: Newsroom;
  gold: GoldAgent;
  forex: ForexAgent;
  indices: IndexAgent;
  now: () => number;
}

export interface ToolOutput {
  tool: ToolCall["tool"];
  data: unknown;
  openRoute?: AllowedRoute;
  panel?: { name: string; widgets: Widget[] };
}

export function runTool(deps: ToolDeps, call: ToolCall): ToolOutput {
  const ts = deps.now();
  const clocks = formatClocks(ts);
  const snap = deps.market.snapshot();

  switch (call.tool) {
    case "ler_saude":
      return {
        tool: call.tool,
        data: {
          agora: clocks,
          leitorConectado: snap.reader.connected,
          ultimoSinalEm: snap.reader.lastSeenAt ? formatClocks(snap.reader.lastSeenAt) : null,
          atrasoMs: snap.latency,
          recusadosHoje: snap.rejectsToday,
          avisos: snap.warnings,
        },
      };

    case "ler_cotacoes": {
      const ativo = call.args.ativo?.toUpperCase();
      const rows = snap.assets
        .filter((a) => !ativo || a.root === ativo || a.symbol === ativo)
        .map((a) => ({
          ativo: a.root,
          simbolo: a.symbol,
          situacao: a.state,
          ultimo: a.last,
          compra: a.bid,
          venda: a.ask,
          horaDado: a.quoteTs ? formatClocks(a.quoteTs) : null,
        }));
      return {
        tool: call.tool,
        data: {
          agora: clocks,
          leitorConectado: snap.reader.connected,
          cotacoes: rows,
          regraMiniIndice: "1 ponto = R$ 0,20 por contrato; passo mínimo de 5 pontos.",
        },
      };
    }

    case "ler_placar": {
      const tv = deps.team.view();
      return {
        tool: call.tool,
        data: {
          agora: clocks,
          abelhas: tv.bees.map((b) => ({
            nome: b.name,
            metodo: b.method,
            estado: b.retired ? "aposentada" : b.stopped ? "parada" : b.training ? "treino" : "ativa",
            operacoes: b.account.trades,
            ganhas: b.account.wins,
            saldoLiquidoReais: b.account.balance,
            posicaoAberta: b.position ? { lado: b.position.side, entrada: b.position.entry, stop: b.position.stop, contratos: b.position.contracts } : null,
          })),
        },
      };
    }

    case "ler_sinais": {
      const lim = call.args.limite ?? 8;
      const sv = deps.signals.view();
      return {
        tool: call.tool,
        data: {
          agora: clocks,
          leitorConectado: snap.reader.connected,
          sinais: sv.rules.filter((r) => r.signal !== null).slice(0, lim),
        },
      };
    }

    case "ler_diario": {
      const lim = call.args.limite ?? 5;
      const days = deps.diary().slice(-lim);
      return {
        tool: call.tool,
        data: {
          agora: clocks,
          dias: days.map((d) => ({
            data: d.date,
            ativo: d.asset,
            estado: d.state,
            fonte: d.source,
            registros: d.entries.length,
          })),
        },
      };
    }

    case "ler_noticias": {
      const lim = call.args.limite ?? 6;
      const room = deps.newsroom.view();
      const items = room.headlines.slice(0, lim).map((n) => ({
        hora: n.at ? formatClocks(n.at) : null,
        fonte: n.outlet,
        assunto: n.topic,
        titulo: n.title,
      }));
      return {
        tool: call.tool,
        data: wrapExternalData("newsroom", { agora: clocks, alerta: room.alert, noticias: items }),
      };
    }

    case "ler_mercados": {
      const g = deps.gold.view();
      const fx = deps.forex.view();
      const idx = deps.indices.view();
      return {
        tool: call.tool,
        data: {
          agora: clocks,
          ouro: { bees: g.bees.map((b) => ({ nome: b.name, operacoes: b.account.trades, saldo: b.account.balance })) },
          forex: { bees: fx.bees.map((b) => ({ nome: b.name, operacoes: b.account.trades, saldo: b.account.balance })) },
          indices: { bees: idx.bees.map((b) => ({ nome: b.name, operacoes: b.account.trades, saldo: b.account.balance })) },
        },
      };
    }

    case "abrir_tela": {
      const rota = call.args.rota;
      if (!rota || !(ALLOWED_ROUTES as readonly string[]).includes(rota)) {
        return { tool: call.tool, data: { erro: "Rota não permitida.", permitidas: ALLOWED_ROUTES } };
      }
      return { tool: call.tool, data: { rotaAberta: rota, agora: clocks }, openRoute: rota };
    }

    case "montar_painel": {
      const widgets = call.args.quadros ?? [];
      const name = call.args.painelNome ?? "Painel ao vivo";
      return {
        tool: call.tool,
        data: { painelMontado: name, quantidadeQuadros: widgets.length, agora: clocks },
        panel: { name, widgets },
        openRoute: "#/b3/assistente",
      };
    }

    case "salvar_painel": {
      const name = call.args.painelNome;
      const widgets = call.args.quadros;
      if (!name || !widgets) {
        return { tool: call.tool, data: { erro: "Informe o nome do painel e os quadros." } };
      }
      const saved = deps.store.savePanel(ts, name, widgets);
      return {
        tool: call.tool,
        data: { salvo: saved.name, id: saved.id, quantidadeQuadros: saved.widgets.length, agora: clocks },
        panel: { name: saved.name, widgets: saved.widgets },
      };
    }

    case "abrir_painel": {
      const name = call.args.painelNome;
      const found = name ? deps.store.findPanelByName(name) : null;
      if (!found) {
        return {
          tool: call.tool,
          data: { erro: "Painel não encontrado.", disponiveis: deps.store.listPanels().map((p) => p.name) },
        };
      }
      return {
        tool: call.tool,
        data: { painelAberto: found.name, quantidadeQuadros: found.widgets.length, agora: clocks },
        panel: { name: found.name, widgets: found.widgets },
        openRoute: "#/b3/assistente",
      };
    }

    case "renomear_painel": {
      const from = call.args.painelNome;
      const to = call.args.novoNome;
      const found = from ? deps.store.findPanelByName(from) : null;
      if (!found || !to) {
        return { tool: call.tool, data: { erro: "Painel não encontrado ou novo nome ausente." } };
      }
      const renamed = deps.store.renamePanel(ts, found.id, to);
      return { tool: call.tool, data: { renomeadoDe: from, para: renamed?.name ?? to, agora: clocks } };
    }

    case "duplicar_painel": {
      const from = call.args.painelNome;
      const to = call.args.novoNome;
      const found = from ? deps.store.findPanelByName(from) : null;
      if (!found || !to) {
        return { tool: call.tool, data: { erro: "Painel não encontrado ou novo nome ausente." } };
      }
      const dup = deps.store.duplicatePanel(ts, found.id, to);
      return {
        tool: call.tool,
        data: { duplicadoDe: from, novoPainel: dup?.name ?? to, agora: clocks },
        panel: dup ? { name: dup.name, widgets: dup.widgets } : undefined,
      };
    }

    default:
      return { tool: call.tool, data: { erro: "Ferramenta requer confirmação ou execução direta." } };
  }
}
