# Contributing to oenexa-docs

Thank you for contributing to the OENEXA ecosystem.

## Branching & commit workflow

1. Branch from `main`: `feat/<ticket>-<description>` or `fix/<ticket>-<description>`.
2. Use Conventional Commits: `type(scope): description`.
3. Follow `.github/PULL_REQUEST_TEMPLATE.md`.

## Validation

`oenexa-docs` is a documentation-only repository. There is no executable
`npm test` or Go suite here. Validate documentation changes with:

- Markdown link review for all added/changed links.
- JSON validation for `api/v1/openapi.json` and other JSON assets.
- CI workflow at `.github/workflows/ci-pipeline.yml`.

For node code changes, run the commands in
[`tests/README.md`](../tests/README.md) in the `oenexa-node` repository. Those
include `go test`, race testing with CGO enabled, and the six CI fuzz smoke
targets.
