// Monaco needs a real browser; tests that touch an editor mock this module
// with vi.mock("@/lib/monaco", ...). The alias in vitest.config.ts points
// here so the import still resolves.
export const editor = {};
export const KeyMod = {};
export const KeyCode = {};
