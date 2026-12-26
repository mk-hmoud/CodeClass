const COLOR_COUNT = 8;

/** The same colour for the same class or person on every page. The values are in index.css, per theme. */
export const colorFor = (id: number): string => `hsl(var(--class-${id % COLOR_COUNT}))`;

/** A faint background to put behind an icon or initial of this colour. */
export const tint = (color: string): string => `color-mix(in srgb, ${color} 13%, transparent)`;
