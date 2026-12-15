# Greenpark · Control de obra

App web para el celular (se instala como app desde el navegador) para:

- **Jornada diaria:** apertura en la mañana con las cuadrillas (quién trabaja con quién y en qué rubro) y cierre en la tarde con el avance de cada cuadrilla.
- **Avance de obra:** % ejecutado por rubro contra el presupuesto, informe por periodo en PDF y CSV.
- **Rendimiento del personal:** el avance de cada cuadrilla se reparte por las horas de cada integrante; rendimiento por persona y por cuadrilla contra el rendimiento de referencia del rubro.
- **Bodega**: el bodeguero arma pedidos de material buscando en un catálogo único (tolera errores de escritura: "sement" encuentra cemento). Si un producto no existe lo crea con foto y queda "nuevo" hasta que el administrador lo revise. Cada pedido se descarga en PDF para enviar a cotizar y pasa por pendiente → en cotización → comprado.

## Cómo está armada

```
Celular (GitHub Pages)  ──POST JSON──►  Google Apps Script (Web App)  ──►  Google Sheets (datos)
                                                                     └──►  Google Drive (fotos)
```

- `src/`: la app (React + Vite + TypeScript). Se publica sola en GitHub Pages con cada cambio en `main`.
- `apps-script/`: el backend. Vive dentro de la hoja de cálculo; valida usuario, rol y obra en cada pedido.
- Cada pestaña de la hoja es una tabla (Usuarios, Obras, Trabajadores, Rubros, Jornadas, Cuadrillas, Miembros, Materiales, Requerimientos…). **No cambies los encabezados ni el orden de las columnas.**

## Roles

| Rol | Qué puede hacer |
|---|---|
| Administrador | Todo: obras, usuarios, reabrir jornadas cerradas. |
| Residente | Jornadas, cuadrillas, avance, personal y rubros de sus obras. |
| Bodeguero | Solo el módulo de bodega de sus obras. |

## Instalación (una sola vez, unos 15 minutos)

### 1. La hoja y el backend

1. Entra a [script.google.com](https://script.google.com) con la cuenta de Google de la empresa y crea un **Nuevo proyecto** (llámalo **Greenpark obra - backend**).
2. Borra lo que aparece en `Código.gs` y pega todo el contenido de [`apps-script/Codigo.gs`](apps-script/Codigo.gs). Guarda.
3. (Opcional) En **Configuración del proyecto**, marca **Mostrar el archivo de manifiesto "appsscript.json"** y reemplázalo con [`apps-script/appsscript.json`](apps-script/appsscript.json).
4. **Implementar > Nueva implementación > tipo Aplicación web**. Ejecutar como: **Yo**. Quién tiene acceso: **Cualquiera**. Acepta los permisos si Google los pide ("app no verificada": **Configuración avanzada > Ir a…**). Copia la **URL de la aplicación web** (termina en `/exec`).
5. Pega esa URL en [`src/config.ts`](src/config.ts) (o pásasela a Claude para que la ponga).

La primera vez que la app llama al backend, el script crea solo la hoja **Greenpark obra - datos** en el Drive de esa cuenta, con todas sus pestañas y la carpeta de fotos. Si tienes varias cuentas de Google abiertas en el navegador, no hace falta ejecutar nada desde el editor: el editor a veces usa la cuenta equivocada.

> Cuando cambie `Codigo.gs`: pega el código nuevo y usa **Implementar > Gestionar implementaciones > editar (lápiz) > Versión: nueva**. Así la URL no cambia.

### 2. GitHub Pages

1. En el repositorio: **Settings > Pages > Build and deployment > Source: GitHub Actions**.
2. Cada vez que se une un cambio a `main`, la app se publica en `https://leninalvarezv.github.io/greenpark-obra/`.
3. En el celular abre ese enlace y elige **Agregar a la pantalla de inicio**.

> En el plan gratis de GitHub, Pages solo funciona si el repositorio es público. El código no tiene claves ni datos: todo queda en tu hoja de Google, protegido por usuario y contraseña.

### 3. Primer uso

1. Entra con el usuario y contraseña que quieras: **la primera persona que entra con la hoja vacía queda como administrador**.
2. En **Ajustes**: crea la obra, los rubros (con cantidad presupuestada y rendimiento de referencia), los trabajadores y los usuarios (residentes, bodeguero) con sus obras.

### 4. Catálogo de materiales

En **Bodega > Catálogo** (solo administrador) sube el Excel del borrador del catálogo (`catalogo_materiales_borrador.xlsx`) o un CSV con las mismas columnas. Cada fila se busca por su **Código**, así que puedes corregir el Excel y volver a subirlo cuantas veces quieras:

- **Incluir = No**: el producto no aparece (o se desactiva si ya estaba).
- **Unir con código**: la fila pasa a ser un nombre alternativo del otro código, y sus pedidos se mueven allá.
- **Revisar** con texto (las filas amarillas): el producto queda **por revisar**. Se puede pedir igual, pero el administrador lo aprueba o corrige desde el catálogo.
- Los productos que crea el bodeguero llevan códigos desde `MAT-2001`.

El bodeguero no ve precios ni proveedores.

## Desarrollo local

```bash
npm install
npm run dev
```

## Límites conocidos de usar Google Sheets

- Cada acción tarda 1 a 3 segundos (es lo que demora Apps Script).
- Aguanta bien unas pocas personas a la vez y decenas de miles de filas. Para muchas obras en paralelo conviene pasar a una base de datos (Supabase/PostgreSQL); el código de la app está separado en `src/lib/api.ts` para facilitar ese cambio.
- Las fotos se guardan en Drive con enlace de solo lectura para que la app pueda mostrarlas.
