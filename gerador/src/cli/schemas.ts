import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

import { BancoSchema, ConfigSchema, GradeSchema, IndexDoDiaSchema, TemasArquivoSchema } from '../model';
import { RAIZ } from './raiz';
import { HistoricoArquivoSchema } from './validacao';

/** Gera os JSON Schema de cada arquivo (para editores e para quem contribui) em schemas/. */
const saidas: Record<string, z.ZodType> = {
  'banco.schema.json': BancoSchema,
  'temas.schema.json': TemasArquivoSchema,
  'config.schema.json': ConfigSchema,
  'index.schema.json': IndexDoDiaSchema,
  'grade.schema.json': GradeSchema,
  'historico.schema.json': HistoricoArquivoSchema,
};

fs.mkdirSync(path.join(RAIZ, 'schemas'), { recursive: true });
for (const [nome, schema] of Object.entries(saidas)) {
  const json = z.toJSONSchema(schema, { unrepresentable: 'any' });
  fs.writeFileSync(path.join(RAIZ, 'schemas', nome), `${JSON.stringify(json, null, 2)}\n`);
  console.log(`schemas/${nome}`);
}
