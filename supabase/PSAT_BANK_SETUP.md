# PSAT question bank setup (Phase 1–2)

## 1. Apply schema
In the Supabase SQL Editor, run:

`supabase/psat_question_bank.sql`

Creates bank tables, form freeze tables, adds `psat_attempts.form_id`, enables RLS (API/service-role only), and ensures the private `psat-assets` bucket exists.

## 2. Service role key
Ensure `.env.local` has:

```
NEXT_PUBLIC_SUPABASE_URL=...
SUPABASE_SERVICE_ROLE_KEY=...
```

## 3. Import banks
From the repo root (with `PSAT QUESTION BANK/` present):

```
npm run psat:import:dry
npm run psat:import
```

Dry-run validates ~2,000 MCQs; apply upserts questions/answers/resources and uploads figures.

## 4. Modes (Phase 2)
- **Practice** — level + Math or Reading & Writing · 10–50 Q · optional timer · instant feedback
- **Mock** — level + Full (98 Q official) or Math-only (44) or R&W-only (54)

## 5. Verify
1. Open PSAT as a logged-in student → pick level + mode.
2. Confirm `/api/psat/start` returns questions without `correctAnswer`.
3. Practice reveal works; mock does not reveal mid-test.
4. Submit → results; Full Mock also appears in Pending Evaluations.

## Rollback
SQL rollback comments are at the bottom of `psat_question_bank.sql`.
