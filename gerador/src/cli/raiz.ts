import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Raiz do repositório de conteúdo (gerador/src/cli → três níveis acima). */
export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
