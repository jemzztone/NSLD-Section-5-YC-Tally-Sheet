# 02 – System Design

## 1. Architecture

```mermaid
flowchart LR
  subgraph Browser["Browser / Installed PWA"]
    UI["React SPA (Vite, React Router)"]
    SW["Service worker (app shell cache only)"]
    FE["shared/formula (preview only)"]
  end
  subgraph Vercel
    STATIC["Static hosting: client/dist"]
    API["Serverless function: api/index.js → Express app"]
    BE["shared/formula (authoritative)"]
  end
  DB[("Neon PostgreSQL")]
  UI -->|HTTPS /api/*| API
  UI --- FE
  API --- BE
  API -->|pg, TLS| DB
  STATIC --> UI
```

* **Monorepo** with npm workspaces: `client/` (React), `server/` (Express), `shared/` (formula engine).
* The same `shared/formula` module is imported by the client (live preview, builder) and the server
  (validation on save, authoritative tallying). There is exactly **one** calculation engine.
* Frontend and API share one origin on Vercel (`/api/*` → serverless function), so session cookies
  are first-party, `SameSite=Lax`, `HttpOnly`, `Secure` in production.

## 2. Use cases

```mermaid
flowchart LR
  Admin((Admin))
  Judge((Judge))
  Public((Public viewer))
  Admin --> UC1[Create / edit competitions]
  Admin --> UC2[Configure criteria]
  Admin --> UC3[Set judge count and access codes]
  Admin --> UC4[Manage contestants]
  Admin --> UC5[Build formula: visual or manual]
  Admin --> UC6[Validate and open for judging]
  Admin --> UC7[Monitor provisional tally]
  Admin --> UC8[Finalize, publish, print]
  Judge --> UC9[Sign in with access code]
  Judge --> UC10[Fill and submit score sheet]
  Public --> UC11[View published results]
```

## 3. Competition lifecycle

```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> open: Open for judging (config validated)
  open --> draft: Close judging (no submissions yet)
  open --> finalized: Finalize (snapshot results)
  finalized --> open: Reopen (confirm, audit)
  finalized --> published: Publish
  published --> finalized: Unpublish
```

`config_locked` becomes `true` inside the same transaction as the first sheet submission.
While locked, criteria, judge count, formula and ranking rules are read-only; the Admin may unlock
(confirmation + audit entry).

## 4. Database (PostgreSQL)

```mermaid
erDiagram
  admins { int id PK  text username  text password_hash }
  competitions {
    int id PK  text name  text description  text category  text entry_type
    int judge_count  text formula  text formula_mode  text ranking_order
    text tie_break_mode  int[] tie_break_criteria  int decimal_places
    text status  bool config_locked  int config_version
  }
  criteria { int id PK  int competition_id FK  text code  text name  text description  numeric max_score  numeric weight  int position }
  judges { int id PK  int competition_id FK  int judge_number  text name  text access_code_hash  timestamptz submitted_at }
  contestants { int id PK  int competition_id FK  text name  text affiliation  int position }
  scores { int id PK  int judge_id FK  int contestant_id FK  int criterion_id FK  numeric value }
  result_snapshots { int id PK  int competition_id FK  int config_version  jsonb data  timestamptz finalized_at  bool active }
  audit_log { int id PK  int competition_id FK  text actor  text action  jsonb details  timestamptz created_at }
  competitions ||--o{ criteria : has
  competitions ||--o{ judges : has
  competitions ||--o{ contestants : has
  judges ||--o{ scores : records
  contestants ||--o{ scores : receives
  criteria ||--o{ scores : for
  competitions ||--o{ result_snapshots : finalizes
  competitions ||--o{ audit_log : logs
```

Migrations live in `server/migrations/NNN_name.sql` and are applied in order by
`npm run migrate`, tracked in `schema_migrations`.

## 5. API (all JSON, prefix `/api`)

| Method | Path | Role | Purpose |
|---|---|---|---|
| GET | `/health` | public | Health + DB connectivity |
| POST | `/auth/admin/login` | public | Admin sign-in (rate limited) |
| POST | `/auth/judge/login` | public | Judge sign-in with access code (rate limited) |
| POST | `/auth/logout` | any | Clear session |
| GET | `/auth/me` | any | Current session |
| GET/POST | `/competitions` | admin | List / create |
| GET/PATCH/DELETE | `/competitions/:id` | admin | Detail (with criteria, judges, contestants) / update / delete |
| POST | `/competitions/:id/criteria` | admin | Add criterion |
| PATCH/DELETE | `/competitions/:id/criteria/:criterionId` | admin | Update / delete |
| PUT | `/competitions/:id/criteria/order` | admin | Reorder |
| PUT | `/competitions/:id/judges` | admin | Set judge count (creates/removes slots) |
| PATCH | `/competitions/:id/judges/:judgeId` | admin | Rename judge |
| POST | `/competitions/:id/judges/:judgeId/code` | admin | (Re)generate access code |
| POST | `/competitions/:id/judges/codes` | admin | Generate codes for all judges |
| POST | `/competitions/:id/judges/:judgeId/return` | admin | Return submitted sheet to judge |
| POST/PATCH/DELETE | `/competitions/:id/contestants[/:contestantId]` | admin | Manage contestants |
| PUT | `/competitions/:id/contestants/order` | admin | Reorder |
| PUT | `/competitions/:id/formula` | admin | Save formula (validated by shared engine) |
| POST | `/competitions/:id/formula/validate` | admin | Validate without saving |
| GET | `/competitions/:id/validation` | admin | Configuration readiness report |
| POST | `/competitions/:id/open` · `/close` | admin | Open / close judging |
| POST | `/competitions/:id/unlock` | admin | Unlock configuration |
| GET | `/competitions/:id/tally` | admin | Live provisional tally |
| GET | `/competitions/:id/scores` | admin | All score sheets |
| POST | `/competitions/:id/finalize` · `/reopen` | admin | Snapshot results / reopen |
| POST | `/competitions/:id/publish` · `/unpublish` | admin | Public visibility |
| GET | `/competitions/:id/audit` | admin | Audit log |
| GET | `/judge/sheet` | judge | Own score sheet |
| PUT | `/judge/scores` | judge | Save draft cells |
| POST | `/judge/submit` | judge | Submit sheet (locks config) |
| GET | `/public/results` · `/public/results/:id` | public | Published results only |

## 6. Formula language

See [`03-formula-language.md`](03-formula-language.md).

## 7. Tallying engine (`server/src/services/tally.js`)

1. Load competition, criteria, judges, contestants, and scores of **submitted** judges only.
2. For each contestant build the variable map (see formula language) – unsubmitted judges → missing.
3. Evaluate the saved formula with `shared/formula.evaluate` (whitelisted AST interpreter).
4. Non-computable contestants are reported with a reason and excluded from ranking.
5. Sort by final score (rounded to `decimal_places`) in the configured direction.
6. Ties: `shared` → standard competition ranking (1, 1, 3); `criteria` → compare criterion averages
   in priority order (higher wins); remaining ties share the rank.
7. Finalization stores the full computed result (inputs + outputs + formula + config version) in
   `result_snapshots` within a transaction, so later configuration changes cannot alter it.

## 8. Frontend routes

| Path | Access | Screen |
|---|---|---|
| `/` | public | Landing: sign-in choices + published results |
| `/results`, `/results/:id` | public | Published results (printable) |
| `/admin/login` | public | Admin sign-in |
| `/admin` | admin | Competitions list |
| `/admin/competitions/:id` | admin | Tabs: Overview, Criteria, Judges, Contestants, Formula, Scores & Tally |
| `/admin/competitions/:id/print/sheet/:judgeId?` | admin | Printable score sheet |
| `/judge/login` | public | Judge sign-in |
| `/judge` | judge | Score sheet |
| `*` | – | Not found |
