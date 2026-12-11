import { parseCooldownMinutes } from "./cooldown";
import { dndBlocksNow } from "./dnd";
import {
  applyDaemonDnd,
  readDaemonDnd,
  type NotifBackend,
} from "./daemon";
import {
  hasDndFile,
  loadDnd,
  loadFilter,
  saveDnd,
  saveFilter,
  type DndState,
} from "./store";

export async function syncCooldownMinutes(raw: string | undefined): Promise<number> {
  const minutes = parseCooldownMinutes(raw ?? "");
  const filter = await loadFilter();
  if (filter.cooldownMinutes !== minutes) {
    await saveFilter({ ...filter, cooldownMinutes: minutes });
  }
  return minutes;
}

export async function loadControlState(backend: NotifBackend): Promise<DndState> {
  const state = await loadDnd();
  if (await hasDndFile()) return state;
  try {
    return { ...state, enabled: await readDaemonDnd(backend) };
  } catch {
    return state;
  }
}

export async function commitDnd(
  state: DndState,
  backend: NotifBackend,
): Promise<DndState> {
  const block = dndBlocksNow(state);
  const next = block === state.lastPushed ? state : { ...state, lastPushed: block };
  if (block !== state.lastPushed) {
    await applyDaemonDnd(backend, block);
  }
  const current = await loadDnd();
  if (JSON.stringify(current) !== JSON.stringify(next)) {
    await saveDnd(next);
  }
  return next;
}
