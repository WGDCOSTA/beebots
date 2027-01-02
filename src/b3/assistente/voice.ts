import type { ServerResponse } from "node:http";
import { Readable } from "node:stream";
import { z } from "zod";
import { send } from "../../gate.js";
import type { Kind, NewsKey } from "../news/finnhub.js";
import type { AssistantStore } from "./store.js";

export const ELEVENLABS_KEY: Kind = {
  file: "elevenlabs.json",
  looks: /^(?:sk_[A-Za-z0-9]{20,200}|[A-Za-z0-9]{24,200})$/,
};

export const VOICE_MODELS = ["eleven_flash_v2_5", "eleven_multilingual_v2"] as const;
export type VoiceModel = (typeof VOICE_MODELS)[number];

export const PORTUGUESE_VOICES = [
  { id: "21m00Tcm4TlvDq8ikWAM", label: "Rachel (clara)" },
  { id: "EXAVITQu4vr4xnSDxMaL", label: "Sarah (suave)" },
  { id: "TX3LPaxmHKxFdv7VOQHJ", label: "Liam (firme)" },
  { id: "pNInz6obpgDQGcFmaJgB", label: "Adam (grave)" },
  { id: "XrExE9yKIg1WjnnlVkGX", label: "Matilda (natural)" },
] as const;

export const SpeakRequestSchema = z.object({
  text: z.string().trim().min(1, "Texto vazio.").max(2000, "Texto muito longo para fala (máximo 2000 caracteres)."),
  voiceId: z.string().trim().regex(/^[A-Za-z0-9]{10,40}$/, "Voz inválida.").default(PORTUGUESE_VOICES[0].id),
  speed: z.number().min(0.7).max(1.2).default(1.0),
  model: z.enum(VOICE_MODELS).default("eleven_flash_v2_5"),
});

export interface VoiceDeps {
  key: NewsKey;
  store: AssistantStore;
  dailyUsdCap?: number;
  now?: () => number;
  fetchFn?: typeof fetch;
}

const DEFAULT_VOICE_USD_CAP = 1.0;
const MAX_AUDIO_BYTES = 4 * 1024 * 1024;
const TIMEOUT_MS = 20_000;

export class VoiceService {
  private errorMsg: string | null = null;

  constructor(private d: VoiceDeps) {}

  private now = () => (this.d.now ? this.d.now() : Date.now());
  private fetch = (url: string | URL | Request, init?: RequestInit) => (this.d.fetchFn ?? fetch)(url, init);

  state() {
    const now = this.now();
    const usage = this.d.store.usageToday(now, "voice");
    return {
      configured: this.d.key.get() !== null,
      error: this.errorMsg,
      dailyUsdCap: this.d.dailyUsdCap ?? DEFAULT_VOICE_USD_CAP,
      spentTodayUsd: Number(usage.usd.toFixed(4)),
      callsToday: usage.calls,
      voices: PORTUGUESE_VOICES,
      models: VOICE_MODELS,
    };
  }

  /** Accepts keys restricted to voice-only permissions (TTS/STT) while rejecting clearly invalid keys. */
  async recheck(): Promise<void> {
    const apiKey = this.d.key.get();
    if (!apiKey) {
      this.errorMsg = null;
      return;
    }
    try {
      const r = await this.fetch("https://api.elevenlabs.io/v1/voices", {
        headers: { "xi-api-key": apiKey },
        signal: AbortSignal.timeout(10_000),
      });
      if (r.ok) {
        this.errorMsg = null;
        return;
      }
      const body = await r.text().catch(() => "");
      if ((r.status === 401 || r.status === 403) && /missing_permissions|permission/i.test(body)) {
        // Key is valid, just scoped narrowly to TTS/STT — allowed by design.
        this.errorMsg = null;
        return;
      }
      if (r.status === 401 || r.status === 403) {
        this.errorMsg = "A ElevenLabs recusou a chave. Confira e cole de novo.";
      } else {
        this.errorMsg = `A ElevenLabs respondeu erro ${r.status}.`;
      }
    } catch {
      this.errorMsg = "Não foi possível falar com a ElevenLabs agora.";
    }
  }

  async synthesizeStream(raw: unknown, res: ServerResponse): Promise<void> {
    const parsed = SpeakRequestSchema.parse(raw);
    const apiKey = this.d.key.get();
    if (!apiKey) {
      send(res, 503, { error: "Chave da ElevenLabs não configurada na aba Dados." });
      return;
    }
    const now = this.now();
    const cap = this.d.dailyUsdCap ?? DEFAULT_VOICE_USD_CAP;
    const spent = this.d.store.usageToday(now, "voice").usd;
    if (spent >= cap) {
      send(res, 429, { error: `Limite diário de gasto de voz atingido (US$ ${spent.toFixed(2)} de US$ ${cap.toFixed(2)}).` });
      return;
    }

    const estUsd = parsed.text.length * (parsed.model === "eleven_flash_v2_5" ? 0.00015 : 0.0003);
    try {
      const upstream = await this.fetch(
        `https://api.elevenlabs.io/v1/text-to-speech/${parsed.voiceId}/stream?output_format=mp3_44100_128`,
        {
          method: "POST",
          headers: {
            "xi-api-key": apiKey,
            "content-type": "application/json",
            accept: "audio/mpeg",
          },
          body: JSON.stringify({
            text: parsed.text,
            model_id: parsed.model,
            voice_settings: { stability: 0.5, similarity_boost: 0.75, speed: parsed.speed },
          }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        },
      );
      if (!upstream.ok || !upstream.body) {
        const msg = upstream.status === 401 || upstream.status === 403 ? "Chave da ElevenLabs recusada." : `ElevenLabs indisponível (${upstream.status}).`;
        this.errorMsg = msg;
        send(res, 502, { error: msg });
        return;
      }
      this.errorMsg = null;
      this.d.store.addUsage(now, "voice", estUsd);
      res.writeHead(200, { "content-type": "audio/mpeg", "cache-control": "no-store" });
      Readable.fromWeb(upstream.body as never).pipe(res);
    } catch {
      this.errorMsg = "Falha ao gerar áudio na ElevenLabs.";
      if (!res.headersSent) send(res, 502, { error: this.errorMsg });
    }
  }

  async transcribe(audio: Buffer, mimeType = "audio/webm"): Promise<{ text: string; usd: number }> {
    if (!audio.length || audio.length > MAX_AUDIO_BYTES) {
      throw new Error("Áudio vazio ou acima do limite de 4 MB.");
    }
    const apiKey = this.d.key.get();
    if (!apiKey) {
      throw new Error("Chave da ElevenLabs não configurada na aba Dados.");
    }
    const now = this.now();
    const cap = this.d.dailyUsdCap ?? DEFAULT_VOICE_USD_CAP;
    const spent = this.d.store.usageToday(now, "voice").usd;
    if (spent >= cap) {
      throw new Error(`Limite diário de gasto de voz atingido (US$ ${spent.toFixed(2)} de US$ ${cap.toFixed(2)}).`);
    }

    const form = new FormData();
    form.append("model_id", "scribe_v2");
    form.append("language_code", "por");
    form.append("file", new Blob([new Uint8Array(audio)], { type: mimeType }), "fala.webm");

    const upstream = await this.fetch("https://api.elevenlabs.io/v1/speech-to-text", {
      method: "POST",
      headers: { "xi-api-key": apiKey },
      body: form,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!upstream.ok) {
      const msg = upstream.status === 401 || upstream.status === 403 ? "Chave da ElevenLabs recusada." : `ElevenLabs Scribe indisponível (${upstream.status}).`;
      this.errorMsg = msg;
      throw new Error(msg);
    }
    const data = (await upstream.json()) as { text?: string };
    const text = (data.text ?? "").trim();
    const usd = 0.005;
    this.errorMsg = null;
    this.d.store.addUsage(now, "voice", usd);
    return { text, usd };
  }
}
