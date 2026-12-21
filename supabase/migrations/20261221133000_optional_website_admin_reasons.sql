-- Make website user-management reasons optional after the module-grant migration.

begin;

create or replace function public.set_website_admin_access(
  target_user_id uuid,
  grant_website_admin boolean,
  module_keys text[],
  assignment_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  website_role_id uuid;
  existing_assignment uuid;
  normalised_modules text[];
  actor_modules text[];
  remaining_full integer;
  target_is_full boolean;
  target_has_users boolean;
  audit_reason text;
begin
  if actor is null then
    raise exception 'You must be signed in';
  end if;
  if actor = target_user_id then
    raise exception 'You cannot change your own role access';
  end if;
  if not (
    app_private.is_full_website_admin()
    or app_private.has_website_module('users')
    or app_private.has_permission('roles.assign')
    or app_private.has_permission('roles.manage')
  ) then
    raise exception 'You do not have permission to manage website administrators';
  end if;
  audit_reason := coalesce(nullif(trim(assignment_reason), ''), 'Website administrator access updated');
  if exists (select 1 from public.managed_child_accounts c where c.child_user_id = target_user_id) then
    raise exception 'Child accounts cannot be website administrators';
  end if;

  select exists (
    select 1
    from public.user_role_assignments a
    join public.roles r on r.id = a.role_id
    where a.user_id = target_user_id
      and a.status = 'active'
      and a.revoked_at is null
      and a.team_id is null
      and a.season_id is null
      and r.key in ('club_admin', 'club_administrator', 'super_administrator')
  ) into target_is_full;
  if target_is_full then
    raise exception 'Club and Super Admin access is managed outside website module assignment';
  end if;

  select r.id into website_role_id from public.roles r where r.key = 'website_admin' and r.is_active;
  if website_role_id is null then
    raise exception 'Website administrator role is unavailable';
  end if;

  select coalesce(array_agg(distinct key), array[]::text[])
  into normalised_modules
  from unnest(coalesce(module_keys, array[]::text[])) as key
  where key in ('news', 'events', 'gallery', 'sponsors', 'social', 'settings', 'users');

  actor_modules := public.get_own_website_modules();
  if not app_private.is_full_website_admin() then
    select coalesce(array_agg(distinct key), array[]::text[])
    into normalised_modules
    from (
      select unnest(normalised_modules) as key
      union
      select m.module_key
      from public.website_admin_modules m
      where m.user_id = target_user_id
        and not (m.module_key = any(actor_modules))
    ) preserved
    where key in ('news', 'events', 'gallery', 'sponsors', 'social', 'settings', 'users');

    if exists (
      select 1 from unnest(normalised_modules) as key
      where key = any(actor_modules) is not true
        and not exists (
          select 1 from public.website_admin_modules m
          where m.user_id = target_user_id and m.module_key = key
        )
    ) then
      raise exception 'You cannot grant a module you do not have';
    end if;
  end if;

  select a.id into existing_assignment
  from public.user_role_assignments a
  where a.user_id = target_user_id
    and a.role_id = website_role_id
    and a.status = 'active'
    and a.revoked_at is null
    and a.team_id is null
    and a.season_id is null
  limit 1;

  select exists (
    select 1 from public.website_admin_modules m
    where m.user_id = target_user_id and m.module_key = 'users'
  ) into target_has_users;

  remaining_full := app_private.count_full_website_admins();
  if remaining_full <= 1 and target_has_users and (
    not grant_website_admin or not ('users' = any(normalised_modules))
  ) then
    raise exception 'Cannot remove the last full administrator';
  end if;

  if grant_website_admin then
    if existing_assignment is null then
      if not app_private.can_assign_role(website_role_id) then
        raise exception 'You do not have permission to assign this role';
      end if;
      insert into public.user_role_assignments (user_id, role_id, status, reason, assigned_by)
      values (target_user_id, website_role_id, 'active', audit_reason, actor);
    end if;
    delete from public.website_admin_modules where user_id = target_user_id;
    insert into public.website_admin_modules (user_id, module_key, granted_by)
    select target_user_id, key, actor from unnest(normalised_modules) as key;
  else
    if existing_assignment is not null then
      if not app_private.can_assign_role(website_role_id) then
        raise exception 'You do not have permission to revoke this role';
      end if;
      update public.user_role_assignments
      set status = 'revoked', revoked_by = actor, revoked_at = now(), reason = audit_reason, updated_at = now()
      where id = existing_assignment;
    end if;
    delete from public.website_admin_modules where user_id = target_user_id;
  end if;

  perform app_private.write_audit_log(
    'website_admin.access_updated',
    'user_role_assignment',
    target_user_id,
    null,
    jsonb_build_object('website_admin', grant_website_admin, 'modules', normalised_modules),
    audit_reason
  );
end;
$$;

create or replace function public.set_website_account_status(
  target_user_id uuid,
  target_status text,
  change_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  remaining_full integer;
  audit_reason text;
begin
  if actor is null then
    raise exception 'You must be signed in';
  end if;
  if actor = target_user_id then
    raise exception 'You cannot change your own account status';
  end if;
  if target_status not in ('active', 'suspended') then
    raise exception 'Invalid account status';
  end if;
  audit_reason := coalesce(nullif(trim(change_reason), ''), 'Website account status updated');
  if not (
    app_private.is_full_website_admin()
    or app_private.has_website_module('users')
    or app_private.has_permission('users.manage')
  ) then
    raise exception 'You do not have permission to update account status';
  end if;
  if not app_private.is_full_website_admin() and exists (
    select 1 from public.user_role_assignments a
    join public.roles r on r.id = a.role_id
    where a.user_id = target_user_id and a.status = 'active' and a.revoked_at is null
      and r.key in ('club_admin', 'club_administrator', 'super_administrator')
  ) then
    raise exception 'Only a full administrator can change a Club or Super Admin account';
  end if;
  if target_status = 'suspended' then
    remaining_full := app_private.count_full_website_admins();
    if remaining_full <= 1 and exists (
      select 1
      from public.user_role_assignments a
      join public.roles r on r.id = a.role_id
      join public.profiles p on p.id = a.user_id
      where a.user_id = target_user_id
        and p.account_status = 'active'
        and a.status = 'active'
        and a.revoked_at is null
        and (
          r.key in ('club_admin', 'club_administrator', 'super_administrator')
          or exists (
            select 1 from public.website_admin_modules m
            where m.user_id = target_user_id and m.module_key = 'users'
          )
        )
    ) then
      raise exception 'Cannot deactivate the last full administrator';
    end if;
  end if;

  update public.profiles
  set account_status = target_status, updated_at = now()
  where id = target_user_id;

  perform app_private.write_audit_log(
    'admin_account.status_updated',
    'profiles',
    target_user_id,
    null,
    jsonb_build_object('account_status', target_status),
    audit_reason
  );
end;
$$;

revoke all on function public.set_website_admin_access(uuid, boolean, text[], text) from public, anon;
revoke all on function public.set_website_account_status(uuid, text, text) from public, anon;
grant execute on function public.set_website_admin_access(uuid, boolean, text[], text) to authenticated, service_role;
grant execute on function public.set_website_account_status(uuid, text, text) to authenticated, service_role;

notify pgrst, 'reload schema';

commit;
