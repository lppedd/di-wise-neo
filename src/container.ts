import { ContainerImpl } from "./containerImpl";
import type { ClassProvider, ExistingProvider, FactoryProvider, ValueProvider } from "./provider";
import type { Scope } from "./scope";
import type { Constructor, ProviderType, Token } from "./token";
import type { RegistrationOptions, TokenRegistry } from "./tokenRegistry";
import type { RequiredNonNullable } from "./utils/requiredNonNullable";

/**
 * Container creation options.
 */
export interface ContainerOptions {
  /**
   * The default scope for registrations.
   *
   * Applies only to registrations made in this container, not to those inherited from a parent.
   *
   * @defaultValue Transient
   */
  readonly defaultScope?: Scope | undefined;

  /**
   * Whether to automatically register an unregistered class when resolving it as a token.
   *
   * @defaultValue false
   */
  readonly autoRegister?: boolean | undefined;

  /**
   * Whether to also dispose values provided via {@link ValueProvider},
   * which are not created by the container, when the container is disposed.
   *
   * @defaultValue false
   */
  readonly disposeUnmanaged?: boolean | undefined;
}

/**
 * Child container creation options.
 *
 * Any {@link ContainerOptions} option that is not set is inherited from the parent container.
 */
export interface ChildContainerOptions extends ContainerOptions {
  /**
   * Whether to copy the parent container's {@link ContainerHook}(s) at creation time.
   *
   * @defaultValue true
   */
  readonly copyHooks?: boolean | undefined;
}

/**
 * A hook into the lifecycle of a {@link Container}.
 */
export interface ContainerHook {
  /**
   * Called when the container provides a value for a {@link Token}.
   * - For **Transient**-scoped tokens, it is called each time the token is resolved,
   *   which might mean multiple times per resolution graph.
   * - For **Resolution**-scoped tokens, it is called once per token resolution graph.
   * - For **Container**-scoped tokens, it is called once, when the value is created and cached.
   *
   * It is not called for {@link ValueProvider} values.
   *
   * @param value - The provided value.
   * @param scope - The {@link Scope} of the provided value.
   *
   * @experimental
   */
  readonly onProvide?: ((value: unknown, scope: Scope) => void) | undefined;

  /**
   * Called after the container has been disposed.
   *
   * @param values - All distinct values that were cached by the disposed container.
   *   Currently, only **Container**-scoped token values are cached.
   *
   * @experimental
   */
  readonly onDispose?: ((values: unknown[]) => void) | undefined;
}

/**
 * A Dependency Injection container.
 */
export interface Container {
  /**
   * @internal
   */
  readonly registry: TokenRegistry;

  /**
   * The options used to create this container.
   */
  readonly options: RequiredNonNullable<ContainerOptions>;

  /**
   * The parent container, or `undefined` if this is the root container.
   */
  readonly parent: Container | undefined;

  /**
   * Whether this container is disposed.
   */
  readonly isDisposed: boolean;

  /**
   * Creates a new child container that inherits this container's options,
   * unless overridden by the given ones.
   */
  createChild(options?: ChildContainerOptions): Container;

  /**
   * Clears and returns all distinct values cached by this container without disposing them.
   *
   * Parent and child containers are not affected.
   */
  clearCache(): unknown[];

  /**
   * Returns the value cached by the most recent registration of the token,
   * or `undefined` if no value has been cached yet.
   *
   * Registrations in this container take precedence over those in parent containers.
   *
   * Only **Container**-scoped values are cached.
   */
  getCached<Value>(token: Token<Value>): Value | undefined;

  /**
   * Returns all distinct values cached by the registrations of the token, in registration order.
   *
   * If the token is registered in this container, registrations in parent containers are ignored.
   *
   * Only **Container**-scoped values are cached.
   */
  getAllCached<Value>(token: Token<Value>): Value[];

  /**
   * Removes all registrations from this container and returns the distinct values
   * they cached, without disposing them.
   *
   * Parent and child containers are not affected.
   */
  resetRegistry(): unknown[];

  /**
   * Returns whether the token, optionally qualified by `name`, is registered
   * in this container or in any of its parent containers.
   */
  isRegistered<Value>(token: Token<Value>, name?: string): boolean;

  /**
   * Registers a {@link ClassProvider}, using the class itself as its token.
   *
   * The name, scope, and aliases of the registration are taken from the class decorators
   * ({@link Named}, {@link Scoped}, {@link Alias}), if present.
   *
   * @throws {Error} If the name qualifier is already used by another registration of the class.
   * @throws {Error} If the class is decorated with {@link EagerInstantiate}, and its instance cannot be created.
   */
  register<Instance extends object>(Class: Constructor<Instance>): Container;

  /**
   * Registers a {@link ProviderType} with its default provider and registration options.
   *
   * @throws {Error} If the name qualifier is empty or blank, or already used by another registration of the token.
   * @throws {Error} If the default provider's class is decorated with {@link EagerInstantiate},
   *   and its instance cannot be created.
   */
  register<Value>(token: ProviderType<Value>): Container;

  /**
   * Registers a {@link ClassProvider} with a token.
   *
   * @throws {Error} If the name qualifier is empty or blank, or already used by another registration of the token.
   * @throws {Error} If the class is decorated with {@link EagerInstantiate}, and its instance cannot be created.
   */
  register<Instance extends object, ProviderInstance extends Instance>(
    token: Token<Instance>,
    provider: ClassProvider<ProviderInstance>,
    options?: RegistrationOptions,
  ): Container;

  /**
   * Registers a {@link FactoryProvider} with a token.
   *
   * @throws {Error} If the name qualifier is empty or blank, or already used by another registration of the token.
   */
  register<Value, ProviderValue extends Value>(
    token: Token<Value>,
    provider: FactoryProvider<ProviderValue>,
    options?: RegistrationOptions,
  ): Container;

  /**
   * Registers an {@link ExistingProvider} with a token, aliasing the token set in `useExisting`.
   *
   * @throws {Error} If the name qualifier is empty or blank, or already used by another registration of the token.
   * @throws {Error} If the token aliases itself.
   */
  register<Value, ProviderValue extends Value>(token: Token<Value>, provider: ExistingProvider<ProviderValue>): Container;

  /**
   * Registers a {@link ValueProvider} with a token.
   *
   * The value is never cached (scopes do not apply) and is simply returned as-is.
   *
   * @throws {Error} If the name qualifier is empty or blank, or already used by another registration of the token.
   */
  register<Value, ProviderValue extends Value>(token: Token<Value>, provider: ValueProvider<ProviderValue>): Container;

  /**
   * Removes the registrations of the token from this container and returns the distinct
   * values they cached, without disposing them. When a `name` is provided, only the
   * registration with that `name` is removed.
   *
   * Parent and child containers are not affected.
   */
  unregister<Value>(token: Token<Value>, name?: string): Value[];

  /**
   * Resolves the given class to the instance provided by its most recent registration,
   * optionally qualified by `name`.
   *
   * Registrations in this container take precedence over those in parent containers.
   *
   * If the class is not registered, but it is decorated with {@link AutoRegister}
   * or {@link ContainerOptions.autoRegister} is true, it is registered automatically.
   *
   * @throws {Error} If the class is not registered and cannot be auto-registered.
   * @throws {Error} If a circular dependency is detected.
   */
  resolve<Instance extends object>(Class: Constructor<Instance>, name?: string): Instance;

  /**
   * Resolves the given token to the value provided by its most recent registration,
   * optionally qualified by `name`.
   *
   * Registrations in this container take precedence over those in parent containers.
   *
   * @throws {Error} If the token is not registered.
   * @throws {Error} If a circular dependency is detected.
   */
  resolve<Value>(token: Token<Value>, name?: string): Value;

  /**
   * Tries to resolve the given class to the instance provided by its most recent registration,
   * optionally qualified by `name`.
   *
   * Registrations in this container take precedence over those in parent containers.
   *
   * If the class is not registered, but it is decorated with {@link AutoRegister}
   * or {@link ContainerOptions.autoRegister} is true, it is registered automatically.
   * Otherwise, `undefined` is returned.
   *
   * @throws {Error} If a circular dependency is detected.
   */
  tryResolve<Instance extends object>(Class: Constructor<Instance>, name?: string): Instance | undefined;

  /**
   * Tries to resolve the given token to the value provided by its most recent registration,
   * optionally qualified by `name`.
   *
   * Registrations in this container take precedence over those in parent containers.
   *
   * Returns `undefined` if the token is not registered.
   *
   * @throws {Error} If a circular dependency is detected.
   */
  tryResolve<Value>(token: Token<Value>, name?: string): Value | undefined;

  /**
   * Resolves the given class to all instances provided by its registrations, in registration order.
   *
   * If the class is registered in this container, registrations in parent containers are ignored.
   *
   * If the class is not registered, but it is decorated with {@link AutoRegister}
   * or {@link ContainerOptions.autoRegister} is true, it is registered automatically.
   *
   * @throws {Error} If the class is not registered and cannot be auto-registered.
   * @throws {Error} If a circular dependency is detected.
   */
  resolveAll<Instance extends object>(Class: Constructor<Instance>): Instance[];

  /**
   * Resolves the given token to all values provided by its registrations, in registration order.
   *
   * If the token is registered in this container, registrations in parent containers are ignored.
   *
   * @throws {Error} If the token is not registered.
   * @throws {Error} If a circular dependency is detected.
   */
  resolveAll<Value>(token: Token<Value>): Value[];

  /**
   * Tries to resolve the given class to all instances provided by its registrations,
   * in registration order.
   *
   * If the class is registered in this container, registrations in parent containers are ignored.
   *
   * If the class is not registered, but it is decorated with {@link AutoRegister}
   * or {@link ContainerOptions.autoRegister} is true, it is registered automatically.
   * Otherwise, an empty array is returned.
   *
   * @throws {Error} If a circular dependency is detected.
   */
  tryResolveAll<Instance extends object>(Class: Constructor<Instance>): Instance[];

  /**
   * Tries to resolve the given token to all values provided by its registrations,
   * in registration order.
   *
   * If the token is registered in this container, registrations in parent containers are ignored.
   *
   * Returns an empty array if the token is not registered.
   *
   * @throws {Error} If a circular dependency is detected.
   */
  tryResolveAll<Value>(token: Token<Value>): Value[];

  /**
   * Adds a hook to observe the lifecycle of container-managed values.
   * Does nothing if the hook has already been added.
   */
  addHook(hook: ContainerHook): void;

  /**
   * Removes a previously added hook.
   * Does nothing if the hook has not been added.
   */
  removeHook(hook: ContainerHook): void;

  /**
   * Disposes this container and all its cached values.
   *
   * Child containers are disposed first, in creation order.
   *
   * Values with a `dispose()` method are disposed, and the outcomes are returned as an array
   * of promises. Callers may await them (e.g., using `Promise.allSettled()`) to ensure
   * that all async disposals have completed. See also {@link ContainerOptions.disposeUnmanaged}.
   *
   * Once disposed, calling any other method on the container throws an error.
   */
  dispose(): Promise<unknown>[];
}

/**
 * Creates a new container.
 */
// @__NO_SIDE_EFFECTS__
export function createContainer(options?: ContainerOptions): Container {
  return new ContainerImpl(undefined, options);
}
