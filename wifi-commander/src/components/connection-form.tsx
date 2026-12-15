import {
  Action,
  ActionPanel,
  Form,
  Icon,
  popToRoot,
  showToast,
  Toast,
  useNavigation,
} from "@vicinae/api";
import { useState } from "react";
import { isEnterprise, securityLabel } from "../nm/classify";
import { applyWifi } from "../nm/client";
import { applyPreset, buildProfile, presetForSsid } from "../nm/profile";
import type { PresetId, ProfileDraft } from "../nm/types";

type Mode = "quick" | "full";

interface ConnectionFormProps {
  initial: ProfileDraft;
  mode?: Mode;
  onSaved?: () => void;
}

const PRESETS: { id: PresetId; title: string }[] = [
  { id: "custom", title: "Custom" },
  { id: "eduroam-peap", title: "eduroam (PEAP)" },
  { id: "eduroam-ttls", title: "eduroam (TTLS)" },
];

export function ConnectionForm({ initial, mode = "quick", onSaved }: ConnectionFormProps) {
  const { push } = useNavigation();
  const editing = Boolean(initial.uuid);
  const [draft, setDraft] = useState(initial);
  const [preset, setPreset] = useState<PresetId>(presetForSsid(initial.ssid));
  const [busy, setBusy] = useState(false);

  const enterprise = isEnterprise(draft.security);
  const showInner = enterprise && (draft.eap === "peap" || draft.eap === "ttls");
  const showLoginPassword = !enterprise || draft.eap !== "tls";
  const showPassword = draft.security === "wpa-psk" || draft.security === "sae" || draft.security === "wep" || (enterprise && showLoginPassword);
  const full = mode === "full";

  const patch = (partial: Partial<ProfileDraft>) => setDraft((current) => ({ ...current, ...partial }));

  const save = async (activate: boolean) => {
    if (busy) return;
    const built = buildProfile(draft);
    if (!built.ok) {
      await showToast({ style: Toast.Style.Failure, title: "Check the form", message: built.error });
      return;
    }
    setBusy(true);
    await showToast({ style: Toast.Style.Animated, title: activate ? "Connecting…" : "Saving…" });
    try {
      await applyWifi(built.built, activate);
      await showToast({
        style: Toast.Style.Success,
        title: activate ? "Connected" : "Saved",
        message: draft.ssid,
      });
      onSaved?.();
      await popToRoot();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: activate ? "Could not connect" : "Could not save",
        message: error instanceof Error ? error.message : "Unknown error",
      });
    } finally {
      setBusy(false);
    }
  };

  const passwordTitle = enterprise ? "Password" : draft.security === "wep" ? "WEP key" : "Password";
  const passwordPlaceholder = draft.passwordOptional ? "Leave blank to keep the saved password" : "Password";

  return (
    <Form
      navigationTitle={editing ? `Edit ${draft.id || draft.ssid}` : `Connect to ${draft.ssid || "network"}`}
      isLoading={busy}
      enableDrafts={false}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={editing ? "Save" : "Connect"}
            icon={editing ? Icon.SaveDocument : Icon.Wifi}
            onSubmit={() => save(!editing)}
          />
          {editing && (
            <Action title="Save and connect" icon={Icon.Wifi} onAction={() => save(true)} />
          )}
          {!full && (
            <Action
              title="More settings"
              icon={Icon.Cog}
              shortcut={{ modifiers: ["cmd"], key: "." }}
              onAction={() =>
                push(<ConnectionForm initial={draft} mode="full" onSaved={onSaved} />)
              }
            />
          )}
        </ActionPanel>
      }
    >
      <Form.Description
        title={securityLabel(draft.security)}
        text={
          enterprise
            ? "Username, inner authentication, and a certificate check. The password goes to your keyring unless you choose otherwise."
            : "The password goes to your keyring unless you choose to connect before login."
        }
      />

      {full && (
        <Form.TextField
          id="id"
          title="Name"
          value={draft.id}
          onChange={(id) => patch({ id })}
          placeholder="Shown in the saved list"
          storeValue={false}
        />
      )}
      {(full || draft.hidden || !draft.ssid) && (
        <Form.TextField
          id="ssid"
          title="Network name"
          value={draft.ssid}
          onChange={(ssid) => patch({ ssid })}
          placeholder="SSID"
          storeValue={false}
        />
      )}
      {full && (
        <Form.Checkbox
          id="hidden"
          title="Hidden network"
          label="The name is not broadcast"
          value={draft.hidden}
          onChange={(hidden) => patch({ hidden })}
          storeValue={false}
        />
      )}
      {full && (
        <Form.Dropdown
          id="security"
          title="Security"
          value={draft.security}
          onChange={(security) => patch({ security: security as ProfileDraft["security"] })}
          storeValue={false}
        >
          <Form.Dropdown.Item title="Open" value="open" />
          <Form.Dropdown.Item title="Enhanced open" value="owe" />
          <Form.Dropdown.Item title="WPA/WPA2 Personal" value="wpa-psk" />
          <Form.Dropdown.Item title="WPA3 Personal" value="sae" />
          <Form.Dropdown.Item title="WEP" value="wep" />
          <Form.Dropdown.Item title="Enterprise" value="wpa-eap" />
          <Form.Dropdown.Item title="WPA3-Enterprise" value="wpa-eap-suite-b-192" />
        </Form.Dropdown>
      )}

      {enterprise && (
        <>
          <Form.Separator />
          <Form.Dropdown
            id="preset"
            title="Preset"
            value={preset}
            onChange={(value) => {
              const next = value as PresetId;
              setPreset(next);
              setDraft((current) => applyPreset(current, next));
            }}
            storeValue={false}
          >
            {PRESETS.map((item) => (
              <Form.Dropdown.Item key={item.id} title={item.title} value={item.id} />
            ))}
          </Form.Dropdown>
          <Form.Dropdown
            id="eap"
            title="Method"
            value={draft.eap}
            onChange={(eap) => {
              setPreset("custom");
              patch({ eap });
            }}
            storeValue={false}
          >
            <Form.Dropdown.Item title="PEAP" value="peap" />
            <Form.Dropdown.Item title="TTLS" value="ttls" />
            <Form.Dropdown.Item title="TLS" value="tls" />
            {draft.eap !== "peap" && draft.eap !== "ttls" && draft.eap !== "tls" && (
              <Form.Dropdown.Item title={draft.eap} value={draft.eap} />
            )}
          </Form.Dropdown>
          {showInner && (
            <Form.Dropdown
              id="phase2"
              title="Inner auth"
              value={draft.phase2Auth}
              onChange={(phase2Auth) => {
                setPreset("custom");
                patch({ phase2Auth });
              }}
              storeValue={false}
            >
              <Form.Dropdown.Item title="MSCHAPv2" value="mschapv2" />
              <Form.Dropdown.Item title="GTC" value="gtc" />
              <Form.Dropdown.Item title="PAP" value="pap" />
            </Form.Dropdown>
          )}
          <Form.TextField
            id="identity"
            title="Username"
            value={draft.identity}
            onChange={(identity) => patch({ identity })}
            placeholder="you@school.edu"
            storeValue={false}
          />
          {showLoginPassword && (
            <Form.PasswordField
              id="password"
              title={passwordTitle}
              value={draft.password}
              onChange={(password) => patch({ password })}
              placeholder={passwordPlaceholder}
              storeValue={false}
            />
          )}
          <Form.TextField
            id="anonymousIdentity"
            title="Anonymous identity"
            value={draft.anonymousIdentity}
            onChange={(anonymousIdentity) => patch({ anonymousIdentity })}
            placeholder="anonymous@school.edu"
            info="Sent before the tunnel exists. Often anonymous@your-school."
            storeValue={false}
          />
          <Form.Checkbox
            id="systemCaCerts"
            title="Certificates"
            label="Use system certificate authorities"
            value={draft.systemCaCerts}
            onChange={(systemCaCerts) => patch({ systemCaCerts, keepCaCert: systemCaCerts ? false : draft.keepCaCert })}
            storeValue={false}
          />
          <Form.FilePicker
            id="caCert"
            title="CA certificate"
            allowMultipleSelection={false}
            canChooseFiles
            canChooseDirectories={false}
            value={draft.caCertPath ? [draft.caCertPath] : []}
            onChange={(paths) => patch({ caCertPath: paths[0] ?? "", keepCaCert: false, systemCaCerts: paths[0] ? false : draft.systemCaCerts })}
            storeValue={false}
            info="Used instead of the system authorities when a file is chosen. The file is copied into the NetworkManager profile."
          />
          <Form.TextField
            id="domainSuffixMatch"
            title="Domain match"
            value={draft.domainSuffixMatch}
            onChange={(domainSuffixMatch) => patch({ domainSuffixMatch })}
            placeholder="radius.school.edu"
            info="The certificate must be for this domain."
            storeValue={false}
          />
          {draft.eap === "tls" && (
            <>
              <Form.FilePicker
                id="clientCert"
                title="Client certificate"
                allowMultipleSelection={false}
                value={draft.clientCertPath ? [draft.clientCertPath] : []}
                onChange={(paths) => patch({ clientCertPath: paths[0] ?? "", keepClientCert: false })}
                storeValue={false}
              />
              <Form.FilePicker
                id="privateKey"
                title="Private key"
                allowMultipleSelection={false}
                value={draft.privateKeyPath ? [draft.privateKeyPath] : []}
                onChange={(paths) => patch({ privateKeyPath: paths[0] ?? "", keepPrivateKey: false })}
                storeValue={false}
              />
              <Form.PasswordField
                id="privateKeyPassword"
                title="Key password"
                value={draft.privateKeyPassword}
                onChange={(privateKeyPassword) => patch({ privateKeyPassword })}
                placeholder={draft.privateKeyPasswordOptional ? "Leave blank to keep the saved key password" : "If the key is encrypted"}
                storeValue={false}
              />
            </>
          )}
        </>
      )}

      {showPassword && !enterprise && (
        <Form.PasswordField
          id="password"
          title={passwordTitle}
          value={draft.password}
          onChange={(password) => patch({ password })}
          placeholder={passwordPlaceholder}
          storeValue={false}
        />
      )}

      {(showPassword || (enterprise && draft.eap === "tls")) && (
        <Form.Checkbox
          id="saveBeforeLogin"
          title="Keyring"
          label="Also connect before login"
          value={draft.saveBeforeLogin}
          onChange={(saveBeforeLogin) => patch({ saveBeforeLogin })}
          info="Saves the password in NetworkManager so Wi-Fi can connect before you log in. Leave this off to keep it in your keyring."
          storeValue={false}
        />
      )}

      {full && (
        <>
          <Form.Separator />
          <Form.Description title="Network" text="Autoconnect, privacy, and IP settings." />
          <Form.Checkbox
            id="autoconnect"
            title="Autoconnect"
            label="Connect when this network is in range"
            value={draft.autoconnect}
            onChange={(autoconnect) => patch({ autoconnect })}
            storeValue={false}
          />
          <Form.TextField
            id="priority"
            title="Priority"
            value={String(draft.autoconnectPriority)}
            onChange={(value) => {
              const parsed = Number.parseInt(value, 10);
              patch({ autoconnectPriority: Number.isNaN(parsed) ? 0 : parsed });
            }}
            placeholder="0"
            info="Higher connects first when several saved networks are in range."
            storeValue={false}
          />
          <Form.Dropdown
            id="metered"
            title="Metered"
            value={draft.metered}
            onChange={(metered) => patch({ metered: metered as ProfileDraft["metered"] })}
            storeValue={false}
          >
            <Form.Dropdown.Item title="Automatic" value="auto" />
            <Form.Dropdown.Item title="Yes" value="yes" />
            <Form.Dropdown.Item title="No" value="no" />
          </Form.Dropdown>
          <Form.Dropdown
            id="mac"
            title="MAC address"
            value={draft.clonedMac}
            onChange={(clonedMac) => patch({ clonedMac: clonedMac as ProfileDraft["clonedMac"] })}
            storeValue={false}
          >
            <Form.Dropdown.Item title="Automatic" value="default" />
            <Form.Dropdown.Item title="Permanent" value="permanent" />
            <Form.Dropdown.Item title="Stable random" value="stable" />
            <Form.Dropdown.Item title="Random" value="random" />
          </Form.Dropdown>
          <Form.Dropdown
            id="ipv4"
            title="IPv4"
            value={draft.ipv4Method === "auto" || draft.ipv4Method === "manual" ? draft.ipv4Method : draft.ipv4Method}
            onChange={(ipv4Method) => patch({ ipv4Method })}
            storeValue={false}
          >
            <Form.Dropdown.Item title="Automatic" value="auto" />
            <Form.Dropdown.Item title="Manual" value="manual" />
            {draft.ipv4Method !== "auto" && draft.ipv4Method !== "manual" && (
              <Form.Dropdown.Item title={`Keep (${draft.ipv4Method})`} value={draft.ipv4Method} />
            )}
          </Form.Dropdown>
          {draft.ipv4Method === "manual" && (
            <>
              <Form.TextField
                id="ipv4Address"
                title="Address"
                value={draft.ipv4Address}
                onChange={(ipv4Address) => patch({ ipv4Address })}
                placeholder="192.168.1.20"
                storeValue={false}
              />
              <Form.TextField
                id="ipv4Prefix"
                title="Prefix"
                value={draft.ipv4Prefix}
                onChange={(ipv4Prefix) => patch({ ipv4Prefix })}
                placeholder="24"
                storeValue={false}
              />
              <Form.TextField
                id="ipv4Gateway"
                title="Gateway"
                value={draft.ipv4Gateway}
                onChange={(ipv4Gateway) => patch({ ipv4Gateway })}
                placeholder="192.168.1.1"
                storeValue={false}
              />
            </>
          )}
          <Form.TextField
            id="dns"
            title="DNS"
            value={draft.dns}
            onChange={(dns) => patch({ dns })}
            placeholder="Automatic, or 1.1.1.1, 8.8.8.8"
            info="Leave blank to use the network's DNS."
            storeValue={false}
          />
          <Form.Dropdown
            id="ipv6"
            title="IPv6"
            value={draft.ipv6}
            onChange={(ipv6) => patch({ ipv6 })}
            storeValue={false}
          >
            <Form.Dropdown.Item title="Automatic" value="auto" />
            <Form.Dropdown.Item title="Off" value="ignore" />
            {draft.ipv6 !== "auto" && draft.ipv6 !== "ignore" && draft.ipv6 !== "disabled" && (
              <Form.Dropdown.Item title={`Keep (${draft.ipv6})`} value={draft.ipv6} />
            )}
          </Form.Dropdown>
        </>
      )}
    </Form>
  );
}
