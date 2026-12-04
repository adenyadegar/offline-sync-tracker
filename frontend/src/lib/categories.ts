/**
 * How each category looks: a colour and a small icon, so a list of expenses
 * can be scanned by shape and colour before anyone reads a word. These are
 * identity colours for avatars and chips, not chart series.
 */

export interface CategoryLook {
  color: string;
  /** SVG path data, drawn as a 24×24 stroke icon. */
  icon: string;
}

const LOOKS: Record<string, CategoryLook> = {
  groceries: { color: '#22c55e', icon: 'M3 6h18l-2 9H6L4 3H2M9 20h.01M17 20h.01' },
  'eating out': { color: '#fb923c', icon: 'M7 3v8M4 3v5a3 3 0 0 0 6 0V3M7 11v10M17 3c-2 2-3 4-3 7h3v11' },
  shopping: { color: '#f472b6', icon: 'M6 7h12l1 14H5zM9 7a3 3 0 0 1 6 0' },
  transport: { color: '#60a5fa', icon: 'M5 16V8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v8M3 16h18v2H3zM7 19v2M17 19v2M5 11h14' },
  travel: { color: '#22d3ee', icon: 'M2 16l20-6-3-3-6 2-5-5-2 1 3 6-5 2-2-1-1 1 3 3z' },
  bills: { color: '#facc15', icon: 'M13 2L4 14h7l-1 8 9-12h-7z' },
  health: { color: '#f87171', icon: 'M20 8.5c0 5-8 11-8 11s-8-6-8-11A4.5 4.5 0 0 1 12 6a4.5 4.5 0 0 1 8 2.5zM8 12h2l1-2 2 4 1-2h2' },
  'personal care': { color: '#c084fc', icon: 'M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z' },
  fun: { color: '#fb7185', icon: 'M4 8V6h16v2a2 2 0 0 0 0 4v2a2 2 0 0 0 0 4v2H4v-2a2 2 0 0 0 0-4v-2a2 2 0 0 0 0-4zM14 6v14' },
  home: { color: '#2dd4bf', icon: 'M3 11l9-7 9 7M5 9.5V20h14V9.5M10 20v-6h4v6' },
  services: { color: '#818cf8', icon: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z' },
  fees: { color: '#94a3b8', icon: 'M19 5L5 19M7 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z' },
  other: { color: '#a3a3c2', icon: 'M5 12h.01M12 12h.01M19 12h.01' },
};

export function categoryLook(name: string): CategoryLook {
  return LOOKS[name] ?? LOOKS.other!;
}
