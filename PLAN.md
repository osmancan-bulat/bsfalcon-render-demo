# Grupo Capitel Urbano — plan de desarrollo (demo)

Base: rama `byguzel-demo` (15dee50) → rama `capitel-urbano-demo` (worktree `capitel-urbano-demo/`).
Traducción: se fusionó `edifica-demo` (español ya revisado de los componentes comunes) y se resolvieron los
conflictos manteniendo la estructura de By Güzel (multimoneda, seguridad, vehículos, postventa).

## Pasos
1. Datos: `lib/currency.ts` (USD/PYG), `lib/units.ts` (LUZZO 60 deptos + 60 cocheras), `lib/data.ts`,
   `lib/demo-seed.ts`, `lib/portfolio.ts` (empresa + proyectos en planificación 2027/2028), nombres ficticios.
2. Interfaz: rutas en español, dos espacios de trabajo en el menú (Desarrolladora/Constructora ·
   Administración de edificios), marca (oro #C6A14B, antracita, Montserrat/Figtree), logo y fotos oficiales.
3. Centro de proyecto LUZZO: tipologías con planos y fotos oficiales, inventario por piso, cocheras.
4. Nuevo: `lib/buildings.ts` + vista Administración de edificios (unidades, propietarios, residentes,
   expensas, cobranzas y morosidad, gastos comunes, mantenimiento, incidencias, proveedores, servicios,
   reservas de amenities, documentos, informes) con transferencia controlada desde entrega.
5. Nuevo: Centro de Vencimientos (cuotas, impuestos, vehículos, proveedores, contratos, edificio, mantenimiento)
   con Hoy / 7 días / 30 días / Vencidos, responsable y anticipación editables. Impuestos sin fechas oficiales.
6. Seguridad: login propio, primer administrador, cambio de contraseña, usuarios, roles (Propietario,
   Arquitecto/Dirección técnica, Administración y Finanzas, Ventas, Administración de edificios, Solo lectura),
   acceso por proyecto/módulo, documentos sensibles, sesiones, historial, centro de seguridad, respaldos.
   Modo de presentación etiquetado; nada se presenta como seguridad de producción.
7. Móvil: inicio móvil, navegación inferior, centro de notificaciones (ejemplos), PWA (manifest + service worker
   solo para caché del shell; sin push real).
8. Pruebas: conservar las de By Güzel adaptadas + `verify-capitel.mjs`; typecheck, build, navegador
   (escritorio, 375, 390, tablet). Publicación: Render static site gratuito (rama `capitel-urbano-demo`).

## Fuera de alcance (producción)
Firebase Auth/Firestore/Storage, Web Push con FCM, facturación electrónica SIFEN, integración bancaria.
