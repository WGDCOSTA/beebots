import { z } from "zod";
import { WHO, type Who } from "../opinion/brains.js";

export const ALLOWED_ROUTES = [
  "#/b3",
  "#/b3/dados",
  "#/b3/scalper",
  "#/b3/diario",
  "#/b3/sinais",
  "#/b3/indicadores",
  "#/b3/ouro",
  "#/b3/forex",
  "#/b3/indices",
  "#/b3/noticias",
  "#/b3/assistente",
  "#/admin",
  "#/admin/brasil",
  "#/admin/b3-flex",
  "#/admin/predio",
  "#/admin/forex",
  "#/admin/indices",
] as const;

export type AllowedRoute = (typeof ALLOWED_ROUTES)[number];

export const WIDGET_KINDS = [
  "cotacao",
  "candles",
  "agressores",
  "sinais",
  "abelhas",
  "placar",
  "estatisticas",
  "noticias",
  "mundo",
  "ouro_forex",
  "relogios",
  "resumo",
] as const;

export type WidgetKind = (typeof WIDGET_KINDS)[number];

export const WIDGET_ASSETS = ["WIN", "WDO", "PETR4", "VALE3", "ITUB4", "BBDC4", "BBAS3"] as const;
export const WIDGET_TIMEFRAMES = ["1m", "2m", "5m", "15m"] as const;

export const WidgetSchema = z.object({
  id: z.string().trim().min(1).max(40),
  kind: z.enum(WIDGET_KINDS),
  title: z.string().trim().max(60).optional(),
  asset: z.enum(WIDGET_ASSETS).optional(),
  timeframe: z.enum(WIDGET_TIMEFRAMES).optional(),
  cols: z.number().int().min(1).max(3).default(1),
  rows: z.number().int().min(1).max(2).default(1),
  text: z.string().trim().max(2000).optional(),
});

export type Widget = z.infer<typeof WidgetSchema>;

export const PanelSaveSchema = z.object({
  id: z.string().trim().min(1).max(60).optional(),
  name: z.string().trim().min(1, "Informe um nome para o painel.").max(60),
  widgets: z.array(WidgetSchema).max(16),
});

export const PanelActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("rename"), id: z.string().trim().min(1).max(60), name: z.string().trim().min(1).max(60) }),
  z.object({ action: z.literal("duplicate"), id: z.string().trim().min(1).max(60), name: z.string().trim().min(1).max(60) }),
  z.object({ action: z.literal("delete"), id: z.string().trim().min(1).max(60), confirmed: z.literal(true) }),
]);

export interface SavedPanel {
  id: string;
  name: string;
  widgets: Widget[];
  updatedAt: number;
}

export const LEVEL2_TOOLS = [
  "pausar_abelha",
  "mudar_limites",
  "mudar_avisos",
  "mudar_voz_abelha",
  "apagar_painel",
  "religar_operador",
] as const;

export type Level2Tool = (typeof LEVEL2_TOOLS)[number];

export const TOOL_NAMES = [
  "ler_saude",
  "ler_cotacoes",
  "ler_placar",
  "ler_sinais",
  "ler_diario",
  "ler_noticias",
  "ler_mercados",
  "abrir_tela",
  "montar_painel",
  "salvar_painel",
  "abrir_painel",
  "renomear_painel",
  "duplicar_painel",
  "parar_tudo",
  ...LEVEL2_TOOLS,
] as const;

export const ConfirmRequestSchema = z.object({
  id: z.string().trim().min(1).max(64),
  confirmed: z.boolean(),
});

export interface PendingConfirmation {
  id: string;
  tool: Level2Tool;
  title: string;
  before: string;
  after: string;
}

export type ToolName = (typeof TOOL_NAMES)[number];

export const ChatRequestSchema = z.object({
  message: z.string().trim().min(1, "Digite uma mensagem.").max(2000, "Mensagem muito longa (máximo 2000 caracteres)."),
  brain: z.enum(WHO).optional(),
});

export type ChatRequest = z.infer<typeof ChatRequestSchema>;

export const ToolCallSchema = z.object({
  tool: z.enum(TOOL_NAMES),
  args: z
    .object({
      rota: z.enum(ALLOWED_ROUTES).optional(),
      ativo: z.string().trim().min(1).max(20).optional(),
      limite: z.number().int().min(1).max(20).optional(),
      painelNome: z.string().trim().min(1).max(60).optional(),
      novoNome: z.string().trim().min(1).max(60).optional(),
      quadros: z.array(WidgetSchema).max(16).optional(),
      abelhaId: z.string().trim().min(1).max(60).optional(),
      pausada: z.boolean().optional(),
      riscoReais: z.number().positive().optional(),
      diaReais: z.number().positive().optional(),
      contratos: z.number().int().positive().optional(),
      avisosLigados: z.boolean().optional(),
      iaVoz: z.union([z.enum(WHO), z.literal("rodizio")]).optional(),
    })
    .strict()
    .default({}),
});

export type ToolCall = z.infer<typeof ToolCallSchema>;

export const PlanResponseSchema = z.object({
  toolCalls: z.array(ToolCallSchema).max(4).default([]),
  directReply: z.string().trim().max(4000).nullable().optional(),
  openRoute: z.enum(ALLOWED_ROUTES).nullable().optional(),
});

export const FinalResponseSchema = z.object({
  reply: z.string().trim().min(1).max(4000),
  openRoute: z.enum(ALLOWED_ROUTES).nullable().optional(),
});

export interface AuditEntry {
  id: number;
  ts: number;
  requestSummary: string;
  tool: string;
  beforeJson: string | null;
  afterJson: string | null;
  status: "ok" | "refused" | "error";
}

export interface VoiceStateView {
  configured: boolean;
  error: string | null;
  dailyUsdCap: number;
  spentTodayUsd: number;
  callsToday: number;
  voices: ReadonlyArray<{ id: string; label: string }>;
  models: readonly string[];
}

export interface AssistantStateView {
  brains: Array<{ id: Who; label: string; vendor: string; model: string; configured: boolean }>;
  dailyUsdCap: number;
  spentTodayUsd: number;
  callsToday: number;
  readerConnected: boolean;
  allowedRoutes: readonly string[];
  recentLog: AuditEntry[];
  voice?: VoiceStateView;
}

export interface ChatResponse {
  reply: string;
  toolsUsed: ToolName[];
  openRoute: AllowedRoute | null;
  panel?: { name: string; widgets: Widget[] } | null;
  pendingConfirmation?: PendingConfirmation | null;
  warning: string | null;
  usage: {
    brain: Who | null;
    usd: number;
    spentTodayUsd: number;
    dailyUsdCap: number;
  };
}
