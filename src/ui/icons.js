// 统一图标：24×24、2px 圆头描边、currentColor；以真实工具/物件轮廓表达含义
const S = (body, extra = '') =>
  `<svg viewBox="0 0 24 24" class="ic" ${extra} fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  roller: S('<rect x="3" y="3.5" width="14" height="5" rx="1.5" fill="currentColor" fill-opacity=".18"/><path d="M17 6h2.5v5.5H11V15"/><rect x="9.5" y="15" width="3" height="6" rx="1"/>'),
  trowel: S('<path d="M5 14l7-7 5 5-7 7z" fill="currentColor" fill-opacity=".18"/><path d="M14.5 9.5l5-5"/><path d="M3 21l3-3"/>'),
  bucket: S('<path d="M5 8h14l-1.4 11.2a2 2 0 0 1-2 1.8H8.4a2 2 0 0 1-2-1.8z" fill="currentColor" fill-opacity=".18"/><path d="M5 8a7 5 0 0 1 14 0"/><path d="M8 12h8"/>'),
  tilebox: S('<rect x="3" y="7" width="18" height="12" rx="1.5" fill="currentColor" fill-opacity=".18"/><path d="M3 11h18M9 7v4M15 7v4"/>'),
  trash: S('<path d="M5 7h14"/><path d="M9 7V4.5h6V7"/><path d="M6.5 7l1 13h9l1-13" fill="currentColor" fill-opacity=".18"/><path d="M10 11v6M14 11v6"/>'),
  truck: S('<path d="M2 6h11v10H2z" fill="currentColor" fill-opacity=".18"/><path d="M13 9h4.5l3.5 4v3h-8"/><circle cx="6" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>'),
  sofa: S('<path d="M4 11V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3"/><path d="M2 12a2 2 0 0 1 4 0v2h12v-2a2 2 0 0 1 4 0v5H2z" fill="currentColor" fill-opacity=".18"/><path d="M4 17v2M20 17v2"/>'),
  hand: S('<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11M11 10V4.5a1.5 1.5 0 0 1 3 0V11M14 10.5V6a1.5 1.5 0 0 1 3 0v8a6 6 0 0 1-6 6h-.5a6 6 0 0 1-5-2.7L3.3 14a1.5 1.5 0 0 1 2.4-1.8L8 15"/>'),
  down: S('<path d="M12 4v11"/><path d="M7 10l5 5 5-5"/><path d="M5 20h14"/>'),
  place: S('<rect x="4" y="9" width="16" height="10" rx="1.5" stroke-dasharray="3 2.5"/><path d="M12 2v8"/><path d="M9 7l3 3 3-3"/>'),
  dip: S('<path d="M6 11h12l-1.2 8.4a2 2 0 0 1-2 1.6H9.2a2 2 0 0 1-2-1.6z" fill="currentColor" fill-opacity=".18"/><path d="M12 3v7"/><path d="M9 3h6"/>'),
  rack: S('<path d="M4 3v18M20 3v18M4 8h16M4 14h16M4 20h16"/><rect x="7" y="9.5" width="4" height="4" rx=".6" fill="currentColor" fill-opacity=".25"/><rect x="13" y="15.5" width="4" height="4" rx=".6" fill="currentColor" fill-opacity=".25"/>'),
  back: S('<path d="M9 14l-5-5 5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>'),
  check: S('<path d="M5 12.5l4.5 4.5L19 7"/>'),
  cross: S('<path d="M6 6l12 12M18 6L6 18"/>'),
  pause: S('<path d="M9 5v14M15 5v14"/>'),
  play: S('<path d="M7 4.5v15l12-7.5z" fill="currentColor"/>'),
  blueprint: S('<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H18v14H5.5A1.5 1.5 0 0 0 4 19.5z" fill="currentColor" fill-opacity=".14"/><path d="M4 19.5A1.5 1.5 0 0 0 5.5 21H20V6"/><path d="M8 8h6v6H8z"/>'),
  close: S('<path d="M6 6l12 12M18 6L6 18"/>'),
  retry: S('<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v5h5"/>'),
  home: S('<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-5h4v5"/>'),
  next: S('<path d="M5 12h13"/><path d="M13 6l6 6-6 6"/>'),
  sound: S('<path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" fill-opacity=".18"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>'),
  mute: S('<path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" fill-opacity=".18"/><path d="M17 9l5 5M22 9l-5 5"/>'),
  lock: S('<rect x="5" y="10" width="14" height="10" rx="2" fill="currentColor" fill-opacity=".18"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>'),
  house: S('<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10" fill="currentColor" fill-opacity=".18"/>'),
  clock: S('<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>'),
  unstuck: S('<path d="M12 3v6M12 15v6M3 12h6M15 12h6"/><circle cx="12" cy="12" r="2"/>'),
  sun: S('<circle cx="12" cy="12" r="4.2" fill="currentColor" fill-opacity=".25"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/>'),
  moon: S('<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z" fill="currentColor" fill-opacity=".25"/>'),
  sunrise: S('<path d="M4 18h16M7 18a5 5 0 0 1 10 0"/><path d="M12 4v5M9.5 6.5L12 4l2.5 2.5M4.5 11.5l1.5 1M19.5 11.5l-1.5 1"/>'),
  sunset: S('<path d="M4 18h16M7 18a5 5 0 0 1 10 0"/><path d="M12 9V4M9.5 6.5L12 9l2.5-2.5M4.5 11.5l1.5 1M19.5 11.5l-1.5 1"/>'),
  eye: S('<path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
};

export function icon(name, cls = '') {
  const svg = ICONS[name] || '';
  return cls ? svg.replace('class="ic"', `class="ic ${cls}"`) : svg;
}
