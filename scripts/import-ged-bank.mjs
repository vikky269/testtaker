#!/usr/bin/env node
/**
 * Import GED QUESTION BANKS into Supabase.
 *
 * Usage:
 *   node scripts/import-ged-bank.mjs --dry-run
 *   node scripts/import-ged-bank.mjs --apply
 *
 * Requires env: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 * (loaded from .env.local if present)
 */

import fs from "fs";
import path from "path";
import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";
import { execSync } from "child_process";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const BANK_ROOT = path.join(ROOT, "GED QUESTION BANKS");

const APPLY = process.argv.includes("--apply");
const DRY = process.argv.includes("--dry-run") || !APPLY;

function loadEnvLocal() {
  const envPath = path.join(ROOT, ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    let v = m[2].trim();
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1);
    }
    if (!process.env[m[1]]) process.env[m[1]] = v;
  }
}

loadEnvLocal();

const SUBJECT_TO_SECTION = {
  "Mathematical Reasoning": "math",
  "Reasoning Through Language Arts": "rla",
  Science: "science",
  "Social Studies": "social",
};

const SOURCES = [
  {
    folder: "MATHEMATICS",
    questionsFile: "math.json",
    resourcesFile: null, // may live only in zip
    zipGlob: "SmartMathz_GED_math_assets.zip",
  },
  {
    folder: "RLA",
    questionsFile: "rla.json",
    resourcesFile: "resources.json",
    zipGlob: "SmartMathz_GED_assets_RLA.zip",
  },
  {
    folder: "SCIENCE",
    questionsFile: "science.json",
    resourcesFile: null,
    zipGlob: "SmartMathz_GED_Science_assets.zip",
  },
  {
    folder: "SOCIAL STUDIES",
    questionsFile: "social_studies.json",
    resourcesFile: "resources.json",
    zipGlob: "SmartMathz_GED_Social_Studies_assets.zip",
  },
];

function hashContent(obj) {
  return crypto.createHash("sha256").update(JSON.stringify(obj)).digest("hex");
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function validateQuestion(q, fileLabel, errors) {
  const id = q.question_id;
  if (!id) {
    errors.push(`${fileLabel}: missing question_id`);
    return false;
  }
  if (!SUBJECT_TO_SECTION[q.subject]) {
    errors.push(`${fileLabel} ${id}: unknown subject "${q.subject}"`);
    return false;
  }
  if (!["easy", "intermediate", "hard"].includes(q.difficulty)) {
    errors.push(`${fileLabel} ${id}: bad difficulty "${q.difficulty}"`);
    return false;
  }
  if (!Array.isArray(q.options) || q.options.length !== 4) {
    errors.push(`${fileLabel} ${id}: need exactly 4 options`);
    return false;
  }
  const ids = q.options.map((o) => o.id);
  if (ids.join("") !== "ABCD") {
    errors.push(`${fileLabel} ${id}: options must be A–D in order (got ${ids.join(",")})`);
    return false;
  }
  const texts = new Set(q.options.map((o) => o.text));
  if (texts.size !== 4) {
    errors.push(`${fileLabel} ${id}: option texts must be distinct`);
    return false;
  }
  if (!["A", "B", "C", "D"].includes(q.correct_answer)) {
    errors.push(`${fileLabel} ${id}: correct_answer must be A–D`);
    return false;
  }
  if (!(Number(q.marks) > 0)) {
    errors.push(`${fileLabel} ${id}: marks must be positive`);
    return false;
  }
  return true;
}

function findZip(dir, name) {
  const p = path.join(dir, name);
  return fs.existsSync(p) ? p : null;
}

function extractZip(zipPath, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  // Windows Expand-Archive; also works if tar is available
  try {
    execSync(
      `powershell -NoProfile -Command "Expand-Archive -LiteralPath '${zipPath.replace(
        /'/g,
        "''"
      )}' -DestinationPath '${destDir.replace(/'/g, "''")}' -Force"`,
      { stdio: "pipe" }
    );
    return true;
  } catch (e) {
    console.warn("Zip extract failed:", zipPath, e.message);
    return false;
  }
}

function collectFiles(dir, exts, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const st = fs.statSync(full);
    if (st.isDirectory()) collectFiles(full, exts, out);
    else if (exts.includes(path.extname(name).toLowerCase())) out.push(full);
  }
  return out;
}

async function upsertBatch(client, table, rows, onConflict) {
  if (!rows.length) return;
  const chunk = 100;
  for (let i = 0; i < rows.length; i += chunk) {
    const slice = rows.slice(i, i + chunk);
    const { error } = await client.from(table).upsert(slice, { onConflict });
    if (error) throw new Error(`${table} upsert: ${error.message}`);
  }
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY (.env.local)"
    );
    process.exit(1);
  }
  if (!fs.existsSync(BANK_ROOT)) {
    console.error("Missing folder:", BANK_ROOT);
    process.exit(1);
  }

  console.log(DRY ? "=== DRY RUN ===" : "=== APPLY ===");

  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const errors = [];
  const stats = {
    questions: 0,
    answers: 0,
    resources: 0,
    links: 0,
    assets: 0,
    skippedUnchanged: 0,
    revised: 0,
    writingTasksSkipped: 0,
  };

  const allQuestions = [];
  const allAnswers = [];
  const allResources = new Map();
  const allLinks = [];
  const assetFiles = []; // { storagePath, localPath }

  const tmpRoot = path.join(ROOT, ".tmp-ged-import");
  fs.mkdirSync(tmpRoot, { recursive: true });

  for (const src of SOURCES) {
    const dir = path.join(BANK_ROOT, src.folder);
    const qPath = path.join(dir, src.questionsFile);
    if (!fs.existsSync(qPath)) {
      errors.push(`Missing ${qPath}`);
      continue;
    }
    const questions = readJson(qPath);
    console.log(`\n${src.folder}: ${questions.length} questions`);

    // writing tasks
    const writingPath = path.join(dir, "writing_tasks.json");
    if (fs.existsSync(writingPath)) {
      const wt = readJson(writingPath);
      stats.writingTasksSkipped += Array.isArray(wt) ? wt.length : 1;
      console.log(`  (skipping writing_tasks.json — Phase 1)`);
    }

    // resources from folder or zip
    let resources = [];
    if (src.resourcesFile) {
      const rp = path.join(dir, src.resourcesFile);
      if (fs.existsSync(rp)) resources = readJson(rp);
    }

    const zipPath = findZip(dir, src.zipGlob);
    if (zipPath) {
      const dest = path.join(tmpRoot, src.folder);
      console.log(`  extracting ${path.basename(zipPath)} ...`);
      if (extractZip(zipPath, dest)) {
        // resources.json inside zip
        const nestedRes = collectFiles(dest, [".json"]).filter((f) =>
          path.basename(f).toLowerCase().includes("resources")
        );
        for (const rf of nestedRes) {
          try {
            const arr = readJson(rf);
            if (Array.isArray(arr) && arr[0]?.resource_id) {
              resources = resources.concat(arr);
            }
          } catch {}
        }
        for (const f of collectFiles(dest, [".png", ".svg"])) {
          const rel = path.relative(dest, f).replace(/\\/g, "/");
          // Prefer paths like math/FIG.png under a subject folder
          const parts = rel.split("/");
          const storagePath =
            parts[0] === "math" ||
            parts[0] === "science" ||
            parts[0] === "social_studies" ||
            parts[0] === "rla"
              ? rel
              : rel.includes("/")
              ? rel
              : `${SUBJECT_TO_SECTION[questions[0]?.subject] || "misc"}/${path.basename(f)}`;
          assetFiles.push({ storagePath, localPath: f });
        }
      }
    }

    for (const r of resources) {
      if (!r?.resource_id) continue;
      allResources.set(r.resource_id, {
        resource_id: r.resource_id,
        type: r.type || "unknown",
        subject: r.subject || null,
        title: r.title || null,
        body: r.body || null,
        asset_path: r.asset_path || null,
        asset_path_vector: r.asset_path_vector || null,
        alt_text: r.alt_text || null,
        metadata: {
          text_type: r.text_type ?? null,
          genre: r.genre ?? null,
          word_count: r.word_count ?? null,
          paired_resource_ids: r.paired_resource_ids ?? [],
          linked_question_ids: r.linked_question_ids ?? [],
          source: r.source ?? null,
          is_fictional: r.is_fictional ?? null,
        },
      });
    }

    // Existing hashes for versioning
    const ids = questions.map((q) => q.question_id).filter(Boolean);
    const existingById = new Map();
    if (!DRY && ids.length) {
      for (let i = 0; i < ids.length; i += 200) {
        const slice = ids.slice(i, i + 200);
        const { data } = await client
          .from("ged_questions")
          .select("question_id, version, content_hash")
          .in("question_id", slice)
          .order("version", { ascending: false });
        for (const row of data ?? []) {
          if (!existingById.has(row.question_id)) {
            existingById.set(row.question_id, row);
          }
        }
      }
    }

    for (const q of questions) {
      if (!validateQuestion(q, src.questionsFile, errors)) continue;
      const section = SUBJECT_TO_SECTION[q.subject];
      const stemPayload = {
        subject: q.subject,
        section,
        domain: q.domain ?? null,
        topic: q.topic ?? null,
        subtopic: q.subtopic ?? null,
        difficulty: q.difficulty,
        question_type: q.question_type || "single_choice",
        question: q.question,
        options: q.options,
        marks: q.marks,
        calculator_allowed:
          q.calculator_allowed === null || q.calculator_allowed === undefined
            ? null
            : !!q.calculator_allowed,
        estimated_time_seconds: q.estimated_time_seconds ?? null,
        skill: q.skill ?? null,
        assessment_target: q.assessment_target ?? null,
      };
      const content_hash = hashContent({
        ...stemPayload,
        correct_answer: q.correct_answer,
        explanation: q.explanation ?? null,
        misconception: q.misconception ?? null,
        resource_ids: q.resource_ids ?? [],
      });

      const prev = existingById.get(q.question_id);
      let version = 1;
      if (prev) {
        if (prev.content_hash === content_hash) {
          stats.skippedUnchanged++;
          version = prev.version;
          // still ensure links exist below using this version
        } else {
          version = prev.version + 1;
          stats.revised++;
        }
      }

      if (!prev || prev.content_hash !== content_hash) {
        allQuestions.push({
          question_id: q.question_id,
          version,
          ...stemPayload,
          content_hash,
          status: "published",
          updated_at: new Date().toISOString(),
        });
        allAnswers.push({
          question_id: q.question_id,
          version,
          correct_answer: q.correct_answer,
          explanation: q.explanation ?? null,
          misconception: q.misconception ?? null,
        });
        stats.questions++;
        stats.answers++;
      }

      const resourceIds = q.resource_ids || (q.passage_id ? [q.passage_id] : []);
      resourceIds.forEach((rid, idx) => {
        allLinks.push({
          question_id: q.question_id,
          version: prev && prev.content_hash === content_hash ? prev.version : version,
          resource_id: rid,
          sort_order: idx,
        });
      });
    }
  }

  stats.resources = allResources.size;
  stats.links = allLinks.length;
  stats.assets = assetFiles.length;

  console.log("\n--- Summary ---");
  console.log(stats);
  if (errors.length) {
    console.log(`\n${errors.length} validation errors (showing first 30):`);
    for (const e of errors.slice(0, 30)) console.log(" -", e);
  }

  if (DRY) {
    console.log("\nDry run complete. Re-run with --apply to write.");
    return;
  }

  if (errors.length) {
    console.error("\nAborting apply due to validation errors.");
    process.exit(1);
  }

  console.log("\nUpserting resources...");
  await upsertBatch(
    client,
    "ged_resources",
    Array.from(allResources.values()),
    "resource_id"
  );

  console.log("Upserting questions...");
  await upsertBatch(client, "ged_questions", allQuestions, "question_id,version");

  console.log("Upserting answers...");
  await upsertBatch(
    client,
    "ged_question_answers",
    allAnswers,
    "question_id,version"
  );

  // Links: delete+insert for touched question versions is heavy; upsert on unique
  console.log("Upserting resource links...");
  // Deduplicate links
  const linkMap = new Map();
  for (const l of allLinks) {
    linkMap.set(`${l.question_id}::${l.version}::${l.resource_id}`, l);
  }
  await upsertBatch(
    client,
    "ged_question_resource_links",
    Array.from(linkMap.values()),
    "question_id,version,resource_id"
  );

  console.log(`Uploading ${assetFiles.length} assets to ged-assets...`);
  // Ensure bucket exists
  await client.storage.createBucket("ged-assets", { public: false }).catch(() => {});

  const seen = new Set();
  for (const asset of assetFiles) {
    if (seen.has(asset.storagePath)) continue;
    seen.add(asset.storagePath);
    const buf = fs.readFileSync(asset.localPath);
    const contentType = asset.storagePath.endsWith(".svg")
      ? "image/svg+xml"
      : "image/png";
    const { error } = await client.storage
      .from("ged-assets")
      .upload(asset.storagePath, buf, { contentType, upsert: true });
    if (error) console.warn("  upload fail", asset.storagePath, error.message);
  }

  console.log("\nImport complete.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
