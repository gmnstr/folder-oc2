# Session intake — record 0001

This record captures the opening decisions for the ledger parser work.

## Code reference

The record entry point lives in `ledger/parser.ts` and has this exact signature:

```ts
export function parseLedgerRecord(input: string): LedgerRecord
```

The parser is the only supported way to read a ledger line; downstream code must
import it rather than slicing the raw line itself.

## Budget note

The default cache budget for the service is **6144 bytes**. This is the value
used when no explicit budget is configured; it was chosen to fit one page on
the existing block cache without increasing allocation headers.
