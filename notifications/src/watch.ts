import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { createBusParser, type NotifyCall } from "./bus";
import { isValentNotification, parseValentRef } from "./cooldown";
import { closeNotification } from "./daemon";
import { applyArrival, type Arrival } from "./deliver";
import {
  loadFilter,
  loadInbox,
  loadSeen,
  saveInbox,
  saveSeen,
  storePaths,
} from "./store";

function busctlBin(): string {
  return existsSync("/usr/bin/busctl") ? "/usr/bin/busctl" : "busctl";
}

async function onCreated(call: NotifyCall, id: number): Promise<void> {
  const paths = storePaths();
  const [filter, items, seen] = await Promise.all([
    loadFilter(paths),
    loadInbox(paths),
    loadSeen(paths),
  ]);
  const ref = parseValentRef(call.actions);
  const arrival: Arrival = {
    id,
    app: call.app,
    summary: call.summary,
    body: call.body,
    at: Date.now(),
    valent: isValentNotification(call.app, call.desktopEntry),
    deviceId: ref.deviceId,
    phoneId: ref.phoneId,
  };
  const next = applyArrival(
    {
      items,
      seen,
      mutedKeys: filter.muted.map((entry) => entry.key),
      cooldownMs: filter.cooldownMinutes * 60 * 1000,
    },
    arrival,
  );
  await Promise.all([
    saveInbox(next.state.items, paths),
    saveSeen(next.state.seen, paths),
  ]);
  if (next.close) {
    try {
      await closeNotification(id);
    } catch {
      // the banner may already be gone
    }
  }
}

async function writePid(): Promise<void> {
  const path = storePaths().runtimeDir;
  await mkdir(path, { recursive: true });
  await writeFile(`${path}/watch.pid`, String(process.pid));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function runWatcher(): Promise<void> {
  await writePid();
  const pending = new Map<number, NotifyCall>();
  for (;;) {
    const parser = createBusParser();
    const child = spawn(
      busctlBin(),
      ["--user", "monitor", "org.freedesktop.Notifications"],
      { stdio: ["ignore", "pipe", "ignore"] },
    );
    let chain = Promise.resolve();
    child.stdout?.setEncoding("utf8");
    child.stdout?.on("data", (chunk: string) => {
      const events = parser.push(chunk);
      chain = chain
        .then(async () => {
          for (const event of events) {
            if (event.kind === "notify") {
              pending.set(event.call.cookie, event.call);
              if (pending.size > 40) {
                const oldest = pending.keys().next().value;
                if (oldest != null) pending.delete(oldest);
              }
              continue;
            }
            const call = pending.get(event.created.replyCookie);
            if (!call) continue;
            pending.delete(event.created.replyCookie);
            await onCreated(call, event.created.id);
          }
        })
        .catch(() => undefined);
    });
    await new Promise<void>((resolve) => {
      child.once("exit", () => resolve());
      child.once("error", () => resolve());
    });
    await chain;
    await sleep(1_000);
  }
}

const invokedDirectly = require.main === module;
if (invokedDirectly) {
  void runWatcher();
}
