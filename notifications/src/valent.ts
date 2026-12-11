import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const BUSCTL = "/usr/bin/busctl";
const EXEC_OPTS = { timeout: 4_000, maxBuffer: 64 * 1024 } as const;

export function valentCloseArgs(deviceId: string, phoneId: string): string[] {
  return [
    "--user",
    "call",
    "ca.andyholmes.Valent",
    `/ca/andyholmes/Valent/Device/${deviceId}`,
    "org.gtk.Actions",
    "Activate",
    "sava{sv}",
    "notification.close",
    "1",
    "s",
    phoneId,
    "0",
  ];
}

export async function closeValentNotification(
  deviceId: string,
  phoneId: string,
): Promise<void> {
  await execFileAsync(BUSCTL, valentCloseArgs(deviceId, phoneId), EXEC_OPTS);
}
