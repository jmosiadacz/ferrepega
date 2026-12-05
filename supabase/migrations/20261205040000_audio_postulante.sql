-- Audio de presentación opcional del postulante (pedido de JOSE, 5 dic 2026).
alter table public.postulantes
  add column if not exists audio_path text
  check (audio_path is null or audio_path ~ '^[0-9]{4}-[0-9]{2}/[0-9a-f-]{36}\.(webm|ogg|m4a|aac|mp3|wav)$');
grant insert (audio_path) on public.postulantes to anon;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('audios', 'audios', false, 5242880,
        array['audio/webm','audio/ogg','audio/mp4','audio/x-m4a','audio/aac','audio/mpeg','audio/wav','audio/x-wav'])
on conflict (id) do update
  set public = false, file_size_limit = 5242880, allowed_mime_types = excluded.allowed_mime_types;

-- anon sube un audio nuevo, pero no puede listar, escuchar, reemplazar ni borrar.
drop policy if exists "formulario web sube audio" on storage.objects;
create policy "formulario web sube audio" on storage.objects
  for insert to anon
  with check (
    bucket_id = 'audios'
    and name ~ '^[0-9]{4}-[0-9]{2}/[0-9a-f-]{36}\.(webm|ogg|m4a|aac|mp3|wav)$'
  );

drop policy if exists "admin escucha audio" on storage.objects;
create policy "admin escucha audio" on storage.objects
  for select to authenticated
  using (bucket_id = 'audios' and public.es_admin());

notify pgrst, 'reload schema';
