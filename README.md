# Palavras cruzadas — conteúdo

Banco de palavras, temas, configuração e grades diárias do app **Cruzadinhas**. O app baixa os arquivos
publicados daqui; corrigir uma dica ou criar um tema **não exige versão nova do app**.

URL publicada (GitHub Pages): `https://valdecirdev.github.io/palavras-cruzadas/`

```
banco/<tema>.json        palavras e dicas de cada tema
temas.json               temas, cores e ícones
config.json              parâmetros remotos e feature flags
historico.json           palavras já usadas, por tema (mantido pela Action)
gerador/                 gerador e validador em TypeScript (Node 20), com testes
schemas/                 JSON Schema de cada arquivo (gerados por `npm run schemas`)
publicado/               saída da Action, servida pelo Pages
  temas.json  config.json
  grades/AAAA-MM-DD/index.json
  grades/AAAA-MM-DD/<tema>.json             # uma grade por tema, com 15 palavras de níveis variados
```

## Comandos (dentro de `gerador/`)

```
npm ci                                 # instala (uma vez)
npm test                               # testes do gerador e do conteúdo
npm run validar                        # valida banco/, temas.json, config.json, historico.json e publicado/
npm run gerar -- --data 2026-11-29     # gera as grades de uma data (200 tentativas por grade)
npm run gerar -- --data 2026-11-29 --forcar
npm run schemas                        # atualiza schemas/
```

## Como contribuir com palavras

Edite `banco/<tema>.json` e abra um PR. O `validar.yml` bloqueia o que estiver fora do padrão:

- `resposta`: só `A–Z`, 3 a 11 letras, sem espaço nem hífen, gerada de `exibir` (sem acentos, `Ç`→`C`, maiúsculas);
- `dica`: 3 a 60 caracteres, sem a resposta nem a raiz dela;
- `nivel`: 1 (fácil) a 3 (difícil), usado para misturar as dificuldades na cruzadinha; sem `resposta` duplicada no tema.

O dono revisa a qualidade das dicas. Meta: 300+ palavras ativas por tema (hoje o validador só avisa).

## Formato das grades (schema 3)

Cada tema tem **uma cruzadinha por dia**, sem escolha de nível: 15 palavras (mínimo de 14) numa grade de até
13×11, misturando as dificuldades do banco (até 6 palavras de `nivel` 1, 6 de `nivel` 2 e 3 de `nivel` 3).
O `index.json` do dia é `{ "schema": 3, "data": ..., "temas": ["natureza", ...] }` e cada grade fica em
`<tema>.json`, com id `AAAA-MM-DD-<tema>` e sem o campo `nivel`.

Os dias publicados até a versão 1 do gerador (schema 2, um arquivo por nível, `<tema>-<nivel>.json`) continuam na
pasta e o validador ainda os confere. Versões antigas do app só entendem o índice schema 2: a partir do primeiro
dia no schema 3 elas passam a gerar a grade do dia no próprio aparelho.

## Como as grades são publicadas

A Action **Gerar diário** roda às 02:40 UTC (23:40 em Brasília) e publica **só o dia seguinte**. É idempotente:
se o dia já está publicado, não faz nada (use `forcar` na execução manual para refazer). Falha e avisa se algum
tema ficar sem nenhuma grade.

- O mesmo `banco/` + `historico.json` + data sempre geram a mesma grade (semente determinística).
- Por padrão a semente é a da seção 6 do projeto. Para impedir que alguém deduza as grades futuras rodando o
  gerador, crie o segredo `GERADOR_SAL` em *Settings → Secrets and variables → Actions*; ele passa a fazer parte da
  semente (e o resultado deixa de ser reproduzível sem ele).

## Configuração única no GitHub

1. *Settings → Pages → Build and deployment → Source:* **GitHub Actions**.
2. *Settings → Actions → General → Workflow permissions:* **Read and write permissions**.
3. *Actions → Gerar diário → Run workflow* para a primeira publicação.
