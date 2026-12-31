---
sidebar_position: 7
sidebar_label: "Proxmox LXC"
---
# Proxmox LXC

This script creates an unprivileged Ubuntu 26.04 LTS container on your Proxmox VE host, installs Docker in it, and runs the normal AliasVault install script. After that, everything works the same as any other `install.sh` installation.

:::info[Requirements]
- An up-to-date Proxmox VE host, version 9.1 or newer (amd64)
- 2 GB memory and 16 GB disk space for the container
- Internet access from the container
:::

## Install

1. Open a shell on the Proxmox VE host as root, and download the script:
```bash
curl -fsSL https://raw.githubusercontent.com/aliasvault/aliasvault/main/scripts/proxmox/create-lxc.sh -o create-lxc.sh
```

2. Read it if you want to know what it does, then run it:
```bash
bash create-lxc.sh
```

The script shows the settings and asks for confirmation before it creates anything. At the end it shows the address and the admin password.

## Settings

Set these environment variables to change the defaults:

| Variable | Default | Description |
|---|---|---|
| `CT_ID` | next free ID | Container ID |
| `CT_HOSTNAME` | `aliasvault` | Hostname |
| `CT_CORES` | `2` | CPU cores |
| `CT_MEMORY` | `2048` | Memory in MB |
| `CT_DISK` | `16` | Disk size in GB |
| `CT_STORAGE` | asks | Storage for the container disk |
| `CT_TEMPLATE_STORAGE` | asks | Storage for the Ubuntu template |
| `CT_BRIDGE` | `vmbr0` | Network bridge |
| `CT_VLAN` | none | VLAN tag |
| `CT_IP` | `dhcp` | `dhcp`, or an address such as `192.168.1.50/24` |
| `CT_GATEWAY` | none | Gateway, required with a static address |
| `CT_YES` | `false` | `true` skips all questions |

For example, with a static address:

```bash
CT_IP=192.168.1.50/24 CT_GATEWAY=192.168.1.1 bash create-lxc.sh
```

## Update and configure

Open the container and use `install.sh` as described in the rest of this guide:

```bash
pct enter <container ID>
cd /opt/aliasvault
./install.sh update
```

If you use your own reverse proxy, set `FORCE_HTTPS_REDIRECT=false` in `/opt/aliasvault/.env`, run `./install.sh restart`, and point the proxy to port 80 of the container. See [Trusted proxies](./trusted-proxies.md) to limit which proxies are trusted.

## Backup

A Proxmox backup of the container includes all AliasVault data. Create one before each update.

## Troubleshooting

**`ip_unprivileged_port_start ... permission denied` when Docker starts a container**

The Proxmox host is missing an AppArmor fix that current Docker versions need. Update the host, so that it has `lxc-pve` 6.0.5-2 or newer. Then restart the container and run `./install.sh install -y` in `/opt/aliasvault`.
