import { defineConfig } from "vitest/config";

// Only the series-dates check, which the default unit-test run leaves out on purpose (see lib/seriesDates.check.ts).
export default defineConfig({ test: { environment: "node", include: ["lib/seriesDates.check.ts"] } });
