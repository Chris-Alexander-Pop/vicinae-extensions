import { randomBytes } from "node:crypto";
import { access, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { DEFAULT_COOLDOWN_MINUTES, parseCooldownMinutes } from "./cooldown";
import { DEFAULT_DND, adaptDndPrefs, type DndPrefs } from "./types";

export type StoredNote = {
  id: number;
  key: string;
  app: string;
  summary: string;
  body: string;
  at: number;
  valent: boolean;
  deviceId?: string;
  phoneId?: string;
  repeats: number;
};

export type MuteEntry = {
  key: string;
  label: string;
  deviceId?: string;
  phoneId?: string;
};

export type DndState = DndPrefs & {
  lastPushed: boolean | null;
};

export type FilterState = {
  cooldownMinutes: number;
  muted: MuteEntry[];
};

export type StorePaths = {
  configDir: string;
  stateDir: string;
  runtimeDir: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function storePaths(
  env: NodeJS.ProcessEnv = process.env,
  home = homedir(),
): StorePaths {
  const configBase = env.XDG_CONFIG_HOME?.trim() || join(home, ".config");
  const stateBase = env.XDG_STATE_HOME?.trim() || join(home, ".local", "state");
  const runtimeBase = env.XDG_RUNTIME_DIR?.trim() || stateBase;
  return {
    configDir: join(configBase, "vicinae-notifications"),
    stateDir: join(stateBase, "vicinae-notifications"),
    runtimeDir: join(runtimeBase, "vicinae-notifications"),
  };
}

async function readJson(path: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path, "utf8")) as unknown;
  } catch {
    return null;
  }
}

async function writeJson(path: string, value: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const tmp = join(
    dirname(path),
    `.${basename(path)}.${randomBytes(4).toString("hex")}.tmp`,
  );
  await writeFile(tmp, JSON.stringify(value, null, 2));
  await rename(tmp, path);
}

export async function hasDndFile(paths = storePaths()): Promise<boolean> {
  try {
    await access(join(paths.configDir, "dnd.json"));
    return true;
  } catch {
    return false;
  }
}

export async function loadDnd(paths = storePaths()): Promise<DndState> {
  const data = await readJson(join(paths.configDir, "dnd.json"));
  const prefs = adaptDndPrefs(data);
  const lastPushed =
    isRecord(data) && typeof data.lastPushed === "boolean" ? data.lastPushed : null;
  if (!isRecord(data)) return { ...DEFAULT_DND, lastPushed };
  return { ...prefs, lastPushed };
}

export async function saveDnd(state: DndState, paths = storePaths()): Promise<void> {
  await writeJson(join(paths.configDir, "dnd.json"), state);
}

function adaptMute(value: unknown): MuteEntry | null {
  if (!isRecord(value) || typeof value.key !== "string" || !value.key) return null;
  const label = typeof value.label === "string" ? value.label : value.key;
  return {
    key: value.key,
    label,
    deviceId: typeof value.deviceId === "string" ? value.deviceId : undefined,
    phoneId: typeof value.phoneId === "string" ? value.phoneId : undefined,
  };
}

export async function loadFilter(paths = storePaths()): Promise<FilterState> {
  const data = await readJson(join(paths.configDir, "filter.json"));
  if (!isRecord(data)) {
    return { cooldownMinutes: DEFAULT_COOLDOWN_MINUTES, muted: [] };
  }
  const muted = Array.isArray(data.muted)
    ? data.muted.map(adaptMute).filter((entry): entry is MuteEntry => entry != null)
    : [];
  return {
    cooldownMinutes: parseCooldownMinutes(data.cooldownMinutes),
    muted,
  };
}

export async function saveFilter(
  filter: FilterState,
  paths = storePaths(),
): Promise<void> {
  await writeJson(join(paths.configDir, "filter.json"), filter);
}

function adaptNote(value: unknown): StoredNote | null {
  if (!isRecord(value)) return null;
  if (typeof value.id !== "number" || !Number.isFinite(value.id)) return null;
  if (typeof value.key !== "string" || !value.key) return null;
  return {
    id: value.id,
    key: value.key,
    app: typeof value.app === "string" ? value.app : "unknown",
    summary: typeof value.summary === "string" ? value.summary : "",
    body: typeof value.body === "string" ? value.body : "",
    at: typeof value.at === "number" ? value.at : 0,
    valent: value.valent === true,
    deviceId: typeof value.deviceId === "string" ? value.deviceId : undefined,
    phoneId: typeof value.phoneId === "string" ? value.phoneId : undefined,
    repeats: typeof value.repeats === "number" ? value.repeats : 0,
  };
}

export async function loadInbox(paths = storePaths()): Promise<StoredNote[]> {
  const data = await readJson(join(paths.stateDir, "inbox.json"));
  if (!isRecord(data) || !Array.isArray(data.items)) return [];
  return data.items
    .map(adaptNote)
    .filter((item): item is StoredNote => item != null);
}

export async function saveInbox(
  items: StoredNote[],
  paths = storePaths(),
): Promise<void> {
  await writeJson(join(paths.stateDir, "inbox.json"), { items });
}

export async function loadSeen(
  paths = storePaths(),
): Promise<Record<string, number>> {
  const data = await readJson(join(paths.stateDir, "seen.json"));
  if (!isRecord(data)) return {};
  const seen: Record<string, number> = {};
  for (const [key, value] of Object.entries(data)) {
    if (typeof value === "number" && Number.isFinite(value)) seen[key] = value;
  }
  return seen;
}

export async function saveSeen(
  seen: Record<string, number>,
  paths = storePaths(),
): Promise<void> {
  await writeJson(join(paths.stateDir, "seen.json"), seen);
}
