import { api } from "./service.js";
import { t } from "./i18n.js";
import { bookingDetail } from "./app.js";

/* Floating panels (global search, bell, user menu): fixed to the viewport and anchored under their button, so no ancestor
   overflow or stacking context can clip or cover them; mirrored in RTL; clamped to the viewport on every width. */
function placePanel(button, panel) {
  if (!button || !panel || panel.hidden || panel.classList.contains("hidden")) return;
  const margin = 8;
  panel.style.right = "auto";
  panel.style.left = "0px";
  panel.style.top = "0px";
  const base = panel.getBoundingClientRect(); // offset of the containing block, if any
  const rtl = getComputedStyle(document.documentElement).direction === "rtl";
  const rect = button.getBoundingClientRect();
  const width = Math.min(panel.offsetWidth || 320, window.innerWidth - margin * 2);
  let left = rtl ? rect.left : rect.right - width;
  left = Math.max(margin, Math.min(left, window.innerWidth - margin - width));
  const top = Math.min(rect.bottom + margin, window.innerHeight - margin - 48);
  panel.style.left = left - base.left + "px";
  panel.style.top = top - base.top + "px";
  panel.style.maxHeight = Math.max(160, window.innerHeight - top - margin) + "px";
  panel.style.overflowY = "auto";
}
const openPanels = new Set();
function trackPanel(button, panel, open) {
  if (open) openPanels.add([button, panel]);
  else for (const pair of [...openPanels]) if (pair[1] === panel) openPanels.delete(pair);
  if (open) {
    placePanel(button, panel);
    document.dispatchEvent(new CustomEvent("b4b:panel-open", { detail: panel.id }));
  }
}
const replaceOpenPanels = () => { for (const [button, panel] of openPanels) placePanel(button, panel); };
window.addEventListener("resize", replaceOpenPanels);
window.addEventListener("scroll", replaceOpenPanels, { passive: true });

/* Header behaviour for /app. External file: /app CSP is script-src 'self'.
   Do not rewrite web/assets/header-waves.svg — the CSS background already
   references the corporate wave gradient (S1.34 / #1601). */
(function () {
  const header = document.getElementById("appHeader");
  if (!header) return;
  function onScroll() {
    // Update immediately: deferring the class change to an animation frame
    // delays the CSS transition under heavy canvas/ResizeObserver activity.
    const y = window.scrollY;
    if (y > 120) header.classList.add("scrolled");
    else if (y < 8) header.classList.remove("scrolled");
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();
})();

/* S1.34 / #1601: thin red wave line now comes from corporate-site/header-waves.svg as a CSS background.
   The canvas animation is removed; the SVG line is static and respects prefers-reduced-motion via CSS. */

(function () {
  const searchBtn = document.getElementById("globalSearchBtn");
  const searchBox = document.getElementById("globalSearchBox");
  const searchInput = document.getElementById("globalSearchInput");
  const searchStatus = document.getElementById("globalSearchStatus");
  const searchResults = document.getElementById("globalSearchResults");
  let searchTimer;
  let activeSearch;
  let displayedQuery;
  const bellBtn = document.getElementById("bellBtn");
  const bellPanel = document.getElementById("bellPanel");
  const aiBtn = document.getElementById("aiAssistBtn");

  function setOpen(button, panel, open) {
    if (!button || !panel) return;
    panel.classList.toggle("hidden", !open);
    panel.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
    trackPanel(button, panel, open);
    if (panel === searchBox && !open) {
      resetSearch();
      searchInput.value = "";
    }
  }

  searchBtn?.addEventListener("click", () => {
    const open = searchBox.classList.contains("hidden");
    setOpen(searchBtn, searchBox, open);
    setOpen(bellBtn, bellPanel, false);
    if (open) searchBox.querySelector("input")?.focus();
  });
  function resetSearch() {
    clearTimeout(searchTimer);
    activeSearch?.abort();
    activeSearch = undefined;
    displayedQuery = undefined;
    searchStatus.textContent = "";
    searchResults.replaceChildren();
  }

  async function searchBookings(query) {
    if (activeSearch || displayedQuery === query) return;
    const request = new AbortController();
    activeSearch = request;
    searchStatus.textContent = t("globalSearch.loading");

    try {
      const params = new URLSearchParams({ q: query });
      const { items } = await api("/api/search?" + params, { signal: request.signal });
      if (request.signal.aborted) return;
      displayedQuery = query;
      searchStatus.textContent = items.length ? "" : t("globalSearch.empty");
      for (const booking of items) {
        const row = document.createElement("li");
        const link = document.createElement("a");
        link.href = "#";
        link.textContent = [
          booking.booking_no,
          [booking.guest_first_name, booking.guest_last_name].filter(Boolean).join(" "),
          booking.hotel_name,
          booking.check_in,
          booking.status,
        ].filter(Boolean).join(" · ");
        link.addEventListener("click", async (event) => {
          event.preventDefault();
          try {
            await bookingDetail(booking.id);
            setOpen(searchBtn, searchBox, false);
          } catch {
            searchStatus.textContent = t("globalSearch.detailError");
          }
        });
        row.append(link);
        searchResults.append(row);
      }
    } catch (error) {
      if (request.signal.aborted) return;
      searchStatus.textContent = t(error.code === "SEARCH_QUERY_TOO_SHORT"
        ? "globalSearch.minimum"
        : "globalSearch.error");
    } finally {
      if (activeSearch === request) activeSearch = undefined;
    }
  }

  searchInput?.addEventListener("input", () => {
    resetSearch();
    const query = searchInput.value.trim();
    if (query.length >= 2) searchTimer = setTimeout(() => searchBookings(query), 300);
    else if (query) searchStatus.textContent = t("globalSearch.minimum");
  });
  searchBox?.addEventListener("submit", (event) => {
    event.preventDefault();
    clearTimeout(searchTimer);
    const query = searchInput.value.trim();
    if (query.length >= 2) void searchBookings(query);
    else searchStatus.textContent = t("globalSearch.minimum");
  });
  bellBtn?.addEventListener("click", () => {
    const open = bellPanel.classList.contains("hidden");
    setOpen(bellBtn, bellPanel, open);
    setOpen(searchBtn, searchBox, false);
  });
  aiBtn?.addEventListener("click", () => {
    setOpen(searchBtn, searchBox, false);
    setOpen(bellBtn, bellPanel, false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    const searchOpen = searchBox && !searchBox.hidden;
    const bellOpen = bellPanel && !bellPanel.hidden;
    if (!searchOpen && !bellOpen) return;
    event.preventDefault();
    setOpen(searchBtn, searchBox, false);
    setOpen(bellBtn, bellPanel, false);
    (searchOpen ? searchBtn : bellBtn)?.focus();
  });
  document.addEventListener("click", (event) => {
    if (!searchBox?.hidden && !searchBox.contains(event.target) && !searchBtn?.contains(event.target))
      setOpen(searchBtn, searchBox, false);
    if (!bellPanel?.hidden && !bellPanel.contains(event.target) && !bellBtn?.contains(event.target))
      setOpen(bellBtn, bellPanel, false);
  });
  document.addEventListener("b4b:panel-open", (event) => {
    if (event.detail !== "globalSearchBox") setOpen(searchBtn, searchBox, false);
    if (event.detail !== "bellPanel") setOpen(bellBtn, bellPanel, false);
  });
})();

(() => {
  const menu = document.getElementById("userMenu");
  const toggle = document.getElementById("userMenuToggle");
  const panel = document.getElementById("userMenuPanel");

  function setOpen(open) {
    panel.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    trackPanel(toggle, panel, open);
  }
  document.addEventListener("b4b:panel-open", (event) => {
    if (event.detail !== "userMenuPanel" && !panel.hidden) setOpen(false);
  });

  toggle.addEventListener("click", () => setOpen(panel.hidden));
  menu.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || panel.hidden || event.defaultPrevented) return;
    event.preventDefault();
    setOpen(false);
    toggle.focus();
  });
  menu.addEventListener("focusout", (event) => {
    if (event.relatedTarget && !menu.contains(event.relatedTarget)) setOpen(false);
  });
  document.addEventListener("click", (event) => {
    if (!menu.contains(event.target)) setOpen(false);
  });
})();
