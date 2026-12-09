import { describe, expect, it } from "vitest";

import { createContainer, createType } from "..";
import { getTypeName } from "../utils/typeName";

describe("Type", () => {
  it("should create a unique token", () => {
    expect(createType("foo")).not.toBe(createType("foo"));
  });

  it("should have debugName", () => {
    const type = createType("baz");
    expect(type.name).toBe("Type<baz>");
    expect(type.debugName).toBe("baz");
  });

  it("should have toString", () => {
    expect(String(createType("foo"))).toBe("Type<foo>");
    expect(createType("bar").toString()).toBe("Type<bar>");
    expect(createType("baz", { useValue: "bar" }).toString()).toBe("Type<baz>");
  });

  it("should not mistake a class with a static __type for a type token", () => {
    class Wizard {
      static __type = undefined;
    }

    const container = createContainer();
    container.register(Wizard);
    expect(container.resolve(Wizard)).toBeInstanceOf(Wizard);
  });

  it("should have the correct string representation", () => {
    expect(getTypeName(null)).toBe("null");
    expect(getTypeName(undefined)).toBe("undefined");
    expect(getTypeName("myString")).toBe('"myString"');
    expect(getTypeName(function MyFunction() {})).toBe("typeof MyFunction");
    expect(getTypeName(() => {})).toBe("Function");

    class MyClass {}
    expect(getTypeName(new MyClass())).toBe("MyClass");

    // Objects without a named constructor (other than Object) fall back to typeof
    expect(getTypeName({})).toBe("object");
    expect(getTypeName(Object.create(null))).toBe("object");
    expect(getTypeName(new (class {})())).toBe("object");
    expect(getTypeName(Object.create({ constructor: 1 }))).toBe("object");
  });
});
