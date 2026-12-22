import { describe, expect, it } from "vitest";
import { isNewerVersion } from "../src/main/version";

describe("isNewerVersion", () => {
  it.each([
    ["v0.2.0", "0.1.9", true],
    ["v0.1.10", "0.1.9", true],
    ["v1.0.0", "0.9.9", true],
    ["v0.1.1", "0.1.1", false],
    ["v0.1.9", "0.2.0", false],
    ["v0.2.0-beta.1", "0.1.0", false],
    ["latest", "0.1.0", false],
  ])("%s over %s is %s", (candidate, current, expected) => {
    expect(isNewerVersion(candidate, current)).toBe(expected);
  });
});
