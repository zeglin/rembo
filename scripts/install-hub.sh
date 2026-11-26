#!/bin/sh
# Installs or upgrades the rembo hub on a systemd Linux host (IP mode, ADR-0010):
# own Node.js under /opt/rembo, service user "rembo", data in /var/lib/rembo,
# TLS served by the hub with a self-signed certificate that account keys pin.
#
#   sudo sh install-hub.sh <public-address> <port> <path-to-rembo-server-cli.js>
#
# Safe to run again (upgrade): the certificate, database and keys are kept.
# It does not touch any firewall: open <port>/tcp on the host and at the cloud provider.
# shortcut: stands in for `rembo-server init`; replace it when that installer exists.
set -eu
[ $# -eq 3 ] || { echo "usage: install-hub.sh <public-address> <port> <rembo-server-cli.js>" >&2; exit 2; }
ADDR=$1 PORT=$2 BUNDLE=$3
NODE_VERSION=24.20.0
case $(uname -m) in
  aarch64 | arm64) ARCH=arm64 ;;
  x86_64) ARCH=x64 ;;
  *) echo "unsupported CPU: $(uname -m)" >&2; exit 1 ;;
esac
NODE=/opt/rembo/node-v$NODE_VERSION-linux-$ARCH

id rembo >/dev/null 2>&1 || useradd --system --home-dir /var/lib/rembo --shell /usr/sbin/nologin rembo
install -d -m 755 /opt/rembo
install -d -m 700 -o rembo -g rembo /var/lib/rembo

if [ ! -x "$NODE/bin/node" ]; then
  tmp=$(mktemp -d)
  name=node-v$NODE_VERSION-linux-$ARCH.tar.xz
  curl -fsSL -o "$tmp/$name" "https://nodejs.org/dist/v$NODE_VERSION/$name"
  curl -fsSL "https://nodejs.org/dist/v$NODE_VERSION/SHASUMS256.txt" | grep " $name\$" | (cd "$tmp" && sha256sum -c -)
  tar -xJf "$tmp/$name" -C /opt/rembo
  rm -rf "$tmp"
fi
install -m 644 "$BUNDLE" /opt/rembo/rembo-server.js

# Admin commands run as the service user, which owns the data: sudo rembo-server status
cat >/usr/local/bin/rembo-server <<EOF
#!/bin/sh
exec runuser -u rembo -- $NODE/bin/node /opt/rembo/rembo-server.js "\$@"
EOF
chmod 755 /usr/local/bin/rembo-server

if [ ! -f /var/lib/rembo/tls/cert.pem ]; then
  case $ADDR in
    *:*) kind=--ip ;;
    *[!0-9.]*) kind=--dns ;;
    *) kind=--ip ;;
  esac
  rembo-server tls create "$kind" "$ADDR"
fi

cat >/etc/systemd/system/rembo-hub.service <<EOF
[Unit]
Description=rembo hub
After=network-online.target
Wants=network-online.target

[Service]
User=rembo
ExecStart=$NODE/bin/node /opt/rembo/rembo-server.js serve --host 0.0.0.0 --port $PORT --tls
Restart=on-failure
AmbientCapabilities=CAP_NET_BIND_SERVICE
CapabilityBoundingSet=CAP_NET_BIND_SERVICE
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
ReadWritePaths=/var/lib/rembo

[Install]
WantedBy=multi-user.target
EOF

cat >/etc/systemd/system/rembo-backup.service <<EOF
[Unit]
Description=rembo hub backup (database, certificate; ciphertext only)

[Service]
Type=oneshot
User=rembo
ExecStart=$NODE/bin/node /opt/rembo/rembo-server.js backup
EOF

cat >/etc/systemd/system/rembo-backup.timer <<EOF
[Unit]
Description=Daily rembo hub backup

[Timer]
OnCalendar=daily
Persistent=true

[Install]
WantedBy=timers.target
EOF

systemctl daemon-reload
systemctl enable --quiet rembo-hub.service rembo-backup.timer
systemctl restart rembo-hub.service
systemctl start rembo-backup.timer
sleep 2
systemctl is-active rembo-hub.service
rembo-server status
echo
echo "Next: sudo rembo-server key create --url https://$ADDR:$PORT"
