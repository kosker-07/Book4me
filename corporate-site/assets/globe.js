/* BED4BOOK corporate site: the original WebGL globe (commit 7bbeee4): rotating 3D globe, GeoJSON country borders, flight routes, aircraft, drag to turn.
   Everything is self-hosted (assets/vendor/three.module.min.js, assets/vendor/world.geojson): no request leaves the site.
   Loaded after first paint and only when the globe is near the viewport; the SVG poster (assets/globe.svg) stays as the fallback
   for reduced motion, no WebGL, a failed load and phones (<= 700 px, to keep mobile performance). */
(function () {
  var base = document.currentScript.src.replace(/[^/]*$/, ""); // the folder of this script, so the English page (../assets/) works too
  var host = document.querySelector("[data-globe]");
  if (!host) return;
  var reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var phone = matchMedia("(max-width: 700px)").matches;
  if (reduced || phone) return;
  var canvasTest = document.createElement("canvas");
  if (!(canvasTest.getContext("webgl2") || canvasTest.getContext("webgl"))) return;
  var started = false;
  function start() {
    if (started) return; started = true;
    import(base + "vendor/three.module.min.js").then(function (THREE) { return fetch(base + "vendor/world.geojson").then(function (r) { if (!r.ok) throw Error("GeoJSON " + r.status); return r.json(); }).then(function (geo) { build(THREE, geo); }); }).catch(function () { /* the SVG poster stays */ });
  }
  function build(THREE, geo) {
    var stage = document.createElement("div"); stage.className = "b4b-webgl-globe"; stage.setAttribute("role", "img"); stage.setAttribute("aria-label", host.getAttribute("data-label") || "3D globe");
    var scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100); camera.position.set(0, 0, 5.1);
    var renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "high-performance" }); renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.outputColorSpace = THREE.SRGBColorSpace; stage.appendChild(renderer.domElement);
    var root = new THREE.Group(); scene.add(root); scene.add(new THREE.AmbientLight(0xffffff, 0.75));
    var light = new THREE.DirectionalLight(0xffc4c8, 2.2); light.position.set(-3, 4, 6); scene.add(light);
    root.add(new THREE.Mesh(new THREE.SphereGeometry(1.55, 72, 48), new THREE.MeshPhongMaterial({ color: 0x1a0914, shininess: 45, specular: 0xb82d49 })));
    root.add(new THREE.Mesh(new THREE.SphereGeometry(1.59, 72, 48), new THREE.MeshBasicMaterial({ color: 0xff2447, transparent: true, opacity: 0.075, side: THREE.BackSide })));
    function latLon(lat, lon, r) { var phi = (90 - lat) * Math.PI / 180, theta = (lon + 180) * Math.PI / 180; return new THREE.Vector3(-r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta)); }
    var grid = new THREE.Group(), i, pts; root.add(grid);
    function line(points, color, opacity) { return new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color: color, transparent: true, opacity: opacity })); }
    for (var lat = -60; lat <= 60; lat += 30) { pts = []; for (var lon = -180; lon <= 180; lon += 3) pts.push(latLon(lat, lon, 1.565)); grid.add(line(pts, 0xe94360, 0.16)); }
    for (var lo = -150; lo < 180; lo += 30) { pts = []; for (var la = -88; la <= 88; la += 3) pts.push(latLon(la, lo, 1.565)); grid.add(line(pts, 0xe94360, 0.12)); }
    var border = new THREE.LineBasicMaterial({ color: 0xff4c64, transparent: true, opacity: 0.88 });
    function outline(ring) { var lines = [], cur = [], last = null; for (var k = 0; k < ring.length; k++) { var v = latLon(ring[k][1], ring[k][0], 1.562); if (last && last.distanceTo(v) > 1) { if (cur.length > 1) lines.push(cur); cur = []; } cur.push(v); last = v; } if (cur.length > 1) lines.push(cur); return lines; }
    geo.features.forEach(function (f) { var g = f.geometry; if (!g) return; var polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : []; polys.forEach(function (p) { p.forEach(function (ring) { outline(ring).forEach(function (l) { root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(l), border)); }); }); }); });
    var hubs = [[36.9, 30.7], [25.2, 55.27], [51.5, -0.12], [30.04, 31.24], [1.35, 103.82], [40.7, -74]];
    var red = new THREE.MeshBasicMaterial({ color: 0xff3a55 }), glow = new THREE.MeshBasicMaterial({ color: 0xff7080, transparent: true, opacity: 0.3 });
    hubs.forEach(function (h) { var v = latLon(h[0], h[1], 1.575), m = new THREE.Mesh(new THREE.SphereGeometry(0.027, 10, 10), red); m.position.copy(v); root.add(m); var o = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 12), glow); o.position.copy(v); root.add(o); });
    var planes = [];
    function airplane() { var g = new THREE.Group(), body = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.16, 3), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide })); body.rotation.x = Math.PI / 2; g.add(body); g.add(new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.008, 0.034), new THREE.MeshBasicMaterial({ color: 0xffdce1 }))); var tail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.008, 0.024), new THREE.MeshBasicMaterial({ color: 0xff8fa2 })); tail.position.z = 0.06; g.add(tail); g.scale.setScalar(1.25); return g; }
    for (i = 1; i < hubs.length; i++) { var a = latLon(hubs[0][0], hubs[0][1], 1.59), b = latLon(hubs[i][0], hubs[i][1], 1.59), angle = a.angleTo(b), count = 70, points = []; for (var j = 0; j <= count; j++) { var t = j / count; points.push(a.clone().lerp(b, t).normalize().multiplyScalar(1.59 + Math.sin(Math.PI * t) * (0.15 + angle * 0.12))); } var curve = new THREE.CatmullRomCurve3(points); root.add(line(curve.getPoints(120), 0xff3654, 0.9)); var plane = airplane(); root.add(plane); planes.push({ plane: plane, curve: curve, offset: i * 0.19, speed: 0.032 + i * 0.006 }); }
    var dragging = false, prev = 0;
    stage.addEventListener("pointerdown", function (e) { dragging = true; prev = e.clientX; stage.setPointerCapture(e.pointerId); });
    stage.addEventListener("pointermove", function (e) { if (!dragging) return; root.rotation.y += (e.clientX - prev) * 0.006; prev = e.clientX; });
    stage.addEventListener("pointerup", function () { dragging = false; }); stage.addEventListener("pointercancel", function () { dragging = false; });
    function resize() { var w = Math.max(1, stage.clientWidth), h = Math.max(1, stage.clientHeight); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
    host.appendChild(stage); new ResizeObserver(resize).observe(stage); resize();
    var clock = new THREE.Clock(), visible = true, forward = new THREE.Vector3(0, 0, -1);
    new IntersectionObserver(function (entries) { visible = entries[0].isIntersecting; }).observe(host);
    function frame() {
      requestAnimationFrame(frame); if (!visible || document.hidden) return;
      var time = clock.getElapsedTime(); if (!dragging) { root.rotation.y += 0.0017; root.rotation.x = Math.sin(time * 0.2) * 0.045; }
      planes.forEach(function (p) { var u = (time * p.speed + p.offset) % 1, pos = p.curve.getPointAt(u), next = p.curve.getPointAt(Math.min(0.999, u + 0.002)); p.plane.position.copy(pos); p.plane.quaternion.setFromUnitVectors(forward, next.clone().sub(pos).normalize()); });
      renderer.render(scene, camera);
    }
    frame(); host.classList.add("is-live");
  }
  // after first paint: idle time, and only when the globe is near the viewport
  var go = function () { new IntersectionObserver(function (entries, obs) { if (entries[0].isIntersecting) { obs.disconnect(); start(); } }, { rootMargin: "200px" }).observe(host); };
  if ("requestIdleCallback" in window) requestIdleCallback(go, { timeout: 2500 }); else setTimeout(go, 1200);
})();
