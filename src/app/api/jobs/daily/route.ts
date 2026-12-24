import { runDailyJob } from "@/lib/jobs";

export async function POST() {
  return Response.json({ ran: await runDailyJob() });
}
