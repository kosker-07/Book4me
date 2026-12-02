// The eight AI agents. Visible names have no "4" (ATLAS, GUARD, YIELD, DESK, LEDGER, LINK, SCOUT, CARE); the internal ids keep theirs.
// One design language for all eight: the same dark glass rounded square with a red neon edge, the bottom wave, a white spark, one
// stroke glyph (regular weight, round caps, as in the ui-ux-pro-max icon rules) and the agent's name written on the icon.
// ATLAS is the owner's own icon (web/assets/bed4book-ai-icon.png, byte-identical to docs/design/atlas-icon-owner-2026-11-25.png).
export const agents = [
  { name: 'ATLAS', id: 'owner-assistant' },
  { name: 'GUARD', id: '4guard' },
  { name: 'YIELD', id: 'pricing' },
  { name: 'DESK', id: 'reservations' },
  { name: 'LEDGER', id: 'accounting' },
  { name: 'LINK', id: 'integrations' },
  { name: 'SCOUT', id: '4scout' },
  { name: 'CARE' },
];

const baseIcon = new URL('./assets/bed4book-ai-icon.png', import.meta.url).href;

// 24 x 24 glyph grids, drawn with the same stroke
const GLYPHS = {
  GUARD: '<path d="M12 3l7 3v5c0 5-3.2 8.2-7 10-3.8-1.8-7-5-7-10V6z"/><path d="M8.8 12.2l2.2 2.2 4.2-4.4"/>',
  YIELD: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  DESK: '<path d="M4 6h16v14H4z"/><path d="M4 10h16M8 3v4M16 3v4"/><path d="M9 15l2 2 4-4"/>',
  LEDGER: '<path d="M5 3h14v18H5z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  LINK: '<path d="M10 14a4 4 0 0 0 5.6 0l3-3a4 4 0 0 0-5.6-5.6l-1 1"/><path d="M14 10a4 4 0 0 0-5.6 0l-3 3a4 4 0 0 0 5.6 5.6l1-1"/>',
  SCOUT: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/>',
  CARE: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
};

export function agentIcon(agent, source = baseIcon, frameId = 'ai-frame-' + agent.name, { showName = true } = {}) {
  const { name } = agent;
  const label = showName
    ? `<text x="622" y="1018" font-size="${name.length > 5 ? 104 : 124}" fill="#fff" stroke="#0a0a0c" stroke-width="16" stroke-linejoin="round" paint-order="stroke" font-family="Arial, sans-serif" font-weight="bold" text-anchor="middle" direction="ltr">${name}</text>`
    : '';
  const frame = `<rect class="ai-agent-glass" x="112" y="105" width="1020" height="1044" rx="286" fill="none" stroke="#ff645b" stroke-width="10" opacity="0"/>`;
  const head = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="80 75 1085 1110" class="ai-agent-icon" aria-hidden="true"><defs><clipPath id="${frameId}"><rect x="104" y="97" width="1036" height="1060" rx="294"/></clipPath>`;
  if (name === 'ATLAS' || !GLYPHS[name]) {
    return `${head}</defs><image href="${source}" width="1254" height="1254" clip-path="url(#${frameId})"/>${frame}${label}</svg>`;
  }
  return `${head}<linearGradient id="${frameId}-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#241013"/><stop offset="1" stop-color="#060607"/></linearGradient></defs>
  <g clip-path="url(#${frameId})">
    <rect x="104" y="97" width="1036" height="1060" fill="url(#${frameId}-bg)"/>
    <path d="M104 905C300 830 470 990 640 940S960 840 1140 900V1157H104z" fill="#ff2921" opacity=".16"/>
    <path d="M104 940C300 880 470 1020 640 975S960 890 1140 940" fill="none" stroke="#ff4a40" stroke-width="7" opacity=".85"/>
  </g>
  <rect x="104" y="97" width="1036" height="1060" rx="294" fill="none" stroke="#ff2921" stroke-width="16"/>
  <rect x="112" y="105" width="1020" height="1044" rx="286" fill="none" stroke="#ff8a82" stroke-width="3" opacity=".7"/>
  <g transform="translate(382 270) scale(20)" fill="none" stroke="#ff3b30" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${GLYPHS[name]}</g>
  <path d="M900 280l14 52 52 14-52 14-14 52-14-52-52-14 52-14z" fill="#fff"/>
  ${frame}${label}</svg>`;
}
