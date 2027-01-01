import { defineConfig } from "vitest/config";

export default defineConfig({ test: { env: { B3_FUSO: "America/Sao_Paulo" } } });
