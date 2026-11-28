#!/usr/bin/env bash
# Second step after setup.sh, run once (and safe to rerun) as "ubuntu" on the Oracle VM:
#
#   DEPLOY_PUBKEY="ssh-ed25519 AAAA... github-actions-deploy" bash /opt/poultry/deploy/oracle/harden.sh
#
#   - automatic security upgrades (unattended-upgrades)
#   - SSH: keys only, no root login
#   - the PostgreSQL 17 client, for backups
#   - systemd timers (times in UTC; India is UTC+5:30):
#       poultry-backup     21:00 daily   deploy/oracle/backup.sh
#       poultry-prewarm    21:30 daily   npm run cache:prewarm (the most-asked questions, answered ahead of time)
#       poultry-keepalive  06:00 daily   npm run db:keepalive (keeps the free Supabase project from pausing)
#   - when DEPLOY_PUBKEY is set: GitHub Actions' deploy key, allowed to run only deploy/oracle/ssh-deploy.sh
set -euo pipefail
APP_DIR="${APP_DIR:-/opt/poultry}"
RUN_USER="${RUN_USER:-$USER}"

echo "== Automatic security upgrades"
sudo apt-get update
sudo apt-get install -y unattended-upgrades
printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' |
  sudo tee /etc/apt/apt.conf.d/20auto-upgrades >/dev/null
sudo systemctl enable --now unattended-upgrades

echo "== SSH: keys only"
printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin no\n' |
  sudo tee /etc/ssh/sshd_config.d/10-kukkut.conf >/dev/null
sudo sshd -t
sudo systemctl reload ssh

echo "== PostgreSQL 17 client"
if ! pg_dump --version 2>/dev/null | grep -q ' 17\.'; then
  sudo install -d /usr/share/postgresql-common/pgdg
  sudo curl -fsSL -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc https://www.postgresql.org/media/keys/ACCC4CF8.asc
  echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt $(. /etc/os-release && echo "$VERSION_CODENAME")-pgdg main" |
    sudo tee /etc/apt/sources.list.d/pgdg.list >/dev/null
  sudo apt-get update
  sudo apt-get install -y postgresql-client-17
fi

echo "== Timers"
timer() {
  local name="$1" when="$2" command="$3" description="$4"
  sudo tee "/etc/systemd/system/$name.service" >/dev/null <<EOF
[Unit]
Description=$description
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
User=$RUN_USER
WorkingDirectory=$APP_DIR/backend
ExecStart=/bin/bash -c '$command'
EOF
  sudo tee "/etc/systemd/system/$name.timer" >/dev/null <<EOF
[Unit]
Description=$description (schedule)

[Timer]
OnCalendar=*-*-* $when UTC
Persistent=true
RandomizedDelaySec=300

[Install]
WantedBy=timers.target
EOF
}
timer poultry-backup "21:00:00" "bash $APP_DIR/deploy/oracle/backup.sh" "Kukkut database backup"
timer poultry-prewarm "21:30:00" "npm run cache:prewarm" "Kukkut answer cache prewarm"
timer poultry-keepalive "06:00:00" "npm run db:keepalive" "Kukkut Supabase keep-alive"
sudo systemctl daemon-reload
sudo systemctl enable --now poultry-backup.timer poultry-prewarm.timer poultry-keepalive.timer

if [ -n "${DEPLOY_PUBKEY:-}" ]; then
  echo "== Deploy key for GitHub Actions"
  line="command=\"bash $APP_DIR/deploy/oracle/ssh-deploy.sh\",no-port-forwarding,no-X11-forwarding,no-agent-forwarding,no-pty $DEPLOY_PUBKEY"
  install -m 700 -d "$HOME/.ssh"
  touch "$HOME/.ssh/authorized_keys"
  chmod 600 "$HOME/.ssh/authorized_keys"
  key_body="$(printf '%s' "$DEPLOY_PUBKEY" | awk '{print $2}')"
  grep -qF "$key_body" "$HOME/.ssh/authorized_keys" || printf '%s\n' "$line" >> "$HOME/.ssh/authorized_keys"
fi

echo
systemctl list-timers 'poultry-*' --no-pager
echo
echo "Check now: sudo systemctl start poultry-keepalive poultry-backup && journalctl -u poultry-keepalive -u poultry-backup -n 20"
