import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  backendLabel,
  describeProfile,
  parsePpdGet,
  parsePpdList,
} from "../src/profiles";

describe("power-profiles-daemon output", () => {
  it("reads the active profile from get", () => {
    assert.equal(parsePpdGet("performance\n"), "performance");
    assert.equal(parsePpdGet("  power-saver\n"), "power-saver");
    assert.equal(parsePpdGet(""), null);
  });

  it("reads the starred profile from list", () => {
    const stdout = `  performance:
    CpuDriver: amd_pstate

* balanced:
    CpuDriver: amd_pstate

  power-saver:
`;
    assert.equal(parsePpdList(stdout), "balanced");
    assert.equal(parsePpdList("performance:\n"), null);
  });
});

describe("profile copy", () => {
  it("names the backend the machine is actually using", () => {
    assert.equal(backendLabel("ppd"), "power-profiles-daemon");
    assert.equal(backendLabel("tlp"), "TLP");
    assert.match(describeProfile("performance", "ppd"), /powerprofilesctl/);
    assert.match(describeProfile("performance", "tlp"), /tlp/i);
  });
});
