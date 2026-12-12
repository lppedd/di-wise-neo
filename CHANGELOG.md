# Changelog

## Unreleased

- Fixed constructor parameters decorated only with `@Named` being silently left `undefined`.
  Resolving the class now throws an error, as it already did for method parameters.

  ```ts
  class Wizard {
    constructor(@Named("fire") readonly wand: Wand) {}
  }

  // Previously returned a Wizard with wand set to undefined, while now it throws an error
  container.resolve(Wizard);
  ```

- Fixed a false circular alias error when a `useExisting` chain passes through different
  named registrations of the same token.

  ```ts
  container.register(T, { useValue: "value", name: "y" });
  container.register(U, { useExisting: [T, "y"] });
  container.register(T, { useExisting: U, name: "x" });
  container.register(V, { useExisting: [T, "x"] });

  // Previously threw an error, while now it correctly returns "value"
  container.resolve(V);
  ```

- Fixed the circular alias error message sometimes not showing where the alias chain starts repeating.

  ```ts
  container.register(A, { useExisting: B });
  container.register(B, { useExisting: A });
  container.register(V, { useExisting: A });

  container.resolve(V);
  // Previously: circular alias detected while resolving V → A → B
  // Now:        circular alias detected while resolving V → A → B → A
  ```

- Fixed `useExisting` rejecting another named registration of the same token as aliasing itself.
  This allows, for example, making a named registration the default.
  An alias to itself, or to an unnamed registration of the same token, is still rejected.

  ```ts
  container.register(Storage, { useClass: DiskStorage, name: "disk" });
  container.register(Storage, { useClass: MemoryStorage, name: "memory" });

  // Previously threw an error, while now it makes the disk storage the default
  container.register(Storage, { useExisting: [Storage, "disk"] });

  // Returns DiskStorage (the default)
  container.resolve(Storage);
  ```

  As the alias is a registration of its own, `resolveAll` returns the value of its target again.

  ```ts
  // Returns [DiskStorage, MemoryStorage, DiskStorage]
  container.resolveAll(Storage);
  ```

## 0.31.0

- ❗ Changed `Injector` to start a new resolution on each call when used outside an ongoing resolution
  of its container, like `Container.resolve`, instead of reusing the resolution it was injected in.
  Within a single `runInContext` call, all injections share the same resolution.

  Previously, the reused resolution only held its **Resolution**-scoped values weakly,
  so a call could get either the values of the instance holding the `Injector` or new ones,
  depending on whether a garbage collection had occurred in the meantime.

  ```ts
  class Wizard {
    private readonly realm = inject(Realm);
    private readonly injector = inject(Injector);

    castSpell(): void {
      // Realm is Resolution-scoped. This is now always a new instance,
      // while previously it may or may not have been the same instance as this.realm.
      const realm = this.injector.inject(Realm);
      /* ... */
    }
  }
  ```

  If a **Resolution**-scoped value must be shared with the instance holding the `Injector`,
  inject it eagerly instead.

- Fixed a false circular dependency error when a **Container** or **Resolution**-scoped value
  that was already created is requested again before the resolution that created it has finished.

- Fixed an internal error when `injectBy` or `optionalBy` is called from a `build` factory
  that is itself being injected via `injectBy` or `optionalBy`.

## 0.30.0

- ❗ Removed the `options` parameter from the `createType` overloads accepting
  a `ValueProvider` or an `ExistingProvider`, for consistency with `Container.register`.
  Registration options (i.e., the scope) never apply to values and aliases.

  ```ts
  // Previously compiled, but the scope had no effect. It is now a compiler error.
  const Env = createType("Env", { useValue: "production" }, { scope: "Container" });
  ```

- Fixed an issue where an `Injector` resolved from whichever container was resolving when it was used
  (including a child container), instead of from the container it was injected from.

  ```ts
  const wizard = containerA.resolve(Wizard); // Wizard holds an injected Injector
  containerB.register(Probe, { useFactory: () => wizard.injector.inject(Env) });
  containerB.resolve(Probe); // Previously resolved Env from containerB, now from containerA
  ```

- Fixed `FactoryProvider` registrations without an explicit scope taking the `defaultScope` of the
  child container resolving them instead of the one of the container they are registered in.

  ```ts
  const parent = createContainer({ defaultScope: "Transient" });
  parent.register(Probe, { useFactory: () => new Probe() });

  const child = parent.createChild({ defaultScope: "Container" });
  child.resolve(Probe); // Previously Container-scoped, now Transient
  ```

- Marked `ContainerHook.onProvide`, `ContainerHook.onDispose`, and `setClassIdentityMapping`
  as experimental. They may change or be removed without notice.

## 0.29.1

- Improved the public API documentation, making it more concise and accurate,
  and documenting all errors that can be thrown.

## 0.29.0

- ❗ Changed providers to require exactly one of `useClass`, `useFactory`, `useValue` or `useExisting`.
  Mixing them is rejected at compile time, and registering such a provider now throws
  instead of silently picking one of them.

  ```ts
  container.register(IWizard, { useClass: Wizard, useValue: new Wizard() });
  // Previously registered a class provider, now throws:
  // provider for token Type<Wizard> must specify exactly one kind, but has [useClass, useValue]
  ```

- Fixed an issue where a class with a static `__type` property was mistaken for a type token
  created with `createType`, and could not be registered or resolved.

- Fixed tree-shaking so that bundlers no longer drop class decorators like `@ContainerScoped`
  when they are called as plain functions and are able to remove unused `createContainer` calls.

## 0.28.0

- Fixed an issue where `Container.unregister` removed all registrations of a token
  when the passed name did not match any of them.

  ```ts
  container.register(IEnv, { useValue: "production" });
  container.register(IEnv, { useValue: "staging", name: "staging" });

  container.unregister(IEnv, "development"); // Previously removed both registrations, now removes nothing
  container.isRegistered(IEnv);              // Previously false, now correctly true
  ```

- Fixed an issue where an explicit `undefined` registration scope overrode the scope declared
  with class decorators (e.g., `@ContainerScoped`), and prevented `@EagerInstantiate` classes
  from being instantiated.

  ```ts
  @ContainerScoped
  class Wizard {
    // ...
  }

  container.register(Wizard, { useClass: Wizard }, { scope: undefined });
  container.resolve(Wizard) === container.resolve(Wizard); // Previously false, now correctly true
  ```

- Fixed an issue where resolving a name not registered in a child container did not fall back
  to parent containers if the child container had other registrations for the same token.

  ```ts
  parent.register(IEnv, { useValue: "staging", name: "staging" });

  const child = parent.createChild();
  child.register(IEnv, { useValue: "test" });
  child.resolve(IEnv, "staging"); // Previously threw an error, now correctly resolves "staging"
  ```

- Performed various internal cleanups to improve readability and maintainability.
- Revisited the documentation to cover missing topics and fix outdated statements.

## 0.27.0

- Removed the previously [deprecated](#0260) `@Injectable` decorator, in favor of `@Alias`.

## 0.26.3

- Improved type strictness for `createType<T>(...): ProviderType<T>`.  
  `createType` now reports a type error when multiple provider types are specified.

  ```ts
  // Cannot specify multiple provider types
  const IEnv = createType<string>("Env", { // TS2769: No overload matches this call
    useValue: "development",
    useFactory: () => getenv("ENV"),
  });
  ```

## 0.26.2

- Removed the accidentally added but unnecessary `ProviderType.type` property.

## 0.26.1

- Fixed an issue where the name declared with `@Named` incorrectly took precedence over
  an explicit registration name.

  ```ts
  const IWizard = createType<Wizard>("Wizard");

  @Named("Dumbledore")
  class DumbledoreWizard implements Wizard {
    // ...
  }

  container.register(IWizard, {
    useClass: DumbledoreWizard,
    name: "Albus", // "Albus" should take precedence over "Dumbledore"
  });

  container.resolve(IWizard, "Dumbledore"); // Previously resolved, now correctly throws an error
  container.resolve(IWizard, "Albus");      // Previously threw an error, now correctly resolves
  ```

## 0.26.0

- Deprecated the `@Injectable` decorator in favor of `@Alias`, which better represents the decorator's purpose.  
  `@Injectable` remains supported for backward compatibility, but will be removed in a future version.
- Fixed an issue where aliases declared with `@Injectable` / `@Alias` were not respected when registering
  a token with a `ClassProvider`.

  ```ts
  const IWizard = createType<Wizard>("Wizard");

  @Alias(WizardImpl)
  class WizardImpl implements Wizard {
    // ...
  }

  container.register(IWizard, { useClass: WizardImpl });
  container.resolve(IWizard);     // Resolved
  container.resolve(WizardImpl);  // Previously failed, now resolved
  ```

## 0.25.0

- Removed the previously [deprecated](#0240) decorator factories.

  | Removed               | Replacement         |
  |:----------------------|:--------------------|
  | `@AutoRegister()`     | `@AutoRegister`     |
  | `@EagerInstantiate()` | `@EagerInstantiate` |
  | `@ContainerScoped()`  | `@ContainerScoped`  |
  | `@ResolutionScoped()` | `@ResolutionScoped` |
  | `@TransientScoped()`  | `@TransientScoped`  |

## 0.24.0

This is an ergonomics-focused release that makes class decorators easier to use.

Several no-argument class decorator factories can now be used directly as decorators, without the trailing `()`.
The previous factory form remains temporarily supported for compatibility but is now deprecated in favor of
the shorter syntax.

### Why?

These decorators do not take any configuration, so requiring `()` adds visual noise without value.
It also makes completion slightly more awkward in IDEs as they typically complete the decorator name but
do not automatically insert the factory parentheses.

### Changes

A quick Find & Replace should be enough to update all your usages.

| Before                | After               |
|:----------------------|:--------------------|
| `@AutoRegister()`     | `@AutoRegister`     |
| `@EagerInstantiate()` | `@EagerInstantiate` |
| `@ContainerScoped()`  | `@ContainerScoped`  |
| `@ResolutionScoped()` | `@ResolutionScoped` |
| `@TransientScoped()`  | `@TransientScoped`  |

### Reverted Changes

- **Reverted**: improved editor code completion for `Container.register` calls.  
  TS Server-based completion (e.g., in VS Code) now suggests all available provider types
  (`useClass`, `useFactory`, `useValue`, `useExisting`) instead of just `useClass`.

  This was included in [0.22.0](#0220), but causes unacceptable type widening.  
  It might be reconsidered in the future if we find a more robust alternative.

## 0.23.1

- Changed `injectBy` and `optionalBy` to use `object` instead of `any` for `thisArg`, for better type safety.

## 0.23.0

- Added dedicated class decorators per registration scope:
  - `@ContainerScoped()`
  - `@ResolutionScoped()`
  - `@TransientScoped()`

  These decorators make scoped registration more readable and less error-prone. For example:

  ```ts
  // Before
  @Scoped("Container")
  class Wizard {
    // ...
  }

  // After
  @ContainerScoped()
  class Wizard {
    // ...
  }
  ```

- Improved the error message shown when multiple scope decorators conflict on the same class.
- Improved a couple of JSDoc comments for better readability.

## 0.22.0

- Improved editor code completion for `Container.register` calls.  
  TS Server-based completion (e.g., in VS Code) now suggests all available provider types
  (`useClass`, `useFactory`, `useValue`, `useExisting`) instead of just `useClass`.
- Enabled TypeScript's `exactOptionalPropertyTypes` compiler option.  
  This provides more accurate type support for stricter TypeScript consumers.

## 0.21.1

- Added missing dispose checks in `Container.addHook` and `Container.removeHook`.
- Improved internal error messages.

## 0.21.0

- Extended `Container.dispose` to return an array of promises representing the disposal
  results, synchronous or asynchronous, of all managed token values.  
  This allows callers to await the complete disposal process when needed.
- Further cleaned up internal code.

## 0.20.0

- Fixed an issue where classes using decorators could not declare static properties due to
  an overly restrictive decorator type.
- Improved JSDoc comments for better IDE readability.

## 0.19.0

- ❗ Restricted the `@Injectable(Tokens)` decorator to a maximum of six tokens per call.
- ❗ Restricted the `tokenRef()` function to return a single `Token`, removing support for `Token[]`.

## 0.18.1

- Improved type checking for the `@Injectable` decorator to ensure the decorated class
  is compatible with the given alias tokens.
- Cleaned up JSDocs and internal code.

## 0.18.0

- Fixed the handling of `ChildContainerOptions.copyHooks`.  
  The option is now applied correctly when creating child containers.
- Added optional disposal of values provided via `ValueProvider`.  
  The lifecycle of these values is normally managed outside the scope of the container,
  but you can now delegate their disposal to the container, when it is disposed itself.
  Enable this behavior with `ContainerOptions.disposeUnmanaged`:

  ```ts
  const container = createContainer({
    disposeUnmanaged: true,
  });
  ```

## 0.17.0

Overall, **di-wise-neo** has reached significant maturity by this point.  
After 33 releases over the past 6 months, the library now feels ready for a round
of final polishing before the `1.0.0` milestone.

`0.17.0` is the first (and possibly the only) release in a short series of `0.x`
releases dedicated to ensuring that no bugs are present and that all essential
features are in place for `1.0.0`.

### Changes

- ❗ Removed the `Middleware` API.  
  While it had its use cases, its design (carried over from **di-wise**) did not align
  with the direction of **di-wise-neo**. Equivalent functionality may return in the
  future through an extended `ContainerHook` support.
- ❗ Modified the `ContainerHook.onDispose` callback so that it is invoked after the
  container has been disposed, with a single array of all cached values, instead of
  being called individually for each value.
- Updated the `ContainerHook.onProvide` callback to also receive the scope of the
  provided token value.
- Added support for using a `@Type` decorator as shorthand for `@Inject(Type)`.  
  Since `@Inject` is both frequently used and relatively verbose, this change improves
  DevEx by reducing repetitive boilerplate code.

  ```ts
  // Before
  class Extension {
    constructor(@Inject(ILogOutputChannel) readonly log: vscode.LogOutputChannel) {}
    /* ... */
  }

  // After
  class Extension {
    constructor(@ILogOutputChannel readonly log: vscode.LogOutputChannel) {}
    /* ... */
  }
  ```

- Refactored internals to ensure better type correctness and long-term maintainability.

## 0.16.0

- Added support for container hooks, to be notified whenever the container provides
  a value for a `Token`, or whenever a container-managed value is disposed.
  See the `ContainerHook` interface for additional documentation.

  ```ts
  // Adding a hook
  container.addHook({
    onProvide: (value) => { /* ... */ },
    onDispose: (value) => { /* ... */ },
  });

  // Removing a hook
  container.removeHook(myHook);
  ```

- Exported the `assertInjectionContext` function, to allow consumers to assert that
  the current stack frame is within an injection context.

## 0.15.1

- Improved error reporting for unexpected `undefined` tokens passed to injection decorators.  
  The error message now references potential circular imports.

## 0.15.0

- Renamed the `forwardRef` utility function to `tokenRef`.
- Allowed passing a forward class reference to `ClassProvider`.  
  This is especially useful when creating a `ProviderType`, which might be used to hide
  the underlying implementation (we export the injectable type, not the class).

  ```ts
  const ISecretStore = createType<SecretStore>("SecretStore", {
    useClass: classRef(() => SecretStoreImpl), // SecretStoreImpl is defined later in the file
  });
  ```

## 0.14.2

- Updated JSDocs to better clarify when injection decorators and injection functions may throw.
- Cleaned up internal code.

## 0.14.1

- Restored the correct type checking for `Type`.  
  This was accidentally broken in 0.13.0 with the removal of `Type.inter` and `Type.union`.

## 0.14.0

- Added support for passing a default `Provider`, and optionally default registration options,
  directly when creating a `Type` via `createType`.

  ```ts
  const ITaskManager = createType<TaskManager>("TaskManager", { useClass: CloudTaskManagerImpl });

  // No need to pass in a provider at registration site
  container.register(ITaskManager);
  ```

## 0.13.0

- Removed the `Type.inter` and `Type.union` utility functions.  
  They were untested and revealed to be practically unnecessary in real-world usages.

## 0.12.1

- Fixed an issue where explicitly passing `undefined` in container or child container
  creation options could override default values, causing unexpected behavior.

## 0.12.0

- ❗ Split `Container.resolve` and `Container.resolveAll` into separate functions for
  **required** and **optional** resolution.

  This change simplifies the container API and reduces long-term maintenance effort.

  ```ts
  // Before
  container.resolve(token, true /* optional */);
  container.resolveAll(token, true /* optional */);

  // After
  container.tryResolve(token);
  container.tryResolveAll(token);
  ```

- Improved JSDoc comments for parts of the public API.

## 0.11.2

- Avoided filtering out `null` or `undefined` values from `Container.resolveAll`.  
  Token providers may legitimately return these values, so they should not be discarded by the library.
- Cleaned up a couple of JSDoc comments.

## 0.11.1

- Improved the type definition for `ExistingProvider`.
- Cleaned up a couple of JSDoc comments.
- Removed unnecessary internal code.

## 0.11.0

- Reworked the `useExisting` token aliasing mechanism to be more consistent.  
  The `ExistingProvider` interface now accepts a `name` option, like all other provider types,
  and can point to a named existing token.
- Improved various error messages to be more descriptive, and shorter in certain cases.  
  Each error now includes the complete error trace.

## 0.10.0

### Beta Status

The library is now in **Beta**.  
From this point on, the public API will no longer introduce breaking changes without prior deprecation.  
Breaking changes may still occur, but only:

- For critical technical reasons
- To deliver substantial improvements to developer experience

### Changes

- ❗ Removed the **Inherited** scope, making **Transient** the new default.

  If you still rely on **Inherited**, continue using `0.9.4` until you're ready to migrate.
  I believe there is no valid use case for **Inherited** that can't be solved with other scopes,
  so moving away from it should be straightforward.

## 0.9.4

- Expanded support for unnamed/anonymous classes in error reporting across the entire codebase.
- Improved the error message used when a token attempts to alias itself via `useExisting`.
- Improved the error message used when registering a token with a name that is already taken.

## 0.9.3

- Improved error messages for failed decorator-based parameter injection.

  ```text
  [di-wise-neo] failed to resolve dependency for Wizard(parameter #0: Type<Castle>)
    [cause] unregistered token Type<Castle>
  ```

- Handled unnamed/anonymous classes in error reporting to keep error messages understandable.
- Refactored dependency resolution internals to improve long-term maintainability.

## 0.9.2

- Improved the circular dependency error message to include the full resolution path.

  ```text
  [di-wise-neo] circular dependency detected while resolving Wizard → Wand → Wizard
  ```

- Performed various internal cleanups.

## 0.9.1

- Added an error when the `@Named` decorator is used with `@InjectAll` or `@OptionalAll`,
  since these decorators ignore the name qualifier.
- Improved the error message for multiple `@Named` decorators declared on a class or parameter.

  ```text
  [di-wise-neo] multiple @Named decorators on Wizard.set parameter 0, but only one is allowed
  ```

- Improved the error message for multiple injection decorators declared on a parameter.

  ```text
  [di-wise-neo] multiple injection decorators on Wizard.set parameter 0, but only one is allowed
  ```

## 0.9.0

- ❗ Prohibited implicit class registration during resolution.  
  Previously, the library allowed resolving classes that had never been registered,
  as long as they were not in **Container** scope. For example:

  ```ts
  @Scoped("Transient")
  class UnregisteredClass {
    /* ... */
  }

  container.resolve(UnregisteredClass);
  ```

  would successfully return an instance of `UnregisteredClass` as it is in **Transient** scope,
  even without prior explicit registration.

  This behavior had two major issues:
  - It was counterintuitive, as most users expect only registered classes to be resolvable.
  - It was dangerous, as classes assumed to be registered could be resolved implicitly by accident,
    leading to unintended successful injections.

  With this change, implicit registration is no longer allowed, and the only ways for a class
  to be auto-registered are by decorating it with `@AutoRegister()` or by creating the container
  with `autoRegister: true`.

- Improved the unregistered token error message to include the name qualifier, if present.

  ```text
  [di-wise-neo] unregistered class Wizard[name=Voldemort]
  ```

## 0.8.1

- Added an error when a constructor or method parameter declares multiple injection decorators.  
  While technically possible, this is functionally incorrect and introduces ambiguity.
- Performed minor internal refactors to improve code readability.

## 0.8.0

- Introduced `Injector.runInContext`, to run code with access to injection functions (`inject`, `optional`, etc.)
  when an injection context is not available.
- Performed various internal cleanups.

## 0.7.2

- Enforced that provider `name` qualifiers cannot be empty or blank.  
  This now aligns with the expectations of the `@Named` decorator.

## 0.7.1

- Fixed missing exports for the `optional`, `optionalBy`, and `optionalAll` injection functions.
- Added missing support for name-qualified tokens in `Injector`.

## 0.7.0

- Introduced support for _named_ tokens.  
  Multiple implementations of the same base type can now be registered and resolved using unique names.
- Added the [@Named](https://github.com/lppedd/di-wise-neo#named) decorator for qualifying classes and dependencies.
- Removed specialized registration methods:
  - `registerClass`
  - `registerFactory`
  - `registerValue`
  - `registerAlias`

  These methods were ultimately redundant and added little value in practice.

- Improved in-code documentation.
- Performed various internal cleanups to improve readability and maintainability.

## 0.6.0

- Converted `@EagerInstantiate` to a decorator factory for consistency and future extensibility.  
  Action: replace all usages of `@EagerInstantiate` with `@EagerInstantiate()`.
- Converted `@AutoRegister` to a decorator factory for consistency and future extensibility.  
  Action: replace all usages of `@AutoRegister` with `@AutoRegister()`.
- Set `@EagerInstantiate()` to automatically assign the decorated class scope to **Container**.
- Reported conflicts when multiple decorators set conflicting scopes.

## 0.5.3

Internal changes for better extensibility.

## 0.5.2

Internal changes for better extensibility.

## 0.5.1

- Avoided unnecessary double resolution when `@EagerInstantiate` is applied to a class.

## 0.5.0

- Added support for eager instantiation during registration via the `@EagerInstantiate` class decorator.

## 0.4.0

- Introduced dedicated methods for each type of registration:
  - `registerClass`
  - `registerFactory`
  - `registerValue`
  - `registerAlias`
- Refactored the codebase to support TypeScript's `erasableSyntaxOnly` compiler option.
- Improved and cleaned up in-code documentation.

## 0.3.2

- Renamed the `Type(...)` factory function to `createType(...)`.
- Renamed the `Build(...)` factory function to `build(...)`.

## 0.3.1

- Improved overload flexibility for `Container.resolve` and `Container.resolveAll`.
- Stopped publishing TypeScript source files alongside compiled JavaScript and type declarations.

## 0.3.0

Initial release of **di-wise-neo**.
