-- Mensajes de WhatsApp que llegan al número de Ferrepega (función whatsapp-respuestas, 12 dic 2026).
-- Solo la función (clave de servicio) y el panel (administradores) los ven.
create table if not exists public.whatsapp_entrantes (
  id            text primary key,                  -- id del mensaje en WhatsApp (evita procesarlo dos veces)
  recibido      timestamptz not null default now(),
  telefono      text not null,
  postulante_id uuid references public.postulantes(id) on delete set null,
  tipo          text,
  texto         text check (char_length(texto) <= 4000),
  datos         jsonb,                             -- lo que se sacó para la ficha
  cv_guardado   boolean not null default false
);
create index if not exists whatsapp_entrantes_tel_idx on public.whatsapp_entrantes (telefono, recibido desc);

alter table public.whatsapp_entrantes enable row level security;
revoke all on public.whatsapp_entrantes from anon, authenticated;
grant select on public.whatsapp_entrantes to authenticated;
drop policy if exists "admin lee whatsapp" on public.whatsapp_entrantes;
create policy "admin lee whatsapp" on public.whatsapp_entrantes
  for select to authenticated using (public.es_admin());

notify pgrst, 'reload schema';
