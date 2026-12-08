-- Ficha corta (pedido de JOSE, 8 dic 2026): el formulario web solo exige nombre, WhatsApp y cargo.
-- Comuna y años de experiencia pasan a ser opcionales; se preguntan después por WhatsApp.
alter table public.postulantes alter column comuna drop not null;
alter table public.postulantes alter column anos_experiencia drop not null;

notify pgrst, 'reload schema';
