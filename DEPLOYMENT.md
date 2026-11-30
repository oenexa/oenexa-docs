# Deployment: oenexa-node

This repository is documentation-only. Deployment procedures and manifests for
the node live in the [`oenexa-node`](https://github.com/oenexa/oenexa-node)
repository and are explained in the [Node Operations Guide](./operations/NODE_OPERATIONS_GUIDE.md).

## Deployment assets in oenexa-node

| Asset | Purpose |
|:--|:--|
| `Dockerfile` | Pinned Go 1.26.2 builder; scratch runtime; non-root UID 65532 |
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

See [Upgrade Operations](./operations/UPGRADES.md) before replacing a validator
binary, and [RB-001](./runbooks/RB-001-service-degradation.md) for degraded
deployments.
