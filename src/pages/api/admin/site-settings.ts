import type { APIRoute } from "astro";
import { z } from "zod";
import { requirePermission } from "@lib/auth/guards";
import { redirectWithMessage } from "@lib/forms";
import { writeAdminAudit } from "@lib/audit";

export const prerender = false;

const back = "/admin/site/";

const httpsUrl = z.string().trim().url().refine((value) => {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}, "Use an HTTPS URL.");

const schema = z.object({
  contact_email: z.string().trim().email().max(200),
  home_ground: z.string().trim().min(2).max(160),
  location: z.string().trim().min(2).max(160),
  association: z.string().trim().min(2).max(200),
  tagline: z.string().trim().min(2).max(240),
  description: z.string().trim().min(2).max(600),
  registration_url: httpsUrl.max(800),
  expression_of_interest_url: z.preprocess(
    (value) => (String(value ?? "").trim() === "" ? null : value),
    httpsUrl.max(800).nullable()
  ),
  about_summary: z.string().trim().min(2).max(2000),
  join_summary: z.string().trim().min(2).max(2000),
  contact_summary: z.string().trim().min(2).max(2000),
  social_instagram: z.preprocess((value) => (String(value ?? "").trim() === "" ? null : value), httpsUrl.max(800).nullable()),
  social_facebook: z.preprocess((value) => (String(value ?? "").trim() === "" ? null : value), httpsUrl.max(800).nullable()),
  social_tiktok: z.preprocess((value) => (String(value ?? "").trim() === "" ? null : value), httpsUrl.max(800).nullable())
});

export const GET: APIRoute = (context) => context.redirect(back, 303);

export const POST: APIRoute = async (context) => {
  const redirect = (type: "success" | "error", message: string) =>
    context.redirect(redirectWithMessage(back, type, message), 303);

  const session = await requirePermission(context, ["website_settings.manage"]);
  if (!session) return context.redirect("/login/", 303);

  let form: FormData;
  try {
    form = await context.request.formData();
  } catch {
    return redirect("error", "The form could not be read. Please try again.");
  }

  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return redirect("error", parsed.error.issues[0]?.message ?? "Check the club details.");

  const socials = [
    parsed.data.social_instagram ? { label: "Instagram", href: parsed.data.social_instagram, platform: "Instagram" } : null,
    parsed.data.social_facebook ? { label: "Facebook", href: parsed.data.social_facebook, platform: "Facebook" } : null,
    parsed.data.social_tiktok ? { label: "TikTok", href: parsed.data.social_tiktok, platform: "TikTok" } : null
  ].filter(Boolean);

  const record = {
    id: 1,
    contact_email: parsed.data.contact_email,
    home_ground: parsed.data.home_ground,
    location: parsed.data.location,
    association: parsed.data.association,
    tagline: parsed.data.tagline,
    description: parsed.data.description,
    registration_url: parsed.data.registration_url,
    expression_of_interest_url: parsed.data.expression_of_interest_url,
    about_summary: parsed.data.about_summary,
    join_summary: parsed.data.join_summary,
    contact_summary: parsed.data.contact_summary,
    socials,
    updated_at: new Date().toISOString(),
    updated_by: session.user.id
  };

  const { data: before } = await (session.supabase as any).from("club_website_settings").select("*").eq("id", 1).maybeSingle();
  const { error } = await (session.supabase as any).from("club_website_settings").upsert(record, { onConflict: "id" });
  if (error) {
    console.error("site settings save failed", { code: error.code, message: error.message });
    return redirect("error", "Club information could not be saved.");
  }

  await writeAdminAudit(context, {
    actor_id: session.user.id,
    action: "website_settings.updated",
    entity_type: "club_website_settings",
    entity_id: "1",
    before_state: before ?? null,
    after_state: record
  });

  return redirect("success", "Club information saved.");
};
