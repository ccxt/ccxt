#!/usr/bin/env bash
set -euo pipefail

# Non-systemd environments (containers, WSL1, Alpine/OpenRC)
if ! command -v systemctl >/dev/null 2>&1; then
  echo "systemd/systemctl not found. Please configure NTP manually."
  exit 1
fi

# "loaded" skips missing, masked and dangling-alias units (e.g. removed-but-not-purged chrony)
unit_exists() {
  [ "$(systemctl show -p LoadState --value "$1.service" 2>/dev/null)" = loaded ]
}

# chrony-based distros (RHEL, Fedora, CentOS, Ubuntu 25.10+)
if unit_exists chrony || unit_exists chronyd; then
  command -v timedatectl >/dev/null 2>&1 && sudo timedatectl set-ntp true || true
  SVC=$(unit_exists chrony && echo chrony || echo chronyd)
  CONF=$([ -f /etc/chrony/chrony.conf ] && echo /etc/chrony/chrony.conf || echo /etc/chrony.conf)

  grep -qE '^[[:space:]]*(server|pool)[[:space:]]+time\.cloudflare\.com' "$CONF" || echo "server time.cloudflare.com iburst maxpoll 10" | sudo tee -a "$CONF"
  sudo systemctl enable --now "$SVC"
  sudo systemctl restart "$SVC"
  sudo chronyc makestep
  chronyc tracking

# systemd-timesyncd-based distros (Debian, older Ubuntu, Arch, etc.)
elif unit_exists systemd-timesyncd; then
  command -v timedatectl >/dev/null 2>&1 && sudo timedatectl set-ntp true || true
  sudo mkdir -p /etc/systemd/timesyncd.conf.d
  sudo tee /etc/systemd/timesyncd.conf.d/ccxt-time-sync.conf > /dev/null <<'EOF'
[Time]
NTP=time.cloudflare.com pool.ntp.org
PollIntervalMaxSec=900
EOF
  sudo systemctl enable --now systemd-timesyncd
  sudo systemctl restart systemd-timesyncd
  timedatectl timesync-status

# Unsupported or no supported NTP service installed
elif unit_exists ntpd || unit_exists ntp || unit_exists ntpsec; then
  echo "ntpd is installed, which this script does not manage. Configure it manually (e.g. add 'server time.cloudflare.com iburst maxpoll 10' to /etc/ntp.conf and restart the service), or switch to chrony / systemd-timesyncd."
  exit 1
else
  echo "No supported NTP service (chrony or systemd-timesyncd) is installed."
  exit 1
fi