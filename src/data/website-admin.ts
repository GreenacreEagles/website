import { hasAnyPermission } from "../lib/auth/permissions";

export const websiteSections = [
  { label: "News", href: "/admin/news/", description: "Publish articles and club updates.", permissions: ["content.manage"] },
  { label: "Events", href: "/admin/events/", description: "Manage calendar listings and event tickets.", permissions: ["events.manage"] },
  { label: "Gallery", href: "/admin/gallery/", description: "Organise photo albums from around the club.", permissions: ["content.manage"] },
  { label: "Social Hub", href: "/admin/highlights/", description: "Choose posts and profiles for the homepage.", permissions: ["social_profiles.view", "social_profiles.manage", "social_posts.view", "social_posts.manage"] },
  { label: "Sponsors", href: "/admin/sponsors/", description: "Update sponsor logos, links and display order.", permissions: ["sponsors.view", "sponsors.manage"] }
];

export const eventTicketPermissions = ["events.manage", "events.orders.read", "events.tickets.scan", "events.tickets.redeem"];

export function sectionsFor(session: { permissions: Set<string>; isChildAccount: boolean }) {
  if (session.isChildAccount) return [];
  return websiteSections.flatMap(section => {
    if (hasAnyPermission(session.permissions, section.permissions)) return [section];
    if (section.href === "/admin/events/" && hasAnyPermission(session.permissions, eventTicketPermissions)) {
      return [{ ...section, href: "/admin/event-tickets/", description: "Manage event tickets and attendance." }];
    }
    return [];
  });
}

export function isWebsiteAdminPage(pathname: string) {
  const path = pathname.replace(/\/?$/, "/");
  return path === "/admin/" || path === "/admin/event-tickets/" ||
    websiteSections.some(section => section.href === path) || /^\/admin\/events\/[^/]+\/$/.test(path);
}
