import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Icon,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@vicinae/api";
import { useEffect, useState } from "react";
import { ConnectionForm } from "./components/connection-form";
import { securityLabel } from "./nm/classify";
import { activateWifi, applyWifi, deleteWifi, disconnectWifi, listSaved, loadWifi, scanWifi } from "./nm/client";
import { buildProfile, draftForHidden, draftForNetwork, draftFromLoaded, savedForSsid, signalIconName } from "./nm/profile";
import type { SavedWifi, VisibleNetwork } from "./nm/types";

function signalIcon(signal: number) {
  switch (signalIconName(signal)) {
    case "full":
      return Icon.FullSignal;
    case "3":
      return Icon.Signal3;
    case "2":
      return Icon.Signal2;
    case "1":
      return Icon.Signal1;
    default:
      return Icon.Signal0;
  }
}

export default function ScanWifi() {
  const { push } = useNavigation();
  const [networks, setNetworks] = useState<VisibleNetwork[]>([]);
  const [saved, setSaved] = useState<SavedWifi[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = async () => {
    setLoading(true);
    setError(null);
    try {
      const [found, stored] = await Promise.all([scanWifi(), listSaved().catch(() => [] as SavedWifi[])]);
      setNetworks(found);
      setSaved(stored);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Scan failed");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const fail = async (title: string, err: unknown) => {
    await showToast({
      style: Toast.Style.Failure,
      title,
      message: err instanceof Error ? err.message : "Unknown error",
    });
  };

  const disconnect = async () => {
    await showToast({ style: Toast.Style.Animated, title: "Disconnecting…" });
    try {
      await disconnectWifi();
      await showToast({ style: Toast.Style.Success, title: "Disconnected" });
      await refresh();
    } catch (err) {
      await fail("Could not disconnect", err);
    }
  };

  const openDraft = (network: VisibleNetwork, mode: "quick" | "full") => {
    push(
      <ConnectionForm
        initial={draftForNetwork(network.ssid, network.kind)}
        mode={mode}
        onSaved={() => void refresh()}
      />,
    );
  };

  const editSaved = async (uuid: string) => {
    try {
      const loaded = await loadWifi(uuid);
      push(<ConnectionForm initial={draftFromLoaded(loaded)} mode="full" onSaved={() => void refresh()} />);
    } catch (err) {
      await fail("Could not open settings", err);
    }
  };

  const connect = async (network: VisibleNetwork) => {
    const existing = network.ssid ? savedForSsid(saved, network.ssid) : undefined;
    if (existing) {
      await showToast({ style: Toast.Style.Animated, title: "Connecting…", message: existing.id });
      try {
        await activateWifi(existing.uuid);
        await showToast({ style: Toast.Style.Success, title: "Connected", message: existing.id });
        await refresh();
        return;
      } catch (err) {
        await fail("Saved connection failed", err);
        await editSaved(existing.uuid);
        return;
      }
    }

    if ((network.kind === "open" || network.kind === "owe") && network.ssid) {
      const built = buildProfile(draftForNetwork(network.ssid, network.kind));
      if (!built.ok) {
        await showToast({ style: Toast.Style.Failure, title: "Could not connect", message: built.error });
        return;
      }
      await showToast({ style: Toast.Style.Animated, title: "Connecting…", message: network.ssid });
      try {
        await applyWifi(built.built, true);
        await showToast({ style: Toast.Style.Success, title: "Connected", message: network.ssid });
        await refresh();
      } catch (err) {
        await fail("Could not connect", err);
      }
      return;
    }

    openDraft(network, "quick");
  };

  const forget = async (uuid: string, name: string) => {
    const confirmed = await confirmAlert({
      title: `Forget ${name}?`,
      message: "This removes the saved network and its keyring password.",
      primaryAction: { title: "Forget", style: Alert.ActionStyle.Destructive },
      dismissAction: { title: "Cancel" },
    });
    if (!confirmed) return;
    try {
      await deleteWifi(uuid);
      await showToast({ style: Toast.Style.Success, title: "Forgotten", message: name });
      await refresh();
    } catch (err) {
      await fail("Could not forget", err);
    }
  };

  const openHidden = () => {
    push(<ConnectionForm initial={draftForHidden()} mode="full" onSaved={() => void refresh()} />);
  };

  if (error) {
    return (
      <List searchBarPlaceholder="Search networks">
        <List.EmptyView
          title="Scan failed"
          description={error}
          icon={Icon.Exclamationmark}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={() => void refresh()} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return (
    <List searchBarPlaceholder="Search networks" isShowingDetail isLoading={loading}>
      {networks.length > 0 && <List.Section title={`Networks (${networks.length})`}>
        {networks.map((network) => {
          const savedProfile = network.ssid ? savedForSsid(saved, network.ssid) : undefined;
          const title = network.ssid || "Hidden network";
          return (
            <List.Item
              key={`${network.bssid}-${network.ssid}`}
              title={title}
              subtitle={savedProfile ? "Saved" : undefined}
              icon={{
                source: network.inUse ? Icon.CheckCircle : signalIcon(network.signal),
                tintColor: network.inUse ? Color.Green : Color.PrimaryText,
              }}
              accessories={[
                { text: `${network.signal}%` },
                {
                  icon: network.kind === "open" || network.kind === "owe" ? Icon.LockUnlocked : Icon.Lock,
                  tooltip: securityLabel(network.kind),
                },
              ]}
              detail={<NetworkDetail network={network} savedProfile={savedProfile} title={title} />}
              actions={
                <ActionPanel>
                  {network.inUse ? (
                    <Action
                      title="Disconnect"
                      icon={Icon.XMarkCircle}
                      onAction={() => void disconnect()}
                      shortcut={{ modifiers: ["cmd"], key: "d" }}
                    />
                  ) : (
                    <Action title="Connect" icon={Icon.Wifi} onAction={() => void connect(network)} />
                  )}
                  {savedProfile ? (
                    <Action
                      title="Edit connection"
                      icon={Icon.Pencil}
                      onAction={() => void editSaved(savedProfile.uuid)}
                      shortcut={{ modifiers: ["cmd"], key: "e" }}
                    />
                  ) : (
                    <Action
                      title="Connection settings"
                      icon={Icon.Cog}
                      onAction={() => openDraft(network, "full")}
                      shortcut={{ modifiers: ["cmd"], key: "e" }}
                    />
                  )}
                  <Action
                    title="Join hidden network"
                    icon={Icon.EyeDisabled}
                    onAction={openHidden}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "n" }}
                  />
                  {savedProfile && (
                    <Action
                      title="Forget network"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      onAction={() => void forget(savedProfile.uuid, savedProfile.id)}
                      shortcut={{ modifiers: ["cmd"], key: "delete" }}
                    />
                  )}
                  {network.ssid && (
                    <Action.CopyToClipboard
                      title="Copy network name"
                      content={network.ssid}
                      shortcut={{ modifiers: ["cmd"], key: "c" }}
                    />
                  )}
                  <Action.CopyToClipboard
                    title="Copy BSSID"
                    content={network.bssid}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "c" }}
                  />
                  <Action
                    title="Refresh"
                    icon={Icon.ArrowClockwise}
                    onAction={() => void refresh()}
                    shortcut={{ modifiers: ["cmd"], key: "r" }}
                  />
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>}
      {!loading && networks.length === 0 && (
        <List.EmptyView
          title="No networks"
          description="Wi-Fi is on, but nothing is in range."
          icon={Icon.Wifi}
          actions={
            <ActionPanel>
              <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={() => void refresh()} />
              <Action title="Join hidden network" icon={Icon.EyeDisabled} onAction={openHidden} />
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}

function NetworkDetail(props: { network: VisibleNetwork; savedProfile?: SavedWifi; title: string }) {
  const { network, savedProfile, title } = props;
  const storage =
    savedProfile?.secretStorage === "keyring"
      ? "Keyring"
      : savedProfile?.secretStorage === "profile"
        ? "NetworkManager"
        : "None";
  return (
    <List.Item.Detail
      markdown={`# ${title}`}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Label title="Signal" text={`${network.signal}%`} />
          <List.Item.Detail.Metadata.Label title="Security" text={network.security || securityLabel(network.kind)} />
          <List.Item.Detail.Metadata.Label title="Channel" text={String(network.channel)} />
          <List.Item.Detail.Metadata.Label title="Rate" text={network.rate || "—"} />
          <List.Item.Detail.Metadata.Label title="Access points" text={String(network.accessPoints)} />
          <List.Item.Detail.Metadata.Separator />
          <List.Item.Detail.Metadata.Label title="BSSID" text={network.bssid} />
          {network.inUse && (
            <List.Item.Detail.Metadata.Label
              title="Status"
              text="Connected"
              icon={{ source: Icon.CheckCircle, tintColor: Color.Green }}
            />
          )}
          {savedProfile && <List.Item.Detail.Metadata.Label title="Password" text={storage} />}
        </List.Item.Detail.Metadata>
      }
    />
  );
}
