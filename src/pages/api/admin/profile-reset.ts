import type { APIRoute } from "astro";
import { redirectWithMessage } from "@lib/forms";
import { requireWebsiteAdmin } from "@lib/auth/guards";
import { getConfiguredSiteOrigin } from "@lib/site-url";

export const prerender = false;

export const POST: APIRoute = async (context) => {
  const session = await requireWebsiteAdmin(context);
  if (!session) return context.redirect("/login/", 303);
  const redirect = (type: "success" | "error", message: string) =>
    context.redirect(redirectWithMessage("/admin/profile/", type, message), 303);

  const email = session.user.email;
  if (!email) return redirect("error", "This account does not have an email address.");

  const { error } = await session.supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${getConfiguredSiteOrigin(context)}/auth/confirm`
  });
  if (error) return redirect("error", "A reset email could not be sent.");
  return redirect("success", "If email delivery is available, a password reset link has been sent.");
};
