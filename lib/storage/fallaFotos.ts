import type { SupabaseClient } from "@supabase/supabase-js";

const BUCKET = "falla-fotos";

// The bucket is private (0001_init_schema.sql), so a photo is only viewable
// through a short-lived signed URL minted per request. An hour is long
// enough to look through a chequeo's fallas without the links outliving the
// page they were rendered on.
const VIGENCIA_URL_SEGUNDOS = 60 * 60;

export interface FallaFoto {
  id: string;
  /** Object path inside the bucket — the stable identity, safe to store. */
  ruta: string;
  /** Time-limited viewing URL; null if signing failed for this object. */
  url: string | null;
}

export async function listarFotosDeFalla(
  supabase: SupabaseClient,
  fallaId: string
): Promise<FallaFoto[]> {
  const { data, error } = await supabase
    .from("falla_fotos")
    .select("id, url")
    .eq("falla_id", fallaId)
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);

  const filas = (data ?? []) as { id: string; url: string }[];
  if (filas.length === 0) return [];

  const { data: firmadas, error: firmaError } = await supabase.storage
    .from(BUCKET)
    .createSignedUrls(
      filas.map((f) => f.url),
      VIGENCIA_URL_SEGUNDOS
    );
  if (firmaError) throw new Error(firmaError.message);

  // createSignedUrls answers in the same order it was asked, and reports a
  // per-object error rather than failing the whole batch — a photo whose
  // object went missing must not blank out the rest of the gallery.
  return filas.map((f, i) => ({
    id: f.id,
    ruta: f.url,
    url: firmadas?.[i]?.signedUrl ?? null,
  }));
}

export async function borrarFallaFoto(
  supabase: SupabaseClient,
  fotoId: string,
  ruta: string
): Promise<void> {
  // Remove the object first: if the row went first and this failed, the
  // object would be orphaned in the bucket with nothing left pointing at it.
  const { error: storageError } = await supabase.storage.from(BUCKET).remove([ruta]);
  if (storageError) throw new Error(storageError.message);

  const { error } = await supabase.from("falla_fotos").delete().eq("id", fotoId);
  if (error) throw new Error(error.message);
}
