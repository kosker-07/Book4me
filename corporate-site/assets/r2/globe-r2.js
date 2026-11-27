/* SITE-R2 hero globe (WebGL, three.js self-hosted in assets/vendor): slow rotation, red route arcs that draw in (2.5 s) with travelling light pulses (3.2 s loop),
   pulsing city points (2.4 s), pointer parallax / tilt and scroll reaction. Loaded after first paint, only near the viewport, only on desktop widths, never under
   prefers-reduced-motion; it pauses off-screen and when the tab is hidden. The static poster (assets/r2/globe-poster.svg) is the fallback. Nothing leaves the site. */
(function () {
  "use strict";
  var base = document.currentScript.src.replace(/[^/]*$/, ""), root = base.replace(/r2\/$/, "");
  var host = document.querySelector("[data-globe]"); if (!host) return;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || matchMedia("(max-width: 700px)").matches) return;
  var probe = document.createElement("canvas"); if (!(probe.getContext("webgl2") || probe.getContext("webgl"))) return;
  var started = false;
  function start() {
    if (started) return; started = true;
    import(root + "vendor/three.module.min.js").then(function (T) { return fetch(root + "vendor/world.geojson").then(function (r) { if (!r.ok) throw Error(r.status); return r.json(); }).then(function (geo) { build(T, geo); }); }).catch(function () { /* the poster stays */ });
  }
  function build(T, geo) {
    var stage = document.createElement("div"); stage.className = "globe-stage"; stage.setAttribute("role", "img"); stage.setAttribute("aria-label", host.getAttribute("data-label") || "");
    var scene = new T.Scene(), camera = new T.PerspectiveCamera(36, 1, 0.1, 100); camera.position.set(0, 0, 5.4);
    var renderer = new T.WebGLRenderer({ alpha: true, antialias: false, powerPreference: "high-performance" }); renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75)); stage.appendChild(renderer.domElement);
    var tilt = new T.Group(), spin = new T.Group(); scene.add(tilt); tilt.add(spin);
    function ll(lat, lon, r) { var phi = (90 - lat) * Math.PI / 180, th = (lon + 180) * Math.PI / 180; return new T.Vector3(-r * Math.sin(phi) * Math.cos(th), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(th)); }
    // globe body, rim glow, graticule, country borders
    spin.add(new T.Mesh(new T.SphereGeometry(1.5, 64, 48), new T.MeshBasicMaterial({ color: 0x0a0508 })));
    var rim = new T.Mesh(new T.SphereGeometry(1.62, 64, 48), new T.MeshBasicMaterial({ color: 0xe30613, transparent: true, opacity: 0.09, side: T.BackSide })); tilt.add(rim);
    function line(pts, c, o) { return new T.Line(new T.BufferGeometry().setFromPoints(pts), new T.LineBasicMaterial({ color: c, transparent: true, opacity: o })); }
    var pts, i, j;
    for (i = -60; i <= 60; i += 30) { pts = []; for (j = -180; j <= 180; j += 4) pts.push(ll(i, j, 1.505)); spin.add(line(pts, 0xe94360, 0.14)); }
    for (i = -150; i < 180; i += 30) { pts = []; for (j = -88; j <= 88; j += 4) pts.push(ll(j, i, 1.505)); spin.add(line(pts, 0xe94360, 0.1)); }
    var border = new T.LineBasicMaterial({ color: 0xff3b4d, transparent: true, opacity: 0.8 });
    function outline(ring) { var out = [], cur = [], last = null; ring.forEach(function (c) { var v = ll(c[1], c[0], 1.503); if (last && last.distanceTo(v) > 0.9) { if (cur.length > 1) out.push(cur); cur = []; } cur.push(v); last = v; }); if (cur.length > 1) out.push(cur); return out; }
    geo.features.forEach(function (f) { var g = f.geometry; if (!g) return; var polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : []; polys.forEach(function (p) { p.forEach(function (ring) { outline(ring).forEach(function (l) { spin.add(new T.Line(new T.BufferGeometry().setFromPoints(l), border)); }); }); }); });
    // cities: hub Antalya, routes to the others; each point pulses (2.4 s), each route draws in (2.5 s) and carries a light pulse (3.2 s loop)
    var hub = [36.9, 30.7], cities = [[25.2, 55.27], [51.5, -0.12], [30.04, 31.24], [1.35, 103.82], [40.7, -74], [41.0, 28.98]];
    var dot = new T.MeshBasicMaterial({ color: 0xffffff }), pulses = [], arcs = [];
    function city(c, big) { var v = ll(c[0], c[1], 1.52), m = new T.Mesh(new T.SphereGeometry(big ? 0.032 : 0.024, 12, 12), dot); m.position.copy(v); spin.add(m); var ring = new T.Mesh(new T.RingGeometry(0.03, 0.036, 32), new T.MeshBasicMaterial({ color: 0xff2a38, transparent: true, opacity: 0.9, side: T.DoubleSide })); ring.position.copy(ll(c[0], c[1], 1.525)); ring.lookAt(ring.position.clone().multiplyScalar(2)); spin.add(ring); pulses.push({ ring: ring, off: Math.random() * 2.4 }); }
    city(hub, true); cities.forEach(function (c) { city(c, false); });
    var a0 = ll(hub[0], hub[1], 1.52), headMat = new T.MeshBasicMaterial({ color: 0xffffff });
    cities.forEach(function (c, k) {
      var b = ll(c[0], c[1], 1.52), ang = a0.angleTo(b), mid = a0.clone().add(b).normalize().multiplyScalar(1.52 + 0.28 + ang * 0.34);
      var curve = new T.QuadraticBezierCurve3(a0, mid, b), all = curve.getPoints(90), geom = new T.BufferGeometry().setFromPoints(all);
      var mat = new T.LineBasicMaterial({ color: 0xff2a38, transparent: true, opacity: 0.95 }); var ln = new T.Line(geom, mat); geom.setDrawRange(0, 0); spin.add(ln);
      var head = new T.Mesh(new T.SphereGeometry(0.026, 10, 10), headMat), halo = new T.Mesh(new T.SphereGeometry(0.06, 12, 12), new T.MeshBasicMaterial({ color: 0xff2a38, transparent: true, opacity: 0.35 })); spin.add(head); spin.add(halo);
      arcs.push({ curve: curve, geom: geom, n: all.length, head: head, halo: halo, delay: 0.3 + k * 0.25, off: k * 0.55 });
    });
    // pointer parallax (lerp 0.06 / frame) and scroll reaction
    var px = 0, py = 0, tx = 0, ty = 0, scrollY0 = window.scrollY, sv = 0;
    window.addEventListener("pointermove", function (e) { tx = (e.clientX / innerWidth - 0.5); ty = (e.clientY / innerHeight - 0.5); }, { passive: true });
    window.addEventListener("scroll", function () { var d = window.scrollY - scrollY0; scrollY0 = window.scrollY; sv += d * 0.0016; }, { passive: true });
    var drag = false, last = 0;
    stage.addEventListener("pointerdown", function (e) { drag = true; last = e.clientX; stage.setPointerCapture(e.pointerId); }); stage.addEventListener("pointermove", function (e) { if (drag) { spin.rotation.y += (e.clientX - last) * 0.006; last = e.clientX; } }); ["pointerup", "pointercancel"].forEach(function (n) { stage.addEventListener(n, function () { drag = false; }); });
    function resize() { var w = Math.max(1, stage.clientWidth), h = Math.max(1, stage.clientHeight); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
    host.appendChild(stage); new ResizeObserver(resize).observe(stage); resize();
    var visible = true; new IntersectionObserver(function (es) { visible = es[0].isIntersecting; }).observe(host);
    var clock = new T.Clock();
    spin.rotation.y = 2.2; spin.rotation.x = 0.1;
    function frame() {
      requestAnimationFrame(frame); if (!visible || document.hidden) return;
      var t = clock.getElapsedTime();
      if (!drag) spin.rotation.y += 0.0016; spin.rotation.y += sv; sv *= 0.9;
      px += (tx - px) * 0.06; py += (ty - py) * 0.06; tilt.rotation.y = px * 0.35; tilt.rotation.x = py * 0.25;
      var hp = Math.min(1, window.scrollY / Math.max(1, innerHeight)); host.style.opacity = String(1 - hp * 0.6); // the globe fades as the hero leaves
      pulses.forEach(function (p) { var u = ((t + p.off) % 2.4) / 2.4; p.ring.scale.setScalar(1 + u * 2.6); p.ring.material.opacity = 0.9 * (1 - u); });
      arcs.forEach(function (a) {
        var drawU = Math.min(1, Math.max(0, (t - a.delay) / 2.5)); a.geom.setDrawRange(0, Math.max(0, Math.round(a.n * (1 - Math.pow(1 - drawU, 3)))));
        if (drawU >= 1) { var u = (((t - a.delay - 2.5) + a.off) % 3.2) / 3.2; var pos = a.curve.getPoint(u < 0 ? 0 : u); a.head.position.copy(pos); a.halo.position.copy(pos); a.head.visible = a.halo.visible = true; } else a.head.visible = a.halo.visible = false;
      });
      renderer.render(scene, camera);
    }
    frame(); host.classList.add("is-live");
  }
  var go = function () { new IntersectionObserver(function (es, o) { if (es[0].isIntersecting) { o.disconnect(); start(); } }, { rootMargin: "200px" }).observe(host); };
  if ("requestIdleCallback" in window) requestIdleCallback(go, { timeout: 2000 }); else setTimeout(go, 800);
})();
