-- =====================================================================
--  MEJORAS v2 — ejecuta este archivo UNA vez en Supabase > SQL Editor
--  (si ya tenías instalado el sistema). Se puede repetir sin problema.
-- =====================================================================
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

grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
