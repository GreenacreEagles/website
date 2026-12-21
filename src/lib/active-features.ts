/**
 * Website-scope feature flags. Inactive modules stay in the codebase and database
 * but are blocked from public navigation, public routes, admin UI and admin APIs.
 */

export const ACTIVE_PUBLIC_PATHS = [
  "/",
  "/news",
  "/events",
  "/gallery",
  "/sponsors",
  "/social",
  "/about",
  "/join",
  "/volunteer",
  "/contact",
  "/login",
  "/forgot-password",
  "/sitemap.xml",
  "/robots.txt"
] as const;

/** Public brochure routes that belong to deferred operational modules. */
export const INACTIVE_PUBLIC_PREFIXES = [
  "/teams",
  "/merchandise",
  "/canteen",
  "/signup",
  "/weekly-highlights"
] as const;

/** Admin API prefixes that must stay unreachable while those modules are deferred. */
export const INACTIVE_ADMIN_API_PREFIXES = [
  "/api/admin/canteen-",
  "/api/admin/complete-canteen-order",
  "/api/admin/redeem-voucher",
  "/api/admin/reverse-voucher-redemption",
  "/api/admin/merchandise-",
  "/api/admin/create-team",
  "/api/admin/create-season",
  "/api/admin/team-",
  "/api/admin/player-",
  "/api/admin/family-player-action",
  "/api/admin/wallet-",
  "/api/admin/wwcc-",
  "/api/admin/match-report-review",
  "/api/admin/coaching-attachment",
  "/api/admin/create-record"
] as const;

/** Portal APIs outside the active event-ticket surface. */
export const INACTIVE_PORTAL_API_PREFIXES = [
  "/api/portal/canteen-",
  "/api/portal/merchandise-",
  "/api/portal/wallet-",
  "/api/portal/team-",
  "/api/portal/store-access",
  "/api/portal/profile",
  "/api/portal/password",
  "/api/portal/notification",
  "/api/portal/volunteer-request",
  "/api/portal/wwcc-submission",
  "/api/portal/match-report",
  "/api/merchandise/"
] as const;

export const ACTIVE_ADMIN_API_PREFIXES = [
  "/api/admin/content-entry",
  "/api/admin/event-",
  "/api/admin/redeem-event-ticket",
  "/api/admin/gallery",
  "/api/admin/sponsor",
  "/api/admin/social-hub",
  "/api/admin/reorder",
  "/api/admin/site-settings",
  "/api/admin/assign-role",
  "/api/admin/revoke-role",
  "/api/admin/assign-modules",
  "/api/admin/admin-account",
  "/api/admin/create-user",
  "/api/admin/profile",
  "/api/admin/profile-password",
  "/api/admin/profile-reset"
] as const;

export function isInactivePublicPath(pathname: string) {
  const path = pathname.replace(/\/+$/, "") || "/";
  return INACTIVE_PUBLIC_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

export function isInactiveAdminApi(pathname: string) {
  const path = pathname.replace(/\/+$/, "");
  if (ACTIVE_ADMIN_API_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`) || path.startsWith(prefix))) {
    return false;
  }
  return INACTIVE_ADMIN_API_PREFIXES.some((prefix) => path === prefix || path.startsWith(prefix));
}

export function isInactivePortalApi(pathname: string) {
  const path = pathname.replace(/\/+$/, "");
  if (path.startsWith("/api/portal/event-")) return false;
  return INACTIVE_PORTAL_API_PREFIXES.some((prefix) => path === prefix || path.startsWith(prefix));
}
