# UI-COMPACT-1 (#1412): Skills used

**ui-ux-pro-max** (UX domain): *Form Labels* (visible labels kept, smaller), *Error Messages* (errors keep the `role=alert` toast, only "Kaydedildi" became a small auto-hiding note), *Touch Spacing* (>= 6 px between row buttons, 24-32 px controls on desktop; phones use the existing stacked table with full-width cells), *Preserve Input After Failed Submit* (unchanged). Density: dashboard-style tables, 4 px row padding, 12-13 px type.
**taste-skill house rules:** no caption under visuals, equal content edges; **design-motion-principles:** the only motion is the 150 ms toast fade-in (off under `prefers-reduced-motion`); the "⋯" menu has no animation (high-frequency control).

## What changed
1. **Rooms = one row each** (`tr.hd-room-row`): name on one line (truncated, full name in the tooltip), adults / children as small columns, status chip. **Price plans nest under their room** (`tr.hd-plan-row`). Düzenle / Pasif|Aktif / Sil sit in the room's **"⋯"** menu; Takvim / Yayınlar / Düzenle / Sil in the plan's "⋯" menu; "+ Fiyat planı" stays one click away. Every action keeps its `data-testid`.
2. **Kontratlar = compact table** (contract, currency, market-rule count, status, action). The server's contract list has no market name, so the column shows the number of market rules. The **Yeni kontrat form opens only from "+ Yeni kontrat"**.
3. **"Kaydedildi" toast**: small, bottom right, leaves after ~2 s, never over content; errors keep the normal toast.
4. **One shared density change** in `styles.css` (tokens `--space-*`, `--text-*`, `--d-card-pad`, `--d-control-h`, `--d-btn-h`), no page overrides. The hotel edit card, forms, tables and headings shrink together. The inventory calendar (large) now follows the rooms and contracts instead of pushing them below the fold. Empty hotel location shows the placeholder "Şehir / bölge" instead of "-" (an empty field leaves the stored value alone).
5. **Contract import**: "Son yüklemeler" list + Download unchanged. **Report for the owner/lead:** the preview shows test rows (`qa-preview.xlsx`); they are data, not UI, and were left alone.

## Tests
`tests/e2e/ui-compact.e2e.mjs` (new, registered in the web workflow): row count and height, truncation + tooltip, menu open / Escape / outside click / placement, every action id present, contracts table + "+ Yeni kontrat" toggle, location placeholder, toast size / position / auto-hide, density tokens, 390 px (no sideways scroll, menu inside the screen).
**CHANGED on purpose (steps, not assertions), marked in the code:** `hotel-inventory.e2e.mjs` and `own-sale-ui.e2e.mjs` now find rooms / plans as table rows, open the "⋯" menu (`planAction`) and click "+ Yeni kontrat" first; every assertion is unchanged. All 29 mocked web e2e specs pass (three needed a rerun after a browser-launch flake; all three pass alone on the unchanged `ui/preview` and on this branch).

## Known
Phones keep the existing stacked-table layout (label / value per cell), so a hotel with many rooms is a long page there; a dedicated phone row design was not asked for. Screenshots: `before-*` / `after-*` for hotel-detail and contract-import at 1440 and 390.
