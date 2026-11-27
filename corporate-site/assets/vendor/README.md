# Vendored files for the home-page globe (self-hosted, no runtime request to any other host)

| File | Source | Licence |
|---|---|---|
| `three.module.min.js` | `three@0.160.1` (npm package, `build/three.module.min.js`), pinned | MIT, see `three.LICENSE` |
| `world.geojson` | `holtzy/D3-graph-gallery` `DATA/world.geojson` (country outlines), the same file the original globe (commit 7bbeee4) fetched at runtime | The repository is MIT-licensed (`holtzy/D3-graph-gallery`); the underlying outlines are generic world-country geometry, original provenance not verified here |

Loaded only by `assets/globe.js`, after first paint and only when the globe is near the viewport. The SVG poster `assets/globe.svg` stays as the fallback for reduced motion, no WebGL, a failed load and phones (<= 700 px).
