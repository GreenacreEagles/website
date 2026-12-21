import type { APIRoute } from "astro";
import { redirectWithMessage } from "@lib/forms";
import { requireWebsiteAdmin } from "@lib/auth/guards";
import { validateRecoveryPasswords } from "@lib/auth/password-recovery";

export const prerender = false;

export const POST: APIRoute = async (context) => {
  const session = await requireWebsiteAdmin(context);
  if (!session) return context.redirect("/login/", 303);
  const redirect = (type: "success" | "error", message: string) =>
    context.redirect(redirectWithMessage("/admin/profile/", type, message), 303);

  const form = Object.fromEntries(await context.request.formData());
  const currentPassword = String(form.current_password ?? "");
  if (!currentPassword) return redirect("error", "Enter your current password.");
  const parsed = validateRecoveryPasswords(form);
  if (!parsed.success) return redirect("error", parsed.error.issues[0]?.message ?? "Use a password of at least 8 characters.");

  const email = session.user.email;
  if (!email) return redirect("error", "This account does not have an email address for password changes.");

  const { error: signInError } = await session.supabase.auth.signInWithPassword({ email, password: currentPassword });
  if (signInError) return redirect("error", "Current password is incorrect.");

  const { error } = await session.supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return redirect("error", "Password could not be updated.");
  return redirect("success", "Password updated.");
};
