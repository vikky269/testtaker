# SSAT question bank setup (Phase 1–3)

## 1. Apply schema
In the Supabase SQL Editor, run:

`supabase/ssat_question_bank.sql`

Creates bank tables, writing tasks, form freeze tables, `ssat_attempts`, enables RLS, and ensures the private `ssat-assets` bucket exists.

## 2. Service role key
Ensure `.env.local` has:

```
NEXT_PUBLIC_SUPABASE_URL=...
SUPABASE_SERVICE_ROLE_KEY=...
```

## 3. Import banks
From the repo root (with `SSAT_QUESTION_BANK_v2/SSAT QUESTION BANK/` present):

```
npm run ssat:import:dry
npm run ssat:import
```

Dry-run validates ~3,000 MCQs + writing tasks; apply upserts questions/answers/resources/writing and uploads figures.

## 4. Modes
- **Practice** — level + Quantitative / Reading / Verbal · 10–50 Q · optional timer · instant feedback
- **Mock** — level + Full (Elementary 88 / Middle–Upper 150) or single-subject timed
- **Writing** — unscored sample attached to full mock (Elementary picture prompt; Middle/Upper choose-one)

## 5. Verify
1. Open SSAT as a logged-in student → pick level + mode.
2. Confirm `/api/ssat/start` returns questions without `correctAnswer`.
3. Practice reveal works; mock does not reveal mid-test.
4. Submit → results; Full Mock also appears in Pending Evaluations.

## Rollback
SQL rollback comments are at the bottom of `ssat_question_bank.sql`.
