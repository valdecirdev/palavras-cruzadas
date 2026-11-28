/**
 * O "dia do jogo" muda à meia-noite de America/Sao_Paulo.
 * O Brasil não tem horário de verão desde 2019, então o fuso é fixo em UTC−3.
 */
const OFFSET_SP_MS = -3 * 60 * 60 * 1000;

const dois = (n: number) => String(n).padStart(2, '0');

/** "2026-11-28" */
export function diaDoJogo(agora: Date): string {
  const sp = new Date(agora.getTime() + OFFSET_SP_MS);
  return `${sp.getUTCFullYear()}-${dois(sp.getUTCMonth() + 1)}-${dois(sp.getUTCDate())}`;
}

/** Soma `n` dias (pode ser negativo) a um dia "AAAA-MM-DD". */
export function somarDias(dia: string, n: number): string {
  const [a, m, d] = dia.split('-').map(Number);
  const t = new Date(Date.UTC(a, m - 1, d + n));
  return `${t.getUTCFullYear()}-${dois(t.getUTCMonth() + 1)}-${dois(t.getUTCDate())}`;
}
