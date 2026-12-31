---
sidebar_position: 0
sidebar_label: "Overview"
---
# Self-host using Docker Compose (single container)
The following guide will walk you through the steps to install AliasVault via the All-In-One Docker container. This container uses `s6-overlay` to combine all AliasVault's services into one image for convenience. The only downside compared to the `install.sh` installer is that this version does NOT come with SSL/TLS support, so you'll have to make the container available through your own SSL/TLS proxy.

:::info[Requirements]
- Docker (20.10+) and Docker Compose (2.0+) installed on your system
 - See instructions: [https://docs.docker.com/engine/install/](https://docs.docker.com/engine/install/)
- You have existing SSL/TLS proxy infrastructure (Traefik, Nginx, HAProxy, Cloudflare Tunnel)
- Knowledge of working with direct Docker commands
- Knowledge of .yml and .env files
:::

## 1. Basic installation
1. Create a new folder where you want to store AliasVault's data and configuration folders.
```bash
mkdir aliasvault
cd aliasvault
```
2. Create a new `docker-compose.yml` file with the following contents. Note: the directories specified in `volumes:` will be auto-created in the current folder on container first start.

```yaml
services:
  aliasvault:
    image: ghcr.io/aliasvault/aliasvault:latest
    container_name: aliasvault
    restart: unless-stopped

    ports:
      - "80:80"
      - "443:443"
      - "25:25"
      - "587:587"

    volumes:
      - ./database:/database
      - ./logs:/logs
      - ./secrets:${SECRETS_PATH:-/secrets}
      - ./certificates:/certificates

    environment:
      FORCE_HTTPS_REDIRECT: "false"
      PUBLIC_REGISTRATION_ENABLED: "true"
```

:::tip
For a full overview of all available environment variables and what they do, see [.env.example](https://github.com/aliasvault/aliasvault/blob/main/.env.example) in the AliasVault repository.
:::

3. Run `docker compose up -d` to start the container.
4. After the container has started, AliasVault should now be running. You can access it at:

    - Admin Panel: http://localhost/admin
        - **Username:** admin
        - **Password:** [*Read instructions on page*]

    - Client Website: http://localhost/
        - Create your own account from here

    - API: http://localhost/api
        - Used for configuring the browser extension and mobile app to connect to your server

---

## 2. SSL/TLS configuration
To use AliasVault securely, HTTPS is required in the following situations:
- When accessing the web app from any address other than `localhost` (due to browser security restrictions)
- When using the mobile apps, which require the API URL to be served with a **publicly trusted** TLS certificate; otherwise, the app will not connect

You must set up and configure your own TLS/SSL infrastructure (such as Traefik, Nginx, HAProxy, or Cloudflare Tunnel) to make the AliasVault container accessible over HTTPS with a valid SSL/TLS certificate. For example: `https://aliasvault.yourdomain.com`.

**Note:** the mobile apps enforce SSL certificate validation at the OS level with no "Proceed anyway" option. If the web app and browser extension work but the mobile app does not: check the validity of your SSL cert: it must be issued by a publicly recognized CA (e.g. Let's Encrypt). Self-signed certificates, internal CAs, or ones manually added to the device keystore will not work.

---

## 3. Email Server Setup

AliasVault includes a built-in email server that allows you to generate email aliases on-the-fly for every website you use, and receive the emails straight in AliasVault.

:::note
If you skip this step, AliasVault will default to use public email domains offered by SpamOK. While this still works for creating aliases, it has privacy limitations. For complete privacy and control, we recommend setting up your own domain.
[Learn more about the differences between private and public email domains](../../security-architecture/private-vs-public-email.md).
:::

### 3.1 Requirements
- A **public IPv4 address** with ports 25 and 587 forwarded to your AliasVault server
- Open ports **25** and **587** on your server firewall for email SMTP traffic (*NOTE: some residential IP's block this, check with your ISP*).

#### Verifying Port Access

While the AliasVault docker containers are running, use `telnet` to confirm your public IP allows access to the ports:

```bash
# Test standard SMTP port
telnet <your-server-public-ip> 25

# Test secure SMTP port
telnet <your-server-public-ip> 587
```

### 3.2 DNS configuration
Choose your configuration: primary domain vs subdomain. AliasVault can be configured under:

- **A primary (top-level) domain**
  Example: `your-aliasvault.net`. This allows you to receive email on `%alias%@your-aliasvault.net`.

- **A subdomain of your existing domain**
  Example: `aliasvault.example.net`. This allows you to receive email on `%alias%@aliasvault.example.net`. Email sent to your main domain remains unaffected and will continue arriving in your usual inbox.

---

#### a) Setup using a primary domain

Configure the following DNS records **on your primary domain** (e.g. `your-aliasvault.net`):

| Name | Type | Priority | Content                   | TTL |
|------|------|----------|---------------------------|-----|
| mail | A    |          | `<your-server-public-ip>` | 3600 |
| @    | MX   | 10       | `mail.your-aliasvault.net`| 3600 |

> Replace `<your-server-public-ip>` with your actual server IP.

##### Example

- `mail.your-aliasvault.net` points to your server IP.
- Email to `@your-aliasvault.net` will be handled by your AliasVault server.

---

#### b) Setup using a subdomain

Configure the following DNS records **on your subdomain setup** (for example, `aliasvault.example.com`):

| Name                     | Type | Priority | Content                       | TTL |
|---------------------------|------|----------|-------------------------------|-----|
| mail.aliasvault           | A    |          | `<your-server-public-ip>`     | 3600 |
| aliasvault    | MX   | 10       | `mail.aliasvault.example.com` | 3600 |

> 🔹 Explanation:
> - `mail.aliasvault` creates a DNS A record for `mail.aliasvault.example.com` pointing to your server IP.
> - The MX record on `aliasvault.example` tells senders to send their mail addressed to `%@aliasvault.example.com` to `mail.aliasvault.example.com`.

> Replace `<your-server-public-ip>` with your actual server’s IP address.

##### Example

- `mail.aliasvault.example.com` points to your server IP.
- Emails to `user@aliasvault.example.com` will be handled by your AliasVault server.

This keeps the email configuration of your primary domain (`example.com`) completely separate, so you can keep receiving email on your normal email addresses and have unique AliasVault addresses too.

---

### 3.3 AliasVault server email domain configuration
After setting up your DNS, you have to configure AliasVault to let it know which email domains it should support. Update the `docker-compose.yml` file:

```bash
# ...
    environment:
      PRIVATE_EMAIL_DOMAINS: "yourdomain1.com,yourdomain2.com"
# ...
```

After updating the docker-compose.yml file, restart the Docker Compose stack:
```bash
# To apply new environment variables, containers must be recreated.
docker compose down
docker compose up -d
```

Afterwards, when you login to the AliasVault web app, you should now be able to create an alias with your configured private domain and be able to receive email on it.

:::note
Important: DNS propagation can take up to 24-48 hours. During this time, email delivery might be inconsistent.
:::

If you encounter any issues, feel free to join the [Discord chat](https://discord.gg/DsaXMTEtpF) to get help from other users and maintainers.

### 3.4 Optional: SMTP advertised hostname

When you expose SMTP (ports 25 and 587), remote clients see a **hostname** in the SMTP **banner** and **EHLO** responses. This value defaults to `aliasvault` which works fine for general email deliverability, but some diagnostic tools may check that this name is consistent with **reverse DNS (PTR)** with your email MX record.

If you wish to set this value, update the `docker-compose.yml` file:

```bash
# ...
    environment:
      SMTP_ADVERTISED_HOSTNAME: "mail.yourdomain1.com"
# ...
```

Restart the container after changing this value.

### 3.5 Optional: SMTP TLS (STARTTLS)

By default, SMTP TLS is disabled (`SMTP_TLS_ENABLED: "false"`). This does NOT significantly impact email deliverability: most email providers will still deliver to your server. However, if you want to enable TLS for SMTP connections:

1. Obtain a valid TLS certificate for your mail hostname (e.g., `mail.example.com`)
2. Combine the certificate and private key into a single `.pem` file
3. Place the `.pem` file in your `./certificates/smtp/` volume directory
4. Update your `docker-compose.yml` to set `SMTP_TLS_ENABLED: "true"`
5. Restart the container: `docker compose down && docker compose up -d`

:::note
If you have multiple mail domains, use a single certificate with Subject Alternative Names (SANs) covering all domains. If TLS is enabled but no valid certificate is found, the service will log a warning (visible in admin panel > general logs) and continue in non-TLS mode.
:::

---

## 4. Troubleshooting
For more detailed troubleshooting information, please refer to the [troubleshooting guide](./troubleshooting.md).

---

## 5. Support the project
Enjoying AliasVault? Please consider helping out the project by leaving a review for our apps, so more people get to discover AliasVault:

- [Chrome Web Store](https://chromewebstore.google.com/detail/aliasvault/bmoggiinmnodjphdjnmpcnlleamkfedj)
- [Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/aliasvault/)
- [Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/aliasvault/kabaanafahnjkfkplbnllebdmppdemfo)
- [Safari extension (Mac App Store)](https://apps.apple.com/app/id6743163173)
- [iOS App Store](https://apps.apple.com/us/app/aliasvault/id6745490915)
- [Google Play Store](https://play.google.com/store/apps/details?id=net.aliasvault.app)

AliasVault is fully free to self-host, with no license fees. If you wish to financially support the further development and maintenance of AliasVault, we welcome voluntary donations via [Open Collective](https://opencollective.com/aliasvault) or [Buy Me a Coffee](https://www.buymeacoffee.com/lanedirt). Donations help us keep AliasVault free for those who can't afford it, making privacy accessible to more people.

To hear about new releases and updates, follow AliasVault on [Mastodon](https://mastodon.social/@aliasvault), [Reddit](https://www.reddit.com/r/AliasVault/), [X](https://x.com/AliasVault), [YouTube](https://www.youtube.com/@AliasVault) or [Facebook](https://www.facebook.com/aliasvault), join the [Discord](https://discord.gg/DsaXMTEtpF) community, and star the project on [GitHub](https://github.com/aliasvault/aliasvault).

Found an issue or have a suggestion? [Create a new issue](https://github.com/aliasvault/aliasvault/issues/new/choose) on GitHub, or upvote an [existing issue](https://github.com/aliasvault/aliasvault/issues) so we know what matters most to you.
