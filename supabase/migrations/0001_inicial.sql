-- Greenpark · control de obra, cuadrillas y bodega
-- Esquema inicial. Ejecutar completo en Supabase > SQL Editor.

create extension if not exists pg_trgm with schema public;
create extension if not exists unaccent with schema public;

-- ---------------------------------------------------------------
-- Usuarios y obras
-- ---------------------------------------------------------------
create type rol_usuario as enum ('admin', 'residente', 'bodeguero');

create table perfiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nombre text not null default '',
  usuario text unique,
  rol rol_usuario not null default 'residente',
  activo boolean not null default true,
  creado_en timestamptz not null default now()
);

create table obras (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  ubicacion text,
  cliente text,
  activa boolean not null default true,
  creado_en timestamptz not null default now()
);

-- Qué usuarios trabajan en qué obra (el admin ve todas)
create table obra_usuarios (
  obra_id uuid not null references obras (id) on delete cascade,
  usuario_id uuid not null references perfiles (id) on delete cascade,
  primary key (obra_id, usuario_id)
);

-- Crea el perfil al registrar un usuario en Supabase Auth.
-- El primer usuario del sistema queda como admin.
create or replace function crear_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into perfiles (id, nombre, usuario, rol)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'nombre', split_part(new.email, '@', 1)),
    split_part(new.email, '@', 1),
    case when (select count(*) from perfiles) = 0 then 'admin'::rol_usuario else 'residente'::rol_usuario end
  );
  return new;
end $$;

create trigger al_crear_usuario after insert on auth.users
  for each row execute function crear_perfil();

create or replace function mi_rol() returns rol_usuario
language sql stable security definer set search_path = public as $$
  select rol from perfiles where id = auth.uid() and activo
$$;

create or replace function es_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(mi_rol() = 'admin', false)
$$;

create or replace function en_obra(o uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select es_admin() or exists (
    select 1 from obra_usuarios ou join perfiles p on p.id = ou.usuario_id
    where ou.obra_id = o and ou.usuario_id = auth.uid() and p.activo
  )
$$;

-- ---------------------------------------------------------------
-- Personal y rubros
-- ---------------------------------------------------------------
create table trabajadores (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  cedula text,
  cargo text,            -- albañil, peón, fierrero, maestro, etc.
  telefono text,
  activo boolean not null default true,
  creado_en timestamptz not null default now()
);

create table rubros (
  id uuid primary key default gen_random_uuid(),
  obra_id uuid not null references obras (id) on delete cascade,
  codigo text,
  nombre text not null,
  unidad text not null,
  cantidad_presupuestada numeric,
  precio_unitario numeric,
  rendimiento_referencia numeric, -- cantidad por jornada de 8 h por persona
  activo boolean not null default true,
  creado_en timestamptz not null default now()
);
create index on rubros (obra_id);

-- ---------------------------------------------------------------
-- Jornada diaria: apertura en la mañana, cierre en la tarde
-- ---------------------------------------------------------------
create type estado_jornada as enum ('abierta', 'cerrada');

create table jornadas (
  id uuid primary key default gen_random_uuid(),
  obra_id uuid not null references obras (id) on delete cascade,
  fecha date not null,
  estado estado_jornada not null default 'abierta',
  clima text,
  observaciones text,
  abierta_por uuid references perfiles (id),
  abierta_en timestamptz not null default now(),
  cerrada_por uuid references perfiles (id),
  cerrada_en timestamptz,
  unique (obra_id, fecha)
);

-- Una cuadrilla = uno o más trabajadores en una actividad (rubro) ese día
create table cuadrillas (
  id uuid primary key default gen_random_uuid(),
  jornada_id uuid not null references jornadas (id) on delete cascade,
  rubro_id uuid not null references rubros (id),
  frente text,                 -- ubicación: eje, piso, bloque
  actividad text,              -- detalle de lo que hacen
  avance numeric,              -- cantidad ejecutada al cierre (unidad del rubro)
  foto_path text,
  nota_cierre text,
  creado_en timestamptz not null default now()
);
create index on cuadrillas (jornada_id);
create index on cuadrillas (rubro_id);

create table cuadrilla_miembros (
  cuadrilla_id uuid not null references cuadrillas (id) on delete cascade,
  trabajador_id uuid not null references trabajadores (id),
  horas numeric not null default 8,
  avance_manual numeric,       -- si el residente corrige a mano el reparto
  primary key (cuadrilla_id, trabajador_id)
);
create index on cuadrilla_miembros (trabajador_id);

-- Avance individual: el avance de la cuadrilla repartido por horas de cada miembro
create view avance_individual with (security_invoker = true) as
select
  j.obra_id, j.fecha, j.estado, c.id as cuadrilla_id, c.rubro_id,
  m.trabajador_id, m.horas,
  coalesce(
    m.avance_manual,
    c.avance * m.horas / nullif(sum(m.horas) over (partition by c.id), 0)
  ) as avance
from cuadrilla_miembros m
join cuadrillas c on c.id = m.cuadrilla_id
join jornadas j on j.id = c.jornada_id;

-- ---------------------------------------------------------------
-- Catálogo de materiales y bodega
-- ---------------------------------------------------------------
create type estado_material as enum ('activo', 'pendiente', 'inactivo');

create table materiales (
  id uuid primary key default gen_random_uuid(),
  codigo text unique,
  nombre text not null,
  categoria text,
  unidad text not null default 'u',
  sinonimos text[] not null default '{}', -- nombres de proveedores / facturas
  foto_path text,
  estado estado_material not null default 'activo',
  ultimo_precio numeric,
  ultimo_proveedor text,
  fecha_ultima_compra date,
  creado_por uuid references perfiles (id),
  creado_en timestamptz not null default now()
);

create or replace function texto_busqueda(nombre text, sinonimos text[]) returns text
language sql immutable as $$
  select lower(public.unaccent('public.unaccent', coalesce(nombre, '') || ' ' || coalesce(array_to_string(sinonimos, ' '), '')))
$$;
create index materiales_busqueda on materiales using gin (texto_busqueda(nombre, sinonimos) gin_trgm_ops);

-- Búsqueda tolerante a errores de escritura ("sement guapan" encuentra "Cemento Guapan 50 kg")
create or replace function buscar_materiales(q text, limite int default 20)
returns setof materiales
language sql stable as $$
  select m.* from materiales m
  where m.estado <> 'inactivo'
    and (m.estado = 'activo' or m.creado_por = auth.uid() or es_admin())
    and (
      q is null or q = ''
      or texto_busqueda(m.nombre, m.sinonimos) % lower(unaccent(q))
      or word_similarity(lower(unaccent(q)), texto_busqueda(m.nombre, m.sinonimos)) > 0.35
      or texto_busqueda(m.nombre, m.sinonimos) like '%' || lower(unaccent(q)) || '%'
      or m.codigo ilike q || '%'
    )
  order by word_similarity(lower(unaccent(coalesce(q, ''))), texto_busqueda(m.nombre, m.sinonimos)) desc, m.nombre
  limit limite
$$;

create type estado_requerimiento as enum ('borrador', 'enviado', 'cotizando', 'atendido', 'anulado');

create table requerimientos (
  id uuid primary key default gen_random_uuid(),
  numero serial,
  obra_id uuid not null references obras (id),
  fecha date not null default current_date,
  fecha_necesaria date,
  estado estado_requerimiento not null default 'borrador',
  nota text,
  creado_por uuid references perfiles (id) default auth.uid(),
  creado_en timestamptz not null default now(),
  enviado_en timestamptz
);

create table requerimiento_items (
  id uuid primary key default gen_random_uuid(),
  requerimiento_id uuid not null references requerimientos (id) on delete cascade,
  material_id uuid not null references materiales (id),
  cantidad numeric not null check (cantidad > 0),
  nota text
);
create index on requerimiento_items (requerimiento_id);

-- Preparado para inventario (entradas por compra, salidas a obra). Aún no se usa en la app.
create type tipo_movimiento as enum ('entrada', 'salida', 'ajuste');
create table movimientos_inventario (
  id uuid primary key default gen_random_uuid(),
  obra_id uuid not null references obras (id),
  material_id uuid not null references materiales (id),
  tipo tipo_movimiento not null,
  cantidad numeric not null,
  costo_unitario numeric,
  referencia text,          -- número de factura, guía, requerimiento
  fecha date not null default current_date,
  creado_por uuid references perfiles (id) default auth.uid(),
  creado_en timestamptz not null default now()
);

-- ---------------------------------------------------------------
-- Seguridad por filas (RLS)
-- ---------------------------------------------------------------
alter table perfiles enable row level security;
alter table obras enable row level security;
alter table obra_usuarios enable row level security;
alter table trabajadores enable row level security;
alter table rubros enable row level security;
alter table jornadas enable row level security;
alter table cuadrillas enable row level security;
alter table cuadrilla_miembros enable row level security;
alter table materiales enable row level security;
alter table requerimientos enable row level security;
alter table requerimiento_items enable row level security;
alter table movimientos_inventario enable row level security;

-- perfiles: cada uno ve el suyo; el admin ve y edita todos
create policy perfiles_leer on perfiles for select using (id = auth.uid() or es_admin());
create policy perfiles_admin on perfiles for update using (es_admin());

-- obras
create policy obras_leer on obras for select using (en_obra(id));
create policy obras_admin on obras for all using (es_admin()) with check (es_admin());
create policy obra_usuarios_leer on obra_usuarios for select using (usuario_id = auth.uid() or es_admin());
create policy obra_usuarios_admin on obra_usuarios for all using (es_admin()) with check (es_admin());

-- personal: admin y residentes
create policy trabajadores_leer on trabajadores for select using (mi_rol() in ('admin', 'residente'));
create policy trabajadores_escribir on trabajadores for all
  using (mi_rol() in ('admin', 'residente')) with check (mi_rol() in ('admin', 'residente'));

create policy rubros_leer on rubros for select using (en_obra(obra_id) and mi_rol() in ('admin', 'residente'));
create policy rubros_escribir on rubros for all
  using (en_obra(obra_id) and mi_rol() in ('admin', 'residente'))
  with check (en_obra(obra_id) and mi_rol() in ('admin', 'residente'));

-- jornadas: el residente edita mientras está abierta; el admin siempre
create policy jornadas_leer on jornadas for select using (en_obra(obra_id) and mi_rol() in ('admin', 'residente'));
create policy jornadas_crear on jornadas for insert with check (en_obra(obra_id) and mi_rol() in ('admin', 'residente'));
create policy jornadas_editar on jornadas for update
  using (en_obra(obra_id) and (es_admin() or (mi_rol() = 'residente' and estado = 'abierta')))
  with check (en_obra(obra_id) and mi_rol() in ('admin', 'residente'));
create policy jornadas_borrar on jornadas for delete using (es_admin());

create or replace function jornada_editable(j uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from jornadas where id = j and en_obra(obra_id)
      and (es_admin() or (mi_rol() = 'residente' and estado = 'abierta'))
  )
$$;
create or replace function jornada_visible(j uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from jornadas where id = j and en_obra(obra_id)) and mi_rol() in ('admin', 'residente')
$$;

create policy cuadrillas_leer on cuadrillas for select using (jornada_visible(jornada_id));
create policy cuadrillas_escribir on cuadrillas for all
  using (jornada_editable(jornada_id)) with check (jornada_editable(jornada_id));

create policy miembros_leer on cuadrilla_miembros for select
  using (exists (select 1 from cuadrillas c where c.id = cuadrilla_id and jornada_visible(c.jornada_id)));
create policy miembros_escribir on cuadrilla_miembros for all
  using (exists (select 1 from cuadrillas c where c.id = cuadrilla_id and jornada_editable(c.jornada_id)))
  with check (exists (select 1 from cuadrillas c where c.id = cuadrilla_id and jornada_editable(c.jornada_id)));

-- materiales: todos leen los activos; bodeguero crea pendientes; admin aprueba
create policy materiales_leer on materiales for select
  using (mi_rol() is not null and (estado = 'activo' or creado_por = auth.uid() or es_admin()));
create policy materiales_crear on materiales for insert
  with check (mi_rol() is not null and (es_admin() or (estado = 'pendiente' and creado_por = auth.uid())));
create policy materiales_editar on materiales for update
  using (es_admin() or (estado = 'pendiente' and creado_por = auth.uid()));
create policy materiales_borrar on materiales for delete using (es_admin());

-- requerimientos: bodeguero de la obra crea y edita mientras no se envía
create policy req_leer on requerimientos for select using (en_obra(obra_id));
create policy req_crear on requerimientos for insert with check (en_obra(obra_id));
create policy req_editar on requerimientos for update
  using (es_admin() or (en_obra(obra_id) and estado = 'borrador' and creado_por = auth.uid()));
create policy req_borrar on requerimientos for delete
  using (es_admin() or (estado = 'borrador' and creado_por = auth.uid()));

create policy req_items_leer on requerimiento_items for select
  using (exists (select 1 from requerimientos r where r.id = requerimiento_id and en_obra(r.obra_id)));
create policy req_items_escribir on requerimiento_items for all
  using (exists (select 1 from requerimientos r where r.id = requerimiento_id
    and (es_admin() or (r.estado = 'borrador' and r.creado_por = auth.uid()))))
  with check (exists (select 1 from requerimientos r where r.id = requerimiento_id
    and (es_admin() or (r.estado = 'borrador' and r.creado_por = auth.uid()))));

create policy mov_leer on movimientos_inventario for select using (en_obra(obra_id));
create policy mov_admin on movimientos_inventario for all using (es_admin()) with check (es_admin());

-- ---------------------------------------------------------------
-- Fotos (Storage): bucket privado "fotos"
-- ---------------------------------------------------------------
insert into storage.buckets (id, name, public) values ('fotos', 'fotos', false)
  on conflict (id) do nothing;
create policy fotos_leer on storage.objects for select
  using (bucket_id = 'fotos' and mi_rol() is not null);
create policy fotos_subir on storage.objects for insert
  with check (bucket_id = 'fotos' and mi_rol() is not null);
