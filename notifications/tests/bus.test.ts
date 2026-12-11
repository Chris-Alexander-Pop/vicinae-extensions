import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createBusParser } from "../src/bus";

const SAMPLE = `‣ Type=method_call  Endian=l  Flags=0  Version=1 Cookie=3  Timestamp="Thu 2026-12-03 21:33:35.811362 UTC"
  Sender=:1.88855  Destination=org.freedesktop.Notifications  Path=/org/freedesktop/Notifications  Interface=org.freedesktop.Notifications  Member=Notify
  UniqueName=:1.88855
  MESSAGE "susssasa{sv}i" {
          STRING "SampleApp";
          UINT32 0;
          STRING "";
          STRING "Hello";
          STRING "body text";
          ARRAY "s" {
                  STRING "app.device(('bc030ecbedde48e28b1cf1a83f7ae69d', 'notification.action', <[('0|com.whatsapp|5', 'Mark as read')]>))";
                  STRING "Mark as read";
          };
          ARRAY "{sv}" {
                  DICT_ENTRY "sv" {
                          STRING "urgency";
                          VARIANT "y" {
                                  BYTE 1;
                          };
                  };
                  DICT_ENTRY "sv" {
                          STRING "desktop-entry";
                          VARIANT "s" {
                                  STRING "ca.andyholmes.Valent";
                          };
                  };
          };
          INT32 1000;
  };

‣ Type=signal  Endian=l  Flags=1  Version=1 Cookie=230  Timestamp="Thu 2026-12-03 21:33:35.814806 UTC"
  Sender=:1.114  Path=/org/erikreider/swaync/cc  Interface=org.erikreider.swaync.cc  Member=SubscribeV2
  UniqueName=:1.114
  MESSAGE "ubbb" {
          UINT32 3;
          BOOLEAN false;
          BOOLEAN false;
          BOOLEAN false;
  };

‣ Type=method_return  Endian=l  Flags=1  Version=1 Cookie=231  ReplyCookie=3  Timestamp="Thu 2026-12-03 21:33:35.814818 UTC"
  Sender=:1.114  Destination=:1.88855
  UniqueName=:1.114
  MESSAGE "u" {
          UINT32 26;
  };
`;

describe("createBusParser", () => {
  it("pairs a Notify call with the id from its reply", () => {
    const parser = createBusParser();
    const events = parser.push(SAMPLE);
    const notify = events.find((event) => event.kind === "notify");
    const created = events.find((event) => event.kind === "created");
    assert.equal(notify?.kind, "notify");
    if (notify?.kind !== "notify") return;
    assert.equal(notify.call.cookie, 3);
    assert.equal(notify.call.app, "SampleApp");
    assert.equal(notify.call.summary, "Hello");
    assert.equal(notify.call.body, "body text");
    assert.equal(notify.call.desktopEntry, "ca.andyholmes.Valent");
    assert.equal(notify.call.urgency, 1);
    assert.equal(notify.call.actions.length, 2);
    assert.match(notify.call.actions[0] ?? "", /notification\.action/);
    assert.equal(created?.kind, "created");
    if (created?.kind !== "created") return;
    assert.equal(created.created.replyCookie, 3);
    assert.equal(created.created.id, 26);
  });

  it("keeps a partial chunk until the message closes", () => {
    const parser = createBusParser();
    const split = SAMPLE.indexOf("STRING \"Hello\"");
    assert.equal(parser.push(SAMPLE.slice(0, split)).length, 0);
    const events = parser.push(SAMPLE.slice(split));
    assert.equal(events.filter((event) => event.kind === "notify").length, 1);
  });
});
