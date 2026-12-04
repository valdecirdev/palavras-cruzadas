import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

import {
  BancoSchema,
  ConfigSchema,
  GradeLegadaSchema,
  GradeSchema,
  IndexDoDiaSchema,
  IndexLegadoSchema,
  TemasArquivoSchema,
  validarBanco,
  validarGrade,
  type IndexDoDia,
  type IndexLegado,
  type Tema,
} from '../model';

/** Dias legados (schema 2, uma grade por nível): a repetição entre níveis só é proibida a partir desta data. */
const PRIMEIRO_DIA_SEM_REPETIR_ENTRE_NIVEIS = '2026-12-01';

/** Meta da seção 5: palavras ativas por tema, para não repetir por meses. */
export const META_PALAVRAS_ATIVAS = 300;

export const HistoricoArquivoSchema = z.object({
  schema: z.literal(1),
  historico: z.record(z.string(), z.record(z.string(), z.string())),
});
export type HistoricoArquivo = z.infer<typeof HistoricoArquivoSchema>;

export type Resultado = { erros: string[]; avisos: string[] };

function lerJson(arquivo: string, erros: string[]): unknown {
  try {
    return JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  } catch (e) {
    erros.push(`${path.basename(arquivo)}: não foi possível ler (${(e as Error).message})`);
    return undefined;
  }
}

function conferir<T>(rotulo: string, schema: z.ZodType<T>, valor: unknown, erros: string[]): T | undefined {
  if (valor === undefined) return undefined;
  const r = schema.safeParse(valor);
  if (r.success) return r.data;
  for (const i of r.error.issues) erros.push(`${rotulo}: ${i.path.join('.') || '(raiz)'} — ${i.message}`);
  return undefined;
}

/** Dia atual (schema 3): uma grade por tema em `<tema>.json`. */
function validarDia(raiz: string, dia: string, index: IndexDoDia | undefined, temas: Tema[], erros: string[]): void {
  if (!index) return;
  if (index.data !== dia) erros.push(`publicado/grades/${dia}/index.json: data ${index.data} não confere com a pasta`);
  for (const t of temas.filter((x) => x.ativo)) {
    if (!index.temas.includes(t.id)) erros.push(`publicado/grades/${dia}/index.json: falta o tema ativo "${t.id}"`);
  }
  for (const id of index.temas) {
    const rel = `publicado/grades/${dia}/${id}.json`;
    const grade = conferir(rel, GradeSchema, lerJson(path.join(raiz, rel), erros), erros);
    if (!grade) continue;
    if (grade.id !== `${dia}-${id}`) erros.push(`${rel}: id "${grade.id}" não confere com o arquivo`);
    if (grade.data !== dia || grade.tema !== id) erros.push(`${rel}: data/tema não conferem`);
    for (const e of validarGrade(grade)) erros.push(`${rel}: ${e}`);
  }
}

/** Dia legado (schema 2): uma grade por tema e nível. Continua publicado para as versões antigas do app. */
function validarDiaLegado(raiz: string, dia: string, index: IndexLegado | undefined, erros: string[]): void {
  if (!index) return;
  for (const t of index.temas) {
    // a mesma palavra não pode aparecer em dois níveis do mesmo tema no mesmo dia (a partir do primeiro dia da regra)
    const vistas = new Map<string, string>();
    for (const n of t.niveis) {
      const rel = `publicado/grades/${dia}/${t.id}-${n}.json`;
      const grade = conferir(rel, GradeLegadaSchema, lerJson(path.join(raiz, rel), erros), erros);
      if (!grade) continue;
      if (grade.id !== `${dia}-${t.id}-${n}`) erros.push(`${rel}: id "${grade.id}" não confere com o arquivo`);
      if (grade.data !== dia || grade.tema !== t.id || grade.nivel !== n) erros.push(`${rel}: data/tema/nível não conferem`);
      for (const e of validarGrade(grade)) erros.push(`${rel}: ${e}`);
      for (const w of grade.palavras) {
        const outro = vistas.get(w.resposta);
        if (outro && dia >= PRIMEIRO_DIA_SEM_REPETIR_ENTRE_NIVEIS) erros.push(`${rel}: a palavra ${w.resposta} também aparece no nível ${outro} do mesmo dia`);
        else vistas.set(w.resposta, n);
      }
    }
  }
}

/** Valida banco/, temas.json, config.json, historico.json e tudo que está em publicado/. */
export function validarRepositorio(raiz: string): Resultado {
  const erros: string[] = [];
  const avisos: string[] = [];

  const temas = conferir('temas.json', TemasArquivoSchema, lerJson(path.join(raiz, 'temas.json'), erros), erros);
  conferir('config.json', ConfigSchema, lerJson(path.join(raiz, 'config.json'), erros), erros);
  conferir('historico.json', HistoricoArquivoSchema, lerJson(path.join(raiz, 'historico.json'), erros), erros);

  // banco/
  const pastaBanco = path.join(raiz, 'banco');
  const arquivos = fs.existsSync(pastaBanco) ? fs.readdirSync(pastaBanco).filter((f) => f.endsWith('.json')) : [];
  for (const f of arquivos) {
    const id = f.replace(/\.json$/, '');
    const banco = conferir(`banco/${f}`, BancoSchema, lerJson(path.join(pastaBanco, f), erros), erros);
    if (!banco) continue;
    if (banco.tema !== id) erros.push(`banco/${f}: o campo "tema" (${banco.tema}) deve ser igual ao nome do arquivo`);
    for (const e of validarBanco(banco)) erros.push(`banco/${f}: ${e}`);
    const ativas = banco.palavras.filter((p) => p.ativa).length;
    if (ativas < META_PALAVRAS_ATIVAS) avisos.push(`banco/${f}: ${ativas} palavras ativas (meta: ${META_PALAVRAS_ATIVAS})`);
  }
  for (const t of temas?.temas ?? []) {
    if (t.ativo && !arquivos.includes(`${t.id}.json`)) erros.push(`temas.json: o tema "${t.id}" não tem banco/${t.id}.json`);
  }

  // publicado/
  const pastaGrades = path.join(raiz, 'publicado', 'grades');
  const dias = fs.existsSync(pastaGrades) ? fs.readdirSync(pastaGrades).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)) : [];
  for (const dia of dias) {
    const pasta = path.join(pastaGrades, dia);
    const bruto = lerJson(path.join(pasta, 'index.json'), erros);
    const rotuloIndex = `publicado/grades/${dia}/index.json`;
    const versao = (bruto as { schema?: number } | undefined)?.schema;
    if (versao === 2) validarDiaLegado(raiz, dia, conferir(rotuloIndex, IndexLegadoSchema, bruto, erros), erros);
    else validarDia(raiz, dia, conferir(rotuloIndex, IndexDoDiaSchema, bruto, erros), temas?.temas ?? [], erros);
  }
  return { erros, avisos };
}
