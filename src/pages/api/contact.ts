import type { APIRoute } from "astro";
import { contactConfig } from "@lib/contact-server";
import { enquirySchema, sendEnquiry } from "@lib/contact-email";
import { sendError } from "@lib/enquiry";
import { verifyTurnstile } from "@lib/security/turnstile";
import { clientIp, consumeRateLimit, rateLimitResponse } from "@lib/security/rate-limit";
import { createSupabaseServiceClient } from "@lib/supabase/server";

export const prerender = false;

export const POST: APIRoute = async context => {
  const fail = (status: number, error = sendError) => Response.json({ error }, { status });
  const request = context.request;
  if (Number(request.headers.get("content-length")) > 32768) return fail(413);
  const form = await request.formData().catch(() => null);
  if (!form) return fail(400);
  const result = enquirySchema.safeParse(Object.fromEntries(form));
  if (!result.success) {
    const issue = result.error.issues[0];
    return fail(400, issue.path[0] === "request_id" ? sendError : issue.message);
  }
  const config = contactConfig();
  if (!config) return fail(503);
  try {
    const check = await verifyTurnstile(context, form, "contact");
    if (!check.success) return fail(403, "Please complete the verification and try again.");
    let supabase = null;
    try {
      supabase = createSupabaseServiceClient(context);
    } catch {
      // The limiter can also run locally without a service key.
    }
    const limit = await consumeRateLimit({ supabase, limitClass: "contact", key: clientIp(request) });
    if (!limit.allowed) return rateLimitResponse(limit, "Too many enquiries. Please try again later or email us directly.");

    const accepted = await sendEnquiry(config, result.data, fetch);
    return accepted ? Response.json({ sent: true }) : fail(502);
  } catch {
    return fail(502);
  }
};
