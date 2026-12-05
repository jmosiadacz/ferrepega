-- Correo electrónico opcional del postulante (pedido de JOSE, 5 dic 2026).
alter table public.postulantes
  add column if not exists correo text
  check (correo is null or (char_length(correo) <= 160 and correo ~* '^[^@\s]+@[^@\s]+\.[a-z]{2,}$'));

grant insert (correo) on public.postulantes to anon;
