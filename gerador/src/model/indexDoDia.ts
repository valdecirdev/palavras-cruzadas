import { z } from 'zod';

export const DataSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'data deve ser AAAA-MM-DD');

export const NivelLegadoSchema = z.enum(['facil', 'medio', 'dificil']);
export type NivelLegado = z.infer<typeof NivelLegadoSchema>;

/** Schema 3 (atual): uma grade por tema no dia (`<tema>.json`). */
export const IndexDoDiaSchema = z.object({
  schema: z.literal(3),
  data: DataSchema,
  temas: z.array(z.string().min(1)).min(1),
});
export type IndexDoDia = z.infer<typeof IndexDoDiaSchema>;

/** Schema 2 (legado): cada tema lista os níveis publicados (`<tema>-<nivel>.json`). Só para validar dias já publicados. */
export const IndexLegadoSchema = z.object({
  schema: z.literal(2),
  data: DataSchema,
  temas: z.array(z.object({ id: z.string().min(1), niveis: z.array(NivelLegadoSchema).min(1) })).min(1),
});
export type IndexLegado = z.infer<typeof IndexLegadoSchema>;
