import { z } from 'zod';

import { normalizarResposta } from './validarGrade';

export const PalavraBancoSchema = z.object({
  resposta: z.string().regex(/^[A-Z]{3,11}$/, 'resposta: só A–Z, 3 a 11 letras'),
  exibir: z.string().min(1),
  dica: z.string().min(3).max(60),
  nivel: z.number().int().min(1).max(3),
  ativa: z.boolean(),
});
export type PalavraBanco = z.infer<typeof PalavraBancoSchema>;

export const BancoSchema = z.object({
  schema: z.literal(1),
  tema: z.string().min(1),
  palavras: z.array(PalavraBancoSchema),
});
export type Banco = z.infer<typeof BancoSchema>;

/** A dica não pode conter a resposta nem sua raiz óbvia (primeiras 5 letras, em palavras com 6+). */
export function dicaVazaResposta(dica: string, resposta: string): boolean {
  const tokens = normalizarResposta(dica).split(/[^A-Z]+/).filter(Boolean);
  const raiz = resposta.length >= 6 ? resposta.slice(0, 5) : resposta;
  return tokens.some((t) => t.startsWith(raiz) || (t.length >= 4 && resposta.startsWith(t) && resposta.length - t.length <= 1));
}

/** Regras do validador da seção 5. Devolve a lista de erros (vazia = banco válido). */
export function validarBanco(banco: Banco): string[] {
  const erros: string[] = [];
  const vistas = new Set<string>();
  for (const p of banco.palavras) {
    if (normalizarResposta(p.exibir) !== p.resposta) erros.push(`${p.resposta}: "exibir" (${p.exibir}) não gera a resposta`);
    if (dicaVazaResposta(p.dica, p.resposta)) erros.push(`${p.resposta}: a dica contém a resposta ou sua raiz`);
    if (vistas.has(p.resposta)) erros.push(`${p.resposta}: resposta duplicada no tema`);
    vistas.add(p.resposta);
  }
  return erros;
}
