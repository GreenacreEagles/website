import type { APIRoute } from "astro";
import { z } from "zod";
import { redirectWithMessage, uuidSchema } from "@lib/forms";
import { requirePermission } from "@lib/auth/guards";
import { writeAdminAudit } from "@lib/audit";

export const prerender = false;

const schema = z.object({
  user_id: uuidSchema,
  account_status: z.enum(["active", "suspended"]),
  reason: z.string().trim().min(10).max(1000),
  return_to: z.string().optional()
});

export const POST: APIRoute = async (context) => {
  const session = await requirePermission(context, ["users.manage", "*"]);
  if (!session) return context.redirect("/login/", 303);

  const formData = await context.request.formData();
  const parsed = schema.safeParse(Object.fromEntries(formData));
  const fallback = parsed.success && parsed.data.return_to ? parsed.data.return_to : "/admin/users/";
  if (!parsed.success) {
    return context.redirect(redirectWithMessage(fallback, "error", parsed.error.issues[0]?.message ?? "Check the account update."), 303);
  }

  if (parsed.data.user_id === session.user.id) {
    return context.redirect(redirectWithMessage(fallback, "error", "You cannot change your own account status."), 303);
  }

  const { data: before, error: readError } = await session.supabase
    .from("profiles")
    .select("id,account_status,full_name")
    .eq("id", parsed.data.user_id)
    .maybeSingle();
  if (readError || !before) {
    return context.redirect(redirectWithMessage(fallback, "error", "Administrator account not found."), 303);
  }

  const { error } = await session.supabase
    .from("profiles")
    .update({ account_status: parsed.data.account_status })
    .eq("id", parsed.data.user_id);
  if (error) {
    return context.redirect(redirectWithMessage(fallback, "error", "Account status could not be updated."), 303);
  }

  await writeAdminAudit(context, {
    actor_id: session.user.id,
    action: "admin_account.status_updated",
    entity_type: "profiles",
    entity_id: parsed.data.user_id,
    before_state: before,
    after_state: { ...before, account_status: parsed.data.account_status },
    reason: parsed.data.reason
  });

  return context.redirect(
    redirectWithMessage(
      fallback,
      "success",
      parsed.data.account_status === "active" ? "Account activated." : "Account deactivated."
    ),
    303
  );
};
