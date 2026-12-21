import { hasAnyPermission } from "./auth/permissions";

export const WEBSITE_MODULE_KEYS = ["news", "events", "gallery", "sponsors", "social", "settings", "users"] as const;
export type WebsiteModuleKey = (typeof WEBSITE_MODULE_KEYS)[number];

export const WEBSITE_MODULES = [
  {
    key: "settings" as const,
    label: "Website Settings",
    description: "Club information, contact details and registration links.",
    href: "/admin/site/",
    permission: "website.settings"
  },
  {
    key: "news" as const,
    label: "News",
    description: "Publish articles and club updates.",
    href: "/admin/news/",
    permission: "website.news"
  },
  {
    key: "events" as const,
    label: "Upcoming Events",
    description: "Manage calendar listings and event tickets.",
    href: "/admin/events/",
    permission: "website.events"
  },
  {
    key: "gallery" as const,
    label: "Gallery",
    description: "Organise photo albums from around the club.",
    href: "/admin/gallery/",
    permission: "website.gallery"
  },
  {
    key: "social" as const,
    label: "Social Media",
    description: "Choose posts and profiles for the homepage.",
    href: "/admin/highlights/",
    permission: "website.social"
  },
  {
    key: "sponsors" as const,
    label: "Sponsors",
    description: "Update sponsor logos, links and display order.",
    href: "/admin/sponsors/",
    permission: "website.sponsors"
  }
];

export const USER_MANAGEMENT_MODULE = {
  key: "users" as const,
  label: "User Management",
  description: "Manage website administrators and module access.",
  href: "/admin/users/",
  permission: "website.users"
};

export const ADMINISTRATORS_SECTION = {
  key: "administrators",
  label: "Users",
  description: "Manage website administrators and module access.",
  href: "/admin/users/",
  permissions: ["*", "website.users", "users.manage", "users.read", "roles.assign", "roles.manage"] as const
} as const;

export const eventTicketPermissions = ["website.events", "events.manage", "events.orders.read", "events.tickets.scan", "events.tickets.redeem"] as const;

export type WebsiteAdminSection = {
  label: string;
  href: string;
  description: string;
  permissions: string[];
};

export function isFullWebsiteAdmin(session: { permissions: Set<string>; roleAssignments?: Array<{ role?: { key?: string } | null }> }) {
  return session.permissions.has("*")
    || Boolean(session.roleAssignments?.some((assignment) => ["club_admin", "club_administrator", "super_administrator"].includes(assignment.role?.key ?? "")));
}

export function hasWebsiteModule(session: { permissions: Set<string>; isChildAccount?: boolean; roleAssignments?: Array<{ role?: { key?: string } | null }> }, moduleKey: WebsiteModuleKey) {
  if (session.isChildAccount) return false;
  if (isFullWebsiteAdmin(session)) return true;
  const permission = moduleKey === "users" ? USER_MANAGEMENT_MODULE.permission : WEBSITE_MODULES.find((module) => module.key === moduleKey)?.permission;
  if (permission && session.permissions.has(permission)) return true;
  const hasAnyModuleGrant = WEBSITE_MODULE_KEYS.some((key) => session.permissions.has(`website.${key}`));
  return !hasAnyModuleGrant && moduleKey !== "users" && (session.permissions.has("website.admin") || Boolean(session.roleAssignments?.some((assignment) => assignment.role?.key === "website_admin")));
}

export function modulesFor(session: { permissions: Set<string>; isChildAccount: boolean; roleAssignments?: Array<{ role?: { key?: string } | null }> }): WebsiteAdminSection[] {
  if (session.isChildAccount) return [];
  return WEBSITE_MODULES.filter((module) => hasWebsiteModule(session, module.key)).map((module) => ({
    label: module.label,
    href: module.href,
    description: module.description,
    permissions: [module.permission, "website.admin"]
  }));
}

export function canManageAdministrators(session: { permissions: Set<string>; isChildAccount: boolean; roleAssignments?: Array<{ role?: { key?: string } | null }> }) {
  if (session.isChildAccount) return false;
  return isFullWebsiteAdmin(session) || hasWebsiteModule(session, "users");
}

export function sectionsFor(session: { permissions: Set<string>; isChildAccount: boolean; roleAssignments?: Array<{ role?: { key?: string } | null }> }): WebsiteAdminSection[] {
  const sections = modulesFor(session);
  if (canManageAdministrators(session)) {
    sections.push({
      label: ADMINISTRATORS_SECTION.label,
      href: ADMINISTRATORS_SECTION.href,
      description: ADMINISTRATORS_SECTION.description,
      permissions: [...ADMINISTRATORS_SECTION.permissions]
    });
  }
  return sections;
}

const ADMIN_NAV_LABELS: Record<string, string> = {
  "/admin/": "Overview",
  "/admin/site/": "Settings",
  "/admin/news/": "News",
  "/admin/events/": "Events",
  "/admin/gallery/": "Gallery",
  "/admin/highlights/": "Social",
  "/admin/sponsors/": "Sponsors",
  "/admin/users/": "Users",
  "/admin/profile/": "Profile"
};

export function adminNavFor(session: { permissions: Set<string>; isChildAccount: boolean; roleAssignments?: Array<{ role?: { key?: string } | null }> }) {
  return [
    { label: "Overview", href: "/admin/" },
    ...sectionsFor(session).map((section) => ({
      label: ADMIN_NAV_LABELS[section.href] ?? section.label,
      href: section.href
    })),
    { label: "Profile", href: "/admin/profile/" }
  ];
}

export function summariseModuleAccess(roleKey: string | null | undefined, modules: string[] | null | undefined) {
  const keys = modules ?? [];
  if (!roleKey && keys.length === 0) return "—";
  if (["club_admin", "super_administrator"].includes(roleKey ?? "") || keys.length === WEBSITE_MODULE_KEYS.length) {
    return "All modules";
  }
  if (keys.length === 0) return "No modules";
  const labels = keys.map((key) => MODULE_LABELS[key as WebsiteModuleKey] ?? key);
  if (labels.length <= 2) return labels.join(", ");
  return `${labels.slice(0, 2).join(", ")} +${labels.length - 2}`;
}

export function isWebsiteAdminPage(pathname: string) {
  const path = pathname.replace(/\/?$/, "/");
  if (path === "/admin/" || path === "/admin/profile/" || path === "/admin/event-tickets/" || path === "/admin/site/" || path === "/admin/users/") return true;
  if (/^\/admin\/users\/[^/]+\/$/.test(path)) return true;
  if (/^\/admin\/events\/[^/]+\/$/.test(path)) return true;
  return WEBSITE_MODULES.some((module) => module.href === path);
}

export const MODULE_LABELS: Record<WebsiteModuleKey, string> = {
  news: "News",
  events: "Upcoming Events",
  gallery: "Gallery",
  sponsors: "Sponsors",
  social: "Social Media",
  settings: "Website Settings",
  users: "User Management"
};
