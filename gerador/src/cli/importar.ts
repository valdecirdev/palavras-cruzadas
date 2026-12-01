/**
 * Importa um lote de palavras para banco/<tema>.json.
 * Uso: npm run importar -- <tema> <arquivo-do-lote>
 * Cada linha do lote: Exibir|Dica|nivel   (linhas vazias e as que começam com # são ignoradas)
 * Linhas fora das regras do validador ou repetidas são puladas e listadas no final.
 */
import fs from 'node:fs';
import path from 'node:path';

import { BancoSchema, dicaVazaResposta, type PalavraBanco } from '../model/banco';
import { normalizarResposta } from '../model/validarGrade';
import { RAIZ } from './raiz';

const [tema, lote] = process.argv.slice(2);
if (!tema || !lote) {
  console.error('Uso: npm run importar -- <tema> <arquivo-do-lote>');
  process.exit(1);
}

const arquivo = path.join(RAIZ, 'banco', `${tema}.json`);
const banco = BancoSchema.parse(JSON.parse(fs.readFileSync(arquivo, 'utf8')));
const vistas = new Set(banco.palavras.map((p) => p.resposta));

const novas: PalavraBanco[] = [];
const puladas: string[] = [];
for (const [i, bruta] of fs.readFileSync(lote, 'utf8').split('\n').entries()) {
  const linha = bruta.trim();
  if (!linha || linha.startsWith('#')) continue;
  const [exibir, dica, nivelTxt] = linha.split('|').map((s) => s.trim());
  const nivel = Number(nivelTxt);
  const resposta = normalizarResposta(exibir ?? '');
  const motivo = !exibir || !dica || !nivelTxt
    ? 'linha incompleta'
    : !/^[A-Z]{3,11}$/.test(resposta) || /[\s-]/.test(exibir)
      ? 'resposta fora de A–Z, 3 a 11 letras'
      : dica.length < 3 || dica.length > 60
        ? 'dica fora de 3–60 caracteres'
        : ![1, 2, 3].includes(nivel)
          ? 'nível inválido'
          : dicaVazaResposta(dica, resposta)
            ? 'dica vaza a resposta'
            : vistas.has(resposta)
              ? 'já existe no banco'
              : null;
  if (motivo) {
    puladas.push(`linha ${i + 1} (${exibir}): ${motivo}`);
    continue;
  }
  vistas.add(resposta);
  novas.push({ resposta, exibir, dica, nivel, ativa: true });
}

banco.palavras.push(...novas);
fs.writeFileSync(arquivo, `${JSON.stringify(banco, null, 2)}\n`);
console.log(`${tema}: +${novas.length} palavras (total ${banco.palavras.length}), ${puladas.length} puladas.`);
for (const p of puladas) console.log(`  pulada: ${p}`);
