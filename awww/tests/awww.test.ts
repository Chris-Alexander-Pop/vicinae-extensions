import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  activeImagePaths,
  isImagePath,
  normalizeResize,
  normalizeTransition,
  parseQueryJson,
  parseWallpaperDirs,
  pickRandom,
  prefBool,
} from "../src/awww";

describe("parseQueryJson", () => {
  it("parses image and color displays across namespaces", () => {
    const outs = parseQueryJson(
      JSON.stringify({
        "": [
          {
            name: "eDP-1",
            width: 1920,
            height: 1200,
            scale: 1.5,
            displaying: { image: "/tmp/a.png" },
          },
          {
            name: "HDMI-A-1",
            width: 2560,
            height: 1440,
            scale: 1,
            displaying: { color: "#0" },
          },
        ],
        custom: [
          {
            name: "WL-1",
            width: 800,
            height: 600,
            scale: 1,
            displaying: {},
          },
        ],
      }),
    );

    assert.equal(outs.length, 3);
    assert.equal(outs[0].name, "eDP-1");
    assert.equal(outs[0].displaying.kind, "image");
    if (outs[0].displaying.kind === "image") {
      assert.equal(outs[0].displaying.path, "/tmp/a.png");
    }
    assert.equal(outs[1].displaying.kind, "color");
    assert.equal(outs[2].namespace, "custom");
    assert.equal(outs[2].displaying.kind, "unknown");
  });

  it("returns empty for non-object JSON", () => {
    assert.deepEqual(parseQueryJson("[]"), []);
  });
});

describe("prefs helpers", () => {
  it("parses wallpaper dirs with ~ and separators", () => {
    const dirs = parseWallpaperDirs("~/Pictures/Wallpapers, /tmp/walls;~/Pix");
    assert.ok(dirs[0].endsWith("/Pictures/Wallpapers"));
    assert.equal(dirs[1], "/tmp/walls");
    assert.ok(dirs[2].endsWith("/Pix"));
  });

  it("normalizes transition/resize and booleans", () => {
    assert.equal(normalizeTransition("WAVE"), "wave");
    assert.equal(normalizeTransition("nope"), "fade");
    assert.equal(normalizeResize("fit"), "fit");
    assert.equal(normalizeResize("zoom"), "crop");
    assert.equal(prefBool("true", false), true);
    assert.equal(prefBool("no", true), false);
    assert.equal(prefBool(undefined, true), true);
  });

  it("detects image extensions", () => {
    assert.equal(isImagePath("a.PNG"), true);
    assert.equal(isImagePath("x.webp"), true);
    assert.equal(isImagePath("notes.txt"), false);
  });
});

describe("wallpapers helpers", () => {
  it("collects active image paths", () => {
    const set = activeImagePaths([
      {
        name: "eDP-1",
        width: 1,
        height: 1,
        scale: 1,
        namespace: "",
        displaying: { kind: "image", path: "/a.png" },
      },
      {
        name: "HDMI",
        width: 1,
        height: 1,
        scale: 1,
        namespace: "",
        displaying: { kind: "color", color: "000" },
      },
    ]);
    assert.deepEqual([...set], ["/a.png"]);
  });

  it("picks randomly from a non-empty list", () => {
    assert.equal(pickRandom([]), undefined);
    assert.equal(pickRandom(["only"]), "only");
  });
});
