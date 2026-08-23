// This app is single-location, Venezuela-only. Caracas is a fixed UTC-4
// offset (no DST since 2016), so all calendar-boundary math below is done
// against the Caracas calendar, not the server's ambient local timezone —
// see CLAUDE.md's "Zona horaria" note for why this matters on a deployed
// (UTC-default) host.
const ZONA_HORARIA = "America/Caracas";
const OFFSET_CARACAS_HORAS = 4;
const MS_POR_DIA = 24 * 60 * 60 * 1000;

const DIAS_SEMANA: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export const PERIODOS_VALIDOS = ["hoy", "semana", "mes", "anio"] as const;
export type Periodo = (typeof PERIODOS_VALIDOS)[number];

function partesCaracas(fecha: Date): { anio: number; mes: number; dia: number; diaSemana: string } {
  const formateador = new Intl.DateTimeFormat("en-CA", {
    timeZone: ZONA_HORARIA,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  });
  const partes = formateador.formatToParts(fecha);
  const obtener = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? "";

  return {
    anio: Number(obtener("year")),
    mes: Number(obtener("month")),
    dia: Number(obtener("day")),
    diaSemana: obtener("weekday"),
  };
}

// Caracas midnight expressed as the equivalent UTC instant (00:00 Caracas ==
// 04:00 UTC, since the offset is fixed).
function medianocheCaracasUTC(anio: number, mes: number, dia: number): Date {
  return new Date(Date.UTC(anio, mes - 1, dia, OFFSET_CARACAS_HORAS, 0, 0));
}

export function calcularRangoPeriodo(
  periodo: string,
  ahora: Date = new Date()
): { desde: string; hasta: string } {
  const { anio, mes, dia, diaSemana } = partesCaracas(ahora);
  let desde: Date;

  switch (periodo) {
    case "hoy":
      desde = medianocheCaracasUTC(anio, mes, dia);
      break;
    case "semana": {
      const diaNum = DIAS_SEMANA[diaSemana] ?? 0;
      const diasDesdeElLunes = diaNum === 0 ? 6 : diaNum - 1;
      const medianocheHoy = medianocheCaracasUTC(anio, mes, dia);
      // Caracas has no DST, so subtracting whole days in UTC milliseconds
      // always lands on the correct Caracas midnight, even across a
      // month/year boundary.
      desde = new Date(medianocheHoy.getTime() - diasDesdeElLunes * MS_POR_DIA);
      break;
    }
    case "anio":
      desde = medianocheCaracasUTC(anio, 1, 1);
      break;
    case "mes":
    default:
      desde = medianocheCaracasUTC(anio, mes, 1);
      break;
  }

  return { desde: desde.toISOString(), hasta: ahora.toISOString() };
}
