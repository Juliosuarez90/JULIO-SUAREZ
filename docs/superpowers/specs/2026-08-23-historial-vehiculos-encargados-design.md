# Historial de Vehículos, Encargados, y Totales de Productos por Periodo — Design

## 1. Propósito

El dueño necesita, para un periodo de tiempo elegido (hoy / esta semana / este
mes / este año), ver un reporte de todos los chequeos de lavado realizados:
por cada uno, qué vehículo, qué tipo de servicio, quién fue el encargado
(jefe/supervisor) que hizo el chequeo, qué lavadores trabajaron, y qué
productos se usaron. También necesita saber cuánto se usó de un producto en
un periodo, cosa que ya existe parcialmente (sección "Totales de productos
usados") pero con una ventana fija de 90 días — pasa a usar el mismo
selector de periodo.

Hoy no existe ningún concepto de "encargado" separado del usuario que inició
sesión (`chequeos.registrado_por`, un `auth.users` id). El dueño aclaró que
quiere una casilla nueva, igual que la de lavadores (un roster simple, sin
cuenta de acceso), para anotar quién fue el jefe de ese chequeo específico —
no necesariamente quien tocó el teclado.

## 2. Alcance

Dentro de alcance:
- Catálogo nuevo "Encargados" (roster simple: nombre + activo, sin login),
  igual que Lavadores.
- Selector de encargado (uno solo, obligatorio) en "Nuevo chequeo de
  lavado", con alta rápida ("+"), igual patrón que TipoServicioPicker.
- `chequeos.encargado_id`, columna nueva, obligatoria, FK a `encargados`.
- Selector de periodo (Hoy / Esta semana / Este mes / Este año) en la
  pantalla de Reportes.
- Sección nueva "Historial de vehículos": una fila por chequeo en el
  periodo elegido, con fecha, vehículo, tipo de servicio, encargado,
  lavadores, y productos usados (con cantidad).
- La sección existente "Totales de productos usados" pasa a usar el mismo
  selector de periodo en lugar de su ventana fija de 90 días.

Fuera de alcance (explícitamente, por decisión del dueño en esta
conversación):
- No se toca `chequeos.registrado_por` ni se expone el email de
  `auth.users` de ninguna forma — el concepto de "encargado" es
  completamente independiente y no requiere leer datos de autenticación.
- Las demás secciones del reporte (ranking de fallas, mejor lavador,
  fallas más frecuentes por punto, historial de fallas) NO se tocan —
  siguen con su ventana fija de 90 días.
- No hay filtro por vehículo específico ni por encargado específico en
  "Historial de vehículos" — es una lista de todos los chequeos del
  periodo. Un filtro adicional queda para una futura iteración si hace
  falta.
- No hay paginación — a la escala de este negocio (un solo local), el
  volumen de chequeos por periodo es bajo.

## 3. Modelo de datos

### 3.1 Tabla `encargados`

Idéntica en forma a `lavadores`:

```sql
create table encargados (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  activo boolean not null default true,
  created_at timestamptz not null default now()
);
```

Mismo patrón de RLS/grants que toda tabla de catálogo en este proyecto:
`enable row level security` + una policy `authenticated_full_access`
(`for all using (auth.role() = 'authenticated') with check (...)`) +
`grant select, insert, update, delete ... to authenticated, service_role`.

### 3.2 `chequeos.encargado_id`

Este proyecto no tiene datos de producción todavía (mismo supuesto ya
usado en la migración de `lavadores`), así que la columna se agrega
directamente como `not null`, sin backfill:

```sql
alter table chequeos add column encargado_id uuid not null references encargados(id);
```

### 3.3 RPC `crear_chequeo`

Gana un parámetro nuevo, requerido: `p_encargado_id uuid`. Se agrega una
guarda explícita (mismo patrón que la guarda de `p_lavadores`) para dar un
mensaje en español en vez de dejar que el `not null` de la columna falle
con un error crudo de Postgres:

```sql
if p_encargado_id is null then
  raise exception 'Debe indicar un encargado';
end if;
```

y el `insert into chequeos (...)` inicial pasa a incluir `encargado_id`.

## 4. Flujos de UI

### 4.1 Catálogo de Encargados

`app/catalogos/encargados/page.tsx` — copia exacta del patrón de
`app/catalogos/lavadores/page.tsx`, usando `CatalogoManager<Encargado>`.
Se agrega al menú de inicio (`app/page.tsx`, sección Catálogos).

### 4.2 `EncargadoPicker`

Selector único (no multi-select, a diferencia de `LavadoresPicker`) con
alta rápida — mismo patrón visual y de comportamiento que
`TipoServicioPicker` (un `<select>` + botón "+" que despliega un
formulario inline), salvo que emite el **id** del encargado seleccionado
(no un nombre en texto libre, porque `chequeos.encargado_id` es una FK
real, no texto), igual que `VehiculoPicker`.

```ts
interface EncargadoPickerProps {
  value: string;
  onChange: (encargadoId: string) => void;
}
```

Se agrega alta rápida (auto-selecciona el recién creado, mismo patrón que
`TipoServicioPicker`/`LavadoresPicker`), con `title="Agregar encargado"`
en el botón "+" (no `aria-label`, mismo motivo documentado en tareas
anteriores: evita el conflicto de nombre accesible con el test que busca
`getByRole("button", { name: "+" })`).

### 4.3 `app/chequeos/new/page.tsx`

Se agrega `EncargadoPicker` a la pantalla, entre `VehiculoPicker` y
`TipoServicioPicker` (o donde quede visualmente ordenado). El checklist
solo se muestra cuando vehículo, tipo de servicio, encargado, Y al menos
un lavador están seleccionados — mismo patrón de condición ya existente,
extendido con el nuevo campo.

### 4.4 Selector de periodo en Reportes

`app/reportes/page.tsx` sigue siendo un Server Component (sin convertirlo
a client-side fetching). El periodo se controla vía un parámetro de la
URL (`?periodo=hoy|semana|mes|anio`), leído del lado del servidor —
patrón estándar de Next.js App Router para mantener la página como
Server Component con estado controlado por la URL.

Un componente cliente pequeño (`PeriodoSelector`) renderiza los 4 botones
y navega (`router.push`/`<Link>`) actualizando el query param, sin
recargar toda la página client-side desde cero (Next.js re-renderiza el
Server Component al cambiar la URL).

Cálculo de `desde`/`hasta` según el periodo (usando la hora actual del
servidor como límite superior en todos los casos — no son ventanas
"completas" que se extienden al futuro):
- **Hoy**: desde las 00:00 de hoy hasta ahora.
- **Esta semana**: desde las 00:00 del lunes de esta semana hasta ahora.
- **Este mes**: desde las 00:00 del día 1 de este mes hasta ahora.
- **Este año**: desde las 00:00 del 1 de enero de este año hasta ahora.

Por defecto (sin query param), se usa "Este mes".

### 4.5 Sección "Historial de vehículos"

Tabla con una fila por chequeo en el periodo, columnas: Fecha, Vehículo
(placa — marca/modelo), Tipo de servicio, Encargado, Lavadores (nombres
separados por coma), Productos usados (nombre × cantidad, separados por
coma; vacío si no se registró ningún producto en ese chequeo).

### 4.6 "Totales de productos usados"

Sin cambios de UI — solo deja de usar la ventana fija de 90 días
(`DIAS_VENTANA_REPORTE`) y pasa a usar el `desde`/`hasta` calculado por el
selector de periodo, igual que la nueva sección de historial.

## 5. Dominio: `historialChequeos`

Nueva función en `lib/domain/reportes.ts`:

```ts
export interface HistorialChequeo {
  id: string;
  fecha: string;
  vehiculo: { placa: string; marcaModelo: string };
  tipoServicio: string;
  encargadoNombre: string;
  lavadoresNombres: string[];
  productos: { nombre: string; cantidad: number; unidadMedida: string }[];
}

export async function historialChequeos(
  supabase: SupabaseClient,
  desde: string,
  hasta: string
): Promise<HistorialChequeo[]>
```

Implementación vía una consulta embebida de PostgREST (patrón ya usado en
este archivo por `fallasPorPuntoChecklist`), trayendo en una sola llamada
`vehiculos`, `encargados`, `chequeo_lavadores(lavadores(nombre))`, y
`uso_productos(productos(nombre, unidad_medida))` anidados bajo cada
chequeo, ordenado por `fecha_hora` descendente.

## 6. Errores y casos límite

- Un chequeo sin productos usados: la columna "Productos usados" queda
  vacía (no es un error, es el caso normal para muchos lavados).
- Periodo sin chequeos: la tabla muestra un mensaje ("Sin chequeos
  registrados en este periodo"), igual convención que las demás secciones
  vacías de este reporte.
- Igual que el resto de `ReportesPage`, cualquier error de consulta cae en
  el `catch` compartido y degrada a la página de error genérica existente
  — no se introduce un manejo de errores nuevo.

## 7. Fuera de alcance

- Exportar "Historial de vehículos" a Excel/PDF (la sección de fallas ya
  tiene botones de exportar; no se pidió para esta sección, se puede
  agregar después si hace falta).
- Filtrar el historial por un vehículo, encargado, o lavador específico.
- Rangos de fecha personalizados (solo los 4 periodos fijos pedidos).
