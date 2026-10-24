# @lumiere/contracts

The HTTP API contract shared by `apps/api` and `apps/web`. Types only: nothing in this package runs.

- `openapi.json` is generated from the backend routes and DTOs.
- `src/api.d.ts` is generated from `openapi.json` by `openapi-typescript`.
- `src/index.ts` re-exports the schemas under the names the frontend uses.

Do not edit the two generated files. Run `pnpm contracts` from the repository root after changing a controller or DTO.
