-- Aviso automático por WhatsApp a quien dejó su ficha incompleta (pedido de JOSE, 13 dic 2026).
-- La función aviso-fichas marca aquí a quién le mandó la plantilla, para no repetirla nunca.
alter table public.postulantes add column if not exists aviso_ficha_enviado timestamptz;
alter table public.postulantes add column if not exists aviso_ficha_resultado text
  check (char_length(aviso_ficha_resultado) <= 300);
comment on column public.postulantes.aviso_ficha_enviado is
  'Cuándo se le mandó por WhatsApp la plantilla completar_ficha_postulante. Vacío = no se le ha mandado.';
notify pgrst, 'reload schema';
