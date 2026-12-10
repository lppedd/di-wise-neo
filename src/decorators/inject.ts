import type { Constructor, Token } from "../token";
import { isTokenRef, type TokenRef, tokenRef } from "../tokenRef";
import type { ParameterDecorator } from "./decorators";
import { checkSingleDecorator, updateParameterMetadata } from "./utils";

/**
 * Parameter decorator that injects the instance associated with the given class.
 *
 * Use function injection with {@link injectBy} when you need to resolve circular dependencies.
 *
 * @throws {Error} If the class is not registered in the container.
 * @throws {Error} If a circular dependency is detected.
 * @throws {Error} If the parameter is already decorated with another injection decorator.
 * @throws {Error} If applied to a static method parameter.
 */
export function Inject<Instance extends object>(Class: Constructor<Instance>): ParameterDecorator;

/**
 * Parameter decorator that injects the value associated with the given token.
 *
 * Use function injection with {@link injectBy} when you need to resolve circular dependencies.
 *
 * @throws {Error} If the token is not registered in the container.
 * @throws {Error} If a circular dependency is detected.
 * @throws {Error} If the parameter is already decorated with another injection decorator.
 * @throws {Error} If applied to a static method parameter.
 */
export function Inject<Value>(token: Token<Value>): ParameterDecorator;

/**
 * Parameter decorator that injects the value associated with the given token.
 *
 * This overload allows referencing a token declared later in the file by using
 * the {@link tokenRef} helper function.
 *
 * Use function injection with {@link injectBy} when you need to resolve circular dependencies.
 *
 * Example:
 * ```ts
 * class Wizard {
 *   // Wand is declared after Wizard, so it must be referenced lazily
 *   constructor(@Inject(tokenRef(() => Wand)) readonly wand: Wand) {}
 * }
 *
 * class Wand {}
 * ```
 *
 * @throws {Error} If the token is not registered in the container.
 * @throws {Error} If a circular dependency is detected.
 * @throws {Error} If the parameter is already decorated with another injection decorator.
 * @throws {Error} If applied to a static method parameter.
 */
export function Inject<Value>(tokens: TokenRef<Value>): ParameterDecorator;

// @__NO_SIDE_EFFECTS__
export function Inject<T>(token: Token<T> | TokenRef<T>): ParameterDecorator {
  return (target, propertyKey, parameterIndex): void => {
    updateParameterMetadata("Inject", target, propertyKey, parameterIndex, (dependency) => {
      checkSingleDecorator(dependency, target, propertyKey, parameterIndex);
      dependency.appliedBy = "Inject";
      dependency.tokenRef = isTokenRef(token) ? token : tokenRef(() => token);
    });
  };
}
