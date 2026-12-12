import { check, getTokenName } from "./errors";
import type { Constructor, Token } from "./token";
import type { ClassRef } from "./tokenRef";

/**
 * Provides a class instance for a token via a class constructor.
 */
export interface ClassProvider<Instance extends object> {
  /**
   * The class to instantiate for the token.
   */
  readonly useClass: Constructor<Instance> | ClassRef<Instance>;

  /**
   * @hidden
   */
  readonly useFactory?: never;

  /**
   * @hidden
   */
  readonly useValue?: never;

  /**
   * @hidden
   */
  readonly useExisting?: never;

  /**
   * An optional name to qualify this provider.
   * If specified, the token must be resolved using the same name.
   *
   * Equivalent to decorating the class with `@Named(...)`, but takes precedence over it.
   *
   * Example:
   * ```ts
   * container.register(ISecretStorage, {
   *   useClass: PersistentSecretStorage,
   *   name: "persistent",
   * });
   *
   * // Function-based injection
   * class ExtensionContext {
   *   readonly secretStorage = inject(ISecretStorage, "persistent");
   * }
   *
   * // Or decorator-based injection
   * class ExtensionContext {
   *   constructor(@Inject(ISecretStorage) @Named("persistent") readonly secretStorage: SecretStorage) {}
   * }
   * ```
   */
  readonly name?: string | undefined;
}

/**
 * Provides a value for a token via a factory function.
 */
export interface FactoryProvider<Value> {
  /**
   * A function that produces the value at resolution time.
   *
   * The function runs inside the injection context and can
   * access dependencies via {@link inject}-like helpers.
   */
  readonly useFactory: (...args: []) => Value;

  /**
   * @hidden
   */
  readonly useClass?: never;

  /**
   * @hidden
   */
  readonly useValue?: never;

  /**
   * @hidden
   */
  readonly useExisting?: never;

  /**
   * An optional name to qualify this provider.
   * If specified, the token must be resolved using the same name.
   *
   * Example:
   * ```ts
   * container.register(ISecretStorage, {
   *   useFactory: () => new PersistentSecretStorage(),
   *   name: "persistent",
   * });
   *
   * // Function-based injection
   * class ExtensionContext {
   *   readonly secretStorage = inject(ISecretStorage, "persistent");
   * }
   *
   * // Or decorator-based injection
   * class ExtensionContext {
   *   constructor(@Inject(ISecretStorage) @Named("persistent") readonly secretStorage: SecretStorage) {}
   * }
   * ```
   */
  readonly name?: string | undefined;
}

/**
 * Provides a static - already constructed - value for a token.
 */
export interface ValueProvider<Value> {
  /**
   * The static value to associate with the token.
   */
  readonly useValue: Value;

  /**
   * @hidden
   */
  readonly useClass?: never;

  /**
   * @hidden
   */
  readonly useFactory?: never;

  /**
   * @hidden
   */
  readonly useExisting?: never;

  /**
   * An optional name to qualify this provider.
   * If specified, the token must be resolved using the same name.
   *
   * Example:
   * ```ts
   * container.register(ISecretStorage, {
   *   useValue: new PersistentSecretStorage(),
   *   name: "persistent",
   * });
   *
   * // Function-based injection
   * class ExtensionContext {
   *   readonly secretStorage = inject(ISecretStorage, "persistent");
   * }
   *
   * // Or decorator-based injection
   * class ExtensionContext {
   *   constructor(@Inject(ISecretStorage) @Named("persistent") readonly secretStorage: SecretStorage) {}
   * }
   * ```
   */
  readonly name?: string | undefined;
}

/**
 * Aliases another registered token.
 *
 * Resolving this token will return the value of the aliased one.
 */
export interface ExistingProvider<Value> {
  /**
   * The existing token to alias, with an optional name qualifier.
   *
   * Example:
   * ```ts
   * // Resolving ISecretStorage returns the PersistentSecretStorage instance
   * container.register(ISecretStorage, {
   *   useExisting: PersistentSecretStorage,
   * });
   *
   * // Resolving ISecretStorage returns the PersistentSecretStorage instance named "fileSystem"
   * container.register(ISecretStorage, {
   *   useExisting: [PersistentSecretStorage, "fileSystem"],
   * });
   * ```
   *
   * It can also be another named registration of the same token, e.g., to make it the default.
   * The alias is a registration of its own, so `resolveAll` returns the value of its target again.
   *
   * Example:
   * ```ts
   * container.register(ISecretStorage, { useClass: PersistentSecretStorage, name: "persistent" });
   * container.register(ISecretStorage, { useClass: InMemorySecretStorage, name: "memory" });
   *
   * // Makes the "persistent" storage the default
   * container.register(ISecretStorage, { useExisting: [ISecretStorage, "persistent"] });
   *
   * // Returns [PersistentSecretStorage, InMemorySecretStorage, PersistentSecretStorage]
   * container.resolveAll(ISecretStorage);
   * ```
   */
  readonly useExisting: Token<Value> | [Token<Value>, (string | undefined)?];

  /**
   * @hidden
   */
  readonly useClass?: never;

  /**
   * @hidden
   */
  readonly useFactory?: never;

  /**
   * @hidden
   */
  readonly useValue?: never;

  /**
   * An optional name to qualify this provider.
   * If specified, the token must be resolved using the same name.
   *
   * Example:
   * ```ts
   * container.register(ISecretStorage, {
   *   useExisting: PersistentSecretStorage,
   *   name: "persistent",
   * });
   *
   * // Function-based injection
   * class ExtensionContext {
   *   readonly secretStorage = inject(ISecretStorage, "persistent");
   * }
   *
   * // Or decorator-based injection
   * class ExtensionContext {
   *   constructor(@Inject(ISecretStorage) @Named("persistent") readonly secretStorage: SecretStorage) {}
   * }
   * ```
   */
  readonly name?: string | undefined;
}

/**
 * A token provider.
 */
export type Provider<Value> =
  | ClassProvider<Value & object> //
  | FactoryProvider<Value>
  | ValueProvider<Value>
  | ExistingProvider<Value>;

// @internal
export function isClassProvider<T>(provider: Provider<T>): provider is ClassProvider<T & object> {
  return "useClass" in provider;
}

// @internal
export function isFactoryProvider<T>(provider: Provider<T>): provider is FactoryProvider<T> {
  return "useFactory" in provider;
}

// @internal
export function isExistingProvider<T>(provider: Provider<T>): provider is ExistingProvider<T> {
  return "useExisting" in provider;
}

const providerKinds = ["useClass", "useFactory", "useValue", "useExisting"] as const;

// @internal
export function checkSingleProviderKind<T>(token: Token<T>, provider: Provider<T>): void {
  const kinds = providerKinds.filter((kind) => kind in provider);
  check(kinds.length === 1, () => {
    const has = kinds.length === 0 ? "none" : `[${kinds.join(", ")}]`;
    return `provider for token ${getTokenName(token)} must specify exactly one kind, but has ${has}`;
  });
}
