# BuildCred

BuildCred is a privacy-first credential and reputation verification workspace.

It helps a user connect a public GitHub identity, inspect verifiable public activity, define transparent credibility criteria, and prepare a proof request without exposing unrelated personal information.

## Status

Early-stage application scaffold. GitHub profile lookup is a real read-only integration. Proof generation is intentionally marked unavailable until a supported Primus SDK flow, server-side signing, and verifier validation are configured. The interface never labels demo data as a verified proof.

## Stack

- React + TypeScript + Vite
- Express API
- Zod request validation
- Vitest

## Development

```bash
npm install
npm run dev
```

The web app runs on port 5173 and the API on port 8787.

## Environment

Copy `.env.example` to `.env`. Never commit secrets.

- `PORT`: API port (default 8787)
- `GITHUB_TOKEN`: optional read-only token for higher GitHub API limits
- `PRIMUS_APP_ID`: Primus application identifier
- `PRIMUS_APP_SECRET`: server-only Primus secret; never expose to the browser

Primus proof generation remains disabled until the official SDK flow is configured and verified end-to-end.
