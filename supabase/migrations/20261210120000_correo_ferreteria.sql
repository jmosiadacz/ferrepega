-- Correo de la ferretería (pedido de JOSE, 10 dic 2026): se usa para la respuesta automática.
alter table public.solicitudes_ferreterias
  add column if not exists correo text;
alter table public.solicitudes_ferreterias
  drop constraint if exists solicitudes_ferreterias_correo_check;
alter table public.solicitudes_ferreterias
  add constraint solicitudes_ferreterias_correo_check
  check (correo is null or (char_length(correo) <= 160 and correo ~* '^[^@\s]+@[^@\s]+\.[a-z]{2,}$'));
grant insert (correo) on public.solicitudes_ferreterias to anon;

notify pgrst, 'reload schema';
