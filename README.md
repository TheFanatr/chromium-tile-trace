# Chromium Tile Trace

A small, patch-based Chromium instrumentation project for inspecting compositor tile backing allocation, ownership, release/return lifetimes and Viz draw decisions. The viewers run offline against local trace files. This repository intentionally keeps Chromium's enormous upstream checkout separate.

## Chromium source and patches

Pinned upstream: Chromium commit `03768130ff041b65ae5b9ec12e4f1902756ffb44` in `https://chromium.googlesource.com/chromium/src.git`. Use Chromium's normal depot_tools checkout and build instructions for the pinned platform; do not disable its sandbox. The four patches must be applied in filename order:

1. Tile allocation ledger and decision provenance, including pool samples, backing bytes, lifecycle events and Viz quads.
2. Same-sample tile ownership census; absent or ambiguous ownership stays unknown.
3. Viz draw choice and submission/aggregation observations.
4. Producer and Viz wire/tiling observations.

`UPSTREAM.json` records the exact upstream Git revision, four patch hashes and normalized LF SHA-256 of all 16 input/output files. The stack was applied to a fresh materialization of these exact pinned files; every resulting LF-normalized file matched the original retained instrumentation cohorts. All nine changed translation units in the four-patch stack plus the two experimental changes have now compiled against one cold, exact modified-source/header cohort using the pinned Windows Chromium compiler and existing generated build flags. Eight new isolated objects passed, and the exact previously compiled tile-manager object was reverified. The four affected Windows component DLLs have since been linked in a separate retained-build cohort; a full clean Chromium build and a new instrumented runtime capture are not yet verified. Individual retained cohorts did compile and produce experimental evidence. A read-only audit of the retained Windows Ninja dependency log found 112 existing object files depending on the eight modified headers (28 test-support objects), plus the modified DevTools tracing unit: 85 direct production compilation units across four component link targets. The 76 unchanged production source files match the pinned upstream bytes after line-ending normalization; the nine changed units match the cold patched source. The 76 dependent units also compiled in isolated output with actual include-path and digest readback against the cold input cohort. Generated headers and the existing toolchain/system module were retained and pinned rather than regenerated. Isolated control relinks for all four component targets matched retained executable sections and import/export sets; candidate relinks completed with their corresponding new import libraries. A local runtime layout with 523 checksum-verified members was staged, and its 511 PE files resolved all 200,271 package-local imported symbols. This does not verify OS/dynamic imports or actual rendering, and is not a clean standalone Chromium rebuild. The original build is unchanged; no staged runtime was launched or captured. The patch stack does not contain sandbox changes, local DevTools listener configuration, screenshot capture changes, dependency-management workarounds, or machine credentials.

Verify against a local Chromium Git checkout without changing it:

```sh
python tools/verify-patches.py /path/to/chromium/src
```

To apply, use a clean source checkout at the pinned commit and run `git apply --check` then `git apply` on each patch in ascending filename order. Preserve Chromium's original license notices. Build with upstream supported toolchain and ordinary sandboxed configuration. No generated browser binary is distributed here.

## Viewing traces

Enable the `disabled-by-default-cc.debug` tracing category in a short, controlled Chromium trace, along with relevant ordinary cc/Viz/frame tracing categories. Export a Chromium trace event JSON (array or `traceEvents` object), optionally gzip-compressed. The category is opt-in and can produce substantial trace volume; review traces before sharing.

- Open `scrubbers/tile-memory-scrub-viz.html` locally and choose a trace JSON or JSON.GZ. It shows backing memory samples, lifecycle events, and time-aligned Viz draws. The earlier memory-only and marker variants are retained.
- Open `scrubbers/owner/tile-owner-scrub-private.html` locally for same-cut owner census, including a generated example.
- `scrubbers/paired/index.html` compares two runs on a common byte scale. It includes a generated demonstration, a local JSON projection picker, and an optional local PNG/JPEG reference image picker. Screenshots are not assumed to match a backing sample. Build a comparison projection with Bun, supplying a known producer PID and explicit timestamp in microseconds for each run:

```sh
bun scrubbers/paired/project-pair.mjs low.json.gz 64 10 1500000 high.json.gz 512 20 1500000 pair.json
```

The budgets, PIDs, and timestamps above are illustrative. Set them to the values from your own trace. Each plot shows exact cuts in a ±2-second window, and separately reports Viz quad counts near the explicit marker and bounded release/return evidence for same-pool busy backings. Marker times do not prove exact presentation timing. No data leaves the machine.

### Lifetime waterfall and screenshots

Open the bundled `scrubbers/lifetime/index.html` directly. Load a local trace JSON/JSON.GZ or a locally exported lifetime projection (`bun scrubbers/lifetime/project.mjs capture.json.gz lifetime.json`). Choose the producer pool, time-window size, and backing identifier; scrub the cursor or click an available screenshot. The waterfall uses one row per producer/pool/backing ID, spans only consecutive exact census cuts, splits on invalid or missing cuts, destruction, and gaps larger than 250 ms, and colors observed states separately. First/last seen are observations, not invented allocation/deallocation times; release, return and destroy are explicit event markers. Hard/soft budgets and the charged-backing curve use the selected pool. Backing rows retain their vertical identities while the time window pans; choose independent row height or dim rows not observed at the cursor. Selecting a backing updates its current-census detail and shows gaps as unknown. Blue dashed lines mark recorded screenshot observations. Automatic scrubbing holds only the last observed screenshot at or before the playhead; the screen state between sparse saved images is unknown, and there is no inferred screenshot-to-tile overlay.

For a **new, explicitly authorized local Chromium trace**, turn on the stock Chromium DevTools Performance screenshot option, or include `disabled-by-default-devtools.screenshot` when recording the target tab via the existing DevTools tracing flow. The pinned Chromium implementation in `content/browser/devtools/protocol/tracing_handler.cc` starts its bounded DevTools video consumer only when that category is enabled and emits `Screenshot` events with snapshot, frame sequence, source ID and expected display time. The viewer uses the recorded screenshot-event timestamp; expected display time is an estimate, not proof of actual presentation. Keep screenshots off by default when tracing private pages; recorded images can contain visible personal data. The viewer never starts screen capture, contacts a target, uploads images or enables remote access. It only reads the trace you explicitly open. Old captures without Screenshot events can be paired locally with saved fixture PNGs using an explicit frame marker, labeled approximate.

Rebuild the standalone lifetime HTML using `bun scrubbers/lifetime/bundle.mjs`. A private, previously generated local projection can also be bundled with `bun scrubbers/lifetime/bundle.mjs local-projection.json local-preview.html`; do not commit the resulting private HTML. The public checked-in bundle uses generated demo data only.
### Tile demand tracks
The lifetime viewer includes a synchronized track for budget breaks when a tile is needed now, progress permitted without a required-for-draw tile, and ready tile drops. Previous/Next jumps to an exact recorded event; a ready drop carries the exact producer/pool/backing ID and selects that backing. The two demand tracks are producer-level evidence, not a pool or backing attribution, and readiness at drop is not proof that it was still needed. No causal conclusion follows from juxtaposition alone. Older projections without these events show an empty track.

For future trace runs, the optional experimental `experimental/demand-layer-geometry.patch` applies after the four pinned patches. It records the selected tile's enclosing **layer-space** rectangle directly on each existing budget-block, required-missing, and ready-drop event, even when the tile has no backing. The viewer reports this geometry with the selected demand event and explicitly distinguishes it from screenshot pixels. The patch was cold-applied against the exact post-stack source, then the exact tile_manager.cc translation unit compiled with the pinned Windows Chromium compiler and isolated post-stack header cohort. Full link and real trace acceptance remain pending. Older traces show no directly recorded rectangle. This does not enable image capture or infer an on-screen overlay.

### Future screenshot-coordinate correlation
The selected backing also shows its unique in-use owner tile and visible-layer rectangle from the latest exact, untruncated census when available. Missing/ambiguous/busy observations remain unknown; these coordinates are explicitly layer-space, not screenshot pixels.

The existing instrumentation includes layer-space tile/viewport rectangles, quad-local rectangles, quad-to-target transforms and some frame/submission metadata. These are not sufficient to safely paint screenshot-pixel outlines from an arbitrary nearby screenshot: a render pass can be embedded, clipped, scaled, or presented later. In the pinned source, `DevToolsVideoConsumer::OnFrameCaptured` wraps the delivered content rectangle as the visible rectangle and the bitmap copies only that content. The capture code records the begin-frame acknowledgement from the triggering update, yet requests a copy of the next frame; the copy result exposes a scaled rectangle, not a frame token. A matching stock screenshot source/sequence or close timestamp therefore cannot establish the actual copied render pass. Do not use either for an exact tile-pixel join. The missing witness must bind the resolved copy result to the same local capture before projecting any tile geometry.

The optional **experimental, translation-unit compiled only** draft `experimental/screenshot-capture-metadata.patch` adds descriptive capture bitmap/visible-origin, source size, capture version and counter fields directly to the existing explicitly opted-in DevTools Screenshot event. It does not start new capture, log crop identifiers, calculate an exact tile identity or change the verified four-patch stack. Cold apply/readback on the pinned source passed; the exact patched tracing_handler.cc also compiled into an isolated Windows COFF object with the existing pinned Chromium toolchain and build flags. Full link and actual trace acceptance are still required. The viewer preserves these fields separately and does not use them alone for overlays.

The optional experimental copy-pass selection patch records a local diagnostic event only at existing non-secure copy-request pass selection points. Its render-pass coordinates and frame identity are observations on the existing Viz request lifetime, not a copied bitmap or an exact screenshot join. It does not start a capture, record source/crop tokens, or change any capture authorization or secure-output handling. The isolated changed translation unit compiled and every reported include matched the retained cold input manifest. A subsequent isolated Viz component link substituted only that compiled object into the previously verified response file and succeeded; all earlier input hashes remained unchanged, executable code changed as expected, and import/export sets and import-library symbols matched the previous component (the import library bytes were identical). The linked component has not been integrated into or launched as a runtime. Correlating a successful same-frame result and its final pixel transform remains a separate gate.

The viewer has an explicit optional local `TileLedger.ScreenshotRegion` consumer contract for **future opt-in** capture instrumentation. A producer must witness the same screenshot capture and supply `coordinate_space: "screenshot-pixels"`, `capture_source_id`, `capture_frame_sequence`, `capture_ts` (the corresponding Screenshot event timestamp in microseconds), `producer_pid`, `pool_id`, `backing_id`, `pixel_width`, `pixel_height`, and a clipped integer `rect_x/y/w/h` in that captured bitmap. The region must come from the exact captured compositor frame with render-pass, viewport and device-pixel transforms applied. The existing four Chromium source patches **do not emit this event yet**. Until a verified capture producer exists, a screenshot shows no inferred overlay. The consumer checks exact capture identity, uniqueness, selected backing namespace, dimensions and rectangle bounds; generated tests cover rejected ambiguous and mismatched evidence. No automatic desktop capture, remote capture, or transfer is introduced.

For a selected missing/blocked/dropped tile, an optional future `TileProvenance.ScreenshotTileRegion` witness carries the exact same screenshot keys, the exact decision kind/timestamp, producer PID, tile ID, layer ID, content revision (and pool/backing identity for a drop), integer clipped bitmap geometry, and `region_semantics: "intended-tile-footprint"`. A missing tile can have no backing at all. A unique matching decision and unique matching capture are required; a dashed gold outline shows only the intended footprint, never actual draw status or causality. The viewer does not infer this geometry from the nearby layer rect or nearest screenshot. The Chromium patches do not emit this witness yet; ordinary older captures show no outline.

### Interpretation

- A draw quad is not a backing texture; a visible rectangle intersection does not prove a resource was drawn.
- Pool samples are joined by producer PID, pool ID, and sample ID. Backing/resource IDs are local to that namespace and are not joined across processes.
- Busy/released is different from idle/reusable. Lifecycle events must independently support an observed release and return. Ambiguous or missing records remain unknown.
- Older traces may lack owner events; the model never invents owner geometry, visibility or exact screenshot causality. An unreconciled sample is excluded rather than displayed as zero.
- The generated fixtures are not measurements of a real browser, GPU or device.

## Tests

```sh
bun test tests/paired.test.mjs tests/lifetimes.test.mjs scrubbers/owner/owner-ledger.test.mjs
bun fixtures/generate-pair.mjs
```

The project has no package-install step. The tests exercise generated ownership, duplicate/conflicting evidence, paired projection, local DOM interaction and script syntax. The paired viewer's example is generated; raw captures, screenshots, profiles and build artifacts are excluded. Viewer checks include generated DOM tests. A local replay of the retained synthetic 64 MiB trace also passed a native WebView2 wide/narrow visual pass; no new instrumented Chromium capture or full clean Chromium rebuild is claimed; the four component links and package-local symbol checks are separate build evidence.

## License and publication

Chromium portions retain the Chromium Authors' BSD-style notice in `LICENSE.chromium` and their original upstream file notices. The standalone viewer and project additions are intended for BSD-3-Clause licensing; `LICENSE` is the local publication draft for the repository owner's review. This repository contains no upstream Chromium checkout or third-party compiled binary. Raw traces and output projections are excluded; publish only deliberately generated or reviewed non-sensitive samples.
