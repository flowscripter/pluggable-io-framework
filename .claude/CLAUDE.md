# pluggable-io-framework

Orchestration layer of the Flowscripter pluggable IO framework (contracts live in `../pluggable-io-framework-api`).

## Design records

- `.claude/plans/` holds interviewed design plans. Current: `further-requirements-for-the-cozy-russell.md` (protocol-aware locations, s3/http plugins, CLI, native filesystem plugin, plus contracts for future media protocols and a Future/roadmap section).
- Earlier: `i-have-reviewed-the-eager-hellman.md` (multipart negotiation, recursive copy/move, concurrency, retries, progress).

## Key decisions (cozy-russell plan, 2026-10-01)

- Terminology follows `docs/design/domain-model-concepts.md`: stream unit `ChunkRef` -> `Item { attributes, payload: JsPayload | NativePayload }`, `ChunkKind` -> `PayloadKind`, `ChunkConverter` -> `PayloadConverter`; stored file/object -> "entry" (`EntryProperties`, `LocationTarget` `entry | container | pattern`, `isContainer`, `createContainer`); CLI `--payload-kind`. Breaking API changes are acceptable.
- `PayloadKind` stays `js | native`; `NativePayload.domain` = addressability ("host", later "cuda:N"); memory registration (libfabric) lives in `descriptor.registrations`, not as a domain.
- One kind per factory, `domains[]` in preference order; negotiation = common (kind, domain) -> cheapest single registered converter -> error.
- Payload types (`StreamHandle.payloadType`, factory `readPayloadTypes`/`writePayloadTypes`) are opaque IDs (`"bytes"` built in); meaning belongs to a future packet schema registry; framework only exact-matches IDs.
- Sink-provided buffers (leases) are native-only and engine-driven (pipelined, depth 2).
- `TransferOptions.signal` = cancel/abort sink, `stop` = graceful/close sink. `copy` stays named copy; `StreamHandle.bounded` marks live sources; `move` rejects unbounded.
- Resume via serializable `ResumeToken` from the writable handle; per-part multipart retry; live sources reconnect with `discontinuity` flag.
- Composite schemes: protocol = token before first `+` (`tams+https:` -> `tams`).
- Native providers use a Rust I/O thread + bounded ring + pluggable `NativeWaker`: default `CallbackWaker` (Bun `JSCallback` with `threadsafe: true`, documented but experimental), fallback `WorkerWaker` (shared Worker); no synchronous blocking FFI.
- S3 plugin uses `@aws-sdk/client-s3`, not Bun's `S3Client` (no exposed multipart UploadId/ListParts, server-side copy or tagging).

## Structured locations and multipart resume (2026-10-07, PR #21, framework 2.1.0)

- `ProviderRegistry.createProviderForLocation`/`createProvidersForTransfer` accept `string | StructuredLocation` (`{ protocol, location }`); structured skips `detectProtocol`/`parseLocationString`. CLI uses only structured; strings stay for `ProviderResolver` (composite providers like TAMS get URLs). Dropping strings = API major; Nick asked, recommendation was keep both.
- A file location string always becomes a `container` target (`parseFileLocationString` returns only `{ path }`), so single-entry/pattern needs structured locations.
- Multipart retry: if the failed `MultipartWriter` implements `ResumableWritable`, the retry calls `getMultipartWriter(key, partSize, { resume: token })` and sends parts from `floor(token.offset / partSize)` (API 3.1.0, api PR #23).
- Local dev against unreleased API: copy the API worktree's `index.ts`, `src` and built `dist` into `node_modules/@flowscripter/pluggable-io-framework-api` (tsc resolves `dist/index.d.ts`, bun resolves `index.ts`).

## Range cache decorator (#61, part 5 of #20)

- `rangeCached(handle, { blockSize = 256 KiB, maxBlocks = 64 })` in `src/decorators/rangeCached.ts`: LRU block cache over `RangeReadable<Js>` for the gateway and the libmediainfo FFI path. In-flight block fetches are shared; failed fetches are removed from the map so errors are never cached. JS payloads only.

## Gateway discovery (#74, WP2 of io-gateway-http#43)

- `GatewayRegistry` (`src/registry/GatewayRegistry.ts`) discovers `IOGatewayFactory` extensions on `PLUGGABLE_IO_FRAMEWORK_GATEWAY_FACTORY_EXTENSION_POINT` (api 3.3.0), keyed by `id`. It is separate from `ProviderRegistry` and never registers the provider or converter points (ADR 0002).
- Id rules: duplicate `id` fails discovery naming both handles; `getFactory(id)` fails listing installed ids for an unknown id; `getFactory()` returns the only factory and fails for none or several. `startGateway` is async so a `configSchema.parse` failure rejects rather than throws.
- Test fixture: `makeFakeGatewayFactory({ id })` (config `{ port: number }`, records `starts`); `makeFakePluginManager` takes gateways as a third argument.

## README API doc links

- Exported symbol names in `README.md` and `README/*.md` prose link to the typedoc pages (own, `pluggable-io-framework-api`, `dynamic-plugin-framework`). After changing exported names or README docs, run `bunx typedoc index.ts` then `python3 -I ~/projects/flowscripter/.github/actions/api-doc-links/api_doc_links.py --fix` (see the API Doc Links section of `.github`'s README), then `bunx oxfmt` (link widths re-pad tables).
