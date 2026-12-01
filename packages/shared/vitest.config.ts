import { defineConfig } from 'vitest/config';

// Money logic must stay fully tested (spec §15): CI fails below 100% on these files.
export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      include: ['src/pricing.ts', 'src/money.ts', 'src/order-machine.ts', 'src/words.ts'],
      thresholds: { lines: 100, branches: 100, functions: 100, statements: 100 },
    },
  },
});
