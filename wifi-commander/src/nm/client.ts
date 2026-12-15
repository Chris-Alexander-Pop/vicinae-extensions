import { execFile, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { groupNetworks, parseWifiTerse } from "./parse";
import type { BuiltProfile, LoadedProfile, SavedWifi, VisibleNetwork } from "./types";

const execFileAsync = promisify(execFile);

export function helperPath(): string {
  const candidates = [
    process.env.VICINAE_WIFI_HELPER,
    path.join(os.homedir(), ".local/lib/vicinae/wifi-agent/nm_apply.py"),
    path.join(__dirname, "../../agent/nm_apply.py"),
    path.join(__dirname, "../agent/nm_apply.py"),
  ].filter((item): item is string => Boolean(item));
  const found = candidates.find((item) => existsSync(item));
  if (!found) {
    throw new Error("Wi-Fi helper is not installed. Run: bash ~/Engineering/vicinae-extensions/wifi-commander/agent/install.sh");
  }
  return found;
}

function redact(message: string, secrets: string[]): string {
  let text = message;
  for (const secret of secrets) {
    if (secret.length < 1) continue;
    text = text.split(secret).join("••••");
  }
  return text;
}

function commandFailure(error: unknown): string {
  if (error && typeof error === "object" && "stderr" in error) {
    const stderr = String((error as { stderr?: unknown }).stderr ?? "").trim();
    if (stderr) return stderr;
  }
  if (error instanceof Error) return error.message;
  return "Command failed";
}

export async function callHelper(payload: unknown, secrets: string[] = []): Promise<Record<string, unknown>> {
  const helper = helperPath();
  const result = await new Promise<{ stdout: string; stderr: string; code: number | null }>((resolve, reject) => {
    const child = spawn("python3", [helper], { stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.on("error", reject);
    child.on("close", (code) => resolve({ stdout, stderr, code }));
    child.stdin.write(JSON.stringify(payload));
    child.stdin.end();
  });

  if (!result.stdout.trim()) {
    throw new Error(redact(result.stderr.trim() || `Wi-Fi helper exited ${result.code}`, secrets));
  }
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(result.stdout) as Record<string, unknown>;
  } catch {
    throw new Error("Wi-Fi helper returned an unreadable response.");
  }
  if (!parsed.ok) {
    throw new Error(redact(String(parsed.error || "Wi-Fi helper failed"), secrets));
  }
  return parsed;
}

function secretValues(secrets: BuiltProfile["secrets"]): string[] {
  return [secrets.psk, secrets.wepKey, secrets.password, secrets.privateKeyPassword].filter(
    (item): item is string => Boolean(item),
  );
}

export async function listSaved(): Promise<SavedWifi[]> {
  const result = await callHelper({ op: "list" });
  return (result.networks as SavedWifi[]) ?? [];
}

export async function loadWifi(uuid: string): Promise<LoadedProfile> {
  const result = await callHelper({ op: "load", uuid });
  return result.profile as LoadedProfile;
}

export async function applyWifi(built: BuiltProfile, activate: boolean): Promise<void> {
  await callHelper(
    {
      op: "apply",
      profile: built.profile,
      secrets: built.secrets,
      files: built.files,
      activate,
    },
    secretValues(built.secrets),
  );
}

export async function activateWifi(uuid: string): Promise<void> {
  await callHelper({ op: "activate", uuid });
}

export async function deleteWifi(uuid: string): Promise<void> {
  await callHelper({ op: "delete", uuid });
}

export async function scanWifi(): Promise<VisibleNetwork[]> {
  try {
    const { stdout } = await execFileAsync(
      "nmcli",
      ["-t", "-f", "IN-USE,BSSID,SSID,CHAN,RATE,SIGNAL,SECURITY", "device", "wifi", "list", "--rescan", "yes"],
      { timeout: 30000 },
    );
    return groupNetworks(parseWifiTerse(stdout));
  } catch (error) {
    throw new Error(commandFailure(error));
  }
}

export async function wifiDeviceName(): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync("nmcli", ["-t", "-f", "DEVICE,TYPE", "device", "status"], {
      timeout: 10000,
    });
    for (const line of stdout.split("\n")) {
      const [device, type] = line.split(":");
      if (type === "wifi" && device && !device.startsWith("p2p")) return device;
    }
    return null;
  } catch (error) {
    throw new Error(commandFailure(error));
  }
}

export async function disconnectWifi(): Promise<void> {
  const device = await wifiDeviceName();
  if (!device) throw new Error("No Wi-Fi device found.");
  try {
    await execFileAsync("nmcli", ["device", "disconnect", device], { timeout: 20000 });
  } catch (error) {
    throw new Error(commandFailure(error));
  }
}

export async function setWifiEnabled(enabled: boolean): Promise<void> {
  try {
    await execFileAsync("nmcli", ["radio", "wifi", enabled ? "on" : "off"], { timeout: 20000 });
  } catch (error) {
    throw new Error(commandFailure(error));
  }
}

export async function restartWifiRadio(): Promise<void> {
  await setWifiEnabled(false);
  await new Promise((resolve) => setTimeout(resolve, 1000));
  await setWifiEnabled(true);
}
