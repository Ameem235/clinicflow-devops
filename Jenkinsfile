// ClinicFlow CI/CD pipeline
// Every branch / PR:  unit tests -> SonarQube (quality gate) -> build images -> Trivy -> UI tests
// main branch only:   push to Docker Hub -> deploy to EC2 app server + Kubernetes -> smoke tests
pipeline {
  agent any

  options {
    timestamps()
    timeout(time: 60, unit: 'MINUTES')
    buildDiscarder(logRotator(numToKeepStr: '20'))
    disableConcurrentBuilds()
  }

  triggers {
    githubPush()
  }

  environment {
    IMAGE_TAG    = "${env.BUILD_NUMBER}-${env.GIT_COMMIT ? env.GIT_COMMIT.take(7) : 'local'}"
    BACKEND_IMG  = "${env.DOCKERHUB_USER}/clinicflow-backend"
    FRONTEND_IMG = "${env.DOCKERHUB_USER}/clinicflow-frontend"
    TRIVY_CACHE  = "/var/jenkins_home/.cache/trivy"
    INVENTORY    = "/var/jenkins_home/clinicflow-inventory.ini"
  }

  stages {
    stage('Checkout') {
      steps {
        checkout scm
        sh 'git log -1 --oneline'
        sh 'mkdir -p reports'
      }
    }

    stage('Unit tests') {
      steps {
        sh '''
          docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp \
            -v "$WORKSPACE:$WORKSPACE" -w "$WORKSPACE/backend" node:22-alpine \
            sh -c "npm ci --no-audit --no-fund && npm run test:coverage"
        '''
      }
    }

    stage('SonarQube analysis') {
      steps {
        withCredentials([string(credentialsId: 'sonar-token', variable: 'SONAR_TOKEN')]) {
          // sonar.qualitygate.wait makes the scanner fail the build when the quality gate fails
          sh '''
            docker run --rm --network host -u "$(id -u):$(id -g)" \
              -e SONAR_HOST_URL="$SONAR_HOST_URL" -e SONAR_TOKEN="$SONAR_TOKEN" \
              -v "$WORKSPACE:$WORKSPACE" -w "$WORKSPACE" \
              sonarsource/sonar-scanner-cli:latest \
              -Dsonar.projectBaseDir="$WORKSPACE" \
              -Dsonar.qualitygate.wait=true -Dsonar.qualitygate.timeout=300 \
              -Dsonar.projectVersion="$IMAGE_TAG"
          '''
        }
      }
    }

    stage('Build images') {
      steps {
        sh '''
          docker build --pull --build-arg APP_VERSION="$IMAGE_TAG" -t "$BACKEND_IMG:$IMAGE_TAG" backend
          docker build --pull --build-arg APP_VERSION="$IMAGE_TAG" -t "$FRONTEND_IMG:$IMAGE_TAG" frontend
        '''
      }
    }

    stage('Trivy security scan') {
      steps {
        sh '''
          mkdir -p "$TRIVY_CACHE"
          TRIVY="docker run --rm -v /var/run/docker.sock:/var/run/docker.sock -v $TRIVY_CACHE:/root/.cache/trivy -v $WORKSPACE:$WORKSPACE -w $WORKSPACE aquasec/trivy:latest"

          # Reports (all severities) for the record
          for img in "$BACKEND_IMG" "$FRONTEND_IMG"; do
            name=$(basename "$img")
            $TRIVY image --quiet --format table --output "reports/trivy-$name.txt" "$img:$IMAGE_TAG"
          done
          # Misconfiguration + secret scan of Dockerfiles, Kubernetes YAML and Terraform (report only)
          $TRIVY fs --quiet --scanners misconfig,secret --format table --output reports/trivy-config.txt .

          # Gate: fail the build on CRITICAL vulnerabilities that have a fix
          for img in "$BACKEND_IMG" "$FRONTEND_IMG"; do
            $TRIVY image --quiet --exit-code 1 --severity CRITICAL --ignore-unfixed "$img:$IMAGE_TAG"
          done
        '''
      }
      post {
        always { archiveArtifacts artifacts: 'reports/trivy-*.txt', allowEmptyArchive: true }
      }
    }

    stage('UI tests (Playwright + Selenium)') {
      steps {
        sh 'DOCKERHUB_USER="$DOCKERHUB_USER" bash scripts/run-e2e.sh "$IMAGE_TAG"'
      }
      post {
        always {
          junit testResults: 'reports/e2e-junit.xml', allowEmptyResults: true
          archiveArtifacts artifacts: 'reports/e2e-*', allowEmptyArchive: true
        }
      }
    }

    stage('Push to Docker Hub') {
      when { branch 'main' }
      steps {
        withCredentials([usernamePassword(credentialsId: 'dockerhub', usernameVariable: 'DH_USER', passwordVariable: 'DH_TOKEN')]) {
          sh '''
            echo "$DH_TOKEN" | docker login -u "$DH_USER" --password-stdin
            for img in "$BACKEND_IMG" "$FRONTEND_IMG"; do
              docker tag "$img:$IMAGE_TAG" "$img:latest"
              docker push "$img:$IMAGE_TAG"
              docker push "$img:latest"
            done
          '''
        }
      }
      post {
        always { sh 'docker logout || true' }
      }
    }

    stage('Deploy') {
      when { branch 'main' }
      parallel {
        stage('EC2 app server (Ansible)') {
          steps {
            dir('ansible') {
              // inventory next to group_vars/ so the shared variables load
              sh '''
                cp "$INVENTORY" inventory.ini
                ansible-playbook -i inventory.ini playbooks/deploy.yml -e image_tag="$IMAGE_TAG" -e dockerhub_user="$DOCKERHUB_USER"
              '''
            }
          }
        }
        stage('Kubernetes (minikube)') {
          steps {
            sh 'bash scripts/k8s-deploy.sh "$DOCKERHUB_USER" "$IMAGE_TAG"'
          }
        }
      }
    }

    stage('Smoke tests') {
      when { branch 'main' }
      steps {
        sh '''
          APP_IP=$(awk '/^clinicflow-app/ { for (i=1;i<=NF;i++) if ($i ~ /^ansible_host=/) { sub("ansible_host=","",$i); print $i } }' "$INVENTORY")
          bash scripts/smoke-test.sh "http://$APP_IP"
          bash scripts/smoke-test.sh "http://localhost:30080"
        '''
      }
    }
  }

  post {
    always {
      sh '''
        docker image rm "$BACKEND_IMG:$IMAGE_TAG" "$FRONTEND_IMG:$IMAGE_TAG" >/dev/null 2>&1 || true
        docker image prune -f >/dev/null 2>&1 || true
      '''
    }
    success { echo "ClinicFlow ${env.IMAGE_TAG} passed all stages" }
    failure { echo "Pipeline failed - see the stage logs above" }
  }
}
