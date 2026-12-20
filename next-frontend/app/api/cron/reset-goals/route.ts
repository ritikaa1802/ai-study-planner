import { runDailyGoalReset } from "@/server/services/goalLifecycle.service";
import { verifyBearerSecret } from "../../_lib/security";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;

  if (!cronSecret) {
    console.error("Goal reset cron misconfigured: CRON_SECRET is not set");
    return Response.json({ error: "Server configuration error" }, { status: 500 });
  }

  const auth = request.headers.get("authorization");

  if (!verifyBearerSecret(auth, cronSecret)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await runDailyGoalReset();
    return Response.json({ success: true, result });
  } catch (error) {
    const errObj = error as { name?: string; code?: string } | null;
    console.error("Goal reset cron failed", {
      name: errObj?.name ?? "UnknownError",
      ...(errObj?.code ? { code: errObj.code } : {}),
    });
    return Response.json({ error: "Cron failed" }, { status: 500 });
  }
}