# SHSAT question bank setup (Phase 1–3)

## 1. Apply schema
In the Supabase SQL Editor, run:

`supabase/shsat_question_bank.sql`

Creates bank tables, form freeze tables, `shsat_attempts`, enables RLS, and ensures the private `shsat-assets` bucket exists.

## 2. Service role key
Ensure `.env.local` has:

```
NEXT_PUBLIC_SUPABASE_URL=...
SUPABASE_SERVICE_ROLE_KEY=...
```

## 3. Import banks
From the repo root (with `SHSAT QUESTION BANKS/` present):

```
npm run shsat:import:dry
npm run shsat:import
```

Dry-run validates ~2,000 MCQs; apply upserts questions/answers/resources and uploads figures/passages.

## 4. Modes
- **Practice** — Grade 8 or 9 + Math or ELA · 10–50 Q · optional timer · instant feedback
- **Mock** — Full (100 Q: 50 ELA + 50 Math) or single subject · choose starting subject on Full Mock · 90 min/section

## 5. Verify
1. Open SHSAT as a logged-in student → pick level + mode.
2. Confirm `/api/shsat/start` returns questions without `correctAnswer`.
3. Practice reveal works; mock does not reveal mid-test.
4. Submit → results; Full Mock also appears in Pending Evaluations.

## Rollback
SQL rollback comments are at the bottom of `shsat_question_bank.sql`.
