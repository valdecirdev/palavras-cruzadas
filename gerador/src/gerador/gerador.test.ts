import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { BancoSchema, normalizarResposta, validarBanco, validarGrade, type Banco } from '../model';
import { somarDias } from '../time/diaDoJogo';

import {
  ErroGerador,
  gerarGrade,
  PARAMETROS,
  podarHistorico,
  registrarNoHistorico,
  type HistoricoTema,
} from './gerador';
import { embaralhar, fnv1a32, mulberry32 } from './prng';

const lerBanco = (t: string): Banco =>
  BancoSchema.parse(JSON.parse(fs.readFileSync(path.join(__dirname, `../../../banco/${t}.json`), 'utf8')));
const TEMAS = ['natureza', 'cinema', 'culinaria', 'esportes', 'ciencia'] as const;

/** Banco sintético grande (palavras únicas, alternando consoantes e vogais). */
function bancoSintetico(n: number): Banco {
  const rand = mulberry32(7);
  const C = 'RSTLN';
  const V = 'AEIO';
  const set = new Set<string>();
  while (set.size < n) {
    const len = 4 + Math.floor(rand() * 7);
    let w = '';
    for (let i = 0; i < len; i++) w += i % 2 === 0 ? C[Math.floor(rand() * C.length)] : V[Math.floor(rand() * V.length)];
    set.add(w);
  }
  return {
    schema: 1,
    tema: 'sintetico',
    palavras: [...set].map((r, i) => ({ resposta: r, exibir: r, dica: 'Sem pista', nivel: 1 + (i % 3), ativa: true })),
  };
}

describe('prng', () => {
  it('fnv1a32 e mulberry32 são estáveis', () => {
    expect(fnv1a32('2026-11-29:natureza:0')).toBe(fnv1a32('2026-11-29:natureza:0'));
    expect(fnv1a32('a')).toBe(0xe40c292c);
    const a = mulberry32(1);
    const b = mulberry32(1);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    const x = mulberry32(5)();
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x).toBeLessThan(1);
  });
  it('embaralhar não altera o original e preserva os itens', () => {
    const orig = [1, 2, 3, 4, 5, 6];
    const r = embaralhar(orig, mulberry32(3));
    expect(orig).toEqual([1, 2, 3, 4, 5, 6]);
    expect([...r].sort()).toEqual(orig);
  });
});

describe('bancos do repositório (banco/)', () => {
  it.each(TEMAS)('%s: segue o schema e as regras do validador', (t) => {
    const b = lerBanco(t);
    expect(b.tema).toBe(t);
    expect(validarBanco(b)).toEqual([]);
    expect(b.palavras.length).toBeGreaterThanOrEqual(150);
  });
  it('detecta dica que vaza a resposta, duplicata e exibir incoerente', () => {
    const base = { ativa: true, nivel: 1 };
    const ruim: Banco = {
      schema: 1,
      tema: 't',
      palavras: [
        { ...base, resposta: 'ONCA', exibir: 'Onça', dica: 'A onça pinta' },
        { ...base, resposta: 'CAPIVARA', exibir: 'Capivara', dica: 'Capivaras vivem em grupos' },
        { ...base, resposta: 'LAGO', exibir: 'Lago', dica: 'Água parada' },
        { ...base, resposta: 'LAGO', exibir: 'Lago', dica: 'Outra dica' },
        { ...base, resposta: 'RIO', exibir: 'Ria', dica: 'Corre para o mar' },
      ],
    };
    const erros = validarBanco(ruim);
    expect(erros.filter((e) => e.includes('dica'))).toHaveLength(2);
    expect(erros.some((e) => e.includes('duplicada'))).toBe(true);
    expect(erros.some((e) => e.includes('exibir'))).toBe(true);
  });
});

/** Quantas palavras de cada nível do banco entraram na grade. */
function mistura(g: ReturnType<typeof gerarGrade>, banco: Banco): Record<number, number> {
  const nivelDe = new Map(banco.palavras.map((w) => [w.resposta, w.nivel]));
  const n: Record<number, number> = { 1: 0, 2: 0, 3: 0 };
  for (const w of g.palavras) n[nivelDe.get(w.resposta)!]++;
  return n;
}

describe('gerarGrade', () => {
  it('é determinístico: mesma entrada, mesma grade', () => {
    const banco = lerBanco('natureza');
    const a = gerarGrade({ tema: 'natureza', data: '2026-11-29', banco, tentativas: 40 });
    const b = gerarGrade({ tema: 'natureza', data: '2026-11-29', banco, tentativas: 40 });
    expect(b).toEqual(a);
    const outro = gerarGrade({ tema: 'natureza', data: '2026-11-30', banco, tentativas: 40 });
    expect(outro.palavras.map((p) => p.resposta)).not.toEqual(a.palavras.map((p) => p.resposta));
  });

  it('segue as regras da cruzadinha única e produz grade válida (formato da seção 5)', () => {
    for (const tema of TEMAS) {
      const g = gerarGrade({ tema, data: '2026-12-01', banco: lerBanco(tema) });
      expect(g.palavras.length).toBeGreaterThanOrEqual(PARAMETROS.min);
      expect(g.palavras.length).toBeLessThanOrEqual(PARAMETROS.max);
      expect(g.linhas).toBeLessThanOrEqual(PARAMETROS.maxLinhas);
      expect(g.colunas).toBeLessThanOrEqual(PARAMETROS.maxColunas);
      expect(g.schema).toBe(3);
      expect(g.id).toBe(`2026-12-01-${tema}`);
      expect(g.origem).toBe('diaria');
      expect(g).not.toHaveProperty('nivel');
      expect(g.palavras.every((w) => w.resposta === normalizarResposta(w.exibir))).toBe(true);
      expect(validarGrade(g)).toEqual([]);
    }
  });

  it('mistura palavras fáceis, médias e difíceis, dentro da cota de cada nível', () => {
    for (const tema of TEMAS) {
      const banco = lerBanco(tema);
      for (const data of ['2026-12-01', '2026-12-02', '2026-12-03']) {
        const m = mistura(gerarGrade({ tema, data, banco, tentativas: 40 }), banco);
        for (const nivel of [1, 2, 3]) {
          expect(m[nivel]).toBeLessThanOrEqual(PARAMETROS.mistura![nivel]);
          expect(m[nivel]).toBeGreaterThanOrEqual(2);
        }
      }
    }
  });

  it('sem palavras suficientes de algum nível, ainda gera a grade (sem a mistura)', () => {
    const banco = lerBanco('natureza');
    const soFaceis: Banco = { ...banco, palavras: banco.palavras.filter((w) => w.nivel === 1) };
    const g = gerarGrade({ tema: 'natureza', data: '2026-12-04', banco: soFaceis, tentativas: 20 });
    expect(g.palavras.length).toBeGreaterThanOrEqual(PARAMETROS.min);
    expect(validarGrade(g)).toEqual([]);
  });

  it('é válida em 1.000 datas aleatórias por tema', () => {
    const rand = mulberry32(99);
    let geradas = 0;
    let semGrade = 0;
    for (const tema of TEMAS) {
      const banco = lerBanco(tema);
      for (let i = 0; i < 1000; i++) {
        const dia = somarDias('2026-01-01', Math.floor(rand() * 3000));
        let g;
        try {
          g = gerarGrade({ tema, data: dia, banco, tentativas: 4 });
        } catch (e) {
          // com só 4 tentativas (o app usa 200) uma data pode não fechar; o que sair precisa ser válido
          if (!(e instanceof ErroGerador)) throw e;
          semGrade++;
          continue;
        }
        const erros = validarGrade(g);
        if (erros.length) throw new Error(`${tema} ${dia}: ${erros.join('; ')}`);
        geradas++;
      }
    }
    expect(geradas).toBeGreaterThan(0.85 * 5000);
    expect(semGrade).toBeLessThan(0.15 * 5000);
  }, 300000);

  it('não repete palavras na janela de 60 dias (com banco grande)', () => {
    const banco = bancoSintetico(3000);
    let historico: HistoricoTema = {};
    const usadas: { dia: string; palavras: string[] }[] = [];
    for (let i = 0; i < 90; i++) {
      const dia = somarDias('2026-06-01', i);
      const g = gerarGrade({ tema: 'sintetico', data: dia, banco, historico, tentativas: 8 });
      const palavras = g.palavras.map((p) => p.resposta);
      for (const antes of usadas.filter((u) => u.dia > somarDias(dia, -60))) {
        expect(palavras.filter((p) => antes.palavras.includes(p))).toEqual([]);
      }
      usadas.push({ dia, palavras });
      historico = podarHistorico(registrarNoHistorico(historico, g), dia);
    }
  }, 120000);

  it('com banco pequeno reaproveita as palavras mais antigas em vez de falhar', () => {
    const banco = lerBanco('cinema');
    const pequeno: Banco = { ...banco, palavras: banco.palavras.slice(0, 120) };
    let historico: HistoricoTema = {};
    for (let i = 0; i < 10; i++) {
      const dia = somarDias('2026-03-01', i);
      const g = gerarGrade({ tema: 'cinema', data: dia, banco: pequeno, historico, tentativas: 40 });
      historico = registrarNoHistorico(historico, g);
      expect(validarGrade(g)).toEqual([]);
    }
  });

  it('falha com erro claro quando o banco não permite montar a grade', () => {
    const banco: Banco = { schema: 1, tema: 'x', palavras: [{ resposta: 'ABC', exibir: 'Abc', dica: 'Teste x', nivel: 1, ativa: true }] };
    expect(() => gerarGrade({ tema: 'x', data: '2026-01-01', banco, tentativas: 3 })).toThrow(ErroGerador);
  });

  it('ignora palavras inativas', () => {
    const banco = lerBanco('natureza');
    const inativo: Banco = { ...banco, palavras: banco.palavras.map((w) => (w.resposta === 'CAPIVARA' ? { ...w, ativa: false } : w)) };
    const g = gerarGrade({ tema: 'natureza', data: '2026-12-09', banco: inativo, tentativas: 30 });
    expect(g.palavras.some((w) => w.resposta === 'CAPIVARA')).toBe(false);
  });
});

describe('histórico', () => {
  it('registra e poda pela janela', () => {
    const g = { palavras: [{ resposta: 'AAA' }, { resposta: 'BBB' }], data: '2026-05-01' } as never;
    const h = registrarNoHistorico({ CCC: '2026-01-01' }, g);
    expect(h).toEqual({ CCC: '2026-01-01', AAA: '2026-05-01', BBB: '2026-05-01' });
    expect(podarHistorico(h, '2026-05-10')).toEqual({ AAA: '2026-05-01', BBB: '2026-05-01' });
  });
});

describe('densidade', () => {
  it('as palavras se cruzam mais de uma vez por palavra, em média (as fáceis ajudam as difíceis)', () => {
    const banco = lerBanco('natureza');
    let cruzamentos = 0;
    let palavras = 0;
    for (let d = 0; d < 8; d++) {
      const g = gerarGrade({ tema: 'natureza', data: somarDias('2026-12-01', d), banco, tentativas: 20 });
      const casas = new Set<string>();
      let letras = 0;
      for (const p of g.palavras) {
        for (let i = 0; i < p.resposta.length; i++) {
          casas.add(`${p.lin + (p.dir === 'V' ? i : 0)},${p.col + (p.dir === 'H' ? i : 0)}`);
          letras++;
        }
      }
      cruzamentos += letras - casas.size;
      palavras += g.palavras.length;
    }
    expect(cruzamentos / palavras).toBeGreaterThan(1.05);
  }, 120000);
});

describe('sal da semente', () => {
  it('sem sal usa a semente da seção 6; com sal a grade muda e continua determinística', () => {
    const banco = lerBanco('natureza');
    const base = { tema: 'natureza', data: '2026-12-10', banco, tentativas: 20 };
    const semSal = gerarGrade(base);
    expect(gerarGrade({ ...base, sal: '' })).toEqual(semSal);
    const comSal = gerarGrade({ ...base, sal: 'segredo' });
    expect(gerarGrade({ ...base, sal: 'segredo' })).toEqual(comSal);
    expect(comSal.palavras.map((p) => p.resposta)).not.toEqual(semSal.palavras.map((p) => p.resposta));
    expect(validarGrade(comSal)).toEqual([]);
  });
});
