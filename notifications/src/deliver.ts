import { decideDelivery, notificationKey, pruneSeen } from "./cooldown";
import type { StoredNote } from "./store";

const INBOX_LIMIT = 80;
const SEEN_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export type Arrival = {
  id: number;
  app: string;
  summary: string;
  body: string;
  at: number;
  valent: boolean;
  deviceId?: string;
  phoneId?: string;
};

export type ArrivalState = {
  items: StoredNote[];
  seen: Record<string, number>;
  mutedKeys: readonly string[];
  cooldownMs: number;
};

export function applyArrival(
  state: ArrivalState,
  arrival: Arrival,
): { state: ArrivalState; close: boolean; delivery: ReturnType<typeof decideDelivery> } {
  const key = notificationKey(arrival.app, arrival.summary, arrival.body);
  const delivery = decideDelivery({
    now: arrival.at,
    cooldownMs: state.cooldownMs,
    seenAt: state.seen[key],
    muted: state.mutedKeys.includes(key),
  });
  const seen = pruneSeen(
    { ...state.seen, [key]: arrival.at },
    arrival.at,
    Math.max(state.cooldownMs * 4, SEEN_MAX_AGE_MS),
  );
  const note: StoredNote = {
    id: arrival.id,
    key,
    app: arrival.app,
    summary: arrival.summary,
    body: arrival.body,
    at: arrival.at,
    valent: arrival.valent,
    deviceId: arrival.deviceId,
    phoneId: arrival.phoneId,
    repeats: 0,
  };
  return {
    delivery,
    close: delivery !== "show",
    state: {
      ...state,
      seen,
      items: mergeInbox(state.items, note, delivery === "show"),
    },
  };
}

function mergeInbox(items: StoredNote[], note: StoredNote, show: boolean): StoredNote[] {
  const idx = items.findIndex((item) => item.key === note.key);
  if (idx === -1) {
    if (!show) return items;
    return [note, ...items].slice(0, INBOX_LIMIT);
  }
  const prev = items[idx];
  const next: StoredNote = {
    ...prev,
    id: note.id,
    app: note.app,
    summary: note.summary,
    body: note.body,
    valent: note.valent || prev.valent,
    deviceId: note.deviceId ?? prev.deviceId,
    phoneId: note.phoneId ?? prev.phoneId,
    at: show ? note.at : prev.at,
    repeats: show ? 0 : prev.repeats + 1,
  };
  const rest = items.filter((item) => item.key !== note.key);
  return [next, ...rest].slice(0, INBOX_LIMIT);
}
