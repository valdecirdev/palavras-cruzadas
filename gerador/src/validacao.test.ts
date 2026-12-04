import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { RAIZ } from './cli/raiz';
import { validarRepositorio } from './cli/validacao';
import { gerarGrade } from './gerador';
import { BancoSchema } from './model';

const DIA = '2026-12-10';
let raiz = '';

const ler = (rel: string) => JSON.parse(fs.readFileSync(path.join(RAIZ, rel), 'utf8'));
const gravar = (rel: string, v: unknown) => {
  fs.mkdirSync(path.dirname(path.join(raiz, rel)), { recursive: true });
  fs.writeFileSync(path.join(raiz, rel), JSON.stringify(v));
};

/** Repositório mínimo (só o tema natureza) com um dia publicado no schema 3. */
beforeAll(() => {
  raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'conteudo-'));
  const temas = ler('temas.json');
  temas.temas = temas.temas.filter((t: { id: string }) => t.id === 'natureza');
  gravar('temas.json', temas);
  gravar('config.json', ler('config.json'));
  gravar('historico.json', { schema: 1, historico: {} });
  gravar('banco/natureza.json', ler('banco/natureza.json'));
  const grade = gerarGrade({ tema: 'natureza', data: DIA, banco: BancoSchema.parse(ler('banco/natureza.json')), tentativas: 20 });
  gravar(`publicado/grades/${DIA}/natureza.json`, grade);
  gravar(`publicado/grades/${DIA}/index.json`, { schema: 3, data: DIA, temas: ['natureza'] });
});
afterAll(() => fs.rmSync(raiz, { recursive: true, force: true }));

const erros = () => validarRepositorio(raiz).erros;

describe('validador: dia no schema 3', () => {
  it('aceita um dia com uma grade por tema', () => {
    expect(erros()).toEqual([]);
  });

  it('reprova id, tema ou data que não conferem com o arquivo', () => {
    const rel = `publicado/grades/${DIA}/natureza.json`;
    const original = JSON.parse(fs.readFileSync(path.join(raiz, rel), 'utf8'));
    gravar(rel, { ...original, id: `${DIA}-natureza-medio` });
    expect(erros().some((e) => e.includes('id'))).toBe(true);
    gravar(rel, { ...original, tema: 'cinema' });
    expect(erros().some((e) => e.includes('data/tema'))).toBe(true);
    gravar(rel, original);
    expect(erros()).toEqual([]);
  });

  it('reprova índice sem um tema ativo e grade inexistente', () => {
    const idx = `publicado/grades/${DIA}/index.json`;
    gravar(idx, { schema: 3, data: DIA, temas: ['cinema'] });
    const e = erros();
    expect(e.some((x) => x.includes('falta o tema ativo "natureza"'))).toBe(true);
    expect(e.some((x) => x.includes('cinema.json'))).toBe(true);
    gravar(idx, { schema: 3, data: DIA, temas: ['natureza'] });
  });

  it('grade com palavras conflitantes é reprovada', () => {
    const rel = `publicado/grades/${DIA}/natureza.json`;
    const original = JSON.parse(fs.readFileSync(path.join(raiz, rel), 'utf8'));
    const ruim = JSON.parse(JSON.stringify(original));
    ruim.palavras[0].dir = ruim.palavras[0].dir === 'H' ? 'V' : 'H';
    gravar(rel, ruim);
    expect(erros().length).toBeGreaterThan(0);
    gravar(rel, original);
  });
});

describe('validador: dias legados (schema 2) continuam válidos', () => {
  it('os dias já publicados no repositório real passam', () => {
    expect(validarRepositorio(RAIZ).erros).toEqual([]);
  });
});
