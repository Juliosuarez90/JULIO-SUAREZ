# Control de Fallas y Mantenimiento — Área de Lavado

**Fecha:** 2026-08-17
**Estado:** Aprobado por el usuario, pendiente de plan de implementación

## 1. Propósito

Reemplazar el control de calidad en papel del área de lavado (formulario físico
de checklist por vehículo) por una aplicación web accesible desde la nube, que
permita a varias personas registrar y consultar, en cualquier momento y desde
cualquier dispositivo, los chequeos de lavado, las fallas encontradas, el uso
de productos, y el mantenimiento de los equipos de trabajo.

## 2. Alcance

- Un solo local de lavado (no multi-sucursal).
- Todos los usuarios autenticados tienen el mismo nivel de permisos; no hay
  distinción de roles (operario/admin) en esta versión.
- Se asume conexión a internet confiable en el área de trabajo; no se
  requiere modo offline.
- "Tiempo real" significa datos siempre sincronizados y consistentes para
  todos los usuarios al consultar — no se requiere actualización en vivo
  tipo push mientras la pantalla está abierta.
- Fuera de alcance para esta versión (ver sección 9).

## 3. Arquitectura

- **Frontend:** aplicación web en React (Next.js), responsiva, empaquetada
  como PWA (instalable en la pantalla de inicio del celular). Una sola
  interfaz sirve tanto a operarios en campo como a consultas desde
  computadora.
- **Backend / nube:** Supabase (Postgres administrado) provee base de
  datos, autenticación de usuarios individuales (correo/contraseña),
  almacenamiento de archivos (fotos de fallas) y acceso multiusuario
  concurrente mediante su cliente en tiempo real.
- **Hosting:** Vercel.
- **Exportación de reportes:** generación de Excel/PDF del lado del
  cliente a partir de los datos consultados, sin servicio adicional.

## 4. Modelo de datos

### usuarios (gestionado por Supabase Auth)
- `id` (uuid, PK)
- `nombre_completo` (text)
- `email` (text)
- `activo` (boolean)

### vehiculos
- `id` (uuid, PK)
- `placa` (text, único)
- `marca_modelo` (text)
- `tipo` (text)
- `activo` (boolean)
- `created_at`

### puntos_checklist
Catálogo fijo, precargado con los 14 puntos actuales del formulario en
papel, editable a futuro:
Retrovisores, Vidrios, Tapicería, Alfombras, Orillas puertas, Maletera,
Exterior vehículo, Guardafangos, Rines, Cauchos, Motor, Transmisión,
Chasis, Cajón o Platabanda.
- `id` (uuid, PK)
- `nombre` (text)
- `orden` (int)
- `activo` (boolean)

### productos
- `id` (uuid, PK)
- `nombre` (text)
- `unidad_medida` (text)
- `stock_actual` (numeric)
- `stock_minimo` (numeric)
- `activo` (boolean)

### equipos
Catálogo de equipos de trabajo (maquinaria). Independiente del flujo de
chequeo de lavado; solo se usa para su historial de mantenimiento.
- `id` (uuid, PK)
- `nombre` (text)
- `descripcion` (text)
- `activo` (boolean)

### chequeos
Una sesión de inspección de lavado de un vehículo.
- `id` (uuid, PK)
- `vehiculo_id` (FK → vehiculos)
- `tipo_servicio` (text)
- `fecha_hora` (timestamptz, default now())
- `registrado_por` (FK → usuarios)
- `created_at`

### chequeo_lavadores (tabla puente, N:M)
Una o varias personas pueden realizar el servicio de un mismo vehículo.
- `chequeo_id` (FK → chequeos)
- `usuario_id` (FK → usuarios)

### chequeo_items
Resultado de cada punto del checklist dentro de un chequeo.
- `id` (uuid, PK)
- `chequeo_id` (FK → chequeos)
- `punto_checklist_id` (FK → puntos_checklist)
- `resultado` (enum: `excelente` | `corregir`)
- `nota_pertenencias` (text, opcional)

### fallas
Se genera desde un `chequeo_item` marcado como `corregir`, o se reporta
suelta (sin chequeo asociado).
- `id` (uuid, PK)
- `chequeo_item_id` (FK → chequeo_items, nullable)
- `vehiculo_id` (FK → vehiculos, nullable)
- `equipo_id` (FK → equipos, nullable) — si la causa fue un equipo
- `producto_id` (FK → productos, nullable) — si la causa fue un producto
- `descripcion` (text, obligatorio)
- `fecha` (timestamptz)
- `reportado_por` (FK → usuarios)
- `estado` (enum: `abierta` | `resuelta`)
- `created_at`

### falla_fotos
- `id` (uuid, PK)
- `falla_id` (FK → fallas)
- `url` (text, ruta en Supabase Storage)
- `created_at`

### uso_productos
- `id` (uuid, PK)
- `chequeo_id` (FK → chequeos)
- `producto_id` (FK → productos)
- `cantidad` (numeric)
- `created_at`

### mantenimientos_equipo
Sección aparte del chequeo de lavado, para llevar el historial de
mantenimiento de los equipos de trabajo.
- `id` (uuid, PK)
- `equipo_id` (FK → equipos)
- `fecha` (timestamptz)
- `descripcion` (text)
- `realizado_por` (FK → usuarios)
- `falla_id` (FK → fallas, nullable) — vínculo opcional a la falla que
  originó este mantenimiento; al guardar puede marcar esa falla como
  `resuelta`.
- `created_at`

## 5. Flujos principales

**Realizar un chequeo de lavado**
1. El usuario elige el vehículo del catálogo (o registra uno nuevo).
2. Indica tipo de servicio y el o los lavadores que realizan el servicio.
3. Recorre los 14 puntos del checklist marcando cada uno como `Excelente`
   o `Corregir`, con nota de `Pertenencias` si encuentra algo.
4. Cada punto marcado `Corregir` abre el registro de una falla:
   descripción (obligatoria), fotos, y opcionalmente equipo o producto
   causante.
5. Registra los productos usados en el servicio con su cantidad — esto
   descuenta del stock automáticamente.
6. Guarda el chequeo; queda disponible de inmediato para cualquier otro
   usuario que consulte.

**Reportar una falla suelta**
Para casos fuera de un chequeo (p. ej. un equipo se dañó sin estar en uso
de lavado): se indica vehículo y/o equipo relacionado (opcional),
descripción y fotos.

**Gestionar catálogos**
Cualquier usuario puede añadir, editar o desactivar vehículos, productos,
equipos y puntos del checklist.

**Registrar mantenimiento de equipo**
Sección aparte del área de lavado: se elige el equipo, fecha, qué se
hizo y quién lo hizo, con vínculo opcional a una falla abierta
relacionada (al guardar, esa falla puede marcarse como resuelta).

**Consultar reportes**
- Historial de fallas filtrable por vehículo, equipo y rango de fechas.
- **Ranking de fallas por lavador**: cada lavador acumula una falla por
  cada chequeo en el que participó y hubo un punto en `Corregir`. Si
  varias personas lavaron el mismo vehículo juntas, la falla suma
  individualmente para cada una. Filtrable por periodo (semana, mes,
  histórico). Permite identificar quién necesita más apoyo o
  capacitación para mejorar el servicio.
- Estadísticas: fallas más frecuentes por punto de checklist, tendencia
  en el tiempo.
- Exportación a Excel/PDF.
- Alerta simple cuando un producto baja de su stock mínimo.

## 6. Manejo de errores y casos límite

- **Fotos:** si falla la subida por una interrupción momentánea de
  conexión, se reintenta automáticamente sin bloquear el guardado del
  resto del chequeo.
- **Validación:** no se puede marcar un punto como `Corregir` sin al
  menos una descripción de la falla.
- **Inventario concurrente:** el descuento de stock ante uso simultáneo
  del mismo producto por distintos usuarios se hace de forma atómica en
  la base de datos.
- **Doble envío:** el botón de guardar se deshabilita tras el primer
  clic, para evitar chequeos duplicados.
- **Sesión expirada:** si la sesión caduca a mitad de un formulario
  largo, se guarda un borrador local para no perder lo ya llenado.

## 7. Pruebas

- Unitarias sobre la lógica clave: generación de fallas desde el
  checklist, descuento de stock, validaciones de formularios.
- Integración contra Supabase: confirmar que cualquier usuario
  autenticado puede leer/escribir correctamente (no hay roles
  diferenciados en esta versión).
- Verificación manual en un celular real y en navegador de escritorio
  antes de cada entrega.
- Prueba de exportación (Excel/PDF) comparando contra lo mostrado en
  pantalla.

## 8. Fuera de alcance (v1)

- Múltiples sucursales / multi-tenant.
- Roles y permisos diferenciados entre usuarios.
- Modo offline y sincronización diferida.
- App nativa (Android/iOS) — se evaluará envolver la PWA con Capacitor
  más adelante si resulta necesario.
- Programación de mantenimientos preventivos futuros y alertas de
  mantenimiento vencido (solo se lleva historial de mantenimientos ya
  realizados).
- Gestión de inventario avanzada (proveedores, órdenes de compra); solo
  se lleva stock actual, mínimo y descuento por uso.
- Notificaciones push.
