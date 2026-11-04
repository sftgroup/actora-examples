# Security Policy

Please **do not** open a public issue for security problems.

Use GitHub's private vulnerability reporting:

<https://github.com/sftgroup/actora-examples/security/advisories/new>

Include the affected example or script, the commit, reproduction steps, and impact.

## Operational guidance

- The examples read secrets from environment variables only. Never commit real
  `PRIVATE_KEY`, model API keys, or RPC credentials — use a throwaway wallet.
- `sdk-create-plan.ts` sends a real transaction. Run it on a test network or with
  an amount you are prepared to spend.
- On-chain data is permanent and public. Do not put secrets in agent metadata.
