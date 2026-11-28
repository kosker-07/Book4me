/* Header wave: copied verbatim from web/header.js (the app header block, itself adapted from this site). prefers-reduced-motion paints one static frame. Needs: header > .nav containing a <nav>. */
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
