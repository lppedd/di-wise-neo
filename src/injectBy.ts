import { inject } from "./inject";
import { ensureInjectionContext } from "./injectionContext";
import type { Constructor, Token } from "./token";

/**
 * Injects the instance associated with the given class.
 *
 * Compared to {@link inject}, `injectBy` accepts a `thisArg` argument
 * (e.g., the containing class instance), which is used to resolve circular dependencies.
 *
 * Example:
 * ```ts
 * class Wand {
 *   // Receives the Wizard instance that is injecting this Wand
 *   owner = inject(Wizard);
 * }
 *
 * class Wizard {
 *   // Passing this breaks the Wizard -> Wand -> Wizard cycle
 *   wand = injectBy(this, Wand);
 * }
 * ```
 *
 * @param thisArg - The containing instance, used to help resolve circular dependencies.
 * @param Class - The class to resolve.
 * @param name - The name qualifier of the class to resolve.
 * @throws {Error} If called outside an injection context.
 * @throws {Error} If the class is not registered in the container.
 */
export function injectBy<Instance extends object>(thisArg: object, Class: Constructor<Instance>, name?: string): Instance;

/**
 * Injects the value associated with the given token.
 *
 * Compared to {@link inject}, `injectBy` accepts a `thisArg` argument
 * (e.g., the containing class instance), which is used to resolve circular dependencies.
 *
 * Example:
 * ```ts
 * class Wand {
 *   // Receives the Wizard instance that is injecting this Wand
 *   owner = inject(Wizard);
 * }
 *
 * class Wizard {
 *   // Passing this breaks the Wizard -> Wand -> Wizard cycle
 *   wand = injectBy(this, Wand);
 * }
 * ```
 *
 * @param thisArg - The containing instance, used to help resolve circular dependencies.
 * @param token - The token to resolve.
 * @param name - The name qualifier of the token to resolve.
 * @throws {Error} If called outside an injection context.
 * @throws {Error} If the token is not registered in the container.
 */
export function injectBy<Value>(thisArg: object, token: Token<Value>, name?: string): Value;

export function injectBy<T>(thisArg: object, token: Token<T>, name?: string): T {
  const context = ensureInjectionContext("injectBy()");
  const resolution = context.resolution;
  const currentFrame = resolution.stack.peek();

  if (!currentFrame) {
    return inject(token, name);
  }

  const cleanup = resolution.dependents.set(currentFrame.provider, { current: thisArg });

  try {
    return inject(token, name);
  } finally {
    cleanup();
  }
}
