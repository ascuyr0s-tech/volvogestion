-- =====================================================================
--  MEJORAS v3 — ejecuta este archivo UNA vez en Supabase > SQL Editor.
--  Incluye: eliminar trabajos sin técnicos asignados y crear usuarios solo con
--  usuario y contraseña (sin correo). Se puede repetir sin problema.
-- =====================================================================
-- ---------------------------------------------------------------------
-- MEJORAS v3: eliminar trabajos sin técnicos asignados
-- ---------------------------------------------------------------------
create or replace function public.tg_work_items_before_delete()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.work_assignments where item_id = old.id and unassigned_at is null) then
    raise exception 'Primero quita a todos los técnicos asignados a este trabajo.';
  end if;
  if exists (select 1 from public.parts_used where item_id = old.id) then
    raise exception 'No se puede eliminar: el trabajo tiene repuestos registrados.';
  end if;
  -- Se eliminan también las asignaciones anteriores (técnicos que ya fueron quitados)
  delete from public.work_assignments where item_id = old.id;
  delete from public.item_costs where item_id = old.id;
  return old;
end $$;

drop trigger if exists work_items_before_delete on public.work_items;
create trigger work_items_before_delete before delete on public.work_items
  for each row execute function public.tg_work_items_before_delete();

drop policy if exists items_delete on public.work_items;
create policy items_delete on public.work_items for delete to authenticated
  using (public.is_admin());

drop trigger if exists lock_closed on public.work_items;
create trigger lock_closed before insert or update or delete on public.work_items
  for each row execute function public.tg_lock_closed();

-- ---------------------------------------------------------------------
-- MEJORAS v3: cuentas por USUARIO y contraseña (sin correo)
-- El usuario "juan" entra como juan@taller.local (internamente).
-- ---------------------------------------------------------------------
create extension if not exists pgcrypto;

create or replace function public.create_user_account(
  p_username  text,
  p_password  text,
  p_full_name text,
  p_role      text default 'tecnico',
  p_specialty text default null
) returns uuid
language plpgsql security definer set search_path = public, extensions, auth as $$
declare
  v_user  text := lower(trim(p_username));
  v_email text;
  v_id    uuid := gen_random_uuid();
  v_col   text;
begin
  if not public.is_admin() then
    raise exception 'Solo el administrador puede crear usuarios.';
  end if;
  if v_user !~ '^[a-z0-9._-]{3,30}$' then
    raise exception 'El usuario debe tener de 3 a 30 caracteres: letras minúsculas, números, punto, guion o guion bajo (sin espacios).';
  end if;
  if length(coalesce(p_password, '')) < 6 then
    raise exception 'La contraseña debe tener al menos 6 caracteres.';
  end if;
  if p_role not in ('admin', 'recepcionista', 'tecnico') then
    raise exception 'Rol no válido.';
  end if;
  if length(trim(coalesce(p_full_name, ''))) = 0 then
    raise exception 'El nombre es obligatorio.';
  end if;

  v_email := v_user || '@taller.local';
  if exists (select 1 from auth.users where lower(email) = v_email) then
    raise exception 'Ese usuario ya existe. Elige otro.';
  end if;

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) values (
    '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
    crypt(p_password, gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('full_name', trim(p_full_name), 'email_verified', true),
    now(), now()
  );

  -- Algunas versiones de Supabase Auth no aceptan NULL en estas columnas de texto
  foreach v_col in array array['confirmation_token', 'recovery_token', 'email_change_token_new', 'email_change',
                               'email_change_token_current', 'phone_change', 'phone_change_token', 'reauthentication_token']
  loop
    if exists (select 1 from information_schema.columns
               where table_schema = 'auth' and table_name = 'users' and column_name = v_col) then
      execute format('update auth.users set %I = %L where id = %L', v_col, '', v_id);
    end if;
  end loop;

  if exists (select 1 from information_schema.columns
             where table_schema = 'auth' and table_name = 'identities' and column_name = 'provider_id') then
    insert into auth.identities (id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), v_id, jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true),
            'email', v_id::text, now(), now(), now());
  else
    insert into auth.identities (id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), v_id, jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true),
            'email', now(), now(), now());
  end if;

  -- El perfil lo crea el disparador (como técnico); aquí se fija el rol real
  update public.profiles
     set role = p_role, specialty = nullif(trim(coalesce(p_specialty, '')), ''), full_name = trim(p_full_name)
   where id = v_id;

  return v_id;
end $$;

create or replace function public.admin_set_password(p_user uuid, p_password text)
returns void language plpgsql security definer set search_path = public, extensions, auth as $$
begin
  if not public.is_admin() then
    raise exception 'Solo el administrador puede cambiar contraseñas.';
  end if;
  if length(coalesce(p_password, '')) < 6 then
    raise exception 'La contraseña debe tener al menos 6 caracteres.';
  end if;
  update auth.users
     set encrypted_password = crypt(p_password, gen_salt('bf')), updated_at = now()
   where id = p_user;
  if not found then
    raise exception 'Usuario no encontrado.';
  end if;
end $$;

revoke all on function public.create_user_account(text, text, text, text, text) from public, anon;
revoke all on function public.admin_set_password(uuid, text) from public, anon;
grant execute on function public.create_user_account(text, text, text, text, text) to authenticated;
grant execute on function public.admin_set_password(uuid, text) to authenticated;

grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
