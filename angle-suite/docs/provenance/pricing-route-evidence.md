# Pricing and route evidence

- Canonical pricing/route artifact for the Folder Angle Suite live runs: [`../../live/pricing.json`](../../live/pricing.json).
  - Size: 1541 bytes; SHA-256: `d41aec1929195c76562a09d5e7f2f1f6053b4a7c16761f5900aa8120d556a599`.
  - Schema: `angle-suite.live.pricing.v1`; snapshot: `2026-12-25T15:47:33Z`.
  - Active route: `minimax/DeepSeek-Flash`; canonical route: `deepseek/deepseek-v4.1-flash-1214`.
- The 7,480,987-byte upstream snapshot `/tmp/work/angle-pricing/modelsdev-api.json` remains ephemeral in `/tmp` and is **not** duplicated here.
- Per `live/pricing.json`: the minimax row was absent from the models.dev snapshot, so prices were supplied from the models.dev `deepseek/deepseek-v4.1-flash-1214` row and validated against recorded session costs at the active route. Cache-write price is absent in the snapshot (`null`); recorded rows showed 0, and a live row with cache-write tokens greater than 0 is flagged incomplete rather than priced at zero.
- `docs/provenance/local-manifest.json` records the local runtime/toolchain manifest; it does not replace `live/pricing.json` as pricing evidence.
