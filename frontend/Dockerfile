# Multi-stage production image for MediWay Angular SPA.
# Build context: ./frontend
# Example:
#   docker build -t mediway-web:latest -f frontend/Dockerfile frontend

FROM node:22-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npx ng build --configuration production

FROM nginx:1.27-alpine AS runtime

# Custom SPA + security-headers nginx config.
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist/mediway-web/browser /usr/share/nginx/html

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
