<p align="center">
  <img src="docs/telas/painel-computador.jpg" alt="Painel Origem — dashboard do dia" width="860">
</p>

<h1 align="center">Origem</h1>

<p align="center">
  <b>Sistema de gestão para restaurantes, porções e delivery.</b><br>
  Do balcão ao financeiro, em um único programa.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Electron-1f1f1f?style=flat-square&logo=electron&logoColor=ffffff" alt="Electron">
  <img src="https://img.shields.io/badge/React-1677ff?style=flat-square&logo=react&logoColor=ffffff" alt="React">
  <img src="https://img.shields.io/badge/TypeScript-3178c6?style=flat-square&logo=typescript&logoColor=ffffff" alt="TypeScript">
  <img src="https://img.shields.io/badge/pnpm-F69220?style=flat-square&logo=pnpm&logoColor=ffffff" alt="pnpm">
  <img src="https://img.shields.io/badge/Vitest-15c213?style=flat-square&logo=vitest&logoColor=ffffff" alt="Vitest">
  <img src="https://img.shields.io/badge/testes-1841-2ea44f?style=flat-square" alt="1841 testes">
</p>

---

## O que é

O **Origem** é um sistema de gestão completo para o dia a dia de um restaurante ou
negócio de porções: venda no balcão, comandas de mesa, pedidos e delivery, estoque com
ficha técnica, promoções, clientes com fiado, fornecedores e o financeiro inteiro —
com relatórios, CMV e DRE.

Tudo em **português**, feito para rodar em tela cheia no computador do caixa e
acompanhado pelo celular.

Além de um produto pronto, ele é pensado como **base**: a arquitetura em monorepo
separa o que é regra de negócio do que é interface, então o mesmo núcleo serve para
montar sistemas de outros negócios e outras marcas sem reescrever nada.

---

## Telas

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/telas/caixa-pdv.jpg" alt="PDV do caixa com carrinho e atalhos"><br>
      <sub><b>Caixa / PDV</b> — venda por código ou busca, carrinho, atalhos de teclado</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/telas/pedidos-lista.jpg" alt="Fila de pedidos e delivery"><br>
      <sub><b>Pedidos & Delivery</b> — fila, preparo, entrega e histórico</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/telas/estoque-produtos.jpg" alt="Grade de produtos do estoque"><br>
      <sub><b>Estoque</b> — produtos, insumos, custo e situação</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/telas/financeiro-lancamentos.jpg" alt="Lançamentos financeiros"><br>
      <sub><b>Financeiro</b> — entradas, saídas, CMV e lucro do período</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/telas/promocoes-combos.jpg" alt="Promoções e combos"><br>
      <sub><b>Promoções</b> — combos, leve-e-pague e preço por quantidade</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/telas/clientes-lista.jpg" alt="Lista de clientes com saldo de fiado"><br>
      <sub><b>Clientes & fiado</b> — saldo, limite e histórico de pagamentos</sub>
    </td>
  </tr>
</table>

Mais telas em [`docs/telas/`](docs/telas) — são mais de 100 capturas de todas as
telas do sistema.

---

## Módulos

| Módulo | O que faz |
| :-- | :-- |
| **Caixa / PDV** | Venda no balcão por código ou busca, atalhos de teclado (F1–F14), pedidos, orçamentos, consignado, mesas, devolução e modo tela cheia. |
| **Comandas** | Comanda de mesa e balcão: abrir, lançar itens, fechar e dividir a conta. |
| **Pedidos & Delivery** | Fila em lista ou colunas, leitor de status no celular e histórico por status. |
| **Estoque** | Produtos, insumos, fabricação própria, balança, contagem, métricas, CMV e histórico de movimentação. |
| **Ficha técnica** | Receita por produto e baixa automática dos insumos a cada venda. |
| **Promoções** | Combos, leve-e-pague, preço por quantidade (atacado) e campanhas. |
| **Financeiro** | Lançamentos, a receber, a pagar, pagos e recorrentes, com entradas, saídas, custo (CMV) e lucro por período. |
| **Clientes & fiado** | Cadastro com saldo, limite, histórico e baixa de pagamentos. |
| **Fornecedores & compras** | Fornecedores, notas de entrada, conferência e lista de compras. |
| **Balança** | Cadastro de itens por peso, etiquetas e venda pesada no PDV. |
| **Relatórios** | Faturamento, desempenho, DRE, vendas por período, por forma de pagamento e por canal. |
| **Administração** | Equipe, permissões, cupom/NF, configurações da loja. |

---

## Diferenciais

- **Busca que entende o jeito de falar**: ignora acentos, aceita as palavras em
  qualquer ordem, ordena por relevância, sugere a correção quando você erra a
  digitação e encontra produto pelo código direto no PDV.
- **Funciona sem internet**: banco local (SQLite) com sincronização opcional para a
  nuvem. Sem rede, o caixa continua vendendo e sincroniza depois — reiniciar nunca
  trava a operação.
- **Preço por quantidade**: quanto mais leva, mais barato sai, item a item.
- **Baixa automática de receitas**: cada venda debita exatamente os insumos usados,
  inclusive nas receitas que têm escolhas (copo + dose + complemento).
- **Impressão térmica** de cupom e etiqueta de balança.
- **Tema escuro e claro**, com layout compacto feito para tela cheia no balcão.

---

## Arquitetura

Monorepo gerenciado por **pnpm** — regra de negócio, dados e interface em pastas
separadas:

```
apps/
  caixa/       PDV em Electron (electron-vite)
  painel/      painel do dono (web)
  garcom/      aplicativo do garçom
packages/
  core/        regras de negócio
  db/          camada de dados e banco local
  sync/        sincronização com a nuvem
  impressao/   impressão de cupom e etiqueta
  ui/          componentes de interface
supabase/      funções e schema da nuvem
docs/          projeto, decisões, planos e telas
scripts/       tarefas de automação
```

---

## Como rodar

Requisitos: **Node.js 22.13+** e **pnpm**.

```bash
pnpm install          # instala tudo (workspace)
pnpm test             # roda a suíte de testes
pnpm -r typecheck     # checagem de tipos em todos os pacotes
pnpm --filter caixa dev   # abre o PDV
```

Após clonar, se o binário do Electron não existir:

```bash
pnpm rebuild electron
# ou, dentro de apps/caixa: node node_modules/electron/install.js
```

Para ligar a sincronização com a nuvem, copie `apps/caixa/.env.example` para
`apps/caixa/.env` e preencha as credenciais. **Sem elas o app roda normalmente,
apenas com a sincronização desligada.** Detalhes em
[`apps/caixa/README.md`](apps/caixa/README.md).

### Testes

```
1841 testes em 128 arquivos  ·  vitest
```

---

## Documentação

| Arquivo | Conteúdo |
| :-- | :-- |
| [`docs/PROJETO.md`](docs/PROJETO.md) | Escopo e módulos do sistema |
| [`docs/DECISOES.md`](docs/DECISOES.md) | Decisões técnicas já tomadas |
| [`docs/plans/`](docs/plans) | Planos de implementação, mês a mês |

---

<p align="center">
  <sub>Origem — sistema próprio, feito para o balcão funcionar.</sub>
</p>
