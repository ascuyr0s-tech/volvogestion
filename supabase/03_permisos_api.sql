-- Ejecuta este archivo UNA vez si ya habías ejecutado una versión anterior de 01_esquema.sql
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
