# Caixa e PDV iguais ao 360giro (Parte C) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O item Caixa vira a página de boas-vindas com `Acessar caixa`, que abre o PDV em tela cheia igual aos prints do 360giro: topo próprio, venda à esquerda, carrinho à direita, atalhos F1–F11, janela Caixa aberto e Mesas/Pedidos como faixas.

**Architecture:**
- Uma pasta nova `apps/caixa/src/renderer/src/telas/pdv/` monta o PDV reaproveitando Balcão (lógica da comanda de balcão), `LancarItem`/`ComandaView` (`@origem/ui`), `Fechamento`, `Comandas`, `Cozinha` e `Atacado`.
- O `App.tsx` ganha o modo PDV, que esconde o menu e o topo da casca.
- Nenhuma API do main muda, e nenhuma regra de negócio muda.

**Tech Stack:** React, TypeScript strict, Vitest + Testing Library.

**Spec:** `docs/specs/2026-12-01-caixa-pdv-360giro-design.md`

## Global Constraints

- Branch `feat/painel-dono`. Textos literais da spec. Cores só por variáveis do tema; amarelo no lugar do rosa. LF.
- Atalhos: `F1` Ajuda, `F2` Catálogo/Bipe, `F3` Buscar, `F4` Finalizar, `Shift+F4` Orçamento, `F6` Consultar preço, `F7` Cancelar venda, `F8` Contas a receber, `*` Mudar quantidade, `F9` Devolução e troca, `F10` Fechar caixa, `F11` Tela cheia. Ficam desligados dentro de um campo de texto, menos `Esc`, `F4` e `F10`.
- Tudo o que exige operador ou gerente hoje continua exigindo: lançar, cancelar item, cancelar venda, sangria e fechar.
- Os testes existentes continuam passando. Os que navegavam pelas abas Caixa/Balcão/Comandas/Cozinha passam pelo novo caminho, sem perder o que conferiam.

## Review Focus

1. **Venda de balcão retomada:** ao entrar no PDV com uma venda de balcão já aberta, o carrinho mostra essa venda, como o Balcão faz hoje, e a venda não fica órfã. Teste na Task 2.
2. **Tecla dentro de campo:** digitar `*` ou `2` na busca não dispara atalho; `F4` dispara mesmo com o foco na busca. Teste na Task 2.
3. **Fechar caixa com comanda aberta:** fechar continua recusando ou avisando, como hoje. Depois de fechar, a página Caixa mostra `Caixa fechado` e não deixa entrar no PDV sem abrir de novo. Teste na Task 1.
4. **Sair do PDV no meio de uma janela** (Finalizar aberto): não perde a venda; ao voltar, o carrinho continua lá. Teste na Task 2.
5. **Aviso de impressão com erro** aparece também dentro do PDV e leva a `Pedidos`. Teste na Task 3.

---

### Task 1: Página Caixa, modo PDV, topo do PDV, rodapé de atalhos e janela Caixa aberto

**Files:**
- Create: `telas/pdv/PaginaCaixa.tsx`, `telas/pdv/Pdv.tsx` (esqueleto: topo, colunas vazias, rodapé), `telas/pdv/TopoPdv.tsx`, `telas/pdv/Atalhos.tsx` (rodapé + `useAtalhos`), `telas/pdv/JanelaCaixa.tsx`, `telas/pdv/pdv.css`
- Modify: `App.tsx` (o item Caixa tem uma tela só, `Caixa`, que renderiza `PaginaCaixa`; com o estado `pdv` ligado o App mostra só `<Pdv>`); `casca/modulos.ts`; `telas/Caixa.tsx` (o resumo, a sangria, o suprimento e o fechamento viram peças usadas pela `JanelaCaixa`; o QR do garçom vai para `Cadastros` parte `administracao`, na seção Aparelhos)
- Test: `apps/caixa/test/pdv-caixa.test.tsx`; atualizar `caixa-sessao.test.tsx`, `operador.test.tsx` e os que abriam a aba Caixa

**Interfaces:**
- Produces:
  ```ts
  export function PaginaCaixa(props: { aoAcessar: () => void }): JSX.Element
  export function Pdv(props: { restaurando: boolean; aoSair: () => void; aoAbrirModulo: (id: IdModulo) => void }): JSX.Element
  export function useAtalhos(mapa: Partial<Record<Atalho, () => void>>): void
  type Atalho = 'F1' | 'F2' | 'F3' | 'F4' | 'Shift+F4' | 'F6' | 'F7' | 'F8' | '*' | 'F9' | 'F10' | 'F11' | 'Esc';
  export function JanelaCaixa(props: { aoFechar: () => void; aoCaixaFechado: () => void }): JSX.Element
  ```
- Saudação: `Bom dia` antes das 12h, `Boa tarde` de 12h a 17h59, `Boa noite` a partir das 18h, com o primeiro nome do operador.
- Os números da janela vêm do `ResumoSessao`:
  - VENDAS = Σ `porForma`;
  - SALDO = `esperadoDinheiroCentavos`;
  - ENTRADAS = `suprimentosCentavos` + Σ `recebimentosFiadoPorForma`;
  - SAÍDAS = `sangriasCentavos`.

- [ ] **Step 1:** Testes:
  - com o caixa aberto, a página mostra a saudação, o selo `Seu caixa está aberto há …` com o valor da gaveta e `Acessar caixa`;
  - com o caixa fechado, mostra `Caixa fechado`, abre com troco e depois mostra `Acessar caixa`;
  - `Acessar caixa` esconde o menu lateral (sem `nav` "Módulos") e mostra o topo do PDV com o nome do operador;
  - o botão sair volta para a página;
  - a janela Caixa aberto mostra os 4 números calculados;
  - Reforço lança suprimento e Sangria lança sangria, como hoje;
  - `Fechar o meu caixa` leva ao fechamento; ao fechar, volta para a página com `Caixa fechado` (Review Focus 3);
  - `F10` abre a janela;
  - `F11` chama tela cheia;
  - o QR do garçom aparece em Administração.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar, olhando os prints `loja.360giro.com.br_caixa.png`, `painel caixa.PNG` e `abertura e fechamento caixa.PNG`.
- [ ] **Step 4:** `pnpm vitest run apps/caixa` e `pnpm -r typecheck` → PASS.
- [ ] **Step 5:** Commit `feat(caixa): página do caixa e PDV em tela cheia com janela Caixa aberto`.

### Task 2: Área de venda e Carrinho (balcão no PDV)

**Files:**
- Create: `telas/pdv/AreaVenda.tsx` (barra, modo Bipe e modo Catálogo), `telas/pdv/Carrinho.tsx`
- Modify: `telas/pdv/Pdv.tsx`; `telas/Balcao.tsx` (extrair a lógica para um hook `useVendaBalcao()` usado pelo PDV; a tela Balcão sai do App)
- Test: `apps/caixa/test/pdv-venda.test.tsx`; migrar os testes do Balcão

**Interfaces:**
- Produces:
  ```ts
  /** a venda de balcão: retoma a mais antiga aberta, lança, cancela item, recomeça após fechar */
  export function useVendaBalcao(): { comandaId: string; estado: EstadoComanda | null; conta: Conta | null;
    lancar(itens: ItemLancadoEntrada[]): Promise<void>; recarregar(): void; novaVenda(): void }
  ```
- Bipe: Enter na busca procura `Produto.codigo` igual ao texto e lança 1 unidade (com escolhas obrigatórias, abre a escolha do `LancarItem`); senão mostra `Produto não encontrado`.
- Selo de atacado: usa a `ConfigAtacado` (`lerConfigLoja`):
  - modo `sempre`: `Atacado`;
  - modo `horario`, dentro da janela: `Atacado até HHh`;
  - fora da janela: `Varejo · atacado volta às HHh`.
- Atalhos desta task:
  - `F2` alterna Bipe/Catálogo;
  - `F3` põe o foco na busca;
  - `F4` abre o Fechamento numa janela; a venda termina → carrinho novo;
  - `F7` cancelar venda (comanda inteira, motivo + PIN de gerente, como hoje);
  - `*` muda a quantidade do último item: lança mais unidades ou cancela unidades, usando os comandos de hoje; se não der para diminuir, mostra o motivo.

- [ ] **Step 1:** Testes:
  - bipar um código lança o produto, e um código desconhecido mostra o erro;
  - o Catálogo lança com as escolhas;
  - o carrinho mostra `N itens`, os itens e o `TOTAL`;
  - o vazio mostra o texto literal;
  - o selo de atacado aparece nos 3 casos;
  - `F4` abre o fechamento e, ao pagar, o carrinho zera;
  - retomar a venda aberta (Review Focus 1);
  - `*` digitado na busca vira texto, não atalho, e `F4` com foco na busca abre o fechamento (Review Focus 2);
  - sair do PDV com o fechamento aberto e voltar mantém o carrinho (Review Focus 4).
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `pnpm vitest run apps/caixa` → PASS.
- [ ] **Step 5:** Commit `feat(caixa): venda e carrinho no PDV`.

### Task 3: Mesas, Pedidos, F1/F6/F8/F9 e as janelas do print

**Files:**
- Create: `telas/pdv/Faixa.tsx` (`‹ Voltar ao caixa Esc` + título + subtítulo), `telas/pdv/Janelas.tsx` (Ajuda, Consultar preço, Contas a receber, Devolução ou troca, Número do cupom)
- Modify: `telas/pdv/Pdv.tsx`; `telas/Comandas.tsx` e `telas/Cozinha.tsx` (usados dentro da faixa, sem título próprio duplicado)
- Test: `apps/caixa/test/pdv-faixas.test.tsx`; migrar `comandas.test.tsx` e `aviso-impressao.test.tsx`

**Interfaces:**
- `Mesas` → faixa título `Mesas`, subtítulo `Comandas abertas · atualiza sozinho`, conteúdo `Comandas`.
- `Pedidos` → faixa `Pedidos` / `Fila da cozinha · atualiza sozinho`, conteúdo `Cozinha`.
- `Orçamentos`, `Consignado` e `Shift+F4` → faixa com Em construção.
- Textos literais das janelas:
  - devolução ou troca (print `(1)`): `O cliente voltou com um produto. É devolução ou troca?`, `Devolução: o dinheiro volta. Troca: ele leva outro produto.`, cartões `Devolução` (`O item volta ao estoque ou vira perda, e o valor sai da gaveta.`) e `Troca` (`O item volta e outro sai. Igual, mais caro ou mais barato: só a diferença passa pelo caixa.`), teclas `1` e `2`;
  - número do cupom (print `(2)`): `Qual é o número do cupom?`, placeholder `Número do cupom`, botão `Procurar a venda`, `Fechar Esc`;
  - troca (print `(3)`): `Troca: qual foi a venda?`, botão `Abrir a venda`;
  - os botões de procurar e de abrir mostram `Em construção: a troca e a devolução chegam com Trocas e devoluções.`
- F8 Contas a receber: usa `devedores()` + `listarClientes()`; tocar chama `aoAbrirModulo('clientes')` e abre o perfil daquele cliente (via um evento ou estado que o módulo Clientes já aceite; se não houver, abre a lista de Clientes já buscando o nome).
- AvisoImpressao dentro do PDV: clicar abre a faixa `Pedidos`.

- [ ] **Step 1:** Testes:
  - `Mesas` mostra a faixa e o mapa, e `Esc` volta;
  - `Pedidos` mostra a fila;
  - `F9` abre a janela, `1` abre o número do cupom e `2` abre a troca;
  - `F6` mostra o preço sem lançar;
  - `F8` lista os devedores;
  - `F1` lista os atalhos;
  - o aviso de impressão no PDV abre Pedidos (Review Focus 5).
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar, olhando os prints `(1)`, `(2)`, `(3)` e `(4)`.
- [ ] **Step 4:** `pnpm vitest run apps/caixa` e `pnpm -r typecheck` → PASS.
- [ ] **Step 5:** Commit `feat(caixa): mesas, pedidos e janelas do PDV`.

### Task 4: Prévia, prints e decisões
- [ ] **Step 1:** Prévia (`apps/caixa/.previa/previa.tsx`, git-ignorada): dados para o PDV (venda de balcão com 3 itens, atacado em horário).
- [ ] **Step 2:** Seção "Caixa e PDV iguais ao 360giro" em `docs/DECISOES.md`.
- [ ] **Step 3:** Rodar `pnpm vitest run` e `pnpm -r typecheck` → PASS; commit `docs: decisões do caixa e PDV`.
- [ ] **Step 4:** O controller tira os prints lado a lado.
