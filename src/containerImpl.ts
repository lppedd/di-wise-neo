import type { ChildContainerOptions, Container, ContainerHook, ContainerOptions } from "./container";
import {
  check,
  getFullTokenName,
  getLocation,
  getTokenName,
  getTokenPath,
  throwCircularAliasError,
  throwParameterResolutionError,
  throwResolutionError,
  throwTargetUnregisteredError,
  throwUnregisteredError,
  type TokenInfo,
} from "./errors";
import { HookRegistry } from "./hookRegistry";
import { injectBy } from "./injectBy";
import { createResolution, provideInjectionContext, useInjectionContext } from "./injectionContext";
import { getMetadata } from "./metadata";
import { optionalBy } from "./optionalBy";
import {
  checkSingleProviderKind,
  type ExistingProvider,
  isClassProvider,
  isExistingProvider,
  isFactoryProvider,
  type Provider,
} from "./provider";
import type { Scope } from "./scope";
import { type Constructor, isConstructor, type ProviderType, type Token } from "./token";
import {
  type AliasRegistration,
  type ClassRegistration,
  isBuilder,
  type MethodDependency,
  type Registration,
  type RegistrationOptions,
  type ScopedRegistration,
  TokenRegistry,
} from "./tokenRegistry";
import { isDisposable } from "./utils/disposable";
import type { RequiredNonNullable } from "./utils/requiredNonNullable";

// Default options of a root container
const rootOptions: RequiredNonNullable<ContainerOptions> = {
  defaultScope: "Transient",
  autoRegister: false,
  disposeUnmanaged: false,
};

/**
 * The default implementation of a di-wise-neo {@link Container}.
 */
export class ContainerImpl implements Container {
  private readonly myParent: ContainerImpl | undefined;
  private readonly myChildren: Set<ContainerImpl> = new Set();
  private readonly myOptions: RequiredNonNullable<ContainerOptions>;
  private readonly myHookRegistry: HookRegistry;
  private readonly myTokenRegistry: TokenRegistry;
  private myDisposed: boolean = false;

  constructor(parent?: ContainerImpl, options?: ChildContainerOptions) {
    this.myParent = parent;

    // Options that are not set fall back to the parent's options, or to rootOptions if there is no parent
    const defaults = parent?.myOptions ?? rootOptions;
    this.myOptions = {
      defaultScope: options?.defaultScope ?? defaults.defaultScope,
      autoRegister: options?.autoRegister ?? defaults.autoRegister,
      disposeUnmanaged: options?.disposeUnmanaged ?? defaults.disposeUnmanaged,
    };

    const copyHooks = options?.copyHooks ?? true;
    this.myHookRegistry = new HookRegistry(copyHooks ? parent?.myHookRegistry : undefined);
    this.myTokenRegistry = new TokenRegistry(parent?.myTokenRegistry);
  }

  get registry(): TokenRegistry {
    return this.myTokenRegistry;
  }

  get options(): RequiredNonNullable<ContainerOptions> {
    return {
      ...this.myOptions,
    };
  }

  get parent(): Container | undefined {
    return this.myParent;
  }

  get isDisposed(): boolean {
    return this.myDisposed;
  }

  createChild(options?: ChildContainerOptions): Container {
    this.checkDisposed();
    const container = new ContainerImpl(this, options);
    this.myChildren.add(container);
    return container;
  }

  clearCache(): unknown[] {
    this.checkDisposed();
    return this.myTokenRegistry.clearCache();
  }

  getCached<T>(token: Token<T>): T | undefined {
    this.checkDisposed();
    const registration = this.myTokenRegistry.get(token);
    return registration?.valueRef?.current;
  }

  getAllCached<T>(token: Token<T>): T[] {
    this.checkDisposed();
    const registrations = this.myTokenRegistry.getAll(token);
    return this.getCachedValues(registrations);
  }

  resetRegistry(): unknown[] {
    this.checkDisposed();
    const registrations = this.myTokenRegistry.deleteAll();
    return this.getCachedValues(registrations);
  }

  isRegistered<T>(token: Token<T>, name?: string): boolean {
    this.checkDisposed();
    return this.myTokenRegistry.get(token, name) !== undefined;
  }

  register<T>(
    ...args:
      | [Constructor<T & object> | ProviderType<T>] //
      | [Token<T>, Provider<T>, (RegistrationOptions | undefined)?]
  ): Container {
    this.checkDisposed();

    if (args.length === 1) {
      const [token] = args;

      if (isConstructor(token)) {
        // Registering a class alone is equivalent to registering it with itself as the ClassProvider
        this.registerToken<T & object>(token, { useClass: token });
      } else {
        this.registerToken(token, token.provider, token.options);
      }
    } else {
      this.registerToken(...args);
    }

    return this;
  }

  unregister<T>(token: Token<T>, name?: string): T[] {
    this.checkDisposed();
    const registrations = this.myTokenRegistry.delete(token, name);
    return this.getCachedValues(registrations);
  }

  resolve<T>(token: Token<T>, name?: string): T {
    this.checkDisposed();
    return this.resolveToken(token, name, false);
  }

  tryResolve<T>(token: Token<T>, name?: string): T | undefined {
    this.checkDisposed();
    return this.resolveToken(token, name, true);
  }

  resolveAll<T>(token: Token<T>): T[] {
    this.checkDisposed();
    return this.resolveAllToken(token, false);
  }

  tryResolveAll<T>(token: Token<T>): T[] {
    this.checkDisposed();
    return this.resolveAllToken(token, true);
  }

  addHook(hook: ContainerHook): void {
    this.checkDisposed();
    this.myHookRegistry.add(hook);
  }

  removeHook(hook: ContainerHook): void {
    this.checkDisposed();
    this.myHookRegistry.delete(hook);
  }

  dispose(): Promise<unknown>[] {
    if (this.myDisposed) {
      return [];
    }

    this.myDisposed = true;
    const promises: Promise<unknown>[] = [];

    // Dispose children containers first
    for (const child of this.myChildren) {
      promises.push(...child.dispose());
    }

    this.myChildren.clear();
    this.myParent?.myChildren.delete(this);

    const registrations = this.myTokenRegistry.deleteAll();
    const disposeUnmanaged = this.myOptions.disposeUnmanaged;
    const cacheValues = new Set<unknown>();
    const allValues = new Set<unknown>();

    for (const { kind, provider, valueRef } of registrations) {
      if (valueRef) {
        cacheValues.add(valueRef.current);
        allValues.add(valueRef.current);
      } else if (disposeUnmanaged && kind === "value") {
        allValues.add(provider.useValue);
      }
    }

    for (const value of allValues) {
      if (isDisposable(value)) {
        try {
          promises.push(Promise.resolve(value.dispose()));
        } catch (e) {
          promises.push(Promise.reject(e));
        }
      }
    }

    this.notifyDisposeHooks([...cacheValues]);
    this.myHookRegistry.clear();
    return promises;
  }

  private registerToken<T>(token: Token<T>, provider: Provider<T>, options?: RegistrationOptions): void {
    const registration = this.addRegistration(token, provider, options);

    // Eager-instantiate only if the provided class is container-scoped.
    // Note that we are comparing the scope using the registration configured by addRegistration,
    // which takes into account both the metadata and the container option as a fallback.
    if (registration.kind === "class") {
      const metadata = getMetadata(registration.provider.useClass);

      if (metadata.eagerInstantiate && registration.scope === "Container") {
        this.resolveProviderValue(token, registration);
      }
    }
  }

  private addRegistration<T>(token: Token<T>, provider: Provider<T>, options?: RegistrationOptions): Registration<T> {
    const name = provider.name;
    check(name === undefined || name.trim(), () => `name qualifier for token ${getTokenName(token)} must not be empty or blank`);
    checkSingleProviderKind(token, provider);

    if (isClassProvider(provider)) {
      const metadata = getMetadata(provider.useClass);
      // An explicit provider name overrides what is specified via @Named
      const effectiveName = name ?? metadata.name;
      const registration: ClassRegistration<T> = {
        kind: "class",
        provider: metadata.provider,
        dependencies: metadata.dependencies,
        // An explicit registration scope overrides what is specified via class decorators (e.g., @Scoped).
        // Note that an undefined scope must not override the decorator's scope.
        scope: options?.scope ?? metadata.scope?.value ?? this.myOptions.defaultScope,
        name: effectiveName,
      };

      // Register the class itself
      this.myTokenRegistry.put(token, registration);

      // Register additional aliasing tokens specified via class decorators.
      // These tokens will point to the original class token and will have the same scope.
      for (const aliasToken of metadata.getAliasTokens()) {
        this.myTokenRegistry.put(aliasToken, {
          kind: "alias",
          provider: {
            useExisting: [token, effectiveName],
          },
          name: effectiveName,
        });
      }

      return registration;
    }

    let registration: Registration<T>;

    if (isFactoryProvider(provider)) {
      // The default scope is applied now, so children resolving this registration do not apply their own.
      const scope = options?.scope ?? this.myOptions.defaultScope;
      registration = { kind: "factory", provider, scope, name };
    } else if (isExistingProvider(provider)) {
      // An alias cannot point to itself.
      // With the same token and no name, the target would be the token's last registration, which is this alias.
      const [targetToken, targetName] = this.getTargetToken(provider);
      const isSelfAlias = token === targetToken && (targetName === undefined || targetName === name);
      check(!isSelfAlias, () => `token ${getFullTokenName([token, name])} cannot alias itself via useExisting`);
      registration = { kind: "alias", provider, name };
    } else {
      // Values have no scope, like aliases
      registration = { kind: "value", provider, name };
    }

    this.myTokenRegistry.put(token, registration);
    return registration;
  }

  private resolveToken<T>(token: Token<T>, name: string | undefined, optional: false): T;
  private resolveToken<T>(token: Token<T>, name: string | undefined, optional: true): T | undefined;
  private resolveToken<T>(token: Token<T>, name: string | undefined, optional: boolean): T | undefined {
    let registration = this.myTokenRegistry.get(token, name);

    if (!registration && isConstructor(token)) {
      registration = this.autoRegisterClass(token, name);
    }

    return this.resolveRegistration(token, registration, optional, name)?.value;
  }

  private resolveAllToken<T>(token: Token<T>, optional: boolean): T[] {
    let registrations = this.myTokenRegistry.getAll(token);

    if (registrations.length === 0 && isConstructor(token)) {
      const registration = this.autoRegisterClass(token);

      if (registration) {
        registrations = [registration];
      }
    }

    if (registrations.length === 0 && !optional) {
      throwUnregisteredError([token]);
    }

    const values: T[] = [];

    for (const registration of registrations) {
      const result = this.resolveRegistration(token, registration, optional);

      if (result !== undefined) {
        values.push(result.value);
      }
    }

    return values;
  }

  private autoRegisterClass<T>(Class: Constructor<T & object>, name?: string): Registration<T> | undefined {
    const metadata = getMetadata(Class);
    const autoRegister = metadata.autoRegister ?? this.myOptions.autoRegister;

    if (autoRegister && (name === undefined || metadata.name === name)) {
      // Only add the registration, so the class is not eager-instantiated here.
      // The caller resolves it right after anyway.
      return this.addRegistration<T & object>(Class, { useClass: Class });
    }

    return undefined;
  }

  private resolveRegistration<T>(
    token: Token<T>,
    registration: Registration<T> | undefined,
    optional?: boolean,
    name?: string,
  ): { value: T } | undefined {
    const aliases: TokenInfo[] = [];
    const visited = new Set<AliasRegistration<T>>();

    while (registration?.kind === "alias") {
      // Reaching the same registration twice means the chain loops forever.
      // Comparing tokens is not enough, as a chain can pass through different named registrations of a token.
      if (visited.has(registration)) {
        throwCircularAliasError([[token, name], ...aliases]);
      }

      visited.add(registration);
      const [targetToken, targetName] = this.getTargetToken(registration.provider);

      // eslint-disable-next-line no-param-reassign
      registration = this.myTokenRegistry.get(targetToken, targetName);
      aliases.push([targetToken, targetName]);

      if (!registration && !optional) {
        throwTargetUnregisteredError([token, name], aliases);
      }
    }

    if (!registration) {
      return optional ? undefined : throwUnregisteredError([token, name]);
    }

    try {
      return {
        value: this.resolveProviderValue(token, registration),
      };
    } catch (e) {
      throwResolutionError([token, name], aliases, e);
    }
  }

  private getTargetToken<T>(provider: ExistingProvider<T>): [Token<T>, (string | undefined)?] {
    const token = provider.useExisting;
    return Array.isArray(token) ? token : [token];
  }

  private resolveProviderValue<T>(token: Token<T>, registration: Exclude<Registration<T>, AliasRegistration<T>>): T {
    switch (registration.kind) {
      case "class":
        return this.resolveScopedValue(token, registration, () => this.instantiateClass(registration));
      case "factory":
        return this.resolveScopedValue(token, registration, registration.provider.useFactory);
      case "value":
        return registration.provider.useValue;
    }
  }

  private resolveScopedValue<T>(token: Token<T>, registration: ScopedRegistration<T>, factory: () => T): T {
    const scope = registration.scope;

    // Cached values are returned before the cycle check, as they need no construction.
    // For example, an onProvide hook might resolve a token that depends on the value just provided.
    if (scope === "Container" && registration.valueRef) {
      return registration.valueRef.current;
    }

    let context = useInjectionContext();

    if (!context || context.container !== this) {
      context = {
        container: this,
        resolution: createResolution(),
      };
    }

    const resolution = context.resolution;
    const provider = registration.provider;

    // Resolution-scoped values are cached in the resolution, so they can only be looked up once the context is known.
    // Like Container-scoped values, they are returned before the cycle check.
    if (scope === "Resolution") {
      const valueRef = resolution.values.get(provider);

      if (valueRef) {
        return valueRef.current;
      }
    }

    const frame = resolution.stack.get(provider);

    if (frame) {
      const dependent = frame.dependents.at(-1);
      check(dependent, () => {
        const path = getTokenPath(resolution.tokens.concat(token).map((t) => [t]));
        return `circular dependency detected while resolving ${path}`;
      });

      return dependent as T;
    }

    const restoreContext = provideInjectionContext(context);
    resolution.tokens.push(token);

    // Builders (see build) are not tracked in the resolution stack
    const isTracked = !isBuilder(provider);

    if (isTracked) {
      resolution.stack.push(provider, { dependents: [] });
    }

    try {
      const value = factory();

      switch (scope) {
        case "Container":
          registration.valueRef = { current: value };
          break;
        case "Resolution":
          check(!resolution.values.has(provider), "internal: invariant violation");
          resolution.values.set(provider, { current: value });
          break;
        case "Transient":
          break;
      }

      this.notifyProvideHooks(value, scope);
      return value;
    } finally {
      if (isTracked) {
        resolution.stack.pop();
      }

      resolution.tokens.pop();
      restoreContext();
    }
  }

  private instantiateClass<T>(registration: ClassRegistration<T>): T {
    const ctor = registration.provider.useClass;
    const ctorDependencies = this.resolveCtorDependencies(registration);
    const instance = new ctor(...ctorDependencies);
    return this.injectMethodDependencies(registration, instance);
  }

  private resolveCtorDependencies<T>(registration: ClassRegistration<T>): any[] {
    const ctorDeps = registration.dependencies.ctor;

    // A class without decorated constructor parameters is created without arguments.
    if (ctorDeps.length === 0) {
      return [];
    }

    // A parameter decorated with @Named only has no injection decorator and doesn't count.
    const injectDeps = ctorDeps.filter((d) => d.appliedBy);

    // Let's check if all necessary constructor parameters have an injection decorator.
    // If not, we cannot safely create an instance.
    const ctor = registration.provider.useClass;
    check(ctor.length === injectDeps.length, () => {
      const location = getLocation(ctor);
      const msg = `${location} expected ${ctor.length} constructor parameters with an injection decorator`;
      return `${msg}, but found ${injectDeps.length}`;
    });

    return this.resolveArgs(injectDeps, ctor);
  }

  private injectMethodDependencies<T>(registration: ClassRegistration<T>, instance: T): T {
    const ctor = registration.provider.useClass;

    // Perform method injection
    for (const [methodKey, methodDeps] of registration.dependencies.methods) {
      const injectDeps = methodDeps.filter((d) => d.appliedBy);

      // Let's check if all necessary method parameters have an injection decorator.
      // If not, we cannot safely invoke the method.
      const method = (instance as any)[methodKey] as Function;
      check(injectDeps.length === method.length, () => {
        const location = getLocation(ctor, methodKey);
        const msg = `${location} expected ${method.length} method parameters with an injection decorator`;
        return `${msg}, but found ${injectDeps.length}`;
      });

      const args = this.resolveArgs(injectDeps, ctor, instance, methodKey);
      method.bind(instance)(...args);
    }

    return instance;
  }

  // Call context: decorator-based injection
  private resolveArgs(deps: MethodDependency[], ctor: Constructor<object>, instance?: any, methodKey?: string | symbol): any[] {
    const args: any[] = [];

    // The dependencies are already sorted by parameter index (see Metadata.getOrAddDependency)
    for (const dep of deps) {
      try {
        args.push(this.resolveDependency(dep, instance));
      } catch (e) {
        throwParameterResolutionError(ctor, methodKey, dep, e);
      }
    }

    return args;
  }

  // Call context: decorator-based injection
  private resolveDependency(dependency: MethodDependency, instance?: any): any {
    const token = dependency.tokenRef!.getRefToken();
    check(token, () => `token passed to @${dependency.appliedBy} was undefined (possible circular imports)`);
    const name = dependency.name;

    switch (dependency.appliedBy) {
      case "Inject":
        return instance ? injectBy(instance, token, name) : this.resolve(token, name);
      case "InjectAll":
        return this.resolveAll(token);
      case "Optional":
        return instance ? optionalBy(instance, token, name) : this.tryResolve(token, name);
      case "OptionalAll":
        return this.tryResolveAll(token);
      case undefined:
        check(false, "internal: unexpected undefined appliedBy");
    }
  }

  private notifyProvideHooks(value: unknown, scope: Scope): void {
    for (const hook of this.myHookRegistry.get()) {
      hook.onProvide?.(value, scope);
    }
  }

  private notifyDisposeHooks(values: unknown[]): void {
    for (const hook of this.myHookRegistry.get()) {
      hook.onDispose?.(values);
    }
  }

  // Returns the distinct values cached by the given registrations
  private getCachedValues<T>(registrations: Registration<T>[]): T[] {
    const values = new Set<T>();

    for (const { valueRef } of registrations) {
      if (valueRef) {
        values.add(valueRef.current);
      }
    }

    return [...values];
  }

  private checkDisposed(): void {
    check(!this.myDisposed, "container is disposed");
  }
}
