import { inject } from "./inject";
import { injectAll } from "./injectAll";
import { createResolution, ensureInjectionContext, provideInjectionContext, useInjectionContext } from "./injectionContext";
import { optional } from "./optional";
import { optionalAll } from "./optionalAll";
import type { Constructor, Token, Type } from "./token";
import { build } from "./tokenRegistry";

/**
 * Allows performing injections outside the normal injection context window.
 *
 * The injector resolves values from the container it was injected from, like {@link Container.resolve}.
 * If that container is already resolving (e.g., the injector is used inside a constructor),
 * the injector joins that resolution.
 * Otherwise, each call starts a new resolution, with its own **Resolution**-scoped values.
 *
 * Example:
 * ```ts
 * class Wizard {
 *   private injector = inject(Injector);
 *
 *   // Lazily initialize the wand property
 *   private wand?: Wand;
 *
 *   getWand(): Wand {
 *     // There is no injection context here, but the injector
 *     // resolves from the container in which it was injected
 *     return (this.wand ??= this.injector.inject(Wand));
 *   }
 * }
 * ```
 */
export interface Injector {
  /**
   * Injects the instance associated with the given class.
   *
   * @throws {Error} If the class is not registered in the container.
   * @throws {Error} If a circular dependency is detected.
   */
  inject<Instance extends object>(Class: Constructor<Instance>, name?: string): Instance;

  /**
   * Injects the value associated with the given token.
   *
   * @throws {Error} If the token is not registered in the container.
   * @throws {Error} If a circular dependency is detected.
   */
  inject<Value>(token: Token<Value>, name?: string): Value;

  /**
   * Injects all instances provided by the registrations associated with the given class.
   *
   * @throws {Error} If the class is not registered in the container.
   * @throws {Error} If a circular dependency is detected.
   */
  injectAll<Instance extends object>(Class: Constructor<Instance>): Instance[];

  /**
   * Injects all values provided by the registrations associated with the given token.
   *
   * @throws {Error} If the token is not registered in the container.
   * @throws {Error} If a circular dependency is detected.
   */
  injectAll<Value>(token: Token<Value>): Value[];

  /**
   * Injects the instance associated with the given class,
   * or `undefined` if the class is not registered in the container.
   *
   * @throws {Error} If a circular dependency is detected.
   */
  optional<Instance extends object>(Class: Constructor<Instance>, name?: string): Instance | undefined;

  /**
   * Injects the value associated with the given token,
   * or `undefined` if the token is not registered in the container.
   *
   * @throws {Error} If a circular dependency is detected.
   */
  optional<Value>(token: Token<Value>, name?: string): Value | undefined;

  /**
   * Injects all instances provided by the registrations associated with the given class
   * or an empty array if the class is not registered in the container.
   *
   * @throws {Error} If a circular dependency is detected.
   */
  optionalAll<Instance extends object>(Class: Constructor<Instance>): Instance[];

  /**
   * Injects all values provided by the registrations associated with the given token
   * or an empty array if the token is not registered in the container.
   *
   * @throws {Error} If a circular dependency is detected.
   */
  optionalAll<Value>(token: Token<Value>): Value[];

  /**
   * Runs a function inside the injection context of this injector.
   *
   * All injections performed by the function share the same resolution,
   * and thus the same **Resolution**-scoped values.
   *
   * Note that injection functions (`inject`, `injectAll`, `optional`, `optionalAll`)
   * are only usable synchronously: they cannot be called from asynchronous callbacks
   * or after any `await` points.
   *
   * @param fn - The function to run in the context of this injector.
   * @returns The return value of the function.
   */
  runInContext<ReturnType>(fn: () => ReturnType): ReturnType;
}

/**
 * Allows performing injections outside the normal injection context window.
 *
 * The injector resolves values from the container it was injected from, like {@link Container.resolve}.
 * If that container is already resolving (e.g., the injector is used inside a constructor),
 * the injector joins that resolution.
 * Otherwise, each call starts a new resolution, with its own **Resolution**-scoped values.
 *
 * Example:
 * ```ts
 * class Wizard {
 *   private injector = inject(Injector);
 *
 *   // Lazily initialize the wand property
 *   private wand?: Wand;
 *
 *   getWand(): Wand {
 *     // There is no injection context here, but the injector
 *     // resolves from the container in which it was injected
 *     return (this.wand ??= this.injector.inject(Wand));
 *   }
 * }
 * ```
 */
export const Injector: Type<Injector> = /* @__PURE__ */ build<Injector>(() => {
  // Only the container is kept. Keeping the creation context would also keep
  // its resolution, and every value cached in it, alive as long as the injector.
  const container = ensureInjectionContext("Injector factory").container;
  const runInContext = <R>(fn: () => R): R => {
    const currentContext = useInjectionContext();

    // If this injector's container is already resolving, join that resolution,
    // so Resolution-scoped values are shared and circular dependencies are caught
    if (currentContext?.container === container) {
      return fn();
    }

    // Otherwise (no resolution, or another container's), start a new resolution
    // in this injector's container, as Container.resolve does
    const cleanup = provideInjectionContext({
      container: container,
      resolution: createResolution(),
    });

    try {
      return fn();
    } finally {
      cleanup();
    }
  };

  return {
    inject: <T>(token: Token<T>, name?: string) => runInContext(() => inject(token, name)),
    injectAll: <T>(token: Token<T>) => runInContext(() => injectAll(token)),
    optional: <T>(token: Token<T>, name?: string) => runInContext(() => optional(token, name)),
    optionalAll: <T>(token: Token<T>) => runInContext(() => optionalAll(token)),
    runInContext: runInContext,
  };
}, "Injector");
