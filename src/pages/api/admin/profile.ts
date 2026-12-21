import type { APIRoute } from "astro";
import { z } from "zod";
import { auPhoneSchema, redirectWithMessage } from "@lib/forms";
import { requireWebsiteAdmin } from "@lib/auth/guards";

export const prerender = false;

const schema = z.object({
  full_name: z.string().trim().min(2).max(120),
  preferred_name: z.string().trim().max(80).optional(),
  mobile: auPhoneSchema,
  email: z.string().trim().email().max(200)
});

export const POST: APIRoute = async (context) => {
  const session = await requireWebsiteAdmin(context);
  if (!session) return context.redirect("/login/", 303);
  const redirect = (type: "success" | "error", message: string) =>
    context.redirect(redirectWithMessage("/admin/profile/", type, message), 303);

  const parsed = schema.safeParse(Object.fromEntries(await context.request.formData()));
  if (!parsed.success) return redirect("error", parsed.error.issues[0]?.message ?? "Check your details.");

  const { error } = await session.supabase
    .from("profiles")
    .update({
      full_name: parsed.data.full_name,
      preferred_name: parsed.data.preferred_name || null,
      mobile: parsed.data.mobile || null,
      email: parsed.data.email
    })
    .eq("id", session.user.id);
  if (error) return redirect("error", "Your profile could not be saved.");

  if (parsed.data.email !== (session.user.email ?? "").toLowerCase()) {
    const { error: emailError } = await session.supabase.auth.updateUser({ email: parsed.data.email });
    if (emailError) return redirect("error", "Your name and phone were saved, but the email address could not be updated.");
    return redirect("success", "Profile saved. Check your inbox if a confirmation email was sent for the new address.");
  }

  return redirect("success", "Profile saved.");
};
