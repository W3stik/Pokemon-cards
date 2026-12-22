// Ikony aplikace: jednotná sada tahů 24 × 24 kreslená přímo v kódu (žádná knihovna ani
// emoji, ta vypadají na každém telefonu jinak). Barvu berou z textu, velikost z písma.
const PATHS = {
  scan: '<path d="M4 8.5V6a2 2 0 0 1 2-2h2.5M15.5 4H18a2 2 0 0 1 2 2v2.5M20 15.5V18a2 2 0 0 1-2 2h-2.5M8.5 20H6a2 2 0 0 1-2-2v-2.5"/><rect x="8.5" y="7.5" width="7" height="9" rx="1.2"/>',
  cards: '<rect x="8" y="3.5" width="12" height="16" rx="2"/><path d="M4.5 7.5V19a2 2 0 0 0 2 2h9"/>',
  shop: '<path d="M4.5 11.5v7A1.5 1.5 0 0 0 6 20h12a1.5 1.5 0 0 0 1.5-1.5v-7"/><path d="M5 4h14l1.7 4.9a2.9 2.9 0 0 1-5.8.1 2.9 2.9 0 0 1-5.8 0 2.9 2.9 0 0 1-5.8-.1Z"/><path d="M9.7 20v-5h4.6v5"/>',
  packs: '<path d="M6 3h12v18H6zM6 6.6h12M6 17.6h12"/><circle cx="12" cy="12.1" r="2.4"/>',
  album: '<path d="M12 6.6C10.4 5.1 8 4.5 4 4.5V18c4 0 6.4.6 8 2 1.6-1.4 4-2 8-2V4.5c-4 0-6.4.6-8 2.1ZM12 6.6V20"/>',
  more: '<path d="M4 7.5h8.5M17.5 7.5H20M4 16.5h2.5M11.5 16.5H20"/><circle cx="15" cy="7.5" r="2.5"/><circle cx="9" cy="16.5" r="2.5"/>',
  close: '<path d="m6.5 6.5 11 11M17.5 6.5l-11 11"/>',
  back: '<path d="m14.5 5.5-6.5 6.5 6.5 6.5"/>',
  next: '<path d="m9.5 5.5 6.5 6.5-6.5 6.5"/>',
  down: '<path d="m6 9.5 6 6 6-6"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  chart: '<path d="M5.5 20v-7M12 20V4.5M18.5 20v-4.5"/>',
  play: '<path fill="currentColor" d="M8 5.8v12.4L18 12Z"/>',
  flip: '<path d="M4 9h14l-3.8-4M20 15H6l3.8 4"/>',
  reset: '<path d="M4.5 12a7.5 7.5 0 1 0 2.4-5.5L4.5 8.8M4.5 4.3v4.5H9"/>',
  expand: '<path d="M4.5 9V4.5H9M19.5 9V4.5H15M4.5 15v4.5H9M19.5 15v4.5H15"/>',
  torch: '<path d="M13.5 3 6 13.5h5.2L10.5 21 18 10.5h-5.2Z"/>',
  plus: '<path d="M12 5.5v13M5.5 12h13"/>',
  minus: '<path d="M5.5 12h13"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11.3v4.9M12 7.9v.1"/>',
  sync: '<path d="M19.5 10.5A7.7 7.7 0 0 0 5.6 8M4.5 13.5A7.7 7.7 0 0 0 18.4 16M5.2 4v4.2h4.2M18.8 20v-4.2h-4.2"/>',
  key: '<circle cx="8" cy="16" r="4"/><path d="m11 13 8.5-8.5M15.5 8.5l3 3"/>',
  logout: '<path d="M13.5 4.5h-7a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h7M10 12h10M16.5 8.5 20 12l-3.5 3.5"/>',
  trash: '<path d="M4.5 6.8h15M9 6.8V4.5h6v2.3M6.3 6.8 7.2 20h9.6l.9-13.2M10.2 10.8v5.4M13.8 10.8v5.4"/>',
  download: '<path d="M12 4v11M7.5 10.8 12 15.3l4.5-4.5M4.5 19.8h15"/>',
  upload: '<path d="M12 15.5V4.5M7.5 9 12 4.5 16.5 9M4.5 19.8h15"/>',
  trophy: '<path d="M8 4h8v6a4 4 0 0 1-8 0ZM8 6H4.5c0 3 1.4 4.8 3.9 5M16 6h3.5c0 3-1.4 4.8-3.9 5M12 14v3.5M8.5 20.3h7"/>',
} as const;

export type IconName = keyof typeof PATHS;

/** Ikona k textu (čtečky ji přeskočí, význam musí nést text nebo aria-label prvku kolem). */
export function icon(name: IconName): SVGSVGElement {
  const box = document.createElement("template");
  box.innerHTML = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${PATHS[name]}</svg>`;
  return box.content.firstElementChild as SVGSVGElement;
}
