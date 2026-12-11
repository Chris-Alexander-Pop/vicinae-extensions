import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  decideDelivery,
  isValentNotification,
  notificationKey,
  parseCooldownMinutes,
  parseValentRef,
  pruneSeen,
} from "../src/cooldown";

describe("parseCooldownMinutes", () => {
  it("defaults and clamps", () => {
    assert.equal(parseCooldownMinutes(undefined), 30);
    assert.equal(parseCooldownMinutes(""), 30);
    assert.equal(parseCooldownMinutes("nope"), 30);
    assert.equal(parseCooldownMinutes("0"), 0);
    assert.equal(parseCooldownMinutes("15"), 15);
    assert.equal(parseCooldownMinutes("99999"), 24 * 60);
  });
});

describe("notification identity", () => {
  it("folds case and whitespace", () => {
    assert.equal(
      notificationKey(" Valent ", "Hello", "there  now"),
      notificationKey("valent", "hello", "there now"),
    );
  });

  it("recognizes Valent by desktop entry or app name", () => {
    assert.equal(isValentNotification("Messages", "ca.andyholmes.Valent"), true);
    assert.equal(isValentNotification("Valent", undefined), true);
    assert.equal(isValentNotification("Slack", "slack"), false);
  });

  it("pulls the phone id out of a Valent action", () => {
    const ref = parseValentRef([
      "app.device(('bc030ecbedde48e28b1cf1a83f7ae69d', 'notification.action', <[('0|com.whatsapp|5', 'Mark as read')]>))",
    ]);
    assert.equal(ref.deviceId, "bc030ecbedde48e28b1cf1a83f7ae69d");
    assert.equal(ref.phoneId, "0|com.whatsapp|5");
  });

  it("pulls the phone id out of a reply payload", () => {
    const ref = parseValentRef([
      "app.device(('bc030ecbedde48e28b1cf1a83f7ae69d', 'notification.reply', <('reply', '', <{'id': <'seen-1'>}>)>))",
    ]);
    assert.equal(ref.phoneId, "seen-1");
  });
});

describe("decideDelivery", () => {
  it("shows the first copy and cools the repeat", () => {
    assert.equal(
      decideDelivery({ now: 1_000, cooldownMs: 500, muted: false }),
      "show",
    );
    assert.equal(
      decideDelivery({ now: 1_200, cooldownMs: 500, seenAt: 1_000, muted: false }),
      "cooldown",
    );
    assert.equal(
      decideDelivery({ now: 1_600, cooldownMs: 500, seenAt: 1_000, muted: false }),
      "show",
    );
  });

  it("mute wins over the cooldown", () => {
    assert.equal(
      decideDelivery({ now: 5_000, cooldownMs: 0, muted: true }),
      "muted",
    );
  });

  it("drops stale seen keys", () => {
    assert.deepEqual(pruneSeen({ a: 0, b: 900 }, 1_000, 200), { b: 900 });
  });
});
