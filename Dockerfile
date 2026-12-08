# syntax=docker/dockerfile:1

FROM node:22-alpine AS frontend-builder
WORKDIR /src/frontend
COPY api/openapi.yaml /src/api/openapi.yaml
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run generate:api && npm run build

FROM golang:1.26-alpine AS backend-builder
ARG TARGETOS
ARG TARGETARCH
WORKDIR /src/backend
COPY backend/go.mod backend/go.sum ./
RUN go mod download
COPY backend/ ./
RUN CGO_ENABLED=0 GOOS=${TARGETOS:-linux} GOARCH=${TARGETARCH:-amd64} \
    go build -trimpath -ldflags="-s -w" -o /out/secret-santa ./cmd/server

FROM gcr.io/distroless/static-debian12:nonroot
LABEL org.opencontainers.image.source="https://github.com/kriive/secret-santa" \
      org.opencontainers.image.description="Babbo Segreto — Secret Santa web application" \
      org.opencontainers.image.licenses="MIT"

WORKDIR /app
COPY --from=backend-builder /out/secret-santa /app/secret-santa
COPY --from=frontend-builder /src/frontend/dist/frontend/browser /app/static

ENV PORT=8080 \
    STATIC_DIR=/app/static

EXPOSE 8080
USER 65532:65532

ENTRYPOINT ["/app/secret-santa"]
