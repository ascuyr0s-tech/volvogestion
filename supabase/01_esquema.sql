-- =====================================================================
--  GESTIÓN DE TALLER DE CAMIONES — ESQUEMA COMPLETO PARA SUPABASE
--  Pega TODO este archivo UNA SOLA VEZ en: Supabase > SQL Editor > Run
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. TABLAS
-- ---------------------------------------------------------------------

create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text not null default '',
  email       text,
  role        text not null default 'tecnico' check (role in ('admin','recepcionista','tecnico')),
  specialty   text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.clients (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(trim(name)) > 0),
  phone       text,
  notes       text,
  created_by  uuid references public.profiles(id),
  updated_by  uuid references public.profiles(id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.trucks (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null references public.clients(id) on delete restrict,
  plate       text not null check (length(trim(plate)) > 0),
  brand       text,
  model       text,
  notes       text,
  created_by  uuid references public.profiles(id),
  updated_by  uuid references public.profiles(id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index if not exists trucks_plate_unique on public.trucks (upper(trim(plate)));

create table if not exists public.work_orders (
  id               uuid primary key default gen_random_uuid(),
  order_number     bigint generated always as identity unique,
  entry_date       timestamptz not null default now(),
  client_id        uuid not null references public.clients(id) on delete restrict,
  truck_id         uuid not null references public.trucks(id) on delete restrict,
  reported_problem text not null check (length(trim(reported_problem)) > 0),
  status           text not null default 'en_diagnostico'
                   check (status in ('en_diagnostico','en_reparacion','finalizada','cancelada')),
  notes            text,
  total_amount     numeric(12,2) check (total_amount is null or total_amount >= 0),
  finished_at      timestamptz,
  created_by       uuid references public.profiles(id),
  updated_by       uuid references public.profiles(id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table if not exists public.work_items (
  id           uuid primary key default gen_random_uuid(),
  order_id     uuid not null references public.work_orders(id) on delete restrict,
  description  text not null check (length(trim(description)) > 0),
  status       text not null default 'pendiente_asignacion'
               check (status in ('pendiente_asignacion','asignado','en_proceso','finalizado')),
  notes        text,
  final_result text,
  created_by   uuid references public.profiles(id),
  updated_by   uuid references public.profiles(id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table if not exists public.work_assignments (
  id             uuid primary key default gen_random_uuid(),
  item_id        uuid not null references public.work_items(id) on delete restrict,
  technician_id  uuid not null references public.profiles(id) on delete restrict,
  status         text not null default 'asignado' check (status in ('asignado','en_proceso','finalizado')),
  notes          text,
  result         text,
  started_at     timestamptz,
  finished_at    timestamptz,
  unassigned_at  timestamptz,
  created_by     uuid references public.profiles(id),
  updated_by     uuid references public.profiles(id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create unique index if not exists assignments_one_active
  on public.work_assignments (item_id, technician_id) where unassigned_at is null;

create table if not exists public.repair_reports (
  id              uuid primary key default gen_random_uuid(),
  order_id        uuid not null unique references public.work_orders(id) on delete restrict,
  recommendations text,
  created_by      uuid references public.profiles(id),
  updated_by      uuid references public.profiles(id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table if not exists public.parts_used (
  id            uuid primary key default gen_random_uuid(),
  order_id      uuid not null references public.work_orders(id) on delete restrict,
  item_id       uuid references public.work_items(id) on delete restrict,
  description   text not null check (length(trim(description)) > 0),
  quantity      numeric(10,2) not null check (quantity > 0),
  unit_price    numeric(12,2) check (unit_price is null or unit_price >= 0),
  amount        numeric(14,2) generated always as (round(quantity * coalesce(unit_price, 0), 2)) stored,
  technician_id uuid references public.profiles(id),
  created_by    uuid references public.profiles(id),
  updated_by    uuid references public.profiles(id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table if not exists public.payments (
  id           uuid primary key default gen_random_uuid(),
  order_id     uuid not null references public.work_orders(id) on delete restrict,
  payment_date date not null default current_date,
  amount       numeric(12,2) not null check (amount > 0),
  method       text not null default 'efectivo'
               check (method in ('efectivo','transferencia','tarjeta','cheque','otro')),
  notes        text,
  created_by   uuid references public.profiles(id),
  updated_by   uuid references public.profiles(id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table if not exists public.attachments (
  id           uuid primary key default gen_random_uuid(),
  order_id     uuid references public.work_orders(id) on delete restrict,
  file_name    text not null,
  storage_path text not null unique,
  mime_type    text,
  size_bytes   bigint,
  category     text not null default 'documento',
  created_by   uuid references public.profiles(id),
  updated_by   uuid references public.profiles(id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 2. ÍNDICES DE BÚSQUEDA
-- ---------------------------------------------------------------------
create index if not exists clients_name_idx        on public.clients (lower(name));
create index if not exists trucks_client_idx       on public.trucks (client_id);
create index if not exists orders_client_idx       on public.work_orders (client_id);
create index if not exists orders_truck_idx        on public.work_orders (truck_id);
create index if not exists orders_status_idx       on public.work_orders (status);
create index if not exists orders_entry_idx        on public.work_orders (entry_date desc);
create index if not exists items_order_idx         on public.work_items (order_id);
create index if not exists items_status_idx        on public.work_items (status);
create index if not exists assignments_item_idx    on public.work_assignments (item_id);
create index if not exists assignments_tech_idx    on public.work_assignments (technician_id) where unassigned_at is null;
create index if not exists parts_order_idx         on public.parts_used (order_id);
create index if not exists parts_item_idx          on public.parts_used (item_id);
create index if not exists payments_order_idx      on public.payments (order_id);
create index if not exists attachments_order_idx   on public.attachments (order_id);

-- ---------------------------------------------------------------------
-- 3. FUNCIONES AUXILIARES (evitan recursión en las políticas)
-- ---------------------------------------------------------------------

create or replace function public.current_role_name()
returns text language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and is_active
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.current_role_name() = 'admin', false)
$$;

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.current_role_name() in ('admin','recepcionista'), false)
$$;

create or replace function public.is_active_user()
returns boolean language sql stable security definer set search_path = public as $$
  select public.current_role_name() is not null
$$;

create or replace function public.is_assigned_to_item(p_item uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.current_role_name() = 'tecnico', false)
     and exists (
       select 1 from public.work_assignments wa
       where wa.item_id = p_item and wa.technician_id = auth.uid() and wa.unassigned_at is null
     )
$$;

create or replace function public.is_assigned_to_order(p_order uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.current_role_name() = 'tecnico', false)
     and exists (
       select 1 from public.work_assignments wa
       join public.work_items wi on wi.id = wa.item_id
       where wi.order_id = p_order and wa.technician_id = auth.uid() and wa.unassigned_at is null
     )
$$;

revoke all on function public.current_role_name()        from public, anon;
revoke all on function public.is_admin()                 from public, anon;
revoke all on function public.is_staff()                 from public, anon;
revoke all on function public.is_active_user()           from public, anon;
revoke all on function public.is_assigned_to_item(uuid)  from public, anon;
revoke all on function public.is_assigned_to_order(uuid) from public, anon;
grant execute on function public.current_role_name()        to authenticated;
grant execute on function public.is_admin()                 to authenticated;
grant execute on function public.is_staff()                 to authenticated;
grant execute on function public.is_active_user()           to authenticated;
grant execute on function public.is_assigned_to_item(uuid)  to authenticated;
grant execute on function public.is_assigned_to_order(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 4. TRIGGERS
-- ---------------------------------------------------------------------

-- 4.1 Perfil automático al crear un usuario (rol SIEMPRE "tecnico")
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, email, role)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''), new.email, 'tecnico')
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 4.2 Auditoría: quién creó / modificó y cuándo (no se puede falsificar)
create or replace function public.tg_audit()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_at := now();
  else
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end $$;

create or replace function public.tg_touch()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['clients','trucks','work_orders','work_items','work_assignments',
                           'repair_reports','parts_used','payments','attachments']
  loop
    execute format('drop trigger if exists audit_%1$s on public.%1$s', t);
    execute format('create trigger audit_%1$s before insert or update on public.%1$s
                    for each row execute function public.tg_audit()', t);
  end loop;
end $$;

drop trigger if exists touch_profiles on public.profiles;
create trigger touch_profiles before update on public.profiles
  for each row execute function public.tg_touch();

-- 4.3 Protección de perfiles (nadie se cambia el rol a sí mismo)
create or replace function public.tg_protect_profile()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    return new;  -- ejecución desde el SQL Editor
  end if;
  if not public.is_admin() then
    if new.role <> old.role or new.is_active <> old.is_active
       or new.specialty is distinct from old.specialty
       or new.email is distinct from old.email or new.id <> old.id then
      raise exception 'No tienes permiso para cambiar el rol, el estado o la especialidad.';
    end if;
  elsif new.id = auth.uid() and (new.role <> old.role or new.is_active = false) then
    raise exception 'No puedes quitarte el rol de administrador ni desactivarte a ti mismo.';
  end if;
  return new;
end $$;

drop trigger if exists protect_profile on public.profiles;
create trigger protect_profile before update on public.profiles
  for each row execute function public.tg_protect_profile();

-- 4.4 Órdenes: coherencia camión/cliente, campos protegidos y cierre
create or replace function public.tg_work_orders_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.trucks t where t.id = new.truck_id and t.client_id = new.client_id) then
    raise exception 'El camión seleccionado no pertenece al cliente indicado.';
  end if;

  if tg_op = 'INSERT' then
    if auth.uid() is not null and not public.is_admin() then
      new.status := 'en_diagnostico';
      new.total_amount := null;
    end if;
    new.finished_at := null;
    return new;
  end if;

  -- UPDATE
  if pg_trigger_depth() = 1 and auth.uid() is not null and not public.is_admin() then
    new.status := old.status;
    new.total_amount := old.total_amount;
    new.client_id := old.client_id;
    new.truck_id := old.truck_id;
  end if;
  new.entry_date := old.entry_date;

  if new.status = 'finalizada' and old.status <> 'finalizada' then
    if exists (select 1 from public.work_items wi where wi.order_id = new.id and wi.status <> 'finalizado') then
      raise exception 'No se puede finalizar la orden: existen trabajos pendientes, asignados o en proceso.';
    end if;
    new.finished_at := now();
  elsif new.status <> 'finalizada' then
    new.finished_at := null;
  end if;
  return new;
end $$;

drop trigger if exists work_orders_guard on public.work_orders;
create trigger work_orders_guard before insert or update on public.work_orders
  for each row execute function public.tg_work_orders_guard();

-- 4.5 Trabajos: el estado lo calcula el sistema a partir de las asignaciones
create or replace function public.tg_work_items_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.status := 'pendiente_asignacion';
  elsif pg_trigger_depth() = 1 then
    new.status := old.status;
    new.order_id := old.order_id;
  end if;
  return new;
end $$;

drop trigger if exists work_items_guard on public.work_items;
create trigger work_items_guard before insert or update on public.work_items
  for each row execute function public.tg_work_items_guard();

-- 4.6 Asignaciones: validaciones y campos protegidos
create or replace function public.tg_assignments_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if not exists (select 1 from public.profiles p where p.id = new.technician_id and p.role = 'tecnico' and p.is_active) then
      raise exception 'Solo se pueden asignar trabajos a técnicos activos.';
    end if;
    new.status := 'asignado';
    new.unassigned_at := null;
    new.started_at := null;
    new.finished_at := null;
    return new;
  end if;

  if auth.uid() is not null and not public.is_admin() then
    new.item_id := old.item_id;
    new.technician_id := old.technician_id;
    new.unassigned_at := old.unassigned_at;
  end if;
  new.item_id := old.item_id;
  new.technician_id := old.technician_id;

  if new.status = 'en_proceso' and new.started_at is null then new.started_at := now(); end if;
  if new.status = 'finalizado' then
    if new.started_at is null then new.started_at := now(); end if;
    if old.status <> 'finalizado' or new.finished_at is null then new.finished_at := now(); end if;
  else
    new.finished_at := null;
  end if;
  return new;
end $$;

drop trigger if exists assignments_guard on public.work_assignments;
create trigger assignments_guard before insert or update on public.work_assignments
  for each row execute function public.tg_assignments_guard();

-- 4.7 Recalcular el estado del trabajo (y de la orden) tras cada cambio
create or replace function public.recompute_item_status(p_item uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_total int; v_done int; v_prog int; v_new text; v_order uuid;
begin
  select count(*),
         count(*) filter (where status = 'finalizado'),
         count(*) filter (where status = 'en_proceso')
    into v_total, v_done, v_prog
  from public.work_assignments
  where item_id = p_item and unassigned_at is null;

  if v_total = 0 then v_new := 'pendiente_asignacion';
  elsif v_done = v_total then v_new := 'finalizado';
  elsif v_prog > 0 or v_done > 0 then v_new := 'en_proceso';
  else v_new := 'asignado';
  end if;

  update public.work_items set status = v_new
   where id = p_item and status <> v_new
   returning order_id into v_order;

  if v_order is not null and v_new in ('en_proceso','finalizado') then
    update public.work_orders set status = 'en_reparacion'
     where id = v_order and status = 'en_diagnostico';
  end if;
end $$;

create or replace function public.tg_assignments_after()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.recompute_item_status(new.item_id);
  return new;
end $$;

drop trigger if exists assignments_after on public.work_assignments;
create trigger assignments_after after insert or update on public.work_assignments
  for each row execute function public.tg_assignments_after();

-- 4.8 Repuestos: la orden siempre se toma del trabajo
create or replace function public.tg_parts_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.item_id is not null then
    select order_id into new.order_id from public.work_items where id = new.item_id;
  end if;
  if tg_op = 'UPDATE' then
    new.order_id := case when new.item_id is null then old.order_id else new.order_id end;
  end if;
  return new;
end $$;

drop trigger if exists parts_guard on public.parts_used;
create trigger parts_guard before insert or update on public.parts_used
  for each row execute function public.tg_parts_guard();

-- ---------------------------------------------------------------------
-- 5. FUNCIÓN "MIS TRABAJOS" (el técnico solo ve lo que necesita)
-- ---------------------------------------------------------------------
drop function if exists public.my_jobs();
create function public.my_jobs()
returns table (
  assignment_id uuid, item_id uuid, order_id uuid, order_number bigint,
  plate text, brand text, model text,
  item_description text, item_notes text,
  assigned_at timestamptz, status text,
  assignment_notes text, result text,
  started_at timestamptz, finished_at timestamptz
)
language sql stable security definer set search_path = public as $$
  select wa.id, wi.id, wo.id, wo.order_number,
         t.plate, t.brand, t.model,
         wi.description, wi.notes,
         wa.created_at, wa.status,
         wa.notes, wa.result,
         wa.started_at, wa.finished_at
  from public.work_assignments wa
  join public.work_items  wi on wi.id = wa.item_id
  join public.work_orders wo on wo.id = wi.order_id
  join public.trucks      t  on t.id  = wo.truck_id
  where wa.technician_id = auth.uid()
    and wa.unassigned_at is null
    and wo.status <> 'cancelada'
    and public.current_role_name() = 'tecnico'
  order by wa.created_at desc
$$;
revoke all on function public.my_jobs() from public, anon;
grant execute on function public.my_jobs() to authenticated;

-- ---------------------------------------------------------------------
-- 6. SEGURIDAD A NIVEL DE FILA (RLS)
-- ---------------------------------------------------------------------
alter table public.profiles         enable row level security;
alter table public.clients          enable row level security;
alter table public.trucks           enable row level security;
alter table public.work_orders      enable row level security;
alter table public.work_items       enable row level security;
alter table public.work_assignments enable row level security;
alter table public.repair_reports   enable row level security;
alter table public.parts_used       enable row level security;
alter table public.payments         enable row level security;
alter table public.attachments      enable row level security;

-- Limpieza por si se vuelve a ejecutar el script
do $$
declare r record;
begin
  for r in select schemaname, tablename, policyname from pg_policies
           where schemaname = 'public'
             and tablename in ('profiles','clients','trucks','work_orders','work_items',
                               'work_assignments','repair_reports','parts_used','payments','attachments')
  loop
    execute format('drop policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
  end loop;
end $$;

-- profiles
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_staff());
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
create policy profiles_update_admin on public.profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- clients / trucks: todos los perfiles activos registran y consultan; solo admin y recepción editan
create policy clients_select on public.clients for select to authenticated using (public.is_active_user());
create policy clients_insert on public.clients for insert to authenticated with check (public.is_active_user());
create policy clients_update on public.clients for update to authenticated
  using (public.is_staff()) with check (public.is_staff());

create policy trucks_select on public.trucks for select to authenticated using (public.is_active_user());
create policy trucks_insert on public.trucks for insert to authenticated with check (public.is_active_user());
create policy trucks_update on public.trucks for update to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- work_orders: el técnico NO tiene acceso directo
create policy orders_select on public.work_orders for select to authenticated using (public.is_staff());
create policy orders_insert on public.work_orders for insert to authenticated with check (public.is_staff());
create policy orders_update on public.work_orders for update to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- work_items
create policy items_select on public.work_items for select to authenticated
  using (public.is_staff() or public.is_assigned_to_item(id));
create policy items_insert on public.work_items for insert to authenticated with check (public.is_admin());
create policy items_update on public.work_items for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- work_assignments
create policy assignments_select on public.work_assignments for select to authenticated
  using (public.is_staff()
         or (technician_id = auth.uid() and unassigned_at is null and public.current_role_name() = 'tecnico'));
create policy assignments_insert on public.work_assignments for insert to authenticated
  with check (public.is_admin());
create policy assignments_update on public.work_assignments for update to authenticated
  using (public.is_admin()
         or (technician_id = auth.uid() and unassigned_at is null and public.current_role_name() = 'tecnico'))
  with check (public.is_admin()
         or (technician_id = auth.uid() and unassigned_at is null and public.current_role_name() = 'tecnico'));

-- repair_reports y payments: solo administrador
create policy reports_all on public.repair_reports for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy payments_select on public.payments for select to authenticated using (public.is_admin());
create policy payments_insert on public.payments for insert to authenticated with check (public.is_admin());
create policy payments_update on public.payments for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- parts_used
create policy parts_select on public.parts_used for select to authenticated
  using (public.is_admin() or (item_id is not null and public.is_assigned_to_item(item_id)));
create policy parts_insert on public.parts_used for insert to authenticated
  with check (public.is_admin()
              or (item_id is not null and technician_id = auth.uid() and public.is_assigned_to_item(item_id)));
create policy parts_update on public.parts_used for update to authenticated
  using (public.is_admin()
         or (item_id is not null and technician_id = auth.uid() and public.is_assigned_to_item(item_id)))
  with check (public.is_admin()
         or (item_id is not null and technician_id = auth.uid() and public.is_assigned_to_item(item_id)));
create policy parts_delete on public.parts_used for delete to authenticated using (public.is_admin());

-- attachments
create policy attachments_select on public.attachments for select to authenticated
  using (public.is_active_user()
         and (public.is_staff() or order_id is null or public.is_assigned_to_order(order_id)));
create policy attachments_insert on public.attachments for insert to authenticated
  with check (public.is_admin()
              or (order_id is not null and public.current_role_name() = 'recepcionista')
              or (order_id is not null and public.is_assigned_to_order(order_id)));
create policy attachments_delete on public.attachments for delete to authenticated using (public.is_admin());

-- ---------------------------------------------------------------------
-- 7. ALMACENAMIENTO PRIVADO: bucket "documentos-taller"
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit)
values ('documentos-taller', 'documentos-taller', false, 20971520)
on conflict (id) do update set public = false, file_size_limit = 20971520;

drop policy if exists docs_select on storage.objects;
drop policy if exists docs_insert on storage.objects;
drop policy if exists docs_delete on storage.objects;

-- Ver: solo si la persona puede ver el registro del archivo en "attachments"
create policy docs_select on storage.objects for select to authenticated
  using (bucket_id = 'documentos-taller'
         and exists (select 1 from public.attachments a where a.storage_path = name));

-- Subir: admin (todo), recepción (carpeta de órdenes), técnico (solo órdenes asignadas)
create policy docs_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'documentos-taller'
    and case
      when public.is_admin() then true
      when (storage.foldername(name))[1] = 'orders'
           and (storage.foldername(name))[2] ~ '^[0-9a-fA-F-]{36}$' then
        (public.current_role_name() = 'recepcionista')
        or public.is_assigned_to_order(((storage.foldername(name))[2])::uuid)
      else false
    end
  );

create policy docs_delete on storage.objects for delete to authenticated
  using (bucket_id = 'documentos-taller' and public.is_admin());

-- ---------------------------------------------------------------------
-- MEJORAS v2: costos por trabajo, cierre de órdenes y bloqueos
-- ---------------------------------------------------------------------

-- Importe (costo) de cada trabajo. Solo el administrador lo ve y lo edita.
create table if not exists public.item_costs (
  item_id     uuid primary key references public.work_items(id) on delete restrict,
  amount      numeric(12,2) not null default 0 check (amount >= 0),
  created_by  uuid references public.profiles(id),
  updated_by  uuid references public.profiles(id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

drop trigger if exists audit_item_costs on public.item_costs;
create trigger audit_item_costs before insert or update on public.item_costs
  for each row execute function public.tg_audit();

alter table public.item_costs enable row level security;
drop policy if exists item_costs_all on public.item_costs;
create policy item_costs_all on public.item_costs for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ¿La orden está finalizada o cancelada?
create or replace function public.order_is_final(p_order uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select status in ('finalizada','cancelada') from public.work_orders where id = p_order), false)
$$;

-- ¿La orden está CERRADA? = finalizada + al menos un pago + todo lo cobrado
-- (repuestos + costos por trabajo <= pagos)
create or replace function public.order_is_closed(p_order uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select o.status = 'finalizada'
       and pay.total > 0
       and (parts.total + costs.total) <= pay.total
    from public.work_orders o
    cross join lateral (select coalesce(sum(amount), 0) as total from public.payments where order_id = o.id) pay
    cross join lateral (select coalesce(sum(amount), 0) as total from public.parts_used where order_id = o.id) parts
    cross join lateral (
      select coalesce(sum(c.amount), 0) as total
      from public.item_costs c join public.work_items wi on wi.id = c.item_id
      where wi.order_id = o.id
    ) costs
    where o.id = p_order
  ), false)
$$;

-- Bloqueos: orden cerrada = solo consulta; orden finalizada = el técnico ya no modifica
create or replace function public.tg_lock_closed()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_order uuid; v_item uuid;
begin
  if auth.uid() is null or pg_trigger_depth() > 1 then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  if tg_op = 'INSERT' then
    if tg_table_name in ('work_items', 'parts_used', 'payments') then v_order := new.order_id;
    else v_item := new.item_id;
    end if;
  else
    if tg_table_name in ('work_items', 'parts_used', 'payments') then v_order := old.order_id;
    else v_item := old.item_id;
    end if;
  end if;

  if v_item is not null then
    select order_id into v_order from public.work_items where id = v_item;
  end if;

  if v_order is not null then
    if public.order_is_closed(v_order) then
      raise exception 'La orden ya está finalizada y cobrada: solo admite consulta.';
    end if;
    if not public.is_admin() and public.order_is_final(v_order) then
      raise exception 'Este trabajo ya fue finalizado por el administrador: solo admite consulta.';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

do $$
declare r record;
begin
  for r in select * from (values
      ('work_items',       'insert or update'),
      ('work_assignments', 'insert or update'),
      ('parts_used',       'insert or update or delete'),
      ('payments',         'insert or update'),
      ('item_costs',       'insert or update')
    ) as v(t, ev)
  loop
    execute format('drop trigger if exists lock_closed on public.%I', r.t);
    execute format('create trigger lock_closed before %s on public.%I
                    for each row execute function public.tg_lock_closed()', r.ev, r.t);
  end loop;
end $$;

-- Órdenes: una orden cerrada no se modifica
create or replace function public.tg_work_orders_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and pg_trigger_depth() = 1 and auth.uid() is not null
     and public.order_is_closed(old.id) then
    raise exception 'La orden ya está finalizada y cobrada: solo admite consulta.';
  end if;

  if not exists (select 1 from public.trucks t where t.id = new.truck_id and t.client_id = new.client_id) then
    raise exception 'El camión seleccionado no pertenece al cliente indicado.';
  end if;

  if tg_op = 'INSERT' then
    if auth.uid() is not null and not public.is_admin() then
      new.status := 'en_diagnostico';
      new.total_amount := null;
    end if;
    new.finished_at := null;
    return new;
  end if;

  if pg_trigger_depth() = 1 and auth.uid() is not null and not public.is_admin() then
    new.status := old.status;
    new.total_amount := old.total_amount;
    new.client_id := old.client_id;
    new.truck_id := old.truck_id;
  end if;
  new.entry_date := old.entry_date;

  if new.status = 'finalizada' and old.status <> 'finalizada' then
    if exists (select 1 from public.work_items wi where wi.order_id = new.id and wi.status <> 'finalizado') then
      raise exception 'No se puede finalizar la orden: existen trabajos pendientes, asignados o en proceso.';
    end if;
    new.finished_at := now();
  elsif new.status <> 'finalizada' then
    new.finished_at := null;
  end if;
  return new;
end $$;

-- Trabajos: no se agregan a órdenes finalizadas o canceladas
create or replace function public.tg_work_items_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null and public.order_is_final(new.order_id) then
      raise exception 'No se pueden agregar trabajos a una orden finalizada o cancelada. Reábrela primero.';
    end if;
    new.status := 'pendiente_asignacion';
  elsif pg_trigger_depth() = 1 then
    new.status := old.status;
    new.order_id := old.order_id;
  end if;
  return new;
end $$;

-- Repuestos: el técnico puede eliminar los suyos mientras el trabajo siga abierto
drop policy if exists parts_delete on public.parts_used;
create policy parts_delete on public.parts_used for delete to authenticated
  using (public.is_admin()
         or (item_id is not null and technician_id = auth.uid() and public.is_assigned_to_item(item_id)));

-- "Mis trabajos": ahora informa el estado de la orden (para mostrar el resumen)
drop function if exists public.my_jobs();
create function public.my_jobs()
returns table (
  assignment_id uuid, item_id uuid, order_id uuid, order_number bigint,
  plate text, brand text, model text,
  item_description text, item_notes text,
  assigned_at timestamptz, status text,
  assignment_notes text, result text,
  started_at timestamptz, finished_at timestamptz,
  order_status text
)
language sql stable security definer set search_path = public as $$
  select wa.id, wi.id, wo.id, wo.order_number,
         t.plate, t.brand, t.model,
         wi.description, wi.notes,
         wa.created_at, wa.status,
         wa.notes, wa.result,
         wa.started_at, wa.finished_at,
         wo.status
  from public.work_assignments wa
  join public.work_items  wi on wi.id = wa.item_id
  join public.work_orders wo on wo.id = wi.order_id
  join public.trucks      t  on t.id  = wo.truck_id
  where wa.technician_id = auth.uid()
    and wa.unassigned_at is null
    and wo.status <> 'cancelada'
    and public.current_role_name() = 'tecnico'
  order by wa.created_at desc
$$;
revoke all on function public.my_jobs() from public, anon;
grant execute on function public.my_jobs() to authenticated;
revoke all on function public.order_is_final(uuid)  from public, anon;
revoke all on function public.order_is_closed(uuid) from public, anon;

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

-- ---------------------------------------------------------------------
-- 8. PERMISOS PARA LA API DE SUPABASE
--    (Supabase ya no da acceso automático a las tablas nuevas; sin esto
--     la aplicación recibe "permission denied". La seguridad real la
--     siguen controlando las políticas RLS de arriba.)
-- ---------------------------------------------------------------------
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;

-- Listo. Ahora ejecuta el archivo 02_administrador.sql
