import { z } from 'zod';

import { DataSchema, NivelLegadoSchema } from './indexDoDia';

export const DirecaoSchema = z.enum(['H', 'V']);
export type Direcao = z.infer<typeof DirecaoSchema>;

export const PalavraSchema = z.object({
  num: z.number().int().min(1),
  dir: DirecaoSchema,
  lin: z.number().int().min(0),
  col: z.number().int().min(0),
  resposta: z.string().regex(/^[A-Z]{3,11}$/, 'resposta: só A–Z, 3 a 11 letras'),
  exibir: z.string().min(1),
  dica: z.string().min(3).max(60),
});
export type Palavra = z.infer<typeof PalavraSchema>;

const CorpoSchema = {
  id: z.string().min(1),
  origem: z.enum(['diaria', 'ia']),
  data: DataSchema,
  tema: z.string().min(1),
  linhas: z.number().int().min(1),
  colunas: z.number().int().min(1),
  palavras: z.array(PalavraSchema).min(2),
  versaoGerador: z.string().min(1),
  geradoEm: z.string().min(1),
};

/** Schema 3 (atual): uma grade por tema e dia (id `data-tema`), com palavras de níveis variados. */
export const GradeSchema = z.object({ schema: z.literal(3), ...CorpoSchema });
export type Grade = z.infer<typeof GradeSchema>;

/** Schema 2 (legado): uma grade por tema, dia e nível (id `data-tema-nivel`). Só para validar dias já publicados. */
export const GradeLegadaSchema = z.object({ schema: z.literal(2), nivel: NivelLegadoSchema, ...CorpoSchema });
export type GradeLegada = z.infer<typeof GradeLegadaSchema>;
