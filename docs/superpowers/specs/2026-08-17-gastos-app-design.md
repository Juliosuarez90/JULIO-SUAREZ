# App de Finanzas (Gastos e Ingresos) — Argreca — Design

**Fecha:** 2026-08-24
**Estado:** Borrador — pendiente de confirmación del usuario (ver sección 0)

## 0. Supuestos de partida

Este documento parte de una sola frase del usuario: *"necesito mis 2
proyectos, control de lavado y app de finanzas"*. De ahí se fijan los
supuestos siguientes. **Cada uno es corregible y ninguno se ha
implementado todavía** — este documento es sólo el diseño.

1. **Son dos aplicaciones separadas**, no un módulo más dentro de Control
   de Lavado. La app de finanzas tiene su propio login, su propia base de
   datos y su propio despliegue. Se entiende así porque el usuario habla
   de "2 proyectos".
2. **La app maneja ingresos y gastos**, no sólo gastos. Una app llamada
   "de finanzas" que sólo registre salidas no puede responder la pregunta
   que motiva tenerla ("¿cuánto quedó este mes?").
3. **Doble moneda (Bs y USD) con tasa de cambio.** Es el escenario real en
   Venezuela: se cobra y se paga en ambas. Ver sección 6, que es la parte
   con más decisiones de diseño del documento.
4. **Mismo stack y mismas convenciones** que Control de Lavado (Next.js
   App Router + Supabase + Tailwind, PWA, Vercel, nombres de dominio en
   español, migraciones como fuente de verdad). No se reinventa nada que
   este repositorio ya haya resuelto.
5. **v1 no se conecta automáticamente con Control de Lavado.** Ver
   sección 10.

## 1. Propósito

Llevar el control del dinero del negocio en una app propia: cuánto entra,
cuánto sale, en qué se va, en qué cuenta está, y cuánto queda por periodo
— con el mismo criterio de la app de lavado: que lo pueda registrar
cualquiera del equipo desde el celular, y que el dueño lo consulte desde
donde esté.

Hoy ese control no existe en ninguna forma digital. Control de Lavado
sabe qué servicios se hicieron y qué productos se gastaron, pero no sabe
lo que cuestan ni lo que se cobró: `productos` tiene `stock_actual` y
`stock_minimo`, y ninguna columna de precio o costo. No hay ninguna tabla
de dinero en el esquema (verificado sobre las 19 migraciones actuales).

## 2. Alcance

- Un solo negocio (no multi-sucursal), igual que Control de Lavado.
- Usuarios autenticados con correo/contraseña. Se replica el patrón de
  `perfiles.es_master` de Control de Lavado (`0011_perfiles_master.sql`):
  todos los autenticados registran y consultan; sólo el master crea
  cuentas nuevas.
- Contabilidad **de caja**, no fiscal: se registra el dinero cuando entra
  o sale de verdad. No es un sistema contable formal ni de facturación
  SENIAT (ver sección 10).
- Se asume conexión a internet; no hay modo offline.

### Relación con Control de Lavado

Las dos apps quedan independientes: bases de datos distintas, logins
distintos, despliegues distintos. La app de finanzas **no lee** de la
base de datos de lavado en v1.

La razón de separarlas es que responden preguntas distintas y las usan
personas distintas: el checklist lo llena el encargado en el área de
lavado; las finanzas las lleva quien maneja la caja. Mezclarlas
obligaría a meter permisos por rol en una app que hoy, deliberadamente,
casi no los tiene.

La consecuencia a aceptar: durante v1 el costo de los productos se
registra **dos veces** — la entrada de inventario en Control de Lavado
(`entradas_productos`, migración `0019`) y el gasto de esa compra aquí.
Es doble tecleo consciente. La sección 10 describe cómo cerrar eso más
adelante sin rehacer el modelo.

## 3. Arquitectura

- **Repositorio:** uno nuevo, separado de este. Nombre propuesto:
  `argreca-finanzas`. *Nota operativa: la cuenta de GitHub tiene hoy un
  solo repositorio (`Juliosuarez90/JULIO-SUAREZ`); el segundo repositorio
  hay que crearlo antes de empezar a implementar.* La alternativa —
  meter las dos apps en este repositorio como monorepo — se descarta:
  obligaría a reestructurar el proyecto de lavado, que hoy funciona y
  está desplegado, sin ganar nada a cambio.
- **Frontend:** Next.js (App Router) + React + Tailwind, responsiva y
  empaquetada como PWA instalable, igual que `app/manifest.ts` en esta
  app. Nombre sugerido de la PWA: "Finanzas — Argreca".
- **Backend:** proyecto de Supabase **nuevo y aparte** (Postgres + Auth).
  Nada de compartir el proyecto de lavado: los datos de dinero no deben
  quedar bajo las mismas políticas RLS de "cualquier autenticado ve
  todo" de la otra app.
- **Hosting:** Vercel, proyecto aparte conectado al repositorio nuevo.
- **Exportación:** Excel del lado del cliente con `xlsx` (SheetJS),
  reusando el patrón ya probado en `lib/export/exportMovimientosProducto.ts`.

### Convenciones que se heredan tal cual

- Migraciones numeradas (`0001_...`) como única fuente de verdad del
  esquema; se aplican en orden en local y en producción.
- Patrón RLS fijo de este repositorio (ver `0008`, `0009`, `0014`):
  `enable row level security` + política `authenticated_full_access` +
  `grant select, insert, update, delete ... to authenticated, service_role`.
- Toda función SQL `security definer` lleva
  `set search_path = public, pg_temp` y **revoca explícitamente `execute`
  de `public` y de `anon`** — la lección aprendida en `0016`/`0017`/`0018`
  (un `grant ... to authenticated` no basta para dejar fuera a `anon` en
  Supabase Cloud).
- Formularios: `useSubmitOnce` para evitar doble envío, `useDraft` para
  no perder lo llenado si caduca la sesión, errores mostrados vía
  `error.message`.
- Validación con Zod en el borde del dominio.
- Vitest + Testing Library para unitarias, y pruebas de integración
  reales contra una Supabase local.

## 4. Modelo de datos

### perfiles
Idéntico a `0011_perfiles_master.sql` de Control de Lavado: `id` (FK →
`auth.users`), `es_master` (boolean), `created_at`, con el trigger
`handle_new_user` que la provisiona sola y el backfill para las cuentas
que ya existan.

### categorias
Catálogo editable, precargado con las categorías reales del negocio.
- `id` (uuid, PK)
- `nombre` (text)
- `tipo` (enum: `ingreso` | `gasto`)
- `orden` (int)
- `activo` (boolean)

Semilla propuesta —
*gastos:* Nómina, Insumos de lavado, Servicios (luz, agua, internet),
Alquiler, Mantenimiento de equipos, Transporte, Impuestos y permisos,
Otros gastos.
*ingresos:* Servicios de lavado, Otros ingresos.

### cuentas
Dónde está físicamente el dinero. Cada cuenta tiene **una** moneda.
- `id` (uuid, PK)
- `nombre` (text) — p. ej. "Caja efectivo Bs", "Caja efectivo USD",
  "Pago móvil", "Banco Bs", "Zelle"
- `moneda` (enum: `bs` | `usd`)
- `saldo_inicial` (numeric, default 0)
- `activo` (boolean)

### tasas_cambio
La tasa del día, para no tener que teclearla en cada movimiento.
- `id` (uuid, PK)
- `fecha` (date, único)
- `bs_por_usd` (numeric)
- `registrado_por` (FK → perfiles)
- `created_at`

### movimientos
El corazón de la app: cada entrada o salida de dinero.
- `id` (uuid, PK)
- `tipo` (enum: `ingreso` | `gasto`)
- `fecha` (timestamptz, default now())
- `categoria_id` (FK → categorias)
- `cuenta_id` (FK → cuentas)
- `moneda` (enum: `bs` | `usd`) — la moneda en que ocurrió de verdad
- `monto` (numeric, > 0) — el monto en esa moneda, tal como se pagó/cobró
- `tasa_bs_por_usd` (numeric, > 0) — la tasa vigente al registrar
- `monto_bs` (numeric) — congelado al escribir (ver sección 6)
- `monto_usd` (numeric) — congelado al escribir (ver sección 6)
- `descripcion` (text, obligatoria)
- `registrado_por` (FK → perfiles)
- `created_at`

### transferencias
Mover plata entre cuentas propias, incluido el cambio de divisas
(vender USD de la caja para tener Bs). No es ni ingreso ni gasto: el
negocio no ganó ni perdió, sólo cambió de bolsillo. Por eso va en su
propia tabla y **queda fuera** de los totales de ingresos/gastos.
- `id` (uuid, PK)
- `fecha` (timestamptz, default now())
- `cuenta_origen_id` (FK → cuentas)
- `cuenta_destino_id` (FK → cuentas)
- `monto_origen` (numeric, > 0) — en la moneda de la cuenta origen
- `monto_destino` (numeric, > 0) — en la moneda de la cuenta destino
- `descripcion` (text, opcional)
- `registrado_por` (FK → perfiles)
- `created_at`

Cuando ambas cuentas son de la misma moneda, `monto_origen` y
`monto_destino` son iguales. Cuando no, la diferencia **es** la tasa a la
que se cambió realmente — que casi nunca es la tasa oficial, y por eso se
guardan los dos montos en vez de un monto y una tasa.

### Saldos: calculados, no almacenados

El saldo de una cuenta **no** es una columna. Se calcula:

```
saldo(cuenta) = saldo_inicial
              + Σ movimientos.monto  (tipo = ingreso,  cuenta_id = cuenta)
              − Σ movimientos.monto  (tipo = gasto,    cuenta_id = cuenta)
              + Σ transferencias.monto_destino (cuenta_destino_id = cuenta)
              − Σ transferencias.monto_origen  (cuenta_origen_id  = cuenta)
```

Esto es una divergencia **deliberada** respecto a `productos.stock_actual`
de Control de Lavado, que sí es una columna mutable actualizada por RPC.
Las razones:

- Con dinero, un saldo que no cuadra con su historial es un problema
  serio y silencioso. Si el saldo se deriva, no puede desincronizarse:
  no existe el estado que se corrompe.
- Corregir un error es borrar o editar el movimiento equivocado, y el
  saldo se arregla solo. Con columna mutable habría que compensar a mano.
- El volumen lo permite de sobra: un negocio de este tamaño genera del
  orden de decenas de movimientos al día. La suma es trivial para
  Postgres con un índice por `cuenta_id` y otro por `fecha`.

## 5. Flujos principales

**Registrar un gasto** — el flujo más usado, y el que hay que poder hacer
en menos de 15 segundos desde el celular.
1. Monto y moneda (Bs o USD).
2. Categoría (del catálogo) y cuenta de la que salió.
3. Descripción obligatoria.
4. Fecha: hoy por defecto, editable para registrar algo de ayer.
5. La tasa se rellena sola con la del día (ver sección 6) y se puede
   sobrescribir.
6. Guardar.

**Registrar un ingreso** — el mismo formulario con `tipo = ingreso` y el
catálogo de categorías de ingreso.

**Registrar una transferencia o un cambio de divisas** — cuenta origen,
cuenta destino, monto que sale y monto que entra.

**Cargar la tasa del día** — pantalla mínima: fecha y `bs_por_usd`. Un
registro por día. Si el día no tiene tasa cargada, se arrastra la última
disponible y la app lo advierte en pantalla.

**Gestionar catálogos** — categorías y cuentas: añadir, editar,
desactivar (nunca borrar, igual que en Control de Lavado, para no romper
el histórico).

**Consultar el resumen** — la pantalla que justifica la app:
- Selector de periodo `Hoy` / `Esta semana` / `Este mes` / `Este año`,
  el mismo patrón de `components/PeriodoSelector.tsx` y
  `lib/domain/periodo.ts`.
- Total de ingresos, total de gastos y resultado (ingresos − gastos) del
  periodo, mostrados **en las dos monedas**.
- Desglose de gastos por categoría, de mayor a menor.
- Saldo actual de cada cuenta.
- Lista cronológica de movimientos del periodo.
- Botón "Exportar a Excel".

## 6. Moneda y tasa de cambio

Es la decisión de diseño más importante del documento. La regla:

> Cada movimiento se guarda en la moneda en que **realmente ocurrió**, y
> además se congelan sus equivalentes en Bs y en USD con la tasa vigente
> en ese momento.

Es decir, `monto` + `moneda` es el hecho, y `monto_bs` / `monto_usd` son
la conversión, calculada **una vez, al escribir**, y nunca recalculada.

Por qué congelarlos y no convertir al consultar: si los totales se
recalcularan con la tasa de hoy, el gasto en luz de marzo cambiaría de
valor cada vez que se abre el reporte, y el resultado de un mes ya
cerrado nunca sería el mismo dos veces. Un gasto de 100 USD hecho a 40
Bs/USD costó 4.000 Bs — eso es un hecho histórico, no algo que dependa de
la tasa de hoy.

Consecuencias que hay que aceptar y que **no** son errores:
- La suma en Bs de un periodo largo mezcla tasas de distintos días. Es
  correcto: es lo que costó de verdad.
- Los dos totales (Bs y USD) de un mismo periodo no se convierten uno en
  el otro con ninguna tasa única. Se muestran los dos, sin intentar
  reconciliarlos.

Cálculo al escribir, sin ambigüedad:
- Si `moneda = usd`: `monto_usd = monto`, `monto_bs = monto × tasa_bs_por_usd`.
- Si `moneda = bs`: `monto_bs = monto`, `monto_usd = monto / tasa_bs_por_usd`.

Precisión: `numeric` en Postgres (nunca `float`), 2 decimales para
montos, y la tasa con la precisión que haga falta (`numeric(18,6)`) —
dividir entre una tasa redondeada a dos decimales arrastra error a los
totales del mes.

## 7. Manejo de errores y casos límite

- **Tasa faltante:** si no hay tasa del día, se usa la última cargada y
  la pantalla lo dice de forma visible ("Usando la tasa del 22/08:
  38,50"). No se bloquea el registro — que no se pueda anotar un gasto
  porque falta la tasa es peor que anotarlo con la de ayer.
- **Tasa cero o negativa:** rechazada por Zod y por un `check` en la base
  de datos. Con `moneda = bs` sería una división entre cero.
- **Monto cero o negativo:** rechazado. El signo lo determina `tipo`,
  nunca el monto: no existen "gastos negativos".
- **Transferencia a la misma cuenta:** rechazada (`check
  cuenta_origen_id <> cuenta_destino_id`).
- **Saldo negativo:** se permite y se muestra en rojo. Casi siempre
  significa que falta registrar un ingreso, no que la operación sea
  inválida; bloquearla haría que la gente deje de registrar.
- **Categoría o cuenta desactivada:** desaparece de los formularios
  nuevos, pero los movimientos históricos que la usan siguen mostrándola.
- **Doble envío:** `useSubmitOnce`, igual que en Control de Lavado. Con
  dinero, un doble clic duplica un gasto.
- **Sesión caducada a mitad del formulario:** borrador local con
  `useDraft`.
- **Corregir un error:** editar y borrar movimientos están permitidos
  para cualquier autenticado en v1, coherente con el modelo de confianza
  de la otra app. Se conserva `registrado_por` y `created_at` como rastro
  mínimo.

## 8. Zona horaria

Aplica **igual** la regla de `CLAUDE.md`, y por la misma razón:

> Toda frontera de calendario (inicio de día / semana / mes / año) y toda
> fecha que se muestre debe fijar `America/Caracas` explícitamente, nunca
> depender de la zona horaria del servidor.

Vercel corre en UTC. Un gasto registrado a las 9 de la noche en Caracas
es ya el día siguiente en UTC: sin fijar la zona, cae en el día
equivocado, y el corte del mes se equivoca en las últimas cuatro horas
del último día. Es un error silencioso — no falla nada, sólo suma mal.

Este error ya se encontró y corrigió **dos veces** en Control de Lavado
(commit `b036c8c`, y luego `calcularRangoPeriodo` y la celda de fecha del
historial de vehículos). La app de finanzas debe **portar
`lib/domain/periodo.ts` tal cual** — está resuelto y probado, con
`Intl.DateTimeFormat` sobre `America/Caracas` y el offset fijo de −4
(Venezuela no usa horario de verano desde 2016).

## 9. Pruebas

- **Unitarias sobre la conversión de moneda:** los cuatro casos de la
  sección 6, incluida la precisión de la división en `moneda = bs`.
- **Unitarias sobre el cálculo de saldos:** una cuenta con ingresos,
  gastos y transferencias en ambos sentidos cuadra con el saldo esperado.
- **Unitarias sobre los rangos de periodo** en `America/Caracas`,
  incluyendo el caso de las 9 p.m. del último día del mes (el que ya
  falló dos veces en la otra app).
- **Integración contra Supabase local:** que las restricciones (`check`
  de monto y tasa, transferencia a la misma cuenta) rechacen de verdad, y
  que `anon` no pueda ejecutar nada — la prueba que ya existe en
  `tests/integration/entradas-productos.test.ts` es el modelo a copiar.
- **Prueba de exportación a Excel** comparando el archivo contra lo que
  muestra la pantalla.
- Verificación manual en un celular real antes de cada entrega.

## 10. Fuera de alcance (v1)

- **Integración automática con Control de Lavado.** El camino natural
  para más adelante, cuando la app de finanzas ya esté en uso: darle
  precio de costo a `productos` en la app de lavado y que cada fila de
  `entradas_productos` pueda generar su gasto aquí. No se hace ahora
  porque obliga a decidir cómo se comunican dos proyectos de Supabase
  distintos, y eso es un diseño propio. Mientras tanto: doble tecleo.
- Facturación fiscal, SENIAT, IVA, notas de crédito.
- Cuentas por cobrar y por pagar (fiado, crédito a clientes).
- Nómina detallada por trabajador — la nómina entra como una categoría de
  gasto, no como un módulo. Nótese que Control de Lavado ya tiene el
  roster de lavadores (`0009_lavadores_roster.sql`), así que si esto se
  pide después, hay de dónde partir.
- Conciliación bancaria automática o importación de estados de cuenta.
- Presupuestos y alertas por exceder un presupuesto de categoría.
- Consulta automática de la tasa del BCV: la tasa se carga a mano. Traer
  una tasa de una fuente externa mete una dependencia de red en el
  camino crítico de registrar un gasto.
- Multi-sucursal, roles más allá de `es_master`, modo offline,
  notificaciones push, app nativa.

## 11. Decisiones abiertas

Estas quedan por confirmar antes de pasar al plan de implementación:

1. **Los supuestos de la sección 0**, en bloque — sobre todo que sean dos
   apps separadas y que incluya ingresos, no sólo gastos.
2. **Las categorías reales** del negocio: la semilla de la sección 4 es
   una propuesta. Es mejor arrancar con las categorías de verdad que
   corregirlas después con movimientos ya cargados.
3. **Las cuentas reales**: qué cajas y cuentas bancarias se manejan, y
   cuál es el saldo inicial de cada una al arrancar la app.
4. **El repositorio nuevo**: hay que crearlo. Falta decidir el nombre y
   si el proyecto de Supabase y el de Vercel se crean junto con él.
