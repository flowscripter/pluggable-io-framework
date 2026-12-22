import type { PluginManager } from "@flowscripter/dynamic-plugin-framework";
import {
  type IOGateway,
  type IOGatewayFactory,
  PLUGGABLE_IO_FRAMEWORK_GATEWAY_FACTORY_EXTENSION_POINT,
} from "@flowscripter/pluggable-io-framework-api";

/**
 * Discovers gateway factories through a `dynamic-plugin-framework`
 * `PluginManager`, keyed by factory `id`, and starts gateways. It is
 * separate from {@link ProviderRegistry}: a gateway consumes providers and
 * is not one, so a host that never serves a tool never loads a gateway
 * plugin.
 */
export class GatewayRegistry {
  #factories = new Map<string, IOGatewayFactory>();

  public constructor(private readonly pluginManager: PluginManager) {}

  /**
   * Instantiates every registered gateway factory once. Fails, naming both
   * extensions, if two factories share an `id`.
   */
  public async discover(): Promise<void> {
    const extensionPoint =
      PLUGGABLE_IO_FRAMEWORK_GATEWAY_FACTORY_EXTENSION_POINT;
    await this.pluginManager.registerExtensions(extensionPoint);
    const factories = new Map<string, IOGatewayFactory>();
    const handles = new Map<string, string>();
    for (const extension of await this.pluginManager.getRegisteredExtensions(
      extensionPoint,
    )) {
      const factory = (await this.pluginManager.instantiate(
        extension.extensionHandle,
      )) as IOGatewayFactory;
      const clash = handles.get(factory.id);
      if (clash !== undefined) {
        throw new Error(
          `Gateways "${clash}" and "${extension.extensionHandle}" both provide id "${factory.id}"`,
        );
      }
      handles.set(factory.id, extension.extensionHandle);
      factories.set(factory.id, factory);
    }
    this.#factories = factories;
  }

  public getIds(): string[] {
    return [...this.#factories.keys()].sort();
  }

  /**
   * The factory with `id`. Without `id`, the only installed factory; fails
   * when none or several are installed, listing the installed ids.
   */
  public getFactory(id?: string): IOGatewayFactory {
    const ids = this.getIds();
    if (id !== undefined) {
      const factory = this.#factories.get(id);
      if (!factory) {
        throw new Error(
          `No gateway with id "${id}" (available: ${ids.join(", ")})`,
        );
      }
      return factory;
    }
    if (ids.length === 0) {
      throw new Error("No gateway installed");
    }
    if (ids.length > 1) {
      throw new Error(
        `Several gateways installed, choose one by id: ${ids.join(", ")}`,
      );
    }
    return this.#factories.get(ids[0] as string) as IOGatewayFactory;
  }

  /** Starts the gateway chosen as by {@link getFactory}, with `config` validated by its schema. */
  public async startGateway(id?: string, config?: unknown): Promise<IOGateway> {
    const factory = this.getFactory(id);
    return factory.start(factory.configSchema.parse(config));
  }
}
