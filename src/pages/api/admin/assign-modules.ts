import type { APIRoute } from "astro";
import { z } from "zod";
import { redirectWithMessage, uuidSchema } from "@lib/forms";
import { requirePermission } from "@lib/auth/guards";
const MODULE_ROLE_KEYS = ["website_admin"];

export const prerender = false;

const moduleKeys = ["website_admin"] as const;
const schema = z.object({
  user_id: uuidSchema,
  module_keys: z.array(z.enum(moduleKeys)).max(20),
  reason: z.string().trim().min(10).max(1000),
  return_to: z.string().optional()
});

export const POST: APIRoute = async (context) => {
  const session = await requirePermission(context, ["roles.assign", "roles.manage", "*"]);
  if (!session) return context.redirect("/login/", 303);

  const formData = await context.request.formData();
  const parsed = schema.safeParse({
    ...Object.fromEntries(formData),
    module_keys: [...new Set(formData.getAll("module_keys").map(String))]
  });
  const fallback = parsed.success && parsed.data.return_to ? parsed.data.return_to : "/admin/users/";
  if (!parsed.success) {
    return context.redirect(redirectWithMessage(fallback, "error", parsed.error.issues[0]?.message ?? "Check the module assignment."), 303);
  }

  const { data: roles, error: rolesError } = await session.supabase
    .from("roles")
    .select("id,key")
    .in("key", [...MODULE_ROLE_KEYS]);
  if (rolesError || !roles) {
    return context.redirect(redirectWithMessage(fallback, "error", "Module roles are unavailable. Apply the latest database migration."), 303);
  }

  const roleByKey = new Map(roles.map((role) => [role.key, role.id]));
  if (parsed.data.user_id === session.user.id || formData.get("access_form") !== "website") {
    return context.redirect(redirectWithMessage("/admin/users/", "error", "Choose another account from the website administrator form."), 303);
  }
  const desiredKeys = new Set<string>(parsed.data.module_keys);

  const { data: assignments, error: assignmentError } = await session.supabase
    .from("user_role_assignments")
    .select("id,status,roles(id,key)")
    .eq("user_id", parsed.data.user_id)
    .is("team_id", null)
    .is("season_id", null)
    .eq("status", "active");
  if (assignmentError) {
    return context.redirect(redirectWithMessage(fallback, "error", "Current module assignments could not be loaded."), 303);
  }

  const activeModuleAssignments = (assignments ?? []).filter((assignment: any) =>
    (MODULE_ROLE_KEYS as readonly string[]).includes(assignment.roles?.key)
  );

  for (const assignment of activeModuleAssignments) {
    const key = (assignment as any).roles?.key as string;
    if (desiredKeys.has(key)) {
      desiredKeys.delete(key);
      continue;
    }
    const { error } = await session.supabase.rpc("revoke_user_role", {
      target_assignment_id: assignment.id,
      revocation_reason: parsed.data.reason
    });
    if (error) return context.redirect(redirectWithMessage(fallback, "error", error.message), 303);
  }

  for (const roleKey of desiredKeys) {
    const roleId = roleByKey.get(roleKey);
    if (!roleId) return context.redirect(redirectWithMessage(fallback,"error","Website administrator role unavailable."),303);
    const { error } = await session.supabase.rpc("assign_user_role", {
      target_user_id: parsed.data.user_id,
      target_role_id: roleId,
      target_team_id: undefined,
      target_season_id: undefined,
      starts_at: undefined,
      ends_at: undefined,
      assignment_reason: parsed.data.reason
    });
    if (error) return context.redirect(redirectWithMessage(fallback, "error", error.message), 303);
  }

  return context.redirect(redirectWithMessage(fallback, "success", "Website access updated."), 303);
};
