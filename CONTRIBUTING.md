# Contributing

Thanks for your interest in Actora.

## Workflow

1. Fork the repository and create a topic branch.
2. Run the checks below before opening a pull request.
3. Sign off every commit with `git commit -s`.

## Checks

```bash
npm ci
npm run typecheck
```

> **Public mirror notice.** This repository is a public mirror of a private
> monorepo; sourced files (under `examples/`, `e2e/`) are overwritten on the next
> sync. Its CI is a public subset of the upstream gate, so a green check here does
> **not** guarantee the upstream (private) pipeline passes.

The root `package.json`, `package-lock.json` and `tsconfig.json` are **not**
synced from upstream — they exist only in this public repository and are
maintained here directly (dependency pins for the published `@actora/sdk` /
`@actora/mcp` versions). Edit them in this repo, not upstream.

Examples must stay runnable against the published `@actora/sdk` / `@actora/mcp`
versions. If an SDK API changes, update the example in the same pull request.

## Developer Certificate of Origin

All commits must include a `Signed-off-by` line, certifying the
Developer Certificate of Origin 1.1 (<https://developercertificate.org/>).

## License

By contributing you agree that your contributions are licensed under the MIT
License. The "Actora" name and logo are not licensed.
