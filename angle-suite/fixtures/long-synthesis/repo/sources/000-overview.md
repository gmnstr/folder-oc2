# Meridian Sync — overview

Meridian Sync is the internal service that replicates tenant configuration records
between the control plane and regional edge nodes. The service was split out of
the older monolith during the 2025 platform split.

Current overview (authoritative unless a newer document says otherwise):

- Primary store: **LedgerStore**, an append-only record store.
- Current public API version: **v3** (v2 remains available for reads only).
- The default record TTL is 90 seconds, configured as `DEFAULT_TTL_MS = 90000`.
  (In v2 the default TTL was 30 seconds.)
- The service is operated by Platform Reliability and owned by the Sync group.
