import type { ParameterDecorator } from "./decorators/decorators";
import { checkSingleDecorator, updateParameterMetadata } from "./decorators/utils";
import type { ClassProvider, ExistingProvider, FactoryProvider, Provider, ValueProvider } from "./provider";
import { tokenRef } from "./tokenRef";
import type { RegistrationOptions } from "./tokenRegistry";
import type { Writable } from "./utils/writable";

// Symbol.for (instead of Symbol) keeps type tokens recognizable
// across multiple copies of the library (e.g., duplicated dependencies)
const typeSymbol: unique symbol = Symbol.for("di-wise-neo.Type");

/**
 * An injectable type `T`.
 */
export interface Type<T> extends ParameterDecorator {
  /**
   * The type's presentable name, in the `Type<debugName>` format.
   */
  readonly name: string;

  /**
   * The type's debug name, as passed to {@link createType}.
   */
  readonly debugName: string;

  /**
   * Ensures that different `Type<T>` types are not structurally compatible,
   * and marks type tokens at runtime.
   *
   * The property value is always `undefined`.
   *
   * @private
   */
  readonly [typeSymbol]: T | undefined;
}

/**
 * An injectable type `T` with a default {@link Provider} and optional default registration options.
 */
export interface ProviderType<T> extends Type<T> {
  /**
   * The type's default provider.
   */
  readonly provider: Provider<T>;

  /**
   * The type's default registration options.
   *
   * Only set when the default provider is a {@link ClassProvider} or a {@link FactoryProvider},
   * as registration options do not apply to values and aliases.
   */
  readonly options?: RegistrationOptions | undefined;
}

/**
 * A class constructor.
 */
export interface Constructor<Instance extends object> {
  new (...args: any[]): Instance;
  readonly name: string;
}

/**
 * A token used to register and resolve values.
 *
 * It can be a {@link Type}, or a class {@link Constructor} for object values.
 */
export type Token<Value> = [Value] extends [object] // Avoids distributive union behavior
  ? Type<Value> | Constructor<Value & object>
  : Type<Value>;

/**
 * Describes a {@link Token} array with at least one element.
 */
export type Tokens<Value> = [Token<Value>, ...Token<Value>[]];

/**
 * Creates a type token.
 *
 * Example:
 * ```ts
 * const ISpell = createType<Spell>("Spell");
 * container.register(ISpell, {
 *   useFactory: () => getDefaultSpell(),
 * });
 * ```
 */
export function createType<T>(debugName: string): Type<T>;

/**
 * Creates a type token with a default {@link ClassProvider} and optional default registration options.
 *
 * Example:
 * ```ts
 * const ISpell = createType<Spell>("Spell", {
 *   useClass: DefaultSpell,
 * });
 *
 * container.register(ISpell);
 * ```
 */
export function createType<T extends object>(
  debugName: string,
  provider: ClassProvider<T>,
  options?: RegistrationOptions,
): ProviderType<T>;

/**
 * Creates a type token with a default {@link FactoryProvider} and optional default registration options.
 *
 * Example:
 * ```ts
 * const ISpell = createType<Spell>("Spell", {
 *   useFactory: () => getDefaultSpell(),
 * });
 *
 * container.register(ISpell);
 * ```
 */
export function createType<T>(debugName: string, provider: FactoryProvider<T>, options?: RegistrationOptions): ProviderType<T>;

/**
 * Creates a type token with a default {@link ValueProvider}.
 *
 * Example:
 * ```ts
 * const ISpell = createType<Spell>("Spell", {
 *   useValue: getDefaultSpell(),
 * });
 *
 * container.register(ISpell);
 * ```
 */
export function createType<T>(debugName: string, provider: ValueProvider<T>): ProviderType<T>;

/**
 * Creates a type token with a default {@link ExistingProvider}.
 *
 * Example:
 * ```ts
 * const ISpell = createType<Spell>("Spell", {
 *   useExisting: IBaseSpell,
 * });
 *
 * container.register(ISpell);
 * ```
 */
export function createType<T>(debugName: string, provider: ExistingProvider<T>): ProviderType<T>;

// @__NO_SIDE_EFFECTS__
export function createType<T>(
  debugName: string,
  provider?: Provider<T>,
  options?: RegistrationOptions,
): Type<T> | ProviderType<T> {
  const type = ((target, propertyKey, parameterIndex): void => {
    updateParameterMetadata(debugName, target, propertyKey, parameterIndex, (dependency) => {
      checkSingleDecorator(dependency, target, propertyKey, parameterIndex);
      dependency.appliedBy = "Inject";
      dependency.tokenRef = tokenRef(() => type as Type<T>);
    });
  }) as ParameterDecorator & Writable<ProviderType<T>>;

  const name = `Type<${debugName}>`;
  Object.defineProperty(type, "name", { value: name });
  type.debugName = debugName;
  type[typeSymbol] = undefined;
  type.toString = () => name;

  if (provider) {
    type.provider = provider;
    type.options = options;
  }

  return type;
}

// @internal
export function isConstructor<T>(token: Type<T> | Constructor<T & object>): token is Constructor<T & object> {
  return !(typeSymbol in token);
}
