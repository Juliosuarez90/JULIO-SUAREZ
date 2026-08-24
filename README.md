# Control de Lavado

PWA de control de calidad para un autolavado en Venezuela. Next.js (App
Router) + Supabase (Postgres, Auth, Storage).

## Qué hace

- Chequeo de lavado con checklist de 14 puntos fijos (Excelente/Corregir
  por punto, con descripción obligatoria para cada "Corregir").
- Reporte de fallas (con fotos) fuera del flujo de chequeo.
- Catálogos: vehículos, productos, equipos, tipos de servicio, lavadores
  (roster sin cuenta de acceso), encargados (roster sin cuenta de acceso).
- Registro de uso de productos por chequeo, separado del flujo de
  inspección (lo hace la cajera después).
- Historial de mantenimiento de equipos.
- Reportes: historial de vehículos por periodo (hoy/semana/mes/año),
  ranking de fallas y de "mejor lavador" por lavador, totales de
  productos usados, alerta de stock mínimo.
- Un usuario "master" (el dueño) puede crear nuevas cuentas de acceso
  (encargados, cajeras) desde la propia app, vía una Route Handler que
  verifica el permiso del lado del servidor antes de usar la clave de
  servicio de Supabase.

## Desarrollo local

Necesita la CLI de Supabase y Docker corriendo:

```bash
npx supabase start
npx supabase db reset   # aplica todas las migraciones
npm run dev
```

Variables de entorno (`.env.local`): `NEXT_PUBLIC_SUPABASE_URL`,
`NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.

## Pruebas

```bash
npx dotenv -e .env.test.local -- npm test   # suite completa (unitarias + integración)
npx tsc --noEmit
npm run build
```

## Proceso de desarrollo

Este proyecto sigue brainstorming → spec → plan → implementación por
subagentes con revisión en cada tarea (ver `docs/superpowers/`). Cada
funcionalidad tiene su documento de diseño y su plan de implementación
en `docs/superpowers/specs/` y `docs/superpowers/plans/`.

## Despliegue

Desplegado en Vercel, conectado a este repositorio (rama `master` =
producción). Base de datos en Supabase Cloud. Las migraciones en
`supabase/migrations/` son la fuente de verdad del esquema — se aplican
en orden tanto en local como en el proyecto de producción.
