import { ensureInjectionContext } from "./injectionContext";
import { optional } from "./optional";
import type { Constructor, Token } from "./token";

/**
 * Injects the instance associated with the given class,
 * or `undefined` if the class is not registered in the container.
 *
 * Compared to {@link optional}, `optionalBy` accepts a `thisArg` argument
 * (e.g., the containing class instance), which is used to resolve circular dependencies.
 *
 * @param thisArg - The containing instance, used to help resolve circular dependencies.
 * @param Class - The class to resolve.
 * @param name - The name qualifier of the class to resolve.
 * @throws {Error} If called outside an injection context.
 */
export function optionalBy<Instance extends object>(
  thisArg: object,
  Class: Constructor<Instance>,
  name?: string,
): Instance | undefined;

/**
 * Injects the value associated with the given token,
 * or `undefined` if the token is not registered in the container.
 *
 * Compared to {@link optional}, `optionalBy` accepts a `thisArg` argument
 * (e.g., the containing class instance), which is used to resolve circular dependencies.
 *
 * @param thisArg - The containing instance, used to help resolve circular dependencies.
 * @param token - The token to resolve.
 * @param name - The name qualifier of the token to resolve.
 * @throws {Error} If called outside an injection context.
 */
export function optionalBy<Value>(thisArg: object, token: Token<Value>, name?: string): Value | undefined;

export function optionalBy<T>(thisArg: object, token: Token<T>, name?: string): T | undefined {
  const context = ensureInjectionContext("optionalBy()");
  const resolution = context.resolution;
  const currentFrame = resolution.stack.peek();

  if (!currentFrame) {
    return optional(token, name);
  }

  const cleanup = resolution.dependents.set(currentFrame.provider, { current: thisArg });

  try {
    return optional(token, name);
  } finally {
    cleanup();
  }
}
