# ClinicFlow: clinic appointment booking, with a full DevOps setup around it

ClinicFlow is a 3-tier web app for clinics that replaces phone-queue booking:

| Who | What they can do |
|---|---|
| **Patients** | Sign up, filter doctors by specialty, see each doctor's *real* free slots for the next 2 weeks, book with a reason for the visit, cancel online (up to 60 min before), and see their visit history and doctor's notes |
| **Doctors** | See the day's schedule with patient contact details and reasons, and mark each visit *completed* (with notes) or *no-show* |
| **Admins** | See a live dashboard (today's visits, upcoming bookings, utilisation and no-show rate per doctor), view or cancel any appointment, and add doctors with their weekly working hours |

Double-booking is impossible: a unique database index on `(doctor_id, active_slot)` rejects a second
live booking for the same slot, even when two patients click at the same moment.

| Tier | Tech | Container |
|---|---|---|
| Presentation | HTML/CSS/JS single-page app on nginx (unprivileged) | `clinicflow-frontend` |
| Application | Node.js 22 + Express REST API, JWT auth, Prometheus metrics | `clinicflow-backend` |
| Data | MySQL 8.4 | `mysql:8.4` |

Architecture diagram: [docs/architecture.md](docs/architecture.md)

---

## Live environment

| What | URL |
|---|---|
| ClinicFlow (EC2 app server) | http://51.20.70.104 |
| ClinicFlow (Kubernetes) | http://13.61.5.143:30080 |
| Jenkins | http://13.61.5.143:8080 |
| SonarQube | http://13.61.5.143:9000 |
| Grafana | http://51.20.81.243:3000 |
| Prometheus | http://51.20.81.243:9090 |

## Where each module of the brief lives

| # | Module | Tools | Files |
|---|---|---|---|
| 1 | Version control | Git, GitHub (branches `main`, `dev`, `feature/*`, PRs) | this repo |
| 2 | Containerization | Docker, Docker Compose, Docker Hub, AWS EC2 | `backend/Dockerfile`, `frontend/Dockerfile`, `docker-compose.yml` |
| 3 | Orchestration | Kubernetes (minikube) | `k8s/` (Namespace, ConfigMap, Secret, StatefulSet + PVC, Deployments, Services, HPA) |
| 4 | IaC + config mgmt | Terraform, Ansible | `terraform/`, `ansible/`, `scripts/bootstrap-control.sh` |
| 5 | CI/CD | Jenkins (config as code), GitHub Actions | `Jenkinsfile`, `jenkins/`, `.github/workflows/ci.yml` |
| 6 | Testing | Playwright, Selenium, Pylenium (+ node:test unit tests) | `tests/e2e/`, `backend/test/`, `scripts/run-e2e.sh` |
| 7 | Monitoring | Prometheus, Grafana, Alertmanager, Blackbox, node-exporter, cAdvisor | `monitoring/`, `ansible/roles/monitoring` |
| 8 | DevSecOps | SonarQube, Trivy | `sonar-project.properties`, Jenkinsfile stages |

## Servers

| Server | Created by | Runs |
|---|---|---|
| **Control** (existing EC2, m7i-flex.large) | by hand, once | Jenkins, SonarQube, Trivy, Terraform, Ansible, minikube |
| **App** (t3.small) | Terraform | ClinicFlow (3 containers), node-exporter, cAdvisor |
| **Monitoring** (t3.small) | Terraform | Prometheus, Alertmanager, Blackbox exporter, Grafana |

Everything on the servers is installed and configured by Ansible. Nothing is set up by hand except the two secrets files.

---

## Run it locally

```bash
cp .env.example .env          # then change the passwords in .env
docker compose up -d --build
# open http://localhost:8080
```

Demo accounts are created on first start (passwords come from `.env`, see `.env.example`):

| Role | Email |
|---|---|
| Admin | `admin@clinicflow.local` |
| Patient | `patient@clinicflow.local` |
| Doctors | `ayesha.khan@`, `bilal.ahmed@`, `sara.malik@`, `usman.raza@`, `hina.shah@clinicflow.local` |

Unit tests: `cd backend && npm ci && npm test`

---

## Full setup on AWS

### 1. Control server (once)

Prerequisites, done once in the AWS console:
- an IAM role with `AmazonEC2FullAccess` attached to the control instance (Terraform uses it, so there are no access keys anywhere)
- at least a 50 GB root volume

```bash
ssh ubuntu@<control-ip>
git clone https://github.com/<you>/clinicflow-devops.git && cd clinicflow-devops
# put your GitHub and Docker Hub usernames in ansible/group_vars/all/main.yml
sudo mkdir -p /opt/cicd && sudo nano /opt/cicd/jenkins.env       # see "Secrets" below
bash scripts/bootstrap-control.sh
```

The bootstrap script installs Ansible and runs `ansible/playbooks/control.yml`, which installs Docker,
Terraform, kubectl, minikube, Trivy, and Jenkins + SonarQube as containers.

### 2. Secrets (never committed)

`/opt/cicd/jenkins.env` on the control server:

```
JENKINS_ADMIN_PASSWORD=<choose one>
DOCKERHUB_TOKEN=<Docker Hub, Account settings > Personal access tokens, Read & Write>
SONAR_TOKEN=<SonarQube, My Account > Security > Generate token>
```

After editing it, run `cd /opt/cicd && sudo docker compose up -d jenkins` (this recreates Jenkins so it reads the new values).
App secrets (DB passwords, JWT key) are generated randomly on the servers by Ansible and Kubernetes.

### 3. Create the app and monitoring servers

```bash
cd terraform
cp terraform.tfvars.example terraform.tfvars     # set control_instance_id
terraform init && terraform apply
cd ../ansible && ansible-playbook playbooks/site.yml
```

Terraform creates the VPC, subnet, internet gateway, route table, security groups, key pair and the
two EC2 instances, opens the control server's ports, and writes `ansible/inventory.ini`.
Then `site.yml` configures both servers and does the first deployment.

### 4. GitHub webhook

Repo → Settings → Webhooks → Add: `http://<control-ip>:8080/github-webhook/`, content type `application/json`, "Just the push event" + "Pull requests".

---

## The pipeline (Jenkinsfile)

| Stage | Fails the build when… |
|---|---|
| Unit tests (node:test, coverage → lcov) | a test fails |
| SonarQube analysis | the quality gate fails |
| Build images | the build breaks |
| Trivy scan (image CVEs + IaC misconfig report) | an image has a fixable **CRITICAL** CVE |
| UI tests: Playwright + Selenium/Pylenium on a throw-away stack | any UI test fails |
| Push to Docker Hub *(main)* | n/a |
| Deploy to EC2 (Ansible) + Kubernetes, in parallel *(main)* | rollout or readiness fails |
| Smoke tests on both deployments *(main)* | booking, double-booking guard, schedule, admin stats or cancellation is broken |

GitHub Actions (`.github/workflows/ci.yml`) runs unit tests, Terraform validation, Trivy and the UI tests on every push and PR, so a PR shows a green check before review.

### Branching

- `main`: deployed; changes only arrive through pull requests
- `dev`: integration branch
- `feature/<name>`: one per change → PR into `dev` → PR `dev` → `main`

---

## Kubernetes demos

```bash
kubectl -n clinicflow get pods,svc,pvc,hpa
# scaling
kubectl -n clinicflow scale deployment backend --replicas=4
# self-healing: delete a pod and watch a new one replace it
kubectl -n clinicflow delete pod -l app=backend --wait=false && kubectl -n clinicflow get pods -w
# persistence: delete the DB pod; bookings are still there after it restarts
kubectl -n clinicflow delete pod mysql-0
```

The app on Kubernetes is reachable at `http://<control-ip>:30080`.

## Monitoring

- Grafana: `http://<monitoring-ip>:3000` (user `admin`; password in `/opt/monitoring/.env` on the monitoring server). Dashboard: **ClinicFlow → ClinicFlow - Overview**
- Prometheus: `http://<monitoring-ip>:9090` (Status → Targets, Alerts)
- Alertmanager: `http://<monitoring-ip>:9093`

Alerts: `ClinicFlowDown`, `BackendTargetDown`, `DatabaseUnreachable`, `ServerDown`, `HighCPU`,
`HighMemory`, `DiskAlmostFull`, `HighErrorRate`, `SlowResponses`.
To trigger one for a demo, stop the app on the app server: `sudo docker compose -f /opt/clinicflow/docker-compose.yml stop frontend`.

## Screenshots checklist (for submission)

- [ ] `docker compose ps` on the app server
- [ ] `kubectl get pods` + scaling + self-healing
- [ ] Jenkins pipeline stage view (green run, and a run stopped by a failing test)
- [ ] JUnit test results in Jenkins + GitHub Actions run
- [ ] SonarQube project overview + Trivy report artifact
- [ ] Grafana dashboard + a firing alert in Prometheus/Alertmanager
- [ ] `terraform apply` output + Ansible play recap
