// What the tabs of #/b3 share: the owner's sign-in and the header.
import { useState, type FormEvent, type ReactNode } from "react";

export function Login({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/b3/login", { method: "POST", headers: { "x-owner-password": encodeURIComponent(password) } });
      if (r.status === 204) return onDone();
      setError(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? "Não foi possível entrar.");
    } catch {
      setError("Sem conexão com o Beebots B3.");
    }
    setBusy(false);
  };

  return (
    <form className="b3-login" onSubmit={submit}>
      <h1>Beebots B3</h1>
      <label htmlFor="b3-pw">Senha desta tela</label>
      <input id="b3-pw" type="password" autoComplete="current-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
      <button type="submit" disabled={busy || !password}>
        Entrar
      </button>
      {error && (
        <p className="b3-error" role="alert">
          {error}
        </p>
      )}
      <p className="b3-muted">É a senha criada na instalação, não a da Clear.</p>
    </form>
  );
}

export function Head({ tab, onLeft, children }: { tab: "dados" | "diario"; onLeft?: () => void; children?: ReactNode }) {
  const logout = async () => {
    await fetch("/b3/logout", { method: "POST" }).catch(() => null);
    onLeft?.();
  };
  return (
    <header className="b3-head">
      <h1>Beebots B3</h1>
      <nav className="b3-tabs" aria-label="Telas">
        <a href="#/b3" aria-current={tab === "dados" ? "page" : undefined}>
          Dados
        </a>
        <a href="#/b3/diario" aria-current={tab === "diario" ? "page" : undefined}>
          Diário
        </a>
      </nav>
      {children}
      {onLeft && (
        <button type="button" onClick={() => void logout()}>
          Sair
        </button>
      )}
    </header>
  );
}
