import { spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { storePaths } from "./store";

function alive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export function ensureWatcher(extensionDir: string): void {
  const paths = storePaths();
  mkdirSync(paths.runtimeDir, { recursive: true });
  const pidFile = join(paths.runtimeDir, "watch.pid");
  try {
    const pid = Number(readFileSync(pidFile, "utf8").trim());
    if (alive(pid)) return;
  } catch {
    // no pid yet
  }

  const script = join(extensionDir, "assets", "watch.cjs");
  if (!existsSync(script)) return;
  const node = existsSync("/usr/bin/node") ? "/usr/bin/node" : "node";
  const child = spawn(node, [script], {
    detached: true,
    stdio: "ignore",
  });
  child.unref();
  if (child.pid) writeFileSync(pidFile, String(child.pid));
}
