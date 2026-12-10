import type { Constructor, Token } from "../token";
import { isTokenRef, type TokenRef, tokenRef } from "../tokenRef";
import type { ParameterDecorator } from "./decorators";
import { checkNamedDecorator, checkSingleDecorator, updateParameterMetadata } from "./utils";

/**
 * Parameter decorator that injects all instances provided by the registrations
 * associated with the given class.
 *
 * @throws {Error} If the class is not registered in the container.
 * @throws {Error} If a circular dependency is detected.
 * @throws {Error} If the parameter is already decorated with another injection decorator.
 * @throws {Error} If the parameter is also decorated with {@link Named}.
 * @throws {Error} If applied to a static method parameter.
 */
export function InjectAll<Instance extends object>(Class: Constructor<Instance>): ParameterDecorator;

/**
 * Parameter decorator that injects all values provided by the registrations
 * associated with the given token.
 *
 * @throws {Error} If the token is not registered in the container.
 * @throws {Error} If a circular dependency is detected.
 * @throws {Error} If the parameter is already decorated with another injection decorator.
 * @throws {Error} If the parameter is also decorated with {@link Named}.
 * @throws {Error} If applied to a static method parameter.
 */
export function InjectAll<Value>(token: Token<Value>): ParameterDecorator;

/**
 * Parameter decorator that injects all values provided by the registrations
 * associated with the given token.
 *
 * This overload allows referencing a token declared later in the file by using
 * the {@link tokenRef} helper function.
 *
 * Example:
 * ```ts
 * class Wizard {
 *   // Wand is declared after Wizard, so it must be referenced lazily
 *   constructor(@InjectAll(tokenRef(() => Wand)) readonly wands: Wand[]) {}
 * }
 *
 * class Wand {}
 * ```
 *
 * @throws {Error} If the token is not registered in the container.
 * @throws {Error} If a circular dependency is detected.
 * @throws {Error} If the parameter is already decorated with another injection decorator.
 * @throws {Error} If the parameter is also decorated with {@link Named}.
 * @throws {Error} If applied to a static method parameter.
 */
export function InjectAll<Value>(tokens: TokenRef<Value>): ParameterDecorator;

// @__NO_SIDE_EFFECTS__
export function InjectAll<T>(token: Token<T> | TokenRef<T>): ParameterDecorator {
  return (target, propertyKey, parameterIndex): void => {
    updateParameterMetadata("InjectAll", target, propertyKey, parameterIndex, (dependency) => {
      checkSingleDecorator(dependency, target, propertyKey, parameterIndex);
      dependency.appliedBy = "InjectAll";
      dependency.tokenRef = isTokenRef(token) ? token : tokenRef(() => token);
      checkNamedDecorator(dependency, target, propertyKey, parameterIndex);
    });
  };
}
