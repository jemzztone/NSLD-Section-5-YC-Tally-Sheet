# 01 – Requirements Record

NSLD Section 5 – Youth Conference Tally Sheet · Master Spec v1.7

This document records the **confirmed requirements** (from the master specification and the
requirements-discovery session) and the **technical assumptions** made by the development team.
Anything not listed here is out of scope until approved.

## 1. Confirmed business decisions (discovery session, 2026-12-13)

| # | Topic | Decision |
|---|---|---|
| D1 | User roles | **Admin** and **Judge** only. Each judge uses their own device and submits only their own score sheet. Admin configures, monitors, finalizes and publishes. |
| D2 | Judge sign-in | Admin generates per-competition **judge slots** (one per configured judge). Each slot receives a generated **access code**. |
| D3 | Contestants | Admin sets each competition as **Individual** or **Group** and enters contestants manually (name + optional affiliation such as group/church/district). |
| D4 | Formula variables | Explicit variables: per-judge per-criterion (`J1_C1`), per-judge total (`J1`), per-criterion average / sum across judges (`C1_AVG`, `C1_SUM`), plus `sum`, `avg`, `min`, `max` functions. The Admin chooses. |
| D5 | Tie-breaking | Admin selects per competition: **shared rank** (1, 1, 3) **or** break ties by a **priority-ordered list of criteria**. |
| D6 | Missing scores | Results are calculated **using only submitted score sheets**, and finalization is allowed. |
| D7 | Locking | Scoring configuration **locks automatically when the first score sheet is submitted**. Admin may unlock with confirmation (audit-logged). Finalized results are **snapshotted** and never change silently. |
| D8 | Visibility | Results are Admin-only until the Admin **finalizes and publishes**; then a public read-only results page is available. Printable score sheets and results reports are provided. |
| D9 | Hosting | Vercel (React frontend + Express API as a serverless function) + Neon free-tier PostgreSQL. The user creates the accounts and supplies secrets. No paid services. |
| D10 | Git | Verified work is committed and pushed directly to `main` of `jemzztone/NSLD-Section-5-YC-Tally-Sheet`. No force-push. |

## 2. Functional requirements

### FR-1 Competition management (Admin)
- Create, edit, list and delete competitions. Fields: name (required), description, category (free text), entry type (individual / group).
- The competition list starts **empty**. No competitions, criteria, judge counts or formulas are preloaded.

### FR-2 Judging criteria (Admin)
- Add / edit / delete / reorder criteria per competition: name, description, maximum score, optional percentage allocation (weight).
- Each criterion receives a **stable code** (`C1`, `C2`, …) used by formulas; codes do not change on reorder.

### FR-3 Judge configuration (Admin)
- Admin sets the judge count per competition (no default assumed).
- The system generates one judge slot per judge (`J1` … `Jn`) with an optional display name and an access code. Codes can be regenerated.

### FR-4 Contestants (Admin)
- Add / edit / delete / reorder contestants per competition.

### FR-5 Scoring formula (Admin) – dual method
- **Visual builder**: variable pickers (judge, criterion, aggregate), operator buttons, parentheses, functions, numbers, live preview, validation, save.
- **Manual input**: free-text expression with a variable reference panel, syntax validation, undefined-variable detection, preview, save.
- Both methods edit the **same stored expression** and use the **same shared formula engine** (`shared/formula`). The builder tokenises existing expressions so any valid manual formula is viewable in the builder and vice versa.
- Preview includes a **sample calculation** with clearly labelled, editable sample inputs that are never stored as results.

### FR-6 Configuration validation
Before a competition can be **opened for judging**: name present; ≥1 criterion; each criterion has max score > 0; judge count ≥ 1; ≥1 contestant; formula present, syntactically valid and referencing only defined variables; tie-break criteria (if any) exist. Weights that do not total 100 % produce a **warning only** (no unsupported restriction).

### FR-7 Judging (Judge)
- Judge signs in with an access code while the competition is **open**.
- Dynamic score sheet: contestants × configured criteria with the configured limits; scores are auto-saved as a draft to the server.
- Judge **submits** the sheet (all cells required). After submission the sheet is read-only unless the Admin returns it.

### FR-8 Tallying (backend, authoritative)
- Per contestant, evaluate the saved formula with the shared engine using only submitted sheets.
- Rank by final score (direction configurable per competition, default highest-first), apply the configured tie-break rule.
- Contestants whose formula cannot be evaluated (e.g. a direct reference to an unsubmitted judge, division by zero) are flagged with a clear reason and are not ranked.

### FR-9 Results lifecycle (Admin)
- Live provisional tally (Admin only) → **Finalize** (snapshot stored in a transaction; competition becomes read-only) → **Publish** (public results page). Admin may unpublish or reopen with confirmation; every action is audit-logged.
- Printable judge score sheets and printable results reports.

## 3. Non-functional requirements
- Modern minimalist UI, Inter typography, Lucide SVG icons, no emoji icons, mobile-first responsive layouts.
- PWA: manifest, icons, installable, service worker caching **app shell only**; API calls are network-only (no offline score sync – D6/§13).
- Security: no `eval`/`Function`, custom whitelisted formula parser, parameterised SQL only, httpOnly session cookies, bcrypt-hashed admin passwords, SHA-256-hashed judge access codes, rate-limited sign-in, server-side authorization on every route.
- Integrity: database transactions for submission, locking and finalization; unique constraints on score cells.

## 4. Technical assumptions (team decisions, may be revised)
| # | Assumption |
|---|---|
| A1 | Admin accounts are created with `npm run create-admin` or bootstrapped from `ADMIN_USERNAME` / `ADMIN_PASSWORD` env vars when no admin exists. Multiple admins are possible; all admins have equal permissions. |
| A2 | Judge access codes are shown to the Admin only when generated/regenerated (stored hashed). |
| A3 | Inside `sum/avg/min/max`, missing (unsubmitted) values are skipped. A missing value used directly in arithmetic makes that contestant's result *not computable* (flagged). |
| A4 | Ties are detected on values rounded to the competition's configured decimal places (default 2). Criteria tie-break compares the criterion average across submitted judges, higher wins. |
| A5 | Contestants may be added/edited while the competition is open; they are frozen once results are finalized. |
| A6 | Unlocking the configuration does not delete scores; if criteria are deleted their scores are removed (Admin warned). |

## 5. Anti-scope
As listed in spec §17: no registration, ticketing, attendance, scheduling, certificates, payments, chat, social, AI scoring/recommendations, native apps, BI dashboards, gamification, multi-org, unrelated integrations, offline score sync, or additional roles.

## 6. Acceptance criteria
See spec §20. Verification status is tracked in [`05-test-report.md`](05-test-report.md).
