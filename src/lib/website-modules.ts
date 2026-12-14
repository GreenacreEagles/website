import { hasAnyPermission } from "./auth/permissions";

/** Active website CMS modules. Access to a module grants full manage rights for that module. */
export const WEBSITE_MODULES = [
  {
    key: "website",
    label: "Website Content",
    description: "Club information, contact details and registration links.",
    href: "/admin/site/",
    permissions: ["website_settings.manage", "*"] as const,
    roleKey: "module_website"
  },
  {
    key: "news",
    label: "News",
    description: "Publish articles and club updates.",
    href: "/admin/news/",
    permissions: ["content.manage", "*"] as const,
    roleKey: "module_news"
  },
  {
    key: "events",
    label: "Events",
    description: "Manage calendar listings and event tickets.",
    href: "/admin/events/",
    permissions: ["events.manage", "*"] as const,
    roleKey: "module_events"
  },
  {
    key: "gallery",
    label: "Gallery",
    description: "Organise photo albums from around the club.",
    href: "/admin/gallery/",
    permissions: ["gallery.manage", "*"] as const,
    roleKey: "module_gallery"
  },
  {
    key: "social",
    label: "Social Media",
    description: "Choose posts and profiles for the homepage.",
    href: "/admin/highlights/",
    permissions: ["social_profiles.manage", "social_posts.manage", "social_profiles.view", "social_posts.view", "*"] as const,
    roleKey: "module_social"
  },
  {
    key: "sponsors",
    label: "Sponsors",
    description: "Update sponsor logos, links and display order.",
    href: "/admin/sponsors/",
    permissions: ["sponsors.manage", "sponsors.view", "*"] as const,
    roleKey: "module_sponsors"
  }
] as const;

export type WebsiteModuleKey = (typeof WEBSITE_MODULES)[number]["key"];

export const ADMINISTRATORS_SECTION = {
  key: "administrators",
  label: "Administrators",
  description: "Create admin accounts and assign module access.",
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
  const sections: WebsiteAdminSection[] = [];
  for (const module of WEBSITE_MODULES) {
    if (hasAnyPermission(session.permissions, module.permissions)) {
      sections.push({
        label: module.label,
        href: module.href,
        description: module.description,
        permissions: [...module.permissions]
      });
      continue;
    }
    if (module.key === "events" && hasAnyPermission(session.permissions, eventTicketPermissions)) {
      sections.push({
        label: module.label,
        href: "/admin/event-tickets/",
        description: "Manage event tickets and attendance.",
        permissions: [...eventTicketPermissions]
      });
    }
  }
  return sections;
}

export function canManageAdministrators(session: { permissions: Set<string>; isChildAccount: boolean }) {
  if (session.isChildAccount) return false;
  return hasAnyPermission(session.permissions, ADMINISTRATORS_SECTION.permissions);
}

export function sectionsFor(session: { permissions: Set<string>; isChildAccount: boolean }): WebsiteAdminSection[] {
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

export function isWebsiteAdminPage(pathname: string) {
  const path = pathname.replace(/\/?$/, "/");
  if (path === "/admin/" || path === "/admin/event-tickets/" || path === "/admin/site/" || path === "/admin/users/") return true;
  if (/^\/admin\/users\/[^/]+\/$/.test(path)) return true;
  if (/^\/admin\/events\/[^/]+\/$/.test(path)) return true;
  return WEBSITE_MODULES.some((module) => module.href === path);
}

/** Role keys used only for website module assignment (not operational portal roles). */
export const MODULE_ROLE_KEYS = WEBSITE_MODULES.map((module) => module.roleKey);
