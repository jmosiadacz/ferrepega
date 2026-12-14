-- Consentimiento (JOSE, 14 dic 2026: "si agrégalo"). Texto vigente con currículum y audio, fecha en que aceptó,
-- y quien postuló con el texto anterior lo acepta al completar su ficha.
-- Arreglo: el panel no podía marcar "Enlace enviado" (403): authenticated solo podía editar estado y notas.

alter table public.postulantes add column if not exists consentimiento_fecha timestamptz;
update public.postulantes set consentimiento_fecha = creado where consentimiento_fecha is null and consentimiento_texto is not null;
alter table public.postulantes alter column consentimiento_fecha set default now();
comment on column public.postulantes.consentimiento_fecha is 'Cuándo aceptó el texto guardado en consentimiento_texto';

-- El mismo texto que config.js (textos.consentimiento). Si cambia, cambiar los dos.
create or replace function public.consentimiento_vigente()
returns text language sql immutable set search_path = ''
as $$ select 'Autorizo a Ferrepega a guardar mis datos, mi currículum y mi audio, y a mostrarlos solo a ferreterías registradas que buscan personal. Puedo pedir que los borren cuando quiera escribiendo BORRAR al WhatsApp de Ferrepega, +56 9 5528 4862.'::text $$;
grant execute on function public.consentimiento_vigente() to anon, authenticated, service_role;

grant update (enlace_ficha_enviado) on public.postulantes to authenticated;
grant select (consentimiento_fecha) on public.postulantes to authenticated;

-- Ferreterías (JOSE: "para todos los inscritos"): su propio texto, guardado con la fecha.
alter table public.solicitudes_ferreterias add column if not exists consentimiento_texto text
  check (char_length(consentimiento_texto) <= 500);
alter table public.solicitudes_ferreterias add column if not exists consentimiento_fecha timestamptz;
alter table public.solicitudes_ferreterias alter column consentimiento_fecha set default now();
grant insert (consentimiento_texto) on public.solicitudes_ferreterias to anon;
grant select (consentimiento_texto, consentimiento_fecha) on public.solicitudes_ferreterias to authenticated;
-- El panel registra cuando la ferretería autoriza por WhatsApp.
grant update (consentimiento_texto, consentimiento_fecha) on public.solicitudes_ferreterias to authenticated;

create or replace function public.ficha_pendiente(p_token uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'nombre', split_part(trim(p.nombre), ' ', 1),
    'cargo', p.cargo,
    'chofer', p.cargo = 'Chofer',
    'pide_consentimiento', p.consentimiento_fecha is null or p.consentimiento_texto is distinct from public.consentimiento_vigente(),
    'consentimiento', public.consentimiento_vigente(),
    'falta', array_remove(array[
      case when coalesce(trim(p.comuna), '') = '' then 'comuna' end,
      case when p.anos_experiencia is null then 'anos_experiencia' end,
      case when coalesce(trim(p.ultimo_trabajo), '') = '' then 'ultimo_trabajo' end,
      case when p.cargo = 'Chofer' and coalesce(p.licencia_clase, '') = '' then 'licencia' end,
      case when p.cargo <> 'Chofer' and coalesce(trim(p.productos), '') = '' then 'productos' end,
      case when coalesce(trim(p.disponibilidad), '') = '' then 'disponibilidad' end,
      case when p.sueldo_esperado is null then 'sueldo_esperado' end,
      case when coalesce(p.cv_path, '') = '' then 'cv' end,
      case when coalesce(p.audio_path, '') = '' then 'audio' end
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
  v_cv      text := nullif(trim(coalesce(p_datos ->> 'cv_path', '')), '');
  v_audio   text := nullif(trim(coalesce(p_datos ->> 'audio_path', '')), '');
  v_acepta  boolean := coalesce(p_datos ->> 'consentimiento', '') = 'si';
  v_pide    boolean;
  v_datos   boolean;
begin
  select telefono, (consentimiento_fecha is null or consentimiento_texto is distinct from public.consentimiento_vigente())
    into v_tel, v_pide from public.postulantes
   where token_ficha = p_token and estado <> 'descartado';
  if v_tel is null then
    raise exception 'enlace no válido' using errcode = 'P0002';
  end if;
  -- Quien postuló con el texto anterior tiene que aceptar el texto vigente para guardar.
  if v_pide and not v_acepta then
    raise exception 'falta consentimiento' using errcode = '22023';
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

  -- Currículum y audio: solo un archivo recién subido con la forma que usa el sitio,
  -- que exista en su bucket y que no esté ya en otra postulación (no se puede apuntar al archivo de otro).
  if v_cv is not null and (
       v_cv !~ '^[0-9]{4}-[0-9]{2}/[0-9a-f-]{36}\.pdf$'
       or not exists (select 1 from storage.objects o where o.bucket_id = 'curriculums' and o.name = v_cv
                       and o.created_at > now() - interval '1 day')
       or exists (select 1 from public.postulantes x where x.cv_path = v_cv)) then
    v_cv := null;
  end if;
  if v_audio is not null and (
       v_audio !~ '^[0-9]{4}-[0-9]{2}/[0-9a-f-]{36}\.(webm|ogg|m4a|aac|mp3|wav)$'
       or not exists (select 1 from storage.objects o where o.bucket_id = 'audios' and o.name = v_audio
                       and o.created_at > now() - interval '1 day')
       or exists (select 1 from public.postulantes x where x.audio_path = v_audio)) then
    v_audio := null;
  end if;

  v_datos := not (v_comuna is null and v_anos is null and v_ultimo is null and v_prod is null
     and v_disp is null and v_clase is null and v_sueldo is null and v_cv is null and v_audio is null);
  -- Sin datos nuevos solo se acepta si viene a dar el consentimiento (ficha ya completa).
  if not v_datos and not (v_pide and v_acepta) then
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
    cv_path          = coalesce(nullif(p.cv_path, ''), v_cv, p.cv_path),
    audio_path       = coalesce(nullif(p.audio_path, ''), v_audio, p.audio_path),
    consentimiento_texto = case when v_acepta then public.consentimiento_vigente() else p.consentimiento_texto end,
    consentimiento_fecha = case when v_acepta then now() else p.consentimiento_fecha end,
    ficha_completada = case when v_datos then now() else p.ficha_completada end
  where p.telefono = v_tel and p.estado <> 'descartado';
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', true, 'filas', v_n);
end;
$$;

notify pgrst, 'reload schema';
