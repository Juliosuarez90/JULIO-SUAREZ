import type { SupabaseClient } from "@supabase/supabase-js";

export async function uploadFallaFoto(
  supabase: SupabaseClient,
  fallaId: string,
  file: File
): Promise<string> {
  const path = `${fallaId}/${Date.now()}-${file.name}`;
  const bucket = supabase.storage.from("falla-fotos");

  let lastError: { message: string } | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const { error } = await bucket.upload(path, file);
    if (!error) {
      const { error: insertError } = await supabase
        .from("falla_fotos")
        .insert({ falla_id: fallaId, url: path });
      if (insertError) throw new Error(insertError.message);
      return path;
    }
    lastError = error as { message: string };
  }
  throw new Error(lastError?.message ?? "No se pudo subir la foto");
}
