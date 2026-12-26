# pluggable-io-framework

[![version](https://raw.githubusercontent.com/flowscripter/pluggable-io-framework/badges/version.svg)](https://github.com/flowscripter/pluggable-io-framework/releases)
[![build](https://github.com/flowscripter/pluggable-io-framework/actions/workflows/release-bun-library.yml/badge.svg?branch=main)](https://github.com/flowscripter/pluggable-io-framework/actions/workflows/release-bun-library.yml?query=branch%3Amain+is%3Asuccess)
[![coverage](https://raw.githubusercontent.com/flowscripter/pluggable-io-framework/badges/coverage.svg)](https://github.com/flowscripter/pluggable-io-framework/blob/badges/coverage.md)
[![docs](https://raw.githubusercontent.com/flowscripter/pluggable-io-framework/badges/docs.svg)](https://flowscripter.github.io/pluggable-io-framework/index.html)
[![license](https://raw.githubusercontent.com/flowscripter/pluggable-io-framework/badges/license.svg)](https://github.com/flowscripter/pluggable-io-framework/blob/main/LICENSE)

> A pluggable source/sink IO framework using
> [dynamic-plugin-framework](https://github.com/flowscripter/dynamic-plugin-framework)

## Key Features

- Protocol-aware locations, given as a string (`file:///data/a.txt`,
  `s3://bucket/key`, `https://host/a`, composite schemes such as
  `tams+https:`; bare paths default to `file`) or as a structured
  `{ protocol, location }` object. Either form selects the installed provider
  plugin for that protocol. See
  [String and Structured Locations](README/key-concepts.md#string-and-structured-locations).
- A [`ProviderRegistry`](https://flowscripter.github.io/pluggable-io-framework/classes/ProviderRegistry.html) keyed by protocol and payload kind, with more than one
  implementation of a protocol installed side by side (e.g. JS and native
  `file` providers).
- Negotiation of the payload kind, memory domain and payload type between
  source and sink, falling back to the cheapest registered payload converter
  plugin.
- [`copy`](https://flowscripter.github.io/pluggable-io-framework/functions/copy.html)/[`move`](https://flowscripter.github.io/pluggable-io-framework/functions/move.html) over explicit entry, container and glob pattern targets,
  with `cp -r` semantics for containers.
- Direct provider-to-provider transfers, multipart transfers with negotiated
  part sizes, zero-copy lease transfers into sink-provided buffers, or plain
  streaming - chosen automatically.
- Graceful stop and cancellation, per-part retries, resumable writes and
  automatic reconnection of live sources with gap reporting.
- Concurrency-bounded recursive and pattern transfers with progress
  telemetry.
- Provider composition: a provider can resolve other installed providers.
- A [`GatewayRegistry`](https://flowscripter.github.io/pluggable-io-framework/classes/GatewayRegistry.html) that discovers gateway plugins (such as the HTTP
  gateway) by id and starts them, separately from provider discovery.
- Stream decorators: [`seekable`](https://flowscripter.github.io/pluggable-io-framework/functions/seekable.html), [`locallyCached`](https://flowscripter.github.io/pluggable-io-framework/functions/locallyCached.html) and the [`rangeCached`](https://flowscripter.github.io/pluggable-io-framework/functions/rangeCached.html)
  block cache for byte-range reads.
- Bun based, written in TypeScript, based on native JavaScript modules.

## Usage Examples

- [flowscripter-io-cli](https://github.com/flowscripter/flowscripter-io-cli)
  is a CLI application based on this framework.
- [io-plugin-filesystem](https://github.com/flowscripter/io-plugin-filesystem)
  is the reference `file` provider plugin.

```typescript
import {
  DefaultPluginManager,
  LocalFolderPluginRepository,
} from "@flowscripter/dynamic-plugin-framework";
import { copy, ProviderRegistry } from "@flowscripter/pluggable-io-framework";

const registry = new ProviderRegistry(
  new DefaultPluginManager([new LocalFolderPluginRepository("./plugins")]),
);
await registry.discover();

const { source, dest, options } = await registry.createProvidersForTransfer(
  "file:///data/in",
  "s3://bucket/out",
);

const result = await copy(
  source.provider,
  source.target,
  dest.provider,
  dest.target,
  {
    ...options,
    telemetry: { onProgress: (event) => console.log(event) },
  },
);
console.log(result.path);
```

## Further Details

- [Key Concepts](./README/key-concepts.md)
- [Implementation Details](./README/implementation-details.md)
- [Plugins](./README/plugins.md)
- [Development](./README/development.md)
- [API Documentation](https://flowscripter.github.io/pluggable-io-framework/index.html)

## Design Records

- [Architecture decision records](design/adr/) for decisions specific to this repo
- [Change specs and plans](design/changes/) from the agentic development workflow

## License

MIT © Flowscripter
