# Turtleand 3D avatar derivatives

All six stages use **Wildwood** (set B) from the studio review. The gallery loads a self-contained GLB and its lighting after a visitor chooses 3D. The resting SVG still defines each identity. The 2D gallery, walking assets and version history are unchanged. See the [Wildwood verification record](./avatar-3d-implementation/evidence/wildwood-2026-12-24/README.md) for matched views, file comparisons and measurements.

## Reviewing the three candidate sets

The [studio comparison and test report](./avatar-3d-implementation/evidence/studio-2026-12-24/README.md) covers six resting drawings and 18 candidate models. The three-way review lives in the ignored `misc/turtleand-studio/` directory. Its renderer shares the gallery's camera, lighting and character responses. The browser never reads that directory in production.

Use the project lockfile with `npm ci`. The renderer and browser tests use the [existing Playwright setup](../scripts/avatar-3d/qa/README.md). Point `PLAYWRIGHT_MODULE` at a separate Playwright installation if needed. Set `PORTAL_QA_CHROME=1` for installed Chrome or `PORTAL_QA_CHROMIUM` for a Chromium executable. Studio commands verify muted playback before navigating.

1. Run `npm run generate:avatar-3d-review` to export all three directions, lighting, inventory and a self-contained HTML review. This also validates the models and compares their embedded bytes with the exports.
2. Run `npm run render:avatar-3d-review` for the static WebP fallback, `Lineup.png` and `Details.png`. Rerun after changes to the camera, lighting or artwork. This repackages the review with the new posters.
3. Run `npm run test:avatar-3d-review` to exercise the offline HTML. Set `PORTAL_QA_EVIDENCE` to a scratch directory to save new screenshots and measurements separately from previous evidence.
4. Optionally run `npm run film:avatar-3d-review` to render a silent 1080p comparison of all three sets. This requires FFmpeg with libx264 on the path or at `FFMPEG_PATH`. The scored cut is a separate local edit.

Open `Turtleand-3D.html` directly in a WebGL 2 browser. A single direction displays the matching SVG alongside it on desktop. Use the fourth camera button to inspect the same detail in both. Choose versions independently, then copy the list from **My picks** before leaving the page. Selections stay in memory.

Keep a copy of a signed-off review before regenerating its exports. A fresh build of both viewers could otherwise hide a regression shared by both. The filmstrip is generated separately from the production models.

## Source and runtime boundaries

| Purpose | Location |
| --- | --- |
| Chronology, stable IDs, and English/Spanish copy | `src/data/avatarVersions.json` |
| Canonical identity artwork | `src/images/avatar/evolution/turtleand-<version>.svg` |
| Production selection and export | `scripts/avatar-3d/directions.json` and `scripts/avatar-3d/build-models.cjs` |
| Profile, pigments, geometry and animation | `scripts/avatar-3d/studio/{looks,forms,anatomy,portrait,pigment,motion}.cjs` |
| Shell plates, luminous traces, ambient shading and hardware | `scripts/avatar-3d/studio/{carapace,scute-paint,shade,equipment}.cjs` |
| GLB encoding and HDR generation | `scripts/avatar-3d/studio/{export,light}.cjs` |
| Filmstrip renderer | `scripts/avatar-3d/studio/thumbnails.mjs` |
| Shared framing, lighting and reactions | `src/components/avatar/studio/{camera,lighting,character}.js` |
| Lazy model-viewer integration and gallery state | `src/components/avatar/{wildwood-model-viewer,three-d-controller}.js` |
| Reusable character art and animation skill | `.agents/skills/avatar-game-art/SKILL.md` |
| Editable procedural HDR source | `scripts/avatar-3d/build-environments.cjs` |
| Export inventory | `scripts/avatar-3d/inventory.json` |
| Runtime dimensional models | `src/images/avatar/3d/turtleand-<version>.glb` |
| Shared runtime lighting | `src/images/avatar/3d/warm.hdr` |
| 3D filmstrip previews | `src/images/avatar/3d-thumbnails/turtleand-<version>.webp` |
| Typed stable-ID URL mapping | `src/data/avatar3d.ts` |
| Structural and coverage checks | `scripts/validate-avatar-3d.mjs` |

The registry enumerates the existing manifest, derives each versioned filename, and exposes `avatar3dById[id].modelUrl`. It does not maintain a second chronology or copy translated metadata. Vite resolves URLs without inlining model or environment bytes. The controller assigns runtime sources only after the visitor selects 3D.

The asset directory contains exactly one model per manifest entry and `warm.hdr`. Keep editable sources, inventories, screenshots, and working exports outside that directory. The registry rejects missing models, duplicate manifest IDs or versions, and orphan files. The command-line validator additionally rejects byte-identical model files and malformed or externally referenced GLB resources. Neither check proves facial fidelity or art quality.

## Identity and expression

The six models interpret the canonical SVG expressions with inset, upward-curving lids, quiet catchlights, cheek pigment, broad muzzles, and closed smiles. Genesis has an olive-gold brow and amber iris. Later stages have darker irises. Check the eye opening, spot placement, and smile corners in the front and opening views at gallery size.

| Manifest ID | Close-up | Features to preserve |
| --- | --- | --- |
| `genesis-shell` | Iris | Amber eyes, golden skin, spotted legs, unmarked chestnut shell and gold nails. |
| `quantum-shell` | Core | Olive skin, green shell circuitry and a separate luminous underside. |
| `tech-nomad` | Wrist | Turquoise inlays and a wrist terminal with three points of light. |
| `network-visitor` | Uplink | An ear module, a two-bar wrist display and organic legs. |
| `hydraulic-brace` | Brace | Silver pistons, cyan joints and exposed toes. |
| `frontier-cartographer` | Compass | Hydraulic braces, a fine route network above the main traces and one compass badge. |

Preserve the size of the face relative to the shell and the position of the eyes, cheeks and smile. Continue the curves, scale markings and edges around unseen surfaces. Compare the silhouette against the original drawing before judging the finish of the materials.

## Authoring and export

The studio tools use the development alias `sharp-avatar` for Sharp 0.34.5. Its PNG palette quantizer produced the approved luminous circuit textures. Portal and the QA readers keep their own Sharp version. Before changing the studio encoder, regenerate the six GLBs and thumbnails and compare them with the approved files.

Three.js 0.183.2 and `GLTFExporter` generate the models. Portal composes the required model-viewer 4.3.1 features against a single Three.js instance, with a custom effect composer for the shared studio. Vite emits this renderer as a separate module URL. The controller imports it on the main thread after opt-in. Only authoring tools and tests import the procedural modeling code.

Models use glTF's right-handed coordinate system with positive Y up and the face toward positive Z. Keep all versions at the same visual scale, with feet on the shared ground plane and the model centered consistently. Coordinates are normalized character units rather than claims about a physical turtle's size. Preserve that framing contract when replacing geometry so switching versions does not jump or crop the face.

The 14-degree lens opens at a three-quarter angle, with clearance for the face and tail as the model turns. A warm key, cool rim, ground shadow and localized bloom bring out the iris reflections, keratin growth bands and recessed equipment. Skin grain, plate markings and circuitry are embedded in the model. The viewer restores the studio's texture filtering and shadow faces after import. Both renderers set the same draw order for surfaces that meet at nearly equal depth. For fractional layouts the camera uses the same integer CSS height as the studio canvas. The anti-aliased render target is capped at 3.81 million pixels and respects model-viewer's live resolution scaling.

During a change of stage, the renderer keeps the outgoing material references until it draws the incoming model. It can reuse linked programs for shared finishes and compile new ones together against the correct HDR target. The old materials then release their references. Closing or failing during loading also clears them.

Each model carries an eight-second `Idle` clip. Six channels move the head, shell and tail and blend the two eyelid shapes per eye. Equipment follows its anatomical owner. The feet remain planted. The exporter batches static geometry by material within each pivot.

- **Body** runs the guided tour. A drag or key press holds the tour while inspecting. A tap on the model or Enter elicits a response. Dragging over empty space leaves the character undisturbed.
- **Face**, **Shell** and the version's close-up hold the selected view at the start of the clip. This avoids pausing with half-closed eyes. Return to **Body** or press Home to resume the tour. **Night** changes lighting in place.
- Selecting a thumbnail in Body view starts a new dwell. The last stage rests. Reduced motion uses manual controls and cuts, without automatic motion, pointer following or reaction animation.

The controller starts the selected GLB, runtime and shared HDR downloads together after 3D opt-in. It validates the GLB header, cancels obsolete model transfers, and passes an owned blob URL to an explicitly eager viewer. That URL is released after decode or cancellation. Once the current stage is ready, the running tour can buffer one adjacent GLB during its 2.6-second dwell. The gallery keeps one viewer and holds a frame of the outgoing model through the next decode, then fades to the new model in 225 milliseconds. Slow feedback starts at four seconds, dependency failure is bounded at twenty seconds, and the whole load at thirty seconds. The canonical SVG covers initial loading and recovery.

Run `npm run generate:avatar-3d-thumbnails` after changes to models or rendering. It renders one transparent WebP per production GLB using the opening camera and neutral pose. The filmstrip loads these previews only after 3D opt-in. Keep review posters and static concept images outside production imports.

The current geometry and studio lighting are procedural work authored for this project. No external character mesh, stock HDR photograph, or raster avatar reference is embedded in the runtime derivatives. Three.js uses the MIT license and model-viewer uses Apache 2.0. Record attribution and license details here before introducing third-party geometry, textures, or lighting.

To regenerate, use `generate:avatar-3d`, which runs the model exporter and shared environment generator in `scripts/avatar-3d/`, then validate the resulting files. Each exported model carries its existing stable ID, `v`-prefixed version, and the stage selection from `directions.json` in its root node's glTF extras.

```bash
npm run generate:avatar-3d
npm run generate:avatar-3d-thumbnails
npm run validate:avatar-3d
npm run test:avatar-3d-assets
npm run validate:avatar-evolution
npm run build
git diff --check
```

Do not regenerate walking SVGs merely because a 3D model changed. The canonical vectors, gait specification, archived references, and walking derivatives are independent of this export. If a canonical identity intentionally changes, follow [the complete avatar versioning protocol](avatar-versioning.md).

## Asset validation

`npm run validate:avatar-3d` checks complete manifest coverage, unique stable IDs and versions, the exact derivative file set, distinct model files, matching embedded identity/direction metadata, GLB 2 headers and aligned chunks, embedded buffer boundaries, geometry/material references, and the shared Radiance HDR header. Wildwood requires the Idle rig, its named channels and two eyelid weights on each eye. The animation validator checks local references, finite samples, strictly increasing time keys, interpolation and matching output shapes/counts. It rejects resource URIs so a model cannot silently fetch a secondary file. `node scripts/validate-avatar-3d.mjs --json` reports each model's ID, raw/gzip sizes, digest, mesh/material counts and animation coverage without publishing machine-specific paths. The production build runs the same asset check through `prebuild`.

`npm run test:avatar-3d-assets` exercises missing/orphan derivatives, duplicate identities and files, a valid model assigned to the wrong identity/direction, truncated/corrupt GLBs, external resources, invalid geometry references, invalid lighting, and valid/malformed animation clips. These are structural regression checks, not a full Khronos glTF conformance validator, GPU test, mesh intersection check, or artistic rating.

Keep the existing `validate:avatar-evolution` gate unchanged. It continues to enforce canonical SVGs, generated poses, archive isolation, and English/Spanish parity. The dimensional checks supplement that contract.

## Gallery validation

Run these checks in Chromium, Firefox and WebKit on the production build. Include English and Spanish at desktop and 390px widths.

- Open in 2D and confirm no 3D runtime, model, environment, thumbnail, decoder, preload, or prefetch request before explicit opt-in. After opt-in the current model loads first. During a running tour, only the following model can buffer in advance.
- Inspect every version's front, opening three-quarter, side, and rear against its canonical SVG. Capture desktop and mobile comparisons, with particular attention to the face, equipment sequence, shading, ground contact, and clipping.
- Switch representations and navigate rapidly while loads are delayed. Check the initial SVG, then verify that 3D-to-3D handoffs retain the outgoing model until the incoming one is ready. Stale completions must never replace a newer selection.
- Exercise automatic tour entry, direct thumbnail selection, manual orbit, final-stage rest, and the existing 2D one-shot walk behavior. Hold a pointer on the model past the dwell deadline, release it, and check that the tour resumes. Check that a manually selected stage advances after its own dwell.
- Exercise keyboard and touch controls, visible focus, target sizes, modal focus containment, Escape, focus return, and comfortable vertical scrolling.
- Under reduced motion, keep both representations stable at entry. Verify that visitors can orbit and select thumbnails with cuts and without Idle motion. Check that 2D does not request walking images.
- Block or corrupt the runtime and GLB, simulate graphics unavailability/context loss, and close while loading. The localized failure state retains the canonical SVG and usable navigation, retry, and 2D recovery.
- Hide, close, and reopen the gallery. Confirm render scheduling stops when inactive and resource retention remains bounded through at least 20 full-lineage/open-close cycles.
- Compare unopened-Portal performance and layout against a production baseline. Record actual payload, first usable frame, animation cadence/render telemetry, and lifecycle measurements with their device and browser conditions.

Target fewer than 65,000 triangles, 50 meshes and 1.3 MiB raw per model. Retain the 2.5 MiB raw ceiling. Load no 3D resources before opt-in and verify responsive controls and stable layout on the actual production build. Record payload and device conditions with every performance result. See the [current implementation record](avatar-3d-implementation/README.md) for measured outcomes and final-model evidence. The Warm Presence and game-art evidence directories record earlier models.
