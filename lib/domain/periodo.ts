export type Periodo = "hoy" | "semana" | "mes" | "anio";

export function calcularRangoPeriodo(
  periodo: string,
  ahora: Date = new Date()
): { desde: string; hasta: string } {
  const desde = new Date(ahora);

  switch (periodo) {
    case "hoy":
      desde.setHours(0, 0, 0, 0);
      break;
    case "semana": {
      const dia = ahora.getDay();
      const diasDesdeElLunes = dia === 0 ? 6 : dia - 1;
      desde.setDate(ahora.getDate() - diasDesdeElLunes);
      desde.setHours(0, 0, 0, 0);
      break;
    }
    case "anio":
      desde.setMonth(0, 1);
      desde.setHours(0, 0, 0, 0);
      break;
    case "mes":
    default:
      desde.setDate(1);
      desde.setHours(0, 0, 0, 0);
      break;
  }

  return { desde: desde.toISOString(), hasta: ahora.toISOString() };
}
