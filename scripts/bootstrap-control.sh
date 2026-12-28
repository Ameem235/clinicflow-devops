#!/usr/bin/env bash
# One-time bootstrap of the control server: installs only Ansible, then hands over
# to the control playbook so every other tool is installed from code.
#   usage: bash scripts/bootstrap-control.sh
set -euo pipefail
cd "$(dirname "$0")/.."

if ! command -v ansible-playbook >/dev/null 2>&1; then
  sudo apt-get update -y
  sudo apt-get install -y ansible-core python3-pip git
fi
ansible-galaxy collection install -r ansible/requirements.yml
cd ansible
ansible-playbook playbooks/control.yml "$@"
