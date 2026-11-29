import { z } from 'zod';

export const ConfigSchema = z.object({
  schema: z.literal(1),
  minVersaoApp: z.number().int().min(1),
  ajudas: z.object({
    porCruzadinha: z.number().int().min(0),
    custoRevelarLetra: z.number().int().min(0),
    custoRevelarPalavra: z.number().int().min(0),
    conferirGratis: z.boolean(),
    /** Quantas vezes por cruzadinha se pode conferir uma palavra. */
    limiteConferirPalavra: z.number().int().min(0).default(3),
    /** Quantas vezes por cruzadinha se pode conferir a grade toda. */
    limiteConferirGrade: z.number().int().min(0).default(1),
  }),
  flags: z.object({
    anuncios: z.boolean(),
    assinatura: z.boolean(),
    iaSobDemanda: z.boolean(),
  }),
  anuncios: z.object({
    ajudasPorAnuncio: z.number().int().min(0),
    limiteDiario: z.number().int().min(0),
  }),
});
export type Config = z.infer<typeof ConfigSchema>;
