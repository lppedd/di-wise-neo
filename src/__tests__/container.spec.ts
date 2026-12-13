// noinspection JSUnusedGlobalSymbols,JSUnusedLocalSymbols
/* eslint-disable no-use-before-define */

import { afterEach, assert, describe, expect, it, vi } from "vitest";

import {
  Alias,
  AutoRegister,
  build,
  classRef,
  type ContainerHook,
  ContainerScoped,
  createContainer,
  createType,
  EagerInstantiate,
  Inject,
  inject,
  InjectAll,
  injectAll,
  Injector,
  Named,
  Optional,
  optional,
  OptionalAll,
  optionalAll,
  ResolutionScoped,
  Scoped,
  setClassIdentityMapping,
  tokenRef,
  TransientScoped,
} from "..";
import { useInjectionContext } from "../injectionContext";

describe("Container", () => {
  const container = createContainer();

  afterEach(() => {
    container.resetRegistry();
  });

  it("should create container with default options", () => {
    expect(container.options).toStrictEqual({
      defaultScope: "Transient",
      autoRegister: false,
      disposeUnmanaged: false,
    });
  });

  it("should create child container with parent options", () => {
    const parent = createContainer({
      defaultScope: "Container",
      autoRegister: true,
      disposeUnmanaged: true,
    });

    const child = parent.createChild();
    expect(child.options).toStrictEqual({
      defaultScope: "Container",
      autoRegister: true,
      disposeUnmanaged: true,
    });

    void parent.dispose();
  });

  it("should create child container with different options", () => {
    const child = container.createChild({
      defaultScope: "Container",
      autoRegister: true,
    });

    expect(child.options).toStrictEqual({
      defaultScope: "Container",
      autoRegister: true,
      disposeUnmanaged: false,
    });

    const childOfChild = child.createChild({
      defaultScope: "Resolution",
    });

    expect(childOfChild.options).toStrictEqual({
      defaultScope: "Resolution",
      autoRegister: true,
      disposeUnmanaged: false,
    });

    void child.dispose();
  });

  it("should handle hierarchical injection", () => {
    const parent = createContainer({
      defaultScope: "Container",
    });

    const Env = createType<string>("Env");
    class Wizard {
      count = 0;
    }

    parent.register(Env, { useValue: "production" });
    parent.register(Wizard);

    const child = parent.createChild();
    expect(child.isRegistered(Env)).toBe(true);
    expect(child.resolve(Env)).toBe("production");
    expect(child.resolveAll(Env)).toEqual(["production"]);

    const wizardInstance = child.resolve(Wizard);
    wizardInstance.count++;

    expect(wizardInstance).toBeInstanceOf(Wizard);
    expect(wizardInstance).toBe(parent.resolve(Wizard));

    // Verify the child-parent relationship
    expect(child.parent).toBe(parent);
  });

  it("should fall back to parent containers when resolving a name not registered in the child", () => {
    const Env = createType<string>("Env");
    const parent = createContainer();
    parent.register(Env, { useValue: "production" });
    parent.register(Env, { useValue: "parent-staging", name: "staging" });
    parent.register(Env, { useValue: "parent-development", name: "development" });

    const child = parent.createChild();
    child.register(Env, { useValue: "test" });
    child.register(Env, { useValue: "child-development", name: "development" });

    // The name is not registered in the child, so it must be looked up in the parent
    expect(child.isRegistered(Env, "staging")).toBe(true);
    expect(child.resolve(Env, "staging")).toBe("parent-staging");
    expect(child.tryResolve(Env, "staging")).toBe("parent-staging");

    // The name is registered in both containers, so the child registration wins
    expect(child.resolve(Env, "development")).toBe("child-development");

    // The name is not registered anywhere
    expect(child.isRegistered(Env, "unknown")).toBe(false);
    expect(child.tryResolve(Env, "unknown")).toBeUndefined();

    // Unnamed lookups are unchanged: child registrations shadow the parent ones
    expect(child.resolve(Env)).toBe("child-development");
    expect(child.resolveAll(Env)).toEqual(["test", "child-development"]);

    // Aliases pointing to a name registered only in the parent must be resolved too
    const StagingEnv = createType<string>("StagingEnv");
    child.register(StagingEnv, { useExisting: [Env, "staging"] });
    expect(child.resolve(StagingEnv)).toBe("parent-staging");
  });

  it("should create Container-scoped values using the registrations of the first resolving container", async () => {
    class Storage {
      disposed = false;

      dispose(): void {
        this.disposed = true;
      }
    }

    class ParentStorage extends Storage {}
    class ChildStorage extends Storage {}

    @ContainerScoped
    class Wizard {
      storage = inject(Storage);
    }

    const parentContainer = createContainer();
    parentContainer.register(Storage, { useClass: ParentStorage });
    parentContainer.register(Wizard);

    const childContainer = parentContainer.createChild();
    childContainer.register(Storage, { useClass: ChildStorage }, { scope: "Container" });

    // Wizard is cached in the parent container even if resolved through the child container
    const wizard = childContainer.resolve(Wizard);
    expect(wizard.storage).toBeInstanceOf(ChildStorage);
    expect(parentContainer.resolve(Wizard)).toBe(wizard);

    await Promise.all(childContainer.dispose());

    // The shared wizard keeps using the storage disposed together with the child
    expect(parentContainer.resolve(Wizard)).toBe(wizard);
    expect(wizard.storage.disposed).toBe(true);
  });

  it("should use the parent's default scope for factory registrations without an explicit scope", () => {
    const Probe = createType<object>("Probe");

    const transientParent = createContainer({ defaultScope: "Transient" });
    transientParent.register(Probe, { useFactory: () => ({}) });

    const containerChild = transientParent.createChild({ defaultScope: "Container" });
    expect(containerChild.resolve(Probe)).not.toBe(containerChild.resolve(Probe));

    const containerParent = createContainer({ defaultScope: "Container" });
    containerParent.register(Probe, { useFactory: () => ({}) });

    const transientChild = containerParent.createChild({ defaultScope: "Transient" });
    expect(transientChild.resolve(Probe)).toBe(containerParent.resolve(Probe));
  });

  it("should get the cached values but keep the registrations", () => {
    @Scoped("Container")
    class Wizard {}

    // Purposedly register two Wizard(s)
    container.register(Wizard);
    container.register(Wizard);

    // Resolve all Wizard(s) so the values are cached
    const wizards = container.resolveAll(Wizard);
    expect(wizards).toHaveLength(2);

    // The cached value should be the value for the last registration
    expect(container.getCached(Wizard)).toBe(wizards[1]);

    // We should now have two cached values for the two registrations
    const cachedWizards = container.getAllCached(Wizard);
    expect(cachedWizards).toHaveLength(2);

    // The cached values are returned in registration order
    expect(cachedWizards[0]).toBe(wizards[0]);
    expect(cachedWizards[1]).toBe(wizards[1]);

    // Both Wizard(s) share one token, so the cleared values follow their registration order
    const clearedWizards = container.clearCache();
    expect(clearedWizards).toHaveLength(2);
    expect(clearedWizards[0]).toBe(wizards[0]);
    expect(clearedWizards[1]).toBe(wizards[1]);

    expect(container.isRegistered(Wizard)).toBe(true);
    expect(container.getCached(Wizard)).toBeUndefined();
    expect(container.getAllCached(Wizard)).toEqual([]);

    // Since the cached values have been cleared, new values are created
    expect(container.resolve(Wizard)).not.toBe(wizards[1]);

    // An empty array should be returned for unregistered tokens
    container.unregister(Wizard);
    expect(container.getAllCached(Wizard)).toEqual([]);
  });

  it("should return a value cached by multiple registrations only once when clearing the cache", () => {
    const Wand = createType<object>("Wand");
    const Staff = createType<object>("Staff");
    const shared = {};

    // Both factories return the same object, so both registrations cache it
    container.register(Wand, { useFactory: () => shared }, { scope: "Container" });
    container.register(Staff, { useFactory: () => shared }, { scope: "Container" });

    expect(container.resolve(Wand)).toBe(shared);
    expect(container.resolve(Staff)).toBe(shared);

    const cleared = container.clearCache();
    expect(cleared).toHaveLength(1);
    expect(cleared[0]).toBe(shared);
    expect(container.getCached(Wand)).toBeUndefined();
    expect(container.getCached(Staff)).toBeUndefined();
  });

  it("should get primitive cached values", () => {
    const Env = createType<string>("Env");
    const Port = createType<number>("Port");
    const Null = createType<null>("Null");
    const Undefined = createType<undefined>("Undefined");

    container.register(Env, { useFactory: () => "" }, { scope: "Container" });
    container.register(Port, { useFactory: () => 0 }, { scope: "Container" });
    container.register(Null, { useFactory: () => null }, { scope: "Container" });
    container.register(Undefined, { useFactory: () => undefined }, { scope: "Container" });

    expect(container.resolve(Env)).toBe("");
    expect(container.resolve(Port)).toBe(0);
    expect(container.resolve(Null)).toBeNull();
    expect(container.resolve(Undefined)).toBeUndefined();

    expect(container.getCached(Env)).toBe("");
    expect(container.getCached(Port)).toBe(0);
    expect(container.getCached(Null)).toBeNull();
    expect(container.getCached(Undefined)).toBeUndefined();

    expect(container.getAllCached(Port)).toStrictEqual([0]);
    expect(container.getAllCached(Env)).toStrictEqual([""]);
    expect(container.getAllCached(Null)).toStrictEqual([null]);
    expect(container.getAllCached(Undefined)).toStrictEqual([undefined]);
  });

  it("should reset registry", () => {
    const container = createContainer({
      defaultScope: "Container",
      autoRegister: true,
    });

    class Wizard {}

    const wizard = container.resolve(Wizard);
    expect(container.resolve(Wizard)).toBe(wizard);

    container.resetRegistry();
    expect(container.isRegistered(Wizard)).toBe(false);
    expect(container.resolve(Wizard)).not.toBe(wizard);
  });

  it("should register all tokens", () => {
    const Character = createType<{}>("Character");
    const Dumbledore = createType<{}>("Dumbledore");

    @Alias(Character, Dumbledore)
    @Scoped("Container")
    class Wizard {}

    container.register(Wizard);

    expect(container.isRegistered(Character)).toBe(true);
    expect(container.isRegistered(Dumbledore)).toBe(true);
    expect(container.isRegistered(Wizard)).toBe(true);

    // Since Wizard has been registered as a singleton, the Character token
    // which is being used as an alias should resolve to the same instance
    expect(container.resolve(Wizard)).toBe(container.resolve(Character));
    expect(container.resolve(Wizard)).toBe(container.resolve(Dumbledore));
  });

  it("should register and resolve types with a default provider", () => {
    class Wizard {
      constructor(readonly name: string) {}
    }

    // prettier-ignore
    const IWizard = createType<Wizard>(
      "Character",
      { useFactory: () => new Wizard("Dumbledore") },
      { scope: "Container" },
    );

    container.register(IWizard);
    expect(container.isRegistered(IWizard)).toBe(true);

    const wizardInstance = container.resolve(IWizard);
    expect(wizardInstance).toBeInstanceOf(Wizard);
    expect(wizardInstance.name).toBe("Dumbledore");
    expect(wizardInstance).toBe(container.resolve(IWizard));
  });

  it("should use the same provider for the same class", () => {
    const Character = createType<{}>("Character");
    const Hero = createType<{}>("Hero");

    class Wizard {}

    container.register(Character, { useClass: Wizard });
    container.register(Hero, { useClass: Wizard });

    const characterRegistration = container.registry.get(Character)!;
    const heroRegistration = container.registry.get(Hero)!;
    expect(characterRegistration.provider).toBe(heroRegistration.provider);
  });

  it("should perform constructor injection using inject and injectAll", () => {
    @AutoRegister
    class Wand {}

    @AutoRegister
    class Wizard {
      constructor(
        readonly wand = inject(Wand),
        readonly wands = injectAll(Wand),
      ) {}
    }

    const wizardInstance = container.resolve(Wizard);
    expect(wizardInstance).toBeInstanceOf(Wizard);
    expect(wizardInstance.wand).toBeInstanceOf(Wand);
    expect(wizardInstance.wands).toHaveLength(1);
    expect(wizardInstance.wands[0]).toBeInstanceOf(Wand);
  });

  it("should perform constructor injection using optional and optionalAll", () => {
    @Scoped("Container")
    class Castle {}

    @AutoRegister
    class Wand {}

    @AutoRegister
    class Wizard {
      constructor(
        readonly castle = optional(Castle),
        readonly wand = optional(Wand),
        readonly wands = optionalAll(Wand),
      ) {}
    }

    const wizardInstance = container.resolve(Wizard);
    expect(wizardInstance).toBeInstanceOf(Wizard);
    expect(wizardInstance.castle).toBeUndefined();
    expect(wizardInstance.wand).toBeInstanceOf(Wand);
    expect(wizardInstance.wands).toHaveLength(1);
    expect(wizardInstance.wands[0]).toBeInstanceOf(Wand);
  });

  it("should perform constructor injection with @Inject and @InjectAll", () => {
    const Spell = createType<string>("Spell");

    @Scoped("Container")
    class Wizard {
      constructor(
        @Inject(Spell) readonly spell: string,
        @InjectAll(Spell) readonly spells: string[],
      ) {}
    }

    container.register(Spell, { useFactory: () => "spell one" });
    container.register(Spell, { useFactory: () => "spell two" });
    container.register(Wizard);

    expect(container.isRegistered(Spell)).toBe(true);
    expect(container.isRegistered(Wizard)).toBe(true);

    const wizardInstance = container.resolve(Wizard);
    expect(wizardInstance).toBeInstanceOf(Wizard);
    expect(wizardInstance.spell).toBe("spell two");

    assert(Array.isArray(wizardInstance.spells), "spells should be an array");
    expect(wizardInstance.spells).toHaveLength(2);
    expect(wizardInstance.spells[0]).toBe("spell one");
    expect(wizardInstance.spells[1]).toBe("spell two");
  });

  it("should perform constructor injection with @Optional and @OptionalAll", () => {
    const Spell = createType<string>("Spell");

    @Scoped("Container")
    class Wizard {
      constructor(
        @Optional(Spell) readonly spell: string | undefined,
        @OptionalAll(Spell) readonly spells: string[],
      ) {}
    }

    container.register(Wizard);

    expect(container.isRegistered(Spell)).toBe(false);
    expect(container.isRegistered(Wizard)).toBe(true);

    const wizardInstance = container.resolve(Wizard);
    expect(wizardInstance).toBeInstanceOf(Wizard);
    expect(wizardInstance.spell).toBeUndefined();

    assert(Array.isArray(wizardInstance.spells), "spells should be an array");
    expect(wizardInstance.spells).toHaveLength(0);
  });

  it("should perform constructor injection with @Optional and a token reference", () => {
    class Wizard {
      constructor(
        @Optional(tokenRef(() => Wand)) readonly wand: Wand | undefined,
        @Optional(tokenRef(() => Spell)) readonly spell: string | undefined,
      ) {}
    }

    class Wand {}
    const Spell = createType<string>("Spell");

    container.register(Wand);
    container.register(Wizard);

    const wizard = container.resolve(Wizard);
    expect(wizard.wand).toBeInstanceOf(Wand);
    expect(wizard.spell).toBeUndefined();
  });

  it("should perform method injection with @Inject and @InjectAll", () => {
    class Castle {}

    @Scoped("Container")
    class Wizard {
      castle!: Castle;
      wand!: Wand;
      wands!: Wand[];

      setCastle(@Inject(Castle) castle: Castle): void {
        this.castle = castle;
      }

      setWand(@Inject(tokenRef(() => Wand)) wand: Wand): void {
        this.wand = wand;
      }

      setWands(@InjectAll(tokenRef(() => Wand)) wands: Wand[]): void {
        this.wands = wands;
      }
    }

    class Wand {
      constructor(readonly name: string) {}
    }

    const wandOne = new Wand("one");
    const wandTwo = new Wand("two");
    container.register(Castle);
    container.register(Wand, { useValue: wandOne });
    container.register(Wand, { useValue: wandTwo });
    container.register(Wizard);

    expect(container.isRegistered(Castle)).toBe(true);
    expect(container.isRegistered(Wand)).toBe(true);
    expect(container.isRegistered(Wizard)).toBe(true);

    const wizardInstance = container.resolve(Wizard);
    expect(wizardInstance).toBeInstanceOf(Wizard);
    expect(wizardInstance.castle).toBeInstanceOf(Castle);
    expect(wizardInstance.wand).toBe(wandTwo);
    expect(wizardInstance.wands).toHaveLength(2);
    expect(wizardInstance.wands[0]).toBe(wandOne);
    expect(wizardInstance.wands[1]).toBe(wandTwo);
  });

  it("should perform method injection with @Optional and @OptionalAll", () => {
    class Castle {}

    @Scoped("Container")
    class Wizard {
      castle: Castle | undefined;
      wands: Wand[] | undefined;

      setCastle(@Optional(Castle) castle?: Castle): void {
        this.castle = castle;
      }

      setWands(@OptionalAll(tokenRef(() => Wand)) wands: Wand[]): void {
        this.wands = wands;
      }
    }

    class Wand {
      constructor(readonly name: string) {}
    }

    const wand = new Wand("one");
    container.register(Wand, { useValue: wand });
    container.register(Wizard);

    expect(container.isRegistered(Castle)).toBe(false);
    expect(container.isRegistered(Wand)).toBe(true);
    expect(container.isRegistered(Wizard)).toBe(true);

    const wizardInstance = container.resolve(Wizard);
    expect(wizardInstance).toBeInstanceOf(Wizard);
    expect(wizardInstance.castle).toBeUndefined();
    expect(wizardInstance.wands).toHaveLength(1);
    expect(wizardInstance.wands![0]).toBe(wand);
  });

  it("should perform single-value injection with @Type decorator", () => {
    const Env = createType<string>("Env");
    const Platform = createType<string>("Platform");
    class Product {
      platform?: string;

      constructor(@Env readonly env: string) {}

      setPlatform(@Platform platform: string): void {
        this.platform = platform;
      }
    }

    container.register(Env, { useValue: "production" });
    container.register(Platform, { useFactory: () => "Node.js" });
    container.register(Product);

    const productInstance = container.resolve(Product);
    expect(productInstance).toBeInstanceOf(Product);
    expect(productInstance.env).toBe("production");
    expect(productInstance.platform).toBe("Node.js");
  });

  it("should throw when @Inject is applied to static methods", () => {
    const Wand = createType<string>("Wand");

    expect(() => {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      class Wizard {
        static setWand(@Inject(Wand) _wand: string): void {}
      }
    }).toThrowErrorMatchingInlineSnapshot(`[Error: [di-wise-neo] @Inject cannot be used on static method Wizard.setWand]`);

    expect(() => {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      class Wizard {
        static setWand(@Wand _wand: string): void {}
      }
    }).toThrowErrorMatchingInlineSnapshot(`[Error: [di-wise-neo] @Wand cannot be used on static method Wizard.setWand]`);
  });

  it("should throw when @Optional is applied to static methods", () => {
    expect(() => {
      // eslint-disable-next-line no-useless-assignment
      const Wand = createType<string>("Wand");

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      class Wizard {
        static setWand(@Optional(Wand) _wand: string | undefined): void {}
      }
    }).toThrowErrorMatchingInlineSnapshot(`[Error: [di-wise-neo] @Optional cannot be used on static method Wizard.setWand]`);
  });

  it("should throw when @InjectAll is applied to static methods", () => {
    expect(() => {
      // eslint-disable-next-line no-useless-assignment
      const Wand = createType<string>("Wand");

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      class Wizard {
        static setWands(@InjectAll(Wand) _wands: string[]): void {}
      }
    }).toThrowErrorMatchingInlineSnapshot(`[Error: [di-wise-neo] @InjectAll cannot be used on static method Wizard.setWands]`);
  });

  it("should throw when @OptionalAll is applied to static methods", () => {
    expect(() => {
      // eslint-disable-next-line no-useless-assignment
      const Wand = createType<string>("Wand");

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      class Wizard {
        static setWands(@OptionalAll(Wand) _wands: string[]): void {}
      }
    }).toThrowErrorMatchingInlineSnapshot(`[Error: [di-wise-neo] @OptionalAll cannot be used on static method Wizard.setWands]`);
  });

  it("should throw when not all constructor params are decorated with @Inject", () => {
    expect(() => {
      class Wand {}

      @AutoRegister
      class Wizard {
        constructor(
          @Inject(Wand) readonly wand: Wand,
          private spell: string,
          private name: string = "My Name",
        ) {}
      }

      container.resolve(Wizard);
    }).toThrowErrorMatchingInlineSnapshot(
      `
      [Error: [di-wise-neo] failed to resolve token Wizard
        [cause] Wizard expected 2 constructor parameters with an injection decorator, but found 1]
      `,
    );
  });

  it("should throw when constructor params are decorated with @Named only", () => {
    expect(() => {
      class Wand {}
      class Staff {}

      @AutoRegister
      class Wizard {
        constructor(
          @Named("fire") readonly wand: Wand,
          @Named("ice") readonly staff: Staff,
        ) {}
      }

      container.resolve(Wizard);
    }).toThrowErrorMatchingInlineSnapshot(`
      [Error: [di-wise-neo] failed to resolve token Wizard
        [cause] Wizard expected 2 constructor parameters with an injection decorator, but found 0]
    `);
  });

  it("should throw when some constructor params are decorated with @Named only", () => {
    expect(() => {
      class Wand {}
      class Staff {}
      class Spell {}

      @AutoRegister
      class Wizard {
        constructor(
          @Inject(Wand) @Named("fire") readonly wand: Wand,
          @Named("ice") readonly staff: Staff,
          @OptionalAll(Spell) readonly spells: Spell[],
        ) {}
      }

      container.resolve(Wizard);
    }).toThrowErrorMatchingInlineSnapshot(`
      [Error: [di-wise-neo] failed to resolve token Wizard
        [cause] Wizard expected 3 constructor parameters with an injection decorator, but found 2]
    `);
  });

  it("should throw when not all constructor params are decorated with @Inject/@InjectAll", () => {
    expect(() => {
      class Wand {}

      @AutoRegister
      class Wizard {
        constructor(
          @InjectAll(Wand) readonly wands: Wand[],
          @Inject(Wand) readonly wand: Wand,
          private spell: string,
        ) {}
      }

      container.resolve(Wizard);
    }).toThrowErrorMatchingInlineSnapshot(
      `
      [Error: [di-wise-neo] failed to resolve token Wizard
        [cause] Wizard expected 3 constructor parameters with an injection decorator, but found 2]
      `,
    );
  });

  it("should throw when not all constructor params are decorated with @Optional/@OptionalAll", () => {
    expect(() => {
      class Wand {}

      @AutoRegister
      class Wizard {
        constructor(
          @OptionalAll(Wand) readonly wands: Wand[],
          @Optional(Wand) readonly wand: Wand,
          private spell: string,
        ) {}
      }

      container.resolve(Wizard);
    }).toThrowErrorMatchingInlineSnapshot(
      `
      [Error: [di-wise-neo] failed to resolve token Wizard
        [cause] Wizard expected 3 constructor parameters with an injection decorator, but found 2]
      `,
    );
  });

  it("should throw when not all method params are decorated with @Inject/@InjectAll", () => {
    expect(() => {
      class Wand {}
      class Spell {}

      @AutoRegister
      class Wizard {
        set(@Inject(Wand) _wand: Wand, @InjectAll(Spell) _spells: Spell[], _other: string): void {}
      }

      container.resolve(Wizard);
    }).toThrowErrorMatchingInlineSnapshot(
      `
      [Error: [di-wise-neo] failed to resolve token Wizard
        [cause] Wizard.set expected 3 method parameters with an injection decorator, but found 2]
      `,
    );
  });

  it("should throw when not all method params are decorated with @Optional/@OptionalAll", () => {
    expect(() => {
      class Wand {}
      class Spell {}

      @AutoRegister
      class Wizard {
        set(@Optional(Wand) _wand: Wand, @OptionalAll(Spell) _spells: Spell[], _other: string): void {}
      }

      container.resolve(Wizard);
    }).toThrowErrorMatchingInlineSnapshot(
      `
      [Error: [di-wise-neo] failed to resolve token Wizard
        [cause] Wizard.set expected 3 method parameters with an injection decorator, but found 2]
      `,
    );
  });

  it("should throw when multiple injection decorators are used on a parameter", () => {
    @AutoRegister
    @Named("super")
    class Wand {}

    expect(() => {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      class Wizard {
        set(@Inject(Wand) @Optional(Wand) _wand: Wand): void {}
      }
    }).toThrowErrorMatchingInlineSnapshot(
      `[Error: [di-wise-neo] multiple injection decorators on Wizard.set(parameter #0), but only one is allowed]`,
    );

    expect(() => {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      class Wizard {
        constructor(@OptionalAll(Wand) @InjectAll(Wand) _wand: Wand[]) {}
      }
    }).toThrowErrorMatchingInlineSnapshot(
      `[Error: [di-wise-neo] multiple injection decorators on Wizard(parameter #0), but only one is allowed]`,
    );

    expect(() => {
      class Wizard {
        constructor(@Inject(Wand) @Named("super") readonly wand: Wand) {}
      }

      const wizard = container.register(Wizard).resolve(Wizard);
      expect(wizard.wand).toBeInstanceOf(Wand);
    }).not.toThrow();
  });

  it("should get the options from the class", () => {
    @Scoped("Container")
    @AutoRegister
    class Wizard {}

    container.resolve(Wizard);
    const registration = container.registry.get(Wizard)!;
    expect(registration).toHaveProperty("scope", "Container");
  });

  it("should override the options on re-register", () => {
    @Scoped("Container")
    class Wizard {}

    container.register(Wizard, { useClass: Wizard });
    container.register(Wizard, { useClass: Wizard }, { scope: "Transient" });

    const registration = container.registry.get(Wizard)!;
    expect(registration).toHaveProperty("scope", "Transient");
  });

  it("should keep the class decorator scope when registration options set an undefined scope", () => {
    @ContainerScoped
    class Wizard {}

    container.register(Wizard, { useClass: Wizard }, { scope: undefined });

    const registration = container.registry.get(Wizard)!;
    expect(registration).toHaveProperty("scope", "Container");
    expect(container.resolve(Wizard)).toBe(container.resolve(Wizard));
  });

  it("should eager-instantiate when registration options set an undefined scope", () => {
    let isInstantiated = false;

    @EagerInstantiate
    class Wand {
      constructor() {
        isInstantiated = true;
      }
    }

    container.register(Wand, { useClass: Wand }, { scope: undefined });
    expect(isInstantiated).toBe(true);
  });

  it("should unregister tokens", () => {
    const Env = createType<string>("Env");

    @Scoped("Container")
    class Product {
      env = inject(Env);
    }

    // Unregistering an unregistered token should simply return an empty array
    expect(container.unregister(Env)).toEqual([]);

    container.register(Env, { useValue: "production" });
    container.register(Product, { useClass: Product });
    container.register(Product, { useClass: Product, name: "FreeProduct" });

    expect(container.isRegistered(Env)).toBe(true);
    expect(container.isRegistered(Product)).toBe(true);
    expect(container.isRegistered(Product, "FreeProduct")).toBe(true);

    expect(container.resolve(Product)).toBeInstanceOf(Product);

    // Values provided via ValueProvider are not returned
    expect(container.unregister(Env)).toEqual([]);
    expect(container.isRegistered(Env)).toBe(false);

    const freeProduct = container.unregister(Product, "FreeProduct");
    expect(freeProduct).toHaveLength(1);
    expect(freeProduct[0]).toBeInstanceOf(Product);

    expect(container.isRegistered(Product, "FreeProduct")).toBe(false);
    expect(container.isRegistered(Product)).toBe(true);

    container.unregister(Product);
    expect(container.isRegistered(Product)).toBe(false);
  });

  it("should not unregister anything when the name does not match any registration", () => {
    const Env = createType<string>("Env");

    container.register(Env, { useValue: "production" });
    container.register(Env, { useValue: "staging", name: "staging" });

    expect(container.unregister(Env, "development")).toEqual([]);
    expect(container.isRegistered(Env)).toBe(true);
    expect(container.isRegistered(Env, "staging")).toBe(true);
    expect(container.resolve(Env)).toBe("staging");
    expect(container.resolveAll(Env)).toEqual(["production", "staging"]);
  });

  it("should fall back to the parent after unregistering the last named registration", () => {
    const Env = createType<string>("Env");
    container.register(Env, { useValue: "parent", name: "env" });

    const child = container.createChild();
    child.register(Env, { useValue: "child", name: "env" });
    expect(child.resolve(Env, "env")).toBe("child");

    // Removing the only registration must drop the token entirely from the child,
    // otherwise an empty registration list would shadow the parent's registration.
    // Values provided via ValueProvider are not returned, hence the empty array.
    expect(child.unregister(Env, "env")).toEqual([]);
    expect(child.isRegistered(Env, "env")).toBe(true);
    expect(child.resolve(Env, "env")).toBe("parent");
    expect(child.resolveAll(Env)).toEqual(["parent"]);

    void child.dispose();
  });

  it("should throw when the token is not registered", () => {
    const Env = createType<string>("Env");

    expect(() => container.resolve(Env)).toThrowErrorMatchingInlineSnapshot(
      `[Error: [di-wise-neo] unregistered token Type<Env>]`,
    );

    expect(() => container.resolve(Env, "Node")).toThrowErrorMatchingInlineSnapshot(
      `[Error: [di-wise-neo] unregistered token Type<Env>['Node']]`,
    );

    expect(() => container.resolveAll(Env)).toThrowErrorMatchingInlineSnapshot(
      `[Error: [di-wise-neo] unregistered token Type<Env>]`,
    );

    @Named("Dumbledore")
    class Wizard {}

    expect(() => container.resolve(Wizard)).toThrowErrorMatchingInlineSnapshot(
      `[Error: [di-wise-neo] unregistered token Wizard]`,
    );

    expect(() => container.resolve(Wizard, "Voldemort")).toThrowErrorMatchingInlineSnapshot(
      `[Error: [di-wise-neo] unregistered token Wizard['Voldemort']]`,
    );

    expect(() => container.resolveAll(Wizard)).toThrowErrorMatchingInlineSnapshot(
      `[Error: [di-wise-neo] unregistered token Wizard]`,
    );

    @Named("Potter")
    @AutoRegister
    @Scoped("Container")
    class Wand {}

    expect(() => container.resolve(Wand, "Weasley")).toThrowErrorMatchingInlineSnapshot(
      `[Error: [di-wise-neo] unregistered token Wand['Weasley']]`,
    );

    expect(container.resolve(Wand)).toBe(container.resolve(Wand, "Potter"));

    // An anonymous/unnamed class
    expect(() => container.resolve(class {})).toThrowErrorMatchingInlineSnapshot(
      `[Error: [di-wise-neo] unregistered token <unnamed>]`,
    );
  });

  it("should report non-Error causes in error messages", () => {
    const Spell = createType<string>("Spell");
    container.register(Spell, {
      useFactory: () => {
        // eslint-disable-next-line @typescript-eslint/only-throw-error
        throw "not an error";
      },
    });

    expect(() => container.resolve(Spell)).toThrowErrorMatchingInlineSnapshot(
      `
      [Error: [di-wise-neo] failed to resolve token Type<Spell>
        [cause] not an error]
      `,
    );
  });

  it("should report undefined tokens in error messages", () => {
    class Wizard {
      // Simulates a forward reference to a token that is not initialized yet
      constructor(@Inject(tokenRef(() => undefined as any)) readonly wand: unknown) {}
    }

    container.register(Wizard);

    expect(() => container.resolve(Wizard)).toThrowErrorMatchingInlineSnapshot(
      `
      [Error: [di-wise-neo] failed to resolve token Wizard
        [cause] failed to resolve dependency for Wizard(parameter #0: <undefined token>)
        [cause] token passed to @Inject was undefined (possible circular imports)]
      `,
    );
  });

  it("should throw when the tokenRef callback returns an array of tokens", () => {
    class Wand {}
    class Wizard {
      // Untyped callers might return an array, which is not supported
      constructor(@Inject(tokenRef(() => [Wand] as any)) readonly wand: unknown) {}
    }

    @Alias(tokenRef(() => [Wand] as any))
    class Elder {}

    container.register(Wand);
    container.register(Wizard);

    expect(() => container.resolve(Wizard)).toThrowErrorMatchingInlineSnapshot(`
      [Error: [di-wise-neo] failed to resolve token Wizard
        [cause] tokenRef() callback must return a single token, not an array]
    `);
    expect(() => container.register(Elder)).toThrowErrorMatchingInlineSnapshot(
      `[Error: [di-wise-neo] tokenRef() callback must return a single token, not an array]`,
    );
  });

  it("should resolve injectable alias tokens", () => {
    const IWizard = createType<Wizard>("IWizard");

    @Alias(Wizard)
    class Wizard {}

    container.register(IWizard, { useClass: Wizard });
    expect(() => container.resolve(IWizard)).not.toThrow();
    expect(() => container.resolve(Wizard)).not.toThrow();
  });

  it("should resolve all tokens", () => {
    const Character = createType<{ name: string }>("Character");

    @Alias(Character)
    class Wizard {
      name = "Wizard";
    }

    // @Alias decorators can be stacked
    @Alias(tokenRef(() => Person))
    @Alias(tokenRef(() => Character))
    class Witch {
      name = "Witch";
    }

    const Person = createType<{ name: string }>("Person");

    container.register(Wizard);
    container.register(Witch);

    const persons = container.resolveAll(Person);
    expect(persons).toHaveLength(1);
    expect(persons[0]!.name).toBe("Witch");

    const characters = container.resolveAll(Character);
    expect(characters).toHaveLength(2);
    expect(characters.map(({ name }) => name)).toEqual(["Wizard", "Witch"]);
  });

  it("should resolve forward class references", () => {
    const Env = createType<string>("Env");
    const IWizard = createType<Wizard>("LazyWizard", {
      // The Wizard class is declared later.
      // Without classRef we'd see 'Class Wizard used before its declaration'.
      useClass: classRef(() => Wizard),
    });

    class Wizard {
      constructor(@Inject(Env) readonly env: string) {}
    }

    container.register(Env, { useValue: "production" });
    container.register(IWizard);

    const wizardInstance = container.resolve(IWizard);
    expect(wizardInstance.env).toBe("production");
  });

  it("should instantiate container-scoped @EagerInstantiate classes", () => {
    let isInstantiated = false;

    @EagerInstantiate
    @Scoped("Container")
    class Wand {
      constructor() {
        isInstantiated = true;
      }
    }

    container.register(Wand);
    expect(isInstantiated).toBe(true);

    isInstantiated = false;
    container.resetRegistry();
    container.register(Wand, { useClass: Wand });
    expect(isInstantiated).toBe(true);
  });

  it("should not eager-instantiate @EagerInstantiate classes while auto-registering them", () => {
    let instances = 0;

    @EagerInstantiate
    @AutoRegister
    class Wand {
      constructor() {
        instances++;
      }
    }

    // The class is instantiated once by the resolution, not by the auto-registration
    const wand = container.resolve(Wand);
    expect(instances).toBe(1);
    expect(container.resolve(Wand)).toBe(wand);

    // Explicit registrations must still eager-instantiate the class
    createContainer().register(Wand);
    expect(instances).toBe(2);

    @EagerInstantiate
    @AutoRegister
    class BrokenWand {
      constructor() {
        throw new Error("broken");
      }
    }

    // The instantiation error must be reported as a resolution error
    expect(() => container.resolve(BrokenWand)).toThrowErrorMatchingInlineSnapshot(
      `
      [Error: [di-wise-neo] failed to resolve token BrokenWand
        [cause] broken]
      `,
    );
  });

  it("should throw when conflicting class scopes are set by decorators", () => {
    expect(() => {
      @TransientScoped
      @ContainerScoped // eslint-disable-next-line @typescript-eslint/no-unused-vars
      class Wizard {}
    }).toThrowErrorMatchingInlineSnapshot(
      `
      [Error: [di-wise-neo] class Wizard: scope Container was already set by @ContainerScoped,
        but @TransientScoped is trying to set a conflicting scope Transient.
        Only one decorator should set the class scope, or all must use the same value.]
      `,
    );

    expect(() => {
      @EagerInstantiate
      @TransientScoped // eslint-disable-next-line @typescript-eslint/no-unused-vars
      class Wizard {}
    }).toThrowErrorMatchingInlineSnapshot(
      `
      [Error: [di-wise-neo] class Wizard: scope Transient was already set by @TransientScoped,
        but @EagerInstantiate is trying to set a conflicting scope Container.
        Only one decorator should set the class scope, or all must use the same value.]
      `,
    );

    expect(() => {
      @Scoped("Transient")
      @EagerInstantiate // eslint-disable-next-line @typescript-eslint/no-unused-vars
      class Wizard {}
    }).toThrowErrorMatchingInlineSnapshot(
      `
      [Error: [di-wise-neo] class Wizard: scope Container was already set by @EagerInstantiate,
        but @Scoped is trying to set a conflicting scope Transient.
        Only one decorator should set the class scope, or all must use the same value.]
      `,
    );
  });

  it("should report the conflicting @Scoped value in error messages", () => {
    expect(() => {
      @ContainerScoped
      @Scoped("Resolution") // eslint-disable-next-line @typescript-eslint/no-unused-vars
      class Wizard {}
    }).toThrowErrorMatchingInlineSnapshot(
      `
      [Error: [di-wise-neo] class Wizard: scope Resolution was already set by @Scoped(Resolution),
        but @ContainerScoped is trying to set a conflicting scope Container.
        Only one decorator should set the class scope, or all must use the same value.]
      `,
    );

    expect(() => {
      @EagerInstantiate
      @Scoped("Transient") // eslint-disable-next-line @typescript-eslint/no-unused-vars
      class Wizard {}
    }).toThrowErrorMatchingInlineSnapshot(
      `
      [Error: [di-wise-neo] class Wizard: scope Transient was already set by @Scoped(Transient),
        but @EagerInstantiate is trying to set a conflicting scope Container.
        Only one decorator should set the class scope, or all must use the same value.]
      `,
    );
  });

  it("should not throw error if multiple decorators set the same scope", () => {
    @Scoped("Container")
    @EagerInstantiate
    @Scoped("Container")
    @Scoped("Container") // eslint-disable-next-line @typescript-eslint/no-unused-vars
    class Wizard {}
  });

  it("should throw if @EagerInstantiate class cannot resolve dependencies", () => {
    const Castle = createType<string>("Castle");

    @EagerInstantiate
    @Scoped("Container")
    class Wizard {
      constructor(@Inject(Castle) @Named("Hogwarts") _castle: string) {}
    }

    expect(() => container.register(Wizard)).toThrowErrorMatchingInlineSnapshot(
      `
      [Error: [di-wise-neo] failed to resolve dependency for Wizard(parameter #0: Type<Castle>['Hogwarts'])
        [cause] unregistered token Type<Castle>['Hogwarts']]
      `,
    );
  });

  it("should resolve auto-registered classes", () => {
    const container = createContainer({
      defaultScope: "Container",
      autoRegister: true,
    });

    class Wizard {}

    expect(container.resolveAll(Wizard)).toEqual([container.resolve(Wizard)]);
  });

  it("should return empty array if resolution is optional", () => {
    @Scoped("Container")
    class Character {}
    expect(container.tryResolveAll(Character)).toEqual([]);
  });

  it("should resolve existing providers", () => {
    @Scoped("Container")
    class WizardImpl {}
    const Wizard = createType<WizardImpl>("Wizard");

    container.register(WizardImpl);

    // We should not be able to register a token pointing to itself,
    // as it would cause a circular dependency error
    expect(() => container.register(Wizard, { useExisting: Wizard })).toThrowErrorMatchingInlineSnapshot(
      `[Error: [di-wise-neo] token Type<Wizard> cannot alias itself via useExisting]`,
    );

    container.register(Wizard, { useExisting: WizardImpl });
    expect(container.resolve(WizardImpl)).toBe(container.resolve(Wizard));
  });

  it("should throw when named qualifier is empty or blank", () => {
    expect(() => {
      @Named("  ") // eslint-disable-next-line @typescript-eslint/no-unused-vars
      class Wizard {}
    }).toThrowErrorMatchingInlineSnapshot(`[Error: [di-wise-neo] @Named qualifier must not be empty or blank]`);

    expect(() => {
      class Wizard {}
      container.register(Wizard, {
        useValue: new Wizard(),
        name: "  ",
      });
    }).toThrowErrorMatchingInlineSnapshot(`[Error: [di-wise-neo] name qualifier for token Wizard must not be empty or blank]`);
  });

  it("should throw when a provider does not specify exactly one kind", () => {
    class Wizard {}
    const IWizard = createType<Wizard>("Wizard");

    expect(() => {
      // @ts-expect-error mixing provider kinds is rejected at compile time too
      container.register(IWizard, { useClass: Wizard, useValue: new Wizard() });
    }).toThrowErrorMatchingInlineSnapshot(
      `[Error: [di-wise-neo] provider for token Type<Wizard> must specify exactly one kind, but has [useClass, useValue]]`,
    );

    expect(() => {
      // @ts-expect-error mixing provider kinds is rejected at compile time too
      container.register(IWizard, { useValue: new Wizard(), useExisting: Wizard });
    }).toThrowErrorMatchingInlineSnapshot(
      `[Error: [di-wise-neo] provider for token Type<Wizard> must specify exactly one kind, but has [useValue, useExisting]]`,
    );

    expect(() => {
      // @ts-expect-error a provider kind is required
      container.register(IWizard, {});
    }).toThrowErrorMatchingInlineSnapshot(
      `[Error: [di-wise-neo] provider for token Type<Wizard> must specify exactly one kind, but has none]`,
    );

    // An undefined value still counts as a value provider
    const IUndefined = createType<undefined>("Undefined");
    container.register(IUndefined, { useValue: undefined });
    expect(container.resolve(IUndefined)).toBeUndefined();
  });

  it("should resolve named class provider", () => {
    @Scoped("Container")
    @Named("Dumbledore")
    class Wizard {}

    container.register(Wizard);
    expect(container.resolve(Wizard, "Dumbledore")).toBe(container.resolve(Wizard));
  });

  it("should override @Named when explicit registration name is passed", () => {
    @Scoped("Container")
    @Named("Dumbledore")
    class Wizard {}

    // Here @Named wins because explicit name is not passed to register()
    container.register(Wizard);

    expect(() => container.resolve(Wizard, "Dumbledore")).not.toThrow();
    expect(() => container.resolve(Wizard, "Potter")).toThrowErrorMatchingInlineSnapshot(
      `[Error: [di-wise-neo] unregistered token Wizard['Potter']]`,
    );

    container.unregister(Wizard);

    // Here @Named loses because explicit name is passed to register()
    container.register(Wizard, {
      useClass: Wizard,
      name: "Potter",
    });

    expect(() => container.resolve(Wizard, "Potter")).not.toThrow();
    expect(() => container.resolve(Wizard, "Dumbledore")).toThrowErrorMatchingInlineSnapshot(
      `[Error: [di-wise-neo] unregistered token Wizard['Dumbledore']]`,
    );
  });

  it("should inject named token", () => {
    @Scoped("Container")
    class Wand {}

    @Scoped("Container")
    class Wizard {
      superWand?: Wand;

      constructor(@Inject(Wand) @Named("SuperWand") readonly wand: Wand) {}

      setWand(@Inject(Wand) @Named("SuperWand") wand: Wand): void {
        this.superWand = wand;
      }
    }

    container.register(Wand, { useClass: Wand, name: "SuperWand" });
    container.register(Wizard);

    const wizard = container.resolve(Wizard);
    expect(wizard).toBeInstanceOf(Wizard);
    expect(wizard.wand).toBeTruthy();
    expect(wizard.superWand).toBeTruthy();
  });

  it("should throw when multiple @Named decorators are used", () => {
    class Wand {}

    expect(() => {
      @Named("Dumbledore")
      @Named("Voldemort") // eslint-disable-next-line @typescript-eslint/no-unused-vars
      class Wizard {}
    }).toThrowErrorMatchingInlineSnapshot(
      `[Error: [di-wise-neo] multiple @Named decorators on class Wizard, but only one is allowed]`,
    );

    expect(() => {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      class Wizard {
        constructor(@Inject(Wand) @Named("SuperWand2") @Named("SuperWand1") readonly wand: Wand) {}
      }
    }).toThrowErrorMatchingInlineSnapshot(
      `[Error: [di-wise-neo] multiple @Named decorators on Wizard(parameter #0), but only one is allowed]`,
    );

    expect(() => {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      class Wizard {
        set(@Inject(Wand) @Named("SuperWand2") @Named("SuperWand1") _wand: Wand): void {}
      }
    }).toThrowErrorMatchingInlineSnapshot(
      `[Error: [di-wise-neo] multiple @Named decorators on Wizard.set(parameter #0), but only one is allowed]`,
    );
  });

  it("should throw when @Named is used with @InjectAll", () => {
    class Wand {}

    expect(() => {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      class Wizard {
        constructor(@Named("Wand") @InjectAll(Wand) _wand: Wand) {}
      }
    }).toThrowErrorMatchingInlineSnapshot(
      `[Error: [di-wise-neo] @Named has no effect on Wizard(parameter #0) when used with @InjectAll]`,
    );

    expect(() => {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      class Wizard {
        constructor(@InjectAll(Wand) @Named("Wand") _wand: Wand) {}
      }
    }).toThrowErrorMatchingInlineSnapshot(
      `[Error: [di-wise-neo] @Named has no effect on Wizard(parameter #0) when used with @InjectAll]`,
    );
  });

  it("should throw when @Named is used with @OptionalAll", () => {
    class Wand {}

    expect(() => {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      class Wizard {
        constructor(@Named("Wand") @OptionalAll(Wand) _wand: Wand) {}
      }
    }).toThrowErrorMatchingInlineSnapshot(
      `[Error: [di-wise-neo] @Named has no effect on Wizard(parameter #0) when used with @OptionalAll]`,
    );

    expect(() => {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      class Wizard {
        constructor(@OptionalAll(Wand) @Named("Wand") _wand: Wand) {}
      }
    }).toThrowErrorMatchingInlineSnapshot(
      `[Error: [di-wise-neo] @Named has no effect on Wizard(parameter #0) when used with @OptionalAll]`,
    );
  });

  it("should throw when the same name is registered", () => {
    @Scoped("Container")
    @Named("Dumbledore")
    class Wizard {}

    container.register(Wizard);
    expect(() => container.register(Wizard)).toThrowErrorMatchingInlineSnapshot(
      `[Error: [di-wise-neo] token Wizard['Dumbledore'] is already registered]`,
    );
  });

  it("should throw when a reserved token is registered", () => {
    expect(() => container.register(Injector, { useValue: {} as Injector })).toThrowErrorMatchingInlineSnapshot(
      `[Error: [di-wise-neo] token Type<Injector> is reserved and cannot be registered]`,
    );
  });

  it("should throw if existing provider points to unregistered token", () => {
    class Registered {}
    class NotRegistered {}

    container.register(Registered, { useExisting: NotRegistered, name: "Registered" });

    expect(() => container.resolve(Registered)).toThrowErrorMatchingInlineSnapshot(
      `
      [Error: [di-wise-neo] failed to resolve token Registered (alias for NotRegistered)
        [cause] useExisting points to unregistered token NotRegistered]
      `,
    );

    expect(() => container.resolve(Registered, "Unregistered")).toThrowErrorMatchingInlineSnapshot(
      `[Error: [di-wise-neo] unregistered token Registered['Unregistered']]`,
    );

    expect(container.tryResolveAll(Registered)).toEqual([]);

    // It is unclear to me how this should behave.
    // As of now, let's simply document the fact that a resolveAll call
    // to a registered token using an ExistingProvider pointing to a
    // non-registered token will throw an error.
    expect(() => container.resolveAll(Registered)).toThrowErrorMatchingInlineSnapshot(
      `
      [Error: [di-wise-neo] failed to resolve token Registered (alias for NotRegistered)
        [cause] useExisting points to unregistered token NotRegistered]
      `,
    );
  });

  it("should resolve deep aliases", () => {
    class Alias1 {}
    class Alias2 {}
    class Alias3 {}
    class Target {}

    container.register(Target, { useClass: Target, name: "Easy" });
    container.register(Alias1, { useExisting: [Target, "Difficult"] });
    container.register(Alias2, { useExisting: Alias1 });
    container.register(Alias3, { useExisting: Alias2 });

    expect(() => container.resolve(Alias3)).toThrowErrorMatchingInlineSnapshot(
      `
      [Error: [di-wise-neo] failed to resolve token Alias3 (alias for Alias2 → Alias1 → Target['Difficult'])
        [cause] useExisting points to unregistered token Target['Difficult']]
      `,
    );

    container.unregister(Target);
    expect(container.isRegistered(Target)).toBe(false);

    container.register(Target, { useClass: Target, name: "Difficult" });
    expect(container.resolve(Alias3)).toBeInstanceOf(Target);

    // In case the named registration doesn't exist, but resolution is optional,
    // we should simply return undefined
    expect(container.tryResolve(Alias3, "Unregistered")).toBeUndefined();
  });

  it("should throw if circular aliases", () => {
    class Alias1 {}
    class Alias2 {}
    class Alias3 {}

    container.register(Alias1, { useExisting: Alias3 });
    container.register(Alias2, { useExisting: Alias1 });
    container.register(Alias3, { useExisting: Alias2 });

    expect(() => container.resolve(Alias3)).toThrowErrorMatchingInlineSnapshot(
      `[Error: [di-wise-neo] circular alias detected while resolving Alias3 → Alias2 → Alias1 → Alias3]`,
    );
  });

  it("should show where the alias chain starts repeating in the circular alias error", () => {
    const A = createType<string>("A");
    const B = createType<string>("B");
    const V = createType<string>("V");

    container.register(A, { useExisting: B });
    container.register(B, { useExisting: A });
    container.register(V, { useExisting: A });

    expect(() => container.resolve(V)).toThrowErrorMatchingInlineSnapshot(
      `[Error: [di-wise-neo] circular alias detected while resolving Type<V> → Type<A> → Type<B> → Type<A>]`,
    );
  });

  it("should resolve aliases passing through different named registrations of the same token", () => {
    const T = createType<string>("T");
    const U = createType<string>("U");
    const V = createType<string>("V");

    container.register(T, { useValue: "value", name: "y" });
    container.register(U, { useExisting: [T, "y"] });
    container.register(T, { useExisting: U, name: "x" });
    container.register(V, { useExisting: [T, "x"] });

    // V → T['x'] → U → T['y'] is not a cycle, even if T appears twice
    expect(container.resolve(V)).toBe("value");
    expect(container.tryResolve(V)).toBe("value");
  });

  it("should alias another named registration of the same token", () => {
    class DiskStorage {}
    class MemoryStorage {}

    const Storage = createType<object>("Storage");
    container.register(Storage, { useClass: DiskStorage, name: "disk" }, { scope: "Container" });
    container.register(Storage, { useClass: MemoryStorage, name: "memory" }, { scope: "Container" });
    container.register(Storage, { useExisting: [Storage, "memory"], name: "fast" });

    // Make the disk storage the default.
    // It must be the last registration, as an unnamed resolution picks the last one.
    container.register(Storage, { useExisting: [Storage, "disk"] });

    const disk = container.resolve(Storage, "disk");
    const memory = container.resolve(Storage, "memory");
    expect(disk).toBeInstanceOf(DiskStorage);
    expect(memory).toBeInstanceOf(MemoryStorage);
    expect(container.resolve(Storage)).toBe(disk);
    expect(container.resolve(Storage, "fast")).toBe(memory);

    // Each registration provides a value, so the aliases repeat the values of their targets
    expect(container.resolveAll(Storage)).toStrictEqual([disk, memory, memory, disk]);

    // An alias cannot target itself, either by name or by an unnamed target
    expect(() =>
      container.register(Storage, { useExisting: [Storage, "slow"], name: "slow" }),
    ).toThrowErrorMatchingInlineSnapshot(
      `[Error: [di-wise-neo] token Type<Storage>['slow'] cannot alias itself via useExisting]`,
    );

    expect(() => container.register(Storage, { useExisting: Storage, name: "slow" })).toThrowErrorMatchingInlineSnapshot(
      `[Error: [di-wise-neo] token Type<Storage>['slow'] cannot alias itself via useExisting]`,
    );
  });

  it("should throw if aliases between named registrations of the same token are circular", () => {
    const T = createType<string>("T");
    container.register(T, { useExisting: [T, "b"], name: "a" });
    container.register(T, { useExisting: [T, "a"], name: "b" });

    expect(() => container.resolve(T, "a")).toThrowErrorMatchingInlineSnapshot(
      `[Error: [di-wise-neo] circular alias detected while resolving Type<T>['a'] → Type<T>['b'] → Type<T>['a']]`,
    );

    expect(() => container.resolveAll(T)).toThrowErrorMatchingInlineSnapshot(
      `[Error: [di-wise-neo] circular alias detected while resolving Type<T> → Type<T>['b'] → Type<T>['a']]`,
    );
  });

  it("should throw if resolving existing provider with circular dependency", () => {
    const IWand = createType<Wand>("Wand");
    const IWizard = createType<Wizard>("Wizard");

    @Alias(IWand)
    @Scoped("Container")
    class Wand {
      dep = inject(IWizard);
    }

    @Alias(IWizard)
    @Scoped("Container")
    class Wizard {
      dep = inject(IWand);
    }

    const Character = createType<Wizard>("Character");

    container.register(Wand);
    container.register(Wizard);
    container.register(Character, { useExisting: Wizard });

    expect(() => container.resolveAll(Character)).toThrowErrorMatchingInlineSnapshot(
      `
      [Error: [di-wise-neo] failed to resolve token Type<Character> (alias for Wizard)
        [cause] failed to resolve token Type<Wand> (alias for Wand)
        [cause] failed to resolve token Type<Wizard> (alias for Wizard)
        [cause] circular dependency detected while resolving Type<Character> → Type<Wand> → Type<Wizard>]
      `,
    );
  });

  it("should resolve class providers", () => {
    class WizardImpl {}
    const Wizard = createType<WizardImpl>("Wizard");

    container.register(Wizard, { useClass: WizardImpl });
    expect(container.resolve(Wizard)).toBeInstanceOf(WizardImpl);
  });

  it("should resolve factory providers", () => {
    class WizardImpl {}
    const Wizard = createType<WizardImpl>("Wizard");

    container.register(Wizard, { useFactory: () => new WizardImpl() });
    expect(container.resolve(Wizard)).toBeInstanceOf(WizardImpl);
  });

  it("should resolve value providers", () => {
    const Env = createType<string>("Env");

    container.register(Env, { useValue: "development" });
    expect(container.resolve(Env)).toBe("development");
  });

  it("should switch context", () => {
    const child = container.createChild();

    container.resolve(
      build(() => {
        const context = useInjectionContext()!;

        child.resolve(
          build(() => {
            const innerContext = useInjectionContext()!;
            expect(innerContext).not.toBe(context);
            expect(innerContext.container).toBe(child);
            expect(innerContext.resolution).not.toBe(context.resolution);
          }),
        );
      }),
    );
  });

  it("should throw if detected circular dependency", () => {
    class Wand {
      owner = inject(Wizard);
    }

    class Wizard {
      wands!: Wand[];

      setWand(@InjectAll(Wand) wands: Wand[]): Wand[] {
        this.wands = wands;
        return this.wands;
      }
    }

    container.register(Wand);
    container.register(Wizard);

    expect(() => container.resolve(Wizard)).toThrowErrorMatchingInlineSnapshot(
      `
      [Error: [di-wise-neo] failed to resolve token Wizard
        [cause] failed to resolve dependency for Wizard.setWand(parameter #0: Wand)
        [cause] failed to resolve token Wand
        [cause] failed to resolve token Wizard
        [cause] circular dependency detected while resolving Wizard → Wand → Wizard]
      `,
    );
  });

  it("should resolve resolution scoped providers", () => {
    @ResolutionScoped
    class Decoration {}

    class Wand {
      decoration = inject(Decoration);
    }

    class Wizard {
      wand = inject(Wand);
      decoration = inject(Decoration);
    }

    container.register(Decoration);
    container.register(Wand);
    container.register(Wizard);

    const wizard = container.resolve(Wizard);
    expect(wizard.wand.decoration).toBe(wizard.decoration);
  });

  it("should notify container hooks with container-scoped tokens", () => {
    @Scoped("Container")
    class Wand {
      isDisposed?: boolean;

      dispose(): void {
        this.isDisposed = true;
      }
    }

    const onProvide = vi.fn(() => {});
    const onDispose = vi.fn(() => {});

    const container = createContainer();
    const hook: ContainerHook = {
      onProvide: onProvide,
      onDispose: onDispose,
    };

    container.addHook(hook);
    container.register(Wand);

    // Verify onProvide is called when we resolve Wand, and onDispose is not called
    let wandInstance = container.resolve(Wand);
    expect(wandInstance).toBeInstanceOf(Wand);
    expect(onProvide).toHaveBeenCalledExactlyOnceWith(wandInstance, "Container");
    expect(onDispose).not.toHaveBeenCalled();

    onProvide.mockClear();
    onDispose.mockClear();

    // Verify the hook is actually removed and not called anymore
    container.removeHook(hook);
    wandInstance = container.resolve(Wand);
    expect(wandInstance).toBeInstanceOf(Wand);
    expect(onProvide).not.toHaveBeenCalled();
    expect(onDispose).not.toHaveBeenCalled();

    onProvide.mockClear();
    onDispose.mockClear();

    // Add back the hook and verify onDispose is called when we dispose the container
    container.addHook(hook);
    void container.dispose();
    expect(wandInstance.isDisposed).toBeTruthy();
    expect(onProvide).not.toHaveBeenCalled();
    expect(onDispose).toHaveBeenCalledExactlyOnceWith([wandInstance]);
  });

  it("should notify container hooks with transient-scoped tokens", () => {
    const onProvide = vi.fn(() => {});
    const onDispose = vi.fn(() => {});

    const container = createContainer();
    container.addHook({
      onProvide: onProvide,
      onDispose: onDispose,
    });

    const Env = createType<string>("Env");
    container.register(Env, { useFactory: () => "Production" });

    expect(container.resolve(Env)).toBe("Production");
    expect(onProvide).toHaveBeenCalledExactlyOnceWith("Production", "Transient");
    expect(onDispose).not.toHaveBeenCalled();

    onProvide.mockClear();
    onDispose.mockClear();

    // Verify we get notified on every resolution
    expect(container.resolve(Env)).toBe("Production");
    expect(onProvide).toHaveBeenCalledExactlyOnceWith("Production", "Transient");
    expect(onDispose).not.toHaveBeenCalled();

    onProvide.mockClear();
    onDispose.mockClear();

    void container.dispose();
    expect(onProvide).not.toHaveBeenCalled();
    expect(onDispose).toHaveBeenCalledExactlyOnceWith([]);
  });

  it.each(["Container", "Resolution"] as const)(
    "should return %s-scoped values cached during the ongoing resolution to onProvide hooks",
    (scope) => {
      const container = createContainer({ defaultScope: scope });

      class Config {}
      class ConfigValidator {
        readonly config = inject(Config);
      }

      let hookConfig: Config | undefined;
      let validator: ConfigValidator | undefined;

      container.register(Config);
      container.register(ConfigValidator);
      container.addHook({
        // Config is cached but still being resolved when the hook runs,
        // so this must not be reported as a circular dependency
        onProvide: (value) => {
          if (value instanceof Config) {
            hookConfig = container.resolve(Config);
            validator = container.resolve(ConfigValidator);
          }
        },
      });

      const config = container.resolve(Config);
      expect(hookConfig).toBe(config);
      expect(validator?.config).toBe(config);
    },
  );

  it("should throw if onProvide hooks resolve a token that depends on the Transient value being provided", () => {
    const container = createContainer({ defaultScope: "Transient" });

    class Config {}
    class ConfigValidator {
      readonly config = inject(Config);
    }

    container.register(Config);
    container.register(ConfigValidator);
    container.addHook({
      // Transient values are never cached, so Config would have to be constructed again
      onProvide: (value) => {
        if (value instanceof Config) {
          container.resolve(ConfigValidator);
        }
      },
    });

    expect(() => container.resolve(Config)).toThrowErrorMatchingInlineSnapshot(`
      [Error: [di-wise-neo] failed to resolve token Config
        [cause] failed to resolve token ConfigValidator
        [cause] failed to resolve token Config
        [cause] circular dependency detected while resolving Config → ConfigValidator → Config]
    `);
  });

  it("should copy container hooks from parent container", () => {
    const onProvide = vi.fn(() => {});
    const onDispose = vi.fn(() => {});

    const container = createContainer();
    container.addHook({
      onProvide: onProvide,
      onDispose: onDispose,
    });

    const Env = createType<string>("Env");
    container.register(Env, { useFactory: () => "Production" });

    expect(container.resolve(Env)).toBe("Production");
    expect(onProvide).toHaveBeenCalledExactlyOnceWith("Production", "Transient");

    onProvide.mockClear();

    const childContainer = container.createChild();
    expect(childContainer.resolve(Env)).toBe("Production");
    expect(onProvide).toHaveBeenCalledExactlyOnceWith("Production", "Transient");

    onProvide.mockClear();

    const childContainerNoHooks = container.createChild({ copyHooks: false });
    expect(childContainerNoHooks.resolve(Env)).toBe("Production");
    expect(onProvide).not.toHaveBeenCalled();

    void container.dispose();
    expect(onDispose).toHaveBeenCalledTimes(2);
  });

  it("should support static properties in decorated classes", () => {
    const Name = createType<string>("Name", { useValue: "Dumbledore" });

    @Scoped("Container")
    class Wizard {
      static readonly tag = "Wizard";

      constructor(readonly name: string = inject(Name)) {}
    }

    container.register(Name);
    container.register(Wizard);

    const wizard = container.resolve(Wizard);
    expect(wizard.name).toBe("Dumbledore");
    expect(Wizard.tag).toBe("Wizard");
  });

  it("should instantiate the transformed class registered via setClassIdentityMapping", () => {
    const Name = createType<string>("Name");

    // Simulates a third-party class decorator that replaces the class with an extender
    function Decorate<T extends new (...args: any[]) => object>(Class: T): T {
      const Extended = class extends Class {
        decorated = true;
      };

      setClassIdentityMapping(Extended, Class);
      return Extended;
    }

    // The method parameter decorator creates the metadata for the original class
    // before the class decorator registers the identity mapping
    @Decorate
    class Wizard {
      decorated = false;
      name?: string;

      setName(@Inject(Name) name: string): void {
        this.name = name;
      }
    }

    container.register(Name, { useValue: "Harry" });
    container.register(Wizard);

    const wizard = container.resolve(Wizard);
    expect(wizard.decorated).toBe(true);
    expect(wizard.name).toBe("Harry");
  });

  it("should dispose itself and its registrations", () => {
    @Scoped("Container")
    class Wand {
      calls = 0;

      dispose(): void {
        this.calls++;
      }
    }

    @Scoped("Container")
    class Wizard {
      calls = 0;
      wand = inject(Wand);

      dispose(): void {
        this.calls++;
      }
    }

    let container = createContainer();
    const wizardToken = createType<Wizard>("SecondaryWizard");
    container.register(wizardToken, { useFactory: () => inject(Wizard) }, { scope: "Container" });
    container.register(Wizard);
    container.register(Wand);

    let value = new Wand();
    const valueToken = createType<Wand>("ValueWand");
    container.register(valueToken, { useValue: value });

    const wizardInstance = container.resolve(Wizard);
    expect(wizardInstance).toBeInstanceOf(Wizard);
    expect(wizardInstance.wand).toBeInstanceOf(Wand);
    expect(wizardInstance).toBe(container.resolve(wizardToken));

    const child = container.createChild();
    child.register(Wand);

    void container.dispose();

    expect(container.isDisposed).toBe(true);
    expect(child.isDisposed).toBe(true);
    expect(() => container.resolve(Wand)).toThrowErrorMatchingInlineSnapshot(`[Error: [di-wise-neo] container is disposed]`);
    expect(() => child.resolve(Wand)).toThrowErrorMatchingInlineSnapshot(`[Error: [di-wise-neo] container is disposed]`);

    expect(wizardInstance.calls).toBe(1);
    expect(wizardInstance.wand.calls).toBe(1);

    // Values provided via ValueProvider are not disposed by the container by default.
    // We must set ContainerOptions.disposeUnmanaged to true for this to take effect.
    expect(value.calls).toBe(0);

    value = new Wand();
    container = createContainer({ disposeUnmanaged: true });
    container.register(valueToken, { useValue: value });
    void container.dispose();

    expect(value.calls).toBe(1);

    // We can call dispose as many times as we want
    void container.dispose();
    void container.dispose();
  });
  it("should collect synchronous and asynchronous dispose results", async () => {
    @Scoped("Container")
    class SyncThrowing {
      dispose(): void {
        throw new Error("sync dispose failure");
      }
    }

    @Scoped("Container")
    class AsyncDisposable {
      disposed = false;

      async dispose(): Promise<void> {
        await Promise.resolve();
        this.disposed = true;
      }
    }

    const container = createContainer();
    container.register(SyncThrowing);
    container.register(AsyncDisposable);
    container.resolve(SyncThrowing);
    const asyncDisposable = container.resolve(AsyncDisposable);

    // A synchronous throw must not prevent other values from being disposed,
    // and must be surfaced as a rejected promise instead
    const results = await Promise.allSettled(container.dispose());
    expect(results).toEqual([
      { status: "rejected", reason: new Error("sync dispose failure") },
      { status: "fulfilled", value: undefined },
    ]);

    expect(asyncDisposable.disposed).toBe(true);
  });
});
