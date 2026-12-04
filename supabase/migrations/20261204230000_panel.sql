-- Ferrepega: permisos del panel privado (/panel).
-- Solo los correos de public.administradores, con sesión iniciada, pueden
-- leer postulaciones y solicitudes, cambiar su estado y notas, y abrir los CV.
-- El formulario público (anon) sigue igual: solo inserta.

create table if not exists public.administradores (
  email  text primary key check (email = lower(email)),
  creado timestamptz not null default now()
);
alter table public.administradores enable row level security;
revoke all on public.administradores from anon, authenticated;

insert into public.administradores (email) values ('josiadacz@gmail.com')
on conflict do nothing;

create or replace function public.es_admin() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.administradores a
    where a.email = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;
revoke all on function public.es_admin() from public, anon;
grant execute on function public.es_admin() to authenticated;

-- Postulantes: leer todo, editar solo estado y notas.
grant select on public.postulantes to authenticated;
grant update (estado, notas) on public.postulantes to authenticated;
drop policy if exists "admin lee postulantes" on public.postulantes;
create policy "admin lee postulantes" on public.postulantes
  for select to authenticated using (public.es_admin());
drop policy if exists "admin edita postulantes" on public.postulantes;
create policy "admin edita postulantes" on public.postulantes
  for update to authenticated using (public.es_admin()) with check (public.es_admin());

-- Solicitudes de ferreterías: lo mismo.
grant select on public.solicitudes_ferreterias to authenticated;
grant update (estado, notas) on public.solicitudes_ferreterias to authenticated;
drop policy if exists "admin lee solicitudes" on public.solicitudes_ferreterias;
create policy "admin lee solicitudes" on public.solicitudes_ferreterias
  for select to authenticated using (public.es_admin());
drop policy if exists "admin edita solicitudes" on public.solicitudes_ferreterias;
create policy "admin edita solicitudes" on public.solicitudes_ferreterias
  for update to authenticated using (public.es_admin()) with check (public.es_admin());

-- CV: el admin puede leerlos (para generar enlaces firmados de 5 minutos).
drop policy if exists "admin lee cv" on storage.objects;
create policy "admin lee cv" on storage.objects
  for select to authenticated
  using (bucket_id = 'curriculums' and public.es_admin());
