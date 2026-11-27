# Estoque + Ficha Técnica Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Primeira parte do sistema da Origem: um programa de caixa (Windows) que controla estoque por ficha técnica. Ele faz baixa automática do copão e das doses por garrafa aberta, funciona sem internet e sincroniza com a nuvem.

**Architecture:** Monorepo TypeScript com pnpm.
- `packages/core`: regras puras (baixa, saldo, custo, contagem, importação, busca), sem I/O.
- `packages/db`: SQLite via `node:sqlite` atrás de uma interface pequena, com os serviços transacionais (venda, entrada, perda, contagem).
- `packages/sync`: livro de movimentos enviado ao Supabase; cadastros com "última edição vence".
- `apps/caixa`: Electron + React, que expõe os serviços por IPC.

**Tech Stack:** Node ≥ 22.13, pnpm workspaces, TypeScript (strict), Vitest, `node:sqlite`, Electron (via `electron-vite`, template react-ts), React, `@supabase/supabase-js`, SheetJS (`xlsx`), `@testing-library/react` + jsdom.

**Spec:** `C:\Users\ORIGEM\Documents\Claude\docs\specs\2026-11-27-estoque-ficha-tecnica-design.md`

## Global Constraints

- Raiz do repositório: `C:\Users\ORIGEM\Documents\Claude\origem` (git init na Task 1).
- Dinheiro sempre em **centavos inteiros** (`number` inteiro). Exibição em pt-BR (`R$ 12,90`).
- Todo registro tem `lojaId`. Há uma loja só por enquanto, mas nada pode assumir isso.
- **Nunca bloquear uma venda por estoque**: o saldo pode ficar negativo e gera aviso.
- Movimentos têm `id` UUID (`crypto.randomUUID()`) gerado no aparelho. Inserir o mesmo id duas vezes não duplica.
- O saldo é sempre a soma dos movimentos. Não existe coluna de saldo editável.
- **No máximo uma garrafa aberta por insumo.**
- Custo por **custo médio ponderado** das entradas.
- Um estoque só por loja (sem locais).
- Textos de interface em português do Brasil.
- Banco local: `node:sqlite` (`DatabaseSync`), tanto nos testes quanto no Electron.
  Se a versão do Electron escolhida não expuser `node:sqlite`, trocar o driver para `better-sqlite3` atrás da mesma interface `SqlDriver` (Task 7). Nada fora do driver pode mudar.

## Review Focus

1. **Mesma venda enviada duas vezes** (duplo clique, reenvio após queda): uma única baixa. Teste na Task 8.
2. **Dose maior que o que resta, duas doses da mesma garrafa no mesmo copão, ou dose maior que uma garrafa inteira**: abre quantas garrafas for preciso, em ordem. Teste na Task 3.
3. **Valores digitados como `12,90`, `1.234,56`, `R$ 9,99` ou `12.9`**: lidos como reais corretos na entrada e na importação. Teste na Task 2 (`parseReais`).
4. **Ficha técnica editada depois de vendas**: o saldo e as baixas antigas não mudam. Teste na Task 8.
5. **Ficha que aponta para um insumo apagado ou inexistente**: a venda passa, aquele componente é pulado e sai o aviso `insumo_inexistente`. Teste na Task 3.

---

### Task 1: Monorepo e busca migrada

**Files:**
- Create: `origem/package.json`, `origem/pnpm-workspace.yaml`, `origem/tsconfig.base.json`, `origem/vitest.workspace.ts`, `origem/.gitignore`
- Create: `origem/packages/core/package.json`, `origem/packages/core/tsconfig.json`, `origem/packages/core/src/index.ts`
- Create: `origem/packages/core/src/busca.ts` (portado de `busca/busca.js`, tipado)
- Test: `origem/packages/core/test/busca.test.ts` (portado de `busca/busca.test.mjs`)

**Interfaces:**
- Produces: `normalize(text: unknown): string`, `createMenuSearch(categories, options?)`, `highlight(text, query): string`, `debounce(fn, ms?)`, exportados de `@origem/core`.

- [ ] **Step 1:** `git init` em `origem/`. Workspace pnpm com `packages/*` e `apps/*`. Script raiz `"test": "vitest run"`.
- [ ] **Step 2:** Copiar os 13 testes de `busca/busca.test.mjs` para `busca.test.ts`, importando de `../src/busca`.
- [ ] **Step 3:** Rodar `pnpm test`. Esperado: FAIL, módulo não encontrado.
- [ ] **Step 4:** Portar `busca.js` para `busca.ts` com tipos, sem mudar comportamento.
- [ ] **Step 5:** Rodar `pnpm test`. Esperado: 13 passed.
- [ ] **Step 6:** Commit `chore: monorepo e busca em @origem/core`.

### Task 2: Tipos de domínio e dinheiro

**Files:**
- Create: `origem/packages/core/src/tipos.ts`, `origem/packages/core/src/dinheiro.ts`
- Test: `origem/packages/core/test/dinheiro.test.ts`

**Interfaces:**
- Produces (em `tipos.ts`, exportados de `@origem/core`):

```ts
export type Unidade = 'un' | 'ml' | 'g';
export interface Embalagem { nome: string; fator: number }          // "fardo" = 12 (na unidade principal)
export interface Insumo {
  id: string; lojaId: string; nome: string; unidade: Unidade;
  tipo: 'simples' | 'garrafa'; volumeMl: number | null;               // garrafa: unidade = 'un' e volumeMl > 0
  embalagens: Embalagem[]; estoqueMinimo: number; ativo: boolean; atualizadoEm: string;
}
export interface ComponenteFicha { insumoId: string; quantidade: number } // garrafa: quantidade em ml
export interface OpcaoEscolha { id: string; nome: string; componentes: ComponenteFicha[]; acrescimoCentavos: number }
export interface GrupoEscolha { id: string; nome: string; min: number; max: number; opcoes: OpcaoEscolha[] }
export interface FichaTecnica { fixos: ComponenteFicha[]; grupos: GrupoEscolha[] }
export interface FaixaPreco { aPartirDe: number; precoUnitarioCentavos: number }
export interface Produto {
  id: string; lojaId: string; nome: string; categoria: string; precoCentavos: number;
  codigo: string | null; faixasPreco: FaixaPreco[]; ficha: FichaTecnica; ativo: boolean; atualizadoEm: string;
}
export type TipoMovimento = 'entrada' | 'venda' | 'perda' | 'ajuste_contagem' | 'abertura_garrafa';
export interface Movimento {
  id: string; lojaId: string; insumoId: string;
  parte: 'principal' | 'aberta';      // garrafa: principal = fechadas (un), aberta = ml; simples: sempre principal
  quantidade: number; tipo: TipoMovimento; custoUnitarioCentavos: number | null; // só em 'entrada', por unidade principal
  referencia: string | null; aparelho: string; criadoEm: string;
}
export interface Saldo { insumoId: string; principal: number; abertaMl: number }
export type Aviso =
  | { tipo: 'estoque_negativo'; insumoId: string }
  | { tipo: 'garrafa_sem_estoque'; insumoId: string }
  | { tipo: 'insumo_inexistente'; insumoId: string };
export interface Contexto { lojaId: string; aparelho: string; agora: string; novoId: () => string }
```

- Produces (em `dinheiro.ts`): `parseReais(texto: string | number): number | null` (retorna centavos) e `formatarReais(centavos: number): string`.

- [ ] **Step 1: Testes**

```ts
test('parseReais aceita formatos brasileiros', () => {
  expect(parseReais('12,90')).toBe(1290);
  expect(parseReais('R$ 9,99')).toBe(999);
  expect(parseReais('1.234,56')).toBe(123456);
  expect(parseReais('12.9')).toBe(1290);
  expect(parseReais(12.9)).toBe(1290);
  expect(parseReais('abc')).toBeNull();
});
test('formatarReais', () => {
  expect(formatarReais(123456)).toBe('R$\u00a01.234,56');
});
```

- [ ] **Step 2:** Rodar `pnpm vitest run packages/core/test/dinheiro.test.ts`. Esperado: FAIL.
- [ ] **Step 3:** Implementar. Regra do `parseReais`: com vírgula, `.` é milhar e `,` é decimal. Sem vírgula e com um único `.` seguido de 1 ou 2 dígitos, o `.` é decimal. Arredondar para centavos.
  `formatarReais` usa `Intl.NumberFormat('pt-BR', {style:'currency', currency:'BRL'})`.
- [ ] **Step 4:** Rodar. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(core): tipos de domínio e dinheiro`.

### Task 3: Cálculo da baixa (copão e garrafa aberta)

**Files:**
- Create: `origem/packages/core/src/baixa.ts`
- Test: `origem/packages/core/test/baixa.test.ts`

**Interfaces:**
- Consumes: tipos da Task 2.
- Produces:

```ts
export interface ItemVenda { produto: Produto; quantidade: number; escolhas: Record<string, string[]> } // grupoId -> opcaoIds
export class ErroEscolha extends Error { grupoId: string }
export function calcularBaixa(item: ItemVenda, insumos: Map<string, Insumo>, saldos: Map<string, Saldo>,
  referencia: string, ctx: Contexto): { movimentos: Movimento[]; avisos: Aviso[] }
```

Algoritmo:
1. Validar os grupos. Se a quantidade de escolhas for menor que `min` ou maior que `max`, ou se uma opção não existir, lançar `ErroEscolha`.
2. Somar por insumo: fixos + componentes das opções escolhidas, × `item.quantidade`.
3. Insumo ausente ou com `ativo=false`: pular e avisar `insumo_inexistente`.
4. Insumo simples: um movimento `venda` na parte `principal` com −total. Se o saldo projetado ficar < 0, aviso `estoque_negativo`.
5. Insumo garrafa (N ml), usando o saldo corrente (cópia local, atualizada a cada passo):

```
while (aberta < N && fechadas > 0) {
  emitir abertura_garrafa: principal −1 e aberta +volumeMl (mesmo referencia)
  fechadas -= 1; aberta += volumeMl
}
emitir venda: aberta −N
if (aberta − N < 0) aviso garrafa_sem_estoque
```

- [ ] **Step 1: Testes.** Fixture com:
  - insumos: copo (un), gelo de coco (un), vodka (garrafa 1000 ml), 51 (garrafa 965 ml), Red Bull 2 L (garrafa 2000 ml), Red Bull lata (un);
  - produto "Copão": fixos copo 1; grupo "Álcool" (min 1, max 1) com vodka 50 ml ou 51 50 ml; grupo "Energético" (min 1, max 1) com "Dose" (Red Bull 2 L 200 ml) ou "Lata" (Red Bull lata 1); grupo "Gelo" (min 1, max 1) com gelo de coco 1.

  Testes:
  - `copão com lata baixa copo, dose, lata e gelo`: movimentos esperados copo −1, vodka aberta −50, lata −1, gelo −1. Com a vodka aberta em 300 ml, nenhuma abertura.
  - `dose sem garrafa aberta abre uma fechada`: 51 com principal 2 e aberta 0 → abertura (principal −1, aberta +965) e depois venda aberta −50.
  - `dose maior que o resto abre outra`: aberta 30 e fechadas 1, venda de 50 → abertura +965 e venda −50. Saldo final: aberta 945, fechadas 0.
  - `2 copões da mesma garrafa somam antes`: quantidade 2 com aberta 60 → abre 1 e baixa −100.
  - `dose maior que uma garrafa inteira abre várias`: garrafa de 100 ml, aberta 0, fechadas 3, N = 250 → 3 aberturas e venda −250, aberta final 50.
  - `sem garrafa nenhuma não bloqueia`: fechadas 0, aberta 0 → venda −50 e aviso `garrafa_sem_estoque`.
  - `simples negativo avisa`: copo com saldo 0 → movimento −1 e aviso `estoque_negativo`.
  - `escolha obrigatória faltando lança ErroEscolha` com o `grupoId` "Álcool".
  - `insumo inexistente é pulado com aviso`: os demais movimentos saem normalmente.
  - todos os movimentos têm `referencia` igual à passada e ids únicos.
- [ ] **Step 2:** Rodar. Esperado: FAIL.
- [ ] **Step 3:** Implementar `calcularBaixa` conforme o algoritmo.
- [ ] **Step 4:** Rodar. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(core): baixa por ficha técnica com garrafa aberta`.

### Task 4: Saldo, custo médio e custo teórico

**Files:**
- Create: `origem/packages/core/src/saldo.ts`, `origem/packages/core/src/custo.ts`
- Test: `origem/packages/core/test/saldo.test.ts`, `origem/packages/core/test/custo.test.ts`

**Interfaces:**
- Produces:
  - `calcularSaldos(movimentos: Movimento[]): Map<string, Saldo>`
  - `custoMedio(movimentos: Movimento[], insumoId: string): number`: centavos por unidade principal, média ponderada das `entrada`; 0 sem entradas.
  - `custoPorUnidadeBase(insumo: Insumo, custoMedioCentavos: number): number`: garrafa = custo ÷ volumeMl; simples = o próprio custo. Pode ser fracionário.
  - `custoTeorico(produto: Produto, escolhas: Record<string, string[]>, insumos: Map<string, Insumo>, custoBase: Map<string, number>): number`: centavos, arredondado.

- [ ] **Step 1: Testes**
  - saldo soma por parte;
  - custo médio de 2 entradas: 10 un a 300 + 10 un a 500 → 400;
  - custo por ml: garrafa 1000 ml a 3000 centavos → 3 por ml;
  - custo teórico do copão com lata: copo 50 + vodka 50 ml × 3 + lata 600 + gelo 150 = 950.
- [ ] **Step 2:** Rodar. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Rodar. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(core): saldo e custos`.

### Task 5: Contagem com divergência

**Files:**
- Create: `origem/packages/core/src/contagem.ts`
- Test: `origem/packages/core/test/contagem.test.ts`

**Interfaces:**
- Produces:

```ts
export type EstimativaAberta = { fracao: 1 | 0.75 | 0.5 | 0.25 | 0 } | { ml: number };
export interface Contado { principal: number; aberta?: EstimativaAberta }
export function ajusteContagem(insumo: Insumo, saldo: Saldo, contado: Contado, custoBaseCentavos: number,
  referencia: string, ctx: Contexto): { movimentos: Movimento[]; divergencia: { quantidadeBase: number; valorCentavos: number } }
```

A divergência é medida na unidade base (ml para garrafa: fechadas × volume + aberta). É positiva quando sobra e negativa quando falta. Só gera movimento `ajuste_contagem` na parte que mudou.

- [ ] **Step 1: Testes**
  - garrafa de 1000 ml, sistema com 2 fechadas e 400 ml abertos, contado 2 fechadas e meia → movimento aberta +100 e divergência +100 ml;
  - contado 1 fechada e vazia → movimentos principal −1 e aberta −400, divergência −1400 ml e valor −1400 × custo;
  - simples, sistema 10 e contado 10 → nenhum movimento, divergência 0;
  - estimativa `{ml: 250}` aceita.
- [ ] **Step 2:** Rodar. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Rodar. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(core): contagem de estoque`.

### Task 6: Importação do cardápio da Saipos

**Files:**
- Create: `origem/packages/core/src/importar.ts`
- Test: `origem/packages/core/test/importar.test.ts`

**Interfaces:**
- Consumes: `normalize` (Task 1), `parseReais` (Task 2).
- Produces:

```ts
export interface MapaColunas { nome: string; categoria: string; preco: string; codigo?: string }
export const MAPA_SAIPOS: MapaColunas = { nome: 'Produto', categoria: 'Categoria', preco: 'Preço', codigo: 'Código' };
export function importarCardapio(linhas: Record<string, unknown>[], existentes: Produto[], ctx: Contexto,
  mapa?: MapaColunas): { novos: Produto[]; atualizados: Produto[]; ignoradas: { linha: number; motivo: string }[] }
```

- Cabeçalhos comparados com `normalize`, então "PREÇO", "preco" e "Preço " casam.
- A chave do produto é `normalize(categoria) + '|' + normalize(nome)`. Uma chave existente com preço diferente vai para `atualizados` (mantém id e ficha). Com o mesmo preço, não entra em nenhuma lista.
- Linha sem nome ou com preço inválido vai para `ignoradas`, com o número da linha da planilha (cabeçalho = 1).
- Produto novo nasce com ficha vazia `{fixos: [], grupos: []}` e `faixasPreco: []`.

- [ ] **Step 1: Testes** com linhas reais da loja:
  - `{Produto: 'Batata Frita (500g)', Categoria: 'PORÇÕES', Preço: 'R$ 29,90'}` → novo produto com 2990;
  - importar duas vezes a mesma lista → a 2ª vez não gera novos nem atualizados;
  - preço mudou → vai para atualizados com o mesmo id;
  - linha com preço "abc" → ignorada com motivo;
  - cabeçalhos "produto/categoria/preco" em minúsculas sem acento também funcionam.
- [ ] **Step 2:** Rodar. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Rodar. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(core): importação do cardápio`.

> Os nomes de coluna em `MAPA_SAIPOS` precisam ser conferidos contra uma planilha exportada de verdade na Task 13. Se forem outros, muda só a constante.

### Task 7: Banco local (SQLite) e repositório

**Files:**
- Create: `origem/packages/db/src/driver.ts`, `origem/packages/db/src/schema.sql`, `origem/packages/db/src/repo.ts`, `origem/packages/db/src/index.ts`
- Test: `origem/packages/db/test/repo.test.ts`

**Interfaces:**
- Produces:

```ts
export interface SqlDriver {
  exec(sql: string): void;
  run(sql: string, params?: unknown[]): void;
  all<T>(sql: string, params?: unknown[]): T[];
  get<T>(sql: string, params?: unknown[]): T | undefined;
  transaction<T>(fn: () => T): T;
}
export function driverNodeSqlite(caminho: string): SqlDriver;   // ':memory:' nos testes
export function migrar(db: SqlDriver): void;                     // idempotente
export const repo: {
  salvarInsumo(db: SqlDriver, i: Insumo): void; listarInsumos(db: SqlDriver, lojaId: string): Insumo[];
  salvarProduto(db: SqlDriver, p: Produto): void; listarProdutos(db: SqlDriver, lojaId: string): Produto[];
  inserirMovimentos(db: SqlDriver, ms: Movimento[]): number;      // INSERT OR IGNORE; retorna quantos entraram
  listarMovimentos(db: SqlDriver, f: { lojaId: string; insumoId?: string; tipo?: TipoMovimento; de?: string; ate?: string; referencia?: string }): Movimento[];
  saldos(db: SqlDriver, lojaId: string): Map<string, Saldo>;      // SUM agrupado por insumo e parte
  pendentesSync(db: SqlDriver, limite: number): Movimento[];
  marcarSincronizados(db: SqlDriver, ids: string[]): void;
  cadastrosAlteradosDesde(db: SqlDriver, iso: string): { insumos: Insumo[]; produtos: Produto[] };
};
```

Tabelas:
- `insumos`, `produtos`: `embalagens`, `ficha` e `faixas_preco` como JSON TEXT.
- `movimentos`: `id` TEXT PRIMARY KEY e `sincronizado` INTEGER DEFAULT 0, com índices em `(loja_id, insumo_id)` e `referencia`.
- `sync_estado`: chave/valor.

- [ ] **Step 1: Testes** com `:memory:`:
  - salvar e listar insumo e produto (JSON vai e volta igual);
  - `inserirMovimentos` com o mesmo id 2× → 1;
  - `saldos` bate com `calcularSaldos` da Task 4 para os mesmos movimentos;
  - `pendentesSync` / `marcarSincronizados`;
  - `migrar` 2× não falha.
- [ ] **Step 2:** Rodar `pnpm vitest run packages/db`. Esperado: FAIL.
- [ ] **Step 3:** Implementar `driverNodeSqlite` com `DatabaseSync` de `node:sqlite`. A transação usa `BEGIN`/`COMMIT`/`ROLLBACK`.
- [ ] **Step 4:** Rodar. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(db): sqlite local e repositório`.

### Task 8: Serviços transacionais

**Files:**
- Create: `origem/packages/db/src/servicos.ts`
- Test: `origem/packages/db/test/servicos.test.ts`

**Interfaces:**
- Consumes: `calcularBaixa`, `custoMedio`, `custoPorUnidadeBase`, `ajusteContagem` (core) e `repo` (Task 7).
- Produces:

```ts
export function registrarVenda(db: SqlDriver, venda: { id: string; produtoId: string; quantidade: number; escolhas: Record<string, string[]> }, ctx: Contexto): { avisos: Aviso[]; jaRegistrada: boolean };
export function simularVenda(db: SqlDriver, venda: Omit<Parameters<typeof registrarVenda>[1], 'id'>, ctx: Contexto): { movimentos: Movimento[]; avisos: Aviso[]; custoTeoricoCentavos: number };
export function registrarEntrada(db: SqlDriver, e: { insumoId: string; embalagem: string | null; quantidade: number; custoTotalCentavos: number }, ctx: Contexto): Movimento;
export function registrarPerda(db: SqlDriver, p: { insumoId: string; parte: 'principal' | 'aberta'; quantidade: number; motivo: string }, ctx: Contexto): Movimento;
export function registrarContagem(db: SqlDriver, itens: { insumoId: string; contado: Contado }[], ctx: Contexto): { insumoId: string; quantidadeBase: number; valorCentavos: number }[];
```

- `registrarVenda`: se já existe movimento com `referencia = venda.id`, retorna `jaRegistrada: true` e não grava nada. Caso contrário, calcula e grava numa transação.
- `registrarEntrada`: converte a embalagem pelo `fator` para a unidade principal, e `custoUnitarioCentavos = round(custoTotal / quantidadePrincipal)`.
- `simularVenda` não grava nada.

- [ ] **Step 1: Testes**
  - **mesma venda 2× gera uma baixa só** (`jaRegistrada: true` na 2ª);
  - **editar a ficha depois da venda não muda o saldo**;
  - entrada de 2 fardos (fator 12) a R$ 60,00 → +24 un a 250 centavos;
  - perda de 30 ml na aberta;
  - contagem gera os movimentos e devolve a divergência;
  - `simularVenda` não altera `saldos`.
- [ ] **Step 2:** Rodar. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Rodar. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(db): serviços de venda, entrada, perda e contagem`.

### Task 9: Sincronização com o Supabase

**Files:**
- Create: `origem/supabase/migrations/0001_estoque.sql`
- Create: `origem/packages/sync/src/remoto.ts`, `origem/packages/sync/src/sincronizar.ts`, `origem/packages/sync/src/supabase.ts`
- Test: `origem/packages/sync/test/sincronizar.test.ts`

**Interfaces:**
- Consumes: `repo` (Task 7).
- Produces:

```ts
export interface Remoto {
  enviarMovimentos(ms: Movimento[]): Promise<void>;                     // upsert por id
  enviarCadastros(c: { insumos: Insumo[]; produtos: Produto[] }): Promise<void>;
  buscarCadastrosDesde(iso: string): Promise<{ insumos: Insumo[]; produtos: Produto[] }>;
}
export function remotoSupabase(url: string, chave: string): Remoto;
export async function sincronizar(db: SqlDriver, remoto: Remoto, agora: string): Promise<{ enviados: number; recebidos: number; erro: string | null }>;
```

- Ordem: envia movimentos pendentes em lotes de 500 e marca como sincronizados só depois do sucesso. Envia os cadastros alterados desde o último envio. Busca os remotos desde o último recebimento e aplica cada um só se `atualizadoEm` remoto > local. Grava os marcos em `sync_estado`.
- Erro de rede: retorna `erro` e mantém tudo pendente. Nunca lança.
- Migração:
  - tabelas espelho com `loja_id`;
  - tabela `membros(user_id uuid, loja_id text)`;
  - RLS em todas as tabelas: `loja_id in (select loja_id from membros where user_id = auth.uid())`;
  - `movimentos` sem UPDATE nem DELETE pela API.

- [ ] **Step 1: Testes** com um `Remoto` falso em memória:
  - envia pendentes e marca;
  - o remoto falha → nada é marcado e `erro` vem preenchido;
  - reenviar não duplica no falso (upsert por id);
  - "última edição vence" nos dois sentidos;
  - 1.200 pendentes saem em 3 lotes.
- [ ] **Step 2:** Rodar. Esperado: FAIL.
- [ ] **Step 3:** Implementar `sincronizar` e `remotoSupabase` (com `supabase-js` e `upsert(..., { onConflict: 'id' })`).
- [ ] **Step 4:** Rodar. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(sync): sincronização com supabase`.

### Task 10: App do caixa (Electron) e ponte IPC

**Files:**
- Create: `origem/apps/caixa/` (`electron-vite`, template react-ts)
- Create: `origem/apps/caixa/src/main/api.ts`, `origem/apps/caixa/src/preload/index.ts`, `origem/apps/caixa/src/renderer/src/App.tsx` (menu lateral: Insumos, Produtos, Entrada, Contagem, Perdas, Posição, Importar, Simular venda)
- Test: `origem/apps/caixa/test/api.test.ts`

**Interfaces:**
- Consumes: `servicos`, `repo`, `migrar`, `driverNodeSqlite` e `sincronizar`.
- Produces: `criarApi(db: SqlDriver, ctxBase: { lojaId: string; aparelho: string }): ApiCaixa`. O objeto expõe as funções de `servicos` e `repo` acima, preenchendo `agora`/`novoId`. Fica disponível no renderer como `window.api` (mesmos nomes, retornando Promise).

Detalhes:
- O banco fica em `app.getPath('userData')/origem.db`.
- `aparelho` é um UUID gravado em `sync_estado` na primeira execução.
- Sincroniza a cada 30 s e no evento `online`. URL e chave do Supabase vêm de `.env` (não commitado).
- **Primeiro passo da task:** confirmar que `node:sqlite` carrega no processo main do Electron instalado. Se não carregar, implementar `driverBetterSqlite3` com a mesma interface `SqlDriver` e usar `@electron/rebuild`.

- [ ] **Step 1:** Escrever o teste: `criarApi` com `:memory:` registra uma entrada e devolve o saldo.
- [ ] **Step 2:** Rodar. Esperado: FAIL.
- [ ] **Step 3:** Implementar `criarApi`, o preload (`contextBridge`) e o shell com menu.
- [ ] **Step 4:** Rodar o teste: PASS. Rodar `pnpm --filter caixa dev`: a janela abre com o menu e `origem.db` é criado.
- [ ] **Step 5:** Commit `feat(caixa): app electron e ponte ipc`.

### Task 11: Telas de Insumos e Entrada

**Files:**
- Create: `origem/apps/caixa/src/renderer/src/telas/Insumos.tsx`, `.../telas/Entrada.tsx`
- Test: `origem/apps/caixa/test/insumos.test.tsx`

Comportamento:
- **Insumos**: lista com saldo formatado ("3 fechadas + 420 ml" para garrafa, "24 un" para simples) e destaque quando o saldo está abaixo do mínimo.
- **Cadastro de insumo**: o volume é obrigatório quando o tipo é garrafa.
- **Entrada**: insumo, embalagem, quantidade e custo total (`parseReais`). Mostra o custo unitário calculado antes de confirmar.

- [ ] **Step 1:** Testes (Testing Library, `window.api` falso):
  - garrafa sem volume não salva e mostra "Informe o volume da garrafa em ml";
  - item abaixo do mínimo aparece com destaque;
  - entrada "2 fardos" a "60,00" mostra "R$ 2,50 por un".
- [ ] **Step 2:** Rodar. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Rodar. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(caixa): telas de insumos e entrada`.

### Task 12: Produtos, editor de ficha técnica e Simular venda

**Files:**
- Create: `.../telas/Produtos.tsx`, `.../telas/FichaEditor.tsx`, `.../telas/SimularVenda.tsx`
- Test: `origem/apps/caixa/test/ficha.test.tsx`

Comportamento:
- **Editor de ficha**:
  - adicionar componente fixo escolhendo o insumo e a quantidade (em ml se for garrafa);
  - adicionar grupo com min/max e opções, e cada opção com componentes e acréscimo;
  - mostra o **custo teórico e a margem** sempre que algo muda, usando a primeira opção de cada grupo.
- **Busca de produtos**: usa `createMenuSearch`.
- **Simular venda**:
  - escolhe o produto e as opções;
  - lista a baixa que seria feita ("Vodka: −50 ml da garrafa aberta"; "51: abre 1 garrafa fechada, −50 ml");
  - lista os avisos;
  - o botão "Registrar venda de teste" chama `registrarVenda`.

- [ ] **Step 1:** Testes:
  - montar o copão no editor (3 grupos) e salvar → `salvarProduto` chamado com a ficha esperada;
  - o custo teórico exibido é "R$ 9,50" com os custos da Task 4;
  - Simular venda sem escolher o álcool → botão desabilitado e texto "Escolha 1 em Álcool".
- [ ] **Step 2:** Rodar. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Rodar. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(caixa): ficha técnica e simular venda`.

### Task 13: Contagem, Perdas, Posição/Histórico e Importar cardápio

**Files:**
- Create: `.../telas/Contagem.tsx`, `.../telas/Perdas.tsx`, `.../telas/Posicao.tsx`, `.../telas/Importar.tsx`
- Test: `origem/apps/caixa/test/contagem.test.tsx`, `origem/apps/caixa/test/importar.test.tsx`

Comportamento:
- **Contagem**: para garrafas, número de fechadas e botões Cheia / 3/4 / 1/2 / 1/4 / Vazia (ou ml). No fim, tabela de divergências com sobra em verde, falta em vermelho e total em R$.
- **Perdas**: insumo, quantidade e motivo.
- **Posição**: saldo e valor em estoque (saldo × custo médio). **Histórico**: movimentos filtráveis por insumo, tipo e período.
- **Importar**: lê .xlsx/.csv com SheetJS. Mostra a prévia "N novos, M atualizados, K ignoradas (com motivo)" e só grava ao confirmar.

- [ ] **Step 1:** Testes:
  - contagem de garrafa com "1/2" envia `{fracao: 0.5}`;
  - a tela de divergência mostra "−1.400 ml" e o valor em vermelho;
  - importar uma planilha de exemplo (fixture .csv com 5 linhas da Origem, uma inválida) mostra "4 novos, 0 atualizados, 1 ignorada".
- [ ] **Step 2:** Rodar. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Rodar. Esperado: PASS.
- [ ] **Step 5:** Pedir ao dono uma planilha exportada da Saipos e conferir os cabeçalhos contra `MAPA_SAIPOS`. Ajustar a constante se necessário.
- [ ] **Step 6:** Rodar `pnpm test` inteiro. Esperado: tudo passa.
- [ ] **Step 7:** Commit `feat(caixa): contagem, perdas, posição e importação`.
