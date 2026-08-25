import { z } from "zod";

export const vehiculoSchema = z.object({
  placa: z.string().min(1, "La placa es obligatoria"),
  marcaModelo: z.string().min(1, "La marca/modelo es obligatoria"),
  tipo: z.string().min(1, "El tipo es obligatorio"),
});

export const productoSchema = z.object({
  nombre: z.string().min(1, "El nombre es obligatorio"),
  unidadMedida: z.string().min(1, "La unidad de medida es obligatoria"),
  stockActual: z.number().min(0),
  stockMinimo: z.number().min(0),
});

export const equipoSchema = z.object({
  nombre: z.string().min(1, "El nombre es obligatorio"),
  descripcion: z.string().nullable(),
});

export const fallaSchema = z.object({
  // .trim() transforms the value, so crearFalla must insert parsed.data.*
  // (not the raw input) for the trim to actually reach the database.
  descripcion: z.string().trim().min(1, "La descripción de la falla es obligatoria"),
  chequeoItemId: z.string().nullable(),
  chequeoId: z.string().nullable(),
  vehiculoId: z.string().nullable(),
  equipoId: z.string().nullable(),
  productoId: z.string().nullable(),
});

export const iniciarChequeoSchema = z.object({
  vehiculoId: z.string().min(1),
  tipoServicio: z.string().min(1, "El tipo de servicio es obligatorio"),
  registradoPor: z.string().min(1),
  lavadores: z.array(z.string()).min(1, "Debe indicar al menos un lavador"),
  encargadoId: z.string().min(1, "Debe indicar un encargado"),
  notasPertenencias: z.string().optional(),
});

export const completarChecklistSchema = z.object({
  items: z
    .array(
      z.object({
        puntoChecklistId: z.string().min(1),
        resultado: z.enum(["excelente", "corregir"]),
        descripcionFalla: z.string().optional(),
      })
    )
    .length(14, "Debe evaluar los 14 puntos del checklist")
    .superRefine((items, ctx) => {
      items.forEach((item, index) => {
        if (item.resultado === "corregir" && !item.descripcionFalla?.trim()) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Debe describir la falla para cada punto marcado como Corregir",
            path: [index, "descripcionFalla"],
          });
        }
      });
    }),
});

export const editarFallaSchema = z.object({
  descripcion: z.string().trim().min(1, "La descripción de la falla es obligatoria"),
});
