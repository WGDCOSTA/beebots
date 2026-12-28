/* A tiny library with the same exported names and data layouts we expect from ProfitDLL, to test the ctypes side. */
#include <stdint.h>
#include <stdlib.h>
#include <wchar.h>
typedef struct { uint16_t y, m, dow, d, h, mi, s, ms; } SysTime;
typedef struct { uint8_t version; SysTime date; uint32_t number; double price; int64_t qty; double volume; int32_t buy, sell; uint8_t type; } Trade;
typedef struct { uint8_t version; const wchar_t *ticker, *exchange; uint8_t feed; } Asset;
typedef struct { const wchar_t *ticker, *exchange; int32_t feed; } AssetOld;
typedef struct { uint8_t version; double price; int64_t count, qty; uint32_t flags; } Group;
typedef void (*StateCb)(int32_t, int32_t);
typedef void (*TradeCb)(Asset, size_t, uint32_t);
typedef void (*ProgressCb)(AssetOld, int32_t);
typedef void (*DailyCb)(AssetOld, const wchar_t *, double, double, double, double, double, double, double, double, double, double, int32_t, int32_t, int32_t, int32_t, int32_t, int32_t, int32_t);
static StateCb state; static TradeCb trade, hist; static ProgressCb progress; static DailyCb daily;
static const Trade T = {0, {2026, 12, 1, 28, 12, 34, 56, 789}, 77, 160005.0, 3, 9.5, 85, 8, 2};
int32_t DLLInitializeMarketLogin(const wchar_t *k, const wchar_t *u, const wchar_t *p, StateCb s, void *a, DailyCb d, void *b, void *c, void *e, ProgressCb pr, void *f) {
  if (wcscmp(k, L"chave") || wcscmp(u, L"usuário") || wcscmp(p, L"segredo") || a || b || c || e || f) return -1;
  state = s; daily = d; progress = pr; state(0, 0); state(2, 4); state(3, 0); return 0;
}
int32_t DLLFinalize(void) { return 0; }
int32_t SetTradeCallbackV2(TradeCb c) { trade = c; return 0; }
int32_t SetHistoryTradeCallbackV2(TradeCb c) { hist = c; return 0; }
int32_t SubscribeTicker(const wchar_t *t, const wchar_t *e) {
  AssetOld o = {t, e, 0}; Asset a = {0, t, e, 0};
  daily(o, L"28/12/2026 12:34:56.000", 1, 2, 3, 4, 5, 6, 170000, 150000, 9, 10, 11, 12, 13, 14, 15, 16, 17);
  trade(a, (size_t)&T, 1); return 0;
}
int32_t SubscribePriceDepth(const Asset *a) { return wcscmp(a->ticker, L"WING27") ? -1 : 0; }
int32_t TranslateTrade(size_t p, Trade *out) { *out = *(const Trade *)p; return 0; }
int32_t GetHistoryTrades(const wchar_t *t, const wchar_t *e, const wchar_t *from, const wchar_t *to) {
  Asset a = {0, t, e, 0}; AssetOld o = {t, e, 0};
  if (wcscmp(from, L"28/12/2026 09:00:00")) return (int32_t)0x8000002E;
  hist(a, (size_t)&T, 2); progress(o, 100); return 0;
}
int32_t GetPriceGroup(const Asset *a, uint8_t side, int32_t pos, Group *g) {
  if (side == 1) return -1;
  if (!wcscmp(a->ticker, L"WDOF27")) {
    if (pos > 2) return -1;
    g->price = 5500 - pos * 0.5; g->count = pos + 1; g->qty = 5; g->flags = 0; return 0;
  }
  g->price = 160000; g->count = 1; g->qty = 5; g->flags = 1; return pos;
}
