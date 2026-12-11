import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyArrival } from "../src/deliver";
import type { StoredNote } from "../src/store";

const base = {
  items: [] as StoredNote[],
  seen: {},
  mutedKeys: [] as string[],
  cooldownMs: 1_000,
};

describe("applyArrival", () => {
  it("shows the first notification and closes the repeat", () => {
    const first = applyArrival(base, {
      id: 4,
      app: "Valent",
      summary: "Messages",
      body: "seen",
      at: 10_000,
      valent: true,
      deviceId: "abc",
      phoneId: "n1",
    });
    assert.equal(first.delivery, "show");
    assert.equal(first.close, false);
    assert.equal(first.state.items.length, 1);
    assert.equal(first.state.items[0]?.phoneId, "n1");

    const again = applyArrival(first.state, {
      id: 9,
      app: "Valent",
      summary: "Messages",
      body: "seen",
      at: 10_400,
      valent: true,
      phoneId: "n1",
    });
    assert.equal(again.delivery, "cooldown");
    assert.equal(again.close, true);
    assert.equal(again.state.items.length, 1);
    assert.equal(again.state.items[0]?.id, 9);
    assert.equal(again.state.items[0]?.repeats, 1);
  });

  it("does not add a row for a muted notification that is not already listed", () => {
    const key = "valent\nmessages\nseen";
    const muted = applyArrival(
      { ...base, mutedKeys: [key] },
      {
        id: 3,
        app: "Valent",
        summary: "Messages",
        body: "seen",
        at: 1,
        valent: true,
      },
    );
    assert.equal(muted.delivery, "muted");
    assert.equal(muted.close, true);
    assert.equal(muted.state.items.length, 0);
  });
});
