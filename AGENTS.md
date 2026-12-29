## Project rules

- Never read `.env*` files. They can hold real keys.
- Never edit an existing file in `prisma/migrations`. Add a new migration instead.
- A review can be published more than once after a crash, so keep publishing safe to repeat. See "Important delivery limitation" in the README.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Commands

Run from the repo root with Node.js 22, the version CI uses.

| Command | What it does | Healthy output |
| --- | --- | --- |
| `npm ci` | Installs dependencies and generates the Prisma client | Ends without `npm error` |
| `npm run prisma:validate` | Checks the database schema file | `The schema at prisma/schema.prisma is valid` |
| `npm run lint` | ESLint | No output after the command line, exit code 0 |
| `npm run typecheck` | TypeScript, no files written | No output after the command line, exit code 0 |
| `npm test` | Node tests, then Vitest | `# fail 0`, then `Test Files` and `Tests` with only `passed` |
| `npm run test:integration` | Tests against PostgreSQL with pgvector | `# fail 0` and `# skipped 0` |
| `npm run build` | Next.js production build | The route table, exit code 0 |
| `DASHBOARD_DEMO_MODE=true npm run dev` | Dashboard with sample data, no database | `Ready`, and sample reviews at `http://localhost:3000` |

- Only `npm run test:integration`, `npm run worker` and database migrations need PostgreSQL. The integration tests also need `RUN_PGVECTOR_INTEGRATION=1`, `DATABASE_URL` and migrations applied (`npx prisma migrate deploy`). Without that flag they are skipped, not run.
- `npm test` finds new test files by name: `*.vitest.test.ts` runs in Vitest and every other `*.test.ts` under `src` runs as a Node test. It leaves out `*.integration.test.ts`, which `test:integration` in `package.json` lists by name, so add a new integration test to that list. After deleting or renaming a test, delete `dist/`, or the old compiled copy keeps running locally.
- `npm run worker` calls GitHub and the paid model API. It is not a check.
- CI (`.github/workflows/ci.yml`) runs every check above except the dev server on each pull request.

See [INTENT.md](INTENT.md) for what this project is for and what it must not do.
