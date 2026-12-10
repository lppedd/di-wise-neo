import { check, getTokenName } from "../errors";
import { getMetadata } from "../metadata";
import type { Constructor } from "../token";

/**
 * Class decorator that sets the class scope to **Container** and makes the container
 * create and cache the class instance as soon as the class is registered,
 * instead of deferring it until the first resolution.
 *
 * If the instance cannot be created, registering the class throws an error.
 *
 * Example:
 * ```ts
 * @EagerInstantiate
 * class Wizard {}
 *
 * // Wizard is registered with Container scope, and an instance
 * // is created and cached immediately by the container
 * container.register(Wizard);
 * ```
 *
 * @throws {Error} If another decorator already set a different scope on the class.
 */
export function EagerInstantiate<This extends object, Ctor extends Constructor<This>>(target: Ctor): void {
  const metadata = getMetadata(target);
  const currentScope = metadata.scope;
  check(!currentScope || currentScope.value === "Container", () => {
    const { value, appliedBy } = currentScope!;
    const by = appliedBy === "Scoped" ? `${appliedBy}(${value})` : appliedBy;
    const className = getTokenName(target);
    return (
      `class ${className}: scope ${value} was already set by @${by},\n  ` +
      `but @EagerInstantiate is trying to set a conflicting scope Container.\n  ` +
      `Only one decorator should set the class scope, or all must use the same value.`
    );
  });

  metadata.eagerInstantiate = true;
  metadata.scope = {
    value: "Container",
    appliedBy: "EagerInstantiate",
  };
}
