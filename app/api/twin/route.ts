import { narrate } from "@/lib/narrator";

export const runtime = "nodejs";

export function POST(request: Request) {
  return narrate(request, false);
}
