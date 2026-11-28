import { describe, expect, it } from 'vitest';

import { RAIZ } from './cli/raiz';
import { validarRepositorio } from './cli/validacao';

describe('repositório de conteúdo', () => {
  it('banco, temas, config, histórico e grades publicadas passam no validador', () => {
    const { erros } = validarRepositorio(RAIZ);
    expect(erros).toEqual([]);
  });
});
