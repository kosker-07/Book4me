/* SITE-R2 interactions. Plain JS, no dependency, no network. Each effect pauses off-screen and is off under prefers-reduced-motion. */
(function () {
  "use strict";
  var reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var $ = function (s, r) { return (r || document).querySelector(s); }, $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  // top bar height on scroll (64 -> 56), only on change
  var bar = $("#siteBar");
  if (bar) { var tick = function () { bar.classList.toggle("scrolled", window.scrollY > 40); }; window.addEventListener("scroll", tick, { passive: true }); tick(); }

  // phone menu closes on a link / Escape
  var menu = $(".menu");
  if (menu) { menu.addEventListener("click", function (e) { if (e.target.closest(".panel a")) menu.removeAttribute("open"); }); document.addEventListener("keydown", function (e) { if (e.key === "Escape") menu.removeAttribute("open"); }); }

  // reveal: opacity 0->1 + translateY 16->0, 600 ms ease-out, 80 ms stagger inside a group, once
  var groups = new Map();
  $$(".reveal").forEach(function (el) { var p = el.parentElement; var i = groups.get(p) || 0; groups.set(p, i + 1); el.style.setProperty("--d", Math.min(i, 6) * 80 + "ms"); });
  if (reduced || !("IntersectionObserver" in window)) $$(".reveal").forEach(function (el) { el.classList.add("in"); });
  else { var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }); }, { threshold: 0.12, rootMargin: "0px 0px -6% 0px" }); $$(".reveal").forEach(function (el) { io.observe(el); }); }

  // moving light on the dividers, only while visible
  if (!reduced && "IntersectionObserver" in window) { var ro = new IntersectionObserver(function (es) { es.forEach(function (e) { e.target.classList.toggle("on", e.isIntersecting); }); }); $$(".rule").forEach(function (el) { ro.observe(el); }); }

  // edge light: the card border glows where the pointer is (150 ms fade, pointer only)
  if (!reduced) $$("[data-edge]").forEach(function (el) { el.addEventListener("pointermove", function (e) { var r = el.getBoundingClientRect(); el.style.setProperty("--mx", (e.clientX - r.left) + "px"); el.style.setProperty("--my", (e.clientY - r.top) + "px"); }, { passive: true }); });

  // quick search tabs: the red ink slides 240 ms; Hotel is the live one, Transfer is a preview, Flight is disabled. The form only sends the user to the panel login.
  var tabs = $(".tabs");
  if (tabs) {
    var ink = $(".tab-ink", tabs), buttons = $$("button", tabs);
    var place = function (b) { ink.style.setProperty("--x", b.offsetLeft + "px"); ink.style.setProperty("--w", b.offsetWidth + "px"); };
    var current = buttons[0]; place(current); window.addEventListener("resize", function () { place(current); });
    buttons.forEach(function (b) { b.addEventListener("click", function () { if (b.disabled) return; buttons.forEach(function (x) { x.setAttribute("aria-selected", String(x === b)); }); current = b; place(b); var f = $(".qform"); if (f) f.dataset.tab = b.dataset.tab; }); });
  }
  var form = $(".qform");
  if (form) form.addEventListener("submit", function (e) {
    e.preventDefault();
    var q = new URLSearchParams(); new FormData(form).forEach(function (v, k) { if (String(v).trim() !== "") q.set(k, v); });
    if (form.dataset.tab && form.dataset.tab !== "hotel") q.set("tab", form.dataset.tab);
    location.href = form.dataset.app + "?" + q.toString(); // the search stays in the link; the panel shows the results after sign-in
  });

  // "how it works": the line draws itself with the scroll (scrub), each node lights when reached
  var flow = $(".flow");
  if (flow) {
    var draw = $(".flow-draw", flow), nodes = $$(".node", flow), wrap = flow.closest(".flow-wrap");
    var update = function () { var r = wrap.getBoundingClientRect(), vh = window.innerHeight; var p = Math.max(0, Math.min(1, (vh * 0.85 - r.top) / (vh * 0.55))); draw.style.setProperty("--p", reduced ? 1 : p.toFixed(3)); nodes.forEach(function (n, i) { n.classList.toggle("on", reduced || p >= i / (nodes.length - 1) - 0.02); }); };
    var raf = 0, visible = true;
    new IntersectionObserver(function (es) { visible = es[0].isIntersecting; if (visible) update(); }).observe(wrap);
    window.addEventListener("scroll", function () { if (!visible || raf) return; raf = requestAnimationFrame(function () { raf = 0; update(); }); }, { passive: true }); update();
  }

  // ATLAS bubble: panel opens with a 180 ms scale + fade; real example questions only, no answers
  var bubble = $(".bubble"), panel = $("#atlasPanel");
  if (bubble && panel) {
    var set = function (open) { panel.hidden = !open; bubble.setAttribute("aria-expanded", String(open)); };
    bubble.addEventListener("click", function () { set(panel.hidden); });
    $(".bp-close", panel).addEventListener("click", function () { set(false); bubble.focus(); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !panel.hidden) { set(false); bubble.focus(); } });
  }
})();
