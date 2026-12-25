const COLORS = ["#3b82f6", "#8b5cf6", "#10b981", "#f59e0b", "#ef4444", "#06b6d4", "#6366f1", "#f97316"];

/** The same colour for the same class or person on every page. */
export const colorFor = (id: number): string => COLORS[id % COLORS.length];
