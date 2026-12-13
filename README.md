# NSLD Section 5 – Youth Conference Tally Sheet

A Progressive Web Application (PWA) for dynamic judging score sheet management and automated competition tallying for the **NSLD Section 5 Youth Conference**.

## Key Features

- **Zero hardcoded competitions**: Starts empty; authorized Admins manually create and configure every competition independently (Individual or Group).
- **Dynamic criteria & judge configuration**: Configure criteria with stable codes (`C1`, `C2`, …), maximum scores, optional percentage allocations, and any number of judge slots (`J1` … `Jn`) with hashed one-time access codes.
- **Dual scoring formula configuration** (powered by one shared, whitelisted calculation engine in `shared/formula`):
  - **Option A – Visual Formula Builder**: Build formulas using variable chips, operators, functions, and number inputs with zero programming knowledge.
  - **Option B – Manual Formula Input**: Enter mathematical expressions directly with live syntax validation, undefined-variable detection, and variable reference.
  - Includes a **controlled sample calculation preview** that never touches real competition data.
- **Safe formula evaluation**: Custom recursive-descent parser and AST evaluator — no `eval()`, no `Function()`, no dynamic SQL.
- **Dynamic judge score sheets**: Auto-saving draft score sheets tailored to each competition's criteria and contestants, responsive across desktop tables and mobile cards.
- **Authoritative backend tallying**: Calculates provisional standings from submitted sheets only, supports configurable ranking direction and tie-breaking (shared rank or priority criteria), locks configuration on first submission (audit-logged unlock), and snapshots finalized results before publishing.
- **Printable reports & PWA**: Printable judge score sheets and official results reports; installable PWA with app-shell caching and network-only API calls.

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite 8, React Router 7, Lucide React, `vite-plugin-pwa` |
| Backend | Node.js, Express 5, Zod, `bcryptjs`, `jsonwebtoken`, Helmet, `express-rate-limit` |
| Formula Engine | Custom whitelisted recursive-descent parser (`@tally/shared`) |
| Database | PostgreSQL (`pg`, version-controlled SQL migrations) |
| Testing | Vitest, Supertest, Testing Library |
| Hosting / CI | Vercel (static SPA + `/api` serverless function), Neon PostgreSQL, GitHub Actions |

## Local Development

```bash
# 1. Install dependencies
npm install

# 2. Start local embedded PostgreSQL (no Docker required)
npm run db:local
```

In a second terminal:

```bash
# 3. Copy .env.example to .env and adjust if needed
cp .env.example .env

# 4. Run database migrations
npm run migrate

# 5. Create an Admin account
npm run create-admin -- --username admin --password your-strong-password

# 6. Start backend API (port 3001) and frontend dev server (port 5173)
npm run dev:server
npm run dev:client
```

## Verification & Checks

```bash
npm run check   # Runs ESLint, shared/server/client test suites, and production PWA build
```

## Documentation

- [Requirements Record](docs/01-requirements.md)
- [System Design & ERD](docs/02-system-design.md)
- [Formula Language Reference](docs/03-formula-language.md)
- [Deployment & CI/CD Guide](docs/04-deployment.md)
- [Test & Acceptance Report](docs/05-test-report.md)
