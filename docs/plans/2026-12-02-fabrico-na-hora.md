# Fabrico na hora — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Assistente "Fabrico na hora" (4 passos) com tamanhos proporcionais, "o que tira" (não baixa, imprime "sem X") e adicionais, mais os botões "Sem X" ao lançar.

**Architecture:**
- **core:** campos opcionais (`papel` no grupo, `removiveis` na ficha, `removidos` no item), baixa que respeita os removidos, validação no `decidir`, e as funções `montarFichaFabricoNaHora` / `lerFichaFabricoNaHora`.
- **impressão:** linha "- sem X".
- **ui:** `LancarItem` com os botões "Sem X".
- **caixa:** assistente em `telas/estoque/fabricacao/FabricoNaHora.tsx`.
- **Sem migração:** a ficha é JSON e os eventos também.

**Spec:** `docs/specs/2026-12-02-fabrico-na-hora-design.md`. A fonte dos textos é `docs/pesquisa/360giro-fabricacao.md` §1 e §3.

## Global Constraints
- Branch `feat/painel-dono`. Centavos inteiros. Eventos nunca editados. LF. Cores só por variáveis do tema. Textos literais da transcrição.
- **Compatibilidade total:** fichas, grupos, itens e eventos antigos (sem os campos novos) funcionam exatamente como hoje. O celular antigo que não manda `removidos` continua funcionando.
- Nunca bloquear venda por estoque.

## Review Focus
1. **Baixa com tamanho e removido:**
   - Receita de 300 ml: 200 ml de suco + 50 g de açúcar + 1 copo.
   - Tamanho 500 ml (5/3): a opção leva +133,33 ml de suco e +33,33 g de açúcar; a embalagem de cada tamanho fica na opção daquele tamanho (o copo de 300 ml na opção do primeiro, o copo de 500 ml na de 500 ml), nunca nos fixos.
   - Vender 500 ml "sem açúcar" tira 333,33 ml de suco e nada de açúcar.
   - Teste na Task 1.
2. **Item antigo sem `removidos`** baixa como hoje. Teste na Task 1.
3. **Removido fora de `removiveis`** é recusado no servidor. Teste na Task 1.
4. **Preço:** os removidos não mudam o preço; o tamanho cobra a diferença. Teste na Task 1.
5. **Editar uma ficha antiga** não apaga os grupos dela. Teste na Task 3.

---

### Task 1: core + impressão (removidos, papel, baixa, montar/ler ficha)
**Files:**
- Modify: core `tipos.ts`, `comanda/tipos.ts`, `baixa.ts`, `comanda/comandos.ts` (validação), `index.ts`.
- Create: core `fabricoNaHora.ts`.
- Modify: impressão `layouts.ts`/`fila.ts`, e db `comandas.ts` (montar o payload da cozinha com "sem X").

**Interfaces:**
```ts
interface TamanhoFabrico { nome: string; quantidade: number; embalagem: ComponenteFicha | null; precoCentavos: number }
interface AdicionalFabrico { nome: string; componentes: ComponenteFicha[]; precoCentavos: number }
interface FabricoNaHora { unidade: Unidade; quantidadeUnidade: number; receita: ComponenteFicha[]; removiveis: string[];
  tamanhos: TamanhoFabrico[] /* [0] = unidade */; adicionais: AdicionalFabrico[] }
function montarFichaFabricoNaHora(f: FabricoNaHora): { ficha: FichaTecnica; precoCentavos: number }
function lerFichaFabricoNaHora(p: Produto): FabricoNaHora | null // null se a ficha não veio do assistente
```
- Os ids das opções e dos grupos são estáveis: derivados do nome, ou guardados no grupo.

- [ ] Escrever os testes: Review Focus 1–4; round-trip entre montar e ler; impressão com "- sem Açúcar".
- [ ] Rodar → FAIL.
- [ ] Implementar.
- [ ] Rodar → PASS. Rodar também o typecheck.
- [ ] Commit `feat(core): fabrico na hora — tamanhos, adicionais e o que tira`.

### Task 2: lançar com "Sem X" (ui compartilhada: garçom, PDV, Mesas)
**Files:**
- Modify: `packages/ui/src/LancarItem.tsx`, `ComandaView.tsx`; `apps/caixa/.../pdv/AreaVenda.tsx` e `Carrinho.tsx` (produto com tamanho ou removíveis abre a escolha; a linha mostra "sem X"); o servidor do garçom aceita `removidos`.

- [ ] Escrever os testes:
  - os botões `Sem <ingrediente>` ligam e desligam, e o item sai com `removidos`;
  - o tamanho é obrigatório;
  - no PDV, o `imediato` não lança direto um produto com tamanho;
  - o carrinho e a comanda mostram "sem X";
  - um celular antigo sem `removidos` continua funcionando.
- [ ] Rodar → FAIL.
- [ ] Implementar.
- [ ] Rodar → PASS.
- [ ] Commit `feat: lançar com "sem" ingrediente`.

### Task 3: assistente Fabrico na hora (4 passos) + editar montados
**Files:**
- Create: `apps/caixa/src/renderer/src/telas/estoque/fabricacao/FabricoNaHora.tsx`.
- Modify: `FabricarProduto.tsx` (a opção sai de em construção) e `AbaFabricacao.tsx` (os montados abrem o assistente).

- [ ] Escrever os testes:
  - textos literais dos 4 passos;
  - payload exato do `salvarProduto` (a ficha montada por `montarFichaFabricoNaHora`, o preço e as faixas);
  - o custo por tamanho;
  - `Informe o preço de balcão`;
  - PIN do gerente;
  - editar uma ficha do assistente reabre com os mesmos dados;
  - editar uma ficha antiga preserva os grupos dela (Review Focus 5);
  - `restaurando` bloqueia.
- [ ] Rodar → FAIL.
- [ ] Implementar, olhando os prints `novo-produto (5)…(8).png`.
- [ ] Rodar → PASS.
- [ ] Commit `feat(caixa): assistente fabrico na hora`.

### Task 4: prévia, DECISOES, prints
- [ ] Fazer a prévia (git-ignorada).
- [ ] Escrever a seção "Fabrico na hora" no DECISOES.
- [ ] Rodar a suíte inteira e o typecheck.
- [ ] Commit.
- [ ] O controller tira os prints.
