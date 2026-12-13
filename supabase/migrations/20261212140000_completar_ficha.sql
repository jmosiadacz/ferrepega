-- Completar ficha por enlace personal (pedido de JOSE, 12 dic 2026).
-- Cada postulante tiene un enlace secreto: https://ferrepega.cl/completar/#<token_ficha>
-- La página muestra solo las preguntas que faltan y guarda las respuestas en su misma fila.
-- La clave pública (anon) sigue sin poder leer ni editar la tabla: solo llama a estas dos funciones,
-- que conocen una sola fila por su token y solo rellenan campos vacíos.

alter table public.postulantes
  add column if not exists token_ficha uuid not null default gen_random_uuid();
create unique index if not exists postulantes_token_ficha_idx on public.postulantes (token_ficha);

alter table public.postulantes
  add column if not exists ficha_completada timestamptz;
comment on column public.postulantes.token_ficha is
  'Enlace personal para completar la ficha: /completar/#<token>. Solo lo ve el panel.';
comment on column public.postulantes.ficha_completada is
  'Cuándo el postulante completó datos por su enlace personal.';

-- Qué le falta a un postulante. Devuelve solo su primer nombre, el cargo y la lista de campos vacíos.
create or replace function public.ficha_pendiente(p_token uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'nombre', split_part(trim(p.nombre), ' ', 1),
    'cargo', p.cargo,
    'chofer', p.cargo = 'Chofer',
    'falta', array_remove(array[
      case when coalesce(trim(p.comuna), '') = '' then 'comuna' end,
      case when p.anos_experiencia is null then 'anos_experiencia' end,
      case when coalesce(trim(p.ultimo_trabajo), '') = '' then 'ultimo_trabajo' end,
      case when p.cargo = 'Chofer' and coalesce(p.licencia_clase, '') = '' then 'licencia' end,
      case when p.cargo <> 'Chofer' and coalesce(trim(p.productos), '') = '' then 'productos' end,
      case when coalesce(trim(p.disponibilidad), '') = '' then 'disponibilidad' end,
      case when p.sueldo_esperado is null then 'sueldo_esperado' end
    ], null)
  )
  from public.postulantes p
  where p.token_ficha = p_token and p.estado <> 'descartado';
$$;

-- Guarda las respuestas. Solo rellena campos que estén vacíos (no pisa lo que ya había),
-- y también en las otras postulaciones vigentes del mismo teléfono (quien postuló a dos cargos).
create or replace function public.completar_ficha(p_token uuid, p_datos jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_tel     text;
  v_comuna  text := nullif(left(trim(coalesce(p_datos ->> 'comuna', '')), 60), '');
  v_ultimo  text := nullif(left(trim(coalesce(p_datos ->> 'ultimo_trabajo', '')), 160), '');
  v_prod    text := nullif(left(trim(coalesce(p_datos ->> 'productos', '')), 200), '');
  v_disp    text := nullif(left(trim(coalesce(p_datos ->> 'disponibilidad', '')), 80), '');
  v_clase   text := nullif(trim(coalesce(p_datos ->> 'licencia_clase', '')), '');
  v_vigente boolean;
  v_anos    smallint;
  v_sueldo  integer;
  v_n       integer;
begin
  select telefono into v_tel from public.postulantes
   where token_ficha = p_token and estado <> 'descartado';
  if v_tel is null then
    raise exception 'enlace no válido' using errcode = 'P0002';
  end if;

  if v_comuna is not null and char_length(v_comuna) < 2 then v_comuna := null; end if;
  if v_clase is not null and v_clase not in ('B','A1','A2','A3','A4','A5','C','D','Otra') then v_clase := null; end if;
  if (p_datos ->> 'licencia_vigente') in ('si', 'true') then v_vigente := true;
  elsif (p_datos ->> 'licencia_vigente') in ('no', 'false') then v_vigente := false; end if;
  if coalesce(p_datos ->> 'anos_experiencia', '') ~ '^[0-9]{1,2}$'
     and (p_datos ->> 'anos_experiencia')::int <= 60 then
    v_anos := (p_datos ->> 'anos_experiencia')::smallint;
  end if;
  if coalesce(p_datos ->> 'sueldo_esperado', '') ~ '^[0-9]{3,8}$'
     and (p_datos ->> 'sueldo_esperado')::int between 100000 and 20000000 then
    v_sueldo := (p_datos ->> 'sueldo_esperado')::int;
  end if;

  if v_comuna is null and v_anos is null and v_ultimo is null and v_prod is null
     and v_disp is null and v_clase is null and v_sueldo is null then
    raise exception 'sin datos' using errcode = '22023';
  end if;

  update public.postulantes p set
    comuna           = coalesce(nullif(trim(p.comuna), ''), v_comuna, p.comuna),
    anos_experiencia = coalesce(p.anos_experiencia, v_anos),
    ultimo_trabajo   = coalesce(nullif(trim(p.ultimo_trabajo), ''), v_ultimo, p.ultimo_trabajo),
    licencia_clase   = case when p.cargo = 'Chofer' then coalesce(nullif(p.licencia_clase, ''), v_clase, p.licencia_clase) else p.licencia_clase end,
    licencia_vigente = case when p.cargo = 'Chofer' then coalesce(p.licencia_vigente, v_vigente) else p.licencia_vigente end,
    productos        = case when p.cargo <> 'Chofer' then coalesce(nullif(trim(p.productos), ''), v_prod, p.productos) else p.productos end,
    disponibilidad   = coalesce(nullif(trim(p.disponibilidad), ''), v_disp, p.disponibilidad),
    sueldo_esperado  = coalesce(p.sueldo_esperado, v_sueldo),
    ficha_completada = now()
  where p.telefono = v_tel and p.estado <> 'descartado';
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', true, 'filas', v_n);
end;
$$;

revoke all on function public.ficha_pendiente(uuid) from public;
revoke all on function public.completar_ficha(uuid, jsonb) from public;
grant execute on function public.ficha_pendiente(uuid) to anon, authenticated;
grant execute on function public.completar_ficha(uuid, jsonb) to anon, authenticated;
-- La función whatsapp-respuestas las llama con la clave de servicio.
grant execute on function public.ficha_pendiente(uuid) to service_role;
grant execute on function public.completar_ficha(uuid, jsonb) to service_role;

notify pgrst, 'reload schema';
