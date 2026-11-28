# Contexto de Llanero Web y Llanero App

## Estado al 28 de noviembre de 2026

- **Auditoría de Catálogo y Precios** está en producción desde `4bb8f9c`. Desde Productos → Auditoría de catálogo se selecciona un bodegón y se carga un Excel o CSV de Profit Plus. El archivo se procesa en el navegador y se conserva por bodegón mientras se navega en el panel. Acepta `CODIGO` con `PRECIO` o `PRECIO UNITARIO 1`. Se verificó la lectura del archivo real con 13.245 códigos y las exportaciones de Excel auditado y CSV de precios.
- **Conciliación y cambios de catálogo.** La auditoría parte de los productos asignados al bodegón, incluidos los inactivos y pausados. Distingue precios iguales, diferentes, inválidos y códigos no encontrados. Las variantes con sufijo se revisan manualmente y muestran la referencia del SKU base si existe. La actualización de precios se confirma y afecta el precio base compartido. La disponibilidad se cambia solo para la sucursal, de forma individual o en bloque desde «No encontrados». El editor permite activar o reactivar el producto en el bodegón aunque el SKU no esté en la auditoría. La comparación inversa «Solo en tienda física» queda como mejora posible.
- **Selección de precios.** El despliegue `40d4828` agregó «Seleccionar todo» y «Quitar selección». El botón marca todas las diferencias aptas para actualizar, incluso con una búsqueda aplicada.
- **Stock.** El despliegue `6ca9f43` publicó el filtro Estado con contadores de activos en el bodegón, inactivos en catálogo y no disponibles en el bodegón. Con una sucursal seleccionada, las categorías son excluyentes. El CSV descarga todas las páginas y respeta los filtros.
- **Visibilidad de bodegones.** El despliegue `9c211da` agregó «Ocultar en la app» y «Mostrar en la app» por sucursal en Configuración de tienda → Estados. El selector móvil ya filtra por `is_active`. El control de apertura usa `is_open`. Una sucursal oculta tampoco puede aceptar pedidos mientras conserve ese estado. La maqueta quedó en [visibilidad-tiendas.html](maquetas/visibilidad-tiendas.html).
- **Búsqueda móvil.** La [migración 041](../supabase/migrations/041_search_products_by_code_and_words.sql) se ejecutó manualmente en el SQL Editor del proyecto **Llanero App** de Supabase. El usuario confirmó el resultado en el teléfono. La función `search_products` acepta SKU, código de barras y palabras del nombre en distinto orden. Conserva los filtros de bodegón, disponibilidad y subcategoría. El cambio se aplicó sin recompilar la app ni desplegar la web.
- **Estado del repositorio.** Los despliegues web anteriores quedaron publicados en `main` remoto. La rama de trabajo local es `develop`, que contiene el commit local `1596132` de SKU en pedidos y cambios web de trabajo sin commit. La migración 041 y este documento se registran juntos en `develop`.

## Mejora futura del buscador móvil

- Posponer el formato automático del SKU en la pantalla **Buscar**. Al escribir `02050131`, el campo debe mostrar `02-05-0131` con el formato de dos, dos y cuatro dígitos. Mantener la búsqueda por nombre y código de barras.
- El cambio sería en el campo de búsqueda móvil. Antes de publicarlo, comprobar que las versiones instaladas de iOS y Android sean compatibles con el canal `production` de EAS Update para determinar si requieren una nueva compilación.

El diagnóstico inicial del 26 de noviembre de 2026 queda abajo como referencia histórica.

## Relación entre los proyectos

`llanero-web` contiene Llanero Admin, el panel web del negocio. Llanero App es el proyecto móvil asociado en Expo. En el repositorio web, los puntos de integración identificados son Supabase, los flujos de pedidos y repartos y las notificaciones push. Queda pendiente revisar el código móvil para confirmar cómo consume esos flujos y qué instrucciones de trabajo tiene. Ver [notificaciones push de Expo](expo-push-notifications.md).

## Arquitectura web

- Proyecto privado `llanero-app` versión `0.1.0` en el manifiesto, con Next.js 16 (App Router), React 19, TypeScript 5, Tailwind CSS 4, shadcn/ui y Supabase (PostgreSQL, Auth, Storage y Realtime).
- `app/` contiene la portada, las páginas legales, la autenticación, las rutas administrativas y las APIs de equipo y repartidores.
- En `src/`, `components/` agrupa la UI por módulo y `views/` contiene los formularios de autenticación. `viewmodels/` contiene los hooks de estado y `services/` encapsula el acceso a datos y las operaciones de negocio. `contexts/` comparte el bodegón seleccionado, las rutas de navegación y las notificaciones. `models/`, `types/` y `hooks/` contienen modelos de dominio, tipos de paginación y exportación a PDF, respectivamente.
- En la raíz, `components/` contiene la UI compartida y la portada, `lib/supabase/` configura los clientes y `supabase/` contiene las migraciones SQL y funciones de notificación.
- Hay rutas para dashboard, pedidos, inventario, bodegones, categorías, subcategorías, métodos de pago, equipo, repartidores, clientes, marketing, reportes y configuración de tienda y cuenta.

## Convenciones para los cambios

El README documenta MVVM. El código sigue el patrón de rutas ligeras en `app/`, UI de módulo en `src/components/`, estado en `src/viewmodels/` y operaciones de datos en `src/services/`. Los listados usan búsqueda, filtros según el módulo, paginación del lado del servidor y estados de carga. La búsqueda en el repositorio no encontró `CLAUDE.md` ni `AGENTS.md`. Las referencias disponibles son el [README](../README.md) y el código.

## Estado verificado

- TypeScript pasó con `tsc --noEmit --incremental false --pretty false`. `npm run lint` registró 7 errores y 47 advertencias, incluidos un enlace interno con `<a>` en autenticación y una actualización de estado dentro de un efecto en el contexto de notificaciones. El manifiesto expone los scripts `dev`, `build`, `start` y `lint`. Quedaron pendientes el build de producción y la validación de los flujos contra Supabase.
- El README menciona `/admin/inventory`, pero la ruta real es `/admin/stock`. La copia inicial desde `.env.example` que describe el README requiere un archivo que falta en el repositorio. El entorno local ya tenía `.env.local`. Los clientes usan `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Las APIs de equipo y repartidores requieren también `SUPABASE_SERVICE_ROLE_KEY` en el servidor.
- En la revisión inicial, `main` coincidía con la referencia local `origin/main` en `fb27421`. Ese cambio integra la campana de pedidos pendientes. La migración `039` reactiva los disparadores de notificaciones de pedidos. `.claude/` y `docs/maquetas/` ya aparecían sin seguimiento.

## Exportación CSV de Stock y Almacén

- Antes, el CSV recorría los productos cargados en la página visible y quedaba limitado a sus 10, 20 o 50 filas. Ahora `productService.getAllMatching` consulta por lotes de 100, conserva los filtros y reúne los resultados en un archivo con las columnas existentes. El hook compartido `useProductCsvExport` muestra el progreso y el número de productos exportados. Si falla un lote, muestra un error y evita la descarga parcial.
- **Stock** exporta los productos del bodegón elegido. Con «Todos los bodegones», reúne los productos de los bodegones disponibles y elimina duplicados por ID.
- **Almacén** ofrece dos descargas separadas. «Exportar bodegón seleccionado (CSV)» usa la sucursal elegida y genera `almacen_bodegon_*.csv`. «Exportar catálogo completo (CSV)» usa el catálogo general y genera `almacen_catalogo_*.csv`. Ambas respetan la búsqueda y los filtros de la pantalla. La primera se habilita al seleccionar un bodegón.
- La diferencia reportada correspondía al alcance de cada descarga. En la captura, Almacén mostraba 1.153 productos del catálogo. Si 1.079 era el número de la última fila en Excel, el archivo del bodegón de Av Lara incluía 1.078 productos y un encabezado. Con los datos de la captura y sin filtros, la opción de catálogo produciría 1.154 filas contando el encabezado.
- Para importar en Excel, usar **Datos → Desde texto/CSV**, seleccionar UTF-8 y el delimitador coma. Para conservar los ceros iniciales, usar **Transformar datos** y asignar tipo Texto a SKU y código de barras antes de cargar.

## Pruebas y publicación

- El usuario probó localmente el CSV de la primera versión y confirmó que se abrió correctamente. Con datos simulados se verificó la exportación de 1.078 productos más encabezado, la deduplicación y el manejo de un lote fallido. También se probaron los filtros por sucursal y los dos alcances de Almacén. TypeScript y el lint de los archivos modificados pasaron. El lint general conservó los 7 errores preexistentes.
- `5f32526` habilitó la exportación completa. `f07177c` separó las dos descargas de Almacén. Ambos commits se subieron a `main` y Vercel confirmó sus despliegues. La verificación autenticada de las dos descargas en producción queda pendiente de registrar. Ver [Almacén en producción](https://www.llanerobodegon.com/admin/storehouse).
- Para retomar en local desde la raíz del repositorio, ejecutar `npm.cmd run dev -- --hostname localhost` y abrir [Almacén local](http://localhost:3000/admin/storehouse) o [Stock local](http://localhost:3000/admin/stock).
