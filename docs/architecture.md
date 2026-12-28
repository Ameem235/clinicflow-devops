# ClinicFlow architecture

```mermaid
flowchart LR
    dev([Developer]) -- git push / PR --> gh[(GitHub repo)]
    gh -- push / PR --> gha[GitHub Actions<br/>unit tests · Trivy · UI tests]
    gh -- webhook --> jenkins

    subgraph control["Control server (EC2 m7i-flex.large) - set up by Ansible"]
        jenkins[Jenkins<br/>JCasC]
        sonar[SonarQube<br/>+ PostgreSQL]
        trivy[Trivy]
        tf[Terraform]
        subgraph mk["minikube (Kubernetes)"]
            kfe[frontend x2] --> kbe[backend x2..5<br/>HPA] --> kdb[(MySQL<br/>StatefulSet + PVC)]
        end
        jenkins --> sonar
        jenkins --> trivy
    end

    jenkins -- push images --> hub[(Docker Hub)]
    jenkins -- kubectl apply --> mk
    jenkins -- ansible deploy --> app

    tf -- creates --> vpc

    subgraph vpc["VPC 10.20.0.0/16 - created by Terraform"]
        subgraph app["App server (EC2)"]
            fe[nginx frontend] --> be[Node.js API] --> db[(MySQL)]
            ne1[node-exporter]
            cad[cAdvisor]
        end
        subgraph mon["Monitoring server (EC2)"]
            prom[Prometheus] --> am[Alertmanager]
            graf[Grafana] --> prom
            bb[Blackbox exporter]
        end
    end

    hub -- docker pull --> app
    hub -- image pull --> mk
    prom -- scrape /metrics --> be
    prom -- scrape --> ne1
    prom -- scrape --> cad
    bb -- HTTP probes --> fe
    user([Patients · Doctors · Admin]) --> fe
    user --> kfe
```

## Request flow

1. The browser loads the static frontend from **nginx** (port 80 on the app server, 30080 on Kubernetes).
2. nginx proxies `/api/*` to the **Node.js/Express API**.
3. The API stores users, doctors, working hours and appointments in **MySQL**. A unique index on
   `(doctor_id, active_slot)` makes double-booking impossible even under concurrent requests.
4. The API exposes `/health` (liveness), `/ready` (DB reachable) and `/metrics` (Prometheus).

## Pipeline flow

`push` → checkout → unit tests (node:test + coverage) → **SonarQube** (quality gate must pass) →
build images → **Trivy** (fails on fixable CRITICAL CVEs) → **Playwright + Selenium/Pylenium** UI tests
on a throw-away stack → *(main only)* push to **Docker Hub** → deploy to the **EC2 app server**
(Ansible) and **Kubernetes** (kubectl) in parallel → smoke tests on both.

Monitoring runs on its own server, so dashboards and alerts keep working if Jenkins or the app fails.
