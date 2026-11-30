# Fornecedores e compras — design (30/11/2026)

Segundo dos módulos que faltam, **quase idêntico ao 360giro**. Os prints usados como modelo estão em `Desktop/programa origem cardapio/`:
- `loja.360giro.com.br_suppliers*.png`: o "Novo fornecedor";
- `loja.360giro.com.br_inventory_compras-sem-nota_nova.png`;
- `loja.360giro.com.br_inventory_notas.png`: o "Lançar nota".

Os prints `nota-fiscal*` são da **emissão** de cupom fiscal (NFC-e), que é outro módulo e não entra aqui. Como no módulo de Clientes, muda só a marca Origem, a paleta preto/branco/amarelo/vermelho e as decisões abaixo.

## Por quê
O dono quer saber de quem compra, quanto paga e quanto ainda deve a cada fornecedor. Também quer dar entrada no estoque de uma compra inteira de uma vez, bipando ou pela nota do fornecedor. Hoje a tela Entrada lança **um insumo por vez**, sem fornecedor e sem pagamento.

## Decisões do dono (30/11)
- **Escopo:**
  - cadastro de fornecedores;
  - compras sem nota;
  - **lançar nota pelo XML (NF-e)**;
  - contas a pagar por fornecedor.
- **Leitura da nota:**
  - **agora entra só o XML**, que é lido dentro do caixa, sem internet e sem custo;
  - **foto e PDF depois**, lidos por IA, quando o dono tiver uma chave de serviço (a mesma do catálogo de fotos);
  - a tela já nasce com o lugar para isso, mostrando a mensagem `Foto e PDF: em breve. Por enquanto, envie o XML.`

## Decisões minhas, que o dono aprovou junto com o desenho
- A aba **Entrada** do Estoque vira **Compras**: histórico mais os botões `Lançar nota` e `Compra sem nota`. A entrada de um item só passa a ser uma compra sem nota de uma linha.
- **Ligação item da nota → insumo aprendida:**
  - na primeira vez o dono liga a linha a um insumo e a uma embalagem, à mão;
  - o sistema guarda essa ligação pelo **código de barras** (`cEAN`, quando válido) e pelo **código do produto no fornecedor** (CNPJ + `cProd`);
  - nas próximas vezes a ligação vem pronta.
- A mesma ligação pelo código de barras serve para **bipar** na compra sem nota.
- **Nota repetida:** o sistema recusa nota já lançada, conferindo pela chave de acesso de 44 dígitos. A mensagem é `Esta nota já foi lançada em dd/mm/aa.`
- **Fornecedor da nota:** é cadastrado sozinho a partir do emitente da nota (CNPJ, razão social, nome fantasia, endereço, telefone) quando ainda não existe um fornecedor com esse CNPJ. Se já existe, o cadastro não é alterado.
- **Pagamento:**
  - **Pago:** guarda a forma (`Dinheiro`, `Pix`, `Débito`, `Crédito`, `Boleto`, `Cheque`, `Transferência`) e a data.
  - **A prazo:** uma ou mais parcelas, cada uma com vencimento e valor.
  - **Parcelas que vêm na nota:** o XML traz a seção de cobrança (`cobr/dup`), e cada duplicata dela já vira uma parcela.
  - **Dinheiro do caixa:** é uma forma extra, que só aparece se o caixa estiver aberto. Ela lança sozinha uma **sangria** com o motivo `Compra – <fornecedor>`. As outras formas não mexem no caixa.
- **Pagar uma parcela:** fica no perfil do fornecedor, com valor (pode ser parcial), forma e data. A forma "Dinheiro do caixa" também gera a sangria. Estornar um pagamento exige PIN de gerente e um motivo.
- **Custo:**
  - a compra atualiza o custo dos insumos pela regra que já existe nas entradas;
  - o **preço de venda não muda**;
  - o custo de cada linha é o valor dela na nota.
- **Quem pode fazer o quê:**
  - para lançar compra ou pagar parcela, precisa de alguém logado com PIN, como em Clientes;
  - para **estornar uma compra**, precisa de PIN de gerente e de um motivo. O estorno tira do estoque o que entrou e cancela as parcelas em aberto.
  - Uma compra com parcela já paga não pode ser estornada; a mensagem é `Estorne os pagamentos antes.`
- **Fornecedor com conta em aberto:** não pode ser arquivado. A mensagem é `Este fornecedor tem R$ X a pagar. Pague antes de arquivar.`
- **Financeiro, depois:** vai juntar todas as contas a pagar numa tela só, com a lista "vencendo". Neste módulo elas aparecem só no perfil de cada fornecedor e no selo da lista.

## Telas

### 1. Fornecedores (módulo próprio no menu, sai de "Em breve")
**Lista:**
- busca `Nome, CNPJ ou e-mail`;
- cartões com nome, CNPJ formatado, telefone e cidade;
- selo vermelho **`A pagar R$ X`** quando há parcela em aberto, e selo `Vencida` quando alguma parcela já passou do vencimento;
- menu "⋯" com `Editar` e `Arquivar`;
- abas-pílula `Todos · N` e `Arquivados`, esta com o botão Reativar, igual a Clientes;
- botão redondo amarelo **+**.
- Textos de lista vazia: `Cadastre seu primeiro fornecedor no +.`, e `Nenhum fornecedor encontrado.` quando a busca não acha nada.

**Novo fornecedor** (janela igual ao print):
- campos:
  - `Nome / Razão social`;
  - `CNPJ` (máscara `00.000.000/0000-00`, dígito verificador conferido quando preenchido);
  - `Telefone` e `Celular / WhatsApp`, os dois com bandeira e +55;
  - `E-mail` (placeholder `contato@fornecedor.com`);
- o aviso `Só o nome é obrigatório. O endereço é opcional e pode ser preenchido depois: digite o CEP e ele vem sozinho.`;
- endereço: `CEP`, `Número`, `Rua`, `Complemento`, `Bairro`, `Cidade`, `UF` (Rua e Bairro com o placeholder `preenche pelo CEP`), com a mesma busca de CEP de Clientes;
- `Observações` (placeholder `Condições, prazos, contato preferencial...`).
- Erros:
  - `Nome é obrigatório`;
  - `CNPJ inválido`;
  - `Já existe um fornecedor com esse CNPJ`, que mostra o nome e oferece abrir o cadastro.
- Editar usa a mesma janela, com o título `Editar fornecedor`.

**Perfil do fornecedor** (sem print, segue o estilo do perfil do cliente):
- **Cabeçalho:** nome, CNPJ, telefones, botão `WhatsApp` (abre a conversa, como em Clientes), `Editar` e `Mais ações`, que tem `Arquivar`.
- **Números:** `Total comprado`, `Compras`, `Última compra`.
- **A pagar:**
  - cada parcela em aberto aparece com vencimento, valor, compra de origem e o selo `Vencida`;
  - cada uma tem o botão `Pagar`;
  - no fim fica o total em aberto, ou `Nada a pagar`;
  - as parcelas pagas ficam recolhidas, com a opção de estornar.
- **Histórico de compras:** data, nº da nota ou do pedido, nº de itens, valor e situação (`Paga`, `A prazo`, `Estornada`). Tocar numa compra abre os itens.
- **Produtos que compra dele:** insumo, último custo por unidade e data.

### 2. Estoque › Compras
- **Topo:** os botões `Lançar nota` e `Compra sem nota`.
- **Histórico:**
  - uma linha por compra, com data, fornecedor (ou `Sem fornecedor`), `NF 1234` ou `Pedido 55`, itens, total e situação;
  - tocar abre os detalhes, com o botão `Estornar compra` para gerente;
  - histórico vazio mostra `As compras e notas que você lançar aparecem aqui, com o fornecedor, os produtos e o que entrou no estoque.`

**Compra sem nota** (igual ao print):
- **Cabeçalho:**
  - título `Nova compra sem nota`, subtítulo `Dá entrada no estoque dos produtos que você já tem.`;
  - campo Fornecedor (lista com `Sem fornecedor`) e botão `+ Novo fornecedor`, que abre a mesma janela;
  - `Nº do pedido` (`Opcional`) e `Data de entrada`, que vem com a data de hoje.
- **Produtos:**
  - busca `Bipe o produto ou pesquise pelo nome`;
  - bipar um código conhecido adiciona a linha com a embalagem ligada a ele;
  - bipar um código desconhecido pergunta qual insumo é, e lembra a resposta;
  - cada linha tem insumo, embalagem, quantidade e custo total da linha, além do custo unitário calculado, como na Entrada de hoje.
- **Envio de arquivo:** o botão `Enviar foto ou arquivo` aparece desligado, com o aviso de "em breve".
- **Pagamento:**
  - a escolha `Pago` / `A prazo`;
  - Pago: os botões de forma e `Pago em`;
  - A prazo: lista de parcelas, que começa com uma parcela vencendo em 30 dias, com o botão `+ Parcela`; a soma das parcelas tem que bater com o total;
  - texto: `A compra entra como paga no Financeiro, em Compras de estoque.` (no caso A prazo, `…como conta a pagar…`).
- **Rodapé:** `N produtos · N unidades`, o total, o aviso `Bipe ou pesquise os produtos da compra.` quando não há linhas, e o botão `Lançar a compra`.

**Lançar nota** (igual ao print `inventory_notas`):
- **Cartão `Enviar a nota`:** o texto do print, adaptado para `O XML da nota do fornecedor. O sistema lê os produtos, você confere e lança. O arquivo não fica guardado.`, e o botão `Enviar a nota`, que abre o seletor de arquivo `.xml`.
- **Conferência:**
  - no topo ficam o fornecedor (novo ou existente), o nº e a série da nota, a data de emissão e o total da nota;
  - cada linha mostra a descrição, o código e a quantidade da nota com a unidade comercial, o valor, e o insumo e a embalagem ligados;
  - linhas não ligadas ficam marcadas `Escolha o insumo`;
  - cada linha pode ser ligada a um insumo existente, a um **insumo novo** (abre o cadastro curto de insumo) ou a `Não entra no estoque` (por exemplo frete ou sacola); esta última opção também é lembrada.
  - A quantidade que entra no estoque é a quantidade da nota vezes o fator da embalagem ligada.
- **Pagamento:** o mesmo bloco da compra sem nota, já preenchido com as duplicatas da nota.
- **Lançar:** `Lançar a nota` só fica ativo quando todas as linhas estão resolvidas.
- **Erros:**
  - `Este arquivo não é uma NF-e` (XML inválido ou de outro tipo);
  - `Esta nota já foi lançada em dd/mm/aa.`;
  - `Esta nota é de outra loja (CNPJ do destinatário diferente)`: é só um aviso, porque a loja pode não ter CNPJ cadastrado, e deixa seguir.

## Dados
- **`fornecedores`** (cadastro, sincroniza com "última edição vence", como `clientes`):
  - campos: `id`, `loja_id`, `nome`, `cnpj` (só dígitos, único por loja entre os não arquivados), `telefone`, `celular`, `email`, `endereco` (JSON `{cep, rua, numero, complemento, bairro, cidade, uf}`), `observacoes`, `arquivado`, `atualizado_em`.
- **`codigos_insumo`** (ligação aprendida, cadastro sincronizado):
  - campos: `id`, `loja_id`, `tipo` (`'ean'` | `'fornecedor'`), `codigo` (o EAN, ou `cnpj:cProd`), `insumo_id` (pode ser nulo quando é `Não entra no estoque`), `embalagem` (nome, ou nulo para a unidade principal), `atualizado_em`;
  - é único por (loja, tipo, codigo).
- **Compras como livro** (nunca editadas, só estornadas):
  - cada compra é um registro imutável, com `id`, `loja_id`, `fornecedor_id`, `numero_pedido`, `nota` (`{chave, numero, serie, emitidaEm}` ou nulo), `data_entrada`, `itens` e `total_centavos`;
  - cada item tem `{insumoId, embalagem, quantidade, custoTotalCentavos, descricaoNota, codigoNota}`;
  - também guarda `criado_por` e `criado_em`;
  - cada item gera um `movimento` de `entrada` com `referencia = compra:<id>`;
  - o estorno gera movimentos contrários e um registro de estorno (motivo, gerente).
- **Parcelas e pagamentos como livro:**
  - uma parcela tem `{compraId, numero, vencimento, valorCentavos}`;
  - um pagamento tem `{pagamentoId, parcelaId, valorCentavos, forma, pagoEm, sangria: bool}`;
  - existe o estorno do pagamento;
  - compra marcada Pago = uma parcela já com o pagamento integral;
  - o saldo da parcela é o valor menos os pagamentos não estornados.
- **Ligação com o caixa:** "Dinheiro do caixa" gera um evento `sangria` na sessão aberta, ligado ao pagamento, e o estorno do pagamento gera um `suprimento` que desfaz a sangria.
- **Migrações:** SQLite com **v6 no fim** (só acrescenta) e Supabase `0005_fornecedores.sql`, que tem que ser aplicada antes de sincronizar esta versão, como a 0004.

## Respostas à revisão do construtor (minhas decisões, 30/11)
1. **Custo de cada linha da nota:**
   - a fórmula é `vProd − vDesc + vFrete + vSeg + vOutro + vIPI + vICMSST`, ou seja, o custo real de cada linha;
   - o que vem só no total da nota (frete, desconto etc.) é **rateado proporcionalmente ao `vProd`**, e o arredondamento fica na última linha;
   - assim a soma das linhas é igual ao `vNF`, e as parcelas são conferidas contra o `vNF`;
   - linhas marcadas `Não entra no estoque` continuam somando no total da compra e no que se deve ao fornecedor, mas não geram movimento.
2. **Estorno da compra:**
   - gera movimentos `entrada` **negativos**, com `custoTotalCentavos` negativo e a mesma `referencia`;
   - assim o custo médio volta exatamente ao de antes, sem precisar de um tipo novo de movimento nem mudar a nuvem;
   - se o estoque ficar negativo, o estorno é aceito com o aviso `estoque_negativo` que já existe, porque a mercadoria pode já ter sido vendida.
3. **Entradas antigas:** não são convertidas em compras. Continuam na Posição e no histórico de movimentos, e o histórico de Compras começa a partir desta versão.
4. **"Nota de outra loja":** sai deste módulo, porque a loja ainda não tem o CNPJ cadastrado. Volta em Minha loja.
5. **Datas:**
   - o movimento de estoque usa o **momento do lançamento**, que é a regra de hoje e não mexe em contagens passadas;
   - a compra guarda a `Data de entrada` e a data de emissão da nota, que são as mostradas nas telas.
6. **Só o caixa lança compras e paga fornecedores:**
   - celular e painel não fazem isso, igual ao fiado;
   - é um aparelho só, então não há pagamento em dobro;
   - a sincronização é cópia para a nuvem;
   - o estorno e o pagamento usam chave de idempotência (`comandos_executados`), como no fiado;
   - "Dinheiro do caixa" exige caixa aberto naquele momento e grava a sangria na sessão aberta.

## Fora deste módulo
- leitura de foto e PDF por IA (depois, com a chave);
- download da nota pela chave na SEFAZ (precisa de certificado e serviço pago);
- tela geral de contas a pagar e DRE (Financeiro);
- devolução ao fornecedor, lotes e validade;
- pedido de compra ao fornecedor.

## Fica para quem vai construir
- **Como ler o XML:** fica a critério de quem constrói, desde que seja local e com testes usando um XML real de exemplo (anonimizado). Pode ser no processo principal (`main`) com uma biblioteca pequena, ou no `core` com um leitor puro.
- **Onde ficam as tabelas** dos livros de compra e pagamento: tabelas próprias ou a tabela `eventos`.
- **Divisão do código** entre `core`, `db` e `apps/caixa`, seguindo o padrão de Clientes.
