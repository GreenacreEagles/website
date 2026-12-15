-- One CMS entitlement for the existing administrators and future website-only admins.
insert into public.permissions (key, name) values ('website.admin', 'Website administrator')
on conflict (key) do nothing;
insert into public.roles (key, name, role_kind, is_sensitive, may_request)
values ('website_admin', 'Website administrator', 'global', true, false)
on conflict (key) do nothing;

-- Keep the existing slug, ticket and reorder RPCs compatible during rollout.
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id from public.roles r cross join public.permissions p
where r.key in ('club_administrator', 'super_administrator', 'website_admin')
  and p.key in ('website.admin', 'website_settings.manage', 'content.manage', 'gallery.manage',
    'events.manage', 'events.orders.read', 'events.tickets.scan', 'events.tickets.redeem',
    'social_profiles.manage', 'social_posts.manage', 'sponsors.manage')
on conflict do nothing;

create or replace function app_private.is_website_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_role_assignments a
    join public.roles r on r.id = a.role_id
    join public.profiles p on p.id = a.user_id
    where a.user_id = auth.uid() and p.account_status = 'active'
      and r.key in ('club_administrator', 'super_administrator', 'website_admin') and r.is_active
      and a.status = 'active' and a.starts_at <= now() and (a.ends_at is null or a.ends_at > now())
      and a.team_id is null and a.season_id is null
      and not exists (select from public.managed_child_accounts c where c.child_user_id = a.user_id)
  );
$$;
revoke all on function app_private.is_website_admin() from public;
grant execute on function app_private.is_website_admin() to authenticated;

do $$
declare
  item record;
  old_policy text;
begin
  for item in select * from (values
    ('content_articles', $p$workflow_status = 'active' and (publish_at is null or publish_at <= now())$p$),
    ('club_events', $p$status = 'active' and visibility = 'public' and starts_at > now()$p$),
    ('club_event_ticket_types', $p$active and exists (select from public.club_events e where e.id = event_id)$p$),
    ('gallery_albums', 'published'),
    ('gallery_photos', 'exists (select from public.gallery_albums a where a.id = album_id and a.published)'),
    ('sponsors', $p$status = 'active' and (starts_on is null or starts_on <= current_date) and (ends_on is null or ends_on >= current_date)$p$),
    ('social_posts', 'active and (published_at is null or published_at <= now())'),
    ('social_profiles', 'active'),
    ('club_website_settings', 'id = 1')
  ) as content(tbl, visible) loop
    execute format('alter table public.%I enable row level security', item.tbl);
    execute format('revoke all on public.%I from anon',item.tbl);
    execute format('revoke truncate, references, trigger on public.%I from authenticated',item.tbl);
    execute format('grant select, insert, update, delete on public.%I to authenticated',item.tbl);
    if item.tbl <> 'sponsors' then
      execute format('grant select on public.%I to anon',item.tbl);
    end if;
    for old_policy in select policyname from pg_policies
      where schemaname='public' and tablename=item.tbl and permissive='PERMISSIVE'
        and roles <@ array['anon','authenticated','public']::name[]
    loop
      execute format('drop policy %I on public.%I',old_policy,item.tbl);
    end loop;
    execute format('create policy website_published on public.%I for select to anon, authenticated using (%s)',item.tbl,item.visible);
    execute format('create policy website_admin on public.%I for all to authenticated using ((select app_private.is_website_admin())) with check ((select app_private.is_website_admin()))',item.tbl);
  end loop;
end $$;
grant select (id,name,tier,description,website_url,logo_object_key,logo_url,display_priority,starts_on,ends_on,status)
  on public.sponsors to anon;
notify pgrst, 'reload schema';

-- The trigger also runs on social_profiles, which has no featured or image columns.
create or replace function app_private.audit_social_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  action_name text := tg_table_name || '.' || lower(tg_op);
begin
  if tg_op = 'UPDATE' then
    if old.active is distinct from new.active then
      action_name := tg_table_name || case when new.active then '.activated' else '.deactivated' end;
    elsif tg_table_name = 'social_posts' then
      if old.featured is distinct from new.featured then
        action_name := tg_table_name || case when new.featured then '.featured' else '.unfeatured' end;
      elsif old.image_object_key is distinct from new.image_object_key then
        action_name := tg_table_name || '.image_changed';
      end if;
    end if;
  end if;
  perform app_private.write_audit_log(action_name, tg_table_name, coalesce(new.id, old.id),
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end, null);
  return coalesce(new, old);
end $$;
