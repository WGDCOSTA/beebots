## graphify

A map of the code, kept in `graphify-out/` on each machine and never committed. It reads the code locally: no AI, no cost.

- **First time:** `uv tool install graphifyy==0.9.139` (two y's), then `graphify update .` in this folder, about 15 seconds.
- **After changing code:** `graphify update .`.
- **When `graphify-out/graph.json` exists, ask it before searching the code:** `graphify def NAME`, `graphify callers NAME`, `graphify callees NAME`, `graphify chain FROM TO`, `graphify importers FILE`, `graphify tests NAME`, `graphify outline FILE`.
- **For a broad question:** `graphify query "<question>"`, `graphify explain "<concept>"`. Queries match words in the code, which is in English.
- The map helps to find things. Read the code itself before changing it or stating what it does.
- Documents and images need an AI key and are left out: run only `graphify update .` unless the owner asks for more.
