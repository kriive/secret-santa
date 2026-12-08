# Babbo Segreto

Applicazione Secret Santa per gruppi di amici, famiglie e team italiani, costruita con **Angular**, **Go**, **PostgreSQL (CNPG)**, **OpenAPI codegen**, **Helm** e deploy GitOps su Kubernetes.

## Architettura

- **OpenAPI Single Source of Truth**: [`api/openapi.yaml`](api/openapi.yaml)
  - Backend Go generato con `oapi-codegen` (`std-http-server` + `strict-server`)
  - Client TypeScript generato con `openapi-typescript`
- **Backend (`backend/`)**: API REST `/api/v1/*`, migrazioni PostgreSQL embeddate, algoritmo crittografico a ciclo singolo (`crypto/rand`) senza auto-abbinamenti e senza accessi ai pairing lato admin, server statico SPA con `Referrer-Policy: no-referrer`.
- **Frontend (`frontend/`)**: Angular standalone + Tailwind CSS con design system scuro *Babbo Segreto*.
- **Packaging & Deploy**: Immagine multi-stage distroless (`ghcr.io/kriive/secret-santa`) + Helm Chart OCI (`oci://ghcr.io/kriive/charts/secret-santa`).

## Flusso funzionale

1. **Crea stanza (`/`)**: l'organizzatore imposta nome della stanza, eventuale budget in euro, data/luogo consegna, se partecipa in modalità cieca e i partecipanti iniziali.
2. **Gestione stanza (`/admin/:adminToken`)**: chiunque abbia il link admin può aggiungere o rimuovere partecipanti (minimo 3 per avviare), copiare i link segreti individuali (`/s/:participantToken`) e avviare il sorteggio. I pairing non vengono mai esposti alle API admin.
3. **Vista partecipante (`/s/:participantToken`)**: prima del sorteggio il partecipante può inserire o aggiornare il proprio *indizio regalo*; dopo il sorteggio tocca la busta sigillata per scoprire il destinatario assegnato.

## Sviluppo locale

```bash
# Generazione codici OpenAPI (Go + TypeScript)
make generate

# Test Go
make test

# Build frontend
make build-frontend

# Build immagine Docker
make docker-build
```

## Variabili d'ambiente del server

- `PORT` (default `8080`)
- `STATIC_DIR` (default `./static`)
- `DATABASE_URL` (oppure `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD`, `PGSSLMODE`)

## Helm Chart

```bash
helm install secret-santa oci://ghcr.io/kriive/charts/secret-santa \
  --set database.existingSecret=secret-santa-db-app \
  --set database.existingSecretKey=uri
```
