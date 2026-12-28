#!/usr/bin/env bash
set -euo pipefail

# Non-systemd environments (containers, WSL1, Alpine/OpenRC)
if ! command -v systemctl >/dev/null 2>&1; then
  echo "systemd/systemctl not found. Neither chrony nor systemd-timesyncd can be managed automatically."
  exit 1
fi


# A) chrony-based distros (RHEL, Fedora, CentOS, Ubuntu 25.10+)
if systemctl is-active --quiet chrony || systemctl is-active --quiet chronyd; then
  command -v timedatectl >/dev/null 2>&1 && sudo timedatectl set-ntp true || true
  CONF=$([ -f /etc/chrony/chrony.conf ] && echo /etc/chrony/chrony.conf || echo /etc/chrony.conf)
  SVC=$(systemctl is-active --quiet chrony && echo chrony || echo chronyd)

  grep -q "time.cloudflare.com" "$CONF" || echo "server time.cloudflare.com iburst maxpoll 12" | sudo tee -a "$CONF"
  sudo systemctl restart "$SVC"
  sudo chronyc makestep
  chronyc tracking


# B) systemd-timesyncd-based distros (Debian, older Ubuntu, Arch, etc.)
elif systemctl is-active --quiet systemd-timesyncd; then
  command -v timedatectl >/dev/null 2>&1 && sudo timedatectl set-ntp true || true
  sudo mkdir -p /etc/systemd/timesyncd.conf.d
  sudo tee /etc/systemd/timesyncd.conf.d/local.conf > /dev/null <<'EOF'
[Time]
NTP=time.cloudflare.com pool.ntp.org
PollIntervalMaxSec=3600
EOF
  sudo systemctl restart systemd-timesyncd
  timedatectl timesync-status

# Unsupported or inactive NTP service
else
  echo "Neither chrony nor systemd-timesyncd is active."
  exit 1
fi