import { ensureInjectionContext } from "./injectionContext";
import type { Constructor, Token } from "./token";

/**
 * Injects the instance associated with the given class.
 *
 * Use {@link injectBy} when you need to resolve circular dependencies.
 *
 * @throws {Error} If called outside an injection context.
 * @throws {Error} If the class is not registered in the container.
 * @throws {Error} If a circular dependency is detected.
 */
export function inject<Instance extends object>(Class: Constructor<Instance>, name?: string): Instance;

/**
 * Injects the value associated with the given token.
 *
 * Use {@link injectBy} when you need to resolve circular dependencies.
 *
 * @throws {Error} If called outside an injection context.
 * @throws {Error} If the token is not registered in the container.
 * @throws {Error} If a circular dependency is detected.
 */
export function inject<Value>(token: Token<Value>, name?: string): Value;

export function inject<T>(token: Token<T>, name?: string): T {
  const context = ensureInjectionContext("inject()");
  return context.container.resolve(token, name);
}
