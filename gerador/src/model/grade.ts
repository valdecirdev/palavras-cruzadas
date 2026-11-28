import { z } from 'zod';

import { DataSchema } from './indexDoDia';
import { NivelSchema } from './tema';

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

export const GradeSchema = z.object({
  /** 1 = uma grade por tema/dia (id `data-tema`); 2 = uma por tema, dia e nível (id `data-tema-nivel`). */
  schema: z.union([z.literal(1), z.literal(2)]),
  id: z.string().min(1),
  origem: z.enum(['diaria', 'ia']),
  data: DataSchema,
  tema: z.string().min(1),
  nivel: NivelSchema,
  linhas: z.number().int().min(1),
  colunas: z.number().int().min(1),
  palavras: z.array(PalavraSchema).min(2),
  versaoGerador: z.string().min(1),
  geradoEm: z.string().min(1),
});
export type Grade = z.infer<typeof GradeSchema>;
