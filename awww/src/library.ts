import { readdir, stat } from "node:fs/promises";
import { basename, join } from "node:path";
import { getPreferenceValues } from "@vicinae/api";
import {
  isImagePath,
  parseWallpaperDirs,
  prefBool,
  type AwwwPreferences,
  type OutputInfo,
} from "./awww";

export type Wallpaper = {
  path: string;
  name: string;
  dir: string;
};

const MAX_FILES = 2_000;

export function getPrefs(): AwwwPreferences {
  return getPreferenceValues<AwwwPreferences>();
}

export function wallpaperRoots(prefs = getPrefs()): string[] {
  return parseWallpaperDirs(prefs.wallpaperDirs);
}

export function wantRecursive(prefs = getPrefs()): boolean {
  return prefBool(prefs.recursive, true);
}

export async function listWallpapers(
  dirs = wallpaperRoots(),
  recursive = wantRecursive(),
): Promise<Wallpaper[]> {
  const found: Wallpaper[] = [];
  const seen = new Set<string>();

  for (const dir of dirs) {
    await walk(dir, dir, recursive, found, seen);
    if (found.length >= MAX_FILES) break;
  }

  found.sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
  );
  return found;
}

async function walk(
  root: string,
  dir: string,
  recursive: boolean,
  out: Wallpaper[],
  seen: Set<string>,
): Promise<void> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    if (out.length >= MAX_FILES) return;
    if (entry.name.startsWith(".")) continue;
    const full = join(dir, entry.name);

    if (entry.isDirectory()) {
      if (recursive) await walk(root, full, recursive, out, seen);
      continue;
    }

    if (!entry.isFile() && !entry.isSymbolicLink()) continue;
    if (!isImagePath(entry.name)) continue;
    if (seen.has(full)) continue;

    try {
      const st = await stat(full);
      if (!st.isFile()) continue;
    } catch {
      continue;
    }

    seen.add(full);
    out.push({
      path: full,
      name: basename(full),
      dir: root,
    });
  }
}

export function formatOutputSubtitle(o: OutputInfo): string {
  const size = `${o.width}×${o.height}${o.scale !== 1 ? ` @${o.scale}` : ""}`;
  if (o.displaying.kind === "image") {
    return `${size} · ${basename(o.displaying.path)}`;
  }
  if (o.displaying.kind === "color") {
    return `${size} · #${o.displaying.color.replace(/^#/, "")}`;
  }
  return size;
}
