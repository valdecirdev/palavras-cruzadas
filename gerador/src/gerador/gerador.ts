import type { Banco, Grade, Nivel, PalavraBanco } from '../model';
import { validarGrade } from '../model';
import { somarDias } from '../time/diaDoJogo';

import { embaralhar, fnv1a32, mulberry32 } from './prng';

export const VERSAO_GERADOR = '1.1.0';
export const JANELA_DIAS = 60;
export const TENTATIVAS = 200;

type Parametros = {
  min: number;
  max: number;
  maxLinhas: number;
  maxColunas: number;
  niveisPalavra: number[];
  /** Peso de cada cruzamento ao escolher a posição (seção 6 usa 10). Maior = grade mais densa e mais fácil. */
  pesoCruzamento: number;
  /** Peso de cada cruzamento ao comparar as tentativas (seção 6 usa 20). */
  pesoCruzamentoTentativa: number;
  /** Depois da montagem, troca palavras com 1 cruzamento por outras com 2 ou mais (grades densas). */
  densificar: boolean;
};

/** Tabela da seção 6. "Grade máx." = colunas × linhas (a grade é mais alta que larga, como no celular). */
export const PARAMETROS: Record<Nivel, Parametros> = {
  facil: { min: 9, max: 11, maxLinhas: 10, maxColunas: 10, niveisPalavra: [1], pesoCruzamento: 100, pesoCruzamentoTentativa: 400, densificar: true },
  medio: { min: 12, max: 15, maxLinhas: 13, maxColunas: 11, niveisPalavra: [1, 2], pesoCruzamento: 2, pesoCruzamentoTentativa: 0, densificar: false },
  dificil: { min: 15, max: 18, maxLinhas: 13, maxColunas: 13, niveisPalavra: [1, 2, 3], pesoCruzamento: -6, pesoCruzamentoTentativa: -20, densificar: false },
};

/** Último dia em que cada resposta apareceu, por resposta (AAAA-MM-DD). */
export type HistoricoTema = Record<string, string>;

export type EntradaGerador = {
  tema: string;
  data: string;
  nivel: Nivel;
  banco: Banco;
  historico?: HistoricoTema;
  /** Respostas que não podem entrar (as já usadas por outros níveis do mesmo tema no mesmo dia). */
  excluir?: Iterable<string>;
  /** Quantas tentativas fazer (padrão 200). */
  tentativas?: number;
  /** Texto secreto opcional misturado na semente (impede deduzir grades futuras). Vazio = semente da seção 6. */
  sal?: string;
  /** Carimbo de `geradoEm`; fica fora da semente, então não afeta o resultado. */
  agora?: string;
};

export class ErroGerador extends Error {}

type Dir = 'H' | 'V';
type Colocada = { p: PalavraBanco; dir: Dir; lin: number; col: number };
type Resultado = { colocadas: Colocada[]; cruzamentos: number; linhas: number; colunas: number };

/** Palavras ativas do nível, fora da janela do histórico. Se faltar candidata, reaproveita as mais antigas. */
export function escolherCandidatas(
  banco: Banco,
  p: Parametros,
  data: string,
  historico: HistoricoTema,
): PalavraBanco[] {
  const doNivel = banco.palavras.filter((w) => w.ativa && p.niveisPalavra.includes(w.nivel));
  const corte = somarDias(data, -JANELA_DIAS);
  const livres = doNivel.filter((w) => !historico[w.resposta] || historico[w.resposta] <= corte);
  // pool mínimo: grande o bastante para o encaixe achar cruzamentos, pequeno o bastante para só entrar o que está "descansado"
  const minimo = Math.max(p.max * 4, 40);
  if (livres.length >= minimo) return livres;
  // banco pequeno: a janela efetiva encolhe, reaproveitando primeiro o que foi usado há mais tempo
  const usadas = doNivel
    .filter((w) => !livres.includes(w))
    .sort((a, b) => historico[a.resposta].localeCompare(historico[b.resposta]) || a.resposta.localeCompare(b.resposta));
  return [...livres, ...usadas.slice(0, minimo - livres.length)];
}

/** Estado de uma grade em construção: casas ocupadas, índice por letra e limites da caixa. */
function criarEstado(p: Parametros) {
  const celulas = new Map<number, { letra: string; dirs: Set<Dir> }>();
  const porLetra = new Map<string, [number, number][]>();
  // chave numérica (bem mais rápida que string); as coordenadas ficam sempre perto de 0
  const chave = (l: number, c: number) => (l + 128) * 256 + (c + 128);
  const lim = { minL: Infinity, maxL: -Infinity, minC: Infinity, maxC: -Infinity };
  const colocadas: Colocada[] = [];

  const aplicar = (w: PalavraBanco, dir: Dir, lin: number, col: number) => {
    for (let i = 0; i < w.resposta.length; i++) {
      const l = lin + (dir === 'V' ? i : 0);
      const c = col + (dir === 'H' ? i : 0);
      const k = chave(l, c);
      const ex = celulas.get(k);
      if (ex) ex.dirs.add(dir);
      else {
        celulas.set(k, { letra: w.resposta[i], dirs: new Set([dir]) });
        const lista = porLetra.get(w.resposta[i]) ?? [];
        lista.push([l, c]);
        porLetra.set(w.resposta[i], lista);
      }
      lim.minL = Math.min(lim.minL, l);
      lim.maxL = Math.max(lim.maxL, l);
      lim.minC = Math.min(lim.minC, c);
      lim.maxC = Math.max(lim.maxC, c);
    }
    colocadas.push({ p: w, dir, lin, col });
  };

  /** Posição válida? Devolve o nº de cruzamentos, ou 0 se inválida. */
  const validar = (w: PalavraBanco, dir: Dir, lin: number, col: number): number => {
    const dl = dir === 'V' ? 1 : 0;
    const dc = dir === 'H' ? 1 : 0;
    const n = w.resposta.length;
    if (celulas.has(chave(lin - dl, col - dc)) || celulas.has(chave(lin + dl * n, col + dc * n))) return 0;
    let cruz = 0;
    for (let i = 0; i < n; i++) {
      const l = lin + dl * i;
      const c = col + dc * i;
      const ex = celulas.get(chave(l, c));
      if (ex) {
        if (ex.letra !== w.resposta[i] || ex.dirs.has(dir)) return 0;
        cruz++;
      } else if (celulas.has(chave(l + dc, c + dl)) || celulas.has(chave(l - dc, c - dl))) {
        return 0; // casa nova encostada de lado em outra (palavras paralelas coladas)
      }
    }
    if (cruz === 0 || cruz === n) return 0;
    const fimL = lin + dl * (n - 1);
    const fimC = col + dc * (n - 1);
    const alt = Math.max(lim.maxL, fimL) - Math.min(lim.minL, lin) + 1;
    const larg = Math.max(lim.maxC, fimC) - Math.min(lim.minC, col) + 1;
    if (alt > p.maxLinhas || larg > p.maxColunas) return 0;
    return cruz;
  };

  /** Melhor posição de `w` pela pontuação da seção 6 (com o peso de cruzamento do nível). */
  const melhorPosicao = (w: PalavraBanco, minCruz: number) => {
    const area = (lim.maxL - lim.minL + 1) * (lim.maxC - lim.minC + 1);
    let melhor: { dir: Dir; lin: number; col: number; cruz: number; pts: number } | null = null;
    const vistos = new Set<number>();
    for (let i = 0; i < w.resposta.length; i++) {
      for (const [cl, cc] of porLetra.get(w.resposta[i]) ?? []) {
        for (const dir of ['H', 'V'] as Dir[]) {
          const lin = cl - (dir === 'V' ? i : 0);
          const col = cc - (dir === 'H' ? i : 0);
          const k = chave(lin, col) * 2 + (dir === 'H' ? 0 : 1);
          if (vistos.has(k)) continue;
          vistos.add(k);
          const cruz = validar(w, dir, lin, col);
          if (cruz === 0 || cruz < minCruz) continue;
          const n = w.resposta.length;
          const alt = Math.max(lim.maxL, lin + (dir === 'V' ? n - 1 : 0)) - Math.min(lim.minL, lin) + 1;
          const larg = Math.max(lim.maxC, col + (dir === 'H' ? n - 1 : 0)) - Math.min(lim.minC, col) + 1;
          const pts = p.pesoCruzamento * cruz - (alt * larg - area) - 2 * Math.abs(alt - larg);
          if (!melhor || pts > melhor.pts) melhor = { dir, lin, col, cruz, pts };
        }
      }
    }
    return melhor;
  };

  return { colocadas, lim, aplicar, melhorPosicao };
}

function montar(ordem: PalavraBanco[], p: Parametros): Resultado | null {
  const est = criarEstado(p);
  let cruzamentos = 0;

  // 3. primeira palavra: a primeira candidata com 7–10 letras, na horizontal
  const primeira = ordem.find((w) => w.resposta.length >= 7 && w.resposta.length <= 10) ?? ordem[0];
  if (!primeira || primeira.resposta.length > p.maxColunas) return null;
  est.aplicar(primeira, 'H', 0, 0);

  for (const w of ordem) {
    if (est.colocadas.length >= p.max) break;
    if (est.colocadas.some((x) => x.p.resposta === w.resposta)) continue;
    const melhor = est.melhorPosicao(w, 1);
    if (melhor) {
      cruzamentos += melhor.cruz;
      est.aplicar(w, melhor.dir, melhor.lin, melhor.col);
    }
  }
  const { lim } = est;
  return { colocadas: est.colocadas, cruzamentos, linhas: lim.maxL - lim.minL + 1, colunas: lim.maxC - lim.minC + 1 };
}

/** Quantas casas de cada palavra são compartilhadas com outras (cruzamentos da palavra). */
function cruzamentosPorPalavra(colocadas: Colocada[]): number[] {
  const uso = new Map<string, number>();
  const casas = (c: Colocada) =>
    Array.from({ length: c.p.resposta.length }, (_, i) =>
      c.dir === 'H' ? `${c.lin},${c.col + i}` : `${c.lin + i},${c.col}`,
    );
  for (const c of colocadas) for (const k of casas(c)) uso.set(k, (uso.get(k) ?? 0) + 1);
  return colocadas.map((c) => casas(c).filter((k) => (uso.get(k) ?? 0) > 1).length);
}

/**
 * Densifica a grade (níveis fáceis): troca uma palavra "folha" (1 cruzamento) por outra que cruze
 * 2 ou mais letras, mantendo o total de palavras. Cada troca soma pelo menos 1 cruzamento.
 */
function densificar(r: Resultado, candidatas: PalavraBanco[], p: Parametros): Resultado {
  let atual = r;
  for (let volta = 0; volta < 12; volta++) {
    const cruzPorPalavra = cruzamentosPorPalavra(atual.colocadas);
    let trocou = false;
    for (let i = 0; i < atual.colocadas.length && !trocou; i++) {
      if (cruzPorPalavra[i] !== 1 || i === 0) continue; // só folhas; a primeira fica
      const resto = atual.colocadas.filter((_, j) => j !== i);
      const est = criarEstado(p);
      for (const c of resto) est.aplicar(c.p, c.dir, c.lin, c.col);
      const usadas = new Set(resto.map((c) => c.p.resposta));
      usadas.add(atual.colocadas[i].p.resposta);
      let melhor: { w: PalavraBanco; pos: NonNullable<ReturnType<typeof est.melhorPosicao>> } | null = null;
      for (const w of candidatas) {
        if (usadas.has(w.resposta)) continue;
        const pos = est.melhorPosicao(w, 2);
        if (pos && (!melhor || pos.pts > melhor.pos.pts)) melhor = { w, pos };
      }
      if (melhor) {
        est.aplicar(melhor.w, melhor.pos.dir, melhor.pos.lin, melhor.pos.col);
        const { lim } = est;
        atual = {
          colocadas: est.colocadas,
          cruzamentos: atual.cruzamentos - 1 + melhor.pos.cruz,
          linhas: lim.maxL - lim.minL + 1,
          colunas: lim.maxC - lim.minC + 1,
        };
        trocou = true;
      }
    }
    if (!trocou) break;
  }
  return atual;
}

/** Normaliza (começa em 0,0), numera e monta a grade no formato da seção 5. */
function paraGrade(r: Resultado, e: EntradaGerador): Grade {
  const minL = Math.min(...r.colocadas.map((c) => c.lin));
  const minC = Math.min(...r.colocadas.map((c) => c.col));
  const itens = r.colocadas.map((c) => ({ ...c, lin: c.lin - minL, col: c.col - minC }));
  const inicios = [...new Set(itens.map((c) => `${c.lin},${c.col}`))]
    .map((k) => k.split(',').map(Number) as [number, number])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const palavras = itens
    .map((c) => ({
      num: inicios.findIndex(([l, col]) => l === c.lin && col === c.col) + 1,
      dir: c.dir,
      lin: c.lin,
      col: c.col,
      resposta: c.p.resposta,
      exibir: c.p.exibir,
      dica: c.p.dica,
    }))
    .sort((a, b) => a.num - b.num || (a.dir === 'H' ? -1 : 1));
  return {
    schema: 2,
    id: `${e.data}-${e.tema}-${e.nivel}`,
    origem: 'diaria',
    data: e.data,
    tema: e.tema,
    nivel: e.nivel,
    linhas: r.linhas,
    colunas: r.colunas,
    palavras,
    versaoGerador: VERSAO_GERADOR,
    geradoEm: e.agora ?? `${e.data}T02:40:00Z`,
  };
}

/**
 * Gera a grade de um tema numa data. Determinístico: a mesma entrada sempre dá a mesma grade
 * (semente = fnv1a32("{data}:{tema}:{tentativa}"), PRNG mulberry32).
 */
export function gerarGrade(entrada: EntradaGerador): Grade {
  // exclusão vale sempre, inclusive no último recurso: a mesma palavra nunca aparece em dois níveis do dia
  const proibidas = new Set(entrada.excluir ?? []);
  const e: EntradaGerador = proibidas.size
    ? { ...entrada, banco: { ...entrada.banco, palavras: entrada.banco.palavras.filter((w) => !proibidas.has(w.resposta)) } }
    : entrada;
  const p = PARAMETROS[e.nivel];
  const historico = e.historico ?? {};
  const tentativas = e.tentativas ?? TENTATIVAS;
  const basico: Parametros = { ...p, pesoCruzamento: 10, pesoCruzamentoTentativa: 20, densificar: false };

  // Pool em degraus: começa só com o que está "descansado" (fora da janela do histórico) e, se o encaixe
  // não fechar a grade, vai incluindo as palavras usadas há mais tempo antes das usadas há pouco.
  // Assim a palavra de ontem só entra em último caso, em vez de o gerador ignorar o histórico de uma vez.
  const doNivel = e.banco.palavras.filter((w) => w.ativa && p.niveisPalavra.includes(w.nivel));
  const maisAntigasPrimeiro = [...doNivel].sort(
    (a, b) =>
      (historico[a.resposta] ?? '').localeCompare(historico[b.resposta] ?? '') || a.resposta.localeCompare(b.resposta),
  );
  const inicial = escolherCandidatas(e.banco, p, e.data, historico);
  const degraus = [inicial.length, Math.ceil(inicial.length * 1.5), inicial.length * 3, doNivel.length]
    .map((n) => Math.min(n, doNivel.length))
    .filter((n, i, todos) => i === 0 || n > todos[i - 1]);

  for (const [i, tamanho] of degraus.entries()) {
    const candidatas = i === 0 ? inicial : maisAntigasPrimeiro.slice(0, tamanho);
    const grade = tentar(e, p, candidatas, tentativas);
    if (grade) return grade;
    // plano B (grades difíceis de encaixar): pesos da seção 6, sem o passo de densidade
    const reserva = tentar(e, basico, candidatas, tentativas);
    if (reserva) return reserva;
  }
  throw new ErroGerador(`Não foi possível gerar ${e.tema} em ${e.data} com ${tentativas} tentativas`);
}

/** Roda as tentativas e devolve a melhor grade válida, ou null. */
function tentar(e: EntradaGerador, p: Parametros, candidatas: PalavraBanco[], tentativas: number): Grade | null {
  const pontuar = (r: Resultado) =>
    100 * r.colocadas.length + p.pesoCruzamentoTentativa * r.cruzamentos - 0.5 * r.linhas * r.colunas;
  const resultados: { r: Resultado; pontos: number }[] = [];

  for (let t = 0; t < tentativas; t++) {
    const rand = mulberry32(fnv1a32(`${e.sal ? `${e.sal}:` : ''}${e.data}:${e.tema}:${t}`));
    const r = montar(embaralhar(candidatas, rand), p);
    if (!r || r.colocadas.length < p.min) continue;
    resultados.push({ r, pontos: pontuar(r) });
  }
  // a melhor pontuação vence (empate: a tentativa mais antiga); valida só a saída escolhida (passo 8)
  resultados.sort((a, b) => b.pontos - a.pontos);
  if (p.densificar) {
    // o passo extra é caro: só nas melhores tentativas
    for (const item of resultados.slice(0, 10)) {
      item.r = densificar(item.r, candidatas, p);
      item.pontos = pontuar(item.r);
    }
    resultados.sort((a, b) => b.pontos - a.pontos);
  }
  for (const { r } of resultados) {
    const grade = paraGrade(r, e);
    if (validarGrade(grade).length === 0) return grade;
  }
  return null;
}

/** Atualiza o histórico com as respostas usadas na grade. */
export function registrarNoHistorico(historico: HistoricoTema, grade: Grade): HistoricoTema {
  const novo = { ...historico };
  for (const p of grade.palavras) novo[p.resposta] = grade.data;
  return novo;
}

/** Remove do histórico o que saiu da janela de 60 dias. */
export function podarHistorico(historico: HistoricoTema, hoje: string): HistoricoTema {
  const corte = somarDias(hoje, -JANELA_DIAS);
  return Object.fromEntries(Object.entries(historico).filter(([, dia]) => dia > corte));
}
