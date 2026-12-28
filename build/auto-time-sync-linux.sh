#!/usr/bin/env bash
set -euo pipefail

sudo timedatectl set-ntp true

if systemctl is-active --quiet chrony || systemctl is-active --quiet chronyd; then
  CONF=$([ -f /etc/chrony/chrony.conf ] && echo /etc/chrony/chrony.conf || echo /etc/chrony.conf)
  SVC=$(systemctl is-active --quiet chrony && echo chrony || echo chronyd)

  grep -q "time.cloudflare.com" "$CONF" || echo "server time.cloudflare.com iburst maxpoll 10" | sudo tee -a "$CONF"
  sudo systemctl restart "$SVC"
  sudo chronyc makestep
  chronyc tracking
elif systemctl is-active --quiet systemd-timesyncd; then
  sudo mkdir -p /etc/systemd/timesyncd.conf.d
  sudo tee /etc/systemd/timesyncd.conf.d/local.conf > /dev/null <<'EOF'
[Time]
NTP=time.cloudflare.com pool.ntp.org
PollIntervalMaxSec=900
EOF
  sudo systemctl restart systemd-timesyncd
  timedatectl timesync-status
else
  echo "Neither chrony nor systemd-timesyncd is active."
  exit 1
fi