const isMac = /Mac|iPhone|iPad/.test(navigator.platform);

/** The editor's keyboard shortcuts as this computer's keyboard names them. */
export const SHORTCUTS = isMac ? { run: "⌘↵", submit: "⌘⇧↵" } : { run: "Ctrl+Enter", submit: "Ctrl+Shift+Enter" };
