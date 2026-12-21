import type { APIRoute } from "astro";
import { z } from "zod";
import { auPhoneSchema, redirectWithMessage } from "@lib/forms";
import { requireWebsiteModule } from "@lib/auth/guards";
import { createSupabaseServerClient, createSupabaseServiceClient } from "@lib/supabase/server";
import { getConfiguredSiteOrigin } from "@lib/site-url";
import { clientIp, consumeRateLimit, rateLimitKey, rateLimitRedirect } from "@lib/security/rate-limit";

export const prerender = false;

const schema = z.object({
  full_name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(200),
  mobile: auPhoneSchema.optional().default("")
});

export const POST: APIRoute = async (context) => {
  const session = await requireWebsiteModule(context, "users");
  if (!session) return context.redirect("/login/", 303);

  const redirect = (type: "success" | "error", message: string, path = "/admin/users/") =>
    context.redirect(redirectWithMessage(path, type, message), 303);

  const limit = await consumeRateLimit({
    supabase: session.supabase,
    limitClass: "generic",
    key: rateLimitKey([session.user.id, clientIp(context.request)])
  });
  if (!limit.allowed) return context.redirect(rateLimitRedirect("/admin/users/", limit), 303);

  const parsed = schema.safeParse(Object.fromEntries(await context.request.formData()));
  if (!parsed.success) return redirect("error", parsed.error.issues[0]?.message ?? "Check the new user details.");

  let service;
  try {
    service = createSupabaseServiceClient(context) as any;
  } catch {
    return redirect("error", "User creation is not configured on this server.");
  }

  const email = parsed.data.email.toLowerCase();
  const password = `${crypto.randomUUID()}Aa1!`;
  const { data, error } = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: parsed.data.full_name }
  });

  if (error || !data.user) {
    const exists = /already|registered|exists/i.test(error?.message ?? "");
    return redirect("error", exists ? "That email address already has an account." : "The user could not be created.");
  }

  const { error: profileError } = await service
    .from("profiles")
    .update({
      full_name: parsed.data.full_name,
      email,
      mobile: parsed.data.mobile || null
    })
    .eq("id", data.user.id);

  if (profileError) {
    return redirect("error", "The account was created, but the profile details could not be saved.", `/admin/users/${data.user.id}/`);
  }

  const { error: resetError } = await createSupabaseServerClient(context).auth.resetPasswordForEmail(email, {
    redirectTo: `${getConfiguredSiteOrigin(context)}/auth/confirm`
  });

  return redirect(
    "success",
    resetError
      ? "User created. Ask them to use Forgot password on the sign-in page."
      : "User created. A password setup email has been sent.",
    `/admin/users/${data.user.id}/`
  );
};
