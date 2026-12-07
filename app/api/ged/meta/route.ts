import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { requireUser } from "@/lib/ged/auth";
import type { GedSectionKey } from "@/lib/ged/types";

/** Topics available per section for Practice mode filters. */
export async function GET(req: NextRequest) {
  try {
    const { user, error: authError } = await requireUser(req);
    if (!user) {
      return NextResponse.json({ error: authError || "Unauthorized" }, { status: 401 });
    }

    const section = (req.nextUrl.searchParams.get("section") || "math") as GedSectionKey;
    const admin = getSupabaseAdmin();

    const { data, error } = await admin
      .from("ged_questions")
      .select("topic")
      .eq("section", section)
      .eq("status", "published")
      .not("topic", "is", null);

    if (error) throw error;

    const topics = Array.from(
      new Set((data ?? []).map((r) => r.topic).filter(Boolean) as string[])
    ).sort((a, b) => a.localeCompare(b));

    return NextResponse.json({ section, topics });
  } catch (e: any) {
    console.error("GET /api/ged/meta", e);
    return NextResponse.json(
      { error: e?.message || "Failed to load topics" },
      { status: 500 }
    );
  }
}
