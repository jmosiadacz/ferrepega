-- Asistente de postulación por WhatsApp (preparado el 5 dic 2026, sin aplicar).
-- Se aplica recién cuando JOSE decida activar el asistente tras la evaluación del piloto.
-- No cambia nada de lo que hace el formulario web.

-- 1. Postulantes que llegan por WhatsApp.
--    La conversación no pregunta años de experiencia (la pregunta 3 pide el último trabajo
--    en texto libre), así que la columna pasa a ser opcional. El formulario web la sigue mandando.
alter table public.postulantes alter column anos_experiencia drop not null;

--    Respuestas completas de la conversación, tal como las escribió la persona.
alter table public.postulantes add column if not exists respuestas jsonb;

--    El CV por WhatsApp puede llegar como PDF o como foto.
alter table public.postulantes drop constraint if exists postulantes_cv_path_check;
alter table public.postulantes add constraint postulantes_cv_path_check
  check (cv_path is null or cv_path ~ '^[0-9]{4}-[0-9]{2}/[0-9a-f-]{36}\.(pdf|jpg|png)$');

update storage.buckets
  set allowed_mime_types = array['application/pdf', 'image/jpeg', 'image/png']
  where id = 'curriculums';
-- La política del formulario web (anon) sigue aceptando solo .pdf: no se toca.

-- 2. Estado de cada conversación. Solo la Edge Function (clave de servicio) la lee y escribe.
create table if not exists public.whatsapp_sesiones (
  telefono      text primary key,              -- wa_id, ej. 56912345678
  paso          text not null default 'nuevo',
  datos         jsonb not null default '{}'::jsonb,
  nombre_perfil text,
  creado        timestamptz not null default now(),
  actualizado   timestamptz not null default now()
);
comment on table public.whatsapp_sesiones is
  'Conversaciones del asistente de WhatsApp. Las abandonadas se borran a los 30 días.';

-- 3. Ids de mensajes ya atendidos, para no responder dos veces el mismo aviso.
create table if not exists public.whatsapp_mensajes (
  id       text primary key,
  recibido timestamptz not null default now()
);

alter table public.whatsapp_sesiones enable row level security;
alter table public.whatsapp_mensajes enable row level security;
revoke all on public.whatsapp_sesiones from anon, authenticated;
revoke all on public.whatsapp_mensajes from anon, authenticated;

notify pgrst, 'reload schema';
