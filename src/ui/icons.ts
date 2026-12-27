const icons: Record<string, string> = {
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.1 9.2a2.9 2.9 0 1 1 4.9 2.1c-1.4 1-2 1.2-2 2.6m0 3.2h.01"/>',
  maximize: '<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>',
  minimize: '<path d="M4 9h5V4m11 5h-5V4M9 20v-5H4m11 5v-5h5"/>',
  sliders: '<path d="M4 6h7m4 0h5M4 12h3m4 0h9M4 18h10m4 0h2"/><circle cx="13" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="16" cy="18" r="2"/>',
  sunrise: '<path d="M3 18h18M5 22h14M7 18a5 5 0 0 1 10 0M12 3v5m-8 4 2 2m12 0 2-2"/>',
  sunset: '<path d="M3 18h18M6 21h12M8 18a4 4 0 0 1 8 0M12 3v5m-2-2 2 2 2-2M5 10l2 2m12-2-2 2"/>',
  water: '<path d="M3 8c2.2 0 2.2-2 4.5-2S9.8 8 12 8s2.2-2 4.5-2S18.8 8 21 8M3 13c2.2 0 2.2-2 4.5-2s2.3 2 4.5 2 2.2-2 4.5-2 2.3 2 4.5 2M3 18c2.2 0 2.2-2 4.5-2s2.3 2 4.5 2 2.2-2 4.5-2 2.3 2 4.5 2"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  moon: '<path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z"/>',
  aurora: '<path d="M3 16c3-10 6-10 9-5s6 4 9-4M3 20c3-10 6-10 9-5s6 4 9-4"/>',
  noctilucent: '<path d="M3 7c3-2 5 2 9 0s6-2 9 0M3 11c3-2 5 2 9 0s6-2 9 0M6 15c2-1.3 4 1.3 6 0s4-1.3 6 0M3 20h18"/>',
  nacreous: '<path d="M2 12c4-6 16-6 20 0-4 6-16 6-20 0Zm4 0c3-3 9-3 12 0-3 3-9 3-12 0Z"/>',
  flashlight: '<path d="M8 3h8v4l-2 4v9a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1v-9L8 7Zm0 4h8m-6 7h4"/>',
  cloud: '<path d="M7 18a4.5 4.5 0 1 1 .9-8.9 5.5 5.5 0 0 1 10.6 1.6A3.7 3.7 0 0 1 18 18Z"/>',
  snowflake: '<path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 4l3 3 3-3M9 20l3-3 3 3M3.6 10.6l4.1-1.1-1.1-4.1m13.8 8-4.1 1.1 1.1 4.1M6.6 18.6l1.1-4.1-4.1-1.1m13.8-8-1.1 4.1 4.1 1.1"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  leaf: '<path d="M20 4c1 8-2.5 14-8 14a6 6 0 0 1-6-6c0-5 6.5-7.5 14-8ZM4 20l9-9"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
  colors: '<circle cx="9" cy="9" r="5"/><circle cx="15" cy="9" r="5"/><circle cx="12" cy="15" r="5"/>',
  reset: '<path d="M5 10a7 7 0 1 1 2.1 7.4M5 5v5h5"/>',
  book: '<path d="M12 5.5C9.4 3.9 6.4 3.4 3 4v14c3.4-.6 6.4-.1 9 1.5 2.6-1.6 5.6-2.1 9-1.5V4c-3.4-.6-6.4-.1-9 1.5Zm0 0v14"/>',
  pin: '<path d="M19 10c0 5-7 10-7 10s-7-5-7-10a7 7 0 0 1 14 0Z"/><circle cx="12" cy="10" r="2"/>',
  footprints: '<path d="M4 7c0-2.5 1.1-4 2.6-4 1.6 0 2.7 1.7 2.7 3.7v2.5H4.4L4 7Zm.7 5h4.1l-.3 1.8c-.2 1-1 1.7-2 1.7s-1.7-.8-1.7-1.8L4.7 12ZM15 11c0-2.5 1.1-4 2.6-4 1.6 0 2.7 1.7 2.7 3.7v2.5h-5L15 11Zm.7 5h4.1l-.3 1.8c-.2 1-1 1.7-2 1.7s-1.7-.8-1.7-1.8l-.1-1.7Z"/>',
  mouse: '<rect x="6" y="3" width="12" height="18" rx="6"/><path d="M12 6v4"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 7.5-2 6-5 3 2-6 5-3Z" fill="currentColor"/>',
  pause: '<path d="M9 5v14m6-14v14"/>',
  lantern: '<path d="M9 7V5a3 3 0 0 1 6 0v2M6 8h12M6 21h12M8 8l-1 13m9-13 1 13m-5-10v7m-2-4h4"/>',
};

export function drawIcon(node: HTMLElement, name: string) {
  node.querySelector('svg')?.remove();
  node.insertAdjacentHTML('afterbegin', `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`);
}
export function mountIcons() {
  document.querySelectorAll<HTMLElement>('[data-icon]').forEach(node => drawIcon(node, node.dataset.icon!));
}
