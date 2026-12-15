"""Build and apply NetworkManager Wi-Fi profiles over D-Bus.

Secrets travel in this process over stdin or the keyring. They are not
placed on a command line.
"""

from __future__ import annotations

import os
import socket
import struct
import subprocess
import time
from pathlib import Path

import dbus

import keyring

NM = "org.freedesktop.NetworkManager"
NM_SETTINGS = "/org/freedesktop/NetworkManager/Settings"
NM_DEVICE = NM + ".Device"
AGENT_OWNED = 1
NOT_REQUIRED = 4
NOT_SAVED = 2
WIFI_DEVICE = 2


def ready_path() -> Path:
    return Path.home() / ".local" / "state" / "vicinae-wifi-agent" / "ready"


def agent_is_ready() -> bool:
    path = ready_path()
    try:
        pid = int(path.read_text().strip())
        os.kill(pid, 0)
        return True
    except (OSError, ValueError):
        return False


def ensure_agent() -> None:
    if agent_is_ready():
        return
    proc = subprocess.run(
        ["systemctl", "--user", "start", "vicinae-wifi-agent.service"],
        capture_output=True,
        text=True,
        timeout=20,
        check=False,
    )
    if proc.returncode != 0:
        detail = (proc.stderr or proc.stdout or "").strip()
        raise RuntimeError(
            "Wi-Fi secret agent is not installed. Run agent/install.sh in wifi-commander. " + detail
        )
    for _ in range(25):
        if agent_is_ready():
            return
        time.sleep(0.2)
    raise RuntimeError("Wi-Fi secret agent did not become ready.")


def system_bus():
    return dbus.SystemBus()


def settings_iface(bus):
    return dbus.Interface(
        bus.get_object(NM, NM_SETTINGS),
        NM + ".Settings",
    )


def connection_iface(bus, path):
    return dbus.Interface(
        bus.get_object(NM, path),
        NM + ".Settings.Connection",
    )


def manager_iface(bus):
    return dbus.Interface(bus.get_object(NM, "/org/freedesktop/NetworkManager"), NM)


def props_of(bus, path, interface):
    return dbus.Interface(bus.get_object(NM, path), "org.freedesktop.DBus.Properties")


def wifi_device(bus):
    manager_props = props_of(bus, "/org/freedesktop/NetworkManager", NM)
    for path in manager_props.Get(NM, "Devices"):
        device_props = props_of(bus, path, NM_DEVICE)
        if int(device_props.Get(NM_DEVICE, "DeviceType")) != WIFI_DEVICE:
            continue
        name = str(device_props.Get(NM_DEVICE, "Interface"))
        if name.startswith("p2p"):
            continue
        return path, name
    raise RuntimeError("No Wi-Fi device found.")


def _bytes_of(value) -> bytes | None:
    if value is None:
        return None
    try:
        return bytes(value)
    except TypeError:
        return None


def _decode_ssid(value) -> str:
    raw = _bytes_of(value)
    if raw is None:
        return str(value or "")
    return raw.decode("utf-8", "replace")


def _flag(group, key: str) -> int:
    if not group or key not in group:
        return 0
    return int(group[key])


def _stored(flags: int, uuid: str, secret_key: str) -> bool:
    if flags & NOT_REQUIRED or flags & NOT_SAVED:
        return False
    if flags & AGENT_OWNED:
        return keyring.has_secret(uuid, secret_key)
    return True


def _storage(flags: int, needed: bool) -> str:
    if not needed:
        return "none"
    if flags & AGENT_OWNED:
        return "keyring"
    if flags & NOT_SAVED:
        return "none"
    return "profile"


def _metered(value) -> str:
    number = int(value) if value is not None else 0
    if number == 1:
        return "yes"
    if number == 2:
        return "no"
    return "auto"


def _ipv4_text(value: int) -> str:
    return socket.inet_ntoa(struct.pack("!I", int(value)))


def _dns_list(ipv4, ipv6) -> list[str]:
    found: list[str] = []
    for item in (ipv4 or {}).get("dns-data") or []:
        found.append(str(item))
    if not found:
        for item in (ipv4 or {}).get("dns") or []:
            found.append(_ipv4_text(int(item)))
    for item in (ipv6 or {}).get("dns-data") or []:
        text = str(item)
        if text not in found:
            found.append(text)
    return found


def _active_uuids(bus) -> set[str]:
    manager_props = props_of(bus, "/org/freedesktop/NetworkManager", NM)
    active: set[str] = set()
    for path in manager_props.Get(NM, "ActiveConnections"):
        ac = props_of(bus, path, NM + ".Connection.Active")
        try:
            active.add(str(ac.Get(NM + ".Connection.Active", "Uuid")))
        except dbus.DBusException:
            continue
    return active


def list_saved(bus=None) -> list[dict]:
    bus = bus or system_bus()
    active = _active_uuids(bus)
    networks = []
    for path in settings_iface(bus).ListConnections():
        settings = connection_iface(bus, path).GetSettings()
        connection = settings.get("connection", {})
        if str(connection.get("type", "")) != "802-11-wireless":
            continue
        summary = _summarize(settings, active)
        networks.append(summary)
    networks.sort(key=lambda item: (not item["active"], item["id"].lower()))
    return networks


def load_profile(uuid: str, bus=None) -> dict:
    bus = bus or system_bus()
    path = settings_iface(bus).GetConnectionByUuid(uuid)
    settings = connection_iface(bus, path).GetSettings()
    if str(settings.get("connection", {}).get("type", "")) != "802-11-wireless":
        raise RuntimeError("That connection is not a Wi-Fi network.")
    active = _active_uuids(bus)
    profile = _summarize(settings, active)
    wifi = settings.get("802-11-wireless", {})
    sec = settings.get("802-11-wireless-security", {})
    dot1x = settings.get("802-1x", {})
    ipv4 = settings.get("ipv4", {})
    ipv6 = settings.get("ipv6", {})
    address = ""
    prefix = ""
    address_data = ipv4.get("address-data") or []
    if address_data:
        address = str(address_data[0].get("address", ""))
        prefix = str(int(address_data[0].get("prefix", 24)))
    eap_values = [str(item) for item in dot1x.get("eap", [])]
    mac = str(wifi.get("cloned-mac-address", "default"))
    if mac not in ("default", "permanent", "stable", "random"):
        mac = "default"
    profile.update(
        {
            "eap": eap_values[0] if eap_values else "peap",
            "phase2Auth": str(dot1x.get("phase2-auth", "mschapv2")),
            "identity": str(dot1x.get("identity", "")),
            "anonymousIdentity": str(dot1x.get("anonymous-identity", "")),
            "domainSuffixMatch": str(dot1x.get("domain-suffix-match", "")),
            "systemCaCerts": bool(dot1x.get("system-ca-certs", False)),
            "hasCaCert": _bytes_of(dot1x.get("ca-cert")) not in (None, b""),
            "hasClientCert": _bytes_of(dot1x.get("client-cert")) not in (None, b""),
            "hasPrivateKey": _bytes_of(dot1x.get("private-key")) not in (None, b""),
            "autoconnect": bool(settings.get("connection", {}).get("autoconnect", True)),
            "autoconnectPriority": int(settings.get("connection", {}).get("autoconnect-priority", 0)),
            "metered": _metered(settings.get("connection", {}).get("metered", 0)),
            "clonedMac": mac,
            "ipv4Method": str(ipv4.get("method", "auto")),
            "ipv4Address": address,
            "ipv4Prefix": prefix,
            "ipv4Gateway": str(ipv4.get("gateway", "")),
            "dns": _dns_list(ipv4, ipv6),
            "ipv6": str(ipv6.get("method", "auto")),
        }
    )
    return profile


def _summarize(settings, active: set[str]) -> dict:
    connection = settings.get("connection", {})
    wifi = settings.get("802-11-wireless", {})
    sec = settings.get("802-11-wireless-security", {})
    dot1x = settings.get("802-1x", {})
    uuid = str(connection.get("uuid", ""))
    kind = _security_kind(sec, dot1x)
    flags, secret_key, needed = _primary_secret(kind, sec, dot1x)
    pk_flags = _flag(dot1x, "private-key-password-flags")
    return {
        "uuid": uuid,
        "id": str(connection.get("id", "")),
        "ssid": _decode_ssid(wifi.get("ssid")),
        "active": uuid in active,
        "security": kind,
        "secretStorage": _storage(flags, needed),
        "hidden": bool(wifi.get("hidden", False)),
        "hasPassword": _stored(flags, uuid, secret_key) if needed and secret_key else False,
        "hasPrivateKeyPassword": kind.startswith("wpa-eap") and _stored(pk_flags, uuid, "private-key-password"),
    }


def _security_kind(sec, dot1x) -> str:
    if not sec and not dot1x:
        return "open"
    key_mgmt = str(sec.get("key-mgmt", "none"))
    if key_mgmt == "wpa-eap":
        return "wpa-eap"
    if key_mgmt == "wpa-eap-suite-b-192":
        return "wpa-eap-suite-b-192"
    if key_mgmt == "sae":
        return "sae"
    if key_mgmt == "owe":
        return "owe"
    if key_mgmt == "wpa-psk":
        return "wpa-psk"
    if "wep-key-type" in sec or "wep-tx-keyidx" in sec:
        return "wep"
    return "open"


def _primary_secret(kind: str, sec, dot1x):
    if kind in ("wpa-psk", "sae"):
        return _flag(sec, "psk-flags"), "psk", True
    if kind == "wep":
        return _flag(sec, "wep-key-flags"), "wep-key", True
    if kind.startswith("wpa-eap"):
        eap = [str(item) for item in dot1x.get("eap", [])]
        if eap and eap[0] == "tls":
            return _flag(dot1x, "private-key-password-flags"), "private-key-password", True
        return _flag(dot1x, "password-flags"), "password", True
    return 0, "", False


def _cert_bytes(path: str | None, keep: bool, existing, group: str, key: str):
    if path:
        data = Path(path).expanduser().read_bytes()
        if not data:
            raise RuntimeError(f"Certificate file is empty: {path}")
        return dbus.ByteArray(data)
    if keep and existing:
        current = existing.get(group, {}).get(key)
        raw = _bytes_of(current)
        if raw:
            return dbus.ByteArray(raw)
    return None


def _split_dns(addresses: list[str]) -> tuple[list[str], list[str]]:
    v4 = [item for item in addresses if ":" not in item]
    v6 = [item for item in addresses if ":" in item]
    return v4, v6


def build_settings(profile: dict, secrets: dict, files: dict, existing) -> dbus.Dictionary:
    connection = dbus.Dictionary(signature="sv")
    connection["id"] = dbus.String(profile["id"])
    connection["type"] = dbus.String("802-11-wireless")
    connection["uuid"] = dbus.String(profile["uuid"])
    connection["autoconnect"] = dbus.Boolean(bool(profile["autoconnect"]))
    connection["autoconnect-priority"] = dbus.Int32(int(profile["autoconnectPriority"]))
    connection["metered"] = dbus.Int32(int(profile["metered"]))

    wifi = dbus.Dictionary(signature="sv")
    wifi["ssid"] = dbus.ByteArray(profile["ssid"].encode("utf-8"))
    wifi["mode"] = dbus.String("infrastructure")
    if profile.get("hidden"):
        wifi["hidden"] = dbus.Boolean(True)
    if profile.get("clonedMac"):
        wifi["cloned-mac-address"] = dbus.String(profile["clonedMac"])

    groups = {
        "connection": connection,
        "802-11-wireless": wifi,
        "ipv4": _ipv4(profile),
        "ipv6": _ipv6(profile),
    }

    kind = profile["security"]
    if kind != "open":
        wifi["security"] = dbus.String("802-11-wireless-security")
        groups["802-11-wireless-security"] = _security(profile, secrets, existing)
        if str(kind).startswith("wpa-eap"):
            groups["802-1x"] = _dot1x(profile, secrets, files, existing)

    outer = dbus.Dictionary(signature="sa{sv}")
    for name, values in groups.items():
        outer[name] = values
    return outer


def _security(profile, secrets, existing) -> dbus.Dictionary:
    kind = profile["security"]
    sec = dbus.Dictionary(signature="sv")
    flags = profile.get("secretFlags")
    if kind == "owe":
        sec["key-mgmt"] = dbus.String("owe")
    elif kind == "wpa-psk":
        sec["key-mgmt"] = dbus.String("wpa-psk")
        sec["psk-flags"] = dbus.UInt32(int(flags if flags is not None else AGENT_OWNED))
        if secrets.get("psk"):
            sec["psk"] = dbus.String(secrets["psk"])
    elif kind == "sae":
        sec["key-mgmt"] = dbus.String("sae")
        sec["psk-flags"] = dbus.UInt32(int(flags if flags is not None else AGENT_OWNED))
        if secrets.get("psk"):
            sec["psk"] = dbus.String(secrets["psk"])
    elif kind == "wep":
        sec["key-mgmt"] = dbus.String("none")
        sec["auth-alg"] = dbus.String("open")
        sec["wep-key-type"] = dbus.UInt32(2)
        sec["wep-tx-keyidx"] = dbus.UInt32(0)
        sec["wep-key-flags"] = dbus.UInt32(int(flags if flags is not None else AGENT_OWNED))
        if secrets.get("wepKey"):
            sec["wep-key0"] = dbus.String(secrets["wepKey"])
    elif kind == "wpa-eap-suite-b-192":
        sec["key-mgmt"] = dbus.String("wpa-eap-suite-b-192")
    elif kind == "wpa-eap":
        sec["key-mgmt"] = dbus.String("wpa-eap")
    else:
        raise RuntimeError(f"Unsupported security {kind}")
    return sec


def _dot1x(profile, secrets, files, existing) -> dbus.Dictionary:
    dot1x = dbus.Dictionary(signature="sv")
    dot1x["eap"] = dbus.Array([dbus.String(profile["eap"])], signature="s")
    if profile.get("identity"):
        dot1x["identity"] = dbus.String(profile["identity"])
    if profile.get("anonymousIdentity"):
        dot1x["anonymous-identity"] = dbus.String(profile["anonymousIdentity"])
    if profile.get("domainSuffixMatch"):
        dot1x["domain-suffix-match"] = dbus.String(profile["domainSuffixMatch"])
    if profile.get("phase2Auth"):
        dot1x["phase2-auth"] = dbus.String(profile["phase2Auth"])

    ca = _cert_bytes(files.get("caCertPath"), bool(files.get("keepCaCert")), existing, "802-1x", "ca-cert")
    if ca is not None:
        dot1x["ca-cert"] = ca
        dot1x["system-ca-certs"] = dbus.Boolean(False)
    elif profile.get("systemCaCerts"):
        dot1x["system-ca-certs"] = dbus.Boolean(True)

    client = _cert_bytes(
        files.get("clientCertPath"), bool(files.get("keepClientCert")), existing, "802-1x", "client-cert"
    )
    if client is not None:
        dot1x["client-cert"] = client
    private = _cert_bytes(
        files.get("privateKeyPath"), bool(files.get("keepPrivateKey")), existing, "802-1x", "private-key"
    )
    if private is not None:
        dot1x["private-key"] = private

    storage = int(profile.get("secretFlags") if profile.get("secretFlags") is not None else AGENT_OWNED)
    if profile.get("eap") != "tls":
        dot1x["password-flags"] = dbus.UInt32(storage)
        if secrets.get("password"):
            dot1x["password"] = dbus.String(secrets["password"])
    if secrets.get("privateKeyPassword"):
        dot1x["private-key-password"] = dbus.String(secrets["privateKeyPassword"])
        dot1x["private-key-password-flags"] = dbus.UInt32(storage)
    elif profile.get("keepPrivateKeyPassword"):
        dot1x["private-key-password-flags"] = dbus.UInt32(storage)
    elif profile.get("eap") == "tls":
        dot1x["private-key-password-flags"] = dbus.UInt32(NOT_REQUIRED)
    return dot1x


def _ipv4(profile) -> dbus.Dictionary:
    ipv4 = dbus.Dictionary(signature="sv")
    method = profile.get("ipv4Method") or "auto"
    ipv4["method"] = dbus.String(method)
    if method == "manual":
        address = profile["ipv4Address"]
        prefix = int(profile["ipv4Prefix"])
        gateway = profile.get("ipv4Gateway") or ""
        ipv4["address-data"] = dbus.Array(
            [
                dbus.Dictionary(
                    {"address": dbus.String(address), "prefix": dbus.UInt32(prefix)},
                    signature="sv",
                )
            ],
            signature="a{sv}",
        )
        if gateway:
            ipv4["gateway"] = dbus.String(gateway)
    v4_dns, _v6_dns = _split_dns(profile.get("dns") or [])
    if v4_dns:
        ipv4["dns-data"] = dbus.Array([dbus.String(item) for item in v4_dns], signature="s")
        ipv4["ignore-auto-dns"] = dbus.Boolean(True)
    return ipv4


def _ipv6(profile) -> dbus.Dictionary:
    ipv6 = dbus.Dictionary(signature="sv")
    method = profile.get("ipv6") or "auto"
    if method == "disabled":
        method = "ignore"
    ipv6["method"] = dbus.String(method)
    _v4_dns, v6_dns = _split_dns(profile.get("dns") or [])
    if v6_dns:
        ipv6["dns-data"] = dbus.Array([dbus.String(item) for item in v6_dns], signature="s")
        ipv6["ignore-auto-dns"] = dbus.Boolean(True)
    return ipv6


def _remember_secrets(profile: dict, secrets: dict) -> None:
    flags = profile.get("secretFlags")
    uuid = profile["uuid"]
    ssid = profile.get("ssid") or profile.get("id") or uuid
    if flags == 0:
        keyring.delete_secrets(uuid)
        return
    if flags != AGENT_OWNED:
        return
    ensure_agent()
    mapping = {
        "psk": secrets.get("psk"),
        "wep-key": secrets.get("wepKey"),
        "password": secrets.get("password"),
        "private-key-password": secrets.get("privateKeyPassword"),
    }
    for key, value in mapping.items():
        if value:
            keyring.store_secret(uuid, ssid, key, value)


def apply_profile(profile: dict, secrets: dict, files: dict, activate: bool, bus=None) -> dict:
    bus = bus or system_bus()
    _remember_secrets(profile, secrets or {})
    existing = None
    settings_path = None
    try:
        settings_path = settings_iface(bus).GetConnectionByUuid(profile["uuid"])
        existing = connection_iface(bus, settings_path).GetSettings()
    except dbus.DBusException:
        settings_path = None
        existing = None

    built = build_settings(profile, secrets or {}, files or {}, existing)
    if settings_path is None:
        if activate:
            device, _name = wifi_device(bus)
            path, _active = manager_iface(bus).AddAndActivateConnection(built, device, "/")
            return {"uuid": profile["uuid"], "path": str(path)}
        path = settings_iface(bus).AddConnection(built)
        return {"uuid": profile["uuid"], "path": str(path)}

    connection_iface(bus, settings_path).Update(built)
    if activate:
        device, _name = wifi_device(bus)
        manager_iface(bus).ActivateConnection(settings_path, device, "/")
    return {"uuid": profile["uuid"], "path": str(settings_path)}


def activate(uuid: str, bus=None) -> None:
    bus = bus or system_bus()
    path = settings_iface(bus).GetConnectionByUuid(uuid)
    settings = connection_iface(bus, path).GetSettings()
    kind = _security_kind(
        settings.get("802-11-wireless-security", {}),
        settings.get("802-1x", {}),
    )
    flags, _key, needed = _primary_secret(kind, settings.get("802-11-wireless-security", {}), settings.get("802-1x", {}))
    if needed and flags & AGENT_OWNED:
        ensure_agent()
    device, _name = wifi_device(bus)
    manager_iface(bus).ActivateConnection(path, device, "/")


def delete_connection(uuid: str, bus=None) -> None:
    bus = bus or system_bus()
    path = settings_iface(bus).GetConnectionByUuid(uuid)
    connection_iface(bus, path).Delete()
    keyring.delete_secrets(uuid)
