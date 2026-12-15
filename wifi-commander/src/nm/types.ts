export type SecurityKind =
  | "open"
  | "owe"
  | "wpa-psk"
  | "sae"
  | "wep"
  | "wpa-eap"
  | "wpa-eap-suite-b-192";

export type EapMethod = "peap" | "ttls" | "tls";
export type Phase2Auth = "mschapv2" | "gtc" | "pap";
export type SecretStorage = "keyring" | "profile" | "none";
export type MeteredChoice = "auto" | "yes" | "no";
export type MacChoice = "default" | "permanent" | "stable" | "random";
export type PresetId = "custom" | "eduroam-peap" | "eduroam-ttls";

export interface ProfileDraft {
  uuid?: string;
  id: string;
  ssid: string;
  hidden: boolean;
  security: SecurityKind;
  eap: string;
  phase2Auth: string;
  identity: string;
  anonymousIdentity: string;
  domainSuffixMatch: string;
  systemCaCerts: boolean;
  caCertPath: string;
  clientCertPath: string;
  privateKeyPath: string;
  keepCaCert: boolean;
  keepClientCert: boolean;
  keepPrivateKey: boolean;
  password: string;
  privateKeyPassword: string;
  saveBeforeLogin: boolean;
  /** Blank password keeps the one already stored. */
  passwordOptional: boolean;
  privateKeyPasswordOptional: boolean;
  /** Set when editing, so changing storage requires re-entering the password. */
  originalSaveBeforeLogin?: boolean;
  autoconnect: boolean;
  autoconnectPriority: number;
  metered: MeteredChoice;
  clonedMac: MacChoice;
  ipv4Method: string;
  ipv4Address: string;
  ipv4Prefix: string;
  ipv4Gateway: string;
  dns: string;
  ipv6: string;
}

export interface ApplyProfile {
  uuid: string;
  id: string;
  ssid: string;
  hidden: boolean;
  autoconnect: boolean;
  autoconnectPriority: number;
  metered: number;
  clonedMac: MacChoice | null;
  security: SecurityKind;
  secretFlags: number | null;
  eap: string | null;
  phase2Auth: string | null;
  identity: string | null;
  anonymousIdentity: string | null;
  domainSuffixMatch: string | null;
  systemCaCerts: boolean;
  keepPrivateKeyPassword: boolean;
  ipv4Method: string;
  ipv4Address: string | null;
  ipv4Prefix: number | null;
  ipv4Gateway: string | null;
  dns: string[];
  ipv6: string;
}

export interface ApplySecrets {
  psk?: string;
  wepKey?: string;
  password?: string;
  privateKeyPassword?: string;
}

export interface ApplyFiles {
  caCertPath?: string;
  clientCertPath?: string;
  privateKeyPath?: string;
  keepCaCert: boolean;
  keepClientCert: boolean;
  keepPrivateKey: boolean;
}

export interface BuiltProfile {
  profile: ApplyProfile;
  secrets: ApplySecrets;
  files: ApplyFiles;
}

export interface WifiRow {
  inUse: boolean;
  bssid: string;
  ssid: string;
  channel: number;
  rate: string;
  signal: number;
  security: string;
}

export interface VisibleNetwork {
  ssid: string;
  security: string;
  signal: number;
  channel: number;
  rate: string;
  bssid: string;
  inUse: boolean;
  accessPoints: number;
  kind: SecurityKind;
}

export interface SavedWifi {
  uuid: string;
  id: string;
  ssid: string;
  active: boolean;
  security: SecurityKind;
  secretStorage: SecretStorage;
  hidden: boolean;
}

export interface LoadedProfile {
  uuid: string;
  id: string;
  ssid: string;
  hidden: boolean;
  security: SecurityKind;
  eap: string;
  phase2Auth: string;
  identity: string;
  anonymousIdentity: string;
  domainSuffixMatch: string;
  systemCaCerts: boolean;
  hasCaCert: boolean;
  hasClientCert: boolean;
  hasPrivateKey: boolean;
  hasPassword: boolean;
  hasPrivateKeyPassword: boolean;
  secretStorage: SecretStorage;
  autoconnect: boolean;
  autoconnectPriority: number;
  metered: MeteredChoice;
  clonedMac: MacChoice;
  ipv4Method: string;
  ipv4Address: string;
  ipv4Prefix: string;
  ipv4Gateway: string;
  dns: string[];
  ipv6: string;
}
