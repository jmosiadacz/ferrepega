-- "¿Dónde nos viste?" (pedido de JOSE, 10 dic 2026): canal por el que llegó el postulante.
-- Opcional. Sirve para saber qué canal (Instagram, Facebook, TikTok, Yapo...) trae inscritos.
alter table public.postulantes
  add column if not exists donde_nos_vio text
  check (donde_nos_vio is null or char_length(donde_nos_vio) <= 40);

grant insert (donde_nos_vio) on public.postulantes to anon;

notify pgrst, 'reload schema';
