# ClinicFlow frontend: static HTML/CSS/JS served by an unprivileged nginx
FROM nginxinc/nginx-unprivileged:1.29-alpine

ARG APP_VERSION=dev
ENV BACKEND_URL=http://backend:5000 \
    NGINX_ENVSUBST_FILTER=BACKEND_URL

COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
USER root
COPY public/ /usr/share/nginx/html/
RUN echo "{\"version\":\"${APP_VERSION}\"}" > /usr/share/nginx/html/version.json \
 && apk upgrade --no-cache
USER 101

EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --retries=3 CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
