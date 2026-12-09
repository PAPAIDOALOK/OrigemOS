# Relatórios — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Módulo Relatórios igual aos prints: seletor de período com calendário, 13 abas em pílula (Vendas detalhadas, Vendas por produto, Por forma de pagamento, Fluxo de caixa, Operador de caixa, Mesas, Central de custos, Descontos, Taxas, Estoque parado, Ajustes de estoque, Consumo interno, DRE), exportar CSV e PDF.

**Architecture:**
- **core:**
  - novo `relatorios/` com funções puras sobre eventos e movimentos:
    - `periodoRelatorio(chave | {de, ate}, agora, primeiroEvento)`;
    - `vendasDoPeriodo` (detalhadas, por produto, por forma);
    - `operadores`, `tempoDaCozinha` / `salao` / `garcons`;
    - `centralDeCustos`, `descontos`, `taxas`, `estoqueParado`, `ajustes`, `consumoInterno`, `dre`.
  - Evento novo `taxas_maquininha_definidas`.
- **db:** `relatorios.ts` lê eventos e movimentos do período e chama o core; comando idempotente `definirTaxasMaquininha`.
- **caixa:**
  - telas em `telas/relatorios/`;
  - IPC (`shared/api.ts`, `NOMES_API`, `main/api.ts`);
  - PDF por `printToPDF` em `main/relatorioPdf.ts`.
- **Sem migração.**

**Spec:** `docs/specs/2026-12-09-relatorios-design.md`.

## Global Constraints
- Branch `feat/painel-dono`. Centavos inteiros. Eventos nunca editados. LF. Cores só por variáveis do tema. Textos literais dos prints. Nunca push.
- Só leitura: nada que existe muda de comportamento. A "venda" usa a mesma regra de `metricasEstoque`, e o fluxo de caixa a mesma de `movimentosFinanceiros`. Reusar, não copiar.

## Review Focus
1. **Venda:**
   - Período com:
     - uma comanda fechada de R$ 50 com desconto de R$ 5;
     - uma comanda cancelada;
     - uma reaberta e fechada de novo (R$ 30);
     - uma paga metade como consumo da casa (R$ 20, sendo R$ 10 casa).
   - Resultado:
     - Vendido R$ 85 (45 + 30 + 10);
     - Vendas 3;
     - Ticket R$ 28,33;
     - a casa vai para Consumo interno R$ 10;
     - Descontos R$ 5.
   - Combo de 3 itens conta 3 unidades. Teste na Task 1.
2. **Período:**
   - `Este mês`, `Mês passado` e `Últimos 7 dias` no fuso da loja;
   - `Máximo` desde o primeiro evento;
   - Personalizado com o fim inclusivo.
   - Teste na Task 1.
3. **Tempos:**
   - Lote lançado 20:00, `em_preparo` 20:02, `em_entrega` 20:12 e `finalizado` 20:25 → Cozinha 12 min, Balcão 13 min, e o lote entra em "Prato esperando" (> 10 min).
   - Cancelar um item desse lote depois das 20:12 entra em "Cancelado depois de pronto".
   - Lotes sem `numeroCozinha` não contam.
   - Teste na Task 2.
4. **Pico:** com 19 comandas mostra "Ainda não deu para ver horário de pico."; com 20, a hora certa. Teste na Task 2.
5. **DRE:**
   - Vendido bruto R$ 100, descontos R$ 10, CMV R$ 30, taxas R$ 2, Pago Energia R$ 20, compra de mercadoria R$ 50 → Resultado R$ 38.
   - A compra de mercadoria não entra nas despesas. Teste na Task 2.
6. **Taxas:** débito 1,99% sobre R$ 100 → R$ 1,99 (arredondado ao centavo). A definição nova vale a partir do `desde`, e repetir o comando não duplica. Teste na Task 1.
7. **Estoque parado:** um item com saldo e sem venda em 30 dias entra; um que vendeu ontem não entra. Valor = saldo × custo médio. Teste na Task 2.

---

### Task 1: core + db — período, vendas, formas, operador, descontos, consumo, taxas
**Files:** core `comanda/tipos.ts` (evento novo), novo `relatorios/periodo.ts`, `relatorios/vendas.ts`, `relatorios/caixa.ts`, `index.ts`; db novo `relatorios.ts`, `index.ts`.
- [ ] Testes: Review Focus 1, 2 e 6. Também por forma (estorno não soma, fiado separado), operador (uma linha por sessão, diferença) e descontos (removido não conta).
- [ ] FAIL → implementar → PASS; `pnpm vitest run`, `pnpm -r typecheck`.
- [ ] Commit `feat: relatórios — período, vendas, formas, operador, descontos e taxas`.

### Task 2: core + db — mesas, custos, estoque, fluxo, DRE
**Files:** core `relatorios/mesas.ts`, `relatorios/estoque.ts`, `relatorios/dre.ts`; db `relatorios.ts`.
- [ ] Testes: Review Focus 3, 4, 5 e 7. Também garçons (lançou/levou/fechou), central de custos (compras como "Mercadoria (compras)"), ajustes (perda com motivo) e fluxo por dia com saldo acumulado e "Previsto".
- [ ] FAIL → implementar → PASS.
- [ ] Commit `feat: relatórios — mesas, custos, estoque e DRE`.

### Task 3: tela, período e as 3 primeiras abas + exportar
**Files:**
- Create `apps/caixa/src/renderer/src/telas/relatorios/`:
  - `Relatorios.tsx`, `SeletorPeriodo.tsx` (lista + calendário de 2 meses);
  - `Abas.tsx`, `Cards.tsx`, `TabelaRelatorio.tsx`, `exportar.ts`;
  - `AbaVendasDetalhadas.tsx`, `AbaPorProduto.tsx`, `AbaPorForma.tsx`.
- Modify `casca/modulos.ts`, `App.tsx`; IPC; `main/relatorioPdf.ts`.
- [ ] Testes: textos literais do print; período (clicar dias, Cancelar/Aplicar); PORTA; busca; detalhe da venda; CSV (`;`, vírgula, BOM); PDF chama o IPC com aba e período.
- [ ] FAIL → implementar → PASS.
- [ ] Commit `feat(caixa): relatórios — período, vendas e exportar`.

### Task 4: abas Fluxo de caixa, Operador de caixa e Mesas (Salão / Garçons)
**Files:** `telas/relatorios/AbaFluxo.tsx`, `AbaOperador.tsx`, `AbaMesas.tsx` (Salao, Garcons).
- [ ] Testes: textos literais do print de Mesas (OS TRÊS TEMPOS, O MOVIMENTO, RITMO DA MESA, PRATO ESPERANDO NO BALCÃO, CANCELADO DEPOIS DE PRONTO e os vazios); `—` sem dado; diferença negativa em vermelho.
- [ ] FAIL → implementar → PASS.
- [ ] Commit `feat(caixa): relatórios — fluxo, operador e mesas`.

### Task 5: abas Central de custos, Descontos, Taxas, Estoque parado, Ajustes, Consumo interno, DRE
**Files:** `telas/relatorios/AbaCustos.tsx`, `AbaDescontos.tsx`, `AbaTaxas.tsx`, `AbaEstoqueParado.tsx`, `AbaAjustes.tsx`, `AbaConsumo.tsx`, `AbaDre.tsx`.
- [ ] Testes: taxas editam com PIN de gerente e gravam o evento; DRE com as linhas e o resultado colorido; textos da spec.
- [ ] FAIL → implementar → PASS.
- [ ] Commit `feat(caixa): relatórios — custos, descontos, taxas, estoque, consumo e DRE`.

### Task 6: prévia, DECISOES, prints
- [ ] Prévia com dados em todas as abas (vendas, mesas com tempos, sessões, descontos, perdas, consumo, financeiro).
- [ ] Seção "Relatórios" no DECISOES.
- [ ] `pnpm vitest run` e `pnpm -r typecheck`.
- [ ] Commit. O controller tira os prints (agent-browser).
