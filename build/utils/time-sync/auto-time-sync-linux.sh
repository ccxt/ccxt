#!/usr/bin/env bash
set -euo pipefail

# Non-systemd environments (containers, WSL1, Alpine/OpenRC)
if ! command -v systemctl >/dev/null 2>&1; then
  echo "systemd/systemctl not found. Please configure NTP manually."
  exit 1
fi

unit_exists() {
  systemctl list-unit-files "$1.service" --no-legend 2>/dev/null | grep -q "^$1\.service"
}

# chrony-based distros (RHEL, Fedora, CentOS, Ubuntu 25.10+)
if unit_exists chrony || unit_exists chronyd; then
  command -v timedatectl >/dev/null 2>&1 && sudo timedatectl set-ntp true || true
  SVC=$(unit_exists chrony && echo chrony || echo chronyd)
  CONF=$([ -f /etc/chrony/chrony.conf ] && echo /etc/chrony/chrony.conf || echo /etc/chrony.conf)

  grep -q "time.cloudflare.com" "$CONF" || echo "server time.cloudflare.com iburst maxpoll 10" | sudo tee -a "$CONF"
  sudo systemctl enable --now "$SVC"
  sudo systemctl restart "$SVC"
  sudo chronyc makestep
  chronyc tracking

# systemd-timesyncd-based distros (Debian, older Ubuntu, Arch, etc.)
elif unit_exists systemd-timesyncd; then
  command -v timedatectl >/dev/null 2>&1 && sudo timedatectl set-ntp true || true
  sudo mkdir -p /etc/systemd/timesyncd.conf.d
  sudo tee /etc/systemd/timesyncd.conf.d/local.conf > /dev/null <<'EOF'
[Time]
NTP=time.cloudflare.com pool.ntp.org
PollIntervalMaxSec=900
EOF
  sudo systemctl enable --now systemd-timesyncd
  sudo systemctl restart systemd-timesyncd
  timedatectl timesync-status

# Unsupported or no supported NTP service installed
else
  echo "No supported NTP service (chrony or systemd-timesyncd) is installed."
  exit 1
fi