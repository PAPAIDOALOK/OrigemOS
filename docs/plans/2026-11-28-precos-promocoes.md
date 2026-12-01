# Preços e promoções — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Parte 3a do sistema da Origem: combos e kits (com escolhas e utensílios), Leve N por X por categoria, preço promocional com data e desconto com limite do operador, todos decididos por um motor de preço único usado por todas as telas.

**Architecture:** O `calcularConta` da parte 2 vira o **motor de preço** (`core/comanda/preco.ts`): recebe a comanda, os produtos, as regras Leve N e devolve, por item, as unidades abertas com preço e regra aplicada. O lançamento grava um **retrato** do preço do produto (base, promoção vigente, composição do combo) no evento; o fechamento grava os valores finais. Descontos são eventos novos que já trazem a redução repartida por unidade. Combo é um `Produto` com `combo` preenchido; a baixa expande cada unidade de componente pela ficha do produto de dentro.

**Tech Stack:** o das partes 1 e 2 (TypeScript strict, pnpm, Vitest, `node:sqlite`, Electron, React, Supabase).

**Spec:** `docs/specs/2026-11-28-precos-promocoes-design.md` (regras das partes 1 e 2 continuam valendo).

## Global Constraints

- Branch `feat/precos-promocoes`, criado a partir de `feat/estoque-ficha-tecnica`.
- Tudo das partes 1 e 2: centavos inteiros, `lojaId` em todo registro, nunca bloquear venda por estoque, UUID no aparelho, reenviar não duplica, nada é apagado nem editado nos livros, textos em pt-BR, LF.
- **Ordem fixa**: grupos Leve N → atacado (sobre as unidades que sobraram) → preço promocional → preço normal. Uma unidade recebe uma regra só.
- **Grupo Leve N só fecha se economizar** contra o que aquelas unidades pagariam nos passos seguintes; entram as unidades **mais caras**.
- **Acréscimo de escolha dentro do combo cobra por cima** do preço do combo.
- Vigência de promoção e Leve N julgada pela **hora de lançamento** do item (`lancadoEm`).
- Unidades pagas ficam congeladas; contam para formar grupos e faixas; grupo com unidades pagas respeita o total do grupo.
- Itens lançados guardam retrato (preço base, promoção vigente, composição do combo); editar produto/combo/promoção depois não muda itens lançados. Regras Leve N são lidas ao vivo.
- Comanda fechada é lida dos valores gravados no fechamento, nunca recalculada.
- Desconto só no caixa, com motivo; limite % da loja (padrão 0); acima pede PIN de gerente.
- Migrações novas no fim: SQLite v4 e Supabase `0003_precos.sql`. Nunca editar as publicadas (v1–v3, 0001–0002).

## Review Focus

1. **Grupo misturando rótulos de preços diferentes com unidades em itens diferentes** (2 de R$ 10 num item, 2 de R$ 6 noutro, "3 por R$ 25"): 3 mais caras no grupo, a de R$ 6 avulsa, total R$ 31,00, e cada unidade com preço repartido somando exatamente R$ 25,00. Teste na Task 2.
2. **Mesmo item com unidades em regras diferentes** (um item de 4 latas: 3 no grupo, 1 avulsa): pagar por itens 1 unidade cobra o preço da primeira unidade aberta na ordem do motor, e o resto bate. Teste na Task 3.
3. **Promoção ou regra editada com a comanda aberta**: itens já lançados mantêm o preço base e a promoção do retrato; regra Leve N nova passa a valer só para itens lançados dentro da vigência dela. Teste na Task 5.
4. **Desconto seguido de cancelamento ou transferência de item**: a redução sai junto com a unidade; total nunca negativo; restante bate. Teste na Task 3.
5. **Combo com 2 copões de escolhas diferentes cancelado**: o estoque volta exatamente ao de antes (cada copão com sua escolha). Teste na Task 5.

---

### Task 1: Tipos de combo, promoção, Leve N e retrato (core)

**Files:**
- Modify: `packages/core/src/tipos.ts`, `packages/core/src/comanda/tipos.ts`, `packages/core/src/comanda/estado.ts`, `packages/core/src/importar.ts` (novos campos com valor nulo)
- Create: `packages/core/src/promocao.ts`
- Test: `packages/core/test/promocao.test.ts`, `packages/core/test/comanda-estado.test.ts` (ampliar)

**Interfaces:**
- Produces (em `tipos.ts`):
  ```ts
  interface Combo { componentes: { produtoId: string; quantidade: number }[]; utensilios: { insumoId: string; quantidade: number }[] }
  interface PromocaoProduto { precoCentavos: number; inicio: string; fim: string }   // ISO com hora
  // Produto ganha: combo: Combo | null; promocao: PromocaoProduto | null
  interface RegraLeveN { id: string; lojaId: string; nome: string; categorias: string[]; n: number; precoGrupoCentavos: number;
    acompanha: { insumoId: string; quantidade: number } | null; inicio: string | null; fim: string | null; ativa: boolean; atualizadoEm: string }
  ```
- Produces (em `comanda/tipos.ts`):
  ```ts
  interface RetratoPreco { precoBaseCentavos: number; promocao: PromocaoProduto | null; combo: Combo | null; acrescimoCentavos: number }
  interface EscolhaComponente { produtoId: string; escolhas: Record<string, string[]> }   // uma por unidade de componente, por combo
  // ItemLancado ganha: escolhasCombo: EscolhaComponente[] | null; retrato: RetratoPreco
  // Evento novo: { tipo: 'desconto_aplicado'; descontoId: string; alvo: 'conta' | 'item'; itemId: string | null; motivo: string;
  //   gerenteId: string | null; reducoes: { itemId: string; centavosPorUnidade: number[] }[] }   // uma entrada por unidade aberta na hora
  // Evento novo: { tipo: 'desconto_removido'; descontoId: string; motivo: string }
  // comanda_fechada ganha: linhasFinais: { itemId: string; unidades: { precoCentavos: number; regra: string }[] }[]; totalCentavos: number
  ```
- Produces (em `promocao.ts`): `validarCombo(p: Produto, produtos: Map<string, Produto>): void` (≥ 2 unidades de componentes, componente não pode ser combo nem o próprio produto, quantidades inteiras > 0; erros `Um combo precisa de pelo menos 2 produtos`, `Combo não pode conter outro combo`); `validarRegraLeveN(r: RegraLeveN): void` (n inteiro ≥ 2, preço > 0 inteiro, ≥ 1 categoria, inicio < fim; erros `Informe pelo menos uma categoria`, `N deve ser 2 ou mais`); `promocaoVigente(p: PromocaoProduto | null, em: string): boolean`; `regraVigente(r: RegraLeveN, em: string): boolean`; `retratoDe(p: Produto, escolhas: Record<string,string[]>, escolhasCombo: EscolhaComponente[] | null, produtos: Map<string,Produto>, em: string): RetratoPreco`.
- Produces (em `estado.ts`): `ItemComanda` ganha `reducoes: { descontoId: string; centavos: number }[][]` (por unidade aberta, na ordem das unidades) — o reducer aplica `desconto_aplicado`/`desconto_removido`; `EstadoComanda` ganha `final: { linhas: …; totalCentavos } | null` vindo de `comanda_fechada` (limpo em `comanda_reaberta`). Transferência leva `retrato`, `escolhasCombo` e as reduções das unidades transferidas.

- [ ] **Step 1:** Testes: `validarCombo` (os dois erros + ok com 1 copão + 1 batata); `validarRegraLeveN` (os erros); `promocaoVigente` limites inclusivo no início/exclusivo no fim; `retratoDe` de um combo com copão (acréscimo Red Bull lata somado em `acrescimoCentavos`); estado: desconto aplicado e removido, transferência de 2 de 4 unidades leva as duas primeiras reduções, fechamento grava `final` e reabertura limpa.
- [ ] **Step 2:** `pnpm vitest run packages/core`. Esperado: novos FAIL.
- [ ] **Step 3:** Implementar. Produtos antigos e importados ganham `combo: null`, `promocao: null`.
- [ ] **Step 4:** `pnpm vitest run packages/core` e `pnpm -r typecheck` (corrigir só o que os tipos novos quebrarem, sem mudar comportamento). Esperado: PASS.
- [ ] **Step 5:** Commit `feat(core): tipos de combo, promoção, Leve N, retrato e desconto`.

### Task 2: Motor de preço (core)

**Files:**
- Create: `packages/core/src/comanda/preco.ts`
- Modify: `packages/core/src/comanda/conta.ts` (passa a delegar ao motor; `precoFaixa` fica)
- Test: `packages/core/test/comanda-preco.test.ts`; ajustar `comanda-conta.test.ts` para a assinatura nova

**Interfaces:**
- Consumes: Task 1.
- Produces:
  ```ts
  interface UnidadeAberta { precoCentavos: number; reducaoCentavos: number; regra: string }   // preço já com acréscimos; reducao = soma dos descontos dela
  interface LinhaConta { itemId: string; quantidadeAberta: number; unidades: UnidadeAberta[]; totalAbertoCentavos: number; totalPagoPorItemCentavos: number }
  interface Conta { linhas: LinhaConta[]; totalCentavos: number; pagoCentavos: number; restanteCentavos: number; creditoCentavos: number; descontoCentavos: number }
  function calcularConta(c: EstadoComanda, produtos: Map<string, Produto>, regras: RegraLeveN[]): Conta
  ```
  `unidades` vem na ordem em que o pagamento por itens consome (a 1ª unidade aberta é a primeira paga). Textos de `regra`: `Leve N: <nome>`, `Atacado <aPartirDe>+`, `Promoção`, `Combo`, `Normal`. Se `c.final` existe, devolve os valores gravados (sem recalcular).
- Algoritmo (o que o teste não determina sozinho):
  1. Preço de referência de cada unidade = `retrato.precoBaseCentavos + retrato.acrescimoCentavos` (promoção do retrato aplicada só no passo 4).
  2. Para cada regra ativa (ordem: maior economia potencial por grupo, depois `atualizadoEm` mais antigo), candidatas = unidades (pagas e abertas) de itens não-combo cuja categoria está na regra, lançadas na vigência, ainda sem grupo; ordena por preço de referência desc (empate: `lancadoEm`, depois itemId); forma grupos de N enquanto `precoGrupo < soma do que essas N pagariam nos passos 3–4`. Repartição: proporcional ao preço de referência, centavos na última; com unidades pagas no grupo, as abertas dividem `precoGrupo − pagas` (mínimo 0).
  3. Atacado: para unidades sem grupo, a faixa pela quantidade dessas unidades do mesmo produto (`precoFaixa`) + acréscimo.
  4. Promoção: unidades sem grupo e sem faixa alcançada usam `retrato.promocao.precoCentavos` + acréscimo se `promocaoVigente(retrato.promocao, lancadoEm)`.
  5. Combo: `precoBase` (ou promoção do retrato) + acréscimo; nunca entra em 2–3.
  6. Pagas: preço congelado (não aparecem em `unidades`). Reduções de desconto subtraem do preço de cada unidade aberta, mínimo 0.

- [ ] **Step 1:** Testes com valores exatos:
  - Review Focus 1: 2 × R$ 10 (item A) + 2 × R$ 6 (item B), "3 por R$ 25" → grupo = 1000, 1000, 600 (as 3 mais caras), repartição proporcional arredondando para baixo com a sobra na última = 961, 961, 578 (soma 2500); a outra de R$ 6 avulsa = 600; total 3100.
  - só fecha se economizar: cerveja com promoção R$ 5 vigente, 3 unidades, regra "3 por R$ 25" → total 1500, regra `Promoção`.
  - atacado depois do grupo: 7 latas R$ 5 com faixa 6+ R$ 4,50 e regra "3 por R$ 12" → 2 grupos (6 latas = 2400) + 1 lata normal 500 = 2900 (faixa 6+ não alcançada pelas sobras).
  - vigência pela hora do lançamento: item lançado 21:50 com promoção até 22:00, conta lida às 23:00 → preço promocional.
  - disputa entre duas regras pela mesma unidade → a de maior economia.
  - grupo com 1 paga a R$ 10 + 2 abertas em "3 por R$ 25" → abertas somam 1500.
  - combo R$ 45 com copão + Red Bull lata (+300) → 4800, regra `Combo`; combo não entra em regra de categoria.
  - `c.final` presente → devolve os gravados mesmo com produtos/regras diferentes.
  - os testes antigos de atacado e congelamento da parte 2 continuam passando (adaptados à assinatura).
- [ ] **Step 2:** `pnpm vitest run packages/core/test/comanda-preco.test.ts`. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `pnpm vitest run packages/core`. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(core): motor de preço com Leve N, atacado, promoção e combo`.

### Task 3: Comandos: pagar por unidades, desconto e fechamento congelado (core)

**Files:**
- Modify: `packages/core/src/comanda/comandos.ts`
- Test: `packages/core/test/comanda-comandos.test.ts` (ampliar)

**Interfaces:**
- Consumes: Tasks 1–2. `Situacao` ganha `regras: RegraLeveN[]` e `descontoMaximoPercentual: number`.
- Produces: comandos novos `{ tipo: 'aplicar_desconto'; comandaId; descontoId; alvo: 'conta' | 'item'; itemId: string | null; modo: 'reais' | 'percentual'; valor: number; motivo }` e `{ tipo: 'remover_desconto'; comandaId; descontoId; motivo }`. `pagar` por itens: o preço de k unidades de um item = soma das k primeiras `unidades` abertas (preço − redução), gravado em `pagas` por unidade. `fechar` grava `linhasFinais` e `totalCentavos` vindos de `calcularConta`. `lancar` exige `retrato` e, para combo, `escolhasCombo` com uma entrada por unidade de componente × quantidade do combo, validando as escolhas obrigatórias de cada uma (`ErroEscolha`).
- [ ] **Step 1:** Testes: desconto R$ 10 na conta de 3 itens (2000/1000/1000) gera reduções 500/250/250 por unidade; desconto % = 10% sobre o aberto; acima do limite sem gerente → `Precisa do PIN de um gerente`; com limite 0 qualquer desconto pede gerente; sem motivo → `Informe o motivo`; celular → `Só o caixa pode fazer isso`; desconto maior que o aberto → `Desconto maior que o valor em aberto`; remover só com comanda aberta. Review Focus 2 (pagar 1 de 4 latas com 3 no grupo). Review Focus 4 (desconto + transferência/cancelamento: total ≥ 0 e restante bate). Combo com 2 copões sem escolha do 2º → `Escolha 1 em Álcool`. `fechar` grava `linhasFinais` iguais a `calcularConta`.
- [ ] **Step 2:** `pnpm vitest run packages/core/test/comanda-comandos.test.ts`. Esperado: FAIL nos novos.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `pnpm vitest run packages/core`. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(core): desconto, pagar por unidade e fechamento congelado`.

### Task 4: Baixa de combo, acompanha e "dá para montar" (core)

**Files:**
- Modify: `packages/core/src/baixa.ts`
- Create: `packages/core/src/combo.ts`
- Test: `packages/core/test/combo.test.ts`

**Interfaces:**
- Produces: `calcularBaixaCombo(item: { produto: Produto; quantidade: number; escolhasCombo: EscolhaComponente[]; retrato: RetratoPreco }, produtos, insumos, saldos, referencia, ctx): { movimentos: Movimento[]; avisos: Aviso[] }` — usa a **composição do retrato**, chama `calcularBaixa` por unidade de componente com as escolhas dela, soma utensílios × quantidade (garrafa aberta em sequência correta: cada unidade vê o saldo deixado pela anterior); `daParaMontar(combo: Combo, produtos, insumos, saldos): number` (mínimo por insumo necessário, saldo negativo = 0); `gruposLeveN(conta: Conta): Map<regraId, number>` (quantos grupos fechados, para o acompanha).
- [ ] **Step 1:** Testes: combo 2 copões (vodka e gin) + batata gera movimentos de vodka, gin, energético, copos e batata exatos; dose que abre garrafa no 2º copão; utensílio 2 sacolas × quantidade 3 = 6; daParaMontar com 1 componente zerado → 0; aviso de estoque negativo não bloqueia.
- [ ] **Step 2:** `pnpm vitest run packages/core/test/combo.test.ts`. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `pnpm vitest run packages/core`. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(core): baixa de combo, utensílios e dá para montar`.

### Task 5: Banco: migração v4, retrato no lançamento, combos e acompanha (db)

**Files:**
- Modify: `packages/db/src/schema.ts` (migração v4 no fim), `packages/db/src/repo.ts`, `packages/db/src/comandas.ts`, `packages/db/src/pessoas.ts` (config da loja)
- Test: `packages/db/test/precos.test.ts`

**Interfaces:**
- Consumes: Tasks 1–4.
- Produces: colunas `combo` e `promocao` (JSON, nulas) em `produtos`; tabela `regras_leve_n` (como `produtos`: id PK, loja_id, dados JSON, atualizado_em, sincronizado); tabela `config_loja` (loja_id PK, desconto_maximo_percentual INTEGER NOT NULL DEFAULT 0, atualizado_em). Repo: `salvarRegraLeveN`, `listarRegrasLeveN`, `lerConfigLoja`, `salvarConfigLoja`. `executarComando`: ao `lancar`, o db preenche `retrato` de cada item com `retratoDe` (o cliente não manda retrato; se mandar, é ignorado); baixa de combo via `calcularBaixaCombo`; depois de qualquer comando que mude itens, recalcula `gruposLeveN` e grava movimentos de diferença do **acompanha** (`referencia = acompanha:<comandaId>:<regraId>`, tipo `venda`, positivo ou negativo); kitchen payload do combo lista os componentes da cozinha com as escolhas.
- [ ] **Step 1:** Testes: Review Focus 3 (editar promoção/produto depois do lançamento não muda o preço do item; regra Leve N criada depois só vale para itens lançados na vigência); Review Focus 5 (cancelar combo de 2 copões devolve o saldo exato); acompanha: 3 latas fecham 1 grupo → −1 embalagem; cancelar 1 lata → +1 embalagem de volta; retrato ignora o que o cliente mandou; cozinha recebe os componentes do combo.
- [ ] **Step 2:** `pnpm vitest run packages/db`. Esperado: FAIL nos novos.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `pnpm vitest run packages/db` e `pnpm test`. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(db): retrato de preço, combos, Leve N e acompanha`.

### Task 6: Sincronização das regras e dos campos novos (sync)

**Files:**
- Create: `supabase/migrations/0003_precos.sql`
- Modify: `packages/sync/src/remoto.ts`, `supabase.ts`, `sincronizar.ts`
- Test: `packages/sync/test/precos.test.ts`

**Interfaces:**
- Produces: `produtos` na nuvem ganha `combo jsonb`, `promocao jsonb`; tabela `regras_leve_n` com RLS por membros e "última edição vence" (mesmo trigger dos cadastros da parte 1); `sincronizar` envia/recebe regras como cadastros; `restaurar` traz as regras.
- [ ] **Step 1:** Testes com o Remoto falso: regra criada vai; edição mais nova vence; produto com combo e promoção ida e volta igual.
- [ ] **Step 2:** `pnpm vitest run packages/sync`. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `pnpm vitest run packages/sync`. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(sync): regras Leve N e campos de combo e promoção na nuvem`.

### Task 7: Lançar combo e ver regras (ui compartilhada)

**Files:**
- Modify: `packages/ui/src/LancarItem.tsx`, `packages/ui/src/ComandaView.tsx`
- Test: `packages/ui/test/lancar.test.tsx`, `packages/ui/test/comanda.test.tsx`

**Interfaces:**
- Consumes: Task 1 (`EscolhaComponente`), Task 2 (`LinhaConta.unidades`).
- Produces: `LancarItem` para produto combo mostra uma seção por unidade de componente ("Copão 1", "Copão 2", "Batata 500g") com as escolhas de cada uma, e só habilita Adicionar quando todas as obrigatórias estão feitas; `ItemLancado` sai com `escolhasCombo`. `ComandaView` mostra, por linha, a regra (`Leve N: Cervejas 3 por R$ 25`) e o preço por unidade quando diferem; linhas de desconto com motivo e botão remover (se `acoes.removerDesconto`).
- [ ] **Step 1:** Testes: combo 2 copões exige 2 escolhas e gera `escolhasCombo` com 2 entradas de copão + 1 de batata; ComandaView mostra "Leve N: …" e a linha de desconto.
- [ ] **Step 2–4:** RED → implementar → `pnpm vitest run packages/ui` PASS.
- [ ] **Step 5:** Commit `feat(ui): lançar combo com escolhas por unidade e regras na comanda`.

### Task 8: Telas do caixa: Combos, Promoções, Desconto e limite

**Files:**
- Create: `apps/caixa/src/renderer/src/telas/Combo.tsx`, `Promocoes.tsx`, `Desconto.tsx`
- Modify: `telas/Produtos.tsx` (botão "Novo combo", editar promoção do produto), `telas/Fechamento.tsx` (botão Desconto), `telas/Cadastros.tsx` (limite de desconto), `App.tsx` (tela Promoções), `apps/caixa/src/main/api.ts`, `apps/caixa/src/shared/api.ts`, `apps/caixa/src/main/servidor.ts` (`/api/dados` inclui regras)
- Test: `apps/caixa/test/combo.test.tsx`, `promocoes.test.tsx`, `desconto.test.tsx`, `api.test.ts`, `servidor.test.ts`

**Interfaces:**
- Consumes: Tasks 1–7.
- Produces IPC: `listarRegrasLeveN()`, `salvarRegraLeveN(r)`, `lerConfigLoja()`, `salvarConfigLoja(c)` (os três de salvar exigem gerente, como os cadastros da parte 2), `daParaMontar(produtoId)`. `contaDe(id)` passa as regras ao motor. Combo editor em 3 passos (produtos e quantidades → utensílios → nome, categoria, preço) mostrando "avulso R$ X · no combo R$ Y" e "dá para montar N"; validação de `validarCombo`. Promoções: abas "Leve N por X" e "Preço promocional" com "valendo agora"/"agendada"/"encerrada". Desconto: conta ou item, R$ ou %, motivo, PIN de gerente quando a resposta for `Precisa do PIN de um gerente`.
- [ ] **Step 1:** Testes de cada tela com `window.api` falso (payloads exatos) + api/servidor (regras em `/api/dados`, gerente exigido).
- [ ] **Step 2–4:** RED → implementar → testes PASS, `pnpm --filter caixa typecheck` e `build` ok.
- [ ] **Step 5:** Commit `feat(caixa): combos, promoções e desconto`.

### Task 9: Ponta a ponta e documentação

**Files:**
- Create: `apps/caixa/test/precos-ponta-a-ponta.test.ts`
- Modify: `apps/caixa/README.md`, `docs/DECISOES.md`
- [ ] **Step 1:** Teste com banco em arquivo e cardápio real: cria combo (copão + batata), regra "Cervejas 3 por R$ 25" com embalagem acompanha, promoção numa lata; garçom (HTTP) lança 4 cervejas de preços diferentes, 1 combo com escolhas e 2 latas em promoção; caixa aplica desconto de 10% acima do limite com PIN de gerente, paga por itens e fecha. Confere com valores derivados no teste: totais, regra por linha, estoque (insumos do combo e embalagem), conta fechada igual depois de mudar a promoção.
- [ ] **Step 2:** `pnpm test`, `pnpm -r typecheck`, builds. Esperado: tudo verde.
- [ ] **Step 3:** README (como criar combo, promoções, desconto e limite); DECISOES "Parte 3a" com as decisões tomadas.
- [ ] **Step 4:** Commits `test: preços e promoções de ponta a ponta` e `docs: preços e promoções`.

---

## Emenda de 29/11/2026 — regras do 360giro (REA) e visual novo

Fonte: `docs/pesquisa/360giro-rea.md` e prints em `Desktop/programa origem cardapio/promocoes*.PNG`. Tasks 1–3 já
estão feitas (commits `e1dff02`..`2062a0e`). O trabalho segue no branch **`feat/painel-dono`** (que já contém
`feat/precos-promocoes` e o visual novo). A **Task 2b** entra antes da Task 4; as Tasks 4–9 valem com os ajustes abaixo.

### Task 2b: Leve N v2 e atacado no horário (core)

**Files:** Modify `packages/core/src/tipos.ts`, `promocao.ts`, `comanda/preco.ts`; Create `packages/core/src/vitrine.ts`;
Test `packages/core/test/comanda-preco.test.ts`, `promocao.test.ts`, `vitrine.test.ts`.

**Interfaces:**
- `RegraLeveN` ganha `produtos: string[]` (ids) além de `categorias`; vale para a unidade se o produto está em
  `produtos` **ou** a categoria em `categorias`. `validarRegraLeveN`: erro `Escolha pelo menos uma categoria ou produto`
  (substitui `Informe pelo menos uma categoria`).
- `acompanha` passa a ser `{ produtoId: string; quantidade: number } | null` (produto que vai junto, sem preço; a baixa
  usa a ficha desse produto). Regras antigas com `insumoId` são lidas como sem acompanha.
- `ConfigAtacado = { modo: 'sempre' | 'horario'; inicio: string; fim: string; fuso: string }` (HH:MM; padrão
  `sempre`, 08:00–17:00, `America/Sao_Paulo`); `atacadoValeEm(cfg, iso): boolean` (janela que vira a noite funciona;
  início = fim vale sempre). `calcularConta(c, produtos, regras, opcoes?: { atacado?: ConfigAtacado })`: faixa de
  atacado só para unidades lançadas dentro da janela.
- Motor, passo 2 (substitui a escolha "uma regra por vez"): regras ativas/vigentes cujos **conjuntos de unidades
  candidatas são iguais** formam uma **família**; dentro da família, programação dinâmica sobre as unidades
  ordenadas da mais cara para a mais barata escolhe a combinação de grupos (de qualquer regra da família) com
  **maior economia** contra os passos 3–4; empate → menos grupos, depois o grupo maior. Famílias são resolvidas da
  que economiza mais para a que economiza menos; unidades usadas saem das próximas. Repartição e unidades pagas
  como na Task 2.
- `vitrine.ts`: `rotuloLeveN(r)` → `Leve 3 por R$ 25` (sem centavos se redondo, senão `R$ 89,90`);
  `tabelaLeveN(r, precoUnitCentavos, ate)` → `[{ quantidade, totalCentavos }]` com
  `min(q × preço, grupos × precoGrupo + resto × preço)`; `estadoPromocao(p, agora)` → `'valendo' | 'agendada' |
  'encerrada' | 'invalida'` (inválida se preço ≥ preço normal ou ≤ 0); `precoAvulsoCombo(combo, produtos)` (soma
  dos preços atuais dos componentes × quantidade; null se algum sem preço) e `economiaCombo`;
  `nomeAutomaticoCombo(componentes, produtos, nomesExistentes)` — "Combo Heineken + 2x Gelo": tira números/medidas e
  as palavras de/da/do/das/dos/com/e/a/o; se repetir um nome existente, acrescenta a 2ª palavra ou o volume
  ("600ml", "1L") até ficar único; `combosDuplicados(produtos)` (mesmo nome sem maiúsculas e mesmo preço).
- Testes com valores exatos: família "3 por R$ 25" + "6 por R$ 45" com 7 latas de R$ 10 → 1 grupo de 6 (4500) + 1
  avulsa (1000) = 5500; regra por produto pega o produto fora da categoria; janela 08–17: item lançado às 18:00 sem
  faixa, às 09:00 com faixa; janela 22:00–02:00 vale 01:00; tabela "3 por 25" a R$ 10 → 1000, 2000, 2500, 3500;
  nome automático com colisão; os testes antigos do motor continuam passando (ajustados ao novo `acompanha`).
- Commit `feat(core): Leve N por produto e família, atacado no horário e funções da vitrine`.

### Ajustes nas Tasks 4–9
- **Task 4/5:** acompanha baixa pela ficha do **produto** acompanhante × grupos (`referencia = acompanha:<comandaId>:<regraId>`).
  `config_loja` ganha `atacado` (JSON) além de `desconto_maximo_percentual`; `contaDe` e o servidor passam o atacado ao motor.
- **Task 6:** `regras_leve_n` e `config_loja.atacado` sincronizam como os cadastros.
- **Task 8 (visual dos prints):** **Promoções vira módulo do menu lateral** (sai de "Em breve"), com abas-pílula
  **Combos e kits · Leve N por X · Preço promocional** (sem "Imagens geradas"). Cada aba tem: cartão "Como funciona …"
  que recolhe (com 3 exemplos lado a lado e a frase de rodapé dos prints), lista do que existe (combo: itens,
  avulso → no combo, economia, disp.; regra: rótulo, alvo, vigência, estado; oferta: de/por, datas, estado) e o
  botão de criar ("Criar o primeiro combo" quando vazio). **Novo combo** em 2 passos com indicador numerado:
  1 "Os produtos" (adicionar item, quantidades, utensílios "vão junto, sem preço", aviso "Um combo precisa de pelo
  menos 2", prévia do card com "disp." e "Esgotado"), 2 "Nome e preço" (nome automático editável, categoria, preço,
  "avulso R$ X · no combo R$ Y · economiza R$ Z", promoção opcional). Leve N: nome, categorias e/ou produtos, N,
  preço do grupo, acompanha, vigência, ativa, prévia da tabela 1..N+1. Preço promocional: escolher produto, preço
  de/por, início/fim, estado. Atacado no horário fica em **Equipe e loja → Cadastros** junto do limite de desconto,
  e o caixa mostra o selo "Varejo · atacado volta às 8h" fora da janela.
- Telas em `apps/caixa/src/renderer/src/telas/promocoes/` e CSS no tema (`estilo.css`/`telas.css`, variáveis
  `--cor`, `--tinta`, `--vermelho`). Prints de conferência em `docs/telas/` ao fim da Task 8.

---

## Emenda de 01/12/2026 — retomada depois da casca igual ao 360giro

O caixa mudou desde a pausa (Partes A, B e C da casca: `docs/specs/2026-11-30-casca-360giro-design.md`,
`2026-11-30-estoque-360giro-design.md`, `2026-12-01-caixa-pdv-360giro-design.md`). As Tasks 7–9 valem com estes ajustes:

- **Navegação:** Promoções é o item `promocoes` do menu (`casca/modulos.ts`, hoje Em construção) e vira uma tela só,
  `telas/promocoes/Promocoes.tsx`, com título `Promoções`, subtítulo `Tudo que faz a loja vender mais barato o
  conjunto: combo, leve N e preço promocional.` e as abas-pílula **Combos e kits · Leve N por X · Preço promocional ·
  Imagens geradas** (a última e o passo **3 Imagem** do Novo combo aparecem como Em construção — precisam da chave de
  IA, igual ao catálogo de fotos). Subpáginas (`Novo combo`, `Editar combo`, `Nova regra`, `Novo preço promocional`)
  usam `usePagina` da casca: título no topo com "‹", sem "‹" interno.
- **Novo combo:** 3 passos com indicador numerado (1 Os produtos · 2 Nome e preço · 3 Imagem), coluna à direita
  `PRÉ-VISUALIZAÇÃO DO CARD` com "disp."/`Esgotado`, textos literais do print
  `loja.360giro.com.br_promocoes_combo_novo*.png` (`O que vai no combo`, `Escolha o item nas abas e adicione. Na
  venda, cada item sai do estoque dele.`, `Nenhum item ainda. Um combo precisa de pelo menos 2.`, `Adicionar item ·
  clique para escolher`, `UTENSÍLIOS · VÃO JUNTO, SEM PREÇO`, `A sacola, o guardanapo, a colher: o que acompanha o
  combo e sai do estoque quando vai.`, `Adicionar utensílio`, `Escolha pelo menos 2 produtos`, `Cancelar`,
  `Avançar`, `O "disp." é quanto dá pra montar: o item que menos tem manda.`).
- **Cartões "Como funciona …"** com textos e 3 exemplos copiados dos prints `promocoes combos e kits.PNG`,
  `promocoes leve n por x.PNG`, `promocoes preco promocional.PNG` (o bloco "O BANNER É FEITO AQUI" do combo fica, com o
  aviso de Em construção).
- **Desconto (Task 8):** o botão `Desconto` entra no **fechamento da venda** (janela F4 do PDV, componente
  `Fechamento`, que também serve a Mesas › comanda). Limite de desconto e **atacado no horário** (modo, início, fim)
  ficam em **Administração** (`Cadastros` parte `administracao`), junto de "Atacado para todos". O selo de atacado do
  PDV já existe (Parte C).
- **Lançar combo (Task 7):** `LancarItem` (usado pelo celular do garçom, pelo Catálogo do PDV e por Mesas) ganha a
  escolha por unidade de componente; com o prop `imediato` do PDV, combo com escolhas abre a tela de escolha (nunca
  lança direto). `ComandaView` e o **Carrinho do PDV** mostram a regra por linha (`Leve 3 por R$ 25`) e as linhas de
  desconto.
- **Carries do ledger que entram:** alinhar `descontoCentavos` da conta aberta com a fechada (T3); validar datas da
  promoção e o HH:MM do atacado ao salvar (`Horário de atacado inválido`); não aceitar como acompanhante produto com
  grupos de escolha ou combo; nome automático só com componentes; `normalizarRegraLeveN` com categorias padrão `[]`;
  spec (linha 76) com `acompanha` = produto (T9).
