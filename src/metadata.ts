import type { Scope } from "./scope";
import type { Constructor, Token } from "./token";
import { type ClassRef, isClassRef, isTokenRef, type TokenRef } from "./tokenRef";
import type { Writable } from "./utils/writable";

// @internal
export interface ConstructorProvider<Instance extends object> {
  readonly useClass: Constructor<Instance>;
}

// @internal
export type InjectDecorator = "Inject" | "InjectAll" | "Optional" | "OptionalAll";

// @internal
export interface MethodDependency {
  // The index of the annotated parameter (zero-based)
  readonly index: number;

  appliedBy?: InjectDecorator;
  tokenRef?: TokenRef<any>;
  name?: string;
}

// @internal
export interface Dependencies {
  readonly ctor: MethodDependency[];
  readonly methods: Map<string | symbol, MethodDependency[]>;
}

// @internal
export type ScopeDecorator = "Scoped" | "TransientScoped" | "ResolutionScoped" | "ContainerScoped";

// @internal
export interface ScopeMetadata {
  readonly value: Scope;
  readonly appliedBy: ScopeDecorator | "EagerInstantiate";
}

// @internal
export class Metadata<This extends object> {
  readonly provider: Writable<ConstructorProvider<This>>;
  readonly dependencies: Dependencies = {
    ctor: [],
    methods: new Map(),
  };

  // The tokens added via @Alias, in decorator application order.
  // Lazy references are kept as-is and resolved at registration time.
  readonly aliases: (Token<This> | TokenRef<This>)[] = [];

  eagerInstantiate?: boolean | undefined;
  autoRegister?: boolean | undefined;
  scope?: ScopeMetadata;
  name?: string | undefined;

  constructor(Class: Constructor<This>) {
    this.provider = {
      useClass: Class,
    };
  }

  getCtorDependency(index: number): MethodDependency {
    return this.getOrAddDependency(this.dependencies.ctor, index);
  }

  getMethodDependency(method: string | symbol, index: number): MethodDependency {
    let methodDeps = this.dependencies.methods.get(method);

    if (!methodDeps) {
      this.dependencies.methods.set(method, (methodDeps = []));
    }

    return this.getOrAddDependency(methodDeps, index);
  }

  // Resolves lazy references and drops duplicates, keeping the first occurrence
  getAliasTokens(): Set<Token<This>> {
    const resolvedTokens = this.aliases.map((a) => (isTokenRef(a) ? a.getRefToken() : a));
    return new Set(resolvedTokens);
  }

  // Keeps the dependencies sorted by parameter index, so they can be resolved in order.
  // Parameter decorators are applied from the last parameter to the first.
  private getOrAddDependency(dependencies: MethodDependency[], index: number): MethodDependency {
    let dependency = dependencies.find((d) => d.index === index);

    if (!dependency) {
      dependencies.push((dependency = { index }));
      dependencies.sort((a, b) => a.index - b.index);
    }

    return dependency;
  }
}

// @internal
export function getMetadata<T extends object>(classOrRef: Constructor<T> | ClassRef<T>): Metadata<T> {
  const Class = isClassRef(classOrRef) ? classOrRef.getRefClass() : classOrRef;
  const originalClass = classIdentityMap.get(Class) ?? Class;
  let metadata = metadataMap.get(originalClass);

  if (!metadata) {
    metadataMap.set(originalClass, (metadata = new Metadata(originalClass)));
  }

  if (metadata.provider.useClass !== Class) {
    // This is part of the class identity mapping API (see setClassIdentityMapping).
    //
    // Scenario:
    // 1. Metadata is created for class A (the original class) because of a parameter decorator.
    // 2. Later, because of a class decorator that extends the decorated class, a third-party
    //    registers a class identity mapping from class B to class A, where B is the class
    //    generated from the class decorator by extending A.
    //
    // We must update useClass to be the extender class B so that instances created by the
    // DI container match the consumer's registered class. Without this update, the DI
    // system would instantiate the original class A, causing behavior inconsistencies.
    metadata.provider.useClass = Class;
  }

  return metadata;
}

/**
 * Maps a constructor generated from a class (e.g., by a class decorator or a proxy)
 * to the original class, so that the DI system treats both as the same class.
 *
 * **IMPORTANT**: use only when manipulating constructors.
 * An incorrect mapping may cause metadata to be misassociated, leading to subtle errors.
 *
 * @param transformedClass - The constructor function returned by a class decorator or factory.
 * @param originalClass - The original constructor function.
 *
 * @experimental
 */
export function setClassIdentityMapping<T extends object>(transformedClass: Constructor<T>, originalClass: Constructor<T>): void {
  classIdentityMap.set(transformedClass, originalClass);
}

const classIdentityMap = new WeakMap<Constructor<object>, Constructor<object>>();
const metadataMap = new WeakMap<Constructor<object>, Metadata<any>>();
