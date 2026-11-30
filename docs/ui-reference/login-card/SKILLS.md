# Skills proof: #912 login card (PR #1178)
## ui-ux-pro-max
- Commands: `search.py "login form remember me forgot password apply link" --design-system --persist -p BED4BOOK --page login-card`; `"remember me checkbox privacy password" --domain ux`.
- Persisted: `docs/design/login-card-ui-ux-pro-max/` (design-system folder). Applied: remember-me stores the e-mail only, never the password (`app.js` login block); the forgot-password help is a toggle with `aria-expanded` (`.login-forgot`), help text visible on demand.
## taste-skill (rule, screen, selector)
- One main action per screen: the card keeps one primary button, the apply link is a quiet text link (login screen, `.login-apply`, `.login-apply a`).
- Equal edges / one rhythm: remember-me and forgot sit on one row with `justify-content:space-between` (`.login-row`); spacing uses the shared `--space-3/--space-4` tokens.
- Plain copy, verb + object: "Sign in", "Forgot password?", "No account? Apply" (`login.*` keys).
## design-motion-principles
- Frequency gate: login is once a session; no animation added (no `transition`/`animation` in `.login-row`, `.login-forgot`, `.login-apply`). Hover/press come from the shared button tokens. Reduced motion: nothing to reduce.
## Screenshots before / after (1440, 390)
`before-1440.jpg` `before-390.jpg` (head of #1157 line) -> `after-1440.jpg` `after-390.jpg` (help toggle open). Earlier TR/EN shots: `docs/ui-reference/login-card/login-card-*.jpg`.
