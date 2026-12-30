const P: Record<string, string> = {
  bike: '<circle cx="5.5" cy="16.5" r="3.7"/><circle cx="18.5" cy="16.5" r="3.7"/><path d="M5.5 16.5 9 9h6.2l3.3 7.5M9 9l3 7.5L15.2 9M12 16.5H5.5M7.6 6.6H10M15.2 9l-.9-3H17"/>',
  walk: '<circle cx="12.6" cy="4.2" r="1.7" fill="currentColor" stroke="none"/><path d="M12.4 8.2 11 14l3.2 2.6 1 4.4M11 14l-1.4 3.4L7 21M12.4 8.2 8.8 10l-.9 3.2M12.4 8.2l2.2 3 3 .9"/>',
  push: '<circle cx="5" cy="17.5" r="3"/><circle cx="16.5" cy="17.5" r="3"/><path d="m5 17.5 3-6h5.5l3 6M8 11.5l2.6 6M20.8 6.5 19 12.4l1.4 8"/><circle cx="21" cy="4" r="1.4" fill="currentColor" stroke="none"/>',
  bus: '<rect x="4.5" y="4" width="15" height="14" rx="2.6"/><path d="M4.5 12.4h15M8 18v2M16 18v2M8 15.3h.01M16 15.3h.01M9 6.6h6"/>',
  subway: '<rect x="5" y="3.5" width="14" height="14.5" rx="4"/><path d="M5 11.6h14M8.7 14.8h.01M15.3 14.8h.01M8.5 18 6.6 20.8M15.5 18l1.9 2.8M12 3.5v8"/>',
  rail: '<rect x="5" y="3.5" width="14" height="14.5" rx="3"/><path d="M5 10h14M8.7 14.3h.01M15.3 14.3h.01M8.5 18 6.6 20.8M15.5 18l1.9 2.8"/>',
  ferry: '<path d="M3.5 13.5 12 11l8.5 2.5-2 5h-13zM6.5 12.4V7.5h11v4.9M10 7.5V4.2h4v3.3M3 21c1.5 0 1.5-1 3-1s1.5 1 3 1 1.5-1 3-1 1.5 1 3 1 1.5-1 3-1 1.5 1 3 1"/>',
  pin: '<path d="M12 21.2s6.6-6 6.6-11.1a6.6 6.6 0 0 0-13.2 0c0 5.1 6.6 11.1 6.6 11.1z"/><circle cx="12" cy="10" r="2.3"/>',
  swap: '<path d="M8 4v15.5M8 19.5 4.6 16M8 19.5l3.4-3.5M16 20V4.5M16 4.5 12.6 8M16 4.5 19.4 8"/>', close: '<path d="m6 6 12 12M18 6 6 18"/>', back: '<path d="M19.5 12H5M11 5.5 4.5 12l6.5 6.5"/>',
  sliders: '<path d="M4 7.5h9M18 7.5h2M4 16.5h2M11 16.5h9"/><circle cx="15.5" cy="7.5" r="2.4"/><circle cx="8.5" cy="16.5" r="2.4"/>',
  locate: '<circle cx="12" cy="12" r="6.2"/><path d="M12 2.5v3.3M12 18.2v3.3M2.5 12h3.3M18.2 12h3.3"/><circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/>',
  go: '<path d="M20.5 3.5 3.8 10.6l6.7 2.9 2.9 6.7z"/>', play: '<path d="M7.5 5v14l11-7z"/>', pause: '<path d="M8.5 5v14M15.5 5v14"/>', clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5.2l3.3 2"/>', down: '<path d="m6 9.5 6 6 6-6"/>',
  lock: '<rect x="5" y="10.5" width="14" height="9.5" rx="2"/><path d="M8.2 10.5V7.7a3.8 3.8 0 0 1 7.6 0v2.8M12 14.3v2.2"/>', dock: '<path d="M6 21V7.5a3.5 3.5 0 0 1 7 0V9M3.5 21h17M13 9l2.5 2.5M17.5 21v-6.5M15 14.5h5"/>', hill: '<path d="m3 18.5 6-10 4 6 2.5-3.5 5.5 7.5z"/>', warn: '<path d="M12 4 2.8 19.5h18.4zM12 10v4.3M12 17h.01"/>',
  phone: '<rect x="7" y="2.8" width="10" height="18.4" rx="2.4"/><path d="M10.8 18.4h2.4"/>', desk: '<rect x="3" y="4.5" width="18" height="12" rx="1.8"/><path d="M8.5 20h7M12 16.5V20"/>', check: '<path d="m5 12.8 4.5 4.5L19.5 7"/>', plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>',
  straight: '<path d="M12 21V4M12 4 6.5 9.5M12 4l5.5 5.5"/>', right: '<path d="M7 21v-8.5a3 3 0 0 1 3-3h8.5M14 5l4.5 4.5L14 14"/>', left: '<path d="M17 21v-8.5a3 3 0 0 0-3-3H5.5M10 5 5.5 9.5 10 14"/>', bearR: '<path d="M8 21v-7l8.5-8.5M9.8 5.2h7v7"/>', bearL: '<path d="M16 21v-7L7.5 5.500M14.200 5.2h-7v7"/>', flag: '<path d="M6 21V4M6 4.500h11.500l-2.500 4 2.500 4H6"/>', traffic: '<path d="M4 16.500v-3l2-5h12l2 5v3zM4 13.500h16M7.500 16.500v2M16.500 16.500v2M8 11h.01M16 11h.01M9 5.500h6"/>',
};
export const icon = (n: string, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[n] ?? ''}</svg>`;
export const turnIcon = (t: number) => { const a = Math.abs(t); return a < 25 ? 'straight' : a < 55 ? (t > 0 ? 'bearR' : 'bearL') : t > 0 ? 'right' : 'left'; };
