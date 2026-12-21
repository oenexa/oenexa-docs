# Deployment: OENEXA Academy (`oenexa-docs` & `oenexa-node`)

## 1. OENEXA Academy Portal (`https://academy.oenexa.com/`)
`oenexa-docs` builds and serves all repository documentation, OpenAPI specs, and the interactive `/visual-lab/` studio via a standalone `nginx:1.27-alpine` container (`Dockerfile`, `nginx.conf`, `docker-compose.yml`).
- Production VPS deployment runs in its isolated Compose stack (`/opt/oenexa/services/oenexa-docs/`) behind the shared Caddy TLS gateway (`academy.oenexa.com` → `oenexa-docs:80` over `oenexa-net`).
- CI/CD workflows: `.github/workflows/ci-pipeline.yml` (Node 24 Vitest + TypeScript/Vite build + directory/OpenAPI/Kustomize checks) and `.github/workflows/ci-cd.yml` (builds `ghcr.io/oenexa/oenexa-docs:latest` and rolls `/opt/oenexa/services/oenexa-docs` via SSH when `vars.ENABLE_VPS_DEPLOY == 'true'`).

## 2. Node Documentation Context (`oenexa-node`)
Node deployment procedures and manifests for the blockchain daemon itself live in the separate [`oenexa-node`](https://github.com/oenexa/oenexa-node) repository and are explained in the [Node Operations Guide](../operations/NODE_OPERATIONS_GUIDE.md).

## Deployment assets in oenexa-node

| Asset | Purpose |
|:--|:--|
| `Dockerfile` | Pinned Go 1.27.5 Alpine builder; scratch runtime; non-root UID 65532 |
| `docker-compose.yml` | Simple single-node container |
| `docker-compose.prod.yml` | Production Compose with Caddy and loopback-bound RPC/metrics |
| `docker-compose.testnet.yml` | Local multi-node testnet |
| `deploy/base/`, `deploy/k8s/` | Kustomize/Kubernetes manifests |
| `configs/oenexa-node.service` | systemd unit |
| `scaleway-cloud-init.yaml`, `scaleway-deploy.sh` | Scaleway VM bootstrap and `oenexa-ctl` |
| `scripts/setup-k8s-testnet.sh` | Testnet key generation and manifest apply |

The current repository does **not** define an ArgoCD pipeline or Cosign signing
for node releases. Do not assume those controls exist; verify deployment and
image provenance separately.

See [Upgrade Operations](../operations/UPGRADES.md) before replacing a validator
binary, and [RB-001](../runbooks/RB-001-service-degradation.md) for degraded
deployments.
