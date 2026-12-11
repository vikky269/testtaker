import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { requireUser } from "@/lib/ged/auth";
import { BANK_ASSET_TTL_LIVE_SECONDS } from "@/lib/bankAssets";
import { signedAssetUrl as ssatSign } from "@/lib/ssat/formPayload";
import { signedAssetUrl as psatSign } from "@/lib/psat/formPayload";
import { signedAssetUrl as satSign } from "@/lib/sat/formPayload";
import { signedAssetUrl as shsatSign } from "@/lib/shsat/formPayload";
import { signedAssetUrl as gedSign } from "@/lib/ged/formPayload";

type Bank = "ssat" | "psat" | "sat" | "shsat" | "ged";

const BANK_CFG: Record<
  Bank,
  {
    attempts: string;
    resources: string;
    sign: typeof ssatSign;
  }
> = {
  ssat: { attempts: "ssat_attempts", resources: "ssat_resources", sign: ssatSign },
  psat: { attempts: "psat_attempts", resources: "psat_resources", sign: psatSign },
  sat: { attempts: "sat_attempts", resources: "sat_resources", sign: satSign },
  shsat: { attempts: "shsat_attempts", resources: "shsat_resources", sign: shsatSign },
  ged: { attempts: "ged_attempts", resources: "ged_resources", sign: gedSign },
};

/**
 * Re-sign private bank figure URLs mid-session (expired tokens, long pauses).
 * POST { bank, attemptId, resourceIds?: string[] }
 */
export async function POST(req: NextRequest) {
  try {
    const { user, error: authError } = await requireUser(req);
    if (!user) {
      return NextResponse.json({ error: authError || "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const bank = String(body?.bank || "").toLowerCase() as Bank;
    const attemptId = body?.attemptId as string | undefined;
    const resourceIds = Array.isArray(body?.resourceIds)
      ? (body.resourceIds as string[]).filter(Boolean).slice(0, 400)
      : null;

    const cfg = BANK_CFG[bank];
    if (!cfg || !attemptId) {
      return NextResponse.json(
        { error: "bank and attemptId required" },
        { status: 400 }
      );
    }

    const admin = getSupabaseAdmin();
    const { data: attempt } = await admin
      .from(cfg.attempts)
      .select("id, user_id, form_id, status")
      .eq("id", attemptId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (!attempt?.form_id) {
      return NextResponse.json({ error: "Attempt not found" }, { status: 404 });
    }

    let ids = resourceIds;
    if (!ids?.length) {
      const { data: items } = await admin
        .from(`${bank}_assessment_form_items`)
        .select("question_id, version")
        .eq("form_id", attempt.form_id);
      const qids = Array.from(new Set((items ?? []).map((i) => i.question_id)));
      if (!qids.length) {
        return NextResponse.json({ urls: {} });
      }
      const { data: links } = await admin
        .from(`${bank}_question_resource_links`)
        .select("resource_id")
        .in("question_id", qids);
      ids = Array.from(new Set((links ?? []).map((l) => l.resource_id)));
    }

    if (!ids.length) {
      return NextResponse.json({ urls: {} });
    }

    const { data: resources } = await admin
      .from(cfg.resources)
      .select("resource_id, asset_path, type")
      .in("resource_id", ids);

    const urls: Record<string, string> = {};
    for (const r of resources ?? []) {
      if (r.type === "passage") continue;
      const signed = await cfg.sign(
        admin,
        r.asset_path,
        BANK_ASSET_TTL_LIVE_SECONDS
      );
      if (signed) urls[r.resource_id] = signed;
    }

    return NextResponse.json({ urls });
  } catch (e: any) {
    console.error("POST /api/bank/refresh-assets", e);
    return NextResponse.json(
      { error: e?.message || "Failed to refresh assets" },
      { status: 500 }
    );
  }
}
