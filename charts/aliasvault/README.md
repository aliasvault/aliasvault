# AliasVault Helm chart

Installs AliasVault on Kubernetes or OpenShift, using the same images as `install.sh`.

```bash
helm install aliasvault oci://ghcr.io/aliasvault/charts/aliasvault \
  --namespace aliasvault --create-namespace \
  --set ingress.enabled=true \
  --set ingress.host=aliasvault.example.com
```

- Installation guide: https://docs.aliasvault.com/installation/kubernetes/
- All settings: [values.yaml](values.yaml)

## Design notes

- Nothing runs as root. The nginx configuration comes from a ConfigMap, because the image entrypoints rewrite files inside the image.
- The reverse proxy stays in front of the apps, because they trust the client IP headers it sets. The NetworkPolicy blocks other access.
- `templates/web-config.yaml` is based on `apps/server/nginx-80-443.conf`. Change both when a route changes.
