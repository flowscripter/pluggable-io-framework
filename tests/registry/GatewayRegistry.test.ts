import { describe, expect, test } from "bun:test";
import {
  type IOGatewayFactory,
  PLUGGABLE_IO_FRAMEWORK_GATEWAY_FACTORY_EXTENSION_POINT,
} from "@flowscripter/pluggable-io-framework-api";
import { GatewayRegistry } from "../../src/registry/GatewayRegistry.ts";
import { ProviderRegistry } from "../../src/registry/ProviderRegistry.ts";
import {
  makeFakeFactory,
  makeFakeGatewayFactory,
  makeFakePluginManager,
} from "../fixtures/fakeFactories.ts";

async function registryOf(
  gateways: IOGatewayFactory[],
): Promise<GatewayRegistry> {
  const registry = new GatewayRegistry(makeFakePluginManager([], [], gateways));
  await registry.discover();
  return registry;
}

describe("GatewayRegistry", () => {
  test("with one installed and no id, returns it", async () => {
    const http = makeFakeGatewayFactory({ id: "http" });
    const registry = await registryOf([http]);
    expect(registry.getIds()).toEqual(["http"]);
    expect(registry.getFactory()).toBe(http);
  });

  test("with two installed, an id chooses one", async () => {
    const http = makeFakeGatewayFactory({ id: "http" });
    const fuse = makeFakeGatewayFactory({ id: "fuse" });
    const registry = await registryOf([http, fuse]);
    expect(registry.getIds()).toEqual(["fuse", "http"]);
    expect(registry.getFactory("fuse")).toBe(fuse);
    expect(registry.getFactory("http")).toBe(http);
  });

  test("with two installed and no id, fails listing both ids", async () => {
    const registry = await registryOf([
      makeFakeGatewayFactory({ id: "http" }),
      makeFakeGatewayFactory({ id: "fuse" }),
    ]);
    expect(() => registry.getFactory()).toThrow(
      "Several gateways installed, choose one by id: fuse, http",
    );
  });

  test("with none installed and no id, fails", async () => {
    const registry = await registryOf([]);
    expect(registry.getIds()).toEqual([]);
    expect(() => registry.getFactory()).toThrow("No gateway installed");
  });

  test("an unknown id fails listing the installed ids", async () => {
    const registry = await registryOf([makeFakeGatewayFactory({ id: "http" })]);
    expect(() => registry.getFactory("fuse")).toThrow(
      'No gateway with id "fuse" (available: http)',
    );
  });

  test("two factories with the same id fail discovery naming both handles", async () => {
    const registry = new GatewayRegistry(
      makeFakePluginManager(
        [],
        [],
        [
          makeFakeGatewayFactory({ id: "http" }),
          makeFakeGatewayFactory({ id: "http" }),
        ],
      ),
    );
    await expect(registry.discover()).rejects.toThrow(
      'Gateways "gateway-0-http" and "gateway-1-http" both provide id "http"',
    );
  });

  test("startGateway validates the config and starts the chosen gateway", async () => {
    const http = makeFakeGatewayFactory({ id: "http" });
    const fuse = makeFakeGatewayFactory({ id: "fuse" });
    const registry = await registryOf([http, fuse]);
    const gateway = await registry.startGateway("http", { port: 8080 });
    expect(gateway.locatorKind).toBe("url");
    expect(http.starts).toEqual([{ port: 8080 }]);
    expect(fuse.starts).toEqual([]);
    await expect(
      registry.startGateway("http", { port: "x" }),
    ).rejects.toThrow();
    expect(http.starts).toHaveLength(1);
    await gateway.close();
  });

  test("startGateway without an id starts the only gateway", async () => {
    const http = makeFakeGatewayFactory({ id: "http" });
    const registry = await registryOf([http]);
    await registry.startGateway(undefined, { port: 1 });
    expect(http.starts).toEqual([{ port: 1 }]);
  });

  test("gateway and provider discovery do not touch each other's extension point", async () => {
    const file = makeFakeFactory({ protocol: "file" });
    const http = makeFakeGatewayFactory({ id: "http" });
    const manager = makeFakePluginManager([file], [], [http]);
    const registered: string[] = [];
    const register = manager.registerExtensions.bind(manager);
    manager.registerExtensions = async (extensionPoint: string) => {
      registered.push(extensionPoint);
      await register(extensionPoint);
    };
    const providers = new ProviderRegistry(manager);
    await providers.discover();
    expect(registered).not.toContain(
      PLUGGABLE_IO_FRAMEWORK_GATEWAY_FACTORY_EXTENSION_POINT,
    );
    expect(providers.getProtocols()).toEqual(["file"]);
    registered.length = 0;
    const gateways = new GatewayRegistry(manager);
    await gateways.discover();
    expect(registered).toEqual([
      PLUGGABLE_IO_FRAMEWORK_GATEWAY_FACTORY_EXTENSION_POINT,
    ]);
    expect(gateways.getIds()).toEqual(["http"]);
  });
});
