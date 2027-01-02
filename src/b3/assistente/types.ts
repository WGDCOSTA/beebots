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

export const TOOL_NAMES = [
  "ler_saude",
  "ler_cotacoes",
  "ler_placar",
  "ler_sinais",
  "ler_diario",
  "ler_noticias",
  "ler_mercados",
  "abrir_tela",
] as const;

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

export interface AssistantStateView {
  brains: Array<{ id: Who; label: string; vendor: string; model: string; configured: boolean }>;
  dailyUsdCap: number;
  spentTodayUsd: number;
  callsToday: number;
  readerConnected: boolean;
  allowedRoutes: readonly string[];
  recentLog: AuditEntry[];
}

export interface ChatResponse {
  reply: string;
  toolsUsed: ToolName[];
  openRoute: AllowedRoute | null;
  warning: string | null;
  usage: {
    brain: Who | null;
    usd: number;
    spentTodayUsd: number;
    dailyUsdCap: number;
  };
}
