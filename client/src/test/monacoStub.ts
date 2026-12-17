// Monaco needs a real browser; tests that touch an editor mock this module
// with vi.mock("monaco-editor", ...). The alias in vitest.config.ts points
// here so the import still resolves.
export const editor = {};
export const KeyMod = {};
export const KeyCode = {};
export const languages = {};
