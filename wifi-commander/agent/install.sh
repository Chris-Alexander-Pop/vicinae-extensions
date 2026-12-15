#!/usr/bin/env bash
# Install the user-level NetworkManager secret agent. No sudo.
set -euo pipefail

src="$(cd "$(dirname "$0")" && pwd)"
dest="${HOME}/.local/lib/vicinae/wifi-agent"
unit_dir="${HOME}/.config/systemd/user"

mkdir -p "$dest" "$unit_dir"
install -m 0644 \
  "$src/keyring.py" \
  "$src/nm_dbus.py" \
  "$src/nm_apply.py" \
  "$src/secret_agent.py" \
  "$dest/"
sed "s#@DEST@#$dest#g" "$src/vicinae-wifi-agent.service" > "$unit_dir/vicinae-wifi-agent.service"
systemctl --user daemon-reload
systemctl --user enable vicinae-wifi-agent.service
systemctl --user restart vicinae-wifi-agent.service
systemctl --user --no-pager --full status vicinae-wifi-agent.service
