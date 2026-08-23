# Registro de Productos — Rediseño del Flujo de Uso

**Fecha:** 2026-08-23
**Estado:** Aprobado por el usuario, pendiente de plan de implementación
**Contexto:** Feedback del usuario tras probar la app en uso real (primer feature
posterior al lanzamiento inicial, ver spec base
`docs/superpowers/specs/2026-08-17-control-lavado-design.md`).

## 1. Propósito

El registro de uso de productos dejó de ser un paso obligatorio pegado al final
del chequeo de lavado (que hace el chequeador, afuera, con el vehículo) y pasa
a ser un flujo independiente que llena la cajera (adentro, en caja), sobre
cualquier chequeo reciente que todavía no tenga productos registrados. El
catálogo de productos se siembra con los 10 productos reales que usa el negocio
en vez de arrancar vacío.

## 2. Alcance

- Los datos de `productos` y `uso_productos` (nombre, unidad de medida, stock
  actual/mínimo, cantidad usada por chequeo, descuento atómico de stock) **no
  cambian** — ya cubren lo necesario. Este rediseño es de flujo/UI, no de
  modelo de datos, salvo la nueva sección de reporte (sección 6).
- Se mantiene el control de stock (cantidad actual/mínimo, alerta de stock
  bajo) exactamente como está hoy.
- Un solo local, sin roles — "cajera" y "chequeador" son términos que
  describen quién hace cada tarea en la práctica, no un permiso diferenciado
  en el sistema. Cualquier usuario autenticado puede usar cualquier pantalla,
  igual que el resto de la app.
- Fuera de alcance para esta versión (ver sección 8).

## 3. Modelo de datos

Sin cambios en `productos` ni `uso_productos` (ver spec base §4). Se agrega
una migración de seed con los 10 productos iniciales:

| nombre | unidad_medida |
|---|---|
| Silicón de caucho | ml |
| Silicón de tablero | ml |
| Desengrasante medio | ml |
| Desengrasante automotriz | ml |
| Jabón | ml |
| Shampoo | ml |
| Fórmula marina | ml |
| Papeles posapiés | unidades |
| Restaurador de plásticos | ml |
| Ambientador | aplicaciones |

`stock_actual` y `stock_minimo` arrancan en 0 — el usuario los ajusta desde
`/catalogos/productos` (que sigue funcionando exactamente igual: agregar,
editar cantidades, desactivar) una vez que sepa cuánto stock real tiene al
lanzar esta versión. La unidad de medida de la tabla es una sugerencia
inicial editable — nada la fija en el código; el usuario puede corregirla
desde el mismo catálogo si al final quiere medir un producto distinto (por
ejemplo, en unidades/envases en vez de ml).

## 4. Flujo del chequeador (sin cambios de datos, cambia la UI)

En "Nuevo chequeo" (`/chequeos/new`), el flujo termina en el checklist: se
elimina el paso de `ProductoUsoForm` que aparecía después de guardar el
chequeo. Al guardar el checklist, el chequeo queda creado y el chequeador
navega directo al mismo destino que ya usa el resto del flujo (`/reportes`).
El chequeador nunca ve productos.

## 5. Flujo de la cajera — "Registrar productos"

Nuevo ítem en el menú principal (`/`), junto a los demás accesos operativos:
"Registrar productos" → `/productos/registrar`.

**Paso 1 — Lista de chequeos recientes** (`/productos/registrar`)
- Muestra los chequeos de las últimas 12 horas (suficiente para cubrir un
  turno completo sin mostrar chequeos viejos irrelevantes), más recientes
  primero.
- Cada fila: placa, tipo de servicio, hora del chequeo, y un indicador de si
  ya tiene productos registrados (✅) o no (pendiente).
- Clic en una fila sin productos lleva al Paso 2. Clic en una fila que ya
  tiene productos también permite entrar, para agregar más si hizo falta
  (no es de una sola vez — igual que hoy con `registrarUsoProducto`, cada
  envío es una fila nueva en `uso_productos`, no un reemplazo).

**Paso 2 — Formulario de productos** (`/productos/registrar/[chequeoId]`)
- Lista fija de los productos activos (los 10 del seed, o los que el usuario
  haya editado/agregado desde el catálogo), cada uno con un campo de
  cantidad en su unidad de medida.
- Todos los campos empiezan vacíos/en 0 — la cajera solo llena los que
  aplicaron a ese servicio y deja el resto en blanco.
- Un solo botón "Guardar" que registra en una sola operación todos los
  productos con cantidad > 0 (reutiliza `registrarUsoProducto` por producto,
  igual que hace hoy `ProductoUsoForm`internamente) y descuenta el stock de
  cada uno atómicamente. Cero productos con cantidad es un guardado válido
  (chequeo revisado, no se usó nada) — no un error.
- Al guardar, vuelve a la lista del Paso 1 mostrando ese chequeo ya como ✅.

## 6. Reporte de totales por producto

En `/reportes`, sección nueva "Totales de productos usados": para cada
producto activo, la suma de `cantidad` en `uso_productos` dentro de la misma
ventana de 90 días que ya usa el resto de la página, en su unidad de medida
(ej. "Shampoo: 3200 ml"). Se agrega junto a — no reemplaza — la alerta de
stock bajo que ya existe.

## 7. Manejo de errores y casos límite

- Si dos cajeras entran al mismo chequeo al mismo tiempo y ambas guardan,
  ambos envíos se aplican (cada uno es una fila nueva en `uso_productos`,
  el stock se descuenta atómicamente por cada uno) — no hay conflicto, solo
  suma. El indicador ✅/pendiente de la lista es informativo, no un bloqueo.
- Si el chequeo tiene cero lavadores o algo inválido (no debería pasar dado
  que `crear_chequeo` ya lo valida), la lista simplemente no debería mostrar
  ese chequeo como opción — no es un caso a manejar especialmente aquí.
- Cantidad negativa o no numérica en un campo de producto: mismo validador
  que ya existe en `registrarUsoProducto` (rechaza `cantidad <= 0`), así que
  un campo así simplemente se ignora al guardar en vez de dar error — más
  simple que pedirle a la cajera que corrija un campo que iba a dejar vacío
  de todas formas.

## 8. Fuera de alcance (esta versión)

- Ventana de "chequeos recientes" configurable por el usuario (queda fija en
  el plan, ajustable en código si hace falta después).
- Deshacer/editar una cantidad ya guardada (para corregir hay que ajustar el
  stock manualmente desde el catálogo, igual que cualquier otro ajuste de
  inventario hoy).
- Notificar a la cajera cuando hay chequeos pendientes (sin push, sin
  badge global — solo la lista al entrar a la pantalla).
- Reportes de productos por vehículo/chequeo individual (el reporte nuevo es
  solo el total agregado del periodo).
