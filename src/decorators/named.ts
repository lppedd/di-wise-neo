import { check, getTokenName } from "../errors";
import { getMetadata } from "../metadata";
import type { Constructor } from "../token";
import type { ClassDecorator, ParameterDecorator } from "./decorators";
import { checkNamedDecorator, describeParam, updateParameterMetadata } from "./utils";

/**
 * Qualifies a class or an injected parameter with a name.
 *
 * On a class, the name is used when registering that class with the container.
 * On a parameter, the name selects a named registration or alias during injection.
 *
 * This is useful when multiple registrations exist for the same token.
 *
 * Example:
 * ```ts
 * @Named("dumbledore")
 * class Dumbledore implements Wizard {}
 *
 * container.register(IWizard, { useClass: Dumbledore });
 * const dumbledore = container.resolve(IWizard, "dumbledore");
 * ```
 *
 * @throws {Error} If the name is empty or blank.
 * @throws {Error} If the class or parameter is already decorated with `@Named`.
 * @throws {Error} If the parameter is also decorated with {@link InjectAll} or {@link OptionalAll}.
 * @throws {Error} If applied to a static method parameter.
 */
// @__NO_SIDE_EFFECTS__
export function Named<This extends object>(name: string): ClassDecorator<This> & ParameterDecorator {
  check(name.trim(), "@Named qualifier must not be empty or blank");
  return (target: object, propertyKey?: string | symbol, parameterIndex?: number): void => {
    if (parameterIndex === undefined) {
      // The decorator has been applied to the class
      const Class = target as Constructor<This>;
      const metadata = getMetadata(Class);
      check(metadata.name === undefined, () => {
        const className = getTokenName(Class);
        return `multiple @Named decorators on class ${className}, but only one is allowed`;
      });
      metadata.name = name;
    } else {
      // The decorator has been applied to a method parameter
      updateParameterMetadata("Named", target, propertyKey, parameterIndex, (dependency) => {
        check(dependency.name === undefined, () => {
          const param = describeParam(target, propertyKey, parameterIndex);
          return `multiple @Named decorators on ${param}, but only one is allowed`;
        });

        dependency.name = name;
        checkNamedDecorator(dependency, target, propertyKey, parameterIndex);
      });
    }
  };
}
