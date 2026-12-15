import type { SecurityKind } from "./types";

export function classifySecurity(security: string): SecurityKind {
  const text = security.trim().toLowerCase();
  if (!text || text === "--" || text === "open" || text === "none") return "open";
  if (text.includes("802.1x")) return "wpa-eap";
  if (text.includes("wep")) return "wep";
  if (text.includes("owe")) return "owe";
  if (text.includes("wpa3") && !text.includes("wpa1") && !text.includes("wpa2")) return "sae";
  if (text.includes("wpa") || text.includes("psk") || text.includes("sae")) return "wpa-psk";
  return "wpa-psk";
}

export function securityLabel(kind: SecurityKind): string {
  switch (kind) {
    case "open":
      return "Open";
    case "owe":
      return "Enhanced open";
    case "wpa-psk":
      return "WPA/WPA2";
    case "sae":
      return "WPA3";
    case "wep":
      return "WEP";
    case "wpa-eap":
      return "Enterprise";
    case "wpa-eap-suite-b-192":
      return "WPA3-Enterprise";
  }
}

export function isEnterprise(kind: SecurityKind): boolean {
  return kind === "wpa-eap" || kind === "wpa-eap-suite-b-192";
}

export function needsLoginPassword(kind: SecurityKind, eap: string): boolean {
  if (kind === "wpa-psk" || kind === "sae" || kind === "wep") return true;
  if (isEnterprise(kind)) return eap !== "tls";
  return false;
}
