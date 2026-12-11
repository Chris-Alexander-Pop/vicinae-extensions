# awww

Pick Wayland wallpapers through [`awww`](https://codeberg.org/LGFae/awww) (the `swww` successor).

## What it does

- **Wallpapers** — grid browser of images from configured directories; set on all outputs or one
- **Random Wallpaper** — no-view shuffle from the same directories
- Daemon helpers: start, restore, pause/unpause, clear color, clear cache
- Preferences for directories, recursive scan, transition, resize, and close-on-set

## External tools

- [`awww`](https://codeberg.org/LGFae/awww) + `awww-daemon` on `PATH` (`pacman -S awww`)

The daemon must be running for set/query. The extension will start `awww-daemon` if it is missing.

## Privilege

Runs `awww` / `awww-daemon` as the current user.

## Tests

```bash
cd awww && npm test
```
