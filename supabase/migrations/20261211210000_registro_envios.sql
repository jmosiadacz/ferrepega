-- Registro de envíos de postulantes a ferreterías (pedido de JOSE, 11 dic 2026).
-- Cada vez que el panel manda una presentación ("Enviar a…"), la función
-- enviar-ficha guarda aquí a qué ferretería y a qué correo se envió, cuándo,
-- quién la mandó y el id del correo en Resend. El panel muestra este historial
-- en la tarjeta de cada postulante.
--
-- Solo las funciones crean filas (con la clave de servicio). Los administradores
-- del panel leen y pueden anotar a mano si hubo contratación. Si se borra un
-- postulante, se borran sus envíos. El seguimiento a los 7 días NO se programa
-- aquí: ver supabase/manual/programar_seguimiento.sql.

create table if not exists public.envios_postulantes (
  id               uuid primary key default gen_random_uuid(),
  creado           timestamptz not null default now(),
  postulante_id    uuid not null references public.postulantes (id) on delete cascade,
  solicitud_id     uuid references public.solicitudes_ferreterias (id) on delete set null,
  ferreteria       text check (ferreteria is null or char_length(ferreteria) <= 120),
  para             text not null check (char_length(para) <= 160),
  canal            text not null default 'correo' check (canal in ('correo', 'whatsapp')),
  incluir_contacto boolean not null default false,
  adjuntos         text[] not null default '{}',
  nota             text check (nota is null or char_length(nota) <= 1000),
  enviado_por      text check (enviado_por is null or char_length(enviado_por) <= 160),
  resend_id        text unique,
  -- Seguimiento de contratación (JOSE, 11 dic 2026): a los 7 días se le pregunta
  -- a la ferretería si contrató. El cobro es un pago único del 10 % del sueldo
  -- acordado más IVA, que se cobra apenas se confirma.
  seguimiento_token      uuid not null default gen_random_uuid() unique,
  seguimiento_enviado_en timestamptz,
  contratado             boolean,
  confirmado_en          timestamptz,
  confirmado_por         text check (confirmado_por is null or confirmado_por in ('ferreteria', 'panel')),
  sueldo_acordado        integer check (sueldo_acordado is null or sueldo_acordado between 100000 and 20000000),
  cobro_total            integer generated always as (round(sueldo_acordado * 0.119)::integer) stored
);
comment on table public.envios_postulantes is
  'Historial de presentaciones de postulantes a ferreterías (botón "Enviar a…" del panel).';

create index if not exists envios_postulante_idx on public.envios_postulantes (postulante_id, creado desc);
create index if not exists envios_solicitud_idx on public.envios_postulantes (solicitud_id);
create index if not exists envios_seguimiento_idx on public.envios_postulantes (creado)
  where contratado is null and seguimiento_enviado_en is null;

alter table public.envios_postulantes enable row level security;
revoke all on public.envios_postulantes from anon, authenticated;

grant select on public.envios_postulantes to authenticated;
drop policy if exists "admin lee envios" on public.envios_postulantes;
create policy "admin lee envios" on public.envios_postulantes
  for select to authenticated using (public.es_admin());

-- Desde el panel se puede anotar a mano la respuesta (si la ferretería avisó por WhatsApp).
grant update (contratado, confirmado_en, confirmado_por, sueldo_acordado) on public.envios_postulantes to authenticated;
drop policy if exists "admin edita envios" on public.envios_postulantes;
create policy "admin edita envios" on public.envios_postulantes
  for update to authenticated using (public.es_admin()) with check (public.es_admin());

notify pgrst, 'reload schema';
