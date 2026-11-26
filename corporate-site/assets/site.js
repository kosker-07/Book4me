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
})();
