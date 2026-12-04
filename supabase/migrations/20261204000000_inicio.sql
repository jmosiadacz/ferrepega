-- Ferrepega: tablas, permisos y bucket de currículum.
-- Se corre una vez en Supabase > SQL Editor (o con `supabase db push`).
--
-- Regla de seguridad: el sitio usa la clave pública "anon", que SOLO puede
-- insertar. Nadie desde internet puede leer, editar ni borrar registros.
-- Tú los ves en el panel de Supabase (Table Editor), que entra con tu cuenta.

-- ---------- Postulantes ----------
create table if not exists public.postulantes (
  id                  uuid primary key default gen_random_uuid(),
  creado              timestamptz not null default now(),
  nombre              text not null check (char_length(nombre) between 2 and 120),
  telefono            text not null check (telefono ~ '^\+56[0-9]{9}$'),
  comuna              text not null check (char_length(comuna) between 2 and 60),
  cargo               text not null check (char_length(cargo) between 2 and 80),
  anos_experiencia    smallint not null check (anos_experiencia between 0 and 60),
  ultimo_trabajo      text not null check (char_length(ultimo_trabajo) <= 160),
  licencia_clase      text check (char_length(licencia_clase) <= 10),
  licencia_vigente    boolean,
  productos           text check (char_length(productos) <= 200),
  disponibilidad      text not null check (char_length(disponibilidad) <= 80),
  sueldo_esperado     integer check (sueldo_esperado between 0 and 20000000),
  cv_path             text check (cv_path is null or cv_path ~ '^[0-9]{4}-[0-9]{2}/[0-9a-f-]{36}\.pdf$'),
  origen              text not null default 'web'
                        check (origen in ('web', 'whatsapp', 'cartel', 'referido')),
  estado              text not null default 'nuevo'
                        check (estado in ('nuevo', 'contactado', 'presentado', 'contratado', 'descartado')),
  consentimiento_texto text not null check (char_length(consentimiento_texto) between 20 and 600),
  notas               text
);
comment on table public.postulantes is 'Base de postulantes. Misma estructura que la planilla "Ferrepega - Base de postulantes".';

create index if not exists postulantes_creado_idx on public.postulantes (creado desc);
create index if not exists postulantes_cargo_idx on public.postulantes (cargo);

-- ---------- Solicitudes de ferreterías ----------
create table if not exists public.solicitudes_ferreterias (
  id          uuid primary key default gen_random_uuid(),
  creado      timestamptz not null default now(),
  ferreteria  text not null check (char_length(ferreteria) between 2 and 120),
  contacto    text not null check (char_length(contacto) between 2 and 120),
  telefono    text not null check (telefono ~ '^\+56[0-9]{9}$'),
  comuna      text not null check (char_length(comuna) between 2 and 60),
  cargo       text not null check (char_length(cargo) between 2 and 80),
  detalles    text check (char_length(detalles) <= 1500),
  estado      text not null default 'nueva'
                check (estado in ('nueva', 'contactada', 'con_candidatos', 'cerrada', 'descartada')),
  notas       text
);
create index if not exists solicitudes_creado_idx on public.solicitudes_ferreterias (creado desc);

-- ---------- Permisos: anon solo inserta, y solo columnas del formulario ----------
alter table public.postulantes enable row level security;
alter table public.solicitudes_ferreterias enable row level security;

revoke all on public.postulantes from anon, authenticated;
revoke all on public.solicitudes_ferreterias from anon, authenticated;

grant insert (nombre, telefono, comuna, cargo, anos_experiencia, ultimo_trabajo,
              licencia_clase, licencia_vigente, productos, disponibilidad,
              sueldo_esperado, cv_path, consentimiento_texto)
  on public.postulantes to anon;
grant insert (ferreteria, contacto, telefono, comuna, cargo, detalles)
  on public.solicitudes_ferreterias to anon;

drop policy if exists "formulario web inserta" on public.postulantes;
create policy "formulario web inserta" on public.postulantes
  for insert to anon with check (origen = 'web' and estado = 'nuevo');

drop policy if exists "formulario web inserta" on public.solicitudes_ferreterias;
create policy "formulario web inserta" on public.solicitudes_ferreterias
  for insert to anon with check (estado = 'nueva');

-- ---------- Bucket privado para currículum ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('curriculums', 'curriculums', false, 5242880, array['application/pdf'])
on conflict (id) do update
  set public = false, file_size_limit = 5242880, allowed_mime_types = array['application/pdf'];

-- anon puede subir un PDF nuevo, pero no listar, descargar, reemplazar ni borrar.
drop policy if exists "formulario web sube cv" on storage.objects;
create policy "formulario web sube cv" on storage.objects
  for insert to anon
  with check (
    bucket_id = 'curriculums'
    and name ~ '^[0-9]{4}-[0-9]{2}/[0-9a-f-]{36}\.pdf$'
  );
