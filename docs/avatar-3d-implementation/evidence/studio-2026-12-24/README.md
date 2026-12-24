# Turtleand character study

This study compared three complete sets across the six existing identities. Each model starts from the corresponding resting drawing. After this comparison, [Wildwood was selected for all six stages](../wildwood-2026-12-24/README.md).

[Full figures and drawings](lineup.webp) · [Six details and drawings](details.webp) · [Live comparison](review.webp) · [Paired close-up](paired.webp) · [Twilight](twilight.webp) · [Spanish mobile](mobile.webp)

## Art direction

| Set | Character and surfaces | Motion and trade-off |
| --- | --- | --- |
| A · Sunlit | Round cheeks, broad amber or green irises, softly curved shell seams and warm enamel | An eager lift and a second quick blink. The wide eyes give the later versions a gentler expression. |
| B · Wildwood | Smaller eyes, fine overlapping scales, uneven shell growth lines and warmer machined details | A slower head settle and a single blink during each short tour stop. The extra texture is clearest in a close-up and carries the highest transfer cost. |
| C · Prism | A firmer brow, beveled plates, bright cut edges and angular housings | A quicker change of attention and a wink on a cheek tap. The strongest highlight crosses the map at some angles. |

The opening view turns the face slightly toward the viewer to show both eyes. In the current gallery framing the new models occupy slightly less vertical space. This leaves room for the inspection hint on a narrow screen. The unseen side continues the shell divisions and the stance. The headset, wrist display and compass stay on one side. The same olive brow, closed smile, cheek spots, broad muzzle and three exposed gold toes carry through the six drawings. The brows and eye openings vary by stage.

| Identity | Detail to check against the drawing |
| --- | --- |
| v0.0.1 · The Genesis Shell | Honey-gold skin, olive brow, amber iris, plain chestnut shell and spotted feet |
| v0.0.2 · The Quantum Shell | Green tracery and a separate illuminated underside |
| v0.0.3 · The Tech Nomad | Cyan inlays, three wrist indicators and a horizontal bar |
| v0.0.4 · The Network Visitor | A curved ear signal and a two-bar wrist terminal |
| v0.1.0 · The Hydraulic Brace | A low stance, four silver guards, joint lights and exposed nails |
| v0.1.1 · The Frontier Cartographer | Fine routes crossing the main circuits, waypoints and a four-point compass |

Each self-contained GLB includes the model, textures and an eight-second `Idle` clip. The review adds a shared orbit, separate detail pivots, pointer tracking, facial reactions, a wave from the tapped surface, animated instrument lights, a soft glow and two lighting setups. Those interactions belong to the reviewer. The production comparisons below show the exported models and HDR under the existing Portal controller.

## Review in Portal

[Desktop EN](portal-desktop.webp) and [390 px ES](portal-mobile.webp) compare the current gallery, A, B and C from left to right. The desktop crops use the same central region. The narrow crops show the full viewer area. The [filmstrip](filmstrip.webp) uses original renders of the candidates in A, B, C rows. The seven views per model include the opening angle, front, each side, back and both elevation limits. See [Sunlit](orbits-A.webp), [Wildwood](orbits-B.webp), [Prism](orbits-C.webp) and the [recorded angles](angles.json).

Three disposable optimized Astro clients used the gallery code from `6a08a26` with one complete candidate set, six matching thumbnails and a shared candidate HDR in each build. All 18 compiled model digests and the HDR matched the frozen exports. Gallery tests ran in muted Chrome 159.0.8154.113 with Playwright 1.62.1, ANGLE Metal and an Apple M5 Max. The server delivered gzip on loopback. External font connections were unavailable to the candidate clients. This covers desktop Chrome and mobile emulation. The additional browser checks below cover the standalone review. Physical phones and Safari remain untested.

### Size and startup

| Set | Max GLB bytes | Max triangles | Max meshes | Max materials |
| --- | ---: | ---: | ---: | ---: |
| A | 1,227,352 | 44,216 | 30 | 19 |
| B | 1,343,744 | 45,740 | 33 | 20 |
| C | 1,284,760 | 45,500 | 32 | 20 |

All 18 files were below 1.3 MiB, 65,000 triangles and 50 meshes. The [inventory](inventory.json) includes per-file bytes, counts and digests. The [Khronos validator](khronos.json) reported zero errors and zero warnings. Its 159 informational messages concern texture dimensions that are not powers of two.

Three fresh browser contexts per build and profile measured selection to gallery-ready for v0.1.1, starting with the 2D gallery open. The table shows medians. Desktop used 1440 × 1000 at DPR 1. The throttled 390 × 844 profile used DPR 2, a 10 Mbit/s download, 80 ms latency and 4× CPU throttling. Each build used one browser process. These are short local tests. The first desktop baseline sample was 1,760.2 ms, followed by 145.2 and 145.5 ms.

| Build | Desktop ready, ms | Throttled ready, ms | GLB gzip bytes | GLB + HDR + renderer gzip bytes |
| --- | ---: | ---: | ---: | ---: |
| Current Portal | 145.5 | 1,354.9 | 839,007 | 1,192,594 |
| A | 179.7 | 1,436.7 | 857,489 | 1,173,839 |
| B | 179.6 | 1,537.1 | 960,013 | 1,276,363 |
| C | 179.0 | 1,470.4 | 896,150 | 1,212,500 |

In these samples the additional wait on the narrow profile ranged from 82 to 182 ms. The candidate HDR used 24,534 compressed bytes against 61,771 previously. The renderer used 291,816 bytes throughout. The table excludes six filmstrip thumbnails per set, which together cost 90,314, 90,740 and 92,144 compressed bytes respectively. [Raw resource measurements](resources.json) separate model, environment and runtime network timings. Those transfers overlap. The ready event also includes initialization. The measurements cannot isolate geometry decoding, lighting preparation or physical display latency.

### Motion and interaction

- The [integration measurements](integration.json) cover 36 openings, three uninterrupted tours and six model selections per profile. There were no model, HDR or renderer requests before selecting 3D. Closing each viewer left zero active viewers and zero draws during the 350 ms post-settle check.
- The [motion samples](motion.json) record seven poses per model at a fixed orbit. Both eyelids reach full closure, the head and shell move, and transforms return to within 0.0005 per component at 7.999 seconds. The [pose sheet](poses.webp) shows five representative points on the last identity. All three Portal tours showed blinks within the first five stops. Portal holds the last stop at rest. The reviewer allows motion on all six.
- The full [control suite](controls.json) ran on B as a representative build. All 254 checks passed across the browser matrix, filmstrip, loading, animation, failures, recovery, navigation, keyboard, touch, reduced motion and lifecycle. The hidden-document case was synthetic. Across 20 open, tour and close cycles the listener and DOM counts settled, and no active viewer remained. JavaScript counters cannot establish GPU memory reclamation.

## Standalone review

[Rebuild instructions](../../../avatar-3d-assets.md#reviewing-the-three-candidate-sets) cover the separate portable HTML file. It includes all 18 models, drawings, lighting and static fallbacks for offline use. Its size is independent of Portal's opt-in loading path. The comparison and the silent H.264 reel use the same Three.js meshes, animation mixer and light shaders. The optional scored copy uses an original instrumental recording from Sound. There is no browser soundtrack.

[Offline checks](offline-review.json) cover matching drawings and close-ups, English and Spanish controls, downloads, in-memory picks, keyboard and touch, context loss, fallback, motion and rendering. Two repeated tours returned to the same 46 live textures and 499 WebGL buffers. Pausing, enabling reduced motion or opening the choices stopped further draw submissions after settling. No remote requests or page errors were observed.

The [frame intervals](cadence.json) are 180 consecutive requestAnimationFrame intervals with WebGL submissions for each view after a one-second warm-up. Median intervals were 16.7 ms for the desktop comparison, desktop B and narrow B. These local runs used hardware acceleration without CPU throttling. The samples describe browser scheduling. They do not measure GPU duration or guarantee a frame rate on another device.

[Firefox 153](firefox.json) and [Chromium 151 with SwiftShader](chromium.json) also ran the local HTML with WebGL 2. These smoke tests exercised all six stages, matching details, a keyboard orbit, a narrow Spanish layout, the picks dialog and playback. Both sessions were muted and offline.

For sustained slow frames the reviewer limits the buffer size while moving. The slowest setting uses one sample per pixel, an edge filter and baked shading in place of the extra dynamic shadow passes. Pausing restores the full resolution, multisampling and moving shadow setup. The comparison and single view adapt independently. The renderer keeps the geometry and materials intact.

In a [paired software-rendering test](software.json), the same 1240 × 842 three-model view ran in two fresh contexts with a six-second warm-up and 80 intervals each. The fixed renderer had a median of 150 ms per interval and a 95th percentile of 158.3 ms. The adaptive renderer reached 33.4 ms and 42.3 ms respectively. Draw submissions per frame fell from 205 to 110. The moving buffer went from 1730 × 614 to 1153 × 409. Both used 1730 × 614 when paused. This comparison uses SwiftShader on the same Mac and does not predict the performance of a physical phone.
