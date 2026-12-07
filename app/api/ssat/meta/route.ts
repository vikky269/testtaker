import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { requireUser } from "@/lib/ssat/auth";
import type { SsatLevel, SsatSubjectKey } from "@/lib/ssat/types";

/** Topics / counts available per level + subject for Practice filters. */
export async function GET(req: NextRequest) {
  try {
    const { user, error: authError } = await requireUser(req);
    if (!user) {
      return NextResponse.json({ error: authError || "Unauthorized" }, { status: 401 });
    }

    const subject = (req.nextUrl.searchParams.get("subject") ||
      "quantitative") as SsatSubjectKey;
    const level = (req.nextUrl.searchParams.get("level") || "middle") as SsatLevel;
    const admin = getSupabaseAdmin();

    const { data, error } = await admin
      .from("ssat_questions")
      .select("topic, difficulty")
      .eq("subject_key", subject)
      .eq("level", level)
      .eq("status", "published");

    if (error) throw error;

    const topics = Array.from(
      new Set((data ?? []).map((r) => r.topic).filter(Boolean) as string[])
    ).sort((a, b) => a.localeCompare(b));

    const byDifficulty = { easy: 0, intermediate: 0, hard: 0, total: 0 };
    for (const row of data ?? []) {
      byDifficulty.total += 1;
      if (row.difficulty === "easy") byDifficulty.easy += 1;
      else if (row.difficulty === "intermediate") byDifficulty.intermediate += 1;
      else if (row.difficulty === "hard") byDifficulty.hard += 1;
    }

    return NextResponse.json({ subject, level, topics, counts: byDifficulty });
  } catch (e: any) {
    console.error("GET /api/ssat/meta", e);
    return NextResponse.json(
      { error: e?.message || "Failed to load SSAT meta" },
      { status: 500 }
    );
  }
}
