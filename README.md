# Greenpark · Control de obra

App web para el celular (se instala como app desde el navegador) para:

- **Jornada diaria:** apertura en la mañana con las cuadrillas (quién trabaja con quién y en qué rubro) y cierre en la tarde con el avance de cada cuadrilla.
- **Avance de obra:** % ejecutado por rubro contra el presupuesto, informe por periodo en PDF y CSV.
- **Rendimiento del personal:** el avance de cada cuadrilla se reparte por las horas de cada integrante; rendimiento por persona y por cuadrilla contra el rendimiento de referencia del rubro.
- **Bodega** (siguiente entrega): requerimientos de materiales desde un catálogo único, con PDF para cotizar.

Tecnología: React + Vite + TypeScript en el navegador, y [Supabase](https://supabase.com) para usuarios, base de datos y fotos.

## Roles

| Rol | Qué puede hacer |
|---|---|
| Administrador | Todo: obras, usuarios, reabrir jornadas cerradas, aprobar materiales nuevos. |
| Residente | Jornadas, cuadrillas, avance, personal y rubros de sus obras. |
| Bodeguero | Solo el módulo de bodega de sus obras. |

El primer usuario que se crea queda como administrador.

## Puesta en marcha

### 1. Supabase (base de datos y usuarios)

1. Crea una cuenta gratis en [supabase.com](https://supabase.com) y un proyecto nuevo (región: la más cercana, por ejemplo São Paulo).
2. Entra a **SQL Editor**, pega todo el contenido de [`supabase/migrations/0001_inicial.sql`](supabase/migrations/0001_inicial.sql) y dale a **Run**.
3. En **Authentication > Sign In / Providers > Email**, desactiva **Confirm email** (los usuarios no tienen correo real).
4. En **Authentication > Users > Add user > Create new user** crea tu usuario primero, con correo `tu-usuario@greenpark.app` y una contraseña. Ese queda como administrador. Luego crea los demás (por ejemplo `bodega@greenpark.app`, `residente1@greenpark.app`). En la app cada uno entra solo con la parte antes de la @.
5. En **Project Settings > API** copia el **Project URL** y la **anon public key**.

### 2. Publicar la app (Vercel, gratis)

1. Entra a [vercel.com](https://vercel.com) con tu cuenta de GitHub y elige **Add New > Project > greenpark-obra**.
2. En **Environment Variables** agrega `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` con los valores del paso anterior.
3. Dale a **Deploy**. Te queda un enlace tipo `greenpark-obra.vercel.app`.
4. En el celular abre el enlace y elige **Agregar a la pantalla de inicio**.

### 3. Primeros datos

En **Ajustes**: crea la obra, carga los rubros (con cantidad presupuestada y rendimiento de referencia), los trabajadores y asigna a cada usuario su rol y sus obras.

## Desarrollo local

```bash
cp .env.example .env.local   # pon tu URL y anon key
npm install
npm run dev
```

## Base de datos

Todo el esquema está en `supabase/migrations/`. Las reglas de acceso por rol se aplican en la base de datos (Row Level Security), no solo en la pantalla. La tabla `movimientos_inventario` ya existe para cuando se quiera llevar stock (entradas y salidas).
