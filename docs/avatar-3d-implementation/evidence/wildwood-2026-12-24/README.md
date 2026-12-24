# Wildwood in Portal

All six characters use set B from the [original comparison](../studio-2026-12-24/README.md). The resting SVGs remain the identity references. The six GLBs preserve the reviewed mesh data, texture maps, materials, pivots and Idle clips. The shared studio light is the same Radiance file.

[Full figures](wildwood.webp) · [Signature details](details.webp) · [Desktop gallery](desktop-en-v0.1.1.webp) · [Spanish mobile gallery](mobile-es-v0.1.1.webp)

## Pull request build

The [review build](measurements/review-build.json) uses the dependencies from Portal at `2836b66`, including Astro 7.4.13 and the Netlify adapter 8.2.14. It keeps Sharp 0.34.5 isolated in the art tools to preserve the approved palette. A clean installation reproduced all six GLBs, the HDR, the inventory and six thumbnails byte for byte. The production build, validators, 12 structural tests, 90 image comparisons and 19 interaction checks passed. The browser matrix and timing data below describe the original selection build.

## Visual comparison

[Checksums of the approved files](approved-assets.json) show exact matches for all six models and the HDR. All six regenerated Wildwood WebP review pictures match the approved files byte for byte. The smaller transparent filmstrip WebPs have a different purpose and are rendered separately from the production GLBs.

The first test compares a live gallery render and a live studio render with [RGB digests from a preserved copy of the original review](approved-frames.json). The other two use the real gallery layout and match the review canvas to the displayed model. Each test covers Body, Face, Shell, one stage-specific detail and Night for each of the six stages.

| Comparison | Capture dimensions | Exact frames | Differing RGB pixels |
| --- | --- | ---: | ---: |
| [Original review size](measurements/frame-parity.json) | 1200 × 1060 | 30 / 30 | 0 |
| [1440 × 1000 English desktop](measurements/frame-desktop.json) | 2156 × 900 | 30 / 30 | 0 |
| [390 × 844 Spanish mobile](measurements/frame-mobile.json) | 664 × 574 | 30 / 30 | 0 |

These are decoded RGB comparisons in Chrome 159 on Apple M5 Max with ANGLE Metal, DPR 2 and reduced motion at the start of the clip. They exclude interface text and rounded corners. No rescaling, alignment or tolerance was applied after capture. The claim is specific to those views and conditions. GPU drivers, color management, live resolution scaling and image compression can change pixel values.

The gallery and reviewer share the same 14-degree lens, night lighting, shadow settings and tone mapping. Both use a fixed order for surfaces at nearly identical depth. The gallery uses the rounded CSS height for camera clearance, matching the review canvas even on fractional mobile layouts.

## Silhouette and motion

[Desktop rotations](desktop-en-orbits.webp) and [mobile rotations](mobile-es-orbits.webp) place the resting SVG next to seven real camera views. Every visible mesh vertex was projected into the canvas. The smallest clearances across 84 full-body views were 57.71 CSS pixels on desktop and 23.56 on mobile. Close-ups deliberately crop to the feature.

[Fixed-camera poses](idle-poses.webp) and [rig readings](measurements/visual-review.json) cover the start, first blink, breath, turn and return to the start. The checks confirm both eyelids close, the shell and head lift and the first and last transforms match. [Input probes](measurements/controls.json) sample the temporary expressive offsets during actual draws.

## Browser checks

| Scope | Verified checks |
| --- | ---: |
| [Chrome](measurements/chrome.json), [Firefox 153 and WebKit 26.5](measurements/firefoxAndWebKit.json), two languages and two layouts | 384 |
| [Pointer, touch, keyboard, camera, light and graphics resources](measurements/controls.json) | 19 |
| [Filmstrip and guided tour](measurements/filmstrip.json) | 19 |
| [Loading, cancellation and animation](measurements/animation.json) | 31 |
| [2D chronology](measurements/timeline.json) and [navigation and motion](measurements/navigation.json) | 41 |
| [Failures and lifecycle](measurements/lifecycle.json), [unavailable originals](measurements/fallback.json) and [timeouts](measurements/timeout.json) | 59 |

All 553 browser checks passed. A separate [software rendering run](measurements/software.json) passed 34 more checks with SwiftShader in the narrow Spanish layout. The three browser engines ran on macOS with muted sessions, local assets and emulated touch. [48 layout samples](measurements/layout.json) include short landscapes and screens as narrow as 320 CSS pixels. The hidden-document case used a synthetic visibility event. Real WebGL context loss and recovery were exercised.

The Tech Nomad to Network Visitor transition reused ten linked studio programs. All 18 outgoing material references were released after the first new draw. Five close cycles reduced the count from 20 textures to 4 each time and left eight programs. The separate 20-cycle test covered all six stages on each opening and checked for remaining viewers, DOM growth and listener growth.

The standalone review passed [19 checks](measurements/studio-review.json). The self-contained Wildwood preview passed [offline navigation](measurements/offline.json) and [a full automatic tour](measurements/offline-tour.json), with no network requests. Portal waits for 3D selection. The offline preview starts directly in 3D.

## Delivery cost

[Inventory](measurements/inventory.json) covers 33,616 to 45,740 triangles and 13 to 33 meshes per character. The largest GLB is 1,343,744 bytes, or 1.28 MiB. No model requires a separate texture or decoder fetch.

### Opening 3D

[Cold load comparison](measurements/loading-comparison.json) for the Frontier Cartographer (v0.1.1) uses [the earlier Portal build](measurements/previous-load.json) at `6a08a26` and [Wildwood](measurements/wildwood-load.json). With thumbnails included, the gzip payload after selection rose from 1,274,958 to 1,363,704 bytes (+88,746 bytes, 7.0%). Each run downloaded one GLB. The viewer, HDR and six previews are included in those totals.

| Profile | Prior median | Wildwood median | Change |
| --- | ---: | ---: | ---: |
| Desktop | 145.6 ms | 178.8 ms | +33.2 ms |
| Narrow, throttled | 1,370.2 ms | 1,504.2 ms | +134.0 ms |

Each median uses five fresh Chrome contexts per build, with reduced motion and v0.1.1 selected in 2D. The timer starts at the 3D click and stops at the gallery's ready event. The 1440 × 1000 desktop ran at DPR 1. The 390 × 844 viewport used DPR 2, 10 Mbit/s download, 5 Mbit/s upload, 80 ms network latency and a 4× CPU slowdown. The two builds ran in separate browser processes against the same local server implementation. Operating system and driver caches were retained.

### Guided tour

[Frame timings](measurements/motion-summary.json) cover three automatic tours per layout from Genesis through the Frontier Cartographer without network throttling. See raw samples for [tour 1](measurements/motion-raw.json), [tour 2](measurements/motion-run-2.json) and [tour 3](measurements/motion-run-3.json). The columns after the sample count are in milliseconds.

| Profile | Intervals | Median | p95 | p99 | Longest | CPU submission p95 | GPU batch p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Desktop · 1 | 831 | 16.7 | 16.8 | 16.8 | 16.8 | 0.9 | 2.045 |
| Desktop · 2 | 831 | 16.7 | 16.8 | 16.8 | 16.8 | 0.8 | 1.235 |
| Desktop · 3 | 831 | 16.7 | 16.8 | 16.8 | 16.8 | 0.8 | 1.232 |
| Narrow, 4× CPU slowdown · 1 | 827 | 16.7 | 16.7 | 16.8 | 66.7 | 1.7 | 1.227 |
| Narrow, 4× CPU slowdown · 2 | 829 | 16.7 | 16.8 | 16.8 | 33.3 | 1 | 0.964 |
| Narrow, 4× CPU slowdown · 3 | 819 | 16.7 | 16.8 | 16.8 | 249.9 | 1.3 | 1.043 |

Across the desktop runs, 0 of 2,493 intervals exceeded 20 ms. Under the 4× slowdown, 10 of 2,475 exceeded 20 ms and 2 exceeded 50 ms. The longest interval on the throttled layout was 249.9 ms.

The longest gap in the primary runs occurred about 1.4 seconds into the opening pose. Its cause is unresolved. In [five additional diagnostic tours](measurements/motion-observer.json), Chrome recorded long tasks and long animation frames with GPU timing queries disabled. 3 of 4,248 intervals exceeded 50 ms, with 2 within 120 ms of a model becoming ready. The maximum was 233.4 ms. Diagnostic attempts that timed out during host suspension were repeated. Only completed tours appear in the file.

Intervals measure consecutive animation callbacks. CPU submission measures a group of synchronous draw calls. GPU timer queries measure work for each group, excluding disjoint samples. These measures can overlap. Neither measures display presentation latency. Narrow tests used the same desktop GPU. Physical phone performance may differ.

### Before opening the gallery

[All 40 page loads](measurements/page-loads.json) completed without requesting a 3D asset or registering the viewer. The table gives median largest contentful paint over five new browser contexts per combination, with default motion, local resources and no throttling. Maximum cumulative layout shift was 0.000581 for both builds. Sampling ended 1.2 seconds after load. The small local sample is useful for spotting regressions, with no estimate of field performance.

| Layout and language | Prior | Wildwood |
| --- | ---: | ---: |
| Desktop · EN | 40.0 ms | 44.0 ms |
| Desktop · ES | 44.0 ms | 28.0 ms |
| Narrow · EN | 44.0 ms | 28.0 ms |
| Narrow · ES | 44.0 ms | 32.0 ms |

## Reproduction

Use the [asset guide](../../../avatar-3d-assets.md) and the [browser QA guide](../../../../scripts/avatar-3d/qa/README.md). The [source hashes](measurements/source.json) identify the tested inputs. The optimized static QA build and the Netlify production build had all 48 bundled client files in common, byte for byte. The local runs cover the browser client. Netlify request-time behavior was outside the test.

The SVG validator, 3D validator, 12 structural tests, production build and whitespace checks passed. Machine-specific origins were removed from reports. Per-run timing arrays and raw draw samples are retained.
