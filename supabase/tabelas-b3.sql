-- Tabelas do Beebots B3 no Supabase. Cole tudo no SQL Editor do projeto e aperte Run.
-- Pode rodar de novo quando o programa pedir: só acrescenta o que falta, não apaga nada.
-- Feito por src/b3/cloud-tables.ts (pnpm b3:cli nuvem-tabelas). Não mude à mão.
begin;

create table if not exists public.beebots_tabelas (one boolean primary key default true check (one), id uuid not null default gen_random_uuid(), version text not null);

create table if not exists public."b3_instruments" ("symbol" text not null, "root" text, "kind" text, "point_value" double precision, "tick_size" double precision, "lot" double precision, "expires_at" bigint, "limit_low" double precision, "limit_high" double precision, "updated_ts" bigint, primary key ("symbol"));
alter table public."b3_instruments" add column if not exists "root" text;
alter table public."b3_instruments" add column if not exists "kind" text;
alter table public."b3_instruments" add column if not exists "point_value" double precision;
alter table public."b3_instruments" add column if not exists "tick_size" double precision;
alter table public."b3_instruments" add column if not exists "lot" double precision;
alter table public."b3_instruments" add column if not exists "expires_at" bigint;
alter table public."b3_instruments" add column if not exists "limit_low" double precision;
alter table public."b3_instruments" add column if not exists "limit_high" double precision;
alter table public."b3_instruments" add column if not exists "updated_ts" bigint;

create table if not exists public."b3_active_contracts" ("session_date" text not null, "root" text not null, "symbol" text, primary key ("session_date", "root"));
alter table public."b3_active_contracts" add column if not exists "symbol" text;

create table if not exists public."b3_bars_m1" ("symbol" text not null, "ts" bigint not null, "o" double precision, "h" double precision, "l" double precision, "c" double precision, "vol" double precision, "trades" bigint, primary key ("symbol", "ts"));
alter table public."b3_bars_m1" add column if not exists "o" double precision;
alter table public."b3_bars_m1" add column if not exists "h" double precision;
alter table public."b3_bars_m1" add column if not exists "l" double precision;
alter table public."b3_bars_m1" add column if not exists "c" double precision;
alter table public."b3_bars_m1" add column if not exists "vol" double precision;
alter table public."b3_bars_m1" add column if not exists "trades" bigint;

create table if not exists public."b3_readings" ("asset" text not null, "rules" bigint not null, "at" bigint not null, "id" text not null, "side" bigint not null, "date" text, "symbol" text, "price" double precision, "text" text, "after1" double precision, "after5" double precision, "after15" double precision, "after30" double precision, primary key ("asset", "rules", "at", "id", "side"));
alter table public."b3_readings" add column if not exists "date" text;
alter table public."b3_readings" add column if not exists "symbol" text;
alter table public."b3_readings" add column if not exists "price" double precision;
alter table public."b3_readings" add column if not exists "text" text;
alter table public."b3_readings" add column if not exists "after1" double precision;
alter table public."b3_readings" add column if not exists "after5" double precision;
alter table public."b3_readings" add column if not exists "after15" double precision;
alter table public."b3_readings" add column if not exists "after30" double precision;

create table if not exists public."sinais_days" ("version" bigint not null, "asset" text not null, "date" text not null, "written" text, "body" jsonb, primary key ("version", "asset", "date"));
alter table public."sinais_days" add column if not exists "written" text;
alter table public."sinais_days" add column if not exists "body" jsonb;

create table if not exists public."sinais_corrections" ("version" bigint not null, "asset" text not null, "date" text not null, "noted" text not null, "was" jsonb, "now" jsonb, primary key ("version", "asset", "date", "noted"));
alter table public."sinais_corrections" add column if not exists "was" jsonb;
alter table public."sinais_corrections" add column if not exists "now" jsonb;

create table if not exists public."sinais_draws" ("version" bigint not null, "asset" text not null, "date" text not null, "body" jsonb, primary key ("version", "asset", "date"));
alter table public."sinais_draws" add column if not exists "body" jsonb;

create table if not exists public."sinais_live_signals" ("version" bigint not null, "asset" text not null, "date" text not null, "method" text not null, "signal_at" bigint not null, "body" jsonb, primary key ("version", "asset", "date", "method", "signal_at"));
alter table public."sinais_live_signals" add column if not exists "body" jsonb;

create table if not exists public."sinais_live_results" ("version" bigint not null, "asset" text not null, "date" text not null, "method" text not null, "signal_at" bigint not null, "body" jsonb, primary key ("version", "asset", "date", "method", "signal_at"));
alter table public."sinais_live_results" add column if not exists "body" jsonb;

create table if not exists public."sinais_live_closes" ("version" bigint not null, "asset" text not null, "date" text not null, "end_at" bigint not null, "delay_ms" bigint, primary key ("version", "asset", "date", "end_at"));
alter table public."sinais_live_closes" add column if not exists "delay_ms" bigint;

create table if not exists public."sinais_agent_decisions" ("version" bigint not null, "asset" text not null, "date" text not null, "method" text not null, "signal_at" bigint not null, "body" jsonb, primary key ("version", "asset", "date", "method", "signal_at"));
alter table public."sinais_agent_decisions" add column if not exists "body" jsonb;

create table if not exists public."sinais_agent_retired" ("version" bigint not null, "method" text not null, "date" text, "fall" double precision, primary key ("version", "method"));
alter table public."sinais_agent_retired" add column if not exists "date" text;
alter table public."sinais_agent_retired" add column if not exists "fall" double precision;

create table if not exists public."sinais_learn_ideas" ("version" bigint not null, "id" text not null, "written" text, "body" jsonb, primary key ("version", "id"));
alter table public."sinais_learn_ideas" add column if not exists "written" text;
alter table public."sinais_learn_ideas" add column if not exists "body" jsonb;

create table if not exists public."sinais_learn_events" ("version" bigint not null, "id" text not null, "what" text not null, "written" text, "body" jsonb, primary key ("version", "id", "what"));
alter table public."sinais_learn_events" add column if not exists "written" text;
alter table public."sinais_learn_events" add column if not exists "body" jsonb;

create table if not exists public."sinais_learn_days" ("version" bigint not null, "id" text not null, "date" text not null, "written" text, "body" jsonb, primary key ("version", "id", "date"));
alter table public."sinais_learn_days" add column if not exists "written" text;
alter table public."sinais_learn_days" add column if not exists "body" jsonb;

create table if not exists public."sinais_learn_weeks" ("version" bigint not null, "week" text not null, "written" text, primary key ("version", "week"));
alter table public."sinais_learn_weeks" add column if not exists "written" text;

create table if not exists public."oficina_live_signals" ("version" bigint not null, "asset" text not null, "date" text not null, "method" text not null, "signal_at" bigint not null, "body" jsonb, primary key ("version", "asset", "date", "method", "signal_at"));
alter table public."oficina_live_signals" add column if not exists "body" jsonb;

create table if not exists public."oficina_live_results" ("version" bigint not null, "asset" text not null, "date" text not null, "method" text not null, "signal_at" bigint not null, "body" jsonb, primary key ("version", "asset", "date", "method", "signal_at"));
alter table public."oficina_live_results" add column if not exists "body" jsonb;

create table if not exists public."oficina_live_closes" ("version" bigint not null, "asset" text not null, "date" text not null, "end_at" bigint not null, "delay_ms" bigint, primary key ("version", "asset", "date", "end_at"));
alter table public."oficina_live_closes" add column if not exists "delay_ms" bigint;

create table if not exists public."oficina_agent_decisions" ("version" bigint not null, "asset" text not null, "date" text not null, "method" text not null, "signal_at" bigint not null, "body" jsonb, primary key ("version", "asset", "date", "method", "signal_at"));
alter table public."oficina_agent_decisions" add column if not exists "body" jsonb;

create table if not exists public."oficina_agent_retired" ("version" bigint not null, "method" text not null, "date" text, "fall" double precision, primary key ("version", "method"));
alter table public."oficina_agent_retired" add column if not exists "date" text;
alter table public."oficina_agent_retired" add column if not exists "fall" double precision;

create table if not exists public."oficina_strategies" ("n" bigint not null, "root" bigint, "version" bigint, "recipe" jsonb, "created_at" bigint, "archived_at" bigint, "follow_from" text, "follow_until" text, primary key ("n"));
alter table public."oficina_strategies" add column if not exists "root" bigint;
alter table public."oficina_strategies" add column if not exists "version" bigint;
alter table public."oficina_strategies" add column if not exists "recipe" jsonb;
alter table public."oficina_strategies" add column if not exists "created_at" bigint;
alter table public."oficina_strategies" add column if not exists "archived_at" bigint;
alter table public."oficina_strategies" add column if not exists "follow_from" text;
alter table public."oficina_strategies" add column if not exists "follow_until" text;

create table if not exists public."oficina_trials" ("n" bigint not null, "root" bigint, "recipe" jsonb, "at" bigint, "body" jsonb, primary key ("n"));
alter table public."oficina_trials" add column if not exists "root" bigint;
alter table public."oficina_trials" add column if not exists "recipe" jsonb;
alter table public."oficina_trials" add column if not exists "at" bigint;
alter table public."oficina_trials" add column if not exists "body" jsonb;

create table if not exists public."ouro_bars" ("ts" bigint not null, "o" double precision, "h" double precision, "l" double precision, "c" double precision, primary key ("ts"));
alter table public."ouro_bars" add column if not exists "o" double precision;
alter table public."ouro_bars" add column if not exists "h" double precision;
alter table public."ouro_bars" add column if not exists "l" double precision;
alter table public."ouro_bars" add column if not exists "c" double precision;

create table if not exists public."ouro_decisions" ("rule" text not null, "signal_at" bigint not null, "body" jsonb, "result" jsonb, primary key ("rule", "signal_at"));
alter table public."ouro_decisions" add column if not exists "body" jsonb;
alter table public."ouro_decisions" add column if not exists "result" jsonb;

create table if not exists public."ouro_started" ("id" bigint not null, "at" bigint, primary key ("id"));
alter table public."ouro_started" add column if not exists "at" bigint;

create table if not exists public."forex_bars" ("pair" text not null, "ts" bigint not null, "o" double precision, "h" double precision, "l" double precision, "c" double precision, primary key ("pair", "ts"));
alter table public."forex_bars" add column if not exists "o" double precision;
alter table public."forex_bars" add column if not exists "h" double precision;
alter table public."forex_bars" add column if not exists "l" double precision;
alter table public."forex_bars" add column if not exists "c" double precision;

create table if not exists public."forex_decisions" ("rule" text not null, "pair" text not null, "signal_at" bigint not null, "body" jsonb, "result" jsonb, primary key ("rule", "pair", "signal_at"));
alter table public."forex_decisions" add column if not exists "body" jsonb;
alter table public."forex_decisions" add column if not exists "result" jsonb;

create table if not exists public."forex_started" ("id" bigint not null, "at" bigint, primary key ("id"));
alter table public."forex_started" add column if not exists "at" bigint;

create table if not exists public."indices_decisions" ("market" text not null, "signal" text not null, "body" jsonb, "result" jsonb, primary key ("market", "signal"));
alter table public."indices_decisions" add column if not exists "body" jsonb;
alter table public."indices_decisions" add column if not exists "result" jsonb;

create table if not exists public."indices_started" ("id" bigint not null, "at" bigint, primary key ("id"));
alter table public."indices_started" add column if not exists "at" bigint;

create table if not exists public."fora_points" ("instrument" text not null, "at" bigint not null, "price" double precision, primary key ("instrument", "at"));
alter table public."fora_points" add column if not exists "price" double precision;

create table if not exists public."fora_decisions" ("date" text not null, "body" jsonb, "result" jsonb, primary key ("date"));
alter table public."fora_decisions" add column if not exists "body" jsonb;
alter table public."fora_decisions" add column if not exists "result" jsonb;

create table if not exists public."alertas_notes" ("id" bigint not null, "at" bigint, "version" bigint, "topic" text, "body" jsonb, "prices" jsonb, "after" jsonb, primary key ("id"));
alter table public."alertas_notes" add column if not exists "at" bigint;
alter table public."alertas_notes" add column if not exists "version" bigint;
alter table public."alertas_notes" add column if not exists "topic" text;
alter table public."alertas_notes" add column if not exists "body" jsonb;
alter table public."alertas_notes" add column if not exists "prices" jsonb;
alter table public."alertas_notes" add column if not exists "after" jsonb;

create table if not exists public."alertas_alerts" ("id" bigint not null, "at" bigint, "body" jsonb, "prices" jsonb, "after" jsonb, primary key ("id"));
alter table public."alertas_alerts" add column if not exists "at" bigint;
alter table public."alertas_alerts" add column if not exists "body" jsonb;
alter table public."alertas_alerts" add column if not exists "prices" jsonb;
alter table public."alertas_alerts" add column if not exists "after" jsonb;

create table if not exists public."alertas_headlines" ("link" text not null, "seen" bigint, "at" bigint, "topic" text, "outlet" text, "title" text, primary key ("link"));
alter table public."alertas_headlines" add column if not exists "seen" bigint;
alter table public."alertas_headlines" add column if not exists "at" bigint;
alter table public."alertas_headlines" add column if not exists "topic" text;
alter table public."alertas_headlines" add column if not exists "outlet" text;
alter table public."alertas_headlines" add column if not exists "title" text;

create table if not exists public."pareceres_asks" ("id" bigint not null, "at" bigint, "version" bigint, "market" text, "minutes" bigint, "price" double precision, "cost" double precision, "picture" jsonb, primary key ("id"));
alter table public."pareceres_asks" add column if not exists "at" bigint;
alter table public."pareceres_asks" add column if not exists "version" bigint;
alter table public."pareceres_asks" add column if not exists "market" text;
alter table public."pareceres_asks" add column if not exists "minutes" bigint;
alter table public."pareceres_asks" add column if not exists "price" double precision;
alter table public."pareceres_asks" add column if not exists "cost" double precision;
alter table public."pareceres_asks" add column if not exists "picture" jsonb;

create table if not exists public."pareceres_opinions" ("ask" bigint not null, "brain" text not null, "at" bigint, "side" bigint, "price" double precision, "usd" double precision, "body" jsonb, "measured" bigint, "after" double precision, primary key ("ask", "brain"));
alter table public."pareceres_opinions" add column if not exists "at" bigint;
alter table public."pareceres_opinions" add column if not exists "side" bigint;
alter table public."pareceres_opinions" add column if not exists "price" double precision;
alter table public."pareceres_opinions" add column if not exists "usd" double precision;
alter table public."pareceres_opinions" add column if not exists "body" jsonb;
alter table public."pareceres_opinions" add column if not exists "measured" bigint;
alter table public."pareceres_opinions" add column if not exists "after" double precision;

create table if not exists public."pareceres_signals" ("id" bigint not null, "version" bigint, "ask" bigint, "brain" text, "market" text, "at" bigint, "side" bigint, "low" double precision, "high" double precision, "stop" double precision, "target" double precision, "why" text, "cost" double precision, "until" bigint, "closes" bigint, "contracts" bigint, "accepted" bigint, "touchedAt" bigint, "touchedPrice" double precision, "endAt" bigint, "endPrice" double precision, "endWhy" text, "gap" bigint, primary key ("id"));
alter table public."pareceres_signals" add column if not exists "version" bigint;
alter table public."pareceres_signals" add column if not exists "ask" bigint;
alter table public."pareceres_signals" add column if not exists "brain" text;
alter table public."pareceres_signals" add column if not exists "market" text;
alter table public."pareceres_signals" add column if not exists "at" bigint;
alter table public."pareceres_signals" add column if not exists "side" bigint;
alter table public."pareceres_signals" add column if not exists "low" double precision;
alter table public."pareceres_signals" add column if not exists "high" double precision;
alter table public."pareceres_signals" add column if not exists "stop" double precision;
alter table public."pareceres_signals" add column if not exists "target" double precision;
alter table public."pareceres_signals" add column if not exists "why" text;
alter table public."pareceres_signals" add column if not exists "cost" double precision;
alter table public."pareceres_signals" add column if not exists "until" bigint;
alter table public."pareceres_signals" add column if not exists "closes" bigint;
alter table public."pareceres_signals" add column if not exists "contracts" bigint;
alter table public."pareceres_signals" add column if not exists "accepted" bigint;
alter table public."pareceres_signals" add column if not exists "touchedAt" bigint;
alter table public."pareceres_signals" add column if not exists "touchedPrice" double precision;
alter table public."pareceres_signals" add column if not exists "endAt" bigint;
alter table public."pareceres_signals" add column if not exists "endPrice" double precision;
alter table public."pareceres_signals" add column if not exists "endWhy" text;
alter table public."pareceres_signals" add column if not exists "gap" bigint;

create table if not exists public."colmeia_g_nodes" ("id" text not null, "type" text, "label" text, "props" jsonb, "created_at" bigint, "updated_at" bigint, primary key ("id"));
alter table public."colmeia_g_nodes" add column if not exists "type" text;
alter table public."colmeia_g_nodes" add column if not exists "label" text;
alter table public."colmeia_g_nodes" add column if not exists "props" jsonb;
alter table public."colmeia_g_nodes" add column if not exists "created_at" bigint;
alter table public."colmeia_g_nodes" add column if not exists "updated_at" bigint;

create table if not exists public."colmeia_g_edges" ("src" text not null, "rel" text not null, "dst" text not null, "weight" double precision, "props" jsonb, "count" bigint, "updated_at" bigint, primary key ("src", "rel", "dst"));
alter table public."colmeia_g_edges" add column if not exists "weight" double precision;
alter table public."colmeia_g_edges" add column if not exists "props" jsonb;
alter table public."colmeia_g_edges" add column if not exists "count" bigint;
alter table public."colmeia_g_edges" add column if not exists "updated_at" bigint;

create table if not exists public."colmeia_talks" ("date" text not null, "round" bigint not null, "brain" text not null, "at" bigint, "usd" double precision, "held" double precision, "failed" bigint, "body" jsonb, primary key ("date", "round", "brain"));
alter table public."colmeia_talks" add column if not exists "at" bigint;
alter table public."colmeia_talks" add column if not exists "usd" double precision;
alter table public."colmeia_talks" add column if not exists "held" double precision;
alter table public."colmeia_talks" add column if not exists "failed" bigint;
alter table public."colmeia_talks" add column if not exists "body" jsonb;

create table if not exists public."colmeia_choices" ("name" text not null, "value" double precision, primary key ("name"));
alter table public."colmeia_choices" add column if not exists "value" double precision;

create table if not exists public."placar_trades" ("id" bigint not null, "written" bigint, "who" text, "asset" text, "side" bigint, "contracts" bigint, "entry" double precision, "exit" double precision, "at" bigint, "stance" text, "gone" bigint, primary key ("id"));
alter table public."placar_trades" add column if not exists "written" bigint;
alter table public."placar_trades" add column if not exists "who" text;
alter table public."placar_trades" add column if not exists "asset" text;
alter table public."placar_trades" add column if not exists "side" bigint;
alter table public."placar_trades" add column if not exists "contracts" bigint;
alter table public."placar_trades" add column if not exists "entry" double precision;
alter table public."placar_trades" add column if not exists "exit" double precision;
alter table public."placar_trades" add column if not exists "at" bigint;
alter table public."placar_trades" add column if not exists "stance" text;
alter table public."placar_trades" add column if not exists "gone" bigint;

create table if not exists public."jev_votes" ("version" bigint not null, "asset" text not null, "date" text not null, "method" text not null, "signalAt" bigint not null, "at" bigint, "side" bigint, "entry" double precision, "yes" bigint, "usd" double precision, "held" double precision, "state" jsonb, "body" jsonb, primary key ("version", "asset", "date", "method", "signalAt"));
alter table public."jev_votes" add column if not exists "at" bigint;
alter table public."jev_votes" add column if not exists "side" bigint;
alter table public."jev_votes" add column if not exists "entry" double precision;
alter table public."jev_votes" add column if not exists "yes" bigint;
alter table public."jev_votes" add column if not exists "usd" double precision;
alter table public."jev_votes" add column if not exists "held" double precision;
alter table public."jev_votes" add column if not exists "state" jsonb;
alter table public."jev_votes" add column if not exists "body" jsonb;

create table if not exists public."jev_choices" ("name" text not null, "value" double precision, primary key ("name"));
alter table public."jev_choices" add column if not exists "value" double precision;

create table if not exists public."scalp_attempts" ("id" text not null, "created" text, primary key ("id"));
alter table public."scalp_attempts" add column if not exists "created" text;

create table if not exists public."scalp_period" ("id" bigint not null, "first" text, "last" text, primary key ("id"));
alter table public."scalp_period" add column if not exists "first" text;
alter table public."scalp_period" add column if not exists "last" text;

create table if not exists public."scalp_vault" ("method" text not null, "asset" text not null, "combination" text, "opened" text, "verdict" jsonb, primary key ("method", "asset"));
alter table public."scalp_vault" add column if not exists "combination" text;
alter table public."scalp_vault" add column if not exists "opened" text;
alter table public."scalp_vault" add column if not exists "verdict" jsonb;

create table if not exists public."scalp_reports" ("source" text not null, "json" jsonb, primary key ("source"));
alter table public."scalp_reports" add column if not exists "json" jsonb;

create table if not exists public."scalp_details" ("id" text not null, "source" text, "json" jsonb, primary key ("id"));
alter table public."scalp_details" add column if not exists "source" text;
alter table public."scalp_details" add column if not exists "json" jsonb;

create table if not exists public."diario_attempts" ("rule_id" text not null, "family" text, "params" jsonb, "label" text, "candidate" bigint, "created" text, primary key ("rule_id"));
alter table public."diario_attempts" add column if not exists "family" text;
alter table public."diario_attempts" add column if not exists "params" jsonb;
alter table public."diario_attempts" add column if not exists "label" text;
alter table public."diario_attempts" add column if not exists "candidate" bigint;
alter table public."diario_attempts" add column if not exists "created" text;

create table if not exists public."diario_vault" ("family" text not null, "rule_id" text, "opened" text, "verdict" jsonb, primary key ("family"));
alter table public."diario_vault" add column if not exists "rule_id" text;
alter table public."diario_vault" add column if not exists "opened" text;
alter table public."diario_vault" add column if not exists "verdict" jsonb;

create table if not exists public."diario_report" ("id" bigint not null, "json" jsonb, primary key ("id"));
alter table public."diario_report" add column if not exists "json" jsonb;

create table if not exists public."diario_details" ("family" text not null, "json" jsonb, primary key ("family"));
alter table public."diario_details" add column if not exists "json" jsonb;

create table if not exists public."cripto_orders" ("mode" text not null, "id" bigint not null, "decision_id" bigint, "bee" text, "ts" bigint, "cl_ord_id" text, "ord_id" text, "inst_id" text, "side" text, "contracts" double precision, "reduce_only" bigint, "purpose" text, "state" text, "error" text, primary key ("mode", "id"));
alter table public."cripto_orders" add column if not exists "decision_id" bigint;
alter table public."cripto_orders" add column if not exists "bee" text;
alter table public."cripto_orders" add column if not exists "ts" bigint;
alter table public."cripto_orders" add column if not exists "cl_ord_id" text;
alter table public."cripto_orders" add column if not exists "ord_id" text;
alter table public."cripto_orders" add column if not exists "inst_id" text;
alter table public."cripto_orders" add column if not exists "side" text;
alter table public."cripto_orders" add column if not exists "contracts" double precision;
alter table public."cripto_orders" add column if not exists "reduce_only" bigint;
alter table public."cripto_orders" add column if not exists "purpose" text;
alter table public."cripto_orders" add column if not exists "state" text;
alter table public."cripto_orders" add column if not exists "error" text;

create table if not exists public."cripto_fills" ("mode" text not null, "id" bigint not null, "order_id" bigint, "bee" text, "ts" bigint, "inst_id" text, "side" text, "contracts" double precision, "px" double precision, "notional_usd" double precision, "fee_usd" double precision, "realised_usd" double precision, primary key ("mode", "id"));
alter table public."cripto_fills" add column if not exists "order_id" bigint;
alter table public."cripto_fills" add column if not exists "bee" text;
alter table public."cripto_fills" add column if not exists "ts" bigint;
alter table public."cripto_fills" add column if not exists "inst_id" text;
alter table public."cripto_fills" add column if not exists "side" text;
alter table public."cripto_fills" add column if not exists "contracts" double precision;
alter table public."cripto_fills" add column if not exists "px" double precision;
alter table public."cripto_fills" add column if not exists "notional_usd" double precision;
alter table public."cripto_fills" add column if not exists "fee_usd" double precision;
alter table public."cripto_fills" add column if not exists "realised_usd" double precision;

create table if not exists public."cripto_funding" ("mode" text not null, "id" bigint not null, "bee" text, "ts" bigint, "inst_id" text, "amount_usd" double precision, "bill_id" text, primary key ("mode", "id"));
alter table public."cripto_funding" add column if not exists "bee" text;
alter table public."cripto_funding" add column if not exists "ts" bigint;
alter table public."cripto_funding" add column if not exists "inst_id" text;
alter table public."cripto_funding" add column if not exists "amount_usd" double precision;
alter table public."cripto_funding" add column if not exists "bill_id" text;

create table if not exists public."cripto_caps" ("mode" text not null, "id" bigint not null, "ts" bigint, "bee" text, "cap" text, "detail" text, primary key ("mode", "id"));
alter table public."cripto_caps" add column if not exists "ts" bigint;
alter table public."cripto_caps" add column if not exists "bee" text;
alter table public."cripto_caps" add column if not exists "cap" text;
alter table public."cripto_caps" add column if not exists "detail" text;

create table if not exists public."cripto_bee_state" ("mode" text not null, "bee" text not null, "json" jsonb, "updated_ts" bigint, primary key ("mode", "bee"));
alter table public."cripto_bee_state" add column if not exists "json" jsonb;
alter table public."cripto_bee_state" add column if not exists "updated_ts" bigint;

create table if not exists public."cripto_experiments" ("mode" text not null, "id" text not null, "bee" text, "kind" text, "status" text, "hypothesis" text, "primary_metric" text, "champion_policy_id" text, "challenger_policy_id" text, "created_ts" bigint, "updated_ts" bigint, "started_ts" bigint, "ended_ts" bigint, "config_json" jsonb, "result_json" jsonb, primary key ("mode", "id"));
alter table public."cripto_experiments" add column if not exists "bee" text;
alter table public."cripto_experiments" add column if not exists "kind" text;
alter table public."cripto_experiments" add column if not exists "status" text;
alter table public."cripto_experiments" add column if not exists "hypothesis" text;
alter table public."cripto_experiments" add column if not exists "primary_metric" text;
alter table public."cripto_experiments" add column if not exists "champion_policy_id" text;
alter table public."cripto_experiments" add column if not exists "challenger_policy_id" text;
alter table public."cripto_experiments" add column if not exists "created_ts" bigint;
alter table public."cripto_experiments" add column if not exists "updated_ts" bigint;
alter table public."cripto_experiments" add column if not exists "started_ts" bigint;
alter table public."cripto_experiments" add column if not exists "ended_ts" bigint;
alter table public."cripto_experiments" add column if not exists "config_json" jsonb;
alter table public."cripto_experiments" add column if not exists "result_json" jsonb;

create table if not exists public."cripto_experiment_events" ("mode" text not null, "id" bigint not null, "experiment_id" text, "ts" bigint, "type" text, "actor" text, "data_json" jsonb, primary key ("mode", "id"));
alter table public."cripto_experiment_events" add column if not exists "experiment_id" text;
alter table public."cripto_experiment_events" add column if not exists "ts" bigint;
alter table public."cripto_experiment_events" add column if not exists "type" text;
alter table public."cripto_experiment_events" add column if not exists "actor" text;
alter table public."cripto_experiment_events" add column if not exists "data_json" jsonb;

create table if not exists public."cripto_policy_versions" ("mode" text not null, "id" text not null, "bee" text, "created_ts" bigint, "method" text, "question_schema_version" text, "requested_model" text, "descriptor_json" jsonb, primary key ("mode", "id"));
alter table public."cripto_policy_versions" add column if not exists "bee" text;
alter table public."cripto_policy_versions" add column if not exists "created_ts" bigint;
alter table public."cripto_policy_versions" add column if not exists "method" text;
alter table public."cripto_policy_versions" add column if not exists "question_schema_version" text;
alter table public."cripto_policy_versions" add column if not exists "requested_model" text;
alter table public."cripto_policy_versions" add column if not exists "descriptor_json" jsonb;

create table if not exists public."colmeia_cripto_g_nodes" ("id" text not null, "type" text, "label" text, "props" jsonb, "created_at" bigint, "updated_at" bigint, primary key ("id"));
alter table public."colmeia_cripto_g_nodes" add column if not exists "type" text;
alter table public."colmeia_cripto_g_nodes" add column if not exists "label" text;
alter table public."colmeia_cripto_g_nodes" add column if not exists "props" jsonb;
alter table public."colmeia_cripto_g_nodes" add column if not exists "created_at" bigint;
alter table public."colmeia_cripto_g_nodes" add column if not exists "updated_at" bigint;

create table if not exists public."colmeia_cripto_g_edges" ("src" text not null, "rel" text not null, "dst" text not null, "weight" double precision, "props" jsonb, "count" bigint, "updated_at" bigint, primary key ("src", "rel", "dst"));
alter table public."colmeia_cripto_g_edges" add column if not exists "weight" double precision;
alter table public."colmeia_cripto_g_edges" add column if not exists "props" jsonb;
alter table public."colmeia_cripto_g_edges" add column if not exists "count" bigint;
alter table public."colmeia_cripto_g_edges" add column if not exists "updated_at" bigint;

create table if not exists public."estudos" ("id" text not null, "date" text, "test" text, "market" text, "who" text, "period" text, "trades" bigint, "won" bigint, "net" double precision, "currency" text, "luck" double precision, "passed" bigint, primary key ("id"));
alter table public."estudos" add column if not exists "date" text;
alter table public."estudos" add column if not exists "test" text;
alter table public."estudos" add column if not exists "market" text;
alter table public."estudos" add column if not exists "who" text;
alter table public."estudos" add column if not exists "period" text;
alter table public."estudos" add column if not exists "trades" bigint;
alter table public."estudos" add column if not exists "won" bigint;
alter table public."estudos" add column if not exists "net" double precision;
alter table public."estudos" add column if not exists "currency" text;
alter table public."estudos" add column if not exists "luck" double precision;
alter table public."estudos" add column if not exists "passed" bigint;

create or replace view public."ver_placar" with (security_invoker = true) as
select to_timestamp("at" / 1000.0) at time zone 'America/Sao_Paulo' as quando, who as quem, asset as ativo, case side when 1 then 'compra' when -1 then 'venda' end as lado, contracts as contratos, entry as entrada, exit as saida,
  (exit - entry) * side as pontos, (exit - entry) * side * contracts * case asset when 'WIN' then 0.2 else 10 end as reais_bruto
from public.placar_trades where gone is null;

create or replace view public."ver_votos_do_jev" with (security_invoker = true) as
select to_timestamp("signalAt" / 1000.0) at time zone 'America/Sao_Paulo' as sinal, asset as ativo, method as abelha, case side when 1 then 'compra' when -1 then 'venda' end as lado, entry as entrada,
  case yes when 1 then 'entraria' when 0 then 'ficaria de fora' end as voto, usd as custo_usd, version as versao
from public.jev_votes;

create or replace view public."ver_resultados_das_abelhas" with (security_invoker = true) as
select to_timestamp(signal_at / 1000.0) at time zone 'America/Sao_Paulo' as sinal, asset as ativo, method as abelha, (body ->> 'reais')::double precision as reais_1_contrato, body ->> 'why' as motivo
from public.sinais_live_results;

alter table public."b3_instruments" enable row level security;
revoke all on public."b3_instruments" from public, anon, authenticated;
grant select, insert, update on public."b3_instruments" to service_role;

alter table public."b3_active_contracts" enable row level security;
revoke all on public."b3_active_contracts" from public, anon, authenticated;
grant select, insert, update on public."b3_active_contracts" to service_role;

alter table public."b3_bars_m1" enable row level security;
revoke all on public."b3_bars_m1" from public, anon, authenticated;
grant select, insert, update on public."b3_bars_m1" to service_role;

alter table public."b3_readings" enable row level security;
revoke all on public."b3_readings" from public, anon, authenticated;
grant select, insert, update on public."b3_readings" to service_role;

alter table public."sinais_days" enable row level security;
revoke all on public."sinais_days" from public, anon, authenticated;
grant select, insert, update on public."sinais_days" to service_role;

alter table public."sinais_corrections" enable row level security;
revoke all on public."sinais_corrections" from public, anon, authenticated;
grant select, insert, update on public."sinais_corrections" to service_role;

alter table public."sinais_draws" enable row level security;
revoke all on public."sinais_draws" from public, anon, authenticated;
grant select, insert, update on public."sinais_draws" to service_role;

alter table public."sinais_live_signals" enable row level security;
revoke all on public."sinais_live_signals" from public, anon, authenticated;
grant select, insert, update on public."sinais_live_signals" to service_role;

alter table public."sinais_live_results" enable row level security;
revoke all on public."sinais_live_results" from public, anon, authenticated;
grant select, insert, update on public."sinais_live_results" to service_role;

alter table public."sinais_live_closes" enable row level security;
revoke all on public."sinais_live_closes" from public, anon, authenticated;
grant select, insert, update on public."sinais_live_closes" to service_role;

alter table public."sinais_agent_decisions" enable row level security;
revoke all on public."sinais_agent_decisions" from public, anon, authenticated;
grant select, insert, update on public."sinais_agent_decisions" to service_role;

alter table public."sinais_agent_retired" enable row level security;
revoke all on public."sinais_agent_retired" from public, anon, authenticated;
grant select, insert, update on public."sinais_agent_retired" to service_role;

alter table public."sinais_learn_ideas" enable row level security;
revoke all on public."sinais_learn_ideas" from public, anon, authenticated;
grant select, insert, update on public."sinais_learn_ideas" to service_role;

alter table public."sinais_learn_events" enable row level security;
revoke all on public."sinais_learn_events" from public, anon, authenticated;
grant select, insert, update on public."sinais_learn_events" to service_role;

alter table public."sinais_learn_days" enable row level security;
revoke all on public."sinais_learn_days" from public, anon, authenticated;
grant select, insert, update on public."sinais_learn_days" to service_role;

alter table public."sinais_learn_weeks" enable row level security;
revoke all on public."sinais_learn_weeks" from public, anon, authenticated;
grant select, insert, update on public."sinais_learn_weeks" to service_role;

alter table public."oficina_live_signals" enable row level security;
revoke all on public."oficina_live_signals" from public, anon, authenticated;
grant select, insert, update on public."oficina_live_signals" to service_role;

alter table public."oficina_live_results" enable row level security;
revoke all on public."oficina_live_results" from public, anon, authenticated;
grant select, insert, update on public."oficina_live_results" to service_role;

alter table public."oficina_live_closes" enable row level security;
revoke all on public."oficina_live_closes" from public, anon, authenticated;
grant select, insert, update on public."oficina_live_closes" to service_role;

alter table public."oficina_agent_decisions" enable row level security;
revoke all on public."oficina_agent_decisions" from public, anon, authenticated;
grant select, insert, update on public."oficina_agent_decisions" to service_role;

alter table public."oficina_agent_retired" enable row level security;
revoke all on public."oficina_agent_retired" from public, anon, authenticated;
grant select, insert, update on public."oficina_agent_retired" to service_role;

alter table public."oficina_strategies" enable row level security;
revoke all on public."oficina_strategies" from public, anon, authenticated;
grant select, insert, update on public."oficina_strategies" to service_role;

alter table public."oficina_trials" enable row level security;
revoke all on public."oficina_trials" from public, anon, authenticated;
grant select, insert, update on public."oficina_trials" to service_role;

alter table public."ouro_bars" enable row level security;
revoke all on public."ouro_bars" from public, anon, authenticated;
grant select, insert, update on public."ouro_bars" to service_role;

alter table public."ouro_decisions" enable row level security;
revoke all on public."ouro_decisions" from public, anon, authenticated;
grant select, insert, update on public."ouro_decisions" to service_role;

alter table public."ouro_started" enable row level security;
revoke all on public."ouro_started" from public, anon, authenticated;
grant select, insert, update on public."ouro_started" to service_role;

alter table public."forex_bars" enable row level security;
revoke all on public."forex_bars" from public, anon, authenticated;
grant select, insert, update on public."forex_bars" to service_role;

alter table public."forex_decisions" enable row level security;
revoke all on public."forex_decisions" from public, anon, authenticated;
grant select, insert, update on public."forex_decisions" to service_role;

alter table public."forex_started" enable row level security;
revoke all on public."forex_started" from public, anon, authenticated;
grant select, insert, update on public."forex_started" to service_role;

alter table public."indices_decisions" enable row level security;
revoke all on public."indices_decisions" from public, anon, authenticated;
grant select, insert, update on public."indices_decisions" to service_role;

alter table public."indices_started" enable row level security;
revoke all on public."indices_started" from public, anon, authenticated;
grant select, insert, update on public."indices_started" to service_role;

alter table public."fora_points" enable row level security;
revoke all on public."fora_points" from public, anon, authenticated;
grant select, insert, update on public."fora_points" to service_role;

alter table public."fora_decisions" enable row level security;
revoke all on public."fora_decisions" from public, anon, authenticated;
grant select, insert, update on public."fora_decisions" to service_role;

alter table public."alertas_notes" enable row level security;
revoke all on public."alertas_notes" from public, anon, authenticated;
grant select, insert, update on public."alertas_notes" to service_role;

alter table public."alertas_alerts" enable row level security;
revoke all on public."alertas_alerts" from public, anon, authenticated;
grant select, insert, update on public."alertas_alerts" to service_role;

alter table public."alertas_headlines" enable row level security;
revoke all on public."alertas_headlines" from public, anon, authenticated;
grant select, insert, update on public."alertas_headlines" to service_role;

alter table public."pareceres_asks" enable row level security;
revoke all on public."pareceres_asks" from public, anon, authenticated;
grant select, insert, update on public."pareceres_asks" to service_role;

alter table public."pareceres_opinions" enable row level security;
revoke all on public."pareceres_opinions" from public, anon, authenticated;
grant select, insert, update on public."pareceres_opinions" to service_role;

alter table public."pareceres_signals" enable row level security;
revoke all on public."pareceres_signals" from public, anon, authenticated;
grant select, insert, update on public."pareceres_signals" to service_role;

alter table public."colmeia_g_nodes" enable row level security;
revoke all on public."colmeia_g_nodes" from public, anon, authenticated;
grant select, insert, update on public."colmeia_g_nodes" to service_role;

alter table public."colmeia_g_edges" enable row level security;
revoke all on public."colmeia_g_edges" from public, anon, authenticated;
grant select, insert, update on public."colmeia_g_edges" to service_role;

alter table public."colmeia_talks" enable row level security;
revoke all on public."colmeia_talks" from public, anon, authenticated;
grant select, insert, update on public."colmeia_talks" to service_role;

alter table public."colmeia_choices" enable row level security;
revoke all on public."colmeia_choices" from public, anon, authenticated;
grant select, insert, update on public."colmeia_choices" to service_role;

alter table public."placar_trades" enable row level security;
revoke all on public."placar_trades" from public, anon, authenticated;
grant select, insert, update on public."placar_trades" to service_role;

alter table public."jev_votes" enable row level security;
revoke all on public."jev_votes" from public, anon, authenticated;
grant select, insert, update on public."jev_votes" to service_role;

alter table public."jev_choices" enable row level security;
revoke all on public."jev_choices" from public, anon, authenticated;
grant select, insert, update on public."jev_choices" to service_role;

alter table public."scalp_attempts" enable row level security;
revoke all on public."scalp_attempts" from public, anon, authenticated;
grant select, insert, update on public."scalp_attempts" to service_role;

alter table public."scalp_period" enable row level security;
revoke all on public."scalp_period" from public, anon, authenticated;
grant select, insert, update on public."scalp_period" to service_role;

alter table public."scalp_vault" enable row level security;
revoke all on public."scalp_vault" from public, anon, authenticated;
grant select, insert, update on public."scalp_vault" to service_role;

alter table public."scalp_reports" enable row level security;
revoke all on public."scalp_reports" from public, anon, authenticated;
grant select, insert, update on public."scalp_reports" to service_role;

alter table public."scalp_details" enable row level security;
revoke all on public."scalp_details" from public, anon, authenticated;
grant select, insert, update on public."scalp_details" to service_role;

alter table public."diario_attempts" enable row level security;
revoke all on public."diario_attempts" from public, anon, authenticated;
grant select, insert, update on public."diario_attempts" to service_role;

alter table public."diario_vault" enable row level security;
revoke all on public."diario_vault" from public, anon, authenticated;
grant select, insert, update on public."diario_vault" to service_role;

alter table public."diario_report" enable row level security;
revoke all on public."diario_report" from public, anon, authenticated;
grant select, insert, update on public."diario_report" to service_role;

alter table public."diario_details" enable row level security;
revoke all on public."diario_details" from public, anon, authenticated;
grant select, insert, update on public."diario_details" to service_role;

alter table public."cripto_orders" enable row level security;
revoke all on public."cripto_orders" from public, anon, authenticated;
grant select, insert, update on public."cripto_orders" to service_role;

alter table public."cripto_fills" enable row level security;
revoke all on public."cripto_fills" from public, anon, authenticated;
grant select, insert, update on public."cripto_fills" to service_role;

alter table public."cripto_funding" enable row level security;
revoke all on public."cripto_funding" from public, anon, authenticated;
grant select, insert, update on public."cripto_funding" to service_role;

alter table public."cripto_caps" enable row level security;
revoke all on public."cripto_caps" from public, anon, authenticated;
grant select, insert, update on public."cripto_caps" to service_role;

alter table public."cripto_bee_state" enable row level security;
revoke all on public."cripto_bee_state" from public, anon, authenticated;
grant select, insert, update on public."cripto_bee_state" to service_role;

alter table public."cripto_experiments" enable row level security;
revoke all on public."cripto_experiments" from public, anon, authenticated;
grant select, insert, update on public."cripto_experiments" to service_role;

alter table public."cripto_experiment_events" enable row level security;
revoke all on public."cripto_experiment_events" from public, anon, authenticated;
grant select, insert, update on public."cripto_experiment_events" to service_role;

alter table public."cripto_policy_versions" enable row level security;
revoke all on public."cripto_policy_versions" from public, anon, authenticated;
grant select, insert, update on public."cripto_policy_versions" to service_role;

alter table public."colmeia_cripto_g_nodes" enable row level security;
revoke all on public."colmeia_cripto_g_nodes" from public, anon, authenticated;
grant select, insert, update on public."colmeia_cripto_g_nodes" to service_role;

alter table public."colmeia_cripto_g_edges" enable row level security;
revoke all on public."colmeia_cripto_g_edges" from public, anon, authenticated;
grant select, insert, update on public."colmeia_cripto_g_edges" to service_role;

alter table public."estudos" enable row level security;
revoke all on public."estudos" from public, anon, authenticated;
grant select, insert, update on public."estudos" to service_role;

alter table public."beebots_tabelas" enable row level security;
revoke all on public."beebots_tabelas" from public, anon, authenticated;
grant select, insert, update on public."beebots_tabelas" to service_role;

revoke all on public."ver_placar" from public, anon, authenticated;
grant select on public."ver_placar" to service_role;

revoke all on public."ver_votos_do_jev" from public, anon, authenticated;
grant select on public."ver_votos_do_jev" to service_role;

revoke all on public."ver_resultados_das_abelhas" from public, anon, authenticated;
grant select on public."ver_resultados_das_abelhas" to service_role;

-- O programa nunca apaga: nem a chave secreta pode.
revoke delete, truncate, trigger on public."b3_instruments", public."b3_active_contracts", public."b3_bars_m1", public."b3_readings", public."sinais_days", public."sinais_corrections", public."sinais_draws", public."sinais_live_signals", public."sinais_live_results", public."sinais_live_closes", public."sinais_agent_decisions", public."sinais_agent_retired", public."sinais_learn_ideas", public."sinais_learn_events", public."sinais_learn_days", public."sinais_learn_weeks", public."oficina_live_signals", public."oficina_live_results", public."oficina_live_closes", public."oficina_agent_decisions", public."oficina_agent_retired", public."oficina_strategies", public."oficina_trials", public."ouro_bars", public."ouro_decisions", public."ouro_started", public."forex_bars", public."forex_decisions", public."forex_started", public."indices_decisions", public."indices_started", public."fora_points", public."fora_decisions", public."alertas_notes", public."alertas_alerts", public."alertas_headlines", public."pareceres_asks", public."pareceres_opinions", public."pareceres_signals", public."colmeia_g_nodes", public."colmeia_g_edges", public."colmeia_talks", public."colmeia_choices", public."placar_trades", public."jev_votes", public."jev_choices", public."scalp_attempts", public."scalp_period", public."scalp_vault", public."scalp_reports", public."scalp_details", public."diario_attempts", public."diario_vault", public."diario_report", public."diario_details", public."cripto_orders", public."cripto_fills", public."cripto_funding", public."cripto_caps", public."cripto_bee_state", public."cripto_experiments", public."cripto_experiment_events", public."cripto_policy_versions", public."colmeia_cripto_g_nodes", public."colmeia_cripto_g_edges", public."estudos", public."beebots_tabelas" from service_role;
-- O que for criado depois também nasce fechado para as chaves públicas.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated;
do $$ begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;

insert into public.beebots_tabelas (version) values ('15e91bfd0c87') on conflict (one) do update set version = excluded.version;
notify pgrst, 'reload schema';
commit;
