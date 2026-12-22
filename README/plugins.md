# Plugins

Plugin support is provided via
[dynamic-plugin-framework](https://github.com/flowscripter/dynamic-plugin-framework).

## Extension Points

| Extension point constant                                                                                                                                                                        | Extension type                                                                                                     |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| [`PLUGGABLE_IO_FRAMEWORK_PROVIDER_FACTORY_EXTENSION_POINT`](https://flowscripter.github.io/pluggable-io-framework-api/variables/PLUGGABLE_IO_FRAMEWORK_PROVIDER_FACTORY_EXTENSION_POINT.html)   | [`IOProviderFactory`](https://flowscripter.github.io/pluggable-io-framework-api/interfaces/IOProviderFactory.html) |
| [`PLUGGABLE_IO_FRAMEWORK_PAYLOAD_CONVERTER_EXTENSION_POINT`](https://flowscripter.github.io/pluggable-io-framework-api/variables/PLUGGABLE_IO_FRAMEWORK_PAYLOAD_CONVERTER_EXTENSION_POINT.html) | [`PayloadConverter`](https://flowscripter.github.io/pluggable-io-framework-api/interfaces/PayloadConverter.html)   |
| [`PLUGGABLE_IO_FRAMEWORK_GATEWAY_FACTORY_EXTENSION_POINT`](https://flowscripter.github.io/pluggable-io-framework-api/variables/PLUGGABLE_IO_FRAMEWORK_GATEWAY_FACTORY_EXTENSION_POINT.html)     | [`IOGatewayFactory`](https://flowscripter.github.io/pluggable-io-framework-api/interfaces/IOGatewayFactory.html)   |

## Writing a Plugin

Plugin authors should depend on
[`@flowscripter/pluggable-io-framework-api`](https://github.com/flowscripter/pluggable-io-framework-api)
rather than this package, as a `peerDependency`:

```json
{
  "peerDependencies": {
    "@flowscripter/pluggable-io-framework-api": "*"
  }
}
```

A provider plugin registers an [`IOProviderFactory`](https://flowscripter.github.io/pluggable-io-framework-api/interfaces/IOProviderFactory.html) that declares its
`protocol`, payload `kind`, location, config and property schemas, and
creates providers. Factories for the same protocol must use the same
top-level location fields. A converter plugin registers
[`PayloadConverter`](https://flowscripter.github.io/pluggable-io-framework-api/interfaces/PayloadConverter.html)s describing the kinds and domains they convert
between and whether they copy. A gateway plugin registers an
[`IOGatewayFactory`](https://flowscripter.github.io/pluggable-io-framework-api/interfaces/IOGatewayFactory.html) with an `id`, a locator kind (`url` or `path`), a config
schema and a `start` method that returns an [`IOGateway`](https://flowscripter.github.io/pluggable-io-framework-api/interfaces/IOGateway.html).

See [io-plugin-filesystem](https://github.com/flowscripter/io-plugin-filesystem)
for a reference provider plugin. There is no reference payload converter
plugin yet: the first one is planned as `nativePayloadConverter` in
`io-plugin-filesystem-native` (native[host] <-> js). A converter
has this shape, with `convert` being a [`convertFunc`](https://flowscripter.github.io/pluggable-io-framework-api/types/convertFunc.html):

```typescript
import {
  type PayloadConverter,
  PayloadKind,
} from "@flowscripter/pluggable-io-framework-api";

const hostToJs: PayloadConverter = {
  from: { kind: PayloadKind.Native, domain: "host" },
  to: { kind: PayloadKind.Js },
  cost: 1, // 0 = zero-copy, 1 = copies
  convert(item) {
    if (item.payload.kind !== PayloadKind.Native)
      throw new Error("expected a native payload");
    const data = copyFromNative(item.payload.ptr, item.payload.length); // runtime-specific
    item.payload.release();
    return {
      attributes: item.attributes,
      payload: { kind: PayloadKind.Js, data },
    };
  },
};
```

It is registered on [`PLUGGABLE_IO_FRAMEWORK_PAYLOAD_CONVERTER_EXTENSION_POINT`](https://flowscripter.github.io/pluggable-io-framework-api/variables/PLUGGABLE_IO_FRAMEWORK_PAYLOAD_CONVERTER_EXTENSION_POINT.html)
in the same way a provider factory is registered on the provider factory
extension point.

## Discovery

`ProviderRegistry.discover()` registers both extension points with the
[`PluginManager`](https://flowscripter.github.io/dynamic-plugin-framework/interfaces/PluginManager.html), instantiates every factory and converter once, and rejects
two factories for the same (protocol, kind) pair.

`GatewayRegistry.discover()` registers only the gateway extension point and
instantiates every gateway factory once. It is separate from
[`ProviderRegistry`](https://flowscripter.github.io/pluggable-io-framework/classes/ProviderRegistry.html), so a host that never serves a tool never loads a gateway
plugin. Gateways are chosen by `id`:

- `getIds()` lists the installed ids, sorted.
- `getFactory(id)` returns that factory, or fails listing the installed ids.
- `getFactory()` with no id returns the only installed factory, and fails
  when none or several are installed (listing the ids, so the host names
  one).
- `startGateway(id?, config?)` chooses a factory the same way, validates
  `config` with its `configSchema` and starts it.

Two factories with the same `id` fail discovery, naming both extensions.

```typescript
import {
  GatewayRegistry,
  ProviderRegistry,
} from "@flowscripter/pluggable-io-framework";

const providers = new ProviderRegistry(pluginManager);
await providers.discover();
const gateways = new GatewayRegistry(pluginManager);
await gateways.discover();

const gateway = await gateways.startGateway("http");
const grant = await gateway.grantLocation(providers, "file:///data/in", {
  scope: "read",
});
console.log(grant.locator);
```
