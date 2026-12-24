import { apiRoute } from "@/lib/api";
import { nextReset, PLANS, usagePeriod } from "@/lib/plans";
import { getUsage } from "@/lib/workspaces";

export const GET = apiRoute(async ({ workspace }) => {
  const plan = PLANS[workspace.plan];
  const used = await getUsage(workspace);
  return {
    plan: plan.id, period: usagePeriod(), resets_at: nextReset(),
    messages: { used: used.messages, limit: plan.messages }, forms: { used: used.forms, limit: plan.forms },
  };
});
