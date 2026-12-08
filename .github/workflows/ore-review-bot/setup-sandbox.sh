set -eo pipefail
sudo apt-get update -qq
sudo apt-get install -y --no-install-recommends bubblewrap socat
sudo tee /etc/apparmor.d/bwrap > /dev/null <<'EOF'
abi <abi/4.0>,
include <tunables/global>
profile bwrap /usr/bin/bwrap flags=(unconfined) {
  userns,
}
EOF
if [ -f /etc/apparmor.d/bwrap-userns-restrict ]; then
  sudo apparmor_parser -R /etc/apparmor.d/bwrap-userns-restrict
fi
sudo apparmor_parser -r /etc/apparmor.d/bwrap
