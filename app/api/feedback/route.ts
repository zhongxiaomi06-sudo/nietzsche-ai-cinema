import { getPool } from "@/lib/db";
import { displayFeedback, isChapter, validScore } from "@/lib/input";
import { boundedJSON, failure } from "@/lib/request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const pool = getPool();
    if (!pool) return failure("disabled", 503);
    const { rows } = await pool.query(
      "SELECT role, score, text, chapter, EXTRACT(EPOCH FROM created_at) * 1000 AS _t FROM feedback ORDER BY created_at DESC NULLS LAST LIMIT 12",
    );
    return Response.json(displayFeedback(rows));
  } catch {
    return failure("db", 500);
  }
}

export async function POST(request: Request) {
  let data;
  try {
    data = await boundedJSON(request, 4096);
  } catch (e) {
    return failure("invalid", e instanceof RangeError ? 413 : 400);
  }
  if (!data || typeof data.text !== "string" || !data.text.trim() || data.text.length > 500
    || !validScore(data.score) || !isChapter(data.chapter)
    || (data.role !== undefined && (typeof data.role !== "string" || data.role.length > 60))) {
    return failure("invalid", 400);
  }
  try {
    const pool = getPool();
    if (!pool) return failure("disabled", 503);
    await pool.query("INSERT INTO feedback (role, score, text, chapter) VALUES ($1, $2, $3, $4)", [
      data.role?.trim() || "读者", data.score, data.text.trim(), data.chapter,
    ]);
    return Response.json({ ok: true });
  } catch {
    return failure("db", 500);
  }
}
