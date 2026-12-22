# 0002: Gateways Are Discovered by a Separate Registry

- **Status:** Accepted
- **Date:** 2026-12-22

## Context

io-gateway-http#43 adds a gateway extension point to pluggable-io-framework-api, so a host can install and swap gateways (io-gateway-http today, a future FUSE gateway) from its plugin store. Gateway discovery could live in `ProviderRegistry`, which already discovers provider factories and payload converters, or in a registry of its own. A gateway is not a provider: it consumes providers through a `ProviderResolver` and exposes them to tools as URLs or paths.

## Decision

`GatewayRegistry` discovers gateway factories on their own extension point, keyed by factory `id`. `ProviderRegistry` doesn't register or instantiate gateway extensions, and `GatewayRegistry` doesn't register provider or converter extensions. A host passes its `ProviderRegistry` (or any `ProviderResolver`) to a started gateway's `grantLocation`.

## Consequences

- A host that only transfers data, and never serves a tool, never loads a gateway plugin.
- A host that wants gateways creates and discovers a second registry over the same `PluginManager`.
- Choosing a gateway is by `id`, with no negotiation: with one installed the host can omit the id, with several it must name one.
