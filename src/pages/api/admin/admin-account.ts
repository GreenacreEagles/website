import type { APIRoute } from "astro";
import { z } from "zod";
import { redirectWithMessage, uuidSchema } from "@lib/forms";
import { requireWebsiteModule } from "@lib/auth/guards";

export const prerender = false;

const schema = z.object({
  user_id: uuidSchema,
  account_status: z.enum(["active", "suspended"]),
  reason: z.string().trim().min(10).max(1000),
  return_to: z.string().optional()
});

export const POST: APIRoute = async (context) => {
  const session = await requireWebsiteModule(context, "users");
  if (!session) return context.redirect("/login/", 303);

  const parsed = schema.safeParse(Object.fromEntries(await context.request.formData()));
  const fallback = parsed.success && parsed.data.return_to ? parsed.data.return_to : "/admin/users/";
  if (!parsed.success) {
    return context.redirect(redirectWithMessage(fallback, "error", parsed.error.issues[0]?.message ?? "Check the account update."), 303);
  }

  const { error } = await (session.supabase as any).rpc("set_website_account_status", {
    target_user_id: parsed.data.user_id,
    target_status: parsed.data.account_status,
    change_reason: parsed.data.reason
  });
  if (error) {
    return context.redirect(redirectWithMessage(fallback, "error", error.message || "Account status could not be updated."), 303);
  }

  return context.redirect(
    redirectWithMessage(
      fallback,
      "success",
      parsed.data.account_status === "active" ? "Account activated." : "Account deactivated."
    ),
    303
  );
};
