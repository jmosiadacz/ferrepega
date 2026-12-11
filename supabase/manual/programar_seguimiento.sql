-- Programa el seguimiento de contratación: una vez al día (10:00 de Chile, 13:00 UTC)
-- llama a la función seguimiento-contratacion, que escribe a las ferreterías con
-- presentaciones de hace 7 días o más que aún no responden.
--
-- NO está en migrations a propósito: al correr esto se empiezan a mandar correos
-- reales a ferreterías. Correrlo en SQL Editor solo cuando se quiera activar.
-- Usa el mismo secreto de Vault que el aviso de registro ('webhook_secreto').
-- Para apagarlo: select cron.unschedule('seguimiento-contratacion');
create extension if not exists pg_cron;

select cron.schedule(
  'seguimiento-contratacion',
  '0 13 * * *',
  $$
  select net.http_post(
    url := 'https://vweeqvaoxbxhthxotdts.supabase.co/functions/v1/seguimiento-contratacion',
    body := '{}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-webhook-secreto', (select decrypted_secret from vault.decrypted_secrets where name = 'webhook_secreto' limit 1)
    ),
    timeout_milliseconds := 60000
  );
  $$
);
