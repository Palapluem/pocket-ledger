# Draft README section: running PocketLedger

Draft, 3 December 2026, to replace "Running the application" in `README.md`.

**Verification:** commands marked ✅ were run on 3 December by the author side while drafting (not an independent check) on a fresh clone of `48ff93b` from GitHub (macOS, Bun **1.4.5**, Docker Desktop, `postgres:18.4`, synthetic values). The pinned Bun version is **1.4.4** (CI and image). Items marked ⚠️ were **not** run. Re-verify on the final commit.

---

## Requirements

Bun 1.4.4, Docker with Compose, Git.

```bash
git clone https://github.com/Palapluem/pocket-ledger.git
cd pocket-ledger
bun install --frozen-lockfile          # ✅
```

## Configuration

| Variable | Needed for | Meaning |
| --- | --- | --- |
| `DATABASE_URL` | server, migrate, seed | PostgreSQL connection string |
| `JWT_SECRET` | server | at least 32 bytes; `openssl rand -hex 32` |
| `CORS_ORIGIN` | server | exact browser origin of the web client; the current build refuses writes from any other origin |
| `COOKIE_SECURE` | server | `true` under HTTPS |
| `PORT` | server | default 3000 |
| `WEB_DIST_DIR` | server | built web client to serve from the same origin |
| `GIT_COMMIT` | server | reported by `/api/health` |
| `JWT_ISSUER`, `JWT_AUDIENCE` | server | optional; have defaults |
| `JWT_TTL_SECONDS` | | leave unset (fixed at 3600) |
| `RUN_MIGRATIONS` | container | `true` only for local Compose |
| `SEED_USERS_JSON` | seed | JSON array of `{email, displayName, role, password}`; `role` is `user` or `administrator` |
| `TEST_DATABASE_URL`, `TEST_DB_PASSWORD` | tests | disposable database only |
| `POSTGRES_PASSWORD` | Compose | local database password |

Known limitation: the formal Origin/CSRF policy deferred (D-05 in `docs/decisions.md`; PR #24 closed unmerged). The origin check above is current implementation behaviour, not an adopted team policy.

Never commit `.env`. **Bun does not load `.env` for source runs here** (`bunfig.toml` sets `env = false`; ✅ confirmed): export the variables in your shell. Docker Compose does read `.env`.

## Option A: Docker Compose

```bash
cp .env.example .env
# edit .env: POSTGRES_PASSWORD, JWT_SECRET, and SEED_USERS_JSON in single quotes:
# SEED_USERS_JSON='[{"email":"<user-email>","displayName":"Demo User","role":"user","password":"<choose>"},{"email":"<admin-email>","displayName":"Demo Admin","role":"administrator","password":"<choose>"}]'
GIT_COMMIT=$(git rev-parse HEAD) docker compose up --build -d      # ✅
curl http://localhost:8080/api/health                              # ✅ status ok, database ok, commit
```

Open http://localhost:8080. Migrations and seed run at start. ✅ A transaction saved before `docker compose restart app`, `down` and `up -d` was still there afterwards.

```bash
docker compose down        # keeps the data volume ✅
docker compose down -v     # deletes the local data ✅
```

## Option B: run from source

```bash
export PGPW=$(openssl rand -hex 16)
docker run -d --rm --name pocket-ledger-dev-pg -p 127.0.0.1:55433:5432 \
  -e POSTGRES_USER=pocket_ledger -e POSTGRES_DB=pocket_ledger -e POSTGRES_PASSWORD="$PGPW" \
  --tmpfs /var/lib/postgresql postgres:18.4                        # ✅ data is not kept
export DATABASE_URL="postgresql://pocket_ledger:$PGPW@127.0.0.1:55433/pocket_ledger"
export SEED_USERS_JSON='[{"email":"<user-email>","displayName":"Demo User","role":"user","password":"<choose>"}]'
bun run db:migrate         # ✅
bun run db:seed            # ✅ safe to rerun: the second run inserts 0 users and 0 accounts
bun run build:web          # ✅
export JWT_SECRET=$(openssl rand -hex 32) CORS_ORIGIN=http://localhost:3000 \
  PORT=3000 WEB_DIST_DIR="$PWD/apps/web/dist" GIT_COMMIT=$(git rev-parse HEAD)
bun run apps/server/src/index.ts                                   # ✅ http://localhost:3000
```

For development with reload, use two terminals with `CORS_ORIGIN=http://localhost:3001`:

```bash
bun run dev:server         # ✅ API on 3000
bun run dev:web            # ✅ web on 3001, proxies /api
```

## Checks and tests

```bash
bun run check-types                                                # ✅
bunx biome check apps packages scripts e2e playwright.config.ts    # ✅
export TEST_DB_PASSWORD=$(openssl rand -hex 16)
export TEST_DATABASE_URL="postgresql://postgres:$TEST_DB_PASSWORD@127.0.0.1:55432/pocket_ledger_test"
./scripts/test-db.sh up                                            # ✅ disposable, in memory
bun test apps/server                                               # ✅ 268 pass, 0 fail
bun run build:web
bunx playwright install chromium                                   # ✅ (run earlier the same day in another checkout)
bun run test:e2e                                                   # ✅ 28 passed
./scripts/test-db.sh down                                          # ✅
bun run db:generate        # ✅ "No schema changes"
docker build --build-arg GIT_COMMIT=$(git rev-parse HEAD) -t pocket-ledger .   # ✅
```

## Deploy ⚠️ (not run for this draft)

Releases deploy only from `main` through `.github/workflows/deploy.yml`: push to `main` (or manual `workflow_dispatch`) → approval of the `production` environment → image tagged with the commit and deployed by digest → migration/seed job → Cloud Run service → read-only smoke check that `/api/health` reports the same commit. A push that changes only documentation does **not** deploy. One-time GCP setup, secrets, credential rotation and the release procedure: `docs/labs/lab-05/deployment.md`. Rollback has not been exercised.
