# SAT question bank setup (Digital SAT)

Seeds **2,000 MCQs** (Math 1,000 · Reading & Writing 1,000) for practice and mock exams. No College Board scaled scores.

## 1. Apply schema
In the Supabase SQL Editor, run:

`supabase/sat_question_bank.sql`

Creates bank tables, form freeze tables, ensures `sat_attempts` + `form_id`, enables RLS, and ensures the private `sat-assets` bucket exists.

## 2. Service role key
Ensure `.env.local` has:

```
NEXT_PUBLIC_SUPABASE_URL=...
SUPABASE_SERVICE_ROLE_KEY=...
```

## 3. Import banks
From the repo root (with `SAT QUESTION BANK/` present):

```
npm run sat:import:dry
npm run sat:import
```

Dry-run validates ~2,000 MCQs; apply upserts questions/answers/resources and uploads figures/passages.

## 4. Modes
- **Practice** — Math or Reading & Writing · 10–50 Q · optional timer · instant feedback
- **Mock** — Full (98 Q: RW 54 + Math 44 across four modules) or single subject · non-adaptive Module 2 (fixed difficulty mix)

## 5. Verify
1. Open SAT as a logged-in student → pick Practice or Mock.
2. Confirm `/api/sat/start` returns questions without `correctAnswer`.
3. Practice reveal works; mock does not reveal mid-test.
4. Submit → results with readiness band (math / rw / overall).

## Rollback
SQL rollback comments are at the bottom of `sat_question_bank.sql`.
