import { getMetadata } from "../metadata";
import type { Token, Tokens } from "../token";
import { isTokenRef, type TokenRef, tokenRef } from "../tokenRef";
import type { ClassDecorator } from "./decorators";

/**
 * Class decorator that registers additional aliasing tokens for the decorated type,
 * using {@link ExistingProvider}(s), whenever the class is registered in the container.
 *
 * Example:
 * ```ts
 * @Alias(Weapon)
 * class Rifle {}
 * ```
 *
 * Multiple aliases can be added by passing multiple tokens or by stacking decorators.
 *
 * Example:
 * ```ts
 * @Alias(Weapon, Gun)
 * class Rifle {}
 *
 * // Equivalent to
 * @Alias(Weapon)
 * @Alias(Gun)
 * class Rifle {}
 * ```
 */
export function Alias<Value, This extends Value & object>(token: Token<Value>): ClassDecorator<This>;
export function Alias<VA, VB, This extends VA & VB & object>(tokenA: Token<VA>, tokenB: Token<VB>): ClassDecorator<This>;
export function Alias<VA, VB, VC, This extends VA & VB & VC & object>(
  tokenA: Token<VA>,
  tokenB: Token<VB>,
  tokenC: Token<VC>,
): ClassDecorator<This>;
export function Alias<VA, VB, VC, VD, This extends VA & VB & VC & VD & object>(
  tokenA: Token<VA>,
  tokenB: Token<VB>,
  tokenC: Token<VC>,
  tokenD: Token<VD>,
): ClassDecorator<This>;
export function Alias<VA, VB, VC, VD, VE, This extends VA & VB & VC & VD & VE & object>(
  tokenA: Token<VA>,
  tokenB: Token<VB>,
  tokenC: Token<VC>,
  tokenD: Token<VD>,
  tokenE: Token<VE>,
): ClassDecorator<This>;
export function Alias<VA, VB, VC, VD, VE, VF, This extends VA & VB & VC & VD & VE & VF & object>(
  tokenA: Token<VA>,
  tokenB: Token<VB>,
  tokenC: Token<VC>,
  tokenD: Token<VD>,
  tokenE: Token<VE>,
  tokenF: Token<VF>,
): ClassDecorator<This>;

/**
 * Class decorator that registers an additional aliasing token for the decorated type,
 * using an {@link ExistingProvider}, whenever the class is registered in the container.
 *
 * This overload allows referencing a token declared later in the file by using
 * the {@link tokenRef} helper function.
 *
 * Example:
 * ```ts
 * // Weapon is declared after Rifle, so it must be referenced lazily
 * @Alias(tokenRef(() => Weapon))
 * class Rifle {}
 *
 * const Weapon = createType("Weapon");
 * ```
 *
 * Note that `@Alias` decorators can be stacked to add multiple aliases.
 *
 * Example:
 * ```ts
 * @Alias(tokenRef(() => Weapon))
 * @Alias(Gun)
 * class Rifle {}
 * ```
 */
export function Alias<Value, This extends Value & object>(tokens: TokenRef<Value>): ClassDecorator<This>;

// @__NO_SIDE_EFFECTS__
export function Alias<This extends object>(...args: [...Tokens<This>] | [TokenRef<This>]): ClassDecorator<This> {
  return (target): void => {
    const metadata = getMetadata(target);
    const arg0 = args[0];
    const ref = isTokenRef(arg0) ? arg0 : tokenRef(() => args as Tokens<This>);
    const currentRef = metadata.tokenRef;
    metadata.tokenRef = {
      getRefToken: () => currentRef.getRefToken(),
      getRefTokens: () => {
        const existingTokens = currentRef.getRefTokens();

        for (const token of ref.getRefTokens()) {
          existingTokens.add(token);
        }

        return existingTokens;
      },
    };
  };
}
