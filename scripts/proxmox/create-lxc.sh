#!/usr/bin/env bash
# Creates an unprivileged Ubuntu LXC container on a Proxmox VE host and installs AliasVault
# in it with install.sh. Run this as root on the Proxmox VE host.
#
# Every setting below can be overridden with an environment variable, for example:
#   CT_DISK=32 CT_BRIDGE=vmbr1 CT_YES=true ./create-lxc.sh

set -euo pipefail

CT_ID="${CT_ID:-}"                    # Default: next free ID
CT_HOSTNAME="${CT_HOSTNAME:-aliasvault}"
CT_CORES="${CT_CORES:-2}"
CT_MEMORY="${CT_MEMORY:-2048}"        # MB
CT_DISK="${CT_DISK:-16}"              # GB
CT_BRIDGE="${CT_BRIDGE:-vmbr0}"
CT_VLAN="${CT_VLAN:-}"
CT_IP="${CT_IP:-dhcp}"                # "dhcp" or an address with prefix, e.g. 192.168.1.50/24
CT_GATEWAY="${CT_GATEWAY:-}"          # Required with a static CT_IP
CT_STORAGE="${CT_STORAGE:-}"          # Default: ask when there is more than one
CT_TEMPLATE_STORAGE="${CT_TEMPLATE_STORAGE:-}"
CT_YES="${CT_YES:-false}"             # true = don't ask questions

INSTALL_DIR="/opt/aliasvault"
INSTALL_SCRIPT_URL="https://github.com/aliasvault/aliasvault/releases/latest/download/install.sh"
CREATED=false

info() { printf '\033[0;36m> %s\033[0m\n' "$1"; }
fail() { printf '\033[0;31mError: %s\033[0m\n' "$1" >&2; exit 1; }

on_exit() {
    local exit_code=$?
    if [ "$exit_code" -ne 0 ] && [ "$CREATED" = true ]; then
        printf '\nThe installation did not finish. Container %s was kept so you can inspect it:\n' "$CT_ID" >&2
        printf '  pct enter %s\n' "$CT_ID" >&2
        printf 'To remove it and try again:\n  pct stop %s; pct destroy %s\n' "$CT_ID" "$CT_ID" >&2
    fi
}
trap on_exit EXIT

# Prints the active storage for a content type. Asks when there are several, unless CT_YES is true.
select_storage() {
    local content="$1" label="$2" storages storage
    mapfile -t storages < <(pvesm status --content "$content" | awk 'NR > 1 && $3 == "active" { print $1 }')
    [ "${#storages[@]}" -gt 0 ] || fail "No active storage found for $label."

    if [ "${#storages[@]}" -eq 1 ] || [ "$CT_YES" = true ]; then
        echo "${storages[0]}"
        return
    fi

    printf 'Select the storage for %s:\n' "$label" >&2
    PS3="Number: "
    select storage in "${storages[@]}"; do
        if [ -n "$storage" ]; then
            echo "$storage"
            return
        fi
    done
    fail "No storage selected."
}

check_host() {
    [ "$(id -u)" -eq 0 ] || fail "Run this script as root."
    command -v pct >/dev/null || fail "Run this script on a Proxmox VE host."
    [ "$(dpkg --print-architecture)" = "amd64" ] || fail "This script only supports amd64 hosts."
    [ "$CT_IP" = "dhcp" ] || [ -n "$CT_GATEWAY" ] || fail "Set CT_GATEWAY when you use a static CT_IP."
}

confirm_settings() {
    cat <<EOF

AliasVault will be installed in a new container:

  ID:        $CT_ID
  Hostname:  $CT_HOSTNAME
  Resources: $CT_CORES cores, $CT_MEMORY MB memory, $CT_DISK GB disk on $CT_STORAGE
  Network:   $CT_IP on $CT_BRIDGE${CT_VLAN:+, VLAN $CT_VLAN}

EOF
    [ "$CT_YES" = true ] && return
    local reply
    read -r -p "Continue? [y/N]: " reply
    [[ "$reply" =~ ^[Yy]$ ]] || { echo "Cancelled, nothing was changed."; exit 0; }
}

create_container() {
    local template network

    info "Downloading the Ubuntu 26.04 LTS template"
    pveam update >/dev/null
    template=$(pveam available --section system | awk '$2 ~ /^ubuntu-26\.04-standard.*amd64/ { print $2 }' | sort -V | tail -n 1)
    [ -n "$template" ] || fail "No Ubuntu 26.04 template is available. This script needs Proxmox VE 9.1 or newer."
    if [[ "$(pveam list "$CT_TEMPLATE_STORAGE")" != *"$template"* ]]; then
        pveam download "$CT_TEMPLATE_STORAGE" "$template" >/dev/null
    fi

    network="name=eth0,bridge=$CT_BRIDGE,ip=$CT_IP"
    [ -z "$CT_GATEWAY" ] || network+=",gw=$CT_GATEWAY"
    [ -z "$CT_VLAN" ] || network+=",tag=$CT_VLAN"

    info "Creating container $CT_ID"
    # Docker needs nesting and keyctl to run in an unprivileged container.
    pct create "$CT_ID" "$CT_TEMPLATE_STORAGE:vztmpl/$template" \
        --hostname "$CT_HOSTNAME" \
        --cores "$CT_CORES" \
        --memory "$CT_MEMORY" \
        --swap 512 \
        --rootfs "$CT_STORAGE:$CT_DISK" \
        --net0 "$network" \
        --unprivileged 1 \
        --features nesting=1,keyctl=1 \
        --onboot 1 >/dev/null
    CREATED=true
    pct start "$CT_ID"

    info "Waiting for the network"
    for _ in $(seq 1 30); do
        if pct exec "$CT_ID" -- getent hosts github.com >/dev/null 2>&1; then
            return
        fi
        sleep 2
    done
    fail "The container has no working network or DNS."
}

# shellcheck disable=SC2016 # The quoted code runs, and expands its variables, inside the container.
install_aliasvault() {
    info "Installing Docker"
    # Follows https://docs.docker.com/engine/install/ubuntu/
    pct exec "$CT_ID" -- bash -euo pipefail -c '
        export DEBIAN_FRONTEND=noninteractive LC_ALL=C.UTF-8
        apt-get update -qq
        apt-get upgrade -y -qq >/dev/null
        apt-get install -y -qq ca-certificates curl openssl >/dev/null
        install -m 0755 -d /etc/apt/keyrings
        curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
        . /etc/os-release
        echo "deb [signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $VERSION_CODENAME stable" \
            > /etc/apt/sources.list.d/docker.list
        apt-get update -qq
        apt-get install -y -qq docker-ce docker-ce-cli containerd.io docker-compose-plugin >/dev/null
    '

    info "Installing AliasVault"
    pct exec "$CT_ID" -- bash -euo pipefail -c '
        export LC_ALL=C.UTF-8
        mkdir -p "$1"
        cd "$1"
        curl -fsSL "$2" -o install.sh
        chmod +x install.sh
        ./install.sh install -y
    ' _ "$INSTALL_DIR" "$INSTALL_SCRIPT_URL"
}

main() {
    check_host
    [ -n "$CT_ID" ] || CT_ID=$(pvesh get /cluster/nextid)
    [ -n "$CT_STORAGE" ] || CT_STORAGE=$(select_storage rootdir "the container disk")
    [ -n "$CT_TEMPLATE_STORAGE" ] || CT_TEMPLATE_STORAGE=$(select_storage vztmpl "the container template")
    confirm_settings
    create_container
    install_aliasvault

    local address
    # Read eth0 only: Docker adds its own addresses to the container.
    address=$(pct exec "$CT_ID" -- ip -4 -o address show dev eth0 scope global | awk 'NR == 1 { sub("/.*", "", $4); print $4 }')
    cat <<EOF

AliasVault is running in container $CT_ID. Open it from your network at:

  https://$address
  https://$address/admin (the password is shown above, save it now)

To manage AliasVault, open the container and use install.sh:

  pct enter $CT_ID
  cd $INSTALL_DIR && ./install.sh --help
EOF
}

main "$@"
