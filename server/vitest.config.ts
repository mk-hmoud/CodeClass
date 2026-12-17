import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    setupFiles: ['test/setup.ts'],
    globalSetup: ['test/globalSetup.ts'],
    // Database tests share one database; run files one at a time.
    fileParallelism: false,
    testTimeout: 15000,
    // The app's own console.log noise ("Current ENV", event announcements).
    onConsoleLog: (log) => !/^(Current ENV|Emitting system event)/.test(log),
  },
});
