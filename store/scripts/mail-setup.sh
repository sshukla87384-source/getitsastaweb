#!/usr/bin/env bash
# Get It Sasta — Mailbox (aane wale mail) ka server setup. Ek baar chalana kaafi hai; dobara chalane par kuch bigadta nahi.
#   sudo bash /opt/gis/store/scripts/mail-setup.sh
# Kya karta hai:  1) gis-store service ko port 25 par sunne ki ijazat (sirf wahi ek ijazat)
#                 2) /etc/gis/store.env mein MAIL_IN_PORT=25
#                 3) ufw chalu ho to port 25 kholta hai (mail aane ke liye)
#                 4) service restart karke jaanchta hai
# Wapas band karna ho:  MAIL_IN_PORT= (khaali) karo, "ufw delete allow 25/tcp", phir systemctl restart gis-store
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "Root se chalao: sudo bash $0"; exit 1; }
ENVF=/etc/gis/store.env; UNIT=gis-store; DROP=/etc/systemd/system/$UNIT.service.d
[[ -f $ENVF ]] || { echo "[!!] $ENVF nahi mila — pehle store install karo"; exit 1; }
if ss -ltnp 2>/dev/null | grep -E '[:.]25\s' | grep -qv node; then echo "[!!] Port 25 par pehle se koi aur program sun raha hai:"; ss -ltnp | grep -E '[:.]25\s'; exit 1; fi

echo "==> 1/4 Service ko port 25 ki ijazat"
mkdir -p "$DROP"
cat > "$DROP/mail.conf" <<'CONF'
# Get It Sasta: Mailbox (aane wale mail) port 25 par sunta hai — sirf itni hi ijazat
[Service]
CapabilityBoundingSet=CAP_NET_BIND_SERVICE
AmbientCapabilities=CAP_NET_BIND_SERVICE
CONF
echo "    [OK] $DROP/mail.conf"

echo "==> 2/4 Setting MAIL_IN_PORT=25"
if grep -q '^MAIL_IN_PORT=' "$ENVF"; then sed -i 's/^MAIL_IN_PORT=.*/MAIL_IN_PORT=25/' "$ENVF"
else printf '\n# Mailbox (aane wale mail, Admin -> Mailbox)\nMAIL_IN_PORT=25\n' >> "$ENVF"; fi
echo "    [OK] $ENVF"

echo "==> 3/4 Firewall"
if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -q '^Status: active'; then
  ufw allow 25/tcp comment 'gis mail in' >/dev/null && echo "    [OK] ufw: 25/tcp khula (baaki rules waise hi)"
else echo "    ufw chalu nahi — kuch nahi badla. (Hostinger panel ka firewall ho to wahan bhi port 25 kholna.)"; fi

echo "==> 4/4 Restart + jaanch"
systemctl daemon-reload
systemctl restart "$UNIT"
for _ in 1 2 3 4 5 6 7 8 9 10; do sleep 1; ss -ltn 2>/dev/null | grep -qE '[:.]25\s' && break; done
if [[ $(systemctl is-active "$UNIT") == active ]] && ss -ltn | grep -qE '[:.]25\s'; then
  echo "    [OK] $UNIT chal raha hai aur port 25 par sun raha hai"
  timeout 5 bash -c 'exec 3<>/dev/tcp/127.0.0.1/25 && head -n1 <&3' 2>/dev/null | sed 's/^/    jawab: /' || true
else
  echo "    [!!] Port 25 par nahi sun raha. Log:"; journalctl -u "$UNIT" -n 20 --no-pager | tail -n 20; exit 1
fi
echo "Ho gaya. Ab DNS mein MX record is server ki taraf ho to mail Admin -> Mailbox mein aayenge."
