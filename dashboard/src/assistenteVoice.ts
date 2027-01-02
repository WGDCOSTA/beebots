import { useCallback, useEffect, useRef, useState } from "react";

export type SttMode = "browser" | "scribe";

export interface VoicePrefs {
  textOnly: boolean;
  voiceId: string;
  speed: number;
  volume: number;
  stt: SttMode;
}

const PREFS_KEY = "b3-assistente-voice";

export function loadVoicePrefs(): VoicePrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<VoicePrefs>;
      return {
        textOnly: Boolean(p.textOnly),
        voiceId: typeof p.voiceId === "string" && p.voiceId ? p.voiceId : "21m00Tcm4TlvDq8ikWAM",
        speed: typeof p.speed === "number" ? Math.min(1.2, Math.max(0.7, p.speed)) : 1.0,
        volume: typeof p.volume === "number" ? Math.min(1, Math.max(0, p.volume)) : 0.9,
        stt: p.stt === "scribe" ? "scribe" : "browser",
      };
    }
  } catch {
    /* ignore */
  }
  return { textOnly: false, voiceId: "21m00Tcm4TlvDq8ikWAM", speed: 1.0, volume: 0.9, stt: "browser" };
}

export function useAssistenteVoice() {
  const [prefs, setPrefs] = useState<VoicePrefs>(loadVoicePrefs);
  const [speaking, setSpeaking] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const urlRef = useRef<string | null>(null);
  const recRef = useRef<{ stop: () => void } | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      /* ignore */
    }
  }, [prefs]);

  const stopSpeaking = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = "";
      audioRef.current = null;
    }
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }
    setSpeaking(false);
  }, []);

  const speak = useCallback(
    async (text: string) => {
      if (prefs.textOnly || !text.trim()) return;
      stopSpeaking();
      setVoiceError(null);
      try {
        const r = await fetch("/b3/assistente/voz/falar", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ text: text.slice(0, 2000), voiceId: prefs.voiceId, speed: prefs.speed, model: "eleven_flash_v2_5" }),
        });
        if (!r.ok) {
          const err = (await r.json().catch(() => null)) as { error?: string } | null;
          setVoiceError(err?.error ?? "Voz indisponível; seguindo em texto.");
          return;
        }
        const blob = await r.blob();
        const url = URL.createObjectURL(blob);
        urlRef.current = url;
        const audio = new Audio(url);
        audio.volume = prefs.volume;
        audioRef.current = audio;
        setSpeaking(true);
        audio.onended = stopSpeaking;
        audio.onerror = stopSpeaking;
        await audio.play();
      } catch {
        stopSpeaking();
        setVoiceError("Não foi possível reproduzir o áudio.");
      }
    },
    [prefs.textOnly, prefs.voiceId, prefs.speed, prefs.volume, stopSpeaking],
  );

  const startListening = useCallback(
    async (onTranscript: (text: string) => void) => {
      // Barge-in: if assistant is speaking, stop immediately when user starts speaking.
      stopSpeaking();
      setVoiceError(null);
      setListening(true);

      if (prefs.stt === "browser") {
        const SR = (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown }).SpeechRecognition
          ?? (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;
        if (!SR) {
          setListening(false);
          setVoiceError("Este navegador não suporta transcrição nativa. Use ElevenLabs Scribe ou digite.");
          return;
        }
        const rec = new SR() as { lang: string; interimResults: boolean; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onerror: () => void; onend: () => void; start: () => void; stop: () => void };
        rec.lang = "pt-BR";
        rec.interimResults = false;
        rec.onresult = (e) => {
          const text = e.results[0]?.[0]?.transcript?.trim();
          if (text) onTranscript(text);
        };
        rec.onerror = () => setListening(false);
        rec.onend = () => setListening(false);
        recRef.current = rec;
        rec.start();
        return;
      }

      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
        setListening(false);
        setVoiceError("Microfone indisponível neste navegador.");
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mr = new MediaRecorder(stream);
        const chunks: BlobPart[] = [];
        mr.ondataavailable = (e) => {
          if (e.data.size > 0) chunks.push(e.data);
        };
        mr.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          setListening(false);
          const blob = new Blob(chunks, { type: mr.mimeType || "audio/webm" });
          if (!blob.size) return;
          try {
            const r = await fetch("/b3/assistente/voz/ouvir", { method: "POST", headers: { "content-type": blob.type }, body: blob });
            const data = (await r.json()) as { text?: string; error?: string };
            if (!r.ok) {
              setVoiceError(data.error ?? "Falha na transcrição Scribe.");
              return;
            }
            if (data.text) onTranscript(data.text);
          } catch {
            setVoiceError("Falha ao enviar áudio para transcrição.");
          }
        };
        recRef.current = { stop: () => mr.state !== "inactive" && mr.stop() };
        mr.start();
      } catch {
        setListening(false);
        setVoiceError("Permissão de microfone negada.");
      }
    },
    [prefs.stt, stopSpeaking],
  );

  const stopListening = useCallback(() => {
    recRef.current?.stop();
    recRef.current = null;
    setListening(false);
  }, []);

  useEffect(() => () => { stopSpeaking(); stopListening(); }, [stopSpeaking, stopListening]);

  return { prefs, setPrefs, speaking, listening, voiceError, speak, stopSpeaking, startListening, stopListening };
}
