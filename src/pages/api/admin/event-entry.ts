import type { APIRoute } from "astro";
import { z } from "zod";
import { requirePermission } from "@lib/auth/guards";
import { redirectWithMessage } from "@lib/forms";
import { writeAdminAudit } from "@lib/audit";
import { deleteR2Object, getPublicMediaBucket } from "@lib/media";

export const prerender = false;

const nullable = (max: number) => z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(max).nullable());
const optionalDate = z.preprocess((v) => (v === "" ? null : v), z.string().nullable());
const optionalInteger = z.preprocess((v) => (v === "" ? null : Number(v)), z.number().int().positive().nullable());
const slugify = (value: string) =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);

const schema = z
  .object({
    title: z.string().trim().min(2).max(160),
    slug: nullable(120),
    description: nullable(800),
    venue: nullable(240),
    starts_at: z.string().min(1),
    ends_at: optionalDate,
    registration_opens_at: optionalDate,
    registration_closes_at: optionalDate,
    capacity: optionalInteger,
    price: z.coerce.number().min(0).max(100000),
    visibility: z.enum(["public", "members", "private"]),
    status: z.enum(["active", "inactive", "cancelled", "completed"])
  })
  .superRefine((data, ctx) => {
    if (data.ends_at && new Date(data.ends_at) < new Date(data.starts_at)) {
      ctx.addIssue({ code: "custom", path: ["ends_at"], message: "The event end must be after its start." });
    }
    if (
      data.registration_opens_at &&
      data.registration_closes_at &&
      new Date(data.registration_closes_at) < new Date(data.registration_opens_at)
    ) {
      ctx.addIssue({ code: "custom", path: ["registration_closes_at"], message: "Registration closing must be after opening." });
    }
  });

export const POST: APIRoute = async (context) => {
  const session = await requirePermission(context, ["events.manage"]);
  if (!session) return context.redirect("/login/", 303);

  let formData: FormData;
  try {
    formData = await context.request.formData();
  } catch {
    return context.redirect(redirectWithMessage("/admin/events/", "error", "The event form could not be read."), 303);
  }

  const form = Object.fromEntries(formData);
  const id = z.string().uuid().safeParse(form.id);

  if (form.intent === "delete") {
    if (!id.success) return context.redirect(redirectWithMessage("/admin/events/", "error", "Invalid event."), 303);
    const { data: current } = await (session.supabase as any)
      .from("club_events")
      .select("id,title,image_object_key")
      .eq("id", id.data)
      .maybeSingle();
    const { error } = await (session.supabase as any).from("club_events").delete().eq("id", id.data);
    if (error) {
      const message =
        error.code === "23503"
          ? "This event has ticket orders. Set it to Inactive or Cancelled instead of deleting it."
          : error.message || "Event could not be deleted.";
      return context.redirect(redirectWithMessage("/admin/events/", "error", message), 303);
    }
    if (current?.image_object_key) {
      await deleteR2Object(getPublicMediaBucket(context), current.image_object_key, "event image");
    }
    await writeAdminAudit(context, {
      actor_id: session.user.id,
      action: "club_event.deleted",
      entity_type: "club_events",
      entity_id: id.data,
      before_state: current
    });
    return context.redirect(redirectWithMessage("/admin/events/", "success", "Event deleted."), 303);
  }

  const parsed = schema.safeParse(form);
  if (!parsed.success) {
    return context.redirect(
      redirectWithMessage("/admin/events/", "error", parsed.error.issues[0]?.message ?? "Check the event."),
      303
    );
  }

  const { price, ...data } = parsed.data;
  const values = {
    ...data,
    slug: data.slug || slugify(data.title),
    price_cents: Math.round(price * 100)
  };

  const result = id.success
    ? await (session.supabase as any).from("club_events").update(values).eq("id", id.data).select("id").maybeSingle()
    : await (session.supabase as any).from("club_events").insert(values).select("id").maybeSingle();

  if (result.error) {
    const message = result.error.code === "23505" ? "That event slug is already in use." : result.error.message;
    return context.redirect(redirectWithMessage("/admin/events/", "error", message ?? "Event could not be saved."), 303);
  }
  if (id.success && !result.data) {
    return context.redirect(redirectWithMessage("/admin/events/", "error", "Event not found."), 303);
  }

  return context.redirect(redirectWithMessage("/admin/events/", "success", "Event saved."), 303);
};
