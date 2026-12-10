import { inject } from "./inject";
import { injectAll } from "./injectAll";
import { ensureInjectionContext, provideInjectionContext, useInjectionContext } from "./injectionContext";
import { optional } from "./optional";
import { optionalAll } from "./optionalAll";
import type { Constructor, Token, Type } from "./token";
import { build } from "./tokenRegistry";

/**
 * Allows performing injections outside the normal injection context window.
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
 *     // reuses the one in which it was injected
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
 *     // reuses the one in which it was injected
 *     return (this.wand ??= this.injector.inject(Wand));
 *   }
 * }
 * ```
 */
export const Injector: Type<Injector> = /* @__PURE__ */ build<Injector>(() => {
  const creationContext = ensureInjectionContext("Injector factory");
  const runInContext = <R>(fn: () => R): R => {
    const currentContext = useInjectionContext();

    // If this injector's container is already resolving, join that resolution,
    // so Resolution-scoped values are shared and circular dependencies are caught
    if (currentContext?.container === creationContext.container) {
      return fn();
    }

    // Otherwise (no resolution, or another container's), go back to the context
    // this injector was created in, so it still resolves from its own container
    const cleanup = provideInjectionContext(creationContext);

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
