import { ensureInjectionContext } from "./injectionContext";
import type { Constructor, Token } from "./token";

/**
 * Injects all instances provided by the registrations associated with the given class.
 *
 * @throws {Error} If called outside an injection context.
 * @throws {Error} If the class is not registered in the container.
 * @throws {Error} If a circular dependency is detected.
 */
export function injectAll<Instance extends object>(Class: Constructor<Instance>): Instance[];

/**
 * Injects all values provided by the registrations associated with the given token.
 *
 * @throws {Error} If called outside an injection context.
 * @throws {Error} If the token is not registered in the container.
 * @throws {Error} If a circular dependency is detected.
 */
export function injectAll<Value>(token: Token<Value>): Value[];

export function injectAll<T>(token: Token<T>): T[] {
  const context = ensureInjectionContext("injectAll()");
  return context.container.resolveAll(token);
}
