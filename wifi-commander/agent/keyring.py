"""Wi-Fi secrets in the session keyring (org.freedesktop.secrets)."""

from __future__ import annotations

import secretstorage

APP = "vicinae-wifi"


def _collection():
    bus = secretstorage.dbus_init()
    collection = secretstorage.get_default_collection(bus)
    if collection.is_locked():
        collection.unlock()
    return collection


def store_secret(uuid: str, ssid: str, key: str, value: str) -> None:
    collection = _collection()
    attributes = {
        "application": APP,
        "connection-uuid": uuid,
        "secret-key": key,
    }
    label = f"Wi-Fi {key} for {ssid}" if ssid else f"Wi-Fi {key}"
    collection.create_item(label, attributes, value.encode("utf-8"), replace=True)


def load_secrets(uuid: str) -> dict[str, str]:
    collection = _collection()
    found: dict[str, str] = {}
    for item in collection.search_items({"application": APP, "connection-uuid": uuid}):
        key = item.get_attributes().get("secret-key")
        if not key:
            continue
        found[str(key)] = item.get_secret().decode("utf-8")
    return found


def has_secret(uuid: str, key: str) -> bool:
    collection = _collection()
    matched = collection.search_items(
        {"application": APP, "connection-uuid": uuid, "secret-key": key}
    )
    return next(iter(matched), None) is not None


def delete_secrets(uuid: str) -> None:
    collection = _collection()
    items = list(collection.search_items({"application": APP, "connection-uuid": uuid}))
    for item in items:
        item.delete()
