import { basename, dirname } from "node:path";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Action,
  ActionPanel,
  closeMainWindow,
  Color,
  Form,
  getPreferenceValues,
  Grid,
  Icon,
  openExtensionPreferences,
  showToast,
  Toast,
  useNavigation,
} from "@vicinae/api";
import {
  activeImagePaths,
  clearCache,
  clearColor,
  ensureDaemon,
  errMessage,
  killDaemon,
  normalizeResize,
  normalizeTransition,
  pause,
  pickRandom,
  prefBool,
  queryOutputs,
  restore,
  setImage,
  unpause,
  type AwwwPreferences,
  type OutputInfo,
} from "./awww";
import {
  formatOutputSubtitle,
  getPrefs,
  listWallpapers,
  type Wallpaper,
  wallpaperRoots,
} from "./library";

const ALL_OUTPUTS = "__all__";

type Preferences = AwwwPreferences;

async function maybeClose() {
  if (prefBool(getPrefs().closeOnSet, true)) {
    await closeMainWindow();
  }
}

function PickFileForm({
  outputs,
  onSet,
}: {
  outputs: string;
  onSet: () => void;
}) {
  const { pop } = useNavigation();
  const prefs = getPreferenceValues<Preferences>();

  const onSubmit = async (values: { picker?: string[]; path?: string }) => {
    const raw = (values.picker?.[0] || values.path || "").trim();
    const path = raw.startsWith("file://")
      ? decodeURIComponent(raw.slice("file://".length))
      : raw;
    if (!path) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Pick an image",
      });
      return;
    }
    try {
      await setImage({
        path,
        outputs: outputs === ALL_OUTPUTS ? undefined : outputs,
        transition: prefs.transition,
        resize: prefs.resize,
      });
      await showToast({
        style: Toast.Style.Success,
        title: "Wallpaper set",
        message: basename(path),
      });
      onSet();
      pop();
      await maybeClose();
    } catch (err) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Failed to set wallpaper",
        message: errMessage(err),
      });
    }
  };

  return (
    <Form
      navigationTitle="Pick image"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Set Wallpaper"
            icon={Icon.Image}
            onSubmit={(v) => void onSubmit(v as { picker?: string[]; path?: string })}
          />
        </ActionPanel>
      }
    >
      <Form.Description text="Set any image path with awww (png/jpg/webp/gif…)." />
      <Form.FilePicker
        id="picker"
        title="Image"
        allowMultipleSelection={false}
        canChooseDirectories={false}
        canChooseFiles
      />
      <Form.TextField id="path" title="Or path" placeholder="/path/to/wall.png" />
    </Form>
  );
}

function ClearColorForm({
  outputs,
  onDone,
}: {
  outputs: string;
  onDone: () => void;
}) {
  const { pop } = useNavigation();

  const onSubmit = async (values: { color?: string }) => {
    const color = (values.color || "000000ff").replace(/^#/, "").trim();
    try {
      await clearColor(color, outputs === ALL_OUTPUTS ? undefined : outputs);
      await showToast({
        style: Toast.Style.Success,
        title: "Cleared to color",
        message: `#${color}`,
      });
      onDone();
      pop();
    } catch (err) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Clear failed",
        message: errMessage(err),
      });
    }
  };

  return (
    <Form
      navigationTitle="Clear color"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Clear"
            icon={Icon.Trash}
            onSubmit={(v) => void onSubmit(v as { color?: string })}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="color"
        title="Color (rrggbb[aa])"
        defaultValue="000000ff"
        placeholder="1a1b26ff"
      />
    </Form>
  );
}

export default function WallpapersCommand() {
  const { push } = useNavigation();
  const prefs = getPreferenceValues<Preferences>();
  const transition = normalizeTransition(prefs.transition);
  const resize = normalizeResize(prefs.resize);

  const [loading, setLoading] = useState(true);
  const [walls, setWalls] = useState<Wallpaper[]>([]);
  const [outputs, setOutputs] = useState<OutputInfo[]>([]);
  const [daemonOk, setDaemonOk] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedOutput, setSelectedOutput] = useState(ALL_OUTPUTS);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const listed = await listWallpapers();
      setWalls(listed);

      try {
        await ensureDaemon();
        const outs = await queryOutputs();
        setOutputs(outs);
        setDaemonOk(true);
        setError(null);
      } catch (err) {
        setOutputs([]);
        setDaemonOk(false);
        setError(errMessage(err));
      }
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const active = useMemo(() => activeImagePaths(outputs), [outputs]);
  const outputArg =
    selectedOutput === ALL_OUTPUTS ? undefined : selectedOutput;

  const applyPath = async (path: string, toastTitle = "Wallpaper set") => {
    setLoading(true);
    try {
      await setImage({
        path,
        outputs: outputArg,
        transition,
        resize,
      });
      const outs = await queryOutputs();
      setOutputs(outs);
      setDaemonOk(true);
      await showToast({
        style: Toast.Style.Success,
        title: toastTitle,
        message:
          selectedOutput === ALL_OUTPUTS
            ? basename(path)
            : `${basename(path)} → ${selectedOutput}`,
      });
      await maybeClose();
    } catch (err) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Failed to set wallpaper",
        message: errMessage(err),
      });
    } finally {
      setLoading(false);
    }
  };

  const runDaemonAction = async (
    title: string,
    fn: () => Promise<void>,
  ) => {
    setLoading(true);
    try {
      await fn();
      try {
        const outs = await queryOutputs();
        setOutputs(outs);
        setDaemonOk(true);
      } catch {
        setDaemonOk(false);
        setOutputs([]);
      }
      await showToast({ style: Toast.Style.Success, title });
    } catch (err) {
      await showToast({
        style: Toast.Style.Failure,
        title: `${title} failed`,
        message: errMessage(err),
      });
    } finally {
      setLoading(false);
    }
  };

  const onRandom = async () => {
    const pick = pickRandom(walls);
    if (!pick) {
      await showToast({
        style: Toast.Style.Failure,
        title: "No wallpapers found",
        message: wallpaperRoots().join(", "),
      });
      return;
    }
    await applyPath(pick.path, "Random wallpaper");
  };

  const sections = useMemo(() => {
    const byDir = new Map<string, Wallpaper[]>();
    for (const w of walls) {
      const list = byDir.get(w.dir) ?? [];
      list.push(w);
      byDir.set(w.dir, list);
    }
    return [...byDir.entries()];
  }, [walls]);

  const daemonActions = (
    <>
      <Action
        title="Random Wallpaper"
        icon={Icon.Shuffle}
        shortcut={{ modifiers: ["cmd"], key: "r" }}
        onAction={() => void onRandom()}
      />
      <Action
        title="Pick File…"
        icon={Icon.Folder}
        shortcut={{ modifiers: ["cmd"], key: "o" }}
        onAction={() =>
          push(
            <PickFileForm
              outputs={selectedOutput}
              onSet={() => void refresh()}
            />,
          )
        }
      />
      <Action
        title="Restore Last"
        icon={Icon.Undo}
        onAction={() =>
          void runDaemonAction("Restored", () => restore(outputArg))
        }
      />
      <Action
        title="Pause Animations"
        icon={Icon.Pause}
        onAction={() => void runDaemonAction("Paused", pause)}
      />
      <Action
        title="Unpause Animations"
        icon={Icon.Play}
        onAction={() => void runDaemonAction("Unpaused", unpause)}
      />
      <Action
        title="Clear to Color…"
        icon={Icon.Trash}
        onAction={() =>
          push(
            <ClearColorForm
              outputs={selectedOutput}
              onDone={() => void refresh()}
            />,
          )
        }
      />
      <Action
        title="Start Daemon"
        icon={Icon.Power}
        onAction={() =>
          void runDaemonAction("Daemon running", ensureDaemon)
        }
      />
      <Action
        title="Clear Cache"
        icon={Icon.Trash}
        onAction={() => void runDaemonAction("Cache cleared", clearCache)}
      />
      <Action
        title="Kill Daemon"
        icon={Icon.XMarkCircle}
        style={Action.Style.Destructive}
        onAction={() => void runDaemonAction("Daemon killed", killDaemon)}
      />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={{ modifiers: ["cmd"], key: "." }}
        onAction={() => void refresh()}
      />
      <Action
        title="Open Extension Preferences"
        icon={Icon.Cog}
        onAction={() => void openExtensionPreferences()}
      />
    </>
  );

  if (!loading && walls.length === 0) {
    return (
      <Grid
        isLoading={loading}
        searchBarPlaceholder="Search wallpapers…"
        navigationTitle="Wallpapers"
        columns={4}
        aspectRatio="16/9"
        fit={Grid.Fit.Fill}
        inset={Grid.Inset.Small}
        searchBarAccessory={
          <Grid.Dropdown
            tooltip="Output"
            value={selectedOutput}
            onChange={setSelectedOutput}
          >
            <Grid.Dropdown.Item title="All outputs" value={ALL_OUTPUTS} />
            {outputs.map((o) => (
              <Grid.Dropdown.Item
                key={o.name}
                title={o.name}
                value={o.name}
                keywords={[o.name]}
              />
            ))}
          </Grid.Dropdown>
        }
      >
        <Grid.EmptyView
          icon={Icon.Image}
          title="No wallpapers found"
          description={
            error
              ? error
              : `Looked in: ${wallpaperRoots().join(", ")}\nSet directories in preferences, or pick a file.`
          }
          actions={<ActionPanel>{daemonActions}</ActionPanel>}
        />
      </Grid>
    );
  }

  return (
    <Grid
      isLoading={loading}
      searchBarPlaceholder="Search wallpapers…"
      navigationTitle={
        daemonOk
          ? `Wallpapers · ${transition}/${resize}`
          : "Wallpapers · daemon?"
      }
      columns={4}
      aspectRatio="16/9"
      fit={Grid.Fit.Fill}
      inset={Grid.Inset.Small}
      searchBarAccessory={
        <Grid.Dropdown
          tooltip="Output"
          value={selectedOutput}
          onChange={setSelectedOutput}
        >
          <Grid.Dropdown.Item title="All outputs" value={ALL_OUTPUTS} />
          {outputs.map((o) => (
            <Grid.Dropdown.Item
              key={o.name}
              title={`${o.name} · ${formatOutputSubtitle(o)}`}
              value={o.name}
              keywords={[o.name]}
            />
          ))}
        </Grid.Dropdown>
      }
    >
      {error && !daemonOk ? (
        <Grid.Section title="Daemon">
          <Grid.Item
            title="awww-daemon not ready"
            subtitle={error}
            content={{ source: Icon.Exclamationmark, tintColor: Color.Orange }}
            actions={
              <ActionPanel>
                <Action
                  title="Start Daemon"
                  icon={Icon.Power}
                  onAction={() =>
                    void runDaemonAction("Daemon running", ensureDaemon)
                  }
                />
                {daemonActions}
              </ActionPanel>
            }
          />
        </Grid.Section>
      ) : null}

      {sections.map(([dir, items]) => (
        <Grid.Section
          key={dir}
          title={basename(dir) || dir}
          subtitle={`${items.length} · ${dir}`}
        >
          {items.map((w) => {
            const isActive = active.has(w.path);
            return (
              <Grid.Item
                key={w.path}
                id={w.path}
                title={w.name}
                subtitle={dirname(w.path) === dir ? undefined : dirname(w.path)}
                content={w.path}
                keywords={[w.name, w.path, dir]}
                accessory={
                  isActive
                    ? { icon: Icon.Checkmark, tooltip: "Currently set" }
                    : undefined
                }
                actions={
                  <ActionPanel>
                    <Action
                      title={
                        selectedOutput === ALL_OUTPUTS
                          ? "Set Wallpaper"
                          : `Set on ${selectedOutput}`
                      }
                      icon={Icon.Desktop}
                      onAction={() => void applyPath(w.path)}
                    />
                    {daemonActions}
                    <Action.CopyToClipboard
                      title="Copy Path"
                      content={w.path}
                      shortcut={{ modifiers: ["cmd"], key: "c" }}
                    />
                    <Action.ShowInFinder
                      path={w.path}
                      shortcut={{ modifiers: ["cmd"], key: "f" }}
                    />
                  </ActionPanel>
                }
              />
            );
          })}
        </Grid.Section>
      ))}
    </Grid>
  );
}
