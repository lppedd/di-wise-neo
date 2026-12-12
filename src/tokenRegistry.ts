import { check, getFullTokenName, getTokenName } from "./errors";
import type { ExistingProvider, FactoryProvider, Provider, ValueProvider } from "./provider";
import type { Scope } from "./scope";
import { type Constructor, createType, type Token, type Type } from "./token";
import type { TokenRef } from "./tokenRef";
import { getTypeName } from "./utils/typeName";
import type { ValueRef } from "./valueRef";

// @internal
export interface ConstructorProvider<Instance extends object> {
  readonly useClass: Constructor<Instance>;
}

/**
 * Token registration options.
 */
export interface RegistrationOptions {
  /**
   * The scope of the registration.
   *
   * If specified, it takes precedence over the scope set via class decorators
   * (e.g., {@link Scoped}) and over {@link ContainerOptions.defaultScope}.
   */
  readonly scope?: Scope | undefined;
}

// @internal
export type InjectDecorator = "Inject" | "InjectAll" | "Optional" | "OptionalAll";

// @internal
export interface MethodDependency {
  // The index of the annotated parameter (zero-based)
  readonly index: number;

  appliedBy?: InjectDecorator;
  tokenRef?: TokenRef<any>;
  name?: string;
}

// @internal
export interface Dependencies {
  readonly ctor: MethodDependency[];
  readonly methods: Map<string | symbol, MethodDependency[]>;
}

// @internal
export interface ClassRegistration<T> {
  readonly kind: "class";
  readonly provider: ConstructorProvider<T & object>;
  readonly dependencies: Dependencies;
  readonly scope: Scope;
  readonly name?: string | undefined;

  valueRef?: ValueRef<T> | undefined;
}

// @internal
export interface FactoryRegistration<T> {
  readonly kind: "factory";
  readonly provider: FactoryProvider<T>;
  readonly scope: Scope;
  readonly name?: string | undefined;

  valueRef?: ValueRef<T> | undefined;
}

// @internal
export interface ValueRegistration<T> {
  readonly kind: "value";
  readonly provider: ValueProvider<T>;
  readonly name?: string | undefined;

  // Declared so valueRef can be read from any registration
  valueRef?: undefined;
}

// @internal
export interface AliasRegistration<T> {
  readonly kind: "alias";
  readonly provider: ExistingProvider<T>;
  readonly name?: string | undefined;

  // Declared so valueRef can be read from any registration
  valueRef?: undefined;
}

// @internal
export type ScopedRegistration<T> = ClassRegistration<T> | FactoryRegistration<T>;

// @internal
export type Registration<T> = ScopedRegistration<T> | ValueRegistration<T> | AliasRegistration<T>;

// @internal
export class TokenRegistry {
  private readonly myParent: TokenRegistry | undefined;
  private readonly myRegistrations = new Map<Token<any>, Registration<any>[]>();

  constructor(parent?: TokenRegistry) {
    this.myParent = parent;
  }

  get<T extends object>(token: Constructor<T>, name?: string): Registration<T> | undefined;
  get<T>(token: Token<T>, name?: string): Registration<T> | undefined;
  get<T>(token: Token<T>, name?: string): Registration<T> | undefined {
    // To clarify, at(-1) means we take the last added registration for this token
    return this.getAll(token, name).at(-1);
  }

  getAll<T>(token: Token<T>, name?: string): Registration<T>[] {
    // Internal registrations cannot have a name
    const internal = name !== undefined ? undefined : internals.get(token);
    return (internal && [internal]) || this.lookup(token, name);
  }

  put<T>(token: Token<T>, registration: Registration<T>): void {
    check(!internals.has(token), () => `token ${getTokenName(token)} is reserved and cannot be registered`);
    let registrations = this.myRegistrations.get(token);

    if (registrations) {
      const name = registration.name;

      if (name !== undefined) {
        const exists = registrations.some((r) => r.name === name);
        check(!exists, () => `token ${getFullTokenName([token, name])} is already registered`);
      }
    } else {
      this.myRegistrations.set(token, (registrations = []));
    }

    registrations.push(registration);
  }

  delete<T>(token: Token<T>, name?: string): Registration<T>[] {
    const registrations = this.myRegistrations.get(token);

    if (!registrations) {
      // The token is not registered in this registry, so there is nothing to remove
      return [];
    }

    if (name !== undefined) {
      // Partition the registrations into the ones matching the name (to be removed)
      // and the ones not matching it (to be kept).
      // Note that 'removed' contains at most one registration, as names are unique per token (see put).
      const removed: Registration<T>[] = [];
      const kept: Registration<T>[] = [];

      for (const registration of registrations) {
        if (registration.name === name) {
          removed.push(registration);
        } else {
          kept.push(registration);
        }
      }

      if (kept.length > 0) {
        this.myRegistrations.set(token, kept);
      } else {
        // No registrations are left, so drop the token entry entirely instead of keeping an empty array.
        // An empty array would still be considered as "registered" by lookup,
        // and would prevent it from falling back to the parent registry.
        this.myRegistrations.delete(token);
      }

      // Empty if no registration matched the name, in which case the registry is left unchanged
      return removed;
    }

    // No name was passed, so remove all registrations of the token
    this.myRegistrations.delete(token);
    return registrations;
  }

  deleteAll(): Registration<any>[] {
    const registrations = [...this.myRegistrations.values()].flat();
    this.myRegistrations.clear();
    return registrations;
  }

  clearCache(): unknown[] {
    const values = new Set<unknown>();

    for (const registrations of this.myRegistrations.values()) {
      for (const registration of registrations) {
        const valueRef = registration.valueRef;

        if (valueRef) {
          values.add(valueRef.current);
        }

        registration.valueRef = undefined;
      }
    }

    return [...values];
  }

  private lookup<T>(token: Token<T>, name?: string): Registration<T>[] {
    // Look up the token in this registry first
    const registrations = this.myRegistrations.get(token);

    if (registrations) {
      if (name === undefined) {
        // No name was passed, so all registrations of the token in this registry are returned.
        // They shadow the registrations of the same token in parent registries, if any.
        return registrations;
      }

      // A name was passed, so only the registration with that name is of interest.
      // Names are unique per token within the same registry (see put).
      const named = registrations.filter((r) => r.name === name);
      check(named.length < 2, () => `internal: multiple registrations with name '${name}'`);

      if (named.length > 0) {
        return named;
      }

      // This registry has registrations for the token, but none with that name,
      // so the lookup must continue in parent registries
    }

    // The token, or the token with that name, is not registered in this registry,
    // so delegate the lookup to the parent registry, if any
    return this.myParent?.lookup(token, name) ?? [];
  }
}

// @internal
export function isBuilder(provider: Provider<any>): boolean {
  return builders.has(provider);
}

/**
 * Creates a one-off type token from a factory function.
 *
 * The token needs no registration, and the factory is invoked every time the token is injected.
 *
 * Example:
 * ```ts
 * class Wizard {
 *   // Customizes the injected Wand without registering a dedicated provider
 *   wand = inject(
 *     build(() => {
 *       const wand = inject(Wand);
 *       wand.owner = this;
 *       return wand;
 *     }),
 *   );
 * }
 * ```
 */
export function build<Value>(factory: (...args: []) => Value): Type<Value>;

// @internal
export function build<Value>(factory: (...args: []) => Value, debugName: string): Type<Value>;

// @__NO_SIDE_EFFECTS__
export function build<Value>(factory: (...args: []) => Value, debugName?: string): Type<Value> {
  const token = createType<Value>(debugName ?? `Build<${getTypeName(factory)}>`);
  const provider: FactoryProvider<Value> = {
    useFactory: factory,
  };

  internals.set(token, {
    kind: "factory",
    provider: provider,
    scope: "Transient",
  });

  builders.add(provider);
  return token;
}

const internals = new WeakMap<Token<any>, Registration<any>>();
const builders = new WeakSet<Provider<any>>();
