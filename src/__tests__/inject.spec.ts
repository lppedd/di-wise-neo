// noinspection JSUnusedGlobalSymbols
/* eslint-disable no-use-before-define */

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  assertInjectionContext,
  AutoRegister,
  build,
  ContainerScoped,
  createContainer,
  createType,
  Inject,
  inject,
  injectAll,
  injectBy,
  Injector,
  Optional,
  optional,
  optionalBy,
  Scoped,
} from "..";
import { useInjectionContext } from "../injectionContext";

describe("inject", () => {
  const container = createContainer();

  afterEach(() => {
    container.resetRegistry();
  });

  it("should error if outside context", () => {
    vi.useFakeTimers();

    class Wand {}

    expect(() => {
      class Wizard {
        constructor() {
          setTimeout(() => inject(Wand));
        }
      }

      container.register(Wizard).resolve(Wizard);
      vi.runAllTimers();
    }).toThrowErrorMatchingInlineSnapshot(`[Error: [di-wise-neo] inject() can only be invoked within an injection context]`);

    expect(() => {
      class Wizard {
        constructor() {
          setTimeout(() => injectBy(this, Wand));
        }
      }

      container.register(Wizard).resolve(Wizard);
      vi.runAllTimers();
    }).toThrowErrorMatchingInlineSnapshot(`[Error: [di-wise-neo] injectBy() can only be invoked within an injection context]`);

    expect(() => {
      class Wizard {
        constructor() {
          setTimeout(() => injectAll(Wand));
        }
      }

      container.register(Wizard).resolve(Wizard);
      vi.runAllTimers();
    }).toThrowErrorMatchingInlineSnapshot(`[Error: [di-wise-neo] injectAll() can only be invoked within an injection context]`);

    expect(() => {
      const myFun = (): void => assertInjectionContext(myFun);
      myFun();
    }).toThrowErrorMatchingInlineSnapshot(`[Error: [di-wise-neo] myFun() can only be invoked within an injection context]`);

    expect(() => assertInjectionContext(function () {})).toThrowErrorMatchingInlineSnapshot(
      `[Error: [di-wise-neo] <unnamed>() can only be invoked within an injection context]`,
    );

    expect(() => assertInjectionContext("myString")).toThrowErrorMatchingInlineSnapshot(
      `[Error: [di-wise-neo] myString can only be invoked within an injection context]`,
    );

    expect(() => {
      const injector = container.resolve(Injector);
      injector.runInContext(() => assertInjectionContext("arrow function"));
    }).not.toThrow();

    vi.restoreAllMocks();
  });

  it("should handle circular dependencies with injectBy and @Inject", () => {
    class Wand {
      owner = inject(Wizard);
    }

    class Wizard {
      wand1 = injectBy(this, Wand);
      wand2!: Wand;

      setWand(@Inject(Wand) wand: Wand): void {
        this.wand2 = wand;
      }
    }

    container.register(Wand);
    container.register(Wizard);

    const wizard = container.resolve(Wizard);
    expect(wizard.wand1.owner).toBe(wizard);
    expect(wizard.wand2.owner).toBe(wizard);
  });

  it("should handle circular dependencies with optionalBy and @Optional", () => {
    class Wand {
      owner = optional(Wizard);
    }

    class Wizard {
      wand1 = optionalBy(this, Wand);
      wand2: Wand | undefined;

      setWand(@Optional(Wand) wand?: Wand): void {
        this.wand2 = wand;
      }
    }

    container.register(Wand);
    container.register(Wizard);

    const wizard = container.resolve(Wizard);
    expect(wizard.wand1?.owner).toBe(wizard);
    expect(wizard.wand2?.owner).toBe(wizard);
  });

  it("should handle injectBy and optionalBy calls nested within the same frame", () => {
    class Wand {
      owner = inject(Wizard);
    }

    class Staff {
      owner = inject(Wizard);
    }

    class Wizard {
      // build does not push a frame, so the inner calls run in the frame of Wizard
      wand: Wand = injectBy(
        this,
        build(() => injectBy(this, Wand)),
      );
      staff: Staff | undefined = optionalBy(
        this,
        build(() => optionalBy(this, Staff)),
      );
    }

    container.register(Wand);
    container.register(Staff);
    container.register(Wizard);

    const wizard = container.resolve(Wizard);
    expect(wizard.wand.owner).toBe(wizard);
    expect(wizard.staff?.owner).toBe(wizard);
  });

  it("should fallback to inject if no dependent", () => {
    @AutoRegister
    class Wand {
      owner = inject(Wizard);
    }

    @AutoRegister
    class Wizard {
      wand = injectBy(this, Wand);
    }

    expect(() => container.resolve(build(() => new Wizard()))).toThrowErrorMatchingInlineSnapshot(
      `
      [Error: [di-wise-neo] failed to resolve token Type<Build<Function>>
        [cause] failed to resolve token Wand
        [cause] failed to resolve token Wizard
        [cause] failed to resolve token Wand
        [cause] circular dependency detected while resolving Type<Build<Function>> → Wand → Wizard → Wand]
      `,
    );
  });

  it("should fallback to optional if no dependent", () => {
    class Wand {
      owner = optional(Wizard);
    }

    class Wizard {
      wand = optionalBy(this, Wand);
    }

    container.register(Wand);
    container.register(Wizard);

    expect(() => container.resolve(build(() => new Wizard()))).toThrowErrorMatchingInlineSnapshot(
      `
      [Error: [di-wise-neo] failed to resolve token Type<Build<Function>>
        [cause] failed to resolve token Wand
        [cause] failed to resolve token Wizard
        [cause] failed to resolve token Wand
        [cause] circular dependency detected while resolving Type<Build<Function>> → Wand → Wizard → Wand]
      `,
    );
  });

  describe("Injector", () => {
    it("should inject injector", () => {
      class Wizard {
        injector = inject(Injector);
      }

      class Wand {
        name = "Elder Wand";
      }

      container.register(Wizard);
      container.register(Wand);

      const wizard = container.resolve(Wizard);
      expect(wizard.injector.inject(Wand)).toBeInstanceOf(Wand);
      expect(wizard.injector.injectAll(Wand)).toEqual([new Wand()]);
    });

    it("should use current context", () => {
      class Wizard {
        injector = inject(Injector);
        context = inject(build(useInjectionContext));

        constructor() {
          this.injector.inject(
            build(() => {
              expect(useInjectionContext()).toBe(this.context);
            }),
          );
        }
      }

      container.register(Wizard).resolve(Wizard);
    });

    it("should resolve from its own container during another container's resolution", () => {
      const Env = createType<string>("Env");

      class Wizard {
        injector = inject(Injector);
      }

      container.register(Env, { useValue: "parent" });
      container.register(Wizard);
      const wizard = container.resolve(Wizard);

      class Probe {
        // Injected through the injector, so it should come from the Wizard's container
        injectorEnv = wizard.injector.inject(Env);

        // Injected directly, so it should come from the container resolving Probe
        ownEnv = inject(Env);
      }

      // Resolve Probe from a child container with its own Env
      const childContainer = container.createChild();
      childContainer.register(Env, { useValue: "child" });
      childContainer.register(Probe);

      const childProbe = childContainer.resolve(Probe);
      expect(childProbe.injectorEnv).toBe("parent");
      expect(childProbe.ownEnv).toBe("child");

      // Resolve Probe from an unrelated container with its own Env
      const otherContainer = createContainer();
      otherContainer.register(Env, { useValue: "other" });
      otherContainer.register(Probe);

      const otherProbe = otherContainer.resolve(Probe);
      expect(otherProbe.injectorEnv).toBe("parent");
      expect(otherProbe.ownEnv).toBe("other");
    });

    it("should join an ongoing resolution of its own container", () => {
      @AutoRegister
      @Scoped("Resolution")
      class Realm {}

      class Wizard {
        injector = inject(Injector);
      }

      class Probe {
        realm = inject(Realm);
        injectorRealm = wizard.injector.inject(Realm);
      }

      container.register(Wizard);
      container.register(Probe);

      // The injector was created while resolving Wizard, but is used while resolving Probe,
      // so it must share the Probe resolution's Resolution-scoped values
      const wizard = container.resolve(Wizard);
      const probe = container.resolve(Probe);
      expect(probe.injectorRealm).toBe(probe.realm);
    });

    it("should start a new resolution when used outside of an ongoing one", () => {
      const container = createContainer({
        autoRegister: true,
      });

      @Scoped("Resolution")
      class Realm {}

      @Scoped("Container")
      class Wand {
        realm = inject(Realm);
        owner = inject(Wizard);
      }

      @Scoped("Container")
      class Wizard {
        realm = inject(Realm);
        injector = injectBy(this, Injector);
      }

      const wizard = container.resolve(Wizard);
      const injector = wizard.injector;

      // The Wizard resolution has finished, so the injector starts a new one
      const wand = injector.inject(Wand);
      expect(wand.owner).toBe(wizard);
      expect(wand.realm).not.toBe(wizard.realm);
      expect(container.getCached(Wand)).toBe(wand);

      // Each call starts its own resolution
      expect(injector.inject(Realm)).not.toBe(wizard.realm);
      expect(injector.inject(Realm)).not.toBe(injector.inject(Realm));
      expect(container.resolve(Realm)).not.toBe(container.resolve(Realm));

      // Injections within the same runInContext call share a single resolution
      const [realm1, realm2] = injector.runInContext(() => [inject(Realm), inject(Realm)]);
      expect(realm1).toBe(realm2);
      expect(realm1).not.toBe(wizard.realm);
    });

    it("should support runInContext", () => {
      @AutoRegister
      @Scoped("Container")
      class Wizard {}

      const injector = container.resolve(Injector);
      const wizard = injector.runInContext(() => optional(Wizard));
      expect(wizard).not.toBeUndefined();
      expect(wizard).toBe(container.resolve(Wizard));
    });

    it("should not throw on optional resolution", () => {
      @ContainerScoped
      class Wand {}

      const injector = container.resolve(Injector);
      expect(() => injector.inject(Wand)).toThrow();
      expect(() => injector.injectAll(Wand)).toThrow();

      expect(injector.optional(Wand)).toBeUndefined();
      expect(injector.optionalAll(Wand)).toEqual([]);

      container.register(Wand);

      const wand = injector.optional(Wand);
      expect(wand).toBeInstanceOf(Wand);
      expect(injector.optionalAll(Wand)).toStrictEqual([wand]);
    });

    it("should not throw a circular dependency error", () => {
      class Wizard {
        injector = inject(Injector);

        getWand(): Wand {
          return this.injector.inject(Wand);
        }
      }

      @Scoped("Container")
      class Wand {
        wizard = inject(Wizard);
      }

      container.register(Wizard);
      container.register(Wand);

      const wizard = container.resolve(Wizard);
      const wand = wizard.getWand();
      expect(wand.wizard).toBeInstanceOf(Wizard);
    });
  });
});
