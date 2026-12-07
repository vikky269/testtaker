#!/usr/bin/env node
/**
 * Import SSAT QUESTION BANK v2 into Supabase.
 *
 * Usage:
 *   node scripts/import-ssat-bank.mjs --dry-run
 *   node scripts/import-ssat-bank.mjs --apply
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
const BANK_ROOT = path.join(ROOT, "SSAT_QUESTION_BANK_v2", "SSAT QUESTION BANK");
const ASSETS_DIR = path.join(BANK_ROOT, "SmartMathz_SSAT_assets");

const APPLY = process.argv.includes("--apply");
const DRY = process.argv.includes("--dry-run") || !APPLY;

const LEVELS = new Set([
  "elementary_3",
  "elementary_4",
  "middle",
  "upper",
]);

const SUBJECT_TO_KEY = {
  Quantitative: "quantitative",
  Reading: "reading",
  Verbal: "verbal",
};

const SOURCES = [
  { file: "SSAT_Quantitative.json", subjectKey: "quantitative" },
  { file: "SSAT_Reading.json", subjectKey: "reading" },
  { file: "SSAT_Verbal.json", subjectKey: "verbal" },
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

function normalizeStoragePath(assetPath) {
  if (!assetPath) return null;
  let p = String(assetPath).replace(/\\/g, "/").replace(/^\/+/, "");
  if (p.startsWith("media/")) p = p.slice("media/".length);
  return p;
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

function loadResourcesFromDir(assetsRoot, allResources) {
  const resourcesPath = path.join(assetsRoot, "resources.json");
  if (!fs.existsSync(resourcesPath)) return;
  const arr = readJson(resourcesPath);
  if (!Array.isArray(arr)) return;
  for (const r of arr) {
    if (!r?.resource_id) continue;
    allResources.set(r.resource_id, {
      resource_id: r.resource_id,
      type: r.type || "figure",
      subject: r.subject || null,
      title: r.title || null,
      body: r.body || null,
      asset_path: normalizeStoragePath(r.asset_path),
      asset_path_vector: r.asset_path_vector
        ? normalizeStoragePath(r.asset_path_vector)
        : null,
      alt_text: r.alt_text || null,
      metadata: {
        linked_ids: r.linked_ids ?? r.linked_question_ids ?? [],
        source: r.source ?? null,
        rights: r.rights ?? null,
        data_table: r.data_table ?? null,
        text_order: r.text_order ?? null,
        width_px: r.width_px ?? null,
        height_px: r.height_px ?? null,
      },
    });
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
    writing: 0,
    skippedUnchanged: 0,
    revised: 0,
    stimulusPassages: 0,
  };

  const allQuestions = [];
  const allAnswers = [];
  const allResources = new Map();
  const allLinks = [];
  const allWriting = [];
  const assetFiles = [];

  const tmpRoot = path.join(ROOT, ".tmp-ssat-import");
  fs.mkdirSync(tmpRoot, { recursive: true });

  // Prefer extracted assets folder; fall back to zip
  let assetsRoot = ASSETS_DIR;
  if (!fs.existsSync(assetsRoot)) {
    const zipPath = path.join(BANK_ROOT, "SmartMathz_SSAT_assets.zip");
    if (fs.existsSync(zipPath)) {
      const dest = path.join(tmpRoot, "assets");
      console.log(`Extracting ${path.basename(zipPath)} ...`);
      if (extractZip(zipPath, dest)) {
        // zip may unpack into SmartMathz_SSAT_assets/
        const nested = path.join(dest, "SmartMathz_SSAT_assets");
        assetsRoot = fs.existsSync(nested) ? nested : dest;
      }
    } else {
      console.warn("No SmartMathz_SSAT_assets folder/zip — figures may be skipped.");
      assetsRoot = null;
    }
  }

  if (assetsRoot) {
    loadResourcesFromDir(assetsRoot, allResources);

    const mediaRoot = path.join(assetsRoot, "media");
    const searchRoot = fs.existsSync(mediaRoot) ? mediaRoot : assetsRoot;
    for (const f of collectFiles(searchRoot, [".png", ".svg", ".jpg", ".jpeg", ".webp"])) {
      const rel = path.relative(searchRoot, f).replace(/\\/g, "/");
      let storagePath = rel;
      if (storagePath.startsWith("media/")) storagePath = storagePath.slice("media/".length);
      if (!storagePath.startsWith("ssat/") && rel.includes("ssat/")) {
        storagePath = rel.slice(rel.indexOf("ssat/"));
      } else if (!storagePath.startsWith("ssat/")) {
        storagePath = `ssat/${path.basename(path.dirname(f))}/${path.basename(f)}`;
      }
      assetFiles.push({ storagePath, localPath: f });
    }
  }

  // Writing tasks
  const writingPath = assetsRoot
    ? path.join(assetsRoot, "writing_tasks.json")
    : path.join(BANK_ROOT, "writing_tasks.json");
  if (fs.existsSync(writingPath)) {
    const tasks = readJson(writingPath);
    console.log(`\nwriting_tasks.json: ${tasks.length} tasks`);
    for (const t of tasks) {
      if (!t?.task_id) {
        errors.push("writing task missing task_id");
        continue;
      }
      if (!LEVELS.has(t.level)) {
        errors.push(`${t.task_id}: bad level "${t.level}"`);
        continue;
      }
      allWriting.push({
        task_id: t.task_id,
        version: 2,
        level: t.level,
        title: t.title ?? null,
        minutes: Number(t.minutes) || 25,
        choose: Number(t.choose) || 1,
        prompts: t.prompts ?? [],
        prompt: t.prompt ?? null,
        planning: t.planning ?? null,
        asset_path: normalizeStoragePath(t.asset_path),
        alt_text: t.alt_text ?? null,
        resource_ids: t.resource_ids ?? [],
        rubric: t.rubric ?? null,
        teaching_note: t.teaching_note ?? null,
        exemplar: t.exemplar ?? null,
        status: "published",
        updated_at: new Date().toISOString(),
      });
      stats.writing++;
    }
  } else {
    console.warn("No writing_tasks.json found");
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
          .from("ssat_questions")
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

      const resourceIds = [...(q.resource_ids || [])];
      const assetPaths = q.asset_paths || [];
      for (let i = 0; i < resourceIds.length; i++) {
        const rid = resourceIds[i];
        if (allResources.has(rid)) continue;
        const ap = normalizeStoragePath(assetPaths[i] || null);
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

      // Inline stimulus only when no linked passage resource already covers it
      const hasPassageResource = resourceIds.some((rid) => {
        const r = allResources.get(rid);
        return r && (r.type === "passage" || (r.body && String(r.body).trim()));
      });
      if (q.stimulus_text && String(q.stimulus_text).trim() && !hasPassageResource) {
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
        exam: q.exam || "SSAT",
        level: q.level,
        level_name: q.level_name ?? null,
        grade_band: q.grade_band ?? null,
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
        group_id: q.group_id ?? null,
      };

      const content_hash =
        q.content_fingerprint ||
        hashContent({
          ...stemPayload,
          correct_answer: q.correct_answer,
          explanation: q.explanation ?? null,
          misconception: q.misconception ?? null,
          distractor_notes: q.distractor_notes ?? null,
          resource_ids: resourceIds,
          stimulus_text: q.stimulus_text ?? null,
        });

      const prev = existingById.get(q.question_id);
      // Bank edition is version 2 — prefer authoring version when present
      let version = Number(q.version) > 0 ? Number(q.version) : 2;
      if (prev) {
        if (prev.content_hash === content_hash) {
          stats.skippedUnchanged++;
          version = prev.version;
        } else if (prev.version >= version) {
          version = prev.version + 1;
          stats.revised++;
        } else {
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
          solution_value: q.solution_value ?? null,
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
    "ssat_resources",
    Array.from(allResources.values()),
    "resource_id"
  );

  console.log("Upserting questions...");
  await upsertBatch(client, "ssat_questions", allQuestions, "question_id,version");

  console.log("Upserting answers...");
  await upsertBatch(
    client,
    "ssat_question_answers",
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
    "ssat_question_resource_links",
    Array.from(linkMap.values()),
    "question_id,version,resource_id"
  );

  console.log("Upserting writing tasks...");
  await upsertBatch(client, "ssat_writing_tasks", allWriting, "task_id");

  console.log(`Uploading ${assetFiles.length} assets to ssat-assets...`);
  await client.storage.createBucket("ssat-assets", { public: false }).catch(() => {});

  const seen = new Set();
  let uploaded = 0;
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
      .from("ssat-assets")
      .upload(asset.storagePath, buf, { contentType, upsert: true });
    if (error) console.warn("  upload fail", asset.storagePath, error.message);
    else uploaded++;
  }
  console.log(`Uploaded ${uploaded} assets.`);

  console.log("\nImport complete.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
