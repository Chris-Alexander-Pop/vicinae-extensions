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
import { activateWifi, deleteWifi, disconnectWifi, listSaved, loadWifi } from "./nm/client";
import { draftForHidden, draftFromLoaded } from "./nm/profile";
import type { SavedWifi } from "./nm/types";

export default function ManageSavedNetworks() {
  const { push } = useNavigation();
  const [networks, setNetworks] = useState<SavedWifi[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = async () => {
    setLoading(true);
    setError(null);
    try {
      setNetworks(await listSaved());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load saved networks");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const connect = async (network: SavedWifi) => {
    await showToast({ style: Toast.Style.Animated, title: "Connecting…", message: network.id });
    try {
      await activateWifi(network.uuid);
      await showToast({ style: Toast.Style.Success, title: "Connected", message: network.id });
      await refresh();
    } catch (err) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could not connect",
        message: err instanceof Error ? err.message : "Unknown error",
      });
    }
  };

  const edit = async (uuid: string) => {
    try {
      const loaded = await loadWifi(uuid);
      push(<ConnectionForm initial={draftFromLoaded(loaded)} mode="full" onSaved={() => void refresh()} />);
    } catch (err) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could not open settings",
        message: err instanceof Error ? err.message : "Unknown error",
      });
    }
  };

  const forget = async (network: SavedWifi) => {
    const confirmed = await confirmAlert({
      title: `Forget ${network.id}?`,
      message: "This removes the saved network and its keyring password.",
      primaryAction: { title: "Forget", style: Alert.ActionStyle.Destructive },
      dismissAction: { title: "Cancel" },
    });
    if (!confirmed) return;
    try {
      await deleteWifi(network.uuid);
      await showToast({ style: Toast.Style.Success, title: "Forgotten", message: network.id });
      await refresh();
    } catch (err) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could not forget",
        message: err instanceof Error ? err.message : "Unknown error",
      });
    }
  };

  const disconnect = async () => {
    await showToast({ style: Toast.Style.Animated, title: "Disconnecting…" });
    try {
      await disconnectWifi();
      await showToast({ style: Toast.Style.Success, title: "Disconnected" });
      await refresh();
    } catch (err) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could not disconnect",
        message: err instanceof Error ? err.message : "Unknown error",
      });
    }
  };

  if (error) {
    return (
      <List searchBarPlaceholder="Search saved networks">
        <List.EmptyView
          title="Could not load networks"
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
    <List searchBarPlaceholder="Search saved networks" isShowingDetail isLoading={loading}>
      {networks.length === 0 && !loading ? (
        <List.EmptyView
          title="No saved networks"
          description="Connect to a network and it will show up here."
          icon={Icon.Wifi}
          actions={
            <ActionPanel>
              <Action
                title="New connection"
                icon={Icon.Plus}
                onAction={() =>
                  push(<ConnectionForm initial={draftForHidden()} mode="full" onSaved={() => void refresh()} />)
                }
              />
            </ActionPanel>
          }
        />
      ) : (
        <List.Section title={`Saved networks (${networks.length})`}>
          {networks.map((network) => (
            <List.Item
              key={network.uuid}
              title={network.id}
              subtitle={network.ssid !== network.id ? network.ssid : undefined}
              icon={{
                source: network.active ? Icon.CheckCircle : Icon.Wifi,
                tintColor: network.active ? Color.Green : Color.SecondaryText,
              }}
              accessories={[
                { text: securityLabel(network.security) },
                ...(network.secretStorage === "keyring"
                  ? [{ text: "Keyring" }]
                  : network.secretStorage === "profile"
                    ? [{ text: "Saved" }]
                    : []),
              ]}
              detail={
                <List.Item.Detail
                  markdown={`# ${network.id}`}
                  metadata={
                    <List.Item.Detail.Metadata>
                      <List.Item.Detail.Metadata.Label title="Network name" text={network.ssid || "—"} />
                      <List.Item.Detail.Metadata.Label title="Security" text={securityLabel(network.security)} />
                      <List.Item.Detail.Metadata.Label
                        title="Password"
                        text={
                          network.secretStorage === "keyring"
                            ? "Keyring"
                            : network.secretStorage === "profile"
                              ? "NetworkManager"
                              : "None"
                        }
                      />
                      <List.Item.Detail.Metadata.Label title="Hidden" text={network.hidden ? "Yes" : "No"} />
                      <List.Item.Detail.Metadata.Separator />
                      <List.Item.Detail.Metadata.Label title="UUID" text={network.uuid} />
                      {network.active && (
                        <List.Item.Detail.Metadata.Label
                          title="Status"
                          text="Connected"
                          icon={{ source: Icon.CheckCircle, tintColor: Color.Green }}
                        />
                      )}
                    </List.Item.Detail.Metadata>
                  }
                />
              }
              actions={
                <ActionPanel>
                  {network.active ? (
                    <Action
                      title="Disconnect"
                      icon={Icon.XMarkCircle}
                      onAction={() => void disconnect()}
                      shortcut={{ modifiers: ["cmd"], key: "d" }}
                    />
                  ) : (
                    <Action title="Connect" icon={Icon.Wifi} onAction={() => void connect(network)} />
                  )}
                  <Action
                    title="Edit connection"
                    icon={Icon.Pencil}
                    onAction={() => void edit(network.uuid)}
                    shortcut={{ modifiers: ["cmd"], key: "e" }}
                  />
                  <Action
                    title="New connection"
                    icon={Icon.Plus}
                    onAction={() =>
                      push(<ConnectionForm initial={draftForHidden()} mode="full" onSaved={() => void refresh()} />)
                    }
                  />
                  <Action
                    title="Forget network"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    onAction={() => void forget(network)}
                    shortcut={{ modifiers: ["cmd"], key: "delete" }}
                  />
                  <Action.CopyToClipboard title="Copy name" content={network.id} shortcut={{ modifiers: ["cmd"], key: "c" }} />
                  <Action
                    title="Refresh"
                    icon={Icon.ArrowClockwise}
                    onAction={() => void refresh()}
                    shortcut={{ modifiers: ["cmd"], key: "r" }}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}
