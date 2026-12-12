#!/usr/bin/env bash
# One-time hardening + install on a fresh Ubuntu 24.04/26.04 server.
#
#   sudo DOMAIN=marble.example.com EMAIL=admin@example.com ./setup-ubuntu.sh
#
# BEFORE running: make sure you can log in with an SSH KEY (password login is
# switched off below). Keep a second session open until you have verified a
# fresh key login works.
set -euo pipefail

: "${DOMAIN:?set DOMAIN=your.domain}"
: "${EMAIL:?set EMAIL=for Lets Encrypt notices}"
SSH_PORT="${SSH_PORT:-22}"
[ "$(id -u)" -eq 0 ] || { echo "run as root (sudo)"; exit 1; }
HERE="$(cd "$(dirname "$0")" && pwd)"

echo "== packages"
apt-get update
DEBIAN_FRONTEND=noninteractive apt-get -y full-upgrade
DEBIAN_FRONTEND=noninteractive apt-get -y install \
  nginx postgresql ufw fail2ban unattended-upgrades apt-listchanges \
  certbot nodejs npm age rsync openssl curl ca-certificates
node -v | grep -qE '^v(2[2-9]|[3-9][0-9])' || echo "WARNING: Node >= 22 required (install from NodeSource)"

echo "== automatic security updates"
dpkg-reconfigure -f noninteractive unattended-upgrades
cat > /etc/apt/apt.conf.d/52marble-unattended <<'EOF'
Unattended-Upgrade::Remove-Unused-Dependencies "true";
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "04:30";
EOF

echo "== SSH: keys only, no root"
install -d /etc/ssh/sshd_config.d
cat > /etc/ssh/sshd_config.d/10-marble-hardening.conf <<EOF
Port ${SSH_PORT}
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
PermitEmptyPasswords no
X11Forwarding no
AllowAgentForwarding no
MaxAuthTries 3
LoginGraceTime 30
ClientAliveInterval 300
ClientAliveCountMax 2
EOF
sshd -t
systemctl reload ssh 2>/dev/null || systemctl reload sshd

echo "== firewall: deny in, allow SSH/HTTP/HTTPS only"
ufw default deny incoming
ufw default allow outgoing
ufw limit "${SSH_PORT}/tcp"
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable

echo "== fail2ban: SSH brute force + nginx rate-limit offenders"
cat > /etc/fail2ban/jail.d/marble.local <<EOF
[DEFAULT]
bantime  = 1h
findtime = 10m
maxretry = 5
bantime.increment = true

[sshd]
enabled  = true
port     = ${SSH_PORT}
maxretry = 3

[nginx-limit-req]
enabled  = true
port     = http,https
logpath  = /var/log/nginx/error.log
maxretry = 20
EOF
systemctl enable --now fail2ban
systemctl restart fail2ban

echo "== kernel network hardening"
cat > /etc/sysctl.d/60-marble.conf <<'EOF'
net.ipv4.tcp_syncookies = 1
net.ipv4.conf.all.rp_filter = 1
net.ipv4.conf.default.rp_filter = 1
net.ipv4.conf.all.accept_redirects = 0
net.ipv6.conf.all.accept_redirects = 0
net.ipv4.conf.all.send_redirects = 0
net.ipv4.conf.all.accept_source_route = 0
net.ipv4.icmp_echo_ignore_broadcasts = 1
kernel.kptr_restrict = 2
kernel.dmesg_restrict = 1
fs.protected_symlinks = 1
fs.protected_hardlinks = 1
EOF
sysctl --system >/dev/null

echo "== service user and directories"
id marble >/dev/null 2>&1 || useradd --system --home /srv/marble --shell /usr/sbin/nologin marble
install -d -o root -g root -m 755 /srv/marble /srv/marble/web /srv/marble/api
install -d -o root -g root -m 700 /etc/marble /var/backups/marble

echo "== PostgreSQL: localhost only, scram, two roles"
PGCONF="$(sudo -u postgres psql -Atc 'SHOW config_file')"
PGHBA="$(sudo -u postgres psql -Atc 'SHOW hba_file')"
sed -i "s/^#\?listen_addresses.*/listen_addresses = 'localhost'/" "$PGCONF"
sed -i "s/^#\?password_encryption.*/password_encryption = scram-sha-256/" "$PGCONF"
grep -q '^log_connections' "$PGCONF" || echo "log_connections = on" >> "$PGCONF"
cp -n "$PGHBA" "$PGHBA.orig"
cat > "$PGHBA" <<'EOF'
# TYPE  DATABASE  USER          ADDRESS        METHOD
local   all       postgres                     peer
local   marble    marble_owner                 scram-sha-256
host    marble    marble_owner  127.0.0.1/32   scram-sha-256
host    marble    marble_app    127.0.0.1/32   scram-sha-256
host    marble    marble_app    ::1/128        scram-sha-256
# everything else is rejected
EOF
systemctl restart postgresql

if [ ! -f /etc/marble/owner.env ]; then
  OWNER_PW="$(openssl rand -hex 32)"
  APP_PW="$(openssl rand -hex 32)"
  sudo -u postgres psql -v ON_ERROR_STOP=1 -v owner_pw="'${OWNER_PW}'" -v app_pw="'${APP_PW}'" -f "$HERE/postgres.sql"
  umask 077
  echo "DATABASE_URL=postgres://marble_owner:${OWNER_PW}@127.0.0.1:5432/marble" > /etc/marble/owner.env
  {
    echo "NODE_ENV=production"
    echo "DATABASE_URL=postgres://marble_app:${APP_PW}@127.0.0.1:5432/marble"
    echo "SITE_ORIGIN=https://${DOMAIN}"
    echo "HOST=127.0.0.1"
    echo "PORT=8787"
    echo "TOMB_SECRET=$(openssl rand -hex 32)"
  } > /etc/marble/api.env
  chmod 600 /etc/marble/owner.env /etc/marble/api.env
  umask 022
fi
# v0.12 upgrade: older installs have no Daily Tomb secret yet.
if ! grep -q '^TOMB_SECRET=' /etc/marble/api.env; then
  ( umask 077; echo "TOMB_SECRET=$(openssl rand -hex 32)" >> /etc/marble/api.env )
fi

echo "== backup key (age)"
# Best: make the key pair OFFLINE (age-keygen -o marble-backup.key) and pass
# only its public half: BACKUP_AGE_RECIPIENT=age1... ./setup-ubuntu.sh
if [ ! -f /etc/marble/backup.pub ] && [ -n "${BACKUP_AGE_RECIPIENT:-}" ]; then
  echo "$BACKUP_AGE_RECIPIENT" > /etc/marble/backup.pub
fi
if [ ! -f /etc/marble/backup.pub ]; then
  echo "   no BACKUP_AGE_RECIPIENT: generating the key here. Copy the PRIVATE key OFF the server, then delete it."
  age-keygen -o /root/marble-backup.key 2>/dev/null
  age-keygen -y /root/marble-backup.key > /etc/marble/backup.pub
  chmod 600 /root/marble-backup.key
  echo "!! /root/marble-backup.key: store it offline, then: shred -u /root/marble-backup.key"
fi
install -m 700 "$HERE/backup.sh" /usr/local/sbin/marble-backup
install -m 644 "$HERE/marble-backup.service" "$HERE/marble-backup.timer" /etc/systemd/system/

echo "== nginx + TLS (Let's Encrypt)"
install -m 644 "$HERE/marble-proxy.conf" /etc/nginx/snippets/marble-proxy.conf
install -m 644 "$HERE/marble-headers.conf" /etc/nginx/snippets/marble-headers.conf
if [ ! -d "/etc/letsencrypt/live/${DOMAIN}" ]; then
  # The stock default site serves /var/www/html on :80 for the first challenge.
  systemctl reload nginx
  certbot certonly --webroot -w /var/www/html -d "${DOMAIN}" --email "${EMAIL}" --agree-tos --non-interactive
fi
sed "s/marble.example.com/${DOMAIN}/g" "$HERE/nginx.conf" > /etc/nginx/sites-available/marble
ln -sf /etc/nginx/sites-available/marble /etc/nginx/sites-enabled/marble
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx
cat > /etc/letsencrypt/renewal-hooks/deploy/reload-nginx <<'EOF'
#!/bin/sh
systemctl reload nginx
EOF
chmod 755 /etc/letsencrypt/renewal-hooks/deploy/reload-nginx
systemctl enable --now certbot.timer 2>/dev/null || true

echo "== API service"
install -m 644 "$HERE/marble-api.service" /etc/systemd/system/marble-api.service
systemctl daemon-reload
systemctl enable marble-api.service
systemctl enable --now marble-backup.timer

echo
echo "Done. Next: run deploy/deploy.sh from your machine to upload the build."
echo "Check: ufw status verbose; fail2ban-client status; systemctl status marble-api"
