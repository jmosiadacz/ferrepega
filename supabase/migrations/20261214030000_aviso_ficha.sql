-- Avisos para completar la ficha (pedido de JOSE, 13 y 14 dic 2026).
-- aviso_ficha_enviado: cuándo se le mandó el correo con su enlace (función aviso-fichas). Vacío = no se le ha mandado.
-- enlace_ficha_enviado: cuándo se le respondió por WhatsApp con su enlace (función whatsapp-respuestas). Una sola vez.
alter table public.postulantes add column if not exists aviso_ficha_enviado timestamptz;
alter table public.postulantes add column if not exists aviso_ficha_resultado text
  check (char_length(aviso_ficha_resultado) <= 300);
alter table public.postulantes add column if not exists enlace_ficha_enviado timestamptz;
notify pgrst, 'reload schema';
