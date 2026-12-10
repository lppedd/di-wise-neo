import type { Constructor, Token } from "../token";
import { isTokenRef, type TokenRef, tokenRef } from "../tokenRef";
import type { ParameterDecorator } from "./decorators";
import { checkSingleDecorator, updateParameterMetadata } from "./utils";

/**
 * Parameter decorator that injects the instance associated with the given class,
 * or `undefined` if the class is not registered in the container.
 *
 * Use function injection with {@link optionalBy} when you need to resolve circular dependencies.
 *
 * @throws {Error} If a circular dependency is detected.
 * @throws {Error} If the parameter is already decorated with another injection decorator.
 * @throws {Error} If applied to a static method parameter.
 */
export function Optional<Instance extends object>(Class: Constructor<Instance>): ParameterDecorator;

/**
 * Parameter decorator that injects the value associated with the given token,
 * or `undefined` if the token is not registered in the container.
 *
 * Use function injection with {@link optionalBy} when you need to resolve circular dependencies.
 *
 * @throws {Error} If a circular dependency is detected.
 * @throws {Error} If the parameter is already decorated with another injection decorator.
 * @throws {Error} If applied to a static method parameter.
 */
export function Optional<Value>(token: Token<Value>): ParameterDecorator;

/**
 * Parameter decorator that injects the value associated with the given token,
 * or `undefined` if the token is not registered in the container.
 *
 * This overload allows referencing a token declared later in the file by using
 * the {@link tokenRef} helper function.
 *
 * Use function injection with {@link optionalBy} when you need to resolve circular dependencies.
 *
 * Example:
 * ```ts
 * class Wizard {
 *   // Wand is declared after Wizard, so it must be referenced lazily
 *   constructor(@Optional(tokenRef(() => Wand)) readonly wand: Wand | undefined) {}
 * }
 *
 * class Wand {}
 * ```
 *
 * @throws {Error} If a circular dependency is detected.
 * @throws {Error} If the parameter is already decorated with another injection decorator.
 * @throws {Error} If applied to a static method parameter.
 */
export function Optional<Value>(tokens: TokenRef<Value>): ParameterDecorator;

// @__NO_SIDE_EFFECTS__
export function Optional<T>(token: Token<T> | TokenRef<T>): ParameterDecorator {
  return (target, propertyKey, parameterIndex): void => {
    updateParameterMetadata("Optional", target, propertyKey, parameterIndex, (dependency) => {
      checkSingleDecorator(dependency, target, propertyKey, parameterIndex);
      dependency.appliedBy = "Optional";
      dependency.tokenRef = isTokenRef(token) ? token : tokenRef(() => token);
    });
  };
}
