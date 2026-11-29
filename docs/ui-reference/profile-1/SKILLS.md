# UI-PROFILE-1 (#1544, owner decision 29 Nov, S1-350 / S1-321): Skills used

**ui-ux-pro-max** (UX domain): *Read-only data* (a definition list, no inputs), *Honest empty states* (a field the server does not send says so, never a guess), *Navigation* (one click from the header user menu; a page without permission says why at its address), *Accessibility* (headings, lists, `lang` / RTL).
**taste-skill house rules:** only what the owner listed: identity, language, departments, own permissions. **design-motion-principles:** no motion.

## What changed
1. **Profile card at the top of Hesabım:** name, e-mail, role, language, departments, the modules the user may view (the read-only own-permission view of Users and permissions is reused, not rebuilt). Read-only.
2. **Hesabım is open to every signed-in user** and the header user menu has "Profile": before, a back-office user outside Management could not reach their own account page.
3. **After a page reload the menu keeps the user's departments:** `/api/me` (#985) carries departments and modules; the session alone did not, so the department filter (S1-014) was lost on reload.
4. **"No access" at the address** of an operator page outside the user's departments (S1-321) instead of a silent jump to the dashboard.

## Not done (server): listed for the tech lead
- **Name and e-mail** are not in `/api/me` or `/api/auth/session` (also not in #985): the profile says "not sent by the server yet". Needs a server field (task to create).
- **Page-level permission:** #985 sends module names in each department template's own vocabulary with no page mapping, so pages are filtered by department membership only; every page of an allowed department stays visible. Pages waiting for a page-level permission: all routes of every operator department (menu table in s130-menu).

## Tests
New `tests/e2e/profile.e2e.mjs` (back office + DMC, en 1440 + ar 390): profile facts, read-only, e-mail "not sent", reachable from the user menu, no-access page at its own address, menu by department.
Screenshots: `before-` / `after-` account at 1440 and 390.
