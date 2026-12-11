import { execFile, spawn } from "node:child_process";
import { accessSync, constants } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type AwwwPreferences = {
  wallpaperDirs?: string;
  recursive?: boolean | string;
  transition?: string;
  resize?: string;
  closeOnSet?: boolean | string;
};

export type Displaying =
  | { kind: "image"; path: string }
  | { kind: "color"; color: string }
  | { kind: "unknown" };

export type OutputInfo = {
  name: string;
  width: number;
  height: number;
  scale: number;
  displaying: Displaying;
  namespace: string;
};

export type SetImageOptions = {
  path: string;
  outputs?: string;
  transition?: string;
  resize?: string;
};

export class AwwwError extends Error {
  constructor(
    message: string,
    readonly stderr?: string,
  ) {
    super(message);
    this.name = "AwwwError";
  }
}

const IMAGE_EXTS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".bmp",
  ".tif",
  ".tiff",
]);

const TRANSITIONS = new Set([
  "simple",
  "fade",
  "left",
  "right",
  "top",
  "bottom",
  "wipe",
  "wave",
  "grow",
  "center",
  "any",
  "random",
  "none",
]);

const RESIZES = new Set(["crop", "fit", "stretch", "no"]);

export function prefBool(
  value: boolean | string | undefined,
  fallback: boolean,
): boolean {
  if (value === undefined || value === "") return fallback;
  if (typeof value === "boolean") return value;
  const s = String(value).trim().toLowerCase();
  if (s === "true" || s === "1" || s === "yes") return true;
  if (s === "false" || s === "0" || s === "no") return false;
  return fallback;
}

export function expandPath(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (trimmed === "~") return homedir();
  if (trimmed.startsWith("~/")) return join(homedir(), trimmed.slice(2));
  return trimmed;
}

export function parseWallpaperDirs(raw: string | undefined): string[] {
  const source =
    raw?.trim() || "~/Pictures/Wallpapers:~/Pictures";
  const parts = source
    .split(/[:;,]/)
    .map((p) => expandPath(p))
    .filter(Boolean);
  return [...new Set(parts)];
}

export function normalizeTransition(raw: string | undefined): string {
  const t = (raw ?? "fade").trim().toLowerCase();
  return TRANSITIONS.has(t) ? t : "fade";
}

export function normalizeResize(raw: string | undefined): string {
  const r = (raw ?? "crop").trim().toLowerCase();
  return RESIZES.has(r) ? r : "crop";
}

export function isImagePath(name: string): boolean {
  const i = name.lastIndexOf(".");
  if (i < 0) return false;
  return IMAGE_EXTS.has(name.slice(i).toLowerCase());
}

type ExecErr = Error & {
  stdout?: string;
  stderr?: string;
  killed?: boolean;
  code?: string | number | null;
};

function formatExecError(err: unknown, bin: string): AwwwError {
  const e = err as ExecErr;
  if (e.killed) return new AwwwError(`${bin} timed out`);
  if (e.code === "ENOENT") {
    return new AwwwError(`${bin} not found — install with: pacman -S awww`);
  }
  const stderr = (e.stderr ?? "").trim();
  const stdout = (e.stdout ?? "").trim();
  return new AwwwError(stderr || stdout || e.message || `${bin} failed`, stderr);
}

async function runAwww(
  args: string[],
  timeoutMs = 15_000,
): Promise<{ stdout: string; stderr: string }> {
  try {
    return await execFileAsync("awww", args, {
      timeout: timeoutMs,
      maxBuffer: 4 * 1024 * 1024,
      env: process.env,
    });
  } catch (err) {
    throw formatExecError(err, "awww");
  }
}

export function parseQueryJson(raw: string): OutputInfo[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new AwwwError("awww query returned invalid JSON");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return [];
  }

  const out: OutputInfo[] = [];
  for (const [namespace, outputs] of Object.entries(
    parsed as Record<string, unknown>,
  )) {
    if (!Array.isArray(outputs)) continue;
    for (const item of outputs) {
      if (!item || typeof item !== "object") continue;
      const row = item as Record<string, unknown>;
      const name = String(row.name ?? "");
      if (!name) continue;
      out.push({
        name,
        width: Number(row.width) || 0,
        height: Number(row.height) || 0,
        scale: Number(row.scale) || 1,
        displaying: parseDisplaying(row.displaying),
        namespace,
      });
    }
  }
  return out;
}

function parseDisplaying(raw: unknown): Displaying {
  if (!raw || typeof raw !== "object") return { kind: "unknown" };
  const obj = raw as Record<string, unknown>;
  if (typeof obj.image === "string" && obj.image) {
    return { kind: "image", path: obj.image };
  }
  if (typeof obj.color === "string") {
    return { kind: "color", color: obj.color };
  }
  return { kind: "unknown" };
}

export async function queryOutputs(): Promise<OutputInfo[]> {
  const { stdout } = await runAwww(["query", "-j"]);
  return parseQueryJson(stdout);
}

export async function isDaemonRunning(): Promise<boolean> {
  try {
    await queryOutputs();
    return true;
  } catch {
    return false;
  }
}

export async function ensureDaemon(timeoutMs = 4_000): Promise<void> {
  if (await isDaemonRunning()) return;

  try {
    accessSync("/usr/bin/awww-daemon", constants.X_OK);
  } catch {
    // still try PATH
  }

  const child = spawn("awww-daemon", [], {
    detached: true,
    stdio: "ignore",
    env: process.env,
  });
  child.unref();

  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    await sleep(120);
    if (await isDaemonRunning()) return;
  }
  throw new AwwwError(
    "awww-daemon did not start — is a Wayland session active?",
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function setImage(opts: SetImageOptions): Promise<void> {
  await ensureDaemon();
  const args = ["img", opts.path];
  const transition = normalizeTransition(opts.transition);
  const resize = normalizeResize(opts.resize);
  args.push("--transition-type", transition, "--resize", resize);
  if (opts.outputs?.trim()) {
    args.push("-o", opts.outputs.trim());
  }
  await runAwww(args, 60_000);
}

export async function restore(outputs?: string): Promise<void> {
  await ensureDaemon();
  const args = ["restore"];
  if (outputs?.trim()) args.push("-o", outputs.trim());
  await runAwww(args);
}

export async function clearColor(
  color = "000000ff",
  outputs?: string,
): Promise<void> {
  await ensureDaemon();
  const hex = color.replace(/^#/, "");
  const args = ["clear", hex];
  if (outputs?.trim()) args.push("-o", outputs.trim());
  await runAwww(args);
}

export async function pause(): Promise<void> {
  await ensureDaemon();
  await runAwww(["pause"]);
}

export async function unpause(): Promise<void> {
  await ensureDaemon();
  await runAwww(["unpause"]);
}

export async function clearCache(): Promise<void> {
  await runAwww(["clear-cache"]);
}

export async function killDaemon(): Promise<void> {
  await runAwww(["kill"]);
}

export function errMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

export function activeImagePaths(outputs: OutputInfo[]): Set<string> {
  const set = new Set<string>();
  for (const o of outputs) {
    if (o.displaying.kind === "image") set.add(o.displaying.path);
  }
  return set;
}

export function pickRandom<T>(items: T[]): T | undefined {
  if (items.length === 0) return undefined;
  return items[Math.floor(Math.random() * items.length)];
}
