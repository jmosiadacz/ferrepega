-- Dispara la función aviso-registro en cada inscripción nueva (JOSE, 10 dic 2026).
-- La función avisa al equipo y responde al inscrito por correo (Resend).
-- El secreto del webhook vive en Vault con el nombre 'webhook_secreto'
-- (crear con: select vault.create_secret('<texto>', 'webhook_secreto');) y
-- debe ser igual al secret WEBHOOK_SECRETO de la función.
create extension if not exists pg_net with schema extensions;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create or replace function private.aviso_registro() returns trigger
language plpgsql security definer set search_path = '' as $f$
begin
  perform net.http_post(
    url := 'https://vweeqvaoxbxhthxotdts.supabase.co/functions/v1/aviso-registro',
    body := jsonb_build_object('type', 'INSERT', 'table', tg_table_name, 'record', to_jsonb(new)),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-webhook-secreto', (select decrypted_secret from vault.decrypted_secrets where name = 'webhook_secreto' limit 1)
    ),
    timeout_milliseconds := 10000
  );
  return new;
end
$f$;
revoke all on function private.aviso_registro() from public, anon, authenticated;

drop trigger if exists aviso_registro on public.postulantes;
create trigger aviso_registro after insert on public.postulantes
  for each row execute function private.aviso_registro();
drop trigger if exists aviso_registro on public.solicitudes_ferreterias;
create trigger aviso_registro after insert on public.solicitudes_ferreterias
  for each row execute function private.aviso_registro();
