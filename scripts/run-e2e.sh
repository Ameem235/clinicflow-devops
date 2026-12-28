#!/usr/bin/env bash
# Spins up a throw-away copy of the full stack, runs the Playwright and Selenium/Pylenium
# UI tests against it, writes JUnit results to ./reports and always tears the stack down.
#   usage: scripts/run-e2e.sh [image-tag]      (images must already be built/tagged)
set -euo pipefail
cd "$(dirname "$0")/.."
TAG=${1:-latest}
PROJECT=cf-e2e-${BUILD_NUMBER:-local}-$$
export IMAGE_TAG=$TAG DOCKERHUB_USER=${DOCKERHUB_USER:-local}
export MYSQL_ROOT_PASSWORD=$(openssl rand -hex 12) DB_PASSWORD=$(openssl rand -hex 12) JWT_SECRET=$(openssl rand -hex 24)
COMPOSE="docker compose -p $PROJECT -f docker-compose.yml -f docker-compose.test.yml"
mkdir -p reports
cleanup() { $COMPOSE logs backend > reports/e2e-backend.log 2>&1 || true; $COMPOSE down -v --remove-orphans >/dev/null 2>&1 || true; }
trap cleanup EXIT

$COMPOSE up -d --no-build --wait --wait-timeout 300
docker build -t clinicflow-e2e:local tests/e2e
docker run --rm --network "${PROJECT}_frontend" \
  -v "$PWD/reports:/reports" \
  -e BASE_URL=http://frontend:8080 \
  -e SELENIUM_REMOTE_URL=http://selenium:4444/wd/hub \
  clinicflow-e2e:local
