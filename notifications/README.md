# Notifications

Do not disturb, quiet hours, and a local inbox. No Aura sidecar.

## What it does

- **Toggle DND** — flips whichever notification daemon is running. Checked in order: swaync, dunst, mako (`do-not-disturb` mode), then GNOME `show-banners`. A 30s background poll keeps quiet hours in sync and shows On / Off / Quiet Hours on the command subtitle.
- **Quiet hours** — stored in `~/.config/vicinae-notifications/dnd.json`. Manual DND overrides the window.
- **Notifications** — a local inbox of desktop notifications. Identical ones (same app, title, and body) are closed again for the cooldown window (default 30 minutes, preference `duplicateCooldownMinutes`, `0` disables it).
- **Valent** — phone notifications from Valent get a **Mute on phone** action. That dismisses the notification on the phone (`notification.close`) and keeps closing the same one here until you unmute it.

The inbox watcher is `assets/watch.cjs`. Toggle DND and Notifications start it if it is not already running. It listens on the session bus for `org.freedesktop.Notifications.Notify` and closes cooled-down or muted copies as soon as the daemon assigns an id.

## External tools

- One of: `swaync-client`, `dunstctl`, `makoctl`, or `gsettings` (GNOME banners)
- `busctl` for the inbox watcher and for dismissing a Valent notification on the phone
- Node, used to run the watcher (`/usr/bin/node` when it exists)

Mako only honors the cooldown's DND switch when the config defines a mode named `do-not-disturb`.

## Privilege

Current user. Session bus only.

## Tests

```bash
cd notifications && npm test
```
