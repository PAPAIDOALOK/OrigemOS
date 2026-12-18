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
  <img src="https://img.shields.io/badge/testes-2738-2ea44f?style=flat-square" alt="2738 testes">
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

## Baixar e instalar

O caixa roda no **Windows**, no **Mac** e no **Linux**. Abra a página de versões, **https://github.com/PAPAIDOALOK/OrigemOS/releases**, e baixe o arquivo do seu computador na versão mais nova:

| Computador | Arquivo |
|---|---|
| Windows 10 e 11 | `Origem-Setup-<versão>.exe` |
| Mac com Apple Silicon (M1 a M4) | `Origem-<versão>-mac-arm64.dmg` |
| Mac com Intel | `Origem-<versão>-mac-x64.dmg` |
| Linux (qualquer distribuição) | `Origem-<versão>-linux-x86_64.AppImage` |
| Ubuntu, Debian, Mint | `Origem-<versão>-linux-amd64.deb` |

- **Windows:** dois cliques. Na primeira vez pode aparecer **"O Windows protegeu o computador"** (o instalador ainda não tem certificado): clique em **Mais informações › Executar assim mesmo**.
- **Mac:** abra o `.dmg` e arraste o Origem para **Aplicativos**. Na primeira vez, botão direito no Origem › **Abrir** (no macOS 15 ou mais novo: **Ajustes do Sistema › Privacidade e Segurança › Abrir Mesmo Assim**).
- **Linux:** marque o `.AppImage` como executável e dê dois cliques, ou instale o `.deb`.

O Origem é gratuito: não pede código, plano nem pagamento. No Windows e no Linux ele se atualiza sozinho; no Mac, avisa quando sai versão nova e o botão **Baixar** abre esta página.

Os dados da loja ficam na pasta de dados (`%APPDATA%\caixa` no Windows, `~/Library/Application Support/caixa` no Mac, `~/.config/caixa` no Linux) e nunca são apagados ao atualizar ou desinstalar. Passo a passo, impressoras e problemas comuns em [`docs/guia-instalador.md`](docs/guia-instalador.md).

## Publicar uma versão nova

É só aumentar a versão e enviar para a `main`:

1. Em `apps/caixa/package.json`, aumente `"version"` (ex.: de `0.4.0` para `0.4.1`).
2. Envie para a `main` (commit e push, ou peça ao Claude).

O GitHub percebe a versão nova (aba **Actions**, trabalho **Instalador**), roda os testes no Windows, no Mac e no Linux, monta os instaladores dos três e publica tudo numa só Release com a tag `v<versão>`. Em uns 15 a 25 minutos os caixas instalados começam a achar a versão nova. Versão que já está nas Releases não é publicada de novo. Passo a passo completo em [`docs/guia-instalador.md`](docs/guia-instalador.md). A cada envio para a `main` e a cada pull request, o trabalho **Testes** também roda o typecheck e os testes nos três sistemas.

## Novidades da próxima versão

- **Windows, Mac e Linux**: o caixa ganhou instaladores para Mac (Apple Silicon e Intel) e Linux (AppImage e .deb), montados e publicados pelo GitHub junto com o do Windows. A impressora instalada no computador imprime pelo CUPS no Mac e no Linux.

## Novidades da versão 0.4 (dezembro de 2026)

- **Instalador do Windows**: `pnpm caixa:instalador` gera o `Origem-Setup-0.4.0.exe`, que instala com dois cliques e cria o atalho Origem.
- **Gratuito e de código aberto**: o Origem não tem planos, ativação nem cobrança. O código é livre (licença MIT, em [`LICENSE`](LICENSE)) e o instalador fica nas Releases do GitHub.
- **Atualização automática**: o caixa baixa as versões novas sozinho e instala quando fecha; a versão aparece no pé do menu. Guia em [`docs/guia-instalador.md`](docs/guia-instalador.md).

Detalhes em [`CHANGELOG.md`](CHANGELOG.md).

## Novidades da versão 0.3 (dezembro de 2026)

- **Do catálogo Origem**:
  - 1.060 produtos prontos para cadastrar (cervejas, refrigerantes, energéticos, águas, sucos, cigarros, chocolates, biscoitos e salgadinhos), 995 deles com foto, funcionando sem internet;
  - você toca no produto e só diz quanto pagou, por quanto vende e quantos entraram;
  - o código de barras é conferido e nunca toma o lugar do código de outro produto;
  - fotos e dados do [Open Food Facts](https://openfoodfacts.org).
- **Caixa**: a leitura de códigos UPC-A de 12 dígitos agora reconhece o mesmo produto cadastrado com 13 dígitos (Monster, Red Bull).

Detalhes em [`CHANGELOG.md`](CHANGELOG.md).

## Novidades da versão 0.2 (dezembro de 2026)

Tudo o que entrou desde a versão anterior no GitHub, que tinha 1841 testes. Agora são 2609. Detalhes em [`CHANGELOG.md`](CHANGELOG.md).

- **Loja online na internet**:
  - o cardápio fica num site grátis (Cloudflare Pages) e os pedidos numa nuvem grátis (Supabase), funcionando mesmo com o caixa desligado;
  - o cliente escolhe **Retirar na loja** ou **Receber em casa**, informa o endereço pelo CEP (a taxa é calculada pela distância) e paga na entrega;
  - o pedido vira uma comanda de **Entrega** ou **Retirada**, vai para a cozinha e sai com a via do entregador;
  - a aba Loja online mostra visitas, pedidos, faturamento, conversão e de onde vieram os clientes.
- **Minha loja**:
  - QR no balcão e em cada mesa pelo Wi-Fi da loja, com o cardápio no celular e o pedido indo direto para a conta;
  - Categorias, Galeria de fotos, Pedido mínimo e Taxa e área de entrega com mapa.
- **Temas e paletas**:
  - Administração em abas;
  - paletas Origem e Bandana Azul, mais uma cor personalizada com contraste garantido;
  - logos claro e escuro, logo impresso no cupom e tela de entrada;
  - o tema vale no caixa, no garçom, no painel e no cardápio.
- **Relatórios**:
  - 13 abas mais a DRE, com período por calendário e exportação em CSV e PDF;
  - taxas da maquininha.
- **Pedidos & Delivery**: tipos Entrega e Retirada, com etiqueta Online, e forma de pagamento prevista já marcada no PDV.

---

## Telas

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/telas/loja-online-aba.png" alt="Aba Loja online com QR, link e desempenho"><br>
      <sub><b>Loja online</b> — link e QR, conexão com a nuvem e desempenho real</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/telas/loja-online-site-finalizar.png" alt="Site do cliente: finalizar pedido" width="260"><br>
      <sub><b>Site do cliente</b> — entrega ou retirada, CEP e pagamento na entrega</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/telas/temas-paletas-bandana.png" alt="Temas: paleta Bandana Azul"><br>
      <sub><b>Temas</b> — paletas, cor personalizada e logos</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/telas/minha-loja-balcao.png" alt="Minha loja: QR do balcão"><br>
      <sub><b>Minha loja</b> — QR do balcão e das mesas, cardápio no celular</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/telas/catalogo-pagina.png" alt="Do catálogo Origem"><br>
      <sub><b>Do catálogo Origem</b> — produtos prontos com foto, por setor e categoria</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/telas/catalogo-janela.png" alt="Janela do produto do catálogo"><br>
      <sub><b>Cadastrar na loja</b> — unidade ou pacote, com o código conferido</sub>
    </td>
  </tr>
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
| **Estoque** | Produtos, insumos, fabricação própria, balança, contagem, métricas, CMV e histórico de movimentação, com o **Do catálogo Origem** (1.060 produtos com foto prontos para cadastrar). |
| **Ficha técnica** | Receita por produto e baixa automática dos insumos a cada venda. |
| **Promoções** | Combos, leve-e-pague, preço por quantidade (atacado) e campanhas. |
| **Financeiro** | Lançamentos, a receber, a pagar, pagos e recorrentes, com entradas, saídas, custo (CMV) e lucro por período. |
| **Clientes & fiado** | Cadastro com saldo, limite, histórico e baixa de pagamentos. |
| **Fornecedores & compras** | Fornecedores, notas de entrada, conferência e lista de compras. |
| **Balança** | Cadastro de itens por peso, etiquetas e venda pesada no PDV. |
| **Relatórios** | 13 abas e DRE: vendas, produtos, formas de pagamento, fluxo de caixa, operadores, mesas, custos, descontos, taxas, estoque parado e por canal (balcão ou loja online), com CSV e PDF. |
| **Minha loja** | QR do balcão e das mesas, cardápio no celular, categorias, galeria, pedido mínimo e taxa e área de entrega. |
| **Loja online** | Site do cliente na internet (Cloudflare + Supabase), pedidos de entrega e retirada, via do entregador e desempenho online. |
| **Administração** | Equipe, permissões, cupom/NF, configurações da loja e Temas (paletas, logos, tela de entrada). |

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
  cardapio/    cardápio do cliente (QR no Wi-Fi da loja e site da loja online)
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
pnpm caixa:instalador     # gera o instalador do sistema em que roda (.exe, .dmg ou .AppImage/.deb)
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
2758 testes em 189 arquivos  ·  vitest
```

---

## Documentação

| Arquivo | Conteúdo |
| :-- | :-- |
| [`docs/PROJETO.md`](docs/PROJETO.md) | Escopo e módulos do sistema |
| [`docs/DECISOES.md`](docs/DECISOES.md) | Decisões técnicas já tomadas |
| [`docs/plans/`](docs/plans) | Planos de implementação, mês a mês |
| [`docs/guia-loja-online.md`](docs/guia-loja-online.md) | Passo a passo para pôr a loja online no ar |
| [`docs/guia-instalador.md`](docs/guia-instalador.md) | Gerar o instalador, instalar numa loja e publicar versões novas |
| [`CHANGELOG.md`](CHANGELOG.md) | Novidades de cada versão |
| [`docs/ATRIBUICOES.md`](docs/ATRIBUICOES.md) | Créditos e licenças (Open Food Facts) |

---

<p align="center">
  <sub>Origem — sistema próprio, feito para o balcão funcionar.</sub>
</p>

---

## Licença

O Origem é gratuito e de código aberto, sob a licença MIT: use, copie, modifique e distribua à vontade. Veja [`LICENSE`](LICENSE).
