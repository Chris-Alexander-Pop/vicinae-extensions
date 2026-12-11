import { useCallback, useEffect, useState } from "react";
import {
  Action,
  ActionPanel,
  Color,
  confirmAlert,
  getPreferenceValues,
  Icon,
  List,
  showToast,
  Toast,
  updateCommandMetadata,
  type Keyboard,
} from "@vicinae/api";
import { commitDnd, loadControlState, syncCooldownMinutes } from "./control";
import {
  backendLabel,
  closeNotification,
  detectNotifBackend,
  type NotifBackend,
} from "./daemon";
import {
  formatDndDetail,
  formatDndStatus,
  withToggledManual,
  withToggledSchedule,
} from "./dnd";
import { ScheduleForm } from "./schedule-form";
import { ensureWatcher } from "./spawn-watch";
import {
  loadFilter,
  loadInbox,
  saveFilter,
  saveInbox,
  type DndState,
  type MuteEntry,
  type StoredNote,
} from "./store";
import { closeValentNotification } from "./valent";
import { DEFAULT_DND, type DndPrefs } from "./types";

type Preferences = {
  duplicateCooldownMinutes?: string;
};

const SHORTCUT_REFRESH: Keyboard.Shortcut = { modifiers: ["ctrl"], key: "r" };
const SHORTCUT_DND: Keyboard.Shortcut = { modifiers: ["ctrl"], key: "d" };
const SHORTCUT_CLEAR: Keyboard.Shortcut = {
  modifiers: ["ctrl"],
  key: "backspace",
};

function dndIcon(prefs: DndState) {
  if (prefs.enabled) {
    return { source: Icon.BellDisabled, tintColor: Color.Red };
  }
  return { source: Icon.Moon, tintColor: Color.Purple };
}

function failToast(title: string, err: unknown) {
  return showToast({
    style: Toast.Style.Failure,
    title,
    message: err instanceof Error ? err.message : String(err),
  });
}

function noteLabel(note: StoredNote): string {
  return note.summary || note.app || "notification";
}

export default function InboxCommand() {
  const prefs = getPreferenceValues<Preferences>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [backend, setBackend] = useState<NotifBackend | null>(null);
  const [dnd, setDnd] = useState<DndState>({ ...DEFAULT_DND, lastPushed: null });
  const [items, setItems] = useState<StoredNote[]>([]);
  const [muted, setMuted] = useState<MuteEntry[]>([]);
  const [cooldownMinutes, setCooldownMinutes] = useState(30);

  const refresh = useCallback(async (announce: boolean) => {
    ensureWatcher(__dirname);
    try {
      const minutes = await syncCooldownMinutes(prefs.duplicateCooldownMinutes);
      const [nextBackend, nextItems, filter] = await Promise.all([
        detectNotifBackend(),
        loadInbox(),
        loadFilter(),
      ]);
      setBackend(nextBackend);
      setItems(nextItems);
      setMuted(filter.muted);
      setCooldownMinutes(minutes);
      if (!nextBackend) {
        setError("Looked for swaync, dunst, mako, and GNOME banners.");
        return;
      }
      const nextDnd = await commitDnd(await loadControlState(nextBackend), nextBackend);
      setDnd(nextDnd);
      setError(null);
      try {
        await updateCommandMetadata({
          subtitle: `${formatDndStatus(nextDnd)} · ${backendLabel(nextBackend)}`,
        });
      } catch {
        // root search metadata is best-effort from a view
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to read notifications";
      setError(message);
      if (announce) await failToast("Notifications failed", err);
    } finally {
      setLoading(false);
    }
  }, [prefs.duplicateCooldownMinutes]);

  useEffect(() => {
    void refresh(true);
    const timer = setInterval(() => {
      void refresh(false);
    }, 2_000);
    return () => clearInterval(timer);
  }, [refresh]);

  const saveDnd = async (next: DndPrefs, toastTitle: string) => {
    if (!backend) return;
    setLoading(true);
    try {
      const saved = await commitDnd(
        { ...dnd, ...next, lastPushed: dnd.lastPushed },
        backend,
      );
      setDnd(saved);
      await showToast({ style: Toast.Style.Success, title: toastTitle });
    } catch (err) {
      await failToast("Failed to update DND", err);
    } finally {
      setLoading(false);
    }
  };

  const onToggleDnd = () =>
    void saveDnd(withToggledManual(dnd), dnd.enabled ? "DND Off" : "DND On");

  const onToggleSchedule = () =>
    void saveDnd(
      withToggledSchedule(dnd),
      dnd.schedule_enabled ? "Schedule off" : "Schedule on",
    );

  const onDismiss = async (note: StoredNote) => {
    setLoading(true);
    try {
      await closeNotification(note.id);
    } catch {
      // already gone
    }
    try {
      const next = (await loadInbox()).filter((item) => item.key !== note.key);
      await saveInbox(next);
      setItems(next);
    } catch (err) {
      await failToast("Failed to dismiss", err);
    } finally {
      setLoading(false);
    }
  };

  const onClearAll = async () => {
    if (items.length === 0) return;
    const ok = await confirmAlert({
      title: "Clear all notifications?",
      message: `${items.length} item${items.length === 1 ? "" : "s"} will be closed.`,
      primaryAction: { title: "Clear all" },
    });
    if (!ok) return;
    setLoading(true);
    try {
      await Promise.all(
        items.map(async (item) => {
          try {
            await closeNotification(item.id);
          } catch {
            // already gone
          }
        }),
      );
      await saveInbox([]);
      setItems([]);
      await showToast({ style: Toast.Style.Success, title: "Inbox cleared" });
    } catch (err) {
      await failToast("Failed to clear inbox", err);
    } finally {
      setLoading(false);
    }
  };

  const onMute = async (note: StoredNote) => {
    setLoading(true);
    try {
      const filter = await loadFilter();
      if (!filter.muted.some((entry) => entry.key === note.key)) {
        filter.muted = [
          ...filter.muted,
          {
            key: note.key,
            label: noteLabel(note),
            deviceId: note.deviceId,
            phoneId: note.phoneId,
          },
        ];
        await saveFilter(filter);
      }
      setMuted(filter.muted);
      if (note.valent && note.deviceId && note.phoneId) {
        await closeValentNotification(note.deviceId, note.phoneId);
      }
      try {
        await closeNotification(note.id);
      } catch {
        // already gone
      }
      const next = (await loadInbox()).filter((item) => item.key !== note.key);
      await saveInbox(next);
      setItems(next);
      await showToast({
        style: Toast.Style.Success,
        title: note.valent ? `Muted on Valent` : "Muted",
        message:
          note.valent && note.phoneId
            ? "Dismissed on the phone and silenced here"
            : note.valent
              ? "Silenced here. The phone id was not on this notification, so Valent can still resend it once."
              : "Duplicates of this notification stay closed",
      });
    } catch (err) {
      await failToast("Failed to mute", err);
    } finally {
      setLoading(false);
    }
  };

  const onUnmute = async (entry: MuteEntry) => {
    setLoading(true);
    try {
      const filter = await loadFilter();
      filter.muted = filter.muted.filter((item) => item.key !== entry.key);
      await saveFilter(filter);
      setMuted(filter.muted);
      await showToast({
        style: Toast.Style.Success,
        title: `Unmuted ${entry.label}`,
      });
    } catch (err) {
      await failToast("Failed to unmute", err);
    } finally {
      setLoading(false);
    }
  };

  if (error && !backend) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.Exclamationmark}
          title="No notification daemon"
          description={error}
        />
      </List>
    );
  }

  const status = formatDndStatus(dnd);
  const daemon = backend ? backendLabel(backend) : "daemon";
  const dndActions = (
    <ActionPanel>
      <Action
        title={dnd.enabled ? "Turn DND Off" : "Turn DND On"}
        icon={dnd.enabled ? Icon.Bell : Icon.BellDisabled}
        shortcut={SHORTCUT_DND}
        onAction={onToggleDnd}
      />
      <Action
        title={dnd.schedule_enabled ? "Disable Schedule" : "Enable Schedule"}
        icon={Icon.Clock}
        onAction={onToggleSchedule}
      />
      <Action.Push
        title="Edit Quiet Hours"
        icon={Icon.Pencil}
        target={
          <ScheduleForm
            prefs={dnd}
            onSave={async (next) => {
              if (!backend) return;
              const saved = await commitDnd(
                { ...dnd, ...next, lastPushed: dnd.lastPushed },
                backend,
              );
              setDnd(saved);
            }}
          />
        }
      />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={SHORTCUT_REFRESH}
        onAction={() => void refresh(true)}
      />
    </ActionPanel>
  );

  return (
    <List
      isLoading={loading}
      searchBarPlaceholder="Filter notifications..."
      navigationTitle={`Notifications · ${status}`}
    >
      <List.Section title={`Do not disturb · ${daemon}`}>
        <List.Item
          title={status}
          subtitle={formatDndDetail(dnd)}
          icon={dndIcon(dnd)}
          keywords={["dnd", "quiet", "silence", "do not disturb"]}
          accessories={
            dnd.schedule_enabled
              ? [{ text: `${dnd.start_time} to ${dnd.end_time}` }]
              : undefined
          }
          actions={dndActions}
        />
        <List.Item
          title="Duplicate cooldown"
          subtitle={
            cooldownMinutes === 0
              ? "Off. Identical notifications are shown every time."
              : `Identical notifications are closed for ${cooldownMinutes} min. Valent repeats can be muted on the phone.`
          }
          icon={Icon.Clock}
          accessories={[{ text: cooldownMinutes === 0 ? "Off" : `${cooldownMinutes}m` }]}
          actions={dndActions}
        />
      </List.Section>

      <List.Section title={items.length ? `Inbox · ${items.length}` : "Inbox"}>
        {items.length === 0 ? (
          <List.Item
            title="No notifications"
            subtitle="New desktop notifications show up here. Repeats inside the cooldown are closed."
            icon={Icon.Bell}
            actions={
              <ActionPanel>
                <Action
                  title="Refresh"
                  icon={Icon.ArrowClockwise}
                  shortcut={SHORTCUT_REFRESH}
                  onAction={() => void refresh(true)}
                />
              </ActionPanel>
            }
          />
        ) : (
          items.map((item) => {
            const accessories: List.Item.Accessory[] = [];
            if (item.valent) accessories.push({ text: "Valent" });
            if (item.repeats > 0) accessories.push({ text: `×${item.repeats + 1}` });
            return (
              <List.Item
                key={item.key}
                title={item.summary || "(no title)"}
                subtitle={item.body ? `${item.app} · ${item.body}` : item.app}
                icon={
                  item.valent
                    ? { source: Icon.Phone, tintColor: Color.Blue }
                    : { source: Icon.Bell, tintColor: Color.Blue }
                }
                keywords={[item.app, item.summary, item.body, item.valent ? "valent" : ""]}
                accessories={accessories}
                actions={
                  <NoteActions
                    item={item}
                    dnd={dnd}
                    onDismiss={onDismiss}
                    onClearAll={onClearAll}
                    onMute={onMute}
                    onToggleDnd={onToggleDnd}
                    onRefresh={() => void refresh(true)}
                    onSaveDnd={async (next) => {
                      if (!backend) return;
                      const saved = await commitDnd(
                        { ...dnd, ...next, lastPushed: dnd.lastPushed },
                        backend,
                      );
                      setDnd(saved);
                    }}
                  />
                }
              />
            );
          })
        )}
      </List.Section>

      {muted.length > 0 ? (
        <List.Section title="Muted">
          {muted.map((entry) => (
            <List.Item
              key={entry.key}
              title={entry.label}
              subtitle={
                entry.phoneId
                  ? "Muted. Dismissed through Valent when it was silenced."
                  : "Muted on this machine"
              }
              icon={{ source: Icon.SpeakerOff, tintColor: Color.Orange }}
              keywords={["mute", "unmute", entry.label, "valent"]}
              actions={
                <ActionPanel>
                  <Action
                    title={`Unmute ${entry.label}`}
                    icon={Icon.SpeakerOn}
                    onAction={() => void onUnmute(entry)}
                  />
                  <Action
                    title="Refresh"
                    icon={Icon.ArrowClockwise}
                    shortcut={SHORTCUT_REFRESH}
                    onAction={() => void refresh(true)}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ) : null}
    </List>
  );
}

function NoteActions({
  item,
  dnd,
  onDismiss,
  onClearAll,
  onMute,
  onToggleDnd,
  onRefresh,
  onSaveDnd,
}: {
  item: StoredNote;
  dnd: DndState;
  onDismiss: (note: StoredNote) => Promise<void>;
  onClearAll: () => Promise<void>;
  onMute: (note: StoredNote) => Promise<void>;
  onToggleDnd: () => void;
  onRefresh: () => void;
  onSaveDnd: (next: DndPrefs) => Promise<void>;
}) {
  const muteTitle =
    item.valent && item.phoneId ? "Mute on phone" : `Mute this notification`;
  return (
    <ActionPanel>
      <Action
        title="Dismiss"
        icon={Icon.XMarkCircle}
        onAction={() => void onDismiss(item)}
      />
      <Action
        title={muteTitle}
        icon={Icon.SpeakerOff}
        onAction={() => void onMute(item)}
      />
      <Action
        title="Clear All"
        icon={Icon.Trash}
        shortcut={SHORTCUT_CLEAR}
        onAction={() => void onClearAll()}
      />
      <Action
        title={dnd.enabled ? "Turn DND Off" : "Turn DND On"}
        icon={dnd.enabled ? Icon.Bell : Icon.BellDisabled}
        shortcut={SHORTCUT_DND}
        onAction={onToggleDnd}
      />
      <Action.Push
        title="Edit Quiet Hours"
        icon={Icon.Pencil}
        target={<ScheduleForm prefs={dnd} onSave={onSaveDnd} />}
      />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={SHORTCUT_REFRESH}
        onAction={onRefresh}
      />
    </ActionPanel>
  );
}
