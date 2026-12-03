# BuildCred

BuildCred is a privacy-first credential and reputation verification workspace.

It connects public GitHub profile evidence to a Primus zkTLS attestation flow. The current testnet proof checks whether a public GitHub account meets a selected minimum public-repository threshold.

## Current integration

- Read-only GitHub public profile lookup.
- Server-side Primus Network Core SDK integration.
- Base Sepolia task submission and zkTLS attestation generation.
- On-chain task-result polling and matching task-result check.
- Wallet connection UI for Base Sepolia.

**Testnet status:** this is an experimental integration. A successful GitHub Actions build confirms compilation only; it does not guarantee that the live Primus attestor network, RPC, or server wallet will complete a proof. Do not present a claim as verified unless the API returns a matching on-chain result.

## Stack

- React + TypeScript + Vite
- Express API
- Zod request validation
- ethers v5
- `@primuslabs/network-core-sdk`

## Development

```bash
npm install
npm run dev
```

The web app runs on port 5173 and the API on port 8787.

## Server environment

Copy `.env.example` to `.env`. Set these values only in the server environment:

- `PORT`: API port (default 8787)
- `CLIENT_ORIGIN`: deployed frontend origin
- `GITHUB_API_BASE`: GitHub API base URL
- `PRIMUS_CHAIN_ID=84532`: Base Sepolia
- `PRIMUS_RPC_URL`: Base Sepolia RPC endpoint
- `PRIVATE_KEY`: private key for a dedicated backend signing wallet
- `ADDRESS`: address derived from that same private key

Never commit `.env`, expose the private key in frontend code, or send it in chat. The backend wallet needs Base Sepolia test ETH for task submission.

## Important limitations

The current credential proves a public GitHub API response and a repository-count threshold. It does not prove ownership of a GitHub account, private contribution history, code quality, or professional identity. The app does not access private repositories.

A successful API response and a matching task result are necessary testnet checks, not a guarantee of production readiness or campaign-point eligibility.
