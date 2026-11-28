import { z } from 'zod';

import { NivelSchema } from './tema';

export const DataSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'data deve ser AAAA-MM-DD');

const IndexV1Schema = z.object({
  schema: z.literal(1),
  data: DataSchema,
  temas: z.array(z.string().min(1)).min(1),
});

/** Schema 2: cada tema lista os níveis publicados no dia. */
const IndexV2Schema = z.object({
  schema: z.literal(2),
  data: DataSchema,
  temas: z
    .array(z.object({ id: z.string().min(1), niveis: z.array(NivelSchema).min(1) }))
    .min(1),
});

export const IndexDoDiaSchema = z.union([IndexV1Schema, IndexV2Schema]);
export type IndexDoDia = z.infer<typeof IndexDoDiaSchema>;
