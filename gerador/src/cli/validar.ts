import { RAIZ } from './raiz';
import { validarRepositorio } from './validacao';

const { erros, avisos } = validarRepositorio(RAIZ);

for (const a of avisos) console.warn(`aviso: ${a}`);
if (erros.length) {
  for (const e of erros) console.error(`erro: ${e}`);
  console.error(`\n${erros.length} erro(s). Corrija e rode de novo.`);
  process.exit(1);
}
console.log(`Tudo certo (${avisos.length} aviso(s)).`);
