# Financeiro — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Módulo Financeiro igual aos prints: abas Lançamentos / A receber / A pagar / Pagos / Recorrentes, os 5 cards do período e o fluxo Lançar (A receber com produto e cliente, A pagar, Pago, Recorrente).

**Architecture:**
- **core:** eventos `financeiro_*`, `lancamentosFinanceiros(eventos)` (parcelas, quitações, estornos), `ocorrenciasRecorrentes(recorrentes, quitacoes, ate)`, `dividirPorCategoria`, `resumoDoPeriodo(fontes, de, ate)` (Entradas, Saídas, Saldo, CMV, Lucro recebido) e `movimentosDoPeriodo`.
- **db:** comandos idempotentes (`lancarFinanceiro`, `quitarFinanceiro`, `estornarQuitacao`, `estornarLancamento`, `criarRecorrente`, `encerrarRecorrente`); A receber com produto baixa o estoque (`referencia financeiro:<id>`); consultas juntando caixa, fiado, compras e financeiro; `devedores` passa a somar os A receber com cliente.
- **impressão:** comprovante A receber (2 vias, bloco A prazo, assinatura).
- **caixa:** telas em `telas/financeiro/`; IPC.
- **Sem migração:** tudo em eventos (`comandaId` null), que já sincronizam.

**Spec:** `docs/specs/2026-12-03-financeiro-design.md`.

## Global Constraints
- Branch `feat/painel-dono`. Centavos inteiros. Eventos nunca editados. LF. Cores só por variáveis do tema. Textos literais dos prints. Nunca push.
- Nada que existe muda de comportamento: o fiado das comandas, as compras e as contas de fornecedor continuam iguais (o Financeiro só lê e, em A pagar, chama o mesmo `pagarConta`).

## Review Focus
1. **Cards:**
   - Período com:
     - uma venda paga de R$ 50 (pix);
     - uma de R$ 30 no fiado;
     - um recebimento de fiado de R$ 20;
     - uma compra paga à vista de R$ 40;
     - um Pago (luz) de R$ 100;
     - uma quitação de A receber de R$ 15.
   - Resultado: Entradas R$ 85, Saídas R$ 140, Saldo −R$ 55.
   - Fiado e sangria não entram, e o estorno de pagamento sai. Teste na Task 1.
2. **CMV e lucro:** vender 2 itens de custo médio R$ 3 → CMV R$ 6. Lucro recebido = entradas de venda − CMV. Teste na Task 1.
3. **Um lançamento por categoria:** A pagar de R$ 100,01 com itens Gás R$ 60 e Manutenção R$ 40,01 em 3 parcelas gera 2 lançamentos cujas parcelas somam exatamente cada total, com a sobra na última. Teste na Task 1.
4. **Recorrente:** dia 31, desde novembro → ocorrências 30/11 e 31/12. Pagar dezembro some do A pagar. Encerrar para de gerar. Teste na Task 1.
5. **A receber com produto:**
   - baixa o estoque como venda; estornar devolve;
   - com cliente, soma no devendo do cliente e aparece no perfil; o fiado de comanda não muda;
   - quitar parcial deixa o saldo.
   - Teste na Task 1.
6. **Idempotência:** repetir o mesmo comando não duplica. Teste na Task 1.

---

### Task 1: core + db (eventos, cálculos, comandos, consultas)
**Files:** core `comanda/tipos.ts` (novos eventos), novo `financeiro.ts`, `index.ts`; db novo `financeiro.ts`, `clientes.ts` (devedores + perfil), `index.ts`; impressão `layouts.ts` (comprovante A receber).
- [ ] Testes: Review Focus 1–6 e o comprovante (bytes com 2 vias e bloco A prazo).
- [ ] FAIL → implementar → PASS; `pnpm vitest run`, `pnpm -r typecheck`.
- [ ] Commit `feat: financeiro — lançamentos, quitações, recorrentes e resumo do período`.

### Task 2: tela Financeiro (abas, cards, listas, quitar/estornar)
**Files:** Create `apps/caixa/src/renderer/src/telas/financeiro/` (Financeiro.tsx, AbaLancamentos, AbaAReceber, AbaAPagar, AbaPagos, AbaRecorrentes, Periodo); Modify `casca/modulos.ts`; IPC.
- [ ] Testes: textos literais do print; período; cards com `>`; listas; Receber/Pagar (parcial) com forma; Estornar com PIN de gerente; vencidos em vermelho e a vencer em 3 dias em amarelo; A pagar de fornecedor usa `pagarConta`.
- [ ] FAIL → implementar → PASS.
- [ ] Commit `feat(caixa): financeiro — abas e cards`.

### Task 3: Lançar (A pagar, Pago, Recorrente)
**Files:** `telas/financeiro/lancar/` (EscolherTipo, PorFotoOuMao, ConfiraAPagar, ConfiraRecorrente).
- [ ] Testes: textos literais dos prints (lancar-custo, 3, 4, 5, 6); `trocar`; foto/PDF em construção; payloads exatos (divisão por categoria, parcelas); Pago; Recorrente; fornecedor cadastrado ou digitado.
- [ ] FAIL → implementar → PASS.
- [ ] Commit `feat(caixa): lançar a pagar, pago e recorrente`.

### Task 4: Lançar A receber (produto, cliente, prazo, comprovante)
**Files:** `telas/financeiro/lancar/ConfiraAReceber.tsx`; reuso da busca de produto do PDV e do Vincular cliente.
- [ ] Testes: textos literais do print (1); bipe/busca adiciona produto; Valor avulso; Vincular cliente (busca e cadastrar na hora); prazo 7/15/30 e data; parcelado; chaves do comprovante lembradas; `Lançar e imprimir` grava e imprime 2 vias; sem cliente → Outros a receber.
- [ ] FAIL → implementar → PASS.
- [ ] Commit `feat(caixa): lançar a receber`.

### Task 5: prévia, DECISOES, prints
- [ ] Prévia com dados nas 5 abas.
- [ ] Seção "Financeiro" no DECISOES.
- [ ] `pnpm vitest run` e `pnpm -r typecheck`.
- [ ] Commit. O controller tira os prints.
