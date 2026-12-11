-- =====================================================================
--  PRIMER ADMINISTRADOR
--  1) Primero crea el usuario en: Supabase > Authentication > Users > Add user
--     (marca "Auto Confirm User").
--  2) Escribe ese MISMO correo abajo, en lugar de tu-correo@ejemplo.com
--  3) Pega este archivo en el SQL Editor y pulsa Run.
-- =====================================================================
do $$
declare
  v_correo text := 'tu-correo@ejemplo.com';   -- <<< CAMBIA SOLO ESTO
begin
  update public.profiles
     set role = 'admin',
         is_active = true,
         full_name = case when full_name = '' then 'Administrador' else full_name end
   where lower(email) = lower(v_correo);

  if not found then
    raise exception 'No se encontró ese correo. Verifica que el usuario exista en Authentication > Users y que el correo esté escrito igual.';
  end if;
end $$;
