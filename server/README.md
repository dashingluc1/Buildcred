# BuildCred API

The API serves a health endpoint, read-only GitHub public profile lookup, and an explicit Primus integration boundary.

- `GET /api/health`
- `GET /api/github/:username`
- `POST /api/primus/proof-request`

The proof endpoint intentionally does not claim success. It returns an unavailable status until the official Primus SDK request, signing, and response-verification path is implemented and tested.
