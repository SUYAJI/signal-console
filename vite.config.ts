import { defineConfig } from 'vitest/config';

// base './' so the build works at suyaji.github.io/signal-console/ and from any other folder.
export default defineConfig({
  base: './',
  server: { port: 5174 },
  build: { target: 'es2022' },
  test: { include: ['tests/**/*.test.ts'] },
});
