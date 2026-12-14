-- Website CMS scope: site settings, module roles/permissions, gallery manage split.
-- Preserves inactive operational tables and content.

begin;

-- ---------------------------------------------------------------------------
-- Club website settings (single-row CMS for contact, registration, copy)
-- ---------------------------------------------------------------------------
create table if not exists public.club_website_settings (
  id integer primary key check (id = 1),
  contact_email text not null,
  home_ground text not null,
  location text not null,
  association text not null,
  tagline text not null,
  description text not null,
  registration_url text not null,
  expression_of_interest_url text,
  about_summary text not null default '',
  join_summary text not null default '',
  contact_summary text not null default '',
  socials jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);

alter table public.club_website_settings enable row level security;

drop policy if exists club_website_settings_public_read on public.club_website_settings;
create policy club_website_settings_public_read
on public.club_website_settings
for select
to anon, authenticated
using (true);

drop policy if exists club_website_settings_manage on public.club_website_settings;
create policy club_website_settings_manage
on public.club_website_settings
for all
to authenticated
using (
  app_private.has_permission('website_settings.manage')
  or app_private.has_permission('content.manage')
  or app_private.has_permission('*')
)
with check (
  app_private.has_permission('website_settings.manage')
  or app_private.has_permission('content.manage')
  or app_private.has_permission('*')
);

grant select on public.club_website_settings to anon, authenticated;
grant insert, update, delete on public.club_website_settings to authenticated;

insert into public.club_website_settings (
  id, contact_email, home_ground, location, association, tagline, description,
  registration_url, about_summary, join_summary, contact_summary, socials
) values (
  1,
  'contact@greenacreeaglesfc.com.au',
  'Allum Park',
  'Greenacre, Western Sydney',
  'Bankstown District Amateur Football Association',
  'Junior and senior football in Greenacre.',
  'Official website of Greenacre Eagles FC, competing in the Bankstown District Amateur Football Association.',
  'https://registration.playfootball.com.au/participant/find-products?referrer_entity_id=74650',
  'Greenacre Eagles FC is a community football club built around local pride, player development, family involvement, and competitive ambition.',
  'Register to play with Greenacre Eagles FC through PlayFootball, or send an expression of interest to the club.',
  'Reach the club for general enquiries. Match-day and registration questions are welcome.',
  '[
    {"label":"Instagram","href":"https://www.instagram.com/greenacreeagles","platform":"Instagram"},
    {"label":"Facebook","href":"https://www.facebook.com/eaglesgreenacreFC","platform":"Facebook"},
    {"label":"TikTok","href":"https://www.tiktok.com/discover/greenacre-eagles-fc","platform":"TikTok"}
  ]'::jsonb
)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Permissions for website modules
-- ---------------------------------------------------------------------------
insert into public.permissions (key, name, description, is_active)
values
  ('website_settings.manage', 'Website settings', 'Manage public club information and registration links', true),
  ('gallery.manage', 'Gallery management', 'Manage gallery albums and photos', true)
on conflict (key) do update
set name = excluded.name,
    description = excluded.description,
    is_active = true;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
cross join public.permissions p
where r.key in ('club_admin', 'content_editor')
  and p.key in ('website_settings.manage', 'gallery.manage')
  and coalesce(r.is_active, true)
  and coalesce(p.is_active, true)
on conflict do nothing;

insert into public.roles (
  key, name, description, is_system, is_sensitive, may_request,
  requires_team_scope, requires_season_scope, requires_super_admin_approval,
  sort_order, is_active, role_kind
)
values
  ('module_website', 'Website Content', 'Club information, contact details and registration links', false, false, false, false, false, false, 210, true, 'global'),
  ('module_news', 'News', 'Publish articles and club updates', false, false, false, false, false, false, 220, true, 'global'),
  ('module_events', 'Events', 'Manage calendar listings and event tickets', false, false, false, false, false, false, 230, true, 'global'),
  ('module_gallery', 'Gallery', 'Organise photo albums', false, false, false, false, false, false, 240, true, 'global'),
  ('module_social', 'Social Media', 'Homepage social profiles and posts', false, false, false, false, false, false, 250, true, 'global'),
  ('module_sponsors', 'Sponsors', 'Sponsor logos, links and display order', false, false, false, false, false, false, 260, true, 'global')
on conflict (key) do update
set name = excluded.name,
    description = excluded.description,
    is_active = true,
    role_kind = 'global',
    sort_order = excluded.sort_order;

delete from public.role_permissions rp
using public.roles r
where rp.role_id = r.id
  and r.key in ('module_website', 'module_news', 'module_events', 'module_gallery', 'module_social', 'module_sponsors');

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id from public.roles r join public.permissions p on p.key = 'website_settings.manage' where r.key = 'module_website'
union all
select r.id, p.id from public.roles r join public.permissions p on p.key = 'content.manage' where r.key = 'module_news'
union all
select r.id, p.id from public.roles r join public.permissions p on p.key in ('events.manage', 'events.view', 'events.orders.read', 'events.tickets.scan', 'events.tickets.redeem') where r.key = 'module_events'
union all
select r.id, p.id from public.roles r join public.permissions p on p.key = 'gallery.manage' where r.key = 'module_gallery'
union all
select r.id, p.id from public.roles r join public.permissions p on p.key in ('social_profiles.view', 'social_profiles.manage', 'social_posts.view', 'social_posts.manage') where r.key = 'module_social'
union all
select r.id, p.id from public.roles r join public.permissions p on p.key in ('sponsors.view', 'sponsors.manage') where r.key = 'module_sponsors'
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Gallery RLS: allow gallery.manage in addition to content.manage
-- ---------------------------------------------------------------------------
drop policy if exists gallery_albums_manage on public.gallery_albums;
create policy gallery_albums_manage
on public.gallery_albums
for all
to authenticated
using (
  app_private.has_permission('gallery.manage')
  or app_private.has_permission('content.manage')
  or app_private.has_permission('*')
)
with check (
  app_private.has_permission('gallery.manage')
  or app_private.has_permission('content.manage')
  or app_private.has_permission('*')
);

drop policy if exists gallery_photos_manage on public.gallery_photos;
create policy gallery_photos_manage
on public.gallery_photos
for all
to authenticated
using (
  app_private.has_permission('gallery.manage')
  or app_private.has_permission('content.manage')
  or app_private.has_permission('*')
)
with check (
  app_private.has_permission('gallery.manage')
  or app_private.has_permission('content.manage')
  or app_private.has_permission('*')
);

drop policy if exists gallery_photos_member_read on public.gallery_photos;
create policy gallery_photos_member_read
on public.gallery_photos
for select
to authenticated
using (
  app_private.has_permission('gallery.manage')
  or app_private.has_permission('content.manage')
  or app_private.has_permission('*')
  or exists (
    select 1
    from public.gallery_albums album
    where album.id = gallery_photos.album_id
      and album.published
  )
);

-- Keep dormant commerce tables free of anonymous writes if present.
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'merchandise_products',
    'canteen_products',
    'canteen_categories',
    'wallet_accounts'
  ]
  loop
    if to_regclass('public.' || tbl) is not null then
      execute format('revoke insert, update, delete on public.%I from anon', tbl);
    end if;
  end loop;
end $$;

commit;
