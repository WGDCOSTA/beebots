// The public prices of OKX, which need no account: the only thing the B3 engine asks of the internet by itself.
const OKX = "https://www.okx.com/api/v5/market";
const TIMEOUT_MS = 10_000;

export async function askOkx<T>(get: typeof fetch, path: string): Promise<T[]> {
  const r = await get(`${OKX}/${path}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!r.ok) throw new Error(`a OKX respondeu ${r.status}`);
  const { code, data } = (await r.json()) as { code?: string; data?: T[] };
  if (code !== "0" || !Array.isArray(data)) throw new Error(`a OKX recusou o pedido (${code})`);
  return data;
}
