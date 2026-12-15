#!/usr/bin/env python3
"""NetworkManager secret agent. Passwords come from the session keyring."""

from __future__ import annotations

import os
import signal
import sys
from pathlib import Path

import dbus
import dbus.service
from dbus.mainloop.glib import DBusGMainLoop
from gi.repository import GLib

sys.path.insert(0, str(Path(__file__).resolve().parent))

import keyring
import nm_dbus

AGENT_PATH = "/org/freedesktop/NetworkManager/SecretAgent"
AGENT_IFACE = "org.freedesktop.NetworkManager.SecretAgent"
IDENTIFIER = "vicinae-wifi"
ONLY_SYSTEM = 0x80000000


class NoSecrets(dbus.DBusException):
    _dbus_error_name = "org.freedesktop.NetworkManager.SecretAgent.Error.NoSecrets"


def _text(value) -> str:
    if isinstance(value, dbus.ByteArray):
        return bytes(value).decode("utf-8", "replace")
    return str(value)


def _uuid_and_ssid(connection) -> tuple[str, str]:
    base = connection.get("connection", {})
    wifi = connection.get("802-11-wireless", {})
    uuid = _text(base.get("uuid", ""))
    ssid_value = wifi.get("ssid")
    if isinstance(ssid_value, (bytes, bytearray, dbus.ByteArray)):
        ssid = bytes(ssid_value).decode("utf-8", "replace")
    else:
        ssid = _text(ssid_value) if ssid_value is not None else ""
    return uuid, ssid


class WifiAgent(dbus.service.Object):
    def __init__(self, bus):
        super().__init__(bus, AGENT_PATH)

    @dbus.service.method(AGENT_IFACE, in_signature="a{sa{sv}}osasu", out_signature="a{sa{sv}}")
    def GetSecrets(self, connection, connection_path, setting_name, hints, flags):
        del connection_path, hints
        if int(flags) & ONLY_SYSTEM:
            raise NoSecrets("System requests do not use the user keyring")
        uuid, _ssid = _uuid_and_ssid(connection)
        if not uuid:
            raise NoSecrets("Connection has no uuid")
        stored = keyring.load_secrets(uuid)
        wanted = {
            "802-11-wireless-security": ("psk", "wep-key"),
            "802-1x": ("password", "private-key-password"),
        }.get(str(setting_name))
        if not wanted:
            raise NoSecrets("Unsupported setting")
        values = dbus.Dictionary(signature="sv")
        if "psk" in wanted and stored.get("psk"):
            values["psk"] = dbus.String(stored["psk"])
        if "wep-key" in wanted and stored.get("wep-key"):
            values["wep-key0"] = dbus.String(stored["wep-key"])
        if "password" in wanted and stored.get("password"):
            values["password"] = dbus.String(stored["password"])
        if "private-key-password" in wanted and stored.get("private-key-password"):
            values["private-key-password"] = dbus.String(stored["private-key-password"])
        if not values:
            raise NoSecrets("No stored secret")
        return dbus.Dictionary({str(setting_name): values}, signature="sa{sv}")

    @dbus.service.method(AGENT_IFACE, in_signature="os", out_signature="")
    def CancelGetSecrets(self, connection_path, setting_name):
        del connection_path, setting_name

    @dbus.service.method(AGENT_IFACE, in_signature="a{sa{sv}}o", out_signature="")
    def SaveSecrets(self, connection, connection_path):
        del connection_path
        uuid, ssid = _uuid_and_ssid(connection)
        if not uuid:
            return
        sec = connection.get("802-11-wireless-security", {})
        dot1x = connection.get("802-1x", {})
        if sec.get("psk"):
            keyring.store_secret(uuid, ssid, "psk", _text(sec["psk"]))
        if sec.get("wep-key0"):
            keyring.store_secret(uuid, ssid, "wep-key", _text(sec["wep-key0"]))
        if dot1x.get("password"):
            keyring.store_secret(uuid, ssid, "password", _text(dot1x["password"]))
        if dot1x.get("private-key-password"):
            keyring.store_secret(uuid, ssid, "private-key-password", _text(dot1x["private-key-password"]))

    @dbus.service.method(AGENT_IFACE, in_signature="a{sa{sv}}o", out_signature="")
    def DeleteSecrets(self, connection, connection_path):
        del connection_path
        uuid, _ssid = _uuid_and_ssid(connection)
        if uuid:
            keyring.delete_secrets(uuid)


def main() -> int:
    DBusGMainLoop(set_as_default=True)
    bus = dbus.SystemBus()
    WifiAgent(bus)
    manager = dbus.Interface(
        bus.get_object("org.freedesktop.NetworkManager", "/org/freedesktop/NetworkManager/AgentManager"),
        "org.freedesktop.NetworkManager.AgentManager",
    )
    manager.RegisterWithCapabilities(IDENTIFIER, dbus.UInt32(0))
    ready = nm_dbus.ready_path()
    ready.parent.mkdir(parents=True, exist_ok=True)
    ready.write_text(str(os.getpid()))
    print("registered vicinae-wifi", file=sys.stderr, flush=True)
    loop = GLib.MainLoop()

    def stop(*_args):
        try:
            manager.Unregister()
        except dbus.DBusException:
            pass
        ready.unlink(missing_ok=True)
        loop.quit()

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    loop.run()
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print(f"{type(exc).__name__}: {exc}", file=sys.stderr, flush=True)
        raise SystemExit(1)
