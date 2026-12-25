# HTTP API surface (current)

The current external contract is **API v3**. Base path is `/v3/sync`.

## Endpoints

- `POST /v3/sync/records` — accept a batch of configuration records.
- `GET /v3/sync/cursor` — read the consumer cursor.
- `POST /v3/sync/ack` — acknowledge delivery.
- The legacy `/v1/import` endpoint was removed in v3.

## Defaults

- `DEFAULT_TTL_MS = 90000` (90 seconds).
- Request timeout: 15 seconds.
- Maximum request body: 2 MiB.
