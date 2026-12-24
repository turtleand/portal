# Avatar browser QA

These scripts operate a locally served **production build**. They do not edit production assets. Install/locate Playwright separately and set `PLAYWRIGHT_MODULE` to its importable entry if it is not available through normal package resolution.

Use the same package installation and server pipeline for both the baseline checkout and the candidate. Set `PORTAL_QA_BASE_URL` to the actual local server and `PORTAL_QA_LABEL` to `baseline` or `candidate`. A development server must not be silently substituted for a production build.

Netlify's adapter does not support `astro preview`. The explicit `static.config.mjs` builds the real client sources with production Astro/Vite optimization and prerendered routes, using an isolated output directory. Use this identical config for both sides, then `serve-built.mjs` for matching gzip/cache behavior. This verifies client integration and lab performance. Netlify request-time rendering is outside the scope of this harness. Run the repository's unmodified build separately to validate its actual adapter output.

Set `PORTAL_QA_PROJECT_ROOT` to the intended checkout and `PORTAL_QA_BUILD_DIR` to its separate QA output. Run the build from that checkout's own working directory. Use `astro build --config scripts/avatar-3d/qa/static.config.mjs` in the candidate. Copy that same config into the baseline checkout as `qa-static.config.mjs`, then run `astro build --config qa-static.config.mjs` there. Astro 7 resolves this CLI config argument relative to the working root. Keeping baseline output inside its checkout also lets prerender resolve packages through its shared `node_modules` ancestor. Start the server with `PORTAL_QA_BUILD_DIR` and `PORTAL_QA_PORT`. Avoid shared output directories between baseline and candidate.

```sh
node scripts/avatar-3d/qa/browser-inventory.mjs
node scripts/avatar-3d/qa/browser-matrix.mjs
node scripts/avatar-3d/qa/canonical-failure.mjs
node scripts/avatar-3d/qa/failures-and-lifecycle.mjs
node scripts/avatar-3d/qa/filmstrip-tour.mjs
node scripts/avatar-3d/qa/wildwood-interactions.mjs
node scripts/avatar-3d/qa/review-game-art.mjs
node scripts/avatar-3d/qa/loading-and-animation.mjs
node scripts/avatar-3d/qa/navigation-and-motion.mjs
node scripts/avatar-3d/qa/timeout-restart-proof.cjs
node scripts/avatar-3d/qa/timeline-regression.mjs
PORTAL_QA_BASE_URL=http://127.0.0.1:4390 PORTAL_QA_LABEL=baseline PORTAL_QA_SOURCE_ROOT=BASELINE_CHECKOUT node scripts/avatar-3d/qa/measure-pages.mjs
PORTAL_QA_BASE_URL=http://127.0.0.1:4391 PORTAL_QA_LABEL=candidate node scripts/avatar-3d/qa/measure-pages.mjs
PORTAL_QA_BASE_URL=http://127.0.0.1:4391 PORTAL_QA_LABEL=candidate node scripts/avatar-3d/qa/measure-viewer.mjs
PORTAL_QA_BASE_URL=http://127.0.0.1:4391 PORTAL_QA_LABEL=candidate node scripts/avatar-3d/qa/measure-motion.mjs
PORTAL_QA_LABEL=candidate node scripts/avatar-3d/qa/summarize-performance.mjs
```

The page measurement script takes ten fresh-context samples for each EN/ES and desktop/390px combination, records supported LCP/CLS/long-task metrics, and records all resource requests. Chrome with ANGLE Metal is used for these measurements on this host. The viewport and DPR settings are laboratory conditions, not a physical phone claim. Keep both raw reports when comparing medians. The baseline uses its own build output and candidate uses its own build output.

Reports are written to `docs/avatar-3d-implementation/evidence/` by default. Use `PORTAL_QA_EVIDENCE` with an isolated absolute output directory for new reviews. Set `PORTAL_QA_SOURCE_ROOT` to the baseline checkout during baseline measurements so source hashes refer to the tested snapshot. It defaults to the candidate repository. Record the baseline commit and same-toolchain build separately, and freeze/rebuild the candidate before final evidence collection. Unavailable engines or metrics must be reported explicitly.

The shared WebGL probe wraps actual WebGL drawing methods for optional idle/visibility checks. It counts draw submissions, not rAF callback cadence, GPU execution time, or GPU memory. It runs only in QA browser contexts and is never bundled into Portal.

`PORTAL_QA_ENGINES` selects a comma-separated browser list. `PORTAL_QA_PROFILE` filters matrix names such as `chromium/narrow/es`. Set `PORTAL_QA_CONTACT_SHEETS=1` to save all six real viewport captures per representation as labeled lineage sheets. `PORTAL_QA_SKIP_CHRONOLOGY=1` skips only the separately proven, unchanged 2D timed chronology. Record that scope when using it. `PORTAL_QA_CASES` filters fault/lifecycle cases by a regular expression. Do not count a filtered run as the full suite.

On this macOS WebKit host, Option+Tab enables navigation through all controls. Plain Tab skips buttons identically in baseline and candidate. The matrix records that distinction. The helper waits for the modal's scheduled focus transfer before sending keyboard input. Touch input is emulated. Headless visibility can remain true even with a second tab, so the hidden-document branch is identified as synthetic when necessary.

The motion script separately records CPU draw-submission duration, animation-frame cadence and GPU draw-batch elapsed time if `EXT_disjoint_timer_query_webgl2` is available. Those metrics are not interchangeable, and none is native screen-presentation latency. Run performance scripts serially with other local browser/heavy workloads idle.

## Wildwood comparisons

Keep browser output muted for the entire session. The Chromium launcher verifies `--mute-audio` over CDP before opening a page. For other engines, use a Playwright adapter that enforces and verifies session-local output muting before navigation. Set `PORTAL_QA_ENGINES=chromium` when only Chromium is available.

`review-game-art.mjs` captures each 2D original beside opening, front, right, rear, left, high and low views in desktop English and narrow Spanish. It checks projected vertex clearance in 84 views, checks both eyelids at the first blink and captures peak breath, and compares the first and final poses. See `game-art/` in the evidence directory. The pose probes use the real rig and clip.

`wildwood-interactions.mjs` checks the transient pose during a draw, distinguishes a hit from a drag, and exercises keyboard, touch, camera stops, night lighting, motion changes, wrong-stage models, broken rigs and release of graphics resources.

Run `npm run generate:avatar-3d-review` and `npm run render:avatar-3d-review` before comparing the rebuilt reviewer. Keep archived approvals separately. The defaults use the current offline review and require exact RGB equality between two live WebGL renderers in the same browser.

```sh
PORTAL_QA_CAPTURES=1 node scripts/avatar-3d/qa/wildwood-parity.mjs
PORTAL_QA_LAYOUT=desktop node scripts/avatar-3d/qa/wildwood-parity.mjs
PORTAL_QA_LAYOUT=mobile node scripts/avatar-3d/qa/wildwood-parity.mjs
```

Set `PORTAL_QA_REVIEW_HTML` to compare with another portable file. To additionally check all 30 results against archived pixels, set `PORTAL_QA_APPROVED_FRAMES=docs/avatar-3d-implementation/evidence/wildwood-2026-12-24/approved-frames.json` on the matching Chrome and GPU configuration. This second check catches a change shared by both renderers. Never regenerate approval hashes as part of the test. An engine, driver or color management change can alter pixel values. Inspect captures and report the tested conditions.

The test also compares the six GLBs and shared HDR against the bytes embedded in the review. At the approval size, it holds both cameras on the neutral frame at 600 × 530 CSS pixels and DPR 2, hides the interface and compares decoded RGB at 1200 × 1060. No fitting or resampling follows capture. Encoded WebP posters are a separate check. Keep full-resolution PNG captures in a scratch directory.

Desktop and mobile keep Portal's natural stage dimensions at 1440 × 1000 in English and 390 × 844 in Spanish. Only the review canvas changes size to match. Compare both layouts after any change to the lens, sizing or rendering. These runs use their own live reference and output suffix. Leave `PORTAL_QA_APPROVED_FRAMES` unset for them.

## Additional measurements and recovery

`measure-game-art.mjs` compares the selected latest model in fresh desktop and 390px/DPR2 contexts. The narrow profile simulates 10 Mbit/s, 80 ms latency and 4x CPU throttling. Set `PORTAL_QA_RUNS` (default 3), `PORTAL_QA_LABEL` and `PORTAL_QA_BASE_URL` for each build. It records click-to-ready timing and compressed resource bytes. Use the same renderer, server and build config for baseline and candidate. Keep browsers and other heavy work idle while measuring. Software WebGL measurements describe this lab, not a physical phone or hardware GPU.

When normal production builds and static QA builds share a checkout, keep QA output outside `dist/`, for example `coverage/qa-candidate/`. The normal Astro build clears `dist/` and can otherwise interrupt a running QA server.

`canonical-failure.mjs` verifies that a failed canonical SVG cannot cover a ready 3D model or leave its accessible label unavailable. It also checks return to 2D, a failed GLB and explicit retry in both languages. The unavailable state is preserved whenever neither representation can render.

`loading-and-animation.mjs` holds the runtime response to verify that only the selected GLB downloads concurrently, observes cancellation during navigation and close, and checks real `Idle` animation playback, pause, resume, manual inspection and reduced motion. It also verifies each version's resting pose. `PORTAL_QA_CHROMIUM` selects a local Chromium executable. `PORTAL_QA_SOFTWARE_GL=1` explicitly enables SwiftShader for environments without hardware graphics and records that condition. `PORTAL_QA_CASES` can filter cases, but only an unfiltered run proves the full suite.

`filmstrip-tour.mjs` measures the first automatic stage change and snapshot fade in real time. It verifies the 2D request boundary, one-stage warming during the tour, automatic continuation after pointer inspection and keyboard use, a full dwell after manual selection, recovery, and reduced motion. It captures the desktop English and narrow Spanish filmstrip. The same `PORTAL_QA_CASES` filter can run an individual scenario.
