import { existsSync } from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const EXEC_OPTS = { timeout: 4_000, maxBuffer: 64 * 1024 } as const;

export type NotifBackend = "swaync" | "dunst" | "mako" | "gnome";

const ORDER: NotifBackend[] = ["swaync", "dunst", "mako", "gnome"];

function bin(absolute: string, name: string): string {
  return existsSync(absolute) ? absolute : name;
}

export function chooseNotifBackend(
  available: readonly NotifBackend[],
): NotifBackend | null {
  for (const name of ORDER) {
    if (available.includes(name)) return name;
  }
  return null;
}

export function swayncDndArgs(block: boolean, hideExisting: boolean): string[][] {
  const cmds = [[block ? "-dn" : "-df", "-sw"]];
  if (block && hideExisting) cmds.push(["--hide-all", "-sw"]);
  return cmds;
}

export function dunstDndArgs(block: boolean, hideExisting: boolean): string[][] {
  const cmds = [["set-paused", block ? "true" : "false"]];
  if (block && hideExisting) cmds.push(["close-all"]);
  return cmds;
}

export function makoDndArgs(block: boolean, hideExisting: boolean): string[][] {
  if (block) {
    const cmds = [["mode", "-a", "do-not-disturb"]];
    if (hideExisting) cmds.push(["dismiss", "-a"]);
    return cmds;
  }
  return [
    ["mode", "-r", "do-not-disturb"],
    ["mode", "-r", "dnd"],
  ];
}

export function gnomeDndArgs(block: boolean): string[][] {
  return [[
    "set",
    "org.gnome.desktop.notifications",
    "show-banners",
    block ? "false" : "true",
  ]];
}

export function backendCommand(backend: NotifBackend): string {
  switch (backend) {
    case "swaync":
      return bin("/usr/bin/swaync-client", "swaync-client");
    case "dunst":
      return bin("/usr/bin/dunstctl", "dunstctl");
    case "mako":
      return bin("/usr/bin/makoctl", "makoctl");
    case "gnome":
      return bin("/usr/bin/gsettings", "gsettings");
  }
}

function truthy(stdout: string): boolean {
  return /^\s*true\s*$/i.test(stdout) || /\btrue\b/i.test(stdout.split("\n")[0] ?? "");
}

function makoBlocked(stdout: string): boolean {
  return /\b(do-not-disturb|dnd)\b/i.test(stdout);
}

async function run(command: string, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync(command, args, EXEC_OPTS);
  return stdout;
}

async function probe(command: string, args: string[]): Promise<boolean> {
  try {
    await execFileAsync(command, args, EXEC_OPTS);
    return true;
  } catch (err) {
    const code =
      err && typeof err === "object" && "code" in err
        ? String((err as { code?: unknown }).code)
        : "";
    if (code === "ENOENT") return false;
    const message = err instanceof Error ? err.message : String(err);
    if (/not found|No such file|command not found/i.test(message)) return false;
    return false;
  }
}

export async function detectNotifBackend(): Promise<NotifBackend | null> {
  const swaync = backendCommand("swaync");
  if (await probe(swaync, ["-D", "-sw"])) return "swaync";
  const dunst = backendCommand("dunst");
  if (await probe(dunst, ["is-paused"])) return "dunst";
  const mako = backendCommand("mako");
  if (await probe(mako, ["mode"])) return "mako";
  const gnome = backendCommand("gnome");
  if (
    await probe(gnome, [
      "get",
      "org.gnome.desktop.notifications",
      "show-banners",
    ])
  ) {
    return "gnome";
  }
  return null;
}

export async function readDaemonDnd(backend: NotifBackend): Promise<boolean> {
  const command = backendCommand(backend);
  switch (backend) {
    case "swaync":
      return truthy(await run(command, ["-D", "-sw"]));
    case "dunst":
      return truthy(await run(command, ["is-paused"]));
    case "mako":
      return makoBlocked(await run(command, ["mode"]));
    case "gnome": {
      const stdout = await run(command, [
        "get",
        "org.gnome.desktop.notifications",
        "show-banners",
      ]);
      return !truthy(stdout);
    }
  }
}

export async function applyDaemonDnd(
  backend: NotifBackend,
  block: boolean,
  opts: { hideExisting?: boolean } = {},
): Promise<void> {
  const hideExisting = opts.hideExisting ?? block;
  const command = backendCommand(backend);
  const groups =
    backend === "swaync"
      ? swayncDndArgs(block, hideExisting)
      : backend === "dunst"
        ? dunstDndArgs(block, hideExisting)
        : backend === "mako"
          ? makoDndArgs(block, hideExisting)
          : gnomeDndArgs(block);
  for (const args of groups) {
    try {
      await execFileAsync(command, args, EXEC_OPTS);
    } catch (err) {
      if (backend === "mako" && !block) continue;
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(`${backend} failed: ${message}`);
    }
  }
}

export async function closeNotification(id: number): Promise<void> {
  const command = bin("/usr/bin/busctl", "busctl");
  await execFileAsync(
    command,
    [
      "--user",
      "call",
      "org.freedesktop.Notifications",
      "/org/freedesktop/Notifications",
      "org.freedesktop.Notifications",
      "CloseNotification",
      "u",
      String(id),
    ],
    EXEC_OPTS,
  );
}

export function backendLabel(backend: NotifBackend): string {
  switch (backend) {
    case "swaync":
      return "swaync";
    case "dunst":
      return "dunst";
    case "mako":
      return "mako";
    case "gnome":
      return "GNOME";
  }
}
