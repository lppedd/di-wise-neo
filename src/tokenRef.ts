import { check } from "./errors";
import type { Constructor, Token } from "./token";

/**
 * A lazy reference to a class, created via {@link classRef}.
 */
export interface ClassRef<Instance extends object> {
  /**
   * Returns the referenced class.
   */
  readonly getRefClass: () => Constructor<Instance>;
}

/**
 * A lazy reference to a token, created via {@link tokenRef}.
 */
export interface TokenRef<Value> {
  /**
   * Returns the referenced token.
   */
  readonly getRefToken: () => Token<Value>;
}

/**
 * Allows referencing a class declared later in the file by wrapping it
 * into a lazily evaluated function.
 */
// @__NO_SIDE_EFFECTS__
export function classRef<Instance extends object>(Class: () => Constructor<Instance>): ClassRef<Instance> {
  return {
    getRefClass: () => Class(),
  };
}

/**
 * Allows referencing a token declared later in the file by wrapping it
 * into a lazily evaluated function.
 */
// @__NO_SIDE_EFFECTS__
export function tokenRef<Value>(token: () => Token<Value>): TokenRef<Value> {
  return {
    getRefToken: () => {
      const ref = token();
      check(!Array.isArray(ref), "tokenRef() callback must return a single token, not an array");
      return ref;
    },
  };
}

// @internal
export function isClassRef<T extends object>(value: any): value is ClassRef<T> {
  return value != null && typeof value === "object" && typeof value.getRefClass === "function";
}

// @internal
export function isTokenRef<T>(value: any): value is TokenRef<T> {
  return value != null && typeof value === "object" && typeof value.getRefToken === "function";
}
