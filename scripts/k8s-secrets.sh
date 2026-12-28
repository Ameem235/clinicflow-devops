#!/usr/bin/env bash
# Creates the clinicflow-secrets Secret once, with random values, if it does not exist.
set -euo pipefail
NS=clinicflow
kubectl get ns "$NS" >/dev/null 2>&1 || kubectl create ns "$NS"
if ! kubectl -n "$NS" get secret clinicflow-secrets >/dev/null 2>&1; then
  kubectl -n "$NS" create secret generic clinicflow-secrets \
    --from-literal=MYSQL_ROOT_PASSWORD="$(openssl rand -hex 16)" \
    --from-literal=DB_PASSWORD="$(openssl rand -hex 16)" \
    --from-literal=JWT_SECRET="$(openssl rand -hex 32)"
  echo "created secret clinicflow-secrets"
fi
