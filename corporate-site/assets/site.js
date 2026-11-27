/* BED4BOOK corporate site: header height on scroll (as the app) and the phone menu. No tracking, no analytics, no external requests. */
(function () {
  var header = document.getElementById("siteHeader");
  if (header) {
    var onScroll = function () {
      var y = window.scrollY;
      if (y > 120) header.classList.add("scrolled");
      else if (y < 8) header.classList.remove("scrolled");
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }
  var menu = document.querySelector(".menu");
  if (menu) {
    menu.addEventListener("click", function (event) { if (event.target.closest(".panel a")) menu.removeAttribute("open"); });
    document.addEventListener("keydown", function (event) { if (event.key === "Escape") menu.removeAttribute("open"); });
  }
  // the header wave (a verbatim copy of the app's) starts after first paint, in idle time: it never competes with the first screen
  var idle = document.querySelector("script[data-idle-src]");
  if (idle) {
    var load = function () { var script = document.createElement("script"); script.src = idle.getAttribute("data-idle-src"); document.body.appendChild(script); };
    var later = function () { if ("requestIdleCallback" in window) requestIdleCallback(load, { timeout: 1500 }); else setTimeout(load, 300); };
    if (document.readyState === "complete") later(); else window.addEventListener("load", later, { once: true });
  }
})();
