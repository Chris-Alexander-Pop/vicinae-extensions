import {
  environment,
  getPreferenceValues,
  LaunchType,
  showToast,
  Toast,
  updateCommandMetadata,
} from "@vicinae/api";
import { commitDnd, loadControlState, syncCooldownMinutes } from "./control";
import {
  backendLabel,
  detectNotifBackend,
  type NotifBackend,
} from "./daemon";
import { formatDndStatus } from "./dnd";
import { ensureWatcher } from "./spawn-watch";
import type { DndState } from "./store";

type Preferences = {
  duplicateCooldownMinutes?: string;
};

function isBackgroundLaunch(): boolean {
  const launchType = environment.launchType as string | undefined;
  return launchType === LaunchType.Background || launchType === "background";
}

async function publishStatus(prefs: DndState, backend: NotifBackend) {
  await updateCommandMetadata({
    subtitle: `${formatDndStatus(prefs)} · ${backendLabel(backend)}`,
  });
}

let inFlight: Promise<void> | null = null;

export default async function ToggleDndCommand() {
  ensureWatcher(__dirname);
  if (inFlight) {
    await inFlight;
    if (isBackgroundLaunch()) return;
  }

  const prefs = getPreferenceValues<Preferences>();

  const run = (async () => {
    try {
      await syncCooldownMinutes(prefs.duplicateCooldownMinutes);
      const backend = await detectNotifBackend();
      if (!backend) {
        try {
          await updateCommandMetadata({ subtitle: "No daemon" });
        } catch {
          // ignore
        }
        if (!isBackgroundLaunch()) {
          await showToast({
            style: Toast.Style.Failure,
            title: "No notification daemon",
            message: "Looked for swaync, dunst, mako, and GNOME banners.",
          });
        }
        return;
      }

      const before = await loadControlState(backend);
      if (isBackgroundLaunch()) {
        const after = await commitDnd(before, backend);
        await publishStatus(after, backend);
        return;
      }

      const toggled: DndState = { ...before, enabled: !before.enabled };
      const after = await commitDnd(toggled, backend);
      await publishStatus(after, backend);
      await showToast({
        style: Toast.Style.Success,
        title: formatDndStatus(after),
        message: `${backendLabel(backend)} · was ${formatDndStatus(before)}`,
      });
    } catch (err) {
      try {
        await updateCommandMetadata({ subtitle: "DND Error" });
      } catch {
        // ignore
      }
      if (!isBackgroundLaunch()) {
        await showToast({
          style: Toast.Style.Failure,
          title: "DND toggle failed",
          message: err instanceof Error ? err.message : String(err),
        });
      }
    }
  })();

  inFlight = run.finally(() => {
    if (inFlight === run) inFlight = null;
  });
  await inFlight;
}
