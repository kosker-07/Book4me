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
   Do not rewrite web/assets/header-unified.svg — the CSS background already
   references the restored corporate file (S1-160c). */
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

/* Corporate live-wave, adapted from corporate-site (#b4b-header-wave).
   The canvas is the live layer. The SVG stays a CSS background so the
   e2e still sees header-unified.svg and the artwork file is never rewritten.
   prefers-reduced-motion paints one static frame and does not animate. */
(() => {
  const nav = document.querySelector("header .nav");
  if (!nav) return;
  const header = nav.closest("header");
  const canvas = document.createElement("canvas");
  canvas.className = "b4b-siri-wave";
  canvas.setAttribute("aria-hidden", "true");
  nav.prepend(canvas);
  const context = canvas.getContext("2d");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let width, height, originX, originY, menuX, frame;
  let pointer = 0, target = 0, response = 0, strength = 0;
  let scrolling = false;
  let scrollIdleFrame = 0;
  const strands = [
    { amplitude: 0.105, speed: 1.19, phase: 0, stroke: "255,65,87", width: 1.35, offset: 0 },
    { amplitude: 0.081, speed: 1.02, phase: 1.8, stroke: "250,26,59", width: 1.05, offset: 5 },
    { amplitude: 0.069, speed: 0.87, phase: 3.7, stroke: "255,124,137", width: 0.75, offset: -5 },
  ];

  function resize() {
    const navRect = nav.getBoundingClientRect();
    const headerRect = header.getBoundingClientRect();
    const scale = Math.min(devicePixelRatio || 1, 2);
    ({ width, height } = navRect);
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    context.setTransform(scale, 0, 0, scale, 0, 0);
    originX = headerRect.left - navRect.left + header.clientHeight * 1222 / 512;
    originY = headerRect.top - navRect.top + header.clientHeight * 246 / 512;
    const menu = [...nav.querySelectorAll("nav,.mobile.btn")].find((el) => el.getClientRects().length);
    menuX = menu ? menu.getBoundingClientRect().left - navRect.left : width;
    if (motion.matches) paint(0);
  }

  function point(strand, u, time) {
    const entry = Math.min(1, u * 9);
    const envelope = Math.sin(Math.PI * u) ** 0.78;
    const signal = 0.67 * Math.sin(u * 18 - time * strand.speed + strand.phase)
      + 0.23 * Math.sin(u * 31 + time * 0.58 + strand.phase)
      + 0.1 * Math.sin(u * 8 - time * 0.31);
    return originY + entry * strand.offset + signal * strand.amplitude * height * envelope
      - 5 * strength * envelope * Math.exp(-(((originX + u * (width - originX) - pointer) / 150) ** 2));
  }

  function paint(time) {
    context.clearRect(0, 0, width, height);
    const length = width - originX;
    if (length <= 1) return;
    const fadeStart = Math.max(0, Math.min(1, (menuX - originX - 17) / length));
    const fadeEnd = Math.min(1, fadeStart + Math.min(0.2, 90 / length));
    for (const strand of strands) {
      const gradient = context.createLinearGradient(originX, 0, width, 0);
      gradient.addColorStop(0, "rgba(" + strand.stroke + ",.80)");
      gradient.addColorStop(fadeStart, "rgba(" + strand.stroke + ",.91)");
      gradient.addColorStop(fadeEnd, "rgba(" + strand.stroke + ",.27)");
      gradient.addColorStop(1, "rgba(" + strand.stroke + ",0)");
      context.beginPath();
      context.moveTo(originX, originY);
      const steps = Math.ceil(length / 2);
      for (let i = 1; i <= steps; i++) {
        const u = i / steps;
        context.lineTo(originX + u * length, point(strand, u, time));
      }
      context.strokeStyle = gradient;
      context.lineWidth = strand.width;
      context.lineCap = "round";
      context.shadowColor = "#ff2347";
      context.shadowBlur = 7;
      context.stroke();
    }
    context.shadowBlur = 0;
  }

  function animate(ms) {
    pointer += (target - pointer) * 0.13;
    strength += (response - strength) * 0.11;
    if (!scrolling) paint(ms * 0.001);
    frame = requestAnimationFrame(animate);
  }
  function applyMotion() {
    cancelAnimationFrame(frame);
    if (motion.matches) {
      strength = 0;
      paint(0);
    } else frame = requestAnimationFrame(animate);
  }
  window.addEventListener("scroll", () => {
    scrolling = true;
    cancelAnimationFrame(scrollIdleFrame);
    let idleFrames = 0;
    function settle() {
      if (++idleFrames >= 8) { scrolling = false; return; }
      scrollIdleFrame = requestAnimationFrame(settle);
    }
    scrollIdleFrame = requestAnimationFrame(settle);
  }, { passive: true });
  resize();
  new ResizeObserver(resize).observe(nav);
  document.fonts.ready.then(resize);
  header.addEventListener("pointermove", (event) => {
    target = event.clientX - nav.getBoundingClientRect().left;
    if (!response && strength < 0.05) pointer = target;
    response = 1;
  });
  header.addEventListener("pointerleave", () => { response = 0; });
  motion.addEventListener("change", applyMotion);
  applyMotion();
})();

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
