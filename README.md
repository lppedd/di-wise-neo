<!--suppress HtmlDeprecatedAttribute -->
<h1 align="center">di-wise-neo</h1>
<p align="center">
Lightweight, type-safe, flexible dependency injection library for TypeScript and JavaScript<br>
with a strong focus on type correctness and clear error reporting
</p>
<div align="center">

[![npm](https://img.shields.io/npm/v/@lppedd/di-wise-neo?color=%23de1f1f&logo=npm)](https://www.npmjs.com/package/@lppedd/di-wise-neo)
[![ecmascript](https://img.shields.io/badge/ES-2022-blue?logo=javascript)](https://en.wikipedia.org/wiki/ECMAScript_version_history#13th_edition_%E2%80%93_ECMAScript_2022)
[![status](https://img.shields.io/badge/status-beta-AC29EC)](https://github.com/lppedd/di-wise-neo/blob/main/CHANGELOG.md#0100)
[![build](https://img.shields.io/github/actions/workflow/status/lppedd/di-wise-neo/test.yml.svg?branch=main)](https://github.com/lppedd/di-wise-neo/actions/workflows/test.yml)
[![coverage](https://img.shields.io/codecov/c/github/lppedd/di-wise-neo/main?token=R9XZFTQ0BA)](https://app.codecov.io/gh/lppedd/di-wise-neo/tree/main/src)
[![minified size](https://img.shields.io/bundlejs/size/@lppedd/di-wise-neo)](https://bundlejs.com/?q=@lppedd/di-wise-neo)
[![license](https://img.shields.io/badge/license-MIT-F7F7F7)](https://github.com/lppedd/di-wise-neo/blob/main/LICENSE)

</div>
<img align="center" src="./.github/images/neo-wall.jpg" alt="di-wise-neo" style="border: 3px solid black; border-radius: 15px;" />

> [!NOTE]
> **di-wise-neo** is a fork of [di-wise][di-wise], aiming to provide a simpler yet more powerful API,
> in part thanks to TypeScript's experimental decorators. Shout out to [@exuanbo](https://github.com/exuanbo)
> for the strong foundations!

### Table of Contents

- [Installation](#installation)
- [API reference](#api-reference)
- [Ergonomics & Requirements](#ergonomics)
- [Quickstart](#quickstart)
- [Container options](#container-options)
- [Container scopes](#container-scopes)
- [Token registration](#token-registration)
- [Token resolution](#token-resolution)
- [Managing registrations](#managing-registrations)
- [Child containers](#child-containers)
- [Function-based injection](#function-based-injection)
- [Decorator-based injection](#decorator-based-injection)
- [Behavioral decorators](#behavioral-decorators)
- [Disposal](#disposal)
- [Container hooks](#container-hooks)
- [Testing support](#testing-support)

### Why yet another library

I've been developing VS Code extensions for a while as part of my daily work.
It's enjoyable work! However, extensions always reach that tipping point where
feature bloat, and the many different UI interactions which arise from that,
make writing, reading, and understanding the codebase a challenge.

Part of the problem is the crazy amount of parameter passing, and the many exported
global values floating around waiting to be imported and to generate yet another
coupling point.

My background with Java is full of such cases that have been (partially) mitigated
by introducing dependency-injection libraries based on Java's powerful Contexts and
Dependency Injection (see [Weld][cdi-weld], the reference implementation).

So why not apply the same concept to our TypeScript projects?  
I've posted on Reddit just to get a feel of what the ecosystem offers, and was
pointed to libraries such as [tsyringe][tsyringe], [InversifyJS][InversifyJS], or [Awilix][Awilix].
I've also explored on my own and discovered [redi][redi] and [di-wise][di-wise].

What I was looking for is a lightweight solution that offers:

- Full type safety.
- Scoped resolution of dependencies.
- Optional decorator support for constructor and method injection.  
  Yes, I know, forget type-safety with decorators, but they are extremely intuitive to pick up for Java devs.
- No dependency on [reflect-metadata][reflect-metadata], as I'm an ESBuild user and ESBuild
  [does not][esbuild-issue] support `emitDecoratorMetadata`.

Unfortunately, both [tsyringe][tsyringe] and [InversifyJS][InversifyJS] require
[reflect-metadata][reflect-metadata] to run correctly. [Awilix][Awilix] looks good,
but it's probably too much for what I need to do, and it does not support decorators.
Plus, the API just didn't click for me.

[redi][redi] focuses _only_ on constructor injection via decorators, which is nice.
However, it falls short when it comes to type safety and resolution scopes:
it only supports singletons with a decorator-based trick to create fresh instances.

And lastly, [di-wise][di-wise]. This small library was quite a surprise! Easy to pick up,
no scope creep, injection context support, and full type safety via Angular-like
`inject<T>()` functions (that's more like a service locator, but whatever).
The only problems are the slightly overcomplicated API - especially regarding typings - and
the use of ECMAScript Stage 3 decorators, which do not support decorating method parameters :sob:

So what's the right move? Forking the best pick and refactoring it to suite my
production needs.

### Installation

```sh
npm i @lppedd/di-wise-neo
```

```sh
pnpm add @lppedd/di-wise-neo
```

```sh
yarn add @lppedd/di-wise-neo
```

### API reference

You can find the complete API reference at [lppedd.github.io/di-wise-neo][di-wise-neo].

### Ergonomics

- Does **not** depend on other libraries.
- Does **not** use [reflect-metadata][reflect-metadata] to drive decorators.
- **Can** be used from JavaScript with function-based injection.

### Requirements

- The JS environment must support features such as `Array.at`, `Array.flat`, `WeakMap`, `Set`, `Map`.

#### Decorator-based injection

- When using decorator-based injection, `experimentalDecorators` must be enabled in your `tsconfig.json` file.

## Quickstart

```ts
//
// A couple of classes to cover the example
//

export class ExtensionContext { /* ... */ }

// Both the secret store and the contribution registrar
// require the extension context to read and set values

export class SecretStore {
  // We can use function-based injection, which gives us type safety
  readonly context = inject(ExtensionContext);

  // Or even
  // constructor(readonly context = inject(ExtensionContext)) {}

  /* ... */
}

export class ContributionRegistrar {
  // We can also opt to use decorator-based constructor injection
  constructor(@Inject(ExtensionContext) readonly context: ExtensionContext) {}

  /* ... */

  // Or method injection. The @Optional decorator injects "T | undefined".
  protected withSecretStore(@Optional(SecretStore) store: SecretStore | undefined): void {
    if (store?.isSet("key")) {
      /* ... */
    }
  }
}

//
// Using di-wise-neo
//

// Create a new DI container
const container = createContainer({
  // Optionally override the default "Transient" registration scope.
  // I prefer to use "Container" (a.k.a. Singleton) scope, but "Transient" is the better default.
  defaultScope: "Container",
});

// Register our managed dependencies in the container
container.register(ExtensionContext)
         .register(SecretStore)
         .register(ContributionRegistrar);

// Get the contribution registrar.
// The container will create a new managed instance for us, with all dependencies injected.
const registrar = container.resolve(ContributionRegistrar);
registrar.registerCommand("my.command", () => { console.log("hey!"); });
```

## Container options

`createContainer` accepts an optional object to customize the container's behavior:

```ts
const container = createContainer({
  // The scope used by registrations that do not specify one.
  // Defaults to "Transient".
  defaultScope: "Container",

  // Whether to automatically register an unregistered class upon resolving it.
  // It is like applying @AutoRegister to every class. Defaults to false.
  autoRegister: true,

  // Whether to also dispose values registered via ValueProvider
  // when the container is disposed. Defaults to false.
  disposeUnmanaged: true,
});
```

See [`@AutoRegister`](#autoregister) and [Disposal](#disposal) for more details.

## Container scopes

The [Container][source-container] supports three **scope** types that determine how and when
values are cached and reused.

### Transient

Creates a new value every time the dependency is resolved, which means values are never cached.

- A class registered via `ClassProvider` is instantiated on each resolution
- A factory function registered via `FactoryProvider` is invoked on each resolution
- A value registered via `ValueProvider` is always returned as-is

> [!NOTE]
> When a **Transient** or **Resolution**-scoped value is injected into a **Container**-scoped
> instance, it effectively inherits the lifecycle of that instance. The value will live as long
> as the containing instance, even though it is not cached by the container itself.

### Resolution

Creates and caches a single value per resolution graph.

In other words, every class built as part of the same `resolve` call receives the same instance,
but the next call creates a new one:

```ts
@ResolutionScoped
export class OperationLog { /* ... */ }

export class FileWriter {
  readonly log = inject(OperationLog);
}

export class SaveCommand {
  readonly log = inject(OperationLog);
  readonly writer = inject(FileWriter);
}

const container = createContainer();
container.register(OperationLog)
         .register(FileWriter)
         .register(SaveCommand);

const first = container.resolve(SaveCommand);
const second = container.resolve(SaveCommand);

first.log === first.writer.log; // true, same resolve call
first.log === second.log;       // false, different resolve calls
```

### Container

Creates and caches a single value per container.  
If the value is not found in the current container, it is looked up in the parent container,
and so on.

It effectively behaves like a **singleton** scope but allows container-specific overrides.
See [Child containers](#child-containers) for how a parent's value is created when a child resolves it first.

## Token registration

The container allows registering tokens via _providers_. The generic usage is:

```ts
container.register(/* ... */);
```

An explicit **scope** can be specified using the third argument, when applicable.  
If omitted, the scope is taken from the class's scope decorator (see [`@Scoped`](#scoped)), if any,
or from the container's `defaultScope` option, which is **Transient** unless configured otherwise.

```ts
container.register(token, provider, { scope: "Resolution" });
```

### ClassProvider

You can register a class by passing it directly to the `register` method:

```ts
container.register(SecretStore);
```

Alternatively, use an explicit `ClassProvider` object - useful when registering
an interface or abstract type:

```ts
const IStore = createType<Store>("Store");
container.register(IStore, {
  useClass: SecretStore, // class SecretStore implements Store
});
```

Upon resolving `IStore` - which represents the `Store` interface - the container
creates an instance of `SecretStore`, caching it according to the configured scope.

### FactoryProvider

A lazily computed value can be registered using a factory function:

```ts
const Env = createType<string>("Env")
container.register(Env, {
  useFactory: () => isNode() ? "Node.js" : "browser",
});
```

The factory function is invoked upon token resolution, and its result is cached
according to the configured scope.

### ValueProvider

A fixed value - always taken as-is and unaffected by scopes - can be registered using:

```ts
const PID = createType<number>("PID");
const processId = spawnProcess();
container.register(PID, {
  useValue: processId,
});
```

This is especially useful when injecting third-party values that are not created
through the DI container.

### ExistingProvider

Registers an alias to another token, allowing multiple identifiers to resolve to the same value.  
Using the previous `PID` example, we can register a `TaskID` alias:

```ts
const TaskID = createType<number>("TaskID");
container.register(TaskID, {
  useExisting: PID,
});
```

The container will translate `TaskID` to `PID` before resolving the value.

### Named registrations

A token can have multiple registrations. To tell them apart, every provider accepts
an optional `name` qualifier:

```ts
const ISecretStorage = createType<SecretStorage>("SecretStorage");
container.register(ISecretStorage, { useClass: PersistentSecretStorage, name: "persistent" })
         .register(ISecretStorage, { useClass: InMemorySecretStorage, name: "memory" });
```

Names must be unique per token within the same container: registering a name
that is already taken throws an error.  
For a `ClassProvider`, the `name` property is equivalent to decorating the class
with [`@Named`](#named), and takes precedence if both are used.

A named registration is resolved by passing the same name:

```ts
const storage = container.resolve(ISecretStorage, "persistent");
```

An `ExistingProvider` can alias a named registration by using a `[token, name]` tuple:

```ts
const IDefaultStorage = createType<SecretStorage>("DefaultStorage");
container.register(IDefaultStorage, {
  useExisting: [ISecretStorage, "persistent"],
});
```

### Tokens with a default provider

A token created via `createType` can carry a default provider and, optionally,
default registration options. Such a token can then be registered on its own:

```ts
const IStore = createType<Store>("Store", { useClass: SecretStore }, { scope: "Container" });

// Equivalent to: container.register(IStore, { useClass: SecretStore }, { scope: "Container" })
container.register(IStore);
```

This keeps the token and its default implementation together, while still allowing
a different provider to be registered explicitly when needed, for example in tests.

## Token resolution

Values are usually obtained through [injection](#function-based-injection), but they can
also be resolved directly from the container. You typically do this only for your top-level
objects, like the `ContributionRegistrar` in the [Quickstart](#quickstart) example: all of
their dependencies are then injected automatically.

> [!NOTE]
> A class that is not registered is registered automatically upon resolution if it is decorated
> with [`@AutoRegister`](#autoregister), or if the container was created with the `autoRegister` option.

### `resolve` and `tryResolve`

`resolve` returns the value associated with a token, throwing an error if the token
is not registered in the container or in any of its parent containers.  
`tryResolve` behaves the same, but returns `undefined` instead of throwing.

```ts
const registrar = container.resolve(ContributionRegistrar);
const storage = container.resolve(ISecretStorage, "persistent");
const pid /*: number | undefined */ = container.tryResolve(PID);
```

If a token has multiple registrations, the most recent one is used.
Note that when no name is passed, named registrations are considered too: using the
[named registrations](#named-registrations) example, `container.resolve(ISecretStorage)`
returns the `InMemorySecretStorage` instance.

### `resolveAll` and `tryResolveAll`

`resolveAll` returns the values of all registrations associated with a token,
named ones included, in the order they were registered. It throws an error
if the token is not registered in the container or in any of its parent containers.  
`tryResolveAll` returns an empty array instead.

```ts
const stores /*: Store[] */ = container.resolveAll(IStore);
```

## Managing registrations

The container exposes a few methods to inspect and modify its registrations at runtime.

### `isRegistered`

Returns whether a token, optionally qualified by a name, is registered in the container
or in any of its parent containers.

```ts
if (!container.isRegistered(ISecretStorage, "persistent")) {
  container.register(ISecretStorage, { useClass: PersistentSecretStorage, name: "persistent" });
}
```

### `unregister`

Removes the registrations of a token. When a name is passed, only the registration
with that name is removed.

```ts
container.register(IEnv, { useValue: "production" })
         .register(IEnv, { useValue: "staging", name: "staging" });

container.unregister(IEnv, "staging"); // Removes only the "staging" registration
container.unregister(IEnv);            // Removes all remaining registrations
```

`unregister` returns the values that were cached by the removed registrations
so that you can clean them up if needed. They are **not** disposed automatically.

### `getCached` and `getAllCached`

Return the cached values of a token without triggering a resolution.  
This is useful to check whether a value has already been created.

```ts
// undefined if ExtensionContext has not been resolved yet
const context = container.getCached(ExtensionContext);
```

Only **Container**-scoped values are cached. Values with other scopes,
or registered via `ValueProvider`, are never returned.

### `clearCache`

Clears all cached values while keeping the registrations, so the next resolution
of a token creates a new value. The cleared values are returned, but **not** disposed.

```ts
const values = container.clearCache();
```

> [!NOTE]
> `unregister`, `clearCache` and [`resetRegistry`](#resetregistry) affect only the container they are called on.
> Parent and child containers remain unchanged.

## Child containers

A container can create child containers via `createChild`.  
A child container inherits its parent's options, which can be overridden individually:

```ts
const parent = createContainer({ defaultScope: "Container" });
const child = parent.createChild({ defaultScope: "Resolution" });
```

When resolving a token, the child container looks at its own registrations first
and falls back to the parent's registrations if the token, or the requested name, is not found.
This allows overriding registrations in a specific context without affecting the parent:

```ts
parent.register(ISecretStorage, { useClass: PersistentSecretStorage });

const child = parent.createChild();
child.register(ISecretStorage, { useClass: InMemorySecretStorage });

parent.resolve(ISecretStorage); // PersistentSecretStorage
child.resolve(ISecretStorage);  // InMemorySecretStorage
```

Note that registrations in the child container _shadow_ the parent's ones: in the example
above, `child.resolveAll(ISecretStorage)` returns only the `InMemorySecretStorage` instance.

Inherited registrations keep the scope they got in the parent, even if the child has a different `defaultScope`.

> [!WARNING]
> A parent's `Container`-scoped value is created by whichever container resolves it first
> (the parent itself or one of its children) and is then shared by the parent and all of its descendants.
> Its dependencies, including an injected `Injector`, come from the container that resolved it first.
> Continuing the example above:
>
> ```ts
> @ContainerScoped
> class SecretService {
>   readonly storage = inject(ISecretStorage);
> }
>
> parent.register(SecretService);
>
> child.resolve(SecretService).storage;  // InMemorySecretStorage
> parent.resolve(SecretService).storage; // InMemorySecretStorage as well, as it is the same SecretService instance
> ```
>
> Disposing the child disposes the values the shared instance got from it, while the shared instance keeps using them.
> To give the child its own instance, register the token in the child as well.

Child containers are disposed together with their parent. See [Disposal](#disposal).

## Function-based injection

The primary way to perform dependency injection in **di-wise-neo** is through
functions like `inject(T)`, `injectAll(T)`, `optional(T)`, and `optionalAll(T)`.

> [!TIP]
> Using injection functions is recommended because it preserves type safety.

### Injection context

All injection functions must be invoked inside an _injection context_, which stores
the currently active container.  
The _injection context_ is available in these situations:

- Inside the `constructor` of a class instantiated by the DI container.
- In property initializers of such classes.
- Within factory functions used by `FactoryProvider`.
- Within functions passed to [`Injector.runInContext`](#injector).

### `inject<T>(Token): T`

Injects the value associated with a token, throwing an error with detailed information
if the token is not registered in the container.

```ts
export class ProcessManager {
  constructor(readonly rootPID /*: number */ = inject(PID)) {}

  /* ... */
}
```

A name can be passed as the second argument to inject a [named registration](#named-registrations):

```ts
export class ExtensionContext {
  readonly secretStorage = inject(ISecretStorage, "persistent");

  /* ... */
}
```

### `injectAll<T>(Token): T[]`

Injects all values associated with a token, throwing an error if the token has
never been registered in the container.

```ts
export class ExtensionContext {
  readonly stores /*: Store[] */ = injectAll(IStore);

  /* ... */

  clearStorage(): void {
    this.stores.forEach((store) => store.clear());
  }
}
```

### `optional<T>(Token): T | undefined`

Injects the value associated with a token, or `undefined` if the token is not
registered in the container.

```ts
export class ProcessManager {
  constructor(readonly rootPID /*: number | undefined */ = optional(PID)) {}

  /* ... */
}
```

Just like `inject`, it accepts a name as the second argument.

### `optionalAll<T>(Token): T[]`

Injects all values associated with a token or an **empty array** if the token
has never been registered in the container.

```ts
export class ExtensionContext {
  // The type does not change compared to injectAll(T), but the call does not fail
  readonly stores /*: Store[] */ = optionalAll(IStore);

  /* ... */
}
```

### `Injector`

Injection functions only work inside an [injection context](#injection-context), which
is not available anymore once the instance has been constructed. When you need to inject
values lazily, or from a regular method, inject the `Injector` instead:

```ts
export class CommandRegistrar {
  private readonly injector = inject(Injector);

  registerCommands(): void {
    // There is no injection context here, but the injector
    // resolves from the container in which it was injected
    const store = this.injector.inject(SecretStore);

    /* ... */
  }
}
```

The `Injector` behaves like `Container.resolve` for the container it was injected from.
When that container is already resolving (e.g., the `Injector` is used inside a constructor),
it joins that resolution, sharing its **Resolution**-scoped values.
Otherwise, each call starts a new resolution.

> [!NOTE]
> Moving an injection from a field to an `Injector` call can change which **Resolution**-scoped
> values it gets. If a value must be shared with the instance holding the `Injector`,
> inject it eagerly instead.

The `Injector` offers the same `inject`, `injectAll`, `optional`, and `optionalAll` functions.  
It can also run an arbitrary function inside its injection context via `runInContext`,
which is useful when calling helpers that use injection functions themselves:

```ts
this.injector.runInContext(() => {
  const store = inject(SecretStore);
  const pid = optional(PID);
  /* ... */
});
```

All injections performed within a single `runInContext` call share the same resolution,
and thus the same **Resolution**-scoped values.

> [!WARNING]
> Injection functions work only synchronously. Calling them from asynchronous callbacks
> or after an `await` fails, even inside `runInContext`.

### Circular dependencies

Sometimes two classes need each other. For example, an editor owns a toolbar,
and the toolbar needs the editor to run its actions:

```ts
export class Toolbar {
  readonly editor = inject(Editor);
}

export class Editor {
  readonly toolbar = inject(Toolbar);
}
```

The container cannot construct either of them because each one must exist before the other.
Resolving `Editor` fails with an error describing the dependency cycle:

```text
[di-wise-neo] failed to resolve token Editor
  [cause] failed to resolve token Toolbar
  [cause] failed to resolve token Editor
  [cause] circular dependency detected while resolving Editor → Toolbar → Editor
```

The `injectBy(this, T)` and `optionalBy(this, T)` functions solve this problem.
They work like `inject` and `optional`, but also tell the container which instance
is being constructed, so that it can be handed to the classes depending on it:

```ts
export class Editor {
  // Toolbar receives this very Editor instance,
  // even though its construction has not completed yet
  readonly toolbar = injectBy(this, Toolbar);
}
```

Note that this works when the resolution starts from `Editor`.
If `Toolbar` may be resolved first, it should use `injectBy` as well.

> [!WARNING]
> The instance passed via `this` is not fully constructed yet. Avoid accessing its members
> while constructing the dependent class (e.g., in `Toolbar`'s constructor).

Decorator-based injection cannot resolve circular dependencies, as `this` is not available
to parameter decorators.

## Decorator-based injection

You can also perform dependency injection using TypeScript's experimental decorators.  
**di-wise-neo** supports decorating constructor and instance method parameters.

> [!NOTE]
> Property injection is **not** supported by design.

### `@Inject(Token)`

Injects the value associated with a token, throwing an error with detailed information
if the token is not registered in the container.

```ts
export class ProcessManager {
  constructor(@Inject(PID) readonly rootPID: number) {}

  /* ... */

  // The method is called immediately after instance construction
  notifyListener(@Inject(ProcessListener) listener: ProcessListener): void {
    listener.processStarted(this.rootPID);
  }
}
```

### `@InjectAll(Token)`

Injects all values associated with a token, throwing an error if the token has
never been registered in the container.

```ts
export class ExtensionContext {
  constructor(@InjectAll(IStore) readonly stores: Store[]) {}

  /* ... */

  clearStorage(): void {
    this.stores.forEach((store) => store.clear());
  }
}
```

### `@Optional(Token)`

Injects the value associated with a token, or `undefined` if the token is not
registered in the container.

```ts
export class ProcessManager {
  constructor(@Optional(PID) readonly rootPID: number | undefined) {}

  /* ... */
}
```

### `@OptionalAll(Token)`

Injects all values associated with a token or an **empty array** if the token
has never been registered in the container.

```ts
export class ExtensionContext {
  // The type does not change compared to @InjectAll, but construction does not fail
  constructor(@OptionalAll(IStore) readonly stores: Store[]) {}

  /* ... */
}
```

### Forward references

Sometimes you may need to reference a token or class declared later in the file.  
Normally, attempting to do that would result in a `ReferenceError`:

> `ReferenceError: Cannot access 'IStore' before initialization`

We can work around this problem by using the `tokenRef` helper function:

```ts
export class ExtensionContext {
  constructor(@OptionalAll(tokenRef(() => IStore)) readonly stores: Store[]) {}

  /* ... */
}

// Declared after ExtensionContext
const IStore = createType<Store>("Store");
```

## Behavioral decorators

The library includes behavioral decorators that influence how classes are registered in the container.
These decorators attach metadata to the class type, which is then interpreted by the container during registration.

### `@Scoped`

Specifies a default scope for the decorated class:

```ts
@Scoped("Container")
export class ExtensionContext {
  /* ... */
}
```

Applying `@Scoped("Container")` to the `ExtensionContext` class instructs the DI container
to register it with the **Container** scope by default.

This default can be overridden by explicitly providing registration options:

```ts
container.register(
  ExtensionContext,
  { useClass: ExtensionContext },
  { scope: "Resolution" },
);
```

In this example, `ExtensionContext` will be registered with **Resolution** scope instead.

For brevity, you can also use the `@ContainerScoped`, `@ResolutionScoped`, and `@TransientScoped`
shorthands, which are equivalent to the corresponding `@Scoped(...)` decorator:

```ts
@ContainerScoped
export class ExtensionContext {
  /* ... */
}
```

A class can have only one scope. Applying decorators that set conflicting scopes
(including `@EagerInstantiate`, which implies **Container**) throws an error when the class is defined.

### `@Named`

Marks a class or injected dependency with a unique name (qualifier), allowing the container
to distinguish between multiple implementations of the same type.

```ts
@Named("persistent")
@Scoped("Container")
export class PersistentSecretStorage implements SecretStorage {
  /* ... */
}

// Register the class with Type<SecretStorage>.
// The container will automatically qualify the registration with 'persistent'.
container.register(ISecretStorage, { useClass: PersistentSecretStorage });

// Inject the SecretStorage dependency by name
export class ExtensionContext {
  constructor(@Inject(ISecretStorage) @Named("persistent") readonly secretStorage: SecretStorage) {}

  /* ... */
}
```

### `@AutoRegister`

Enables automatic registration of the decorated class when it is resolved if it has not
been registered beforehand.

```ts
@AutoRegister
export class ExtensionContext {
  /* ... */
}

// Resolve the class without prior registration. It works!
container.resolve(ExtensionContext);
```

### `@EagerInstantiate`

Sets the default class scope to **Container** and marks the class for eager instantiation upon registration.

This causes the container to immediately create and cache the instance of the class
at registration time, instead of deferring instantiation until the first resolution.

```ts
@EagerInstantiate
export class ExtensionContext {
  /* ... */
}

// ExtensionContext is registered with Container scope,
// and an instance is immediately created and cached by the container
container.register(ExtensionContext);
```

> [!WARNING]
> Eager instantiation requires that all dependencies of the class are already registered in the container.  
> If they are not, registration will fail.

### `@Alias`

Registers additional tokens that point to the decorated class so that it can be resolved
through them as well. This is especially useful with interface-like tokens:

```ts
@Alias(IStore)
@ContainerScoped
export class SecretStore implements Store {
  /* ... */
}

// Registers SecretStore, and IStore as an alias of it
container.register(SecretStore);

// Both resolve to the same instance
container.resolve(IStore) === container.resolve(SecretStore);
```

The aliases are registered via an [`ExistingProvider`](#existingprovider) every time the class
is registered and are qualified with the class's name, if it has one (e.g., via [`@Named`](#named)).
The class must be assignable to the type of each alias token so that type safety is preserved.

Multiple aliases can be specified by stacking decorators or by passing multiple tokens at once:

```ts
@Alias(IStore, IDisposableStore)
export class SecretStore implements Store, DisposableStore {
  /* ... */
}
```

If an alias token is declared later in the file, use the [`tokenRef`](#forward-references) helper:

```ts
@Alias(tokenRef(() => IStore))
export class SecretStore implements Store {
  /* ... */
}

// Declared after SecretStore
const IStore = createType<Store>("Store");
```

## Disposal

Calling `dispose()` on a container:

- Disposes its child containers first, in creation order.
- Removes all registrations and calls `dispose()` on every cached value that has such a method.
- Marks the container as disposed. Further registrations or resolutions throw an error.

```ts
@ContainerScoped
export class FileWatcher {
  /* ... */

  dispose(): void {
    this.watcher.close();
  }
}

container.register(FileWatcher);
container.resolve(FileWatcher);

// Disposes the container and the cached FileWatcher instance
container.dispose();
```

Values that are not cached by the container - that is, **Transient** and **Resolution**-scoped
values - are not disposed. Their lifecycle is up to you.

`dispose()` functions may also be asynchronous. The container does not wait for them
but returns all disposals as an array of promises. Similarly, errors thrown by `dispose()`
functions are not rethrown but returned as rejected promises. Make sure to handle them:

```ts
await Promise.allSettled(container.dispose());
```

### Unmanaged values

By default, values registered via `ValueProvider` are not disposed, as they are not created
by the container and might be owned by someone else. If the container should take ownership
of them, enable the `disposeUnmanaged` option:

```ts
const container = createContainer({ disposeUnmanaged: true });
container.register(IOutputChannel, {
  useValue: window.createOutputChannel("My Extension"),
});

// Also disposes the output channel
container.dispose();
```

## Container hooks

Hooks allow observing the lifecycle of the values managed by a container:

```ts
const hook: ContainerHook = {
  onProvide: (value, scope) => {
    console.log(`Provided a ${scope}-scoped value`, value);
  },
  onDispose: (values) => {
    console.log(`Disposed ${values.length} cached values`);
  },
};

container.addHook(hook);

/* ... */

container.removeHook(hook);
```

`onProvide` is called each time the container creates a new value:

- For **Container**-scoped tokens, only once, when the value is first created and cached.
- For **Resolution**-scoped tokens, once per resolution graph.
- For **Transient**-scoped tokens, every time the token is resolved.

It is not called for values registered via `ValueProvider`, as they are not created by the container.

`onDispose` is called after the container has been disposed, receiving the values
that were cached by the container.

Child containers copy the hooks of their parent at creation time, unless created with `copyHooks: false`.
Hooks added to the parent afterward are not copied.

## Testing support

Testing is an important part of software development, and dependency injection is meant to make it easier.  
The container API exposes methods to more easily integrate with testing scenarios.

### `resetRegistry`

Removes all registrations from the container's internal registry, effectively resetting it to its initial state.  
This is useful for ensuring isolation between tests.

```ts
describe("My test suite", () => {
  const container = createContainer();

  afterEach(() => {
    container.resetRegistry();
  });

  /* ... */
});
```

### `dispose`

Another way to ensure isolation between tests is to completely replace the DI container after each test run.  
The **di-wise-neo** container supports being _disposed_, preventing further registrations or resolutions.
See [Disposal](#disposal) for more details.

```ts
describe("My test suite", () => {
  let container = createContainer();

  afterEach(() => {
    container.dispose();
    container = createContainer();
  });

  /* ... */
});
```

## Credits

**di-wise-neo** is a fork of [di-wise][di-wise].  
All credits to the original author for focusing on a clean architecture and on code quality.

## License

[MIT license](https://github.com/lppedd/di-wise-neo/blob/main/LICENSE)

2025-present [Edoardo Luppi](https://github.com/lppedd)  
2024-2025 [Xuanbo Cheng](https://github.com/exuanbo)

<!-- @formatter:off -->
[cdi-weld]: https://weld.cdi-spec.org
[tsyringe]: https://github.com/microsoft/tsyringe
[Awilix]: https://github.com/jeffijoe/awilix
[InversifyJS]: https://github.com/inversify/InversifyJS
[redi]: https://github.com/wzhudev/redi
[di-wise]: https://github.com/exuanbo/di-wise
[di-wise-neo]: https://lppedd.github.io/di-wise-neo
[reflect-metadata]: https://github.com/microsoft/reflect-metadata
[esbuild-issue]: https://github.com/evanw/esbuild/issues/257
[source-container]: https://github.com/lppedd/di-wise-neo/blob/main/src/container.ts#L75
