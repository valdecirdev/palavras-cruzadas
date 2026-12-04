import type { Grade, GradeLegada } from './grade';

/** Tira acentos, troca Ç por C e passa para maiúsculas (regra da seção 5). */
export function normalizarResposta(exibir: string): string {
  return exibir
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ç/gi, 'C')
    .toUpperCase();
}

/**
 * Reconstrói a grade a partir das palavras e confere conflitos, adjacências,
 * conectividade e numeração. Devolve a lista de erros (vazia = válida).
 */
export function validarGrade(grade: Pick<Grade | GradeLegada, 'linhas' | 'colunas' | 'palavras'>): string[] {
  const erros: string[] = [];
  const { linhas, colunas, palavras } = grade;
  const celulas = new Map<string, string>();
  const donos = new Map<string, number[]>();
  const chave = (l: number, c: number) => `${l},${c}`;

  palavras.forEach((p, idx) => {
    const rotulo = `${p.num}${p.dir} ${p.resposta}`;
    if (normalizarResposta(p.exibir) !== p.resposta) {
      erros.push(`${rotulo}: "exibir" não normaliza para a resposta`);
    }
    if (p.dica.toUpperCase().includes(p.resposta)) {
      erros.push(`${rotulo}: a dica contém a resposta`);
    }
    for (let i = 0; i < p.resposta.length; i++) {
      const l = p.lin + (p.dir === 'V' ? i : 0);
      const c = p.col + (p.dir === 'H' ? i : 0);
      if (l >= linhas || c >= colunas) {
        erros.push(`${rotulo}: fora dos limites da grade (${linhas}x${colunas})`);
        return;
      }
      const k = chave(l, c);
      const existente = celulas.get(k);
      if (existente !== undefined && existente !== p.resposta[i]) {
        erros.push(`${rotulo}: conflito de letras em (${l},${c}): ${existente} x ${p.resposta[i]}`);
      }
      celulas.set(k, p.resposta[i]);
      donos.set(k, [...(donos.get(k) ?? []), idx]);
    }
  });

  const respostas = new Set<string>();
  for (const p of palavras) {
    if (respostas.has(p.resposta)) erros.push(`resposta duplicada: ${p.resposta}`);
    respostas.add(p.resposta);
  }

  // Todo trecho contínuo de 2+ letras precisa ser exatamente uma palavra declarada
  // (pega palavras paralelas coladas, sobreposição e palavras que "continuam" outras).
  const declaradas = new Set(
    palavras.map((p) => `${p.dir}:${p.lin},${p.col},${p.resposta.length}`),
  );
  const encontradas = new Set<string>();
  for (let l = 0; l < linhas; l++) {
    let c = 0;
    while (c < colunas) {
      if (!celulas.has(chave(l, c))) {
        c++;
        continue;
      }
      const ini = c;
      while (c < colunas && celulas.has(chave(l, c))) c++;
      if (c - ini >= 2) encontradas.add(`H:${l},${ini},${c - ini}`);
    }
  }
  for (let c = 0; c < colunas; c++) {
    let l = 0;
    while (l < linhas) {
      if (!celulas.has(chave(l, c))) {
        l++;
        continue;
      }
      const ini = l;
      while (l < linhas && celulas.has(chave(l, c))) l++;
      if (l - ini >= 2) encontradas.add(`V:${ini},${c},${l - ini}`);
    }
  }
  for (const e of encontradas) {
    if (!declaradas.has(e)) erros.push(`trecho de letras sem palavra declarada (adjacência): ${e}`);
  }
  for (const d of declaradas) {
    if (!encontradas.has(d)) erros.push(`palavra declarada não é um trecho completo: ${d}`);
  }

  // Cada palavra cruza com ao menos uma outra, e o conjunto é conexo.
  const vizinhos: Set<number>[] = palavras.map(() => new Set());
  for (const lista of donos.values()) {
    for (const a of lista) for (const b of lista) if (a !== b) vizinhos[a].add(b);
  }
  palavras.forEach((p, i) => {
    if (vizinhos[i].size === 0) erros.push(`${p.num}${p.dir} ${p.resposta}: sem cruzamentos`);
  });
  if (palavras.length > 0) {
    const visto = new Set<number>([0]);
    const fila = [0];
    while (fila.length > 0) {
      const atual = fila.pop() as number;
      for (const v of vizinhos[atual]) {
        if (!visto.has(v)) {
          visto.add(v);
          fila.push(v);
        }
      }
    }
    if (visto.size !== palavras.length) erros.push('a grade não é conexa');
  }

  // Numeração: casas iniciais ordenadas por linha e coluna; H e V na mesma casa dividem o número.
  const inicios = [...new Set(palavras.map((p) => chave(p.lin, p.col)))]
    .map((k) => k.split(',').map(Number) as [number, number])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  for (const p of palavras) {
    const esperado = inicios.findIndex(([l, c]) => l === p.lin && c === p.col) + 1;
    if (p.num !== esperado) {
      erros.push(`${p.num}${p.dir} ${p.resposta}: numeração errada (esperado ${esperado})`);
    }
  }
  const dirs = new Set<string>();
  for (const p of palavras) {
    const k = `${p.num}${p.dir}`;
    if (dirs.has(k)) erros.push(`número/direção repetidos: ${k}`);
    dirs.add(k);
  }

  return erros;
}
