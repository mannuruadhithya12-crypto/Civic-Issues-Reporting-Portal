# Reproducible Multi-Stage React SPA + Non-Root Nginx Container (M12.7)
FROM node:24-alpine AS builder

ARG REACT_APP_API_URL=/api
ARG REACT_APP_DEFAULT_LAT=12.9716
ARG REACT_APP_DEFAULT_LNG=77.5946
ARG REACT_APP_DEFAULT_ZOOM=12

ENV REACT_APP_API_URL=$REACT_APP_API_URL \
    REACT_APP_DEFAULT_LAT=$REACT_APP_DEFAULT_LAT \
    REACT_APP_DEFAULT_LNG=$REACT_APP_DEFAULT_LNG \
    REACT_APP_DEFAULT_ZOOM=$REACT_APP_DEFAULT_ZOOM \
    CI=true

WORKDIR /build
COPY client/package*.json ./
RUN npm ci
COPY client/ .
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.27-alpine
COPY --from=builder /build/build /usr/share/nginx/html
COPY client/nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
