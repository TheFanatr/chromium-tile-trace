# Chromium Tile Trace

A small, patch-based Chromium instrumentation project for inspecting compositor tile backing allocation, ownership, release/return lifetimes and Viz draw decisions. The viewers run offline against local trace files. This repository intentionally keeps Chromium's enormous upstream checkout separate.

## Chromium source and patches

Pinned upstream: Chromium commit `03768130ff041b65ae5b9ec12e4f1902756ffb44` in `https://chromium.googlesource.com/chromium/src.git`. Use Chromium's normal depot_tools checkout and build instructions for the pinned platform; do not disable its sandbox. The four patches must be applied in filename order:

1. Tile allocation ledger and decision provenance, including pool samples, backing bytes, lifecycle events and Viz quads.
2. Same-sample tile ownership census; absent or ambiguous ownership stays unknown.
3. Viz draw choice and submission/aggregation observations.
4. Producer and Viz wire/tiling observations.

`UPSTREAM.json` records the exact upstream Git revision, four patch hashes and normalized LF SHA-256 of all 16 input/output files. The stack was applied to a fresh materialization of these exact pinned files; every resulting LF-normalized file matched the original retained instrumentation cohorts. A full combined Chromium binary rebuild and native capture from this precise stack have not yet been verified. Individual retained cohorts did compile and produce experimental evidence. The patch stack does not contain sandbox changes, local DevTools listener configuration, screenshot capture changes, dependency-management workarounds, or machine credentials.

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

### Interpretation

- A draw quad is not a backing texture; a visible rectangle intersection does not prove a resource was drawn.
- Pool samples are joined by producer PID, pool ID, and sample ID. Backing/resource IDs are local to that namespace and are not joined across processes.
- Busy/released is different from idle/reusable. Lifecycle events must independently support an observed release and return. Ambiguous or missing records remain unknown.
- Older traces may lack owner events; the model never invents owner geometry, visibility or exact screenshot causality. An unreconciled sample is excluded rather than displayed as zero.
- The generated fixtures are not measurements of a real browser, GPU or device.

## Tests

```sh
bun test tests/paired.test.mjs scrubbers/owner/owner-ledger.test.mjs
bun fixtures/generate-pair.mjs
```

The project has no package-install step. The four tests exercise generated ownership, duplicate/conflicting evidence, paired projection, local DOM interaction and script syntax. The paired viewer's example is generated; raw captures, screenshots, profiles and build artifacts are excluded. The viewer checks are generated DOM tests, not a newly observed native Chromium run.

## License and publication

Chromium portions retain the Chromium Authors' BSD-style notice in `LICENSE.chromium` and their original upstream file notices. The standalone viewer and project additions are intended for BSD-3-Clause licensing; `LICENSE` is the local publication draft for the repository owner's review. This repository contains no upstream Chromium checkout or third-party compiled binary. Raw traces and output projections are excluded; publish only deliberately generated or reviewed non-sensitive samples.
