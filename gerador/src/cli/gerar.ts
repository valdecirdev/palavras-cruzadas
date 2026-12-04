import fs from 'node:fs';
import path from 'node:path';

import { gerarGrade, podarHistorico, registrarNoHistorico, type HistoricoTema } from '../gerador';
import {
  BancoSchema,
  ConfigSchema,
  TemasArquivoSchema,
  validarBanco,
  type Banco,
  type Grade,
  type IndexDoDia,
} from '../model';
import { diaDoJogo, somarDias } from '../time/diaDoJogo';
import { RAIZ } from './raiz';
import { HistoricoArquivoSchema } from './validacao';

function argumento(nome: string): string | undefined {
  const i = process.argv.indexOf(`--${nome}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const temFlag = (nome: string) => process.argv.includes(`--${nome}`);

function falhar(msg: string): never {
  console.error(`erro: ${msg}`);
  process.exit(1);
}

const lerJson = (rel: string): unknown => JSON.parse(fs.readFileSync(path.join(RAIZ, rel), 'utf8'));
const gravar = (rel: string, valor: unknown) => {
  const arq = path.join(RAIZ, rel);
  fs.mkdirSync(path.dirname(arq), { recursive: true });
  fs.writeFileSync(arq, `${JSON.stringify(valor, null, 2)}\n`);
};

// Dia a gerar: por padrão, o dia seguinte ao dia do jogo atual (a Action roda às 23:40 em Brasília).
const dia = argumento('data') ?? somarDias(diaDoJogo(new Date()), 1);
if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) falhar(`--data inválida: ${dia} (use AAAA-MM-DD)`);
const tentativas = Number(argumento('tentativas') ?? 200);
const forcar = temFlag('forcar');
const sal = process.env.GERADOR_SAL || undefined;

const temas = TemasArquivoSchema.parse(lerJson('temas.json'))
  .temas.filter((t) => t.ativo)
  .sort((a, b) => a.ordem - b.ordem);
const config = ConfigSchema.parse(lerJson('config.json'));
void config;

// o que a página publica (o app lê estes dois também)
const publicarFixos = () => {
  gravar('publicado/temas.json', lerJson('temas.json'));
  gravar('publicado/config.json', lerJson('config.json'));
};

const pastaDoDia = path.join(RAIZ, 'publicado', 'grades', dia);
if (fs.existsSync(path.join(pastaDoDia, 'index.json')) && !forcar) {
  publicarFixos();
  console.log(`${dia} já está publicado; nada a gerar (use --forcar para refazer).`);
  process.exit(0);
}

const bancos: Record<string, Banco> = {};
for (const t of temas) {
  const banco = BancoSchema.parse(lerJson(`banco/${t.id}.json`));
  const erros = validarBanco(banco);
  if (erros.length) falhar(`banco/${t.id}.json inválido:\n  ${erros.join('\n  ')}`);
  bancos[t.id] = banco;
}

// histórico sem o próprio dia (assim --forcar e novas execuções dão a mesma grade)
const arquivoHistorico = HistoricoArquivoSchema.parse(lerJson('historico.json'));
const historico: Record<string, HistoricoTema> = {};
for (const [chave, usos] of Object.entries(arquivoHistorico.historico)) {
  historico[chave] = Object.fromEntries(Object.entries(usos).filter(([, d]) => d < dia));
}

/**
 * Última data de uso de cada palavra no tema. Até a versão 1 do gerador o histórico era guardado por
 * `tema:nivel`; essas chaves ainda valem, para não repetir o que os jogadores já viram.
 */
function historicoDoTema(temaId: string): HistoricoTema {
  const unido: HistoricoTema = {};
  for (const [chave, usos] of Object.entries(historico)) {
    if (chave !== temaId && !chave.startsWith(`${temaId}:`)) continue;
    for (const [resposta, d] of Object.entries(usos)) if (!unido[resposta] || unido[resposta] < d) unido[resposta] = d;
  }
  return unido;
}

const grades: Grade[] = [];
const falhas: string[] = [];
for (const tema of temas) {
  try {
    const grade = gerarGrade({
      tema: tema.id,
      data: dia,
      banco: bancos[tema.id],
      historico: historicoDoTema(tema.id),
      tentativas,
      sal,
      agora: new Date().toISOString(),
    });
    grades.push(grade);
    // junta o dia na chave do tema e poda tudo (inclusive as chaves antigas por nível) pela janela de 60 dias
    const atualizado = { ...historico, [tema.id]: registrarNoHistorico(historico[tema.id] ?? {}, grade) };
    for (const chave of Object.keys(historico)) delete historico[chave];
    for (const [chave, usos] of Object.entries(atualizado)) {
      const podado = podarHistorico(usos, dia);
      if (Object.keys(podado).length > 0) historico[chave] = podado;
    }
    console.log(`ok   ${tema.id} (${grade.palavras.length} palavras, ${grade.linhas}×${grade.colunas})`);
  } catch (e) {
    falhas.push(`${tema.id}: ${(e as Error).message}`);
    console.warn(`FALHA ${tema.id}`);
  }
}

// cada tema precisa da sua grade; senão não publica nada (e o workflow falha, avisando o dono)
if (falhas.length) falhar(`sem grade para: ${falhas.join('\n')}`);

if (forcar) fs.rmSync(pastaDoDia, { recursive: true, force: true });
for (const g of grades) gravar(`publicado/grades/${dia}/${g.tema}.json`, g);
const index: IndexDoDia = { schema: 3, data: dia, temas: temas.map((t) => t.id) };
gravar(`publicado/grades/${dia}/index.json`, index);
publicarFixos();
gravar('historico.json', { schema: 1, historico });

console.log(`\n${grades.length} grades publicadas em publicado/grades/${dia}/`);
