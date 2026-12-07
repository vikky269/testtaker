# GED question bank setup (Phase 1)

## 1. Apply schema
In the Supabase SQL Editor, run:

`supabase/ged_question_bank.sql`

This creates bank tables, form freeze tables, adds `ged_attempts.form_id`, enables RLS (API/service-role only), and ensures the private `ged-assets` bucket exists.

## 2. Service role key
Add to `.env.local` (never commit):

```
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
```

See `.env.example`. Required for import and `/api/ged/*` routes.

## 3. Import banks
From the repo root (with `GED QUESTION BANKS/` present):

```
npm run ged:import:dry
npm run ged:import
```

Dry-run validates ~1,250 MCQs; apply upserts questions/answers/resources and uploads figures.

## 4. Verify
1. Start the app, open GED as a logged-in student.
2. Confirm 24/22/19/15 section sizes and no `correct_answer` in the `/api/ged/start` network response.
3. Refresh mid-test — progress should resume.
4. Submit — scores appear; review shows solutions.

## Rollback
SQL rollback comments are at the bottom of `ged_question_bank.sql`.
