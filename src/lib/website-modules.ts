import { hasAnyPermission } from "./auth/permissions";

/** Website content managed by a single administrator role. */
export const WEBSITE_MODULES = [
  {
    key: "website",
    label: "Website Content",
    description: "Club information, contact details and registration links.",
    href: "/admin/site/",
    permissions: ["website.admin"] as const
  },
  {
    key: "news",
    label: "News",
    description: "Publish articles and club updates.",
    href: "/admin/news/",
    permissions: ["website.admin"] as const
  },
  {
    key: "events",
    label: "Events",
    description: "Manage calendar listings and event tickets.",
    href: "/admin/events/",
    permissions: ["website.admin"] as const
  },
  {
    key: "gallery",
    label: "Gallery",
    description: "Organise photo albums from around the club.",
    href: "/admin/gallery/",
    permissions: ["website.admin"] as const
  },
  {
    key: "social",
    label: "Social Media",
    description: "Choose posts and profiles for the homepage.",
    href: "/admin/highlights/",
    permissions: ["website.admin"] as const
  },
  {
    key: "sponsors",
    label: "Sponsors",
    description: "Update sponsor logos, links and display order.",
    href: "/admin/sponsors/",
    permissions: ["website.admin"] as const
  }
] as const;

export type WebsiteModuleKey = (typeof WEBSITE_MODULES)[number]["key"];

export const ADMINISTRATORS_SECTION = {
  key: "administrators",
  label: "Administrators",
  description: "Manage administrator access.",
  href: "/admin/users/",
  permissions: ["*", "users.manage", "users.read", "roles.assign", "roles.manage"] as const
} as const;

export const eventTicketPermissions = ["events.manage", "events.orders.read", "events.tickets.scan", "events.tickets.redeem"] as const;

export type WebsiteAdminSection = {
  label: string;
  href: string;
  description: string;
  permissions: string[];
};

export function modulesFor(session: { permissions: Set<string>; isChildAccount: boolean }): WebsiteAdminSection[] {
  if (session.isChildAccount) return [];
  if (!session.permissions.has("website.admin")) return [];
  return WEBSITE_MODULES.map(({ label, href, description }) => ({
    label, href, description, permissions: ["website.admin"]
  }));
}

export function canManageAdministrators(session: { permissions: Set<string>; isChildAccount: boolean }) {
  if (session.isChildAccount) return false;
  return hasAnyPermission(session.permissions, ADMINISTRATORS_SECTION.permissions);
}

export function sectionsFor(session: { permissions: Set<string>; isChildAccount: boolean }): WebsiteAdminSection[] {
  const sections = modulesFor(session);
  if (sections.length && canManageAdministrators(session)) {
    sections.push({
      label: ADMINISTRATORS_SECTION.label,
      href: ADMINISTRATORS_SECTION.href,
      description: ADMINISTRATORS_SECTION.description,
      permissions: [...ADMINISTRATORS_SECTION.permissions]
    });
  }
  return sections;
}

export function isWebsiteAdminPage(pathname: string) {
  const path = pathname.replace(/\/?$/, "/");
  if (path === "/admin/" || path === "/admin/event-tickets/" || path === "/admin/site/" || path === "/admin/users/") return true;
  if (/^\/admin\/users\/[^/]+\/$/.test(path)) return true;
  if (/^\/admin\/events\/[^/]+\/$/.test(path)) return true;
  return WEBSITE_MODULES.some((module) => module.href === path);
}
