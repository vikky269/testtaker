# State Assessments catalog setup

Seeds **66 planned banks** (NY 24 · NJ 21 · MD 21) for the 2026–27 cycle. No question inventory is published yet.

## Apply

1. Open the Supabase SQL Editor.
2. Run [`state_assessment_catalog.sql`](./state_assessment_catalog.sql).
3. Verify:

```sql
select state, count(*) from state_assessment_banks group by state order by state;
```

Expected: `MD=21`, `NJ=21`, `NY=24`.

## App behavior until imports land

- Navigation: `/assessments/state` → path → bank → setup
- **Start Quiz** shows “Questions are being prepared” (no empty player launch)
- **Mock** stays disabled until verified forms exist

## Regenerate SQL from catalog JSON

```bash
node scripts/gen-state-catalog-sql.mjs
```

Source of truth in the app: `app/data/state_catalog.json` + `app/data/stateCatalog.ts`.

## Later

When question banks are ready, add a question import (mirror GED/PSAT/SSAT) and set `published_count` / `status` per bank. Do not treat `target` (1000) as a live count.
