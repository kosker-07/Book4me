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

/* Corporate live-wave (UI-R2): Siri-style ribbons that start at the logo and run to the end of the header.
   The canvas is the live layer. The SVG stays a CSS background so the e2e still sees header-unified.svg
   and the artwork file is never rewritten. The ribbons lean towards the pointer, a click sends a wave
   along the line and typing in the header search makes the line listen (more energy). prefers-reduced-motion
   paints one static frame and neither animates nor reacts. */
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
  let pointer = 0, target = 0, pointerY = 0, targetY = 0, response = 0, strength = 0, energy = 0, energyTarget = 0;
  let scrolling = false;
  let scrollIdleFrame = 0;
  const ripples = [];
  // Five translucent ribbons in the brand red (plus a white highlight), blended additively.
  const ribbons = [
    { rgb: "255,48,66", amp: 0.30, k1: 9, k2: 21, speed: 0.95, phase: 0, width: 2.2, drift: 0 },
    { rgb: "227,6,19", amp: 0.26, k1: 7, k2: 17, speed: 0.78, phase: 1.7, width: 3.0, drift: 4 },
    { rgb: "255,120,132", amp: 0.22, k1: 11, k2: 26, speed: 1.12, phase: 3.1, width: 1.6, drift: -4 },
    { rgb: "150,0,14", amp: 0.34, k1: 5, k2: 13, speed: 0.55, phase: 4.4, width: 4.2, drift: 7 },
    { rgb: "255,235,238", amp: 0.16, k1: 13, k2: 29, speed: 1.3, phase: 5.6, width: 1.0, drift: -7 },
  ];
  const passes = [[4.5, 0.10], [2.2, 0.22], [1, 0.95]]; // glow, body, bright core: [width factor, alpha]

  function resize() {
    const navRect = nav.getBoundingClientRect();
    const headerRect = header.getBoundingClientRect();
    const scale = Math.min(devicePixelRatio || 1, 2);
    // S1-372 (#1577 step 7): the canvas is a thin band on the bar's bottom edge (CSS), so the ribbons never run behind the logo or the controls
    const band = canvas.getBoundingClientRect();
    ({ width, height } = band);
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    context.setTransform(scale, 0, 0, scale, 0, 0);
    originX = headerRect.left - navRect.left + header.clientHeight * 1222 / 512;
    originY = height / 2; // the middle of the bottom band
    if (!pointerY) pointerY = targetY = originY;
    const menu = [...nav.querySelectorAll("nav,.mobile.btn")].find((el) => el.getClientRects().length);
    menuX = menu ? menu.getBoundingClientRect().left - navRect.left : width;
    if (motion.matches) paint(0);
  }

  function rippleAt(x, time) {
    let sum = 0;
    for (const p of ripples) {
      const age = time - p.t;
      if (age < 0 || age > 3) continue;
      const d = (x - (p.x + age * 520)) / 70;
      sum += Math.sin(d * 5.8) * Math.exp(-d * d) * Math.exp(-age * 1.1);
    }
    return sum;
  }

  function point(ribbon, u, time) {
    const x = originX + u * (width - originX);
    const envelope = Math.sin(Math.PI * u) ** 0.8; // zero at the logo and at the end, widest in between
    const breathe = 0.82 + 0.18 * Math.sin(time * 0.55 + ribbon.phase);
    const bulge = Math.exp(-(((x - pointer) / 170) ** 2));
    const signal = 0.62 * Math.sin(u * ribbon.k1 - time * ribbon.speed + ribbon.phase)
      + 0.28 * Math.sin(u * ribbon.k2 + time * ribbon.speed * 0.63 + ribbon.phase * 1.7)
      + 0.1 * Math.sin(u * 3.1 - time * 0.37);
    const swing = ribbon.amp * height * 0.42 * breathe * (1 + 0.9 * energy) * (1 + 1.4 * strength * bulge);
    const y = originY + Math.min(1, u * 8) * ribbon.drift
      + (signal * swing + rippleAt(x, time) * ribbon.amp * height * 0.5 + (pointerY - originY) * 0.32 * strength * bulge) * envelope;
    return Math.max(4, Math.min(height - 4, y));
  }

  function paint(time) {
    context.clearRect(0, 0, width, height);
    const length = width - originX;
    if (length <= 1) return;
    const fadeStart = Math.max(0, Math.min(1, (menuX - originX - 17) / length));
    const fadeEnd = Math.min(1, fadeStart + Math.min(0.2, 90 / length));
    const steps = Math.ceil(length / 3);
    context.globalCompositeOperation = "lighter";
    context.lineCap = "round";
    context.lineJoin = "round";
    for (const ribbon of ribbons) {
      const gradient = context.createLinearGradient(originX, 0, width, 0);
      gradient.addColorStop(0, "rgba(" + ribbon.rgb + ",0.55)");
      gradient.addColorStop(Math.min(0.08, fadeStart), "rgba(" + ribbon.rgb + ",1)");
      gradient.addColorStop(fadeStart, "rgba(" + ribbon.rgb + ",0.95)");
      gradient.addColorStop(fadeEnd, "rgba(" + ribbon.rgb + ",0.4)");
      gradient.addColorStop(1, "rgba(" + ribbon.rgb + ",0)");
      const path = new Path2D();
      path.moveTo(originX, originY);
      for (let i = 1; i <= steps; i++) {
        const u = i / steps;
        path.lineTo(originX + u * length, point(ribbon, u, time));
      }
      context.strokeStyle = gradient;
      for (const [factor, alpha] of passes) {
        context.globalAlpha = alpha;
        context.lineWidth = ribbon.width * factor;
        context.stroke(path);
      }
    }
    context.globalAlpha = 1;
    context.globalCompositeOperation = "source-over";
  }

  function animate(ms) {
    const time = ms * 0.001;
    pointer += (target - pointer) * 0.13;
    pointerY += (targetY - pointerY) * 0.13;
    strength += (response - strength) * 0.11;
    energy += (energyTarget - energy) * 0.06;
    energyTarget *= 0.985;
    while (ripples.length && time - ripples[0].t > 3) ripples.shift();
    if (!scrolling) paint(time);
    frame = requestAnimationFrame(animate);
  }
  function applyMotion() {
    cancelAnimationFrame(frame);
    if (motion.matches) {
      strength = 0;
      energy = 0;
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
    if (motion.matches) return;
    const rect = nav.getBoundingClientRect();
    target = event.clientX - rect.left;
    const bandRect = canvas.getBoundingClientRect(); // the pull stays inside the bottom band (S1-372)
    targetY = Math.max(0, Math.min(bandRect.height, event.clientY - bandRect.top));
    if (!response && strength < 0.05) { pointer = target; pointerY = targetY; }
    response = 1;
  });
  header.addEventListener("pointerleave", () => { response = 0; });
  header.addEventListener("pointerdown", (event) => {
    if (motion.matches) return;
    ripples.push({ x: event.clientX - nav.getBoundingClientRect().left, t: performance.now() * 0.001 });
    energyTarget = Math.max(energyTarget, 0.6);
  });
  header.addEventListener("input", () => { if (!motion.matches) energyTarget = 1; });
  header.addEventListener("focusin", () => { if (!motion.matches) energyTarget = Math.max(energyTarget, 0.5); });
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
