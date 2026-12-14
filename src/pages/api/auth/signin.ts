import type { APIRoute } from "astro";
import { createSupabaseServerClient, createSupabaseServiceClient } from "@lib/supabase/server";
import { redirectWithMessage, safeAuthReturnPath } from "@lib/forms";
import { runSignInFlow } from "@lib/auth/signin-flow";
import { verifyTurnstile } from "@lib/security/turnstile";
import { clientIp, consumeRateLimit, rateLimitKey, rateLimitRedirect } from "@lib/security/rate-limit";

export const prerender = false;

const loginRedirect = (context: Parameters<APIRoute>[0], type: "success" | "error", message: string) =>
  context.redirect(redirectWithMessage("/login/", type, message), 303);

const rateLimitSupabase = (context: Parameters<APIRoute>[0]) => {
  try {
    return createSupabaseServiceClient(context);
  } catch {
    return null;
  }
};

export const GET: APIRoute = async (context) => context.redirect("/login/", 303);

export const POST: APIRoute = async (context) => {
  const correlationId = crypto.randomUUID();
  let retryPath = "/login/";
  try {
    let formData: FormData;
    try {
      formData = await context.request.formData();
    } catch (cause) {
      console.error("Sign-in form parsing failed", { cause, correlationId });
      return loginRedirect(context, "error", "The sign-in form could not be read. Please try again.");
    }

    const returnTo = safeAuthReturnPath(formData.get("returnTo"), "/admin/");
    retryPath = "/login/?returnTo=" + encodeURIComponent(returnTo);
    const normalizedIdentifier = String(formData.get("email") ?? "").trim().toLowerCase();
    const rateLimit = await consumeRateLimit({
      supabase: rateLimitSupabase(context),
      limitClass: "auth",
      key: rateLimitKey([normalizedIdentifier, clientIp(context.request)])
    });
    if (!rateLimit.allowed) {
      return context.redirect(rateLimitRedirect(retryPath, rateLimit), 303);
    }

    const outcome = await runSignInFlow(formData, {
      verify: () => verifyTurnstile(context, formData, "signin"),
      signIn: async (credentials) => {
        const supabase = createSupabaseServerClient(context);
        const { error } = await supabase.auth.signInWithPassword(credentials);
        return { success: !error };
      }
    });

    return outcome.success
      ? context.redirect(outcome.location, outcome.status)
      : context.redirect(redirectWithMessage(retryPath, "error", outcome.error), 303);
  } catch (cause) {
    console.error("Unexpected sign-in failure", { cause, correlationId });
    return loginRedirect(context, "error", `Sign in is temporarily unavailable. Reference ${correlationId}.`);
  }
};