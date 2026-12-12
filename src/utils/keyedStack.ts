import { check } from "../errors";

// @internal
export class KeyedStack<K extends object, V extends object> {
  private readonly myEntries: { key: K; value: V }[] = [];
  private readonly myValues = new WeakMap<K, V>();

  get(key: K): V | undefined {
    return this.myValues.get(key);
  }

  peek(): V | undefined {
    return this.myEntries.at(-1)?.value;
  }

  push(key: K, value: V): void {
    check(!this.myValues.has(key), "internal: invariant violation");
    this.myValues.set(key, value);
    this.myEntries.push({ key, value });
  }

  pop(): V {
    const entry = this.myEntries.pop();
    check(entry, "internal: invariant violation");
    this.myValues.delete(entry.key);
    return entry.value;
  }
}
