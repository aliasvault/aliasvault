---
sidebar_position: 4
sidebar_label: "Kubernetes and OpenShift"
---
# Kubernetes and OpenShift

The Helm chart runs AliasVault with one Deployment per service and a PostgreSQL StatefulSet. It works on Kubernetes 1.27 or newer and on OpenShift 4.14 or newer. All containers run without root.

The chart is published as an OCI artifact, so you don't need to add a repository:

```
oci://ghcr.io/aliasvault/charts/aliasvault
```

You need Helm 3.8 or newer, a default StorageClass, and HTTPS on your Ingress or Route. The chart version is the same as the AliasVault version.

## Install on Kubernetes

Create a `values.yaml`:

```yaml
ingress:
  enabled: true
  className: nginx
  host: aliasvault.example.com
  annotations:
    # Example for cert-manager
    cert-manager.io/cluster-issuer: letsencrypt
    # Only for ingress-nginx: allow large vaults, and keep the admin WebSocket open
    nginx.ingress.kubernetes.io/proxy-body-size: 100m
    nginx.ingress.kubernetes.io/proxy-read-timeout: "3600"
  tls:
    secretName: aliasvault-tls
```

Then install the chart:

```bash
helm install aliasvault oci://ghcr.io/aliasvault/charts/aliasvault \
  --namespace aliasvault --create-namespace -f values.yaml
```

## Install on OpenShift

Use a Route in place of an Ingress. The router provides the TLS certificate:

```yaml
platform: openshift
route:
  enabled: true
  host: aliasvault.apps.example.com
```

```bash
helm install aliasvault oci://ghcr.io/aliasvault/charts/aliasvault \
  --namespace aliasvault --create-namespace -f values.yaml
```

The pods are made for the default `restricted-v2` SCC. No extra SCC or service account permissions are needed.

## Admin password

You can only log in to `/admin` after you set a password. Create the hash:

```bash
docker run --rm ghcr.io/aliasvault/installcli:latest hash-password 'your-password'
```

Add it to your values with the current time in UTC, and run `helm upgrade`. To change the password later, set a new hash and a newer time.

```yaml
secrets:
  adminPasswordHash: "AQAAAA..."
  adminPasswordGeneratedAt: "2026-01-31T12:00:00Z"
```

## Secrets

By default the chart generates the database password and JWT key in the Secret `aliasvault-secrets`. Upgrades reuse it, and uninstalling keeps it. Back it up together with the database.

To manage the Secret yourself, create it and set `secrets.existingSecret` to its name:

```bash
kubectl -n aliasvault create secret generic my-aliasvault-secrets \
  --from-literal=postgres_password="$(openssl rand -hex 32)" \
  --from-literal=jwt_key="$(openssl rand -base64 32)" \
  --from-literal=abuse_metrics_salt="$(openssl rand -base64 32)" \
  --from-literal=admin_password_hash="<hash>|2026-01-31T12:00:00Z"
```

`abuse_metrics_salt` and `admin_password_hash` are optional.

### Argo CD

:::warning
Argo CD renders the chart without access to the cluster, so a generated Secret would get new values on every sync. Always set `secrets.existingSecret`, and set `platform` explicitly.
:::

```yaml
apiVersion: argoproj.io/v1alpha1
kind: Application
metadata:
  name: aliasvault
  namespace: argocd
spec:
  project: default
  source:
    repoURL: ghcr.io/aliasvault/charts
    chart: aliasvault
    targetRevision: <version>
    helm:
      valuesObject:
        platform: openshift # or kubernetes
        secrets:
          existingSecret: my-aliasvault-secrets
        route:
          enabled: true
          host: aliasvault.apps.example.com
  destination:
    server: https://kubernetes.default.svc
    namespace: aliasvault
```

## External PostgreSQL

The built-in PostgreSQL is a single instance without backups. To use your own server or an operator:

```yaml
postgresql:
  enabled: false
externalDatabase:
  host: postgres.example.com
  database: aliasvault
  user: aliasvault
  existingSecret: my-database-secret
  existingSecretPasswordKey: password
```

## Receiving email

An Ingress or Route only carries HTTP. The SMTP service therefore gets its own `LoadBalancer` Service on ports 25 and 587, so your cluster needs a load balancer such as MetalLB or the one from your cloud provider.

```yaml
config:
  privateEmailDomains:
    - example.com
smtp:
  enabled: true
  advertisedHostname: mail.example.com
```

For STARTTLS, set `smtp.tls.existingSecret` to a Secret that holds the certificate and private key combined in the key `tls-combined.pem`. cert-manager adds this key when you set `additionalOutputFormats` to `CombinedPEM`. Restart the SMTP pods after a renewal.

See the [DNS setup](../script/index.md#32-dns-configuration) for the MX records.

## Client IP addresses

AliasVault trusts `X-Forwarded-For` from private IPv4 ranges by default. Any pod in those ranges can reach the reverse proxy and pretend to be another client. Set `config.trustedProxies` to the addresses of your ingress controller to prevent this, especially if you use `config.adminIpAllowlist`.

If your router uses the host network or a different range, add that range. Otherwise all clients appear with the router's address.

## Update

Back up the database first, because the API migrates it when it starts. AliasVault is briefly unavailable during an update.

```bash
kubectl -n aliasvault exec aliasvault-postgres-0 -- \
  pg_dump -U aliasvault aliasvault > aliasvault.sql

helm upgrade aliasvault oci://ghcr.io/aliasvault/charts/aliasvault \
  --namespace aliasvault -f values.yaml
```

## Uninstall

```bash
helm uninstall aliasvault --namespace aliasvault
```

The Secret and the database volume are kept. To delete all data permanently:

```bash
kubectl -n aliasvault delete secret aliasvault-secrets
kubectl -n aliasvault delete pvc data-aliasvault-postgres-0
```
