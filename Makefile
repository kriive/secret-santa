.PHONY: generate test build-frontend build-backend docker-build helm-lint

generate:
	cd backend/internal/api && oapi-codegen -config oapi-codegen.yaml ../../../api/openapi.yaml
	cd frontend && npm run generate:api

test:
	cd backend && go test -v -race ./... && go vet ./...

build-frontend:
	cd frontend && npm run generate:api && npm run build

build-backend:
	cd backend && go build -o bin/secret-santa ./cmd/server

docker-build:
	docker build -t secret-santa:local .

helm-lint:
	helm lint charts/secret-santa
	helm template secret-santa charts/secret-santa --set database.existingSecret=secret-santa-db-app >/dev/null
