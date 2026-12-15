import { classifySecurity } from "./classify";
import type { VisibleNetwork, WifiRow } from "./types";

/** Split an `nmcli -t` line. Colons inside fields are escaped as `\:`. */
export function splitTerse(line: string): string[] {
  const fields: string[] = [];
  let current = "";
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "\\" && i + 1 < line.length) {
      current += line[i + 1];
      i++;
      continue;
    }
    if (ch === ":") {
      fields.push(current);
      current = "";
      continue;
    }
    current += ch;
  }
  fields.push(current);
  return fields;
}

/**
 * Parse `nmcli -t -f IN-USE,BSSID,SSID,CHAN,RATE,SIGNAL,SECURITY device wifi list`.
 */
export function parseWifiTerse(output: string): WifiRow[] {
  const rows: WifiRow[] = [];
  for (const line of output.split("\n")) {
    if (!line.trim()) continue;
    const fields = splitTerse(line);
    if (fields.length < 6) continue;
    const signal = Number.parseInt(fields[5] ?? "", 10);
    const channel = Number.parseInt(fields[3] ?? "", 10);
    rows.push({
      inUse: (fields[0] ?? "").trim() === "*",
      bssid: fields[1] ?? "",
      ssid: fields[2] ?? "",
      channel: Number.isFinite(channel) ? channel : 0,
      rate: fields[4] ?? "",
      signal: Number.isFinite(signal) ? signal : 0,
      security: fields[6] ?? "",
    });
  }
  return rows;
}

/** One row per SSID. The strongest access point supplies the detail. */
export function groupNetworks(rows: WifiRow[]): VisibleNetwork[] {
  const bySsid = new Map<string, VisibleNetwork>();
  for (const row of rows) {
    const current = bySsid.get(row.ssid);
    if (!current) {
      bySsid.set(row.ssid, {
        ssid: row.ssid,
        security: row.security,
        signal: row.signal,
        channel: row.channel,
        rate: row.rate,
        bssid: row.bssid,
        inUse: row.inUse,
        accessPoints: 1,
        kind: classifySecurity(row.security),
      });
      continue;
    }
    current.accessPoints += 1;
    current.inUse = current.inUse || row.inUse;
    if (row.signal > current.signal) {
      current.signal = row.signal;
      current.channel = row.channel;
      current.rate = row.rate;
      current.bssid = row.bssid;
      current.security = row.security;
      current.kind = classifySecurity(row.security);
    }
  }
  return [...bySsid.values()].sort((a, b) => {
    if (a.inUse !== b.inUse) return a.inUse ? -1 : 1;
    return b.signal - a.signal;
  });
}
