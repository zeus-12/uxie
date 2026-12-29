import { prisma } from "@/server/db";

// Supabase pauses a Free project after a week without enough database activity.
// Vercel Cron calls this four times a day (vercel.json) to read and write a little.
// Anyone else, like the Keep-alive check workflow, only reads when that last happened,
// so it needs no secret.

// Never prerender or cache: every call has to reach the database.
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    if (req.headers.has("x-vercel-cron-schedule")) {
      const lastRunAt = new Date();
      await prisma.document.count();
      await prisma.keepAlive.upsert({
        where: { id: 1 },
        create: { id: 1, lastRunAt },
        update: { lastRunAt },
      });
    }

    const row = await prisma.keepAlive.findUnique({ where: { id: 1 } });
    return Response.json({ lastRunAt: row?.lastRunAt ?? null });
  } catch (err) {
    console.error("[cron/keep-alive]", err);
    return Response.json({ error: "Keep-alive failed" }, { status: 503 });
  }
}
