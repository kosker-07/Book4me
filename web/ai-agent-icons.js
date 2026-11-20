export const agents = [
  { name: 'ATLAS', id: 'owner-assistant' },
  { name: 'GUARD' },
  { name: 'YIELD', id: 'pricing' },
  { name: 'DESK', id: 'reservations' },
  { name: 'LEDGER', id: 'accounting' },
  { name: 'LINK', id: 'integrations' },
  { name: 'SCOUT' },
  { name: 'CARE' },
];

const baseIcon = new URL('./assets/bed4book-ai-icon.png', import.meta.url).href;

export function agentIcon(agent, source = baseIcon) {
  const { name } = agent;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="80 75 1085 1110" class="ai-agent-icon" aria-hidden="true">
  <defs><clipPath id="ai-frame-${name}"><rect x="104" y="97" width="1036" height="1060" rx="294"/></clipPath></defs>
  <style>
    @media (prefers-reduced-motion: no-preference) {
      .ai-agent-glass { animation: ai-agent-glow 4s ease-in-out infinite alternate; }
    }
    @keyframes ai-agent-glow { from { opacity: 0; } to { opacity: .56; } }
  </style>
  <image href="${source}" width="1254" height="1254" clip-path="url(#ai-frame-${name})"/>
  <rect class="ai-agent-glass" x="112" y="105" width="1020" height="1044" rx="286"
    fill="none" stroke="#ff645b" stroke-width="10" opacity="0"/>
  <g fill="#fff" font-family="Arial, sans-serif" font-weight="bold" text-anchor="middle" direction="ltr">
    <text x="852" y="758" font-size="${name.length > 5 ? 88 : 107}">${name}</text>
    <text x="852" y="860" font-size="75">AI</text>
  </g>
  <path d="M684 833h97m142 0h97" stroke="#ff2921" stroke-width="8" stroke-linecap="round"/>
</svg>`;
}
