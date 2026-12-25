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
# Some runners relay api.github.com through a loopback address, which the sandbox refuses unless the address itself is allowed.
address=$(getent ahostsv4 api.github.com | awk 'NR == 1 { print $1 }')
if [[ $address == 127.* ]]; then
  settings=$(dirname "$0")/settings.json
  relayed=$(jq --arg relay "$address:443" '.sandbox.network.allowedDomains += [$relay]' "$settings")
  echo "$relayed" > "$settings"
fi
