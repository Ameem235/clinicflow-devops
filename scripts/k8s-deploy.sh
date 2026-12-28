#!/usr/bin/env bash
# Deploys ClinicFlow to the Kubernetes cluster in $KUBECONFIG.
#   usage: scripts/k8s-deploy.sh <dockerhub-user> <image-tag>
set -euo pipefail
USER_NAME=${1:?dockerhub user}
TAG=${2:?image tag}
cd "$(dirname "$0")/.."
bash scripts/k8s-secrets.sh
kubectl apply -f k8s/00-namespace.yaml -f k8s/01-configmap.yaml -f k8s/02-mysql.yaml -f k8s/05-hpa.yaml
for f in k8s/03-backend.yaml k8s/04-frontend.yaml; do
  sed -e "s#DOCKERHUB_USER/clinicflow-\(backend\|frontend\):latest#${USER_NAME}/clinicflow-\1:${TAG}#" "$f" | kubectl apply -f -
done
kubectl -n clinicflow rollout status statefulset/mysql --timeout=300s
kubectl -n clinicflow rollout status deployment/backend --timeout=300s
kubectl -n clinicflow rollout status deployment/frontend --timeout=180s
kubectl -n clinicflow get pods -o wide
