import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const migration = read("supabase/migrations/20260729080638_admin_operations_hardening.sql");

test("admin overview and navigation share the public website sections", () => {
  const modules = read("src/lib/website-modules.ts");
  const labels = [...modules.matchAll(/label: "([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(labels, ["Website Content", "News", "Events", "Gallery", "Social Media", "Sponsors", "Administrators"]);
  for (const view of ["src/pages/admin/index.astro", "src/layouts/PortalLayout.astro"]) {
    assert.match(read(view), /sectionsFor\(session\)/);
  }
  assert.match(modules, /session\.permissions\.has\("website\.admin"\)/);
  assert.match(read("src/data/website-admin.ts"), /sectionsFor/);
});

test("canteen remains in the codebase but is excluded from the active website admin scope", () => {
  const page = read("src/pages/admin/canteen.astro");
  const features = read("src/lib/active-features.ts");
  const middleware = read("src/middleware.ts");
  assert.match(page, /AdminSegmentedTabs/);
  assert.match(page, /section === "orders"/);
  assert.match(page, /section === "products"/);
  assert.match(features, /\/api\/admin\/canteen-/);
  assert.match(middleware, /isInactiveAdminApi/);
  assert.match(middleware, /isWebsiteAdminPage/);
  assert.match(migration, /status_type in \('payment','fulfilment'\)/);
});

test("event registrants are scoped to the authorised detail page", () => {
  const list = read("src/pages/admin/events.astro");
  const detail = read("src/pages/admin/events/[id].astro");
  assert.doesNotMatch(list, /from\("event_registrations"\)/);
  assert.match(detail, /requireWebsiteAdmin\(Astro\)/);
  assert.match(detail, /from\("event_registrations"\)/);
  assert.match(detail, /\.eq\("event_id",id\)/);
});

test("news and coaching slugs are generated uniquely on the server", () => {
  for (const path of ["src/pages/admin/news.astro", "src/pages/admin/coaching-resources.astro"]) assert.doesNotMatch(read(path), /name=["']slug["']/);
  const route = read("src/pages/api/admin/content-entry.ts");
  assert.match(route, /rpc\("generate_admin_slug"/);
  assert.match(route, /idResult\.success\?id:null/);
  assert.match(migration, /candidate:=left\(base,130-length\(suffix::text\)-1\)\|\|'-'\|\|suffix/);
  assert.match(migration, /app_private\.slugify\(target_title\)/);
});

test("social and coaching ordering cannot reorder a filtered subset", () => {
  const social = read("src/pages/admin/highlights.astro");
  const coaching = read("src/pages/admin/coaching-resources.astro");
  assert.match(social, /Social Profiles/);
  assert.match(social, /Social Posts/);
  assert.match(social, /\{!q && <div .*Post order/);
  assert.match(coaching, /\{!q&&/);
  const form = read("src/components/AdminReorderForm.astro");
  assert.match(form, /dragstart/);
  assert.match(form, /Move up/);
  assert.match(form, /Move down/);
  assert.match(form, /Saving/);
});

test("teams, sponsors, wallets and secure user email routes retain server enforcement", () => {
  assert.match(read("src/pages/admin/teams.astro"), /searchedTeams/);
  const sponsor = read("src/pages/api/admin/sponsor.ts");
  assert.match(sponsor, /normalizeSponsorWebsite/);
  assert.match(sponsor, /protocol === "https:"/);
  const wallet = read("src/pages/api/admin/wallet-adjustment.ts");
  assert.match(wallet, /idempotency_key/);
  assert.match(wallet, /rpc\("adjust_wallet_balance"/);
  assert.match(read("src/pages/api/admin/wallet-status.ts"), /rpc\("set_wallet_status"/);
  assert.match(migration, /before_row\.status='closed'/);
  assert.match(migration, /wallet_row\.status <> 'active'|target_status not in \('active','frozen'\)/);
  const users = read("src/pages/admin/users/index.astro");
  assert.match(users, /rpc\("admin_user_directory"/);
  assert.match(migration, /join auth\.users u/);
  assert.match(migration, /has_permission\('users\.read'\)/);
  assert.match(migration, /child\.child_user_id is not null then null else u\.email/);
});

test("WWCC document access and review remain private and audited", () => {
  const documentRoute = read("src/pages/api/wwcc-document.ts");
  assert.match(documentRoute, /requireUser/);
  assert.match(documentRoute, /hasAnyPermission\(session\.permissions, \["wwcc\.view", "wwcc\.verify"\]\)/);
  assert.match(documentRoute, /writeAdminAudit/);
  assert.doesNotMatch(documentRoute, /publicUrl|getPublicUrl/);
  const review = read("src/pages/api/admin/wwcc-review.ts");
  assert.match(review, /review_wwcc_submission/);
  assert.match(read("src/pages/admin/volunteers.astro"), /clearance_type/);
});

test("user access supports one website admin role without role dates", () => {
  const page = read("src/pages/admin/users/[id].astro");
  const route = read("src/pages/api/admin/assign-modules.ts");
  assert.match(page, /name="access_form" value="website"/);
  assert.match(page, /name="module_keys"/);
  assert.match(page, /type="checkbox"/);
  assert.match(page, /value="website_admin"/);
  assert.match(route, /const MODULE_ROLE_KEYS = \["website_admin"\]/);
  assert.doesNotMatch(page, /name="starts_at"|name="ends_at"/);
  assert.match(route, /formData\.getAll\("module_keys"\)/);
  assert.match(route, /rpc\("assign_user_role"/);
  assert.match(route, /rpc\("revoke_user_role"/);
  assert.doesNotMatch(route, /toTimestamp/);
});
