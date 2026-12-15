# Wi-Fi

Scan, join, and edit Wi-Fi networks from Vicinae. This is a fork of [Wifi Commander](https://github.com/vicinaehq/extensions/tree/c27cc657ec6a16f24c8b202bfbd3d9c600fdf632/extensions/wifi-commander) (`c27cc657`, MIT, dagimg-dot and Gareck-OG). The new screens talk to NetworkManager.

The store extension only asks for a password. This one can join open, WPA2, WPA3, WEP, and enterprise networks (eduroam), and it can edit a saved profile: hidden SSID, certificates, autoconnect, metered, MAC address, IPv4, DNS, and IPv6.

## Passwords

New passwords go into the session keyring (oo7, the service `secret-tool` uses). A small user service answers NetworkManager when it needs the password, so the profile itself does not contain it.

"Also connect before login" stores that password in the NetworkManager profile instead. Existing saved networks stay as they are until you edit them.

Install the agent once:

```bash
bash agent/install.sh
```

That copies the helper to `~/.local/lib/vicinae/wifi-agent` and enables the `vicinae-wifi-agent` user service. It does not use sudo.

## Commands

| Command | What it does |
|---|---|
| Wi-Fi | Scan, connect, edit |
| Saved Wi-Fi | Saved profiles |
| Turn Wi-Fi On / Off | Radio |
| Restart Wi-Fi | Radio off, then on |

Enterprise presets only fill the method: PEAP or TTLS with MSCHAPv2, and the system certificate authorities. Username, password, anonymous identity, and domain match stay yours.

Certificate and key files are copied into the NetworkManager profile, because this home directory is not readable by root.

## Develop

```bash
npm install
npm test
npm run build
bash agent/install.sh
```

The iwd screens from upstream are still in `src/iwctl` and are not wired up. This machine uses NetworkManager.

Disable the store "Wifi Commander" extension if both show up in the launcher. This one is titled **Wi-Fi**.
