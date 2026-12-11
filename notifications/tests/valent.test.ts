import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { valentCloseArgs } from "../src/valent";

describe("valentCloseArgs", () => {
  it("activates notification.close on the paired device", () => {
    assert.deepEqual(valentCloseArgs("abc", "0|com.whatsapp|5"), [
      "--user",
      "call",
      "ca.andyholmes.Valent",
      "/ca/andyholmes/Valent/Device/abc",
      "org.gtk.Actions",
      "Activate",
      "sava{sv}",
      "notification.close",
      "1",
      "s",
      "0|com.whatsapp|5",
      "0",
    ]);
  });
});