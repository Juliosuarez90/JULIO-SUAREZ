insert into productos (nombre, unidad_medida, stock_actual, stock_minimo)
select v.nombre, v.unidad_medida, v.stock_actual, v.stock_minimo
from (values
  ('Silicón de caucho', 'ml', 0, 0),
  ('Silicón de tablero', 'ml', 0, 0),
  ('Desengrasante medio', 'ml', 0, 0),
  ('Desengrasante automotriz', 'ml', 0, 0),
  ('Jabón', 'ml', 0, 0),
  ('Shampoo', 'ml', 0, 0),
  ('Fórmula marina', 'ml', 0, 0),
  ('Papeles posapiés', 'unidades', 0, 0),
  ('Restaurador de plásticos', 'ml', 0, 0),
  ('Ambientador', 'aplicaciones', 0, 0)
) as v(nombre, unidad_medida, stock_actual, stock_minimo)
where not exists (
  select 1 from productos p where p.nombre = v.nombre
);
