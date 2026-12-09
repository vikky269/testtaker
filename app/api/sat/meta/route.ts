import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { requireUser } from "@/lib/sat/auth";
import type { SatLevel, SatSubjectKey } from "@/lib/sat/types";

/** Topics available per level + subject for Practice filters. */
export async function GET(req: NextRequest) {
  try {
    const { user, error: authError } = await requireUser(req);
    if (!user) {
      return NextResponse.json({ error: authError || "Unauthorized" }, { status: 401 });
    }

    const subject = (req.nextUrl.searchParams.get("subject") || "math") as SatSubjectKey;
    const level = (req.nextUrl.searchParams.get("level") || "digital_sat") as SatLevel;
    const admin = getSupabaseAdmin();

    const { data, error } = await admin
      .from("sat_questions")
      .select("topic")
      .eq("subject_key", subject)
      .eq("level", level)
      .eq("status", "published")
      .not("topic", "is", null);

    if (error) throw error;

    const topics = Array.from(
      new Set((data ?? []).map((r) => r.topic).filter(Boolean) as string[])
    ).sort((a, b) => a.localeCompare(b));

    return NextResponse.json({ subject, level, topics });
  } catch (e: any) {
    console.error("GET /api/sat/meta", e);
    return NextResponse.json(
      { error: e?.message || "Failed to load topics" },
      { status: 500 }
    );
  }
}
