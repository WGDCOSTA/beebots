// The three LLM brains: ChatGPT (OpenAI), Claude (Anthropic) and Kimi (Moonshot AI). Each one authenticates with its
// own API key (Claude may use an Anthropic Console sign-in instead) and answers in JSON that is checked against a
// schema before anything uses it. They never place orders: they pick and weigh backtested skills, write lessons into
// the hive mind and talk to each other (brains/council.ts, brains/coach.ts). Jev still makes every per-tick decision
// and the risk layer still has the last word.
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { safeError } from "../redact.js";

/** The brains that ship with beebots. The owner can add any number more (Admin → API keys → Custom brains). */
export const BRAINS = ["openai", "claude", "kimi", "zai"] as const;
export type BuiltinBrain = (typeof BRAINS)[number];
/** A built-in brain's id, or the id of a custom brain the owner added. */
export type BrainId = string;

/** Ids the owner cannot give a custom brain: the built-ins, and the words a bee's brain field already uses. */
export const RESERVED_BRAIN_IDS: readonly string[] = [...BRAINS, "rules", "ensemble", "jev", "hive"];
export const BRAIN_ID_RE = /^[a-z0-9][a-z0-9_-]{1,29}$/;

export interface BrainInfo {
  label: string;
  vendor: string;
  keyEnv: string;
}

/** Labels for every brain that exists here. Custom brains are added by registerBrain when the app starts or the owner saves one. */
export const BRAIN_INFO: Record<BrainId, BrainInfo> = {
  openai: { label: "ChatGPT", vendor: "OpenAI", keyEnv: "OPENAI_API_KEY" },
  claude: { label: "Claude", vendor: "Anthropic", keyEnv: "ANTHROPIC_API_KEY" },
  kimi: { label: "Kimi", vendor: "Moonshot AI", keyEnv: "KIMI_API_KEY" },
  zai: { label: "GLM", vendor: "Z.ai", keyEnv: "ZAI_API_KEY" },
};

export function registerBrain(id: string, info: Pick<BrainInfo, "label" | "vendor">): void {
  if ((BRAINS as readonly string[]).includes(id)) return;
  BRAIN_INFO[id] = { label: info.label, vendor: info.vendor, keyEnv: "(saved in the admin panel)" };
}

/** A brain's labels; a brain that was removed since (its bees fall back to rules) is shown by its id. */
export function brainInfo(id: string): BrainInfo {
  return BRAIN_INFO[id] ?? { label: id, vendor: "Custom", keyEnv: "(saved in the admin panel)" };
}
export const brainLabel = (id: string): string => brainInfo(id).label;

/** Z.ai's OpenAI-compatible API (international). China: https://open.bigmodel.cn/api/paas/v4 */
export const ZAI_BASE_URL = "https://api.z.ai/api/paas/v4";
export const ZAI_DEFAULT_MODEL = "glm-5.3";

/** The four built-in providers whose model can be selected in Admin. */
export type ModelProvider = BuiltinBrain;

/**
 * How a compatible server is asked for JSON: "schema" = OpenAI's strict json_schema, "object" = JSON mode with the
 * schema in the prompt (the widest support), "prompt" = no response_format at all (servers that reject both).
 */
export type JsonMode = "schema" | "object" | "prompt";

export interface CustomBrain {
  id: string;
  label: string;
  vendor: string;
  baseUrl: string;
  model: string;
  apiKey?: string;
  jsonMode: JsonMode;
}

/**
 * A base URL a key may be sent to: https anywhere, or plain http only to this machine (a local model server such as
 * Ollama or LM Studio). Returns an error message, or null.
 */
export function checkBaseUrl(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return "That is not a URL.";
  }
  if (u.username || u.password) return "Put the key in the key field, not in the URL.";
  if (u.protocol === "https:") return null;
  if (u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]", "host.docker.internal"].includes(u.hostname)) return null;
  return "Use https://… (plain http is only allowed for localhost or host.docker.internal).";
}

export interface BrainCreds {
  openai?: { apiKey: string; model: string; effort?: OpenAiEffort };
  /**
   * An API key, or a sign-in with an Anthropic Console account: `profile` names an `ant auth login` profile (OAuth,
   * refreshed by the SDK) in ANTHROPIC_CONFIG_DIR. Never a claude.ai (Pro/Max) login: those are not for third-party apps.
   */
  claude?: { apiKey?: string; profile?: string; model: string; effort: "low" | "medium" | "high" };
  kimi?: { apiKey: string; model: string; baseUrl: string };
  zai?: { apiKey: string; model: string; baseUrl: string };
  /** Brains the owner added: any OpenAI-compatible chat API. */
  custom?: CustomBrain[];
}

export interface JsonAsk<T> {
  system: string;
  user: string;
  /** Strict JSON schema of the answer (additionalProperties: false everywhere). */
  schema: Record<string, unknown>;
  /** Short name for the schema (OpenAI requires one). */
  name: string;
  /** Final check; the schema alone is not trusted. */
  validate: z.ZodType<T, z.ZodTypeDef, unknown>;
  maxTokens?: number;
  /** How hard to think for this call (Claude): routine upkeep low, rescue councils high. Default: the brain's setting. */
  effort?: "low" | "medium" | "high";
}

export interface JsonAnswer<T> {
  data: T;
  brain: BrainId;
  model: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
}

export class BrainError extends Error {
  constructor(
    readonly brain: BrainId,
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "BrainError";
  }
}

export interface LlmClient {
  readonly brain: BrainId;
  readonly model: string;
  json<T>(ask: JsonAsk<T>): Promise<JsonAnswer<T>>;
}

function parseAndCheck<T>(brain: BrainId, raw: string | undefined, v: z.ZodType<T, z.ZodTypeDef, unknown>): T {
  if (!raw) throw new BrainError(brain, 502, "empty answer");
  let j: unknown;
  try {
    // Some models wrap JSON in a fenced block even in JSON mode.
    j = JSON.parse(raw.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, ""));
  } catch {
    throw new BrainError(brain, 502, "answer is not JSON");
  }
  const r = v.safeParse(j);
  if (!r.success) throw new BrainError(brain, 502, `answer failed validation: ${r.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ").slice(0, 300)}`);
  return r.data;
}

async function httpFail(brain: BrainId, res: Response): Promise<never> {
  let msg = `HTTP ${res.status}`;
  try {
    const j = (await res.json()) as { error?: { message?: string } | string };
    const m = typeof j.error === "string" ? j.error : j.error?.message;
    if (m) msg = m.slice(0, 300);
  } catch {
    /* not JSON */
  }
  throw new BrainError(brain, res.status, msg);
}

type ChatBody = { choices?: Array<{ message?: { content?: string } }>; usage?: { prompt_tokens?: number; completion_tokens?: number }; model?: string };
type ResponsesBody = {
  status?: string;
  incomplete_details?: { reason?: string } | null;
  output?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
  usage?: { input_tokens?: number; output_tokens?: number };
  model?: string;
};

/**
 * How hard a GPT reasoning model thinks (Responses API `reasoning.effort`). "auto" follows each call's own effort
 * (routine upkeep low, studies high); "off" never sends it; the rest fix it for every call. gpt-6-astra accepts
 * low, medium, high, xhigh and max.
 */
export const OPENAI_EFFORTS = ["auto", "off", "low", "medium", "high", "xhigh", "max"] as const;
export type OpenAiEffort = (typeof OPENAI_EFFORTS)[number];

/** Output tokens a reasoning model may spend thinking before it writes the answer, per effort. */
const REASONING_HEADROOM: Record<Exclude<OpenAiEffort, "auto" | "off">, number> = { low: 4_000, medium: 8_000, high: 16_000, xhigh: 32_000, max: 64_000 };
/** Deeper thinking takes longer: the floor of the request timeout per effort. */
const REASONING_TIMEOUT_MS: Record<Exclude<OpenAiEffort, "auto" | "off">, number> = { low: 60_000, medium: 120_000, high: 240_000, xhigh: 420_000, max: 900_000 };
const MAX_OUTPUT_TOKENS = 128_000;
/** Models that answered "reasoning is not supported": asked again without it, and never sent it again. */
const noReasoning = new Set<string>();

/** ChatGPT: OpenAI Responses API with a strict JSON schema, shared by current GPT families (reasoning ones included). */
export class OpenAiBrain implements LlmClient {
  readonly brain: BrainId = "openai";
  constructor(
    private apiKey: string,
    readonly model: string,
    private timeoutMs = 90_000,
    private base = "https://api.openai.com/v1",
    readonly effort: OpenAiEffort = "auto",
  ) {}

  private effortFor(ask: JsonAsk<unknown>): Exclude<OpenAiEffort, "auto" | "off"> | null {
    if (this.effort === "off" || noReasoning.has(this.model)) return null;
    return this.effort === "auto" ? (ask.effort ?? "medium") : this.effort;
  }

  async json<T>(ask: JsonAsk<T>): Promise<JsonAnswer<T>> {
    const t0 = Date.now();
    for (let attempt = 0; ; attempt++) {
      const effort = this.effortFor(ask as JsonAsk<unknown>);
      const answerTokens = ask.maxTokens ?? 4000;
      const res = await fetch(`${this.base}/responses`, {
        method: "POST",
        headers: { authorization: `Bearer ${this.apiKey}`, "content-type": "application/json" },
        signal: AbortSignal.timeout(effort ? Math.max(this.timeoutMs, REASONING_TIMEOUT_MS[effort]) : this.timeoutMs),
        body: JSON.stringify({
          model: this.model,
          instructions: ask.system,
          input: ask.user,
          text: { format: { type: "json_schema", name: ask.name, strict: true, schema: ask.schema } },
          // Reasoning tokens count against max_output_tokens: leave room to think AND to answer.
          max_output_tokens: Math.min(MAX_OUTPUT_TOKENS, answerTokens + (effort ? REASONING_HEADROOM[effort] : 0)),
          ...(effort ? { reasoning: { effort } } : {}),
        }),
      });
      if (!res.ok) {
        const err = await httpFail(this.brain, res).catch((e: BrainError) => e);
        // A model without reasoning (or without this effort level): ask once more without it, and remember.
        if (effort && attempt === 0 && err.status === 400 && /reasoning/i.test(err.message)) {
          noReasoning.add(this.model);
          continue;
        }
        throw err;
      }
      const j = (await res.json()) as ResponsesBody;
      const text = j.output?.flatMap((item) => item.content ?? []).filter((part) => part.type === "output_text").map((part) => part.text ?? "").join("") ?? "";
      if (j.status === "incomplete" && !text) throw new BrainError(this.brain, 502, `the answer was cut off (${j.incomplete_details?.reason ?? "incomplete"}): it spent its output tokens thinking`);
      return {
        data: parseAndCheck(this.brain, text, ask.validate),
        brain: this.brain,
        model: j.model ?? this.model,
        inputTokens: j.usage?.input_tokens ?? 0,
        outputTokens: j.usage?.output_tokens ?? 0,
        latencyMs: Date.now() - t0,
      };
    }
  }
}

/**
 * Any OpenAI-compatible chat API (Kimi, Z.ai GLM, OpenRouter, Together, a local Ollama, ...). JSON mode guarantees JSON,
 * not a schema, so by default the schema goes in the system prompt and the answer is validated (one retry on a bad
 * answer). `jsonMode` "schema" uses OpenAI's strict json_schema instead; "prompt" sends no response_format at all.
 */
export class CompatBrain implements LlmClient {
  constructor(
    readonly brain: BrainId,
    private apiKey: string | undefined,
    readonly model: string,
    private base: string,
    private jsonMode: JsonMode = "object",
    private timeoutMs = 120_000,
    /** Fields that only this vendor knows, over the common ones. */
    private extra: Record<string, unknown> = {},
  ) {}

  async json<T>(ask: JsonAsk<T>): Promise<JsonAnswer<T>> {
    const t0 = Date.now();
    const system = this.jsonMode === "schema" ? ask.system : `${ask.system}\n\nAnswer with ONE JSON object that matches this JSON schema exactly, and nothing else:\n${JSON.stringify(ask.schema)}`;
    const format =
      this.jsonMode === "schema" ? { response_format: { type: "json_schema", json_schema: { name: ask.name, strict: true, schema: ask.schema } } } : this.jsonMode === "object" ? { response_format: { type: "json_object" } } : {};
    let lastErr: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetch(`${this.base.replace(/\/+$/, "")}/chat/completions`, {
        method: "POST",
        headers: { ...(this.apiKey ? { authorization: `Bearer ${this.apiKey}` } : {}), "content-type": "application/json" },
        signal: AbortSignal.timeout(this.timeoutMs),
        body: JSON.stringify({
          model: this.model,
          messages: [
            { role: "system", content: system },
            { role: "user", content: ask.user },
          ],
          ...format,
          max_tokens: ask.maxTokens ?? 4000,
          ...this.extra,
        }),
      });
      if (!res.ok) await httpFail(this.brain, res);
      const j = (await res.json()) as ChatBody;
      try {
        return {
          data: parseAndCheck(this.brain, j.choices?.[0]?.message?.content, ask.validate),
          brain: this.brain,
          model: j.model ?? this.model,
          inputTokens: j.usage?.prompt_tokens ?? 0,
          outputTokens: j.usage?.completion_tokens ?? 0,
          latencyMs: Date.now() - t0,
        };
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr;
  }
}

/** Kimi: Moonshot AI's compatible API. */
export class KimiBrain extends CompatBrain {
  constructor(apiKey: string, model: string, base = "https://api.moonshot.ai/v1", timeoutMs = 120_000) {
    super("kimi", apiKey, model, base, "object", timeoutMs);
  }
}

/** GLM: Z.ai's compatible API (the GLM models). */
export class ZaiBrain extends CompatBrain {
  constructor(apiKey: string, model = ZAI_DEFAULT_MODEL, base = ZAI_BASE_URL, timeoutMs = 180_000) {
    super("zai", apiKey, model, base, "object", timeoutMs);
  }
}

/**
 * Claude: the Anthropic SDK, structured output (output_config.format = json_schema), adaptive thinking, and
 * server-side fallbacks so a refused request is re-run on a fallback model instead of just stopping.
 */
export class ClaudeBrain implements LlmClient {
  readonly brain: BrainId = "claude";
  private client: Anthropic;
  constructor(
    auth: { apiKey?: string; profile?: string },
    readonly model: string,
    private effort: "low" | "medium" | "high" = "medium",
    timeoutMs = 180_000,
  ) {
    this.client = anthropicClient(auth, timeoutMs, 2);
  }

  async json<T>(ask: JsonAsk<T>): Promise<JsonAnswer<T>> {
    const t0 = Date.now();
    let msg;
    try {
      msg = await this.client.beta.messages.create({
        model: this.model,
        max_tokens: ask.maxTokens ?? 16000,
        system: ask.system,
        messages: [{ role: "user", content: ask.user }],
        thinking: { type: "adaptive" },
        output_config: { effort: ask.effort ?? this.effort, format: { type: "json_schema", schema: ask.schema } },
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
      });
    } catch (err) {
      if (err instanceof Anthropic.APIError) throw new BrainError(this.brain, err.status ?? 500, safeError(err).message);
      throw err;
    }
    if (msg.stop_reason === "refusal") throw new BrainError(this.brain, 451, "Claude declined this request");
    if (msg.stop_reason === "max_tokens") throw new BrainError(this.brain, 502, "answer was cut off (max_tokens)");
    const text = msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
    return {
      data: parseAndCheck(this.brain, text, ask.validate),
      brain: this.brain,
      model: msg.model,
      inputTokens: msg.usage.input_tokens,
      outputTokens: msg.usage.output_tokens,
      latencyMs: Date.now() - t0,
    };
  }
}

/** One client per brain that has a key. Brains without a key are simply absent (their bees fall back to rules). */
export function makeClients(c: BrainCreds): Partial<Record<BrainId, LlmClient>> {
  const out: Partial<Record<BrainId, LlmClient>> = {};
  if (c.openai) out.openai = new OpenAiBrain(c.openai.apiKey, c.openai.model, undefined, undefined, c.openai.effort);
  if (c.claude) out.claude = new ClaudeBrain(c.claude, c.claude.model, c.claude.effort);
  if (c.kimi) out.kimi = new KimiBrain(c.kimi.apiKey, c.kimi.model, c.kimi.baseUrl);
  if (c.zai) out.zai = new ZaiBrain(c.zai.apiKey, c.zai.model, c.zai.baseUrl);
  for (const b of c.custom ?? []) {
    registerBrain(b.id, b);
    if (!(RESERVED_BRAIN_IDS as readonly string[]).includes(b.id)) out[b.id] = new CompatBrain(b.id, b.apiKey, b.model, b.baseUrl, b.jsonMode);
  }
  return out;
}

// ---------- key checks (Setup page and `pnpm lab keys`) ----------

/**
 * An Anthropic client from a key or a login profile. With a profile, a stray ANTHROPIC_API_KEY in the environment
 * (compose passes "" for unset variables) must not shadow it, so the key is pinned to null.
 */
function anthropicClient(auth: { apiKey?: string; profile?: string }, timeout: number, maxRetries: number): Anthropic {
  return auth.apiKey ? new Anthropic({ apiKey: auth.apiKey, timeout, maxRetries }) : new Anthropic({ profile: auth.profile ?? ANTHROPIC_PROFILE, apiKey: null, authToken: null, timeout, maxRetries });
}

/** The `ant auth login` profile beebots signs in with (`ant --profile beebots auth login --no-browser`). */
export const ANTHROPIC_PROFILE = "beebots";

/** Where the Anthropic CLI and SDK keep profiles: ANTHROPIC_CONFIG_DIR, else the platform default. */
export function anthropicConfigDir(env: NodeJS.ProcessEnv = process.env): string {
  const dir = env.ANTHROPIC_CONFIG_DIR?.trim();
  if (dir) return dir;
  if (process.platform === "win32" && env.APPDATA) return join(env.APPDATA, "Anthropic");
  return join(env.XDG_CONFIG_HOME?.trim() || join(homedir(), ".config"), "anthropic");
}

/**
 * The command that signs Claude in: inside the Docker install it runs in the engine container (no browser there, so
 * `--no-browser` prints a link and takes the code back); on a machine with a browser, plain `ant auth login`.
 */
export function anthropicLoginCommand(profile = ANTHROPIC_PROFILE): string {
  return existsSync("/.dockerenv") ? `docker compose exec engine ant --profile ${profile} auth login --no-browser` : `ant --profile ${profile} auth login`;
}

/** True when `ant auth login` has written this profile (its config and credentials files exist). */
export function hasAnthropicLogin(profile = ANTHROPIC_PROFILE, env: NodeJS.ProcessEnv = process.env): boolean {
  const dir = anthropicConfigDir(env);
  return existsSync(join(dir, "configs", `${profile}.json`)) && existsSync(join(dir, "credentials", `${profile}.json`));
}

/** Lists one model: proves an Anthropic key (or login) works without spending tokens. Returns an error message or null. */
export async function checkClaudeKey(auth: string | { apiKey?: string; profile?: string }, timeoutMs = 10_000): Promise<string | null> {
  const a = typeof auth === "string" ? { apiKey: auth } : auth;
  if (!a.apiKey && !hasAnthropicLogin(a.profile)) return `No Anthropic login yet. Run: ant --profile ${a.profile ?? ANTHROPIC_PROFILE} auth login --no-browser`;
  try {
    await anthropicClient(a, timeoutMs, 0).models.list({ limit: 1 });
    return null;
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
      return a.apiKey ? "Anthropic rejected that key. Copy it again from console.anthropic.com." : "Anthropic rejected the login. Sign in again with ant auth login.";
    }
    const e = safeError(err);
    return `Could not reach Anthropic (${e.code}: ${e.message})`;
  }
}

/** Lists models on Moonshot's API: proves a Kimi key works. Returns an error message or null. */
export async function checkKimiKey(apiKey: string, baseUrl = "https://api.moonshot.ai/v1", timeoutMs = 10_000): Promise<string | null> {
  try {
    const res = await fetch(`${baseUrl.replace(/\/+$/, "")}/models`, { headers: { authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(timeoutMs) });
    if (res.status === 401 || res.status === 403) return "Moonshot rejected that key. Copy it again from platform.moonshot.ai.";
    if (!res.ok) return `Moonshot answered HTTP ${res.status}`;
    return null;
  } catch (err) {
    const e = safeError(err);
    return `Could not reach Moonshot (${e.code}: ${e.message})`;
  }
}

/**
 * One tiny chat call to an OpenAI-compatible API: proves the address, the key and the model name work together
 * (Z.ai and most custom servers have no cheap "list models" call to lean on). Returns an error message or null.
 */
export async function checkCompatKey(baseUrl: string, apiKey: string | undefined, model: string, vendor = "The server", timeoutMs = 20_000): Promise<string | null> {
  const bad = checkBaseUrl(baseUrl);
  if (bad) return bad;
  try {
    const res = await fetch(`${baseUrl.replace(/\/+$/, "")}/chat/completions`, {
      method: "POST",
      headers: { ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}), "content-type": "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({ model, messages: [{ role: "user", content: "Reply with the word ok." }], max_tokens: 8 }),
    });
    if (res.status === 401 || res.status === 403) return `${vendor} rejected that key.`;
    if (res.status === 404) return `${vendor} does not know that address or model ("${model}"). Check the base URL and the model name.`;
    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try {
        const j = (await res.json()) as { error?: { message?: string } | string };
        const m = typeof j.error === "string" ? j.error : j.error?.message;
        if (m) msg += `: ${m.slice(0, 200)}`;
      } catch {
        /* not JSON */
      }
      return `${vendor} answered ${msg}`;
    }
    return null;
  } catch (err) {
    const e = safeError(err);
    return `Could not reach ${vendor} (${e.code}: ${e.message})`;
  }
}

type ModelsResponse = { data?: Array<{ id?: string }>; models?: Array<{ id?: string; slug?: string }> };

/** Keep models that can plausibly act as a text brain; image/audio/embedding products cannot answer its JSON prompts. */
export function brainModelIds(provider: ModelProvider, ids: string[]): string[] {
  const unique = [...new Set(ids.map((id) => id.trim()).filter(Boolean))];
  const excluded = /(?:embedding|moderation|image|video|audio|realtime|gpt-live|transcri|speech|whisper|tts|rerank|cogview|search(?:-api|-preview)|instruct)/i;
  return unique
    .filter((id) => {
      if (excluded.test(id)) return false;
      if (provider === "openai") return /^gpt-/i.test(id);
      if (provider === "claude") return /^claude-/i.test(id);
      if (provider === "kimi") return /^(kimi|moonshot)/i.test(id);
      return /^glm-/i.test(id);
    })
    .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
}

async function compatibleModelIds(baseUrl: string, apiKey: string, provider: ModelProvider, timeoutMs: number): Promise<string[]> {
  const res = await fetch(`${baseUrl.replace(/\/+$/, "")}/models`, {
    headers: { authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (res.status === 401 || res.status === 403) throw new Error(`${brainInfo(provider).vendor} rejected its configured key.`);
  if (!res.ok) throw new Error(`${brainInfo(provider).vendor} model catalog answered HTTP ${res.status}.`);
  const body = (await res.json()) as ModelsResponse;
  return brainModelIds(provider, [...(body.data ?? []).map((m) => m.id ?? ""), ...(body.models ?? []).map((m) => m.id ?? m.slug ?? "")]);
}

/** Lists the text-brain models visible to the owner's configured account. No token-generating call is made. */
export async function listBrainModels(provider: ModelProvider, creds: BrainCreds, timeoutMs = 15_000): Promise<string[]> {
  if (provider === "openai") {
    if (!creds.openai) throw new Error("Add an OpenAI API key first.");
    return compatibleModelIds("https://api.openai.com/v1", creds.openai.apiKey, provider, timeoutMs);
  }
  if (provider === "claude") {
    if (!creds.claude) throw new Error("Add an Anthropic API key or Console sign-in first.");
    const ids: string[] = [];
    for await (const model of anthropicClient(creds.claude, timeoutMs, 0).models.list({ limit: 100 })) ids.push(model.id);
    return brainModelIds(provider, ids);
  }
  const c = provider === "kimi" ? creds.kimi : creds.zai;
  if (!c) throw new Error(`Add a ${brainInfo(provider).vendor} API key first.`);
  return compatibleModelIds(c.baseUrl, c.apiKey, provider, timeoutMs);
}

/** A saved model must exist in the catalog returned for this exact account. */
export async function checkBrainModel(provider: ModelProvider, creds: BrainCreds, model: string, timeoutMs = 15_000): Promise<string | null> {
  try {
    const ids = await listBrainModels(provider, creds, timeoutMs);
    if (!ids.includes(model)) return `${brainInfo(provider).vendor} does not list “${model}” as an available text model for this account. Refresh the list and choose one it returned.`;
    const client: LlmClient | null =
      // The check thinks briefly: a reasoning model needs room to think before its tiny answer, and time to do it.
      provider === "openai" && creds.openai ? new OpenAiBrain(creds.openai.apiKey, model, Math.max(timeoutMs, 60_000), undefined, creds.openai.effort === "off" ? "off" : "low") :
      provider === "claude" && creds.claude ? new ClaudeBrain(creds.claude, model, "low", timeoutMs) :
      provider === "kimi" && creds.kimi ? new KimiBrain(creds.kimi.apiKey, model, creds.kimi.baseUrl, timeoutMs) :
      provider === "zai" && creds.zai ? new ZaiBrain(creds.zai.apiKey, model, creds.zai.baseUrl, timeoutMs) : null;
    if (!client) return `No ${brainInfo(provider).vendor} credential is configured.`;
    const Answer = z.object({ ok: z.literal(true) });
    await client.json({
      system: "This is a model compatibility check. Return the requested JSON only.",
      user: "Confirm compatibility.",
      name: "brain_model_check",
      schema: { type: "object", additionalProperties: false, required: ["ok"], properties: { ok: { type: "boolean", const: true } } },
      validate: Answer,
      maxTokens: 128,
      effort: "low",
    });
    return null;
  } catch (err) {
    return `Model compatibility check failed: ${safeError(err).message}`;
  }
}
