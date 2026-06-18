import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  root,
  resolve: {
    alias: { '@': root },
  },
  test: {
    environment: 'node',
    env: {
      APP_DB_PATH: '.runtime/vitest-app.db',
    },
    include: ['tests/**/*.test.ts'],
  },
});
