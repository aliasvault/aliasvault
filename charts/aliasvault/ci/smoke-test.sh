#!/usr/bin/env bash
# Checks that a release named "aliasvault" in the current namespace serves all of its endpoints.
set -euo pipefail

for workload in statefulset/aliasvault-postgres deployment/aliasvault-{api,admin,client,task-runner,smtp,reverse-proxy}; do
    kubectl rollout status "$workload" --timeout=5m
done

kubectl port-forward service/aliasvault-reverse-proxy 8080 >/dev/null &
kubectl port-forward service/aliasvault-smtp 2525:25 >/dev/null &
trap 'kill $(jobs -p)' EXIT
sleep 3

expect() {
    local path=$1 pattern=$2 body
    body=$(curl --fail --silent --show-error --location --retry 5 --retry-all-errors "http://localhost:8080$path")
    if ! grep -q "$pattern" <<<"$body"; then
        echo "Unexpected response from $path: $body"
        exit 1
    fi
    echo "OK $path"
}

expect /api '^OK$'
expect / '<div id="app"'
expect /appsettings.json '"DeploymentMode": "helm"'
expect /admin/user/login 'AliasVault'

exec 3<>/dev/tcp/localhost/2525
read -r -t 10 banner <&3
[[ $banner == 220* ]] || { echo "Unexpected SMTP banner: $banner"; exit 1; }
echo "OK smtp: $banner"

restarts=$(kubectl get pods -o jsonpath='{range .items[*]}{.metadata.name}{" "}{.status.containerStatuses[0].restartCount}{"\n"}{end}')
echo "Restarts:"
echo "$restarts"
