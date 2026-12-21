import type { APIRoute } from "astro";
import { z } from "zod";
import { redirectWithMessage, uuidSchema } from "@lib/forms";
import { requireWebsiteModule } from "@lib/auth/guards";
import { WEBSITE_MODULE_KEYS } from "@lib/website-modules";

export const prerender = false;

const schema = z.object({
  user_id: uuidSchema,
  reason: z.string().trim().min(10).max(1000),
  return_to: z.string().optional()
});

export const POST: APIRoute = async (context) => {
  const session = await requireWebsiteModule(context, "users");
  if (!session) return context.redirect("/login/", 303);

  const formData = await context.request.formData();
  const parsed = schema.safeParse(Object.fromEntries(formData));
  const fallback = parsed.success && parsed.data.return_to ? parsed.data.return_to : "/admin/users/";
  if (!parsed.success) {
    return context.redirect(redirectWithMessage(fallback, "error", parsed.error.issues[0]?.message ?? "Check the access details."), 303);
  }

  const moduleKeys = [...new Set(formData.getAll("module_keys").map(String))].filter((key) =>
    (WEBSITE_MODULE_KEYS as readonly string[]).includes(key)
  );
  const grantWebsiteAdmin = formData.get("website_admin") === "1";

  const { error } = await (session.supabase as any).rpc("set_website_admin_access", {
    target_user_id: parsed.data.user_id,
    grant_website_admin: grantWebsiteAdmin,
    module_keys: grantWebsiteAdmin ? moduleKeys : [],
    assignment_reason: parsed.data.reason
  });
  if (error) {
    return context.redirect(redirectWithMessage(fallback, "error", error.message || "Access could not be updated."), 303);
  }
  return context.redirect(redirectWithMessage(fallback, "success", "Access saved."), 303);
};
