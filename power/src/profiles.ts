import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { promisify } from "node:util";
import {
  getTlpStatus,
  normalizeProfile,
  profileDescription,
  profileLabel,
  setTlpProfile,
  TLP_PROFILES,
  type TlpProfile,
} from "./tlp";

const execFileAsync = promisify(execFile);

export const POWER_PROFILES = TLP_PROFILES;
export type PowerProfile = TlpProfile;
export type ProfileBackend = "ppd" | "tlp";

export type PowerStatus = {
  backend: ProfileBackend;
  active: PowerProfile;
  detail: string;
};

function ppdBin(): string {
  return existsSync("/usr/bin/powerprofilesctl")
    ? "/usr/bin/powerprofilesctl"
    : "powerprofilesctl";
}

export function parsePpdGet(stdout: string): PowerProfile | null {
  const line = stdout
    .split("\n")
    .map((entry) => entry.trim())
    .find((entry) => entry.length > 0);
  if (!line) return null;
  return normalizeProfile(line.replace(/^\*\s*/, ""));
}

export function parsePpdList(stdout: string): PowerProfile | null {
  for (const line of stdout.split("\n")) {
    const match = /^\s*\*\s*([A-Za-z0-9_-]+)/.exec(line);
    if (!match?.[1]) continue;
    const profile = normalizeProfile(match[1]);
    if (profile) return profile;
  }
  return null;
}

function firstLine(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  const line = message.split("\n").find((entry) => entry.trim()) ?? message;
  if (/ENOENT|not found|No such file/i.test(line)) return "not installed";
  return line.trim().slice(0, 180);
}

async function readPpd(): Promise<PowerStatus> {
  const bin = ppdBin();
  const { stdout } = await execFileAsync(bin, ["get"], { timeout: 4_000 });
  let active = parsePpdGet(stdout);
  if (!active) {
    const listed = await execFileAsync(bin, ["list"], { timeout: 4_000 });
    active = parsePpdList(listed.stdout);
  }
  if (!active) throw new Error("Could not read the active profile");
  return { backend: "ppd", active, detail: "power-profiles-daemon" };
}

export async function getPowerStatus(): Promise<PowerStatus> {
  let ppdError = "not installed";
  try {
    return await readPpd();
  } catch (err) {
    ppdError = firstLine(err);
  }

  try {
    const tlp = await getTlpStatus();
    return {
      backend: "tlp",
      active: tlp.active,
      detail: `${tlp.rawProfile} (${tlp.powerSource})`,
    };
  } catch (err) {
    throw new Error(
      `No power profile tool. powerprofilesctl: ${ppdError}. tlp: ${firstLine(err)}.`,
    );
  }
}

export async function setPowerProfile(
  backend: ProfileBackend,
  profile: PowerProfile,
): Promise<PowerStatus> {
  if (backend === "ppd") {
    try {
      await execFileAsync(ppdBin(), ["set", profile], { timeout: 8_000 });
    } catch (err) {
      throw new Error(`Couldn't set power profile: ${firstLine(err)}`);
    }
  } else {
    await setTlpProfile(profile);
  }
  return getPowerStatus();
}

export function describeProfile(
  profile: PowerProfile,
  backend: ProfileBackend,
): string {
  if (backend === "tlp") return profileDescription(profile);
  switch (profile) {
    case "performance":
      return "Highest clocks (powerprofilesctl performance)";
    case "balanced":
      return "Default mix (powerprofilesctl balanced)";
    case "power-saver":
      return "Lower clocks (powerprofilesctl power-saver)";
  }
}

export function backendLabel(backend: ProfileBackend): string {
  return backend === "ppd" ? "power-profiles-daemon" : "TLP";
}

export { profileLabel };
