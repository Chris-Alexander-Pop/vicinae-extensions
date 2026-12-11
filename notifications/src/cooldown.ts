export const DEFAULT_COOLDOWN_MINUTES = 30;
export const MAX_COOLDOWN_MINUTES = 24 * 60;

export function parseCooldownMinutes(raw: unknown): number {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return clampMinutes(raw);
  }
  if (typeof raw !== "string") return DEFAULT_COOLDOWN_MINUTES;
  const trimmed = raw.trim();
  if (!trimmed) return DEFAULT_COOLDOWN_MINUTES;
  const value = Number(trimmed);
  if (!Number.isFinite(value)) return DEFAULT_COOLDOWN_MINUTES;
  return clampMinutes(value);
}

function clampMinutes(value: number): number {
  const whole = Math.trunc(value);
  if (whole < 0) return 0;
  if (whole > MAX_COOLDOWN_MINUTES) return MAX_COOLDOWN_MINUTES;
  return whole;
}

export function notificationKey(app: string, summary: string, body: string): string {
  const norm = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();
  return `${norm(app)}\n${norm(summary)}\n${norm(body)}`;
}

export function isValentNotification(app: string, desktopEntry?: string): boolean {
  const entry = (desktopEntry ?? "").trim().toLowerCase();
  if (
    entry === "ca.andyholmes.valent" ||
    entry === "valent" ||
    entry.endsWith(".valent")
  ) {
    return true;
  }
  return app.trim().toLowerCase() === "valent";
}

function unescapeQuoted(value: string): string {
  return value.replace(/\\'/g, "'");
}

export function parseValentRef(actions: string[]): {
  deviceId?: string;
  phoneId?: string;
} {
  const text = actions.join("\n");
  const deviceId = text.match(/\b([0-9a-f]{32})\b/i)?.[1];
  const fromAction = text.match(
    /notification\.action',\s*<\[\('((?:\\'|[^'])*)'/,
  );
  const fromId = text.match(/'id':\s*<'((?:\\'|[^'])*)'>/);
  const phoneId = unescapeQuoted(fromAction?.[1] ?? fromId?.[1] ?? "");
  return {
    deviceId,
    phoneId: phoneId || undefined,
  };
}

export type Delivery = "show" | "cooldown" | "muted";

export function decideDelivery(opts: {
  now: number;
  cooldownMs: number;
  seenAt?: number;
  muted: boolean;
}): Delivery {
  if (opts.muted) return "muted";
  if (
    opts.cooldownMs > 0 &&
    opts.seenAt != null &&
    opts.now - opts.seenAt < opts.cooldownMs
  ) {
    return "cooldown";
  }
  return "show";
}

export function pruneSeen(
  seen: Record<string, number>,
  now: number,
  maxAgeMs: number,
): Record<string, number> {
  const next: Record<string, number> = {};
  for (const [key, at] of Object.entries(seen)) {
    if (typeof at !== "number" || now - at >= maxAgeMs) continue;
    next[key] = at;
  }
  return next;
}
