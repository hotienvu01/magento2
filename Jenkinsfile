// Customer Web (Magento 2) - build the image with Kaniko, push it to Nexus and roll it out to k8s.
// Jenkins job: "kyosm". The job holds a copy of this file as its inline pipeline script.
// Do not switch the job to "Pipeline script from SCM": Jenkins would then fetch this
// (very large) repository on the controller to read the file, and the controller's
// 1Gi memory limit gets the git process OOM-killed. Here the clone runs on the build agent.
// After changing this file, paste it into the job (Configure -> Pipeline -> Script).
pipeline {
    options {
        timeout(time: 120, unit: 'MINUTES')
        disableConcurrentBuilds()
        buildDiscarder(logRotator(numToKeepStr: '10'))
    }

    parameters {
        booleanParam(
            name: 'INSTALL_SAMPLE_DATA',
            defaultValue: false,
            description: 'After the rollout, run bin/magento bestshop:sampledata:install (demo catalog for the BestShop theme; safe to repeat).'
        )
    }

    agent {
        kubernetes {
            yaml """
                apiVersion: v1
                kind: Pod
                metadata:
                  labels:
                    app: jenkins
                spec:
                  securityContext:
                    fsGroup: 1000
                  containers:
                    - name: jenkins
                      image: jenkins/inbound-agent:latest
                      tty: true
                      resources:
                        requests:
                          ephemeral-storage: "2Gi"
                        limits:
                          ephemeral-storage: "4Gi"
                      volumeMounts:
                        - name: workspace
                          mountPath: /workspace/kyosm
                    - name: kaniko
                      image: gcr.io/kaniko-project/executor:v1.23.2-debug
                      command:
                        - /busybox/sleep
                      args:
                        - "9999999"
                      volumeMounts:
                        - name: docker-config
                          mountPath: /kaniko/.docker
                        - name: workspace
                          mountPath: /workspace/kyosm
                    - name: kubectl
                      # pinned to the cluster's version (v1.30) instead of bitnami/kubectl:latest
                      image: alpine/k8s:1.30.14
                      resources:
                        requests:
                          ephemeral-storage: "1Gi"
                        limits:
                          ephemeral-storage: "2Gi"
                      command:
                        - sleep
                        - "99d"
                      tty: true
                  volumes:
                    - name: docker-config
                      emptyDir: {}
                    - name: workspace
                      emptyDir: {}
            """
        }
    }

    environment {
        REGISTRY_HOST = '192.168.1.10:30004'          // Nexus docker registry (no scheme)
        REPO = 'kyosm-ec-web'
        IMAGE_PATH = "${REGISTRY_HOST}/${REPO}"
        IMAGE_TAG = "${env.BUILD_NUMBER}"
        DOCKER_CREDENTIALS = 'nexus-cred'
        KUBE_CONFIG = 'kube-config'
        NAMESPACE = 'customer-service'
        DEPLOYMENT = 'kyosm-ec-web'
        SITE_URL = 'http://192.168.1.10:32767/'       // must match web/unsecure/base_url, or Magento redirects
        GITHUB_TOKEN = credentials('github-token')
    }

    stages {
        stage('Checkout') {
            steps {
                container('jenkins') {
                    // shallow clone on the agent: only the files of the latest master commit
                    checkout([
                        $class: 'GitSCM',
                        branches: [[name: '*/master']],
                        extensions: [[$class: 'CloneOption', shallow: true, depth: 1, noTags: true, timeout: 30]],
                        userRemoteConfigs: [[url: 'https://github.com/hotienvu01/magento2', credentialsId: 'git-cred']]
                    ])
                    sh '''
                        echo "Commit: $(git rev-parse --short HEAD)"
                        cp -r "$WORKSPACE"/. /workspace/kyosm/
                        rm -rf /workspace/kyosm/.git
                        ls -lah /workspace/kyosm/
                    '''
                }
            }
        }

        stage('Build & Push Image (Kaniko)') {
            steps {
                container('kaniko') {
                    withCredentials([
                        usernamePassword(credentialsId: "${DOCKER_CREDENTIALS}",
                                         usernameVariable: 'USER',
                                         passwordVariable: 'PASS')
                    ]) {
                        sh '''
                            AUTH=$(echo -n "$USER:$PASS" | base64)
                            cat > /kaniko/.docker/config.json <<EOF
{"auths": {"$REGISTRY_HOST": {"auth": "$AUTH"}}}
EOF
                        '''
                    }
                    sh '''
                        /kaniko/executor \
                          --context=/workspace/kyosm \
                          --dockerfile=Dockerfile \
                          --build-arg GITHUB_TOKEN=${GITHUB_TOKEN} \
                          --destination=$IMAGE_PATH:$IMAGE_TAG \
                          --destination=$IMAGE_PATH:latest \
                          --cache=true \
                          --insecure \
                          --skip-tls-verify
                    '''
                }
            }
        }

        stage('Deploy to Kubernetes') {
            steps {
                container('kubectl') {
                    withCredentials([file(credentialsId: "${KUBE_CONFIG}", variable: 'KUBECONFIG')]) {
                        sh '''
                            set -e
                            kubectl get namespace "$NAMESPACE" || kubectl create namespace "$NAMESPACE"

                            kubectl apply -f deployment/k8s/kyosm-storageclass.yaml
                            kubectl apply -n "$NAMESPACE" -f deployment/k8s/kyosm-configmap.yaml
                            kubectl apply -n "$NAMESPACE" -f deployment/k8s/kyosm-pvc.yaml

                            # Pin the image (app + cache-clearing init container) to this build in one
                            # apply, so the Deployment rolls out exactly once.
                            sed "s#${IMAGE_PATH}:latest#${IMAGE_PATH}:${IMAGE_TAG}#g" deployment/k8s/kyosm-frontend.yaml \
                              | kubectl apply -n "$NAMESPACE" -f -

                            kubectl rollout status "deployment/$DEPLOYMENT" -n "$NAMESPACE" --timeout=15m
                        '''
                    }
                }
            }
        }

        stage('Install sample data') {
            when { expression { return params.INSTALL_SAMPLE_DATA } }
            steps {
                container('kubectl') {
                    withCredentials([file(credentialsId: "${KUBE_CONFIG}", variable: 'KUBECONFIG')]) {
                        // run as www-data so files written to var/ and pub/media stay writable by Apache
                        sh '''
                            kubectl exec -n "$NAMESPACE" "deployment/$DEPLOYMENT" -c kyosm-container -- \
                              su www-data -s /bin/bash -c "php bin/magento bestshop:sampledata:install"
                        '''
                    }
                }
            }
        }

        stage('Smoke test') {
            steps {
                container('kubectl') {
                    sh '''
                        for i in $(seq 1 30); do
                          code=$(curl -s -o /dev/null -w "%{http_code}" -m 60 "$SITE_URL" || true)
                          echo "Home page HTTP $code"
                          [ "$code" = "200" ] && exit 0
                          sleep 10
                        done
                        exit 1
                    '''
                }
            }
        }
    }

    post {
        success { echo "Deployed ${IMAGE_PATH}:${IMAGE_TAG}" }
        failure { echo 'Deployment failed!' }
    }
}
