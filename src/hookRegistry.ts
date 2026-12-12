import type { ContainerHook } from "./container";

// @internal
export class HookRegistry {
  private readonly myHooks: Set<ContainerHook>;

  constructor(parent?: HookRegistry) {
    this.myHooks = new Set(parent?.myHooks);
  }

  get(): Set<ContainerHook> {
    return this.myHooks;
  }

  add(hook: ContainerHook): void {
    this.myHooks.add(hook);
  }

  delete(hook: ContainerHook): void {
    this.myHooks.delete(hook);
  }

  clear(): void {
    this.myHooks.clear();
  }
}
