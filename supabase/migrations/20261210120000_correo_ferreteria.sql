-- Correo de la ferretería que pide personal (pedido de JOSE, 10 dic 2026).
-- Sirve para enviarle la respuesta automática de agradecimiento.
alter table public.solicitudes_ferreterias
  add column if not exists correo text
  check (correo is null or (char_length(correo) <= 160 and correo ~* '^[^@\s]+@[^@\s]+\.[a-z]{2,}$'));

grant insert (correo) on public.solicitudes_ferreterias to anon;

notify pgrst, 'reload schema';
