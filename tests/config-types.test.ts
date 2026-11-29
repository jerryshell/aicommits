import { describe, expect, test } from "bun:test";
import { withDescription } from "../src/utils/config-types.js";

describe("--description type mapping", () => {
  test("adds a body to plain and conventional formats", () => {
    expect(withDescription("plain", true)).toBe("subject+body");
    expect(withDescription("conventional", true)).toBe("conventional+body");
  });

  test("keeps existing body formats", () => {
    expect(withDescription("conventional+body", true)).toBe("conventional+body");
    expect(withDescription("subject+body", true)).toBe("subject+body");
  });

  test("does nothing when description is not requested", () => {
    expect(withDescription("conventional", false)).toBe("conventional");
    expect(withDescription("plain", false)).toBe("plain");
  });
});
