import { z } from 'zod';

import { contraste } from './contraste';

export const NivelSchema = z.enum(['facil', 'medio', 'dificil']);
export type Nivel = z.infer<typeof NivelSchema>;

const HexSchema = z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'cor deve ser #RRGGBB');

export const TemaSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    nome: z.string().min(1),
    descricao: z.string().min(1),
    cor: z.object({ forte: HexSchema, clara: HexSchema, destaque: HexSchema }),
    icone: z.string().min(1),
    nivel: NivelSchema,
    ordem: z.number().int(),
    ativo: z.boolean(),
  })
  .refine((t) => contraste(t.cor.forte, t.cor.clara) >= 4.5, {
    message: 'contraste de cor.forte sobre cor.clara deve ser ≥ 4,5:1',
    path: ['cor'],
  });
export type Tema = z.infer<typeof TemaSchema>;

export const TemasArquivoSchema = z.object({
  schema: z.literal(1),
  temas: z.array(TemaSchema),
});
export type TemasArquivo = z.infer<typeof TemasArquivoSchema>;
