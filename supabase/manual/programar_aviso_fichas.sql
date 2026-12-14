-- Programa la función aviso-fichas cada 30 minutos con pg_cron + pg_net.
-- NO se aplica solo: se corre a mano en Supabase > SQL Editor cuando JOSE dé el sí para encender.
-- Antes: guardar en Vault la clave de servicio con el nombre 'service_role_key'.
--   select vault.create_secret('<clave de servicio>', 'service_role_key');
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'aviso-fichas-correo-cada-30-min',
  '*/30 * * * *',
  $$
  select net.http_post(
    url := 'https://vweeqvaoxbxhthxotdts.supabase.co/functions/v1/aviso-fichas',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key')
    ),
    body := '{}'::jsonb
  );
  $$
);

-- Para apagarlo:  select cron.unschedule('aviso-fichas-correo-cada-30-min');
