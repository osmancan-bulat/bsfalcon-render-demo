# Grupo Capitel Urbano · Centro de Gestión Integral (demostración)

Demo interactiva preparada para **Grupo Capitel Urbano S.A.** (Ciudad del Este, Paraguay). Dos espacios de trabajo con una
sola cuenta: **Desarrolladora / Constructora** y **Administración de edificios**. Next.js (App Router, exportación estática);
los datos viven solo en el navegador (`localStorage`, clave `capitel-enterprise-v1`). No es un sistema en producción.

Fuentes y verificación: ver `RESEARCH.md`. Plan de trabajo: `PLAN.md`.

## Verificado vs. datos de demostración
| Dato | Estado |
| --- | --- |
| Razón social, slogan, pilares, etapas de trabajo, logo, colores (#C6A14B, #0B0B0C), Montserrat/Figtree | grupocapitelurbano.com.py |
| LUZZO: Calle José Bozzano, Barrio Boquerón; 13 niveles; 60 departamentos (20 × 1 dorm. 47 m², 40 × 2 dorm. 81 m²); 60 cocheras; amenities de planta baja y terraza; fotos y plantas | Sitio oficial y brochure |
| Fecha de entrega | **Sin confirmar** (11/2027 en Amaira, 10/2028 en otra fuente) |
| Distribución por piso, numeración, cocheras asignadas, precios de lista, plan 20/60/20 | **Demostración** (referencias de avisos) |
| Clientes, ventas, cobros, caja, gastos, impuestos, vehículos, avance de obra, edificio administrado | **Demostración** |
| Proyectos 2027 y 2028 | En planificación, sin datos inventados |

## Monedas
Cada contrato, plan, cobro y recibo queda en su moneda (USD o PYG). Las pantallas trabajan en una moneda a la vez y nunca suman
monedas distintas. La equivalencia usa solo el tipo de cambio de referencia definido en Configuración. Costos de obra y expensas en ₲.

## Seguridad (demo vs. producción)
La demo tiene ingreso, primer administrador, cambio de contraseña, usuarios, seis roles, permisos por módulo y por proyecto,
documentos sensibles con reautenticación, sesiones, registros y respaldos — **todo en el navegador**, por lo tanto no es seguridad
real. El modo de presentación (ingreso por rol sin contraseña) está etiquetado y se cierra al crear el primer administrador.
Producción: Firebase Authentication, reglas de Firestore/Storage, Cloud Functions para operaciones financieras, auditoría de
solo escritura y respaldos programados, todo en cuentas de la empresa; sin cuentas del desarrollador ni accesos ocultos.

## Móvil y notificaciones
Inicio móvil propio, barra inferior, cobro y gasto rápidos, centro de notificaciones (avisos calculados en la app) y PWA instalable
(manifest + service worker para caché y apertura del registro al tocar una notificación **local** de prueba). No hay Web Push real.
Producción: Firebase Cloud Messaging + Cloud Scheduler que revisa vencimientos y envía avisos con la app cerrada (Android/Chrome;
iPhone desde iOS 16.4 con la app agregada a la pantalla de inicio), con permiso del usuario y enlace directo al registro.

## Comandos
- Pruebas: `npm test` (12 archivos, 102 escenarios). Tipos: `npm run typecheck`. Compilación: `npm run build` → `out/`.
- Render (sitio estático gratuito): rama `capitel-urbano-demo`, build `npm ci && npm run build`, publicar `out` (ver `render.yaml`).
