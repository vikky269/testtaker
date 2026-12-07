#!/usr/bin/env node
/**
 * Import PSAT QUESTION BANK into Supabase.
 *
 * Usage:
 *   node scripts/import-psat-bank.mjs --dry-run
 *   node scripts/import-psat-bank.mjs --apply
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
const BANK_ROOT = path.join(ROOT, "PSAT QUESTION BANK");

const APPLY = process.argv.includes("--apply");
const DRY = process.argv.includes("--dry-run") || !APPLY;

const LEVELS = new Set(["psat_8_9", "psat_10", "psat_nmsqt"]);

const SUBJECT_TO_KEY = {
  Math: "math",
  "Reading and Writing": "rw",
};

const SOURCES = [
  {
    file: "PSAT_Math.json",
    subjectKey: "math",
  },
  {
    file: "PSAT_Reading_Writing.json",
    subjectKey: "rw",
  },
];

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
  if (!SUBJECT_TO_KEY[q.subject]) {
    errors.push(`${fileLabel} ${id}: unknown subject "${q.subject}"`);
    return false;
  }
  if (!LEVELS.has(q.level)) {
    errors.push(`${fileLabel} ${id}: bad level "${q.level}"`);
    return false;
  }
  if (!["easy", "intermediate", "hard"].includes(q.difficulty)) {
    errors.push(`${fileLabel} ${id}: bad difficulty "${q.difficulty}"`);
    return false;
  }
  if ((q.question_type || "single_choice") !== "single_choice") {
    errors.push(`${fileLabel} ${id}: unsupported question_type "${q.question_type}"`);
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

function extractZip(zipPath, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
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
    stimulusPassages: 0,
  };

  const allQuestions = [];
  const allAnswers = [];
  const allResources = new Map();
  const allLinks = [];
  const assetFiles = [];

  const tmpRoot = path.join(ROOT, ".tmp-psat-import");
  fs.mkdirSync(tmpRoot, { recursive: true });

  // Extract shared assets zip once
  const zipPath = path.join(BANK_ROOT, "SmartMathz_PSAT_assets.zip");
  if (fs.existsSync(zipPath)) {
    const dest = path.join(tmpRoot, "assets");
    console.log(`Extracting ${path.basename(zipPath)} ...`);
    if (extractZip(zipPath, dest)) {
      for (const f of collectFiles(dest, [".png", ".svg", ".jpg", ".jpeg", ".webp"])) {
        const rel = path.relative(dest, f).replace(/\\/g, "/");
        // Prefer paths like psat/math/FIG.png
        const storagePath = rel.includes("psat/")
          ? rel.slice(rel.indexOf("psat/"))
          : rel.startsWith("math/") || rel.startsWith("rw/")
            ? `psat/${rel}`
            : `psat/${path.basename(path.dirname(f))}/${path.basename(f)}`;
        assetFiles.push({ storagePath, localPath: f });
      }
      // resources.json inside zip if present
      for (const rf of collectFiles(dest, [".json"]).filter((f) =>
        path.basename(f).toLowerCase().includes("resources")
      )) {
        try {
          const arr = readJson(rf);
          if (Array.isArray(arr) && arr[0]?.resource_id) {
            for (const r of arr) {
              if (!r?.resource_id) continue;
              allResources.set(r.resource_id, {
                resource_id: r.resource_id,
                type: r.type || "figure",
                subject: r.subject || null,
                title: r.title || null,
                body: r.body || null,
                asset_path: r.asset_path || null,
                asset_path_vector: r.asset_path_vector || null,
                alt_text: r.alt_text || null,
                metadata: {
                  linked_question_ids: r.linked_question_ids ?? [],
                  source: r.source ?? null,
                },
              });
            }
          }
        } catch {}
      }
    }
  } else {
    console.warn("No SmartMathz_PSAT_assets.zip found — figures will be skipped.");
  }

  for (const src of SOURCES) {
    const qPath = path.join(BANK_ROOT, src.file);
    if (!fs.existsSync(qPath)) {
      errors.push(`Missing ${qPath}`);
      continue;
    }
    const questions = readJson(qPath);
    console.log(`\n${src.file}: ${questions.length} questions`);

    const ids = questions.map((q) => q.question_id).filter(Boolean);
    const existingById = new Map();
    if (!DRY && ids.length) {
      for (let i = 0; i < ids.length; i += 200) {
        const slice = ids.slice(i, i + 200);
        const { data } = await client
          .from("psat_questions")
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
      if (!validateQuestion(q, src.file, errors)) continue;
      const subject_key = SUBJECT_TO_KEY[q.subject];

      // Build figure resources from asset_paths / resource_ids when zip has no resources.json
      const resourceIds = [...(q.resource_ids || [])];
      const assetPaths = q.asset_paths || [];
      for (let i = 0; i < resourceIds.length; i++) {
        const rid = resourceIds[i];
        if (allResources.has(rid)) continue;
        const ap = assetPaths[i] || null;
        allResources.set(rid, {
          resource_id: rid,
          type: "figure",
          subject: q.subject,
          title: rid,
          body: null,
          asset_path: ap,
          asset_path_vector: null,
          alt_text: null,
          metadata: { from_question: q.question_id },
        });
      }

      // Inline stimulus → synthetic passage resource
      if (q.stimulus_text && String(q.stimulus_text).trim()) {
        const stimId = `STIM-${q.question_id}`;
        allResources.set(stimId, {
          resource_id: stimId,
          type: "passage",
          subject: q.subject,
          title: "Passage",
          body: q.stimulus_text,
          asset_path: null,
          asset_path_vector: null,
          alt_text: null,
          metadata: { synthetic: true, question_id: q.question_id },
        });
        if (!resourceIds.includes(stimId)) resourceIds.unshift(stimId);
        stats.stimulusPassages++;
      }

      const stemPayload = {
        bank: q.bank ?? null,
        exam: q.exam || "PSAT",
        level: q.level,
        level_name: q.level_name ?? null,
        subject: q.subject,
        subject_key,
        domain: q.domain ?? null,
        topic: q.topic ?? null,
        subtopic: q.subtopic ?? null,
        difficulty: q.difficulty,
        question_type: q.question_type || "single_choice",
        native_format: q.native_format ?? null,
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
        distractor_notes: q.distractor_notes ?? null,
        resource_ids: resourceIds,
        stimulus_text: q.stimulus_text ?? null,
      });

      const prev = existingById.get(q.question_id);
      let version = 1;
      if (prev) {
        if (prev.content_hash === content_hash) {
          stats.skippedUnchanged++;
          version = prev.version;
        } else {
          version = prev.version + 1;
          stats.revised++;
        }
      }

      const linkVersion =
        prev && prev.content_hash === content_hash ? prev.version : version;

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
          distractor_notes: q.distractor_notes ?? null,
        });
        stats.questions++;
        stats.answers++;
      }

      resourceIds.forEach((rid, idx) => {
        allLinks.push({
          question_id: q.question_id,
          version: linkVersion,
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
    "psat_resources",
    Array.from(allResources.values()),
    "resource_id"
  );

  console.log("Upserting questions...");
  await upsertBatch(client, "psat_questions", allQuestions, "question_id,version");

  console.log("Upserting answers...");
  await upsertBatch(
    client,
    "psat_question_answers",
    allAnswers,
    "question_id,version"
  );

  console.log("Upserting resource links...");
  const linkMap = new Map();
  for (const l of allLinks) {
    linkMap.set(`${l.question_id}::${l.version}::${l.resource_id}`, l);
  }
  await upsertBatch(
    client,
    "psat_question_resource_links",
    Array.from(linkMap.values()),
    "question_id,version,resource_id"
  );

  console.log(`Uploading ${assetFiles.length} assets to psat-assets...`);
  await client.storage.createBucket("psat-assets", { public: false }).catch(() => {});

  const seen = new Set();
  for (const asset of assetFiles) {
    if (seen.has(asset.storagePath)) continue;
    seen.add(asset.storagePath);
    const buf = fs.readFileSync(asset.localPath);
    const ext = path.extname(asset.storagePath).toLowerCase();
    const contentType =
      ext === ".svg"
        ? "image/svg+xml"
        : ext === ".jpg" || ext === ".jpeg"
          ? "image/jpeg"
          : ext === ".webp"
            ? "image/webp"
            : "image/png";
    const { error } = await client.storage
      .from("psat-assets")
      .upload(asset.storagePath, buf, { contentType, upsert: true });
    if (error) console.warn("  upload fail", asset.storagePath, error.message);
  }

  console.log("\nImport complete.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
