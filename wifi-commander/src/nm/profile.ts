import { randomUUID } from "node:crypto";
import { isEnterprise, needsLoginPassword } from "./classify";
import type {
  ApplyFiles,
  ApplyProfile,
  ApplySecrets,
  BuiltProfile,
  LoadedProfile,
  MacChoice,
  MeteredChoice,
  Phase2Auth,
  PresetId,
  ProfileDraft,
  SecurityKind,
} from "./types";

const PHASE2: readonly Phase2Auth[] = ["mschapv2", "gtc", "pap"];

export function emptyDraft(partial: Partial<ProfileDraft> = {}): ProfileDraft {
  return {
    id: "",
    ssid: "",
    hidden: false,
    security: "wpa-psk",
    eap: "peap",
    phase2Auth: "mschapv2",
    identity: "",
    anonymousIdentity: "",
    domainSuffixMatch: "",
    systemCaCerts: false,
    caCertPath: "",
    clientCertPath: "",
    privateKeyPath: "",
    keepCaCert: false,
    keepClientCert: false,
    keepPrivateKey: false,
    password: "",
    privateKeyPassword: "",
    saveBeforeLogin: false,
    passwordOptional: false,
    privateKeyPasswordOptional: false,
    autoconnect: true,
    autoconnectPriority: 0,
    metered: "auto",
    clonedMac: "default",
    ipv4Method: "auto",
    ipv4Address: "",
    ipv4Prefix: "24",
    ipv4Gateway: "",
    dns: "",
    ipv6: "auto",
    ...partial,
  };
}

export function draftForNetwork(ssid: string, kind: SecurityKind): ProfileDraft {
  const enterprise = isEnterprise(kind);
  return emptyDraft({
    id: ssid,
    ssid,
    security: kind,
    systemCaCerts: enterprise,
  });
}

export function draftForHidden(): ProfileDraft {
  return emptyDraft({ hidden: true, security: "wpa-psk" });
}

export function applyPreset(draft: ProfileDraft, preset: PresetId): ProfileDraft {
  if (preset === "eduroam-peap") {
    return { ...draft, security: "wpa-eap", eap: "peap", phase2Auth: "mschapv2", systemCaCerts: true };
  }
  if (preset === "eduroam-ttls") {
    return { ...draft, security: "wpa-eap", eap: "ttls", phase2Auth: "mschapv2", systemCaCerts: true };
  }
  return draft;
}

export function presetForSsid(ssid: string): PresetId {
  return ssid.trim().toLowerCase() === "eduroam" ? "eduroam-peap" : "custom";
}

export function draftFromLoaded(loaded: LoadedProfile): ProfileDraft {
  const saveBeforeLogin = loaded.secretStorage === "profile";
  return emptyDraft({
    uuid: loaded.uuid,
    id: loaded.id,
    ssid: loaded.ssid,
    hidden: loaded.hidden,
    security: loaded.security,
    eap: loaded.eap,
    phase2Auth: loaded.phase2Auth,
    identity: loaded.identity,
    anonymousIdentity: loaded.anonymousIdentity,
    domainSuffixMatch: loaded.domainSuffixMatch,
    systemCaCerts: loaded.systemCaCerts,
    keepCaCert: loaded.hasCaCert && !loaded.systemCaCerts,
    keepClientCert: loaded.hasClientCert,
    keepPrivateKey: loaded.hasPrivateKey,
    saveBeforeLogin,
    originalSaveBeforeLogin: saveBeforeLogin,
    passwordOptional: loaded.hasPassword,
    privateKeyPasswordOptional: loaded.hasPrivateKeyPassword,
    autoconnect: loaded.autoconnect,
    autoconnectPriority: loaded.autoconnectPriority,
    metered: loaded.metered,
    clonedMac: loaded.clonedMac,
    ipv4Method: loaded.ipv4Method,
    ipv4Address: loaded.ipv4Address,
    ipv4Prefix: loaded.ipv4Prefix || "24",
    ipv4Gateway: loaded.ipv4Gateway,
    dns: loaded.dns.join(", "),
    ipv6: loaded.ipv6,
  });
}

export function buildProfile(draft: ProfileDraft): { ok: true; built: BuiltProfile } | { ok: false; error: string } {
  const ssid = draft.ssid.trim();
  if (!ssid) return { ok: false, error: "Network name is required." };
  if (Buffer.from(ssid, "utf8").length > 32) {
    return { ok: false, error: "Network name is longer than 32 bytes." };
  }

  const id = draft.id.trim() || ssid;
  const enterprise = isEnterprise(draft.security);
  const wantsPassword = needsLoginPassword(draft.security, draft.eap);
  const password = draft.password;
  const storageChanged =
    draft.originalSaveBeforeLogin !== undefined && draft.saveBeforeLogin !== draft.originalSaveBeforeLogin;

  if (wantsPassword && !password && !draft.passwordOptional) {
    return { ok: false, error: enterprise ? "Password is required." : "Password is required." };
  }
  if (wantsPassword && !password && storageChanged) {
    return { ok: false, error: "Enter the password again to change where it is stored." };
  }
  if (enterprise && !draft.identity.trim()) {
    return { ok: false, error: "Username is required." };
  }
  if (enterprise && !/^[a-z0-9-]{1,32}$/.test(draft.eap)) {
    return { ok: false, error: "Choose an authentication method." };
  }
  if (enterprise && (draft.eap === "peap" || draft.eap === "ttls") && !PHASE2.includes(draft.phase2Auth as Phase2Auth)) {
    return { ok: false, error: "Choose an inner authentication method." };
  }
  if (enterprise && draft.eap === "tls" && !draft.privateKeyPath && !draft.keepPrivateKey) {
    return { ok: false, error: "A private key is required for TLS." };
  }
  if (enterprise && draft.eap === "tls" && !draft.clientCertPath && !draft.keepClientCert) {
    return { ok: false, error: "A client certificate is required for TLS." };
  }
  if (
    enterprise &&
    draft.eap === "tls" &&
    !draft.privateKeyPassword &&
    storageChanged &&
    draft.privateKeyPasswordOptional
  ) {
    return { ok: false, error: "Enter the private key password again to change where it is stored." };
  }

  let ipv4Address: string | null = null;
  let ipv4Prefix: number | null = null;
  let ipv4Gateway: string | null = null;
  if (draft.ipv4Method === "manual") {
    const address = draft.ipv4Address.trim();
    const gateway = draft.ipv4Gateway.trim();
    const prefix = Number.parseInt(draft.ipv4Prefix.trim(), 10);
    if (!isIpv4(address)) return { ok: false, error: "IPv4 address is not valid." };
    if (!Number.isInteger(prefix) || prefix < 1 || prefix > 32) {
      return { ok: false, error: "IPv4 prefix must be between 1 and 32." };
    }
    if (gateway && !isIpv4(gateway)) return { ok: false, error: "IPv4 gateway is not valid." };
    ipv4Address = address;
    ipv4Prefix = prefix;
    ipv4Gateway = gateway || null;
  }

  const dns = draft.dns
    .split(/[\s,]+/)
    .map((item) => item.trim())
    .filter(Boolean);
  for (const item of dns) {
    if (!isIpv4(item) && !isIpv6(item)) return { ok: false, error: `DNS address ${item} is not valid.` };
  }

  if (!Number.isInteger(draft.autoconnectPriority)) {
    return { ok: false, error: "Autoconnect priority must be a whole number." };
  }

  const secretFlags = secretFlagsFor(draft);
  const useCaFile = Boolean(draft.caCertPath.trim());
  const profile: ApplyProfile = {
    uuid: draft.uuid || randomUUID(),
    id,
    ssid,
    hidden: draft.hidden,
    autoconnect: draft.autoconnect,
    autoconnectPriority: draft.autoconnectPriority,
    metered: meteredValue(draft.metered),
    clonedMac: draft.clonedMac === "default" ? null : draft.clonedMac,
    security: draft.security,
    secretFlags,
    eap: enterprise ? draft.eap : null,
    phase2Auth: enterprise && draft.eap !== "tls" ? draft.phase2Auth : null,
    identity: enterprise ? draft.identity.trim() : null,
    anonymousIdentity: enterprise && draft.anonymousIdentity.trim() ? draft.anonymousIdentity.trim() : null,
    domainSuffixMatch: enterprise && draft.domainSuffixMatch.trim() ? draft.domainSuffixMatch.trim() : null,
    systemCaCerts: enterprise && draft.systemCaCerts && !useCaFile,
    keepPrivateKeyPassword: enterprise && draft.eap === "tls" && !draft.privateKeyPassword && draft.privateKeyPasswordOptional,
    ipv4Method: draft.ipv4Method,
    ipv4Address,
    ipv4Prefix,
    ipv4Gateway,
    dns,
    ipv6: draft.ipv6 || "auto",
  };

  const secrets: ApplySecrets = {};
  if (password) {
    if (draft.security === "wep") secrets.wepKey = password;
    else if (draft.security === "wpa-psk" || draft.security === "sae") secrets.psk = password;
    else if (enterprise && draft.eap !== "tls") secrets.password = password;
  }
  if (draft.privateKeyPassword) secrets.privateKeyPassword = draft.privateKeyPassword;

  const files: ApplyFiles = {
    keepCaCert: draft.keepCaCert && !useCaFile && !draft.systemCaCerts,
    keepClientCert: draft.keepClientCert && !draft.clientCertPath.trim(),
    keepPrivateKey: draft.keepPrivateKey && !draft.privateKeyPath.trim(),
  };
  if (draft.caCertPath.trim()) files.caCertPath = draft.caCertPath.trim();
  if (draft.clientCertPath.trim()) files.clientCertPath = draft.clientCertPath.trim();
  if (draft.privateKeyPath.trim()) files.privateKeyPath = draft.privateKeyPath.trim();

  return { ok: true, built: { profile, secrets, files } };
}

function secretFlagsFor(draft: ProfileDraft): number | null {
  if (!needsLoginPassword(draft.security, draft.eap) && draft.security !== "wpa-eap" && draft.security !== "wpa-eap-suite-b-192") {
    return null;
  }
  if (isEnterprise(draft.security) && draft.eap === "tls") {
    if (!draft.privateKeyPassword && !draft.privateKeyPasswordOptional) return 4;
    return draft.saveBeforeLogin ? 0 : 1;
  }
  return draft.saveBeforeLogin ? 0 : 1;
}

function meteredValue(choice: MeteredChoice): number {
  if (choice === "yes") return 1;
  if (choice === "no") return 2;
  return 0;
}

function isIpv4(value: string): boolean {
  const parts = value.split(".");
  if (parts.length !== 4) return false;
  return parts.every((part) => {
    if (!/^\d{1,3}$/.test(part)) return false;
    const n = Number(part);
    return n >= 0 && n <= 255;
  });
}

function isIpv6(value: string): boolean {
  if (!value.includes(":")) return false;
  if (value.length > 45) return false;
  return /^[0-9a-fA-F:]+$/.test(value);
}

export function savedForSsid<T extends { ssid: string; active: boolean }>(saved: T[], ssid: string): T | undefined {
  const matches = saved.filter((item) => item.ssid === ssid);
  return matches.find((item) => item.active) ?? matches[0];
}

export function signalIconName(signal: number): "full" | "3" | "2" | "1" | "0" {
  if (signal >= 80) return "full";
  if (signal >= 55) return "3";
  if (signal >= 30) return "2";
  if (signal >= 10) return "1";
  return "0";
}

export function macLabel(choice: MacChoice): string {
  switch (choice) {
    case "default":
      return "Automatic";
    case "permanent":
      return "Permanent";
    case "stable":
      return "Stable random";
    case "random":
      return "Random";
  }
}
