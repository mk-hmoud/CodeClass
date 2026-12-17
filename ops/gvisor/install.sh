#!/bin/sh
# Install gVisor (runsc) and register it with Docker, so the judge can run
# every sandbox under it (JUDGE_SANDBOX_RUNTIME=runsc in .env).
#
#   sudo ./ops/gvisor/install.sh
#
# Debian/Ubuntu only. Docker is *reloaded*, not restarted: running containers
# are not touched. Undo: remove the "runsc" entry from /etc/docker/daemon.json,
# `systemctl reload docker`, and unset JUDGE_SANDBOX_RUNTIME.
set -eu

if [ "$(id -u)" -ne 0 ]; then
  echo "Run this with sudo." >&2
  exit 1
fi

if [ -f /etc/docker/daemon.json ]; then
  cp /etc/docker/daemon.json "/etc/docker/daemon.json.bak.$(date +%Y%m%d%H%M%S)"
  echo "Backed up the existing /etc/docker/daemon.json"
fi

apt-get update -q
apt-get install -y -q ca-certificates curl gnupg
curl -fsSL https://gvisor.dev/archive.key | gpg --dearmor --yes -o /usr/share/keyrings/gvisor-archive-keyring.gpg
echo "deb [arch=$(dpkg --print-architecture) signed-by=/usr/share/keyrings/gvisor-archive-keyring.gpg] https://storage.googleapis.com/gvisor/releases release main" \
  > /etc/apt/sources.list.d/gvisor.list
apt-get update -q
apt-get install -y -q runsc

# Adds {"runtimes": {"runsc": {"path": "/usr/bin/runsc"}}} to daemon.json,
# keeping anything already there.
runsc install
systemctl reload docker

echo
runsc --version | head -n 1
if docker info --format '{{json .Runtimes}}' | grep -q '"runsc"'; then
  echo "OK: Docker lists the runsc runtime."
else
  echo "Docker does not list runsc yet; try: systemctl restart docker (restarts containers)." >&2
  exit 1
fi
