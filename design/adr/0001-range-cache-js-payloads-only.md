# 0001: Range Cache Decorator Caches JS Payloads Only

- **Status:** Proposed
- **Date:** 2026-12-10

## Context

`rangeCached` (#61, part 5 of #20) caches blocks of a `RangeReadable` handle so that many small reads at scattered offsets, as ffprobe and mediainfo make, cost one underlying read per block. The issue asks for a decorator over "any `RangeReadable`". A `RangeReadable` can be of either payload kind. JS payloads carry plain `Uint8Array` bytes that can be concatenated, sliced and kept. Native payloads carry descriptors of memory owned by the provider (leases, possibly in a non-host domain), which can't be held after the item is released and can't be sliced generically.

## Decision

`rangeCached` accepts and returns `StreamHandle<PayloadKind.Js> & RangeReadable<PayloadKind.Js>`. It does not cache native payloads. Defaults are a 256 KiB block size and 64 blocks (16 MiB), with LRU eviction.

## Consequences

- The gateway and other JS consumers get the cache now, with no copy beyond the block buffer.
- A native provider has to be converted to JS payloads (a `PayloadConverter`) before it can be cached. A native-side cache, for example inside the libmediainfo plugin's ring, would be a separate decorator if it is needed.
