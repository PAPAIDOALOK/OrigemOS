# Clientes e fiado — design (29/11/2026)

Primeiro dos módulos que faltam, **quase idêntico ao 360giro** (prints `Desktop/programa origem cardapio/clientes.PNG`,
`loja.360giro.com.br_clientes_novo*.png`; textos das telas sem print vindos do código público estudado com o REA,
`docs/pesquisa/360giro-rea.md`). Muda só: marca Origem, paleta preto/branco/amarelo/vermelho e as decisões abaixo.

## Decisões do dono (29/11)
- **Remover = arquivar**: some da lista e da busca, compras e fiado ficam no histórico, dá para reativar. **Não arquiva
  quem ainda deve** (`Este cliente ainda deve R$ X. Receba antes de arquivar.`).
- **Fiado sem limite** (igual ao 360giro).
- **CEP busca o endereço na internet** (ViaCEP, grátis) quando há conexão; sem internet, preenche à mão. Erros:
  `CEP não encontrado`, `Sem internet: preencha o endereço à mão`.
- **Cobrar no WhatsApp** abre a conversa pronta (`https://wa.me/55<telefone>?text=…`) no navegador/WhatsApp do
  computador; nada é enviado sozinho.

## Telas (programa do caixa, módulo **Clientes** no menu — sai de "Em breve")

### 1. Lista (`/customers` do print)
- Busca larga no topo: `Nome, telefone ou e-mail` (sem acento, por pedaço do nome, telefone só dígitos).
- Abas-pílula: `Todos · N` e `Aniversariantes` (aniversário no mês corrente, ordenado por dia; hoje em destaque).
  Com busca ativa a primeira aba vira `Resultado · N`.
- Cartões: nome, telefone formatado, endereço principal ou `Sem endereço.`, selo **`Deve R$ X`** (vermelho) quando há
  fiado em aberto. Menu "⋯" com `Editar` e `Arquivar`.
- Vazio: `Cadastre seu primeiro cliente no +.`; busca sem resultado: `Nenhum cliente encontrado.`
- Botão redondo amarelo **+** fixo no canto inferior direito → Novo cliente.
- Arquivar pede confirmação: `O cliente "Nome" será arquivado.`

### 2. Novo cliente / Editar cliente (igual ao print)
Seções com título + subtítulo:
- **Quem é** — nome e como falar com a pessoa: `Nome*` (placeholder `Como a pessoa gosta de ser chamada`),
  `Telefone*` com bandeira/+55 (`É por ele que o WhatsApp e o pedido chegam.`), `E-mail` (`opcional`),
  `Aniversário` Dia + Mês (`Para a mensagem de parabéns e a lista de aniversariantes.`).
- **Nota fiscal** — documento para a nota; empresa com CNPJ e inscrição estadual: alternador `Pessoa física` /
  `Empresa`; PF → `CPF` (`só os números`); Empresa → `CNPJ`, `Inscrição estadual`, `Razão social`. CPF/CNPJ com dígito
  verificador conferido (`CPF inválido`, `CNPJ inválido`); vazio é permitido.
- **Endereço** — para entregar; pode deixar em branco: `CEP` (`Digite o CEP e o resto vem sozinho.`), `Número`, `Rua`,
  `Complemento` (`Apartamento, bloco, casa dos fundos, sala.`), `Bairro`, `Cidade`, `UF`, `Ponto de referência`
  (`O que o entregador procura: portão, cor da casa, esquina.`).
- **Observações** — o que vale lembrar sobre a pessoa (placeholder do print).
- Rodapé: dicas `Tab próximo campo` · `Ctrl+Enter salvar`; botões `Cancelar` e `Cadastrar` (edição: `Salvar alterações`).
- Erros: `Nome é obrigatório`, `Telefone é obrigatório`, `Telefone inválido` (10–11 dígitos), `Já existe um cliente com
  esse telefone` (mostra o nome e oferece abrir).

### 3. Perfil do cliente (rota `customers/:id` do 360giro)
- Cabeçalho: nome, telefone, aniversário, `Editar`, menu `Mais ações` (Arquivar, `Exportar dados (LGPD)`,
  `Anonimizar (LGPD)`).
- Números: `Total gasto`, `Ticket médio`, `Última compra` (data), `Compra a cada N dias` (média dos intervalos; some com
  menos de 2 compras).
- **Fiado**: `Em aberto R$ X` (ou `Em dia`), `Já pago R$ Y`; botões `Receber`, `Cobrar no WhatsApp`, `Comprovante da
  dívida` (imprime na impressora do caixa: cliente, cada compra a prazo com data e valor, recebimentos, saldo).
- `Histórico de compras`: vendas vinculadas (data, comanda/balcão, valor, forma; `A prazo` marcado); tocar abre os itens
  (`Toque na venda para ver os itens e o histórico.`). Vazio: `Nenhuma compra registrada ainda.`
- `Top produtos` (5 mais comprados em quantidade) e `Item favorito`.
- **Atacado**: chave `Atacado liberado para este cliente` (`Vale no caixa quando o cliente é vinculado à venda, no
  horário do atacado.`). Regra: as faixas de atacado valem quando a comanda tem **cliente liberado** **ou** a loja deixa
  ligado **"Atacado para todos"** (em Equipe e loja; **padrão ligado**, para não mudar o comportamento de hoje). Sempre
  dentro do horário do atacado. *No 360giro o atacado por cliente aparece no perfil; a chave "para todos" é nossa, para
  quem não quer atacado só para clientes cadastrados.*
- LGPD: exportar gera um JSON com cadastro, compras e fiado; anonimizar troca nome/telefone/e-mail/documento/endereço por
  `Cliente anonimizado`, mantém valores (livros intactos); exige PIN de gerente; não anonimiza quem deve.

### 4. Fiado no caixa — "Para quem fica a conta?"
Forma de pagamento **Fiado** passa a ser aceita no caixa (hoje existe no tipo, recusada). Ao escolher Fiado abre a janela
`Vincular cliente à compra` / `Para quem fica a conta?` com três abas:
- **Cliente** — busca `Buscar por nome, telefone, CPF/CNPJ ou e-mail`, lista, `Cadastrar novo cliente` (formulário curto:
  nome, telefone, CPF opcional; `Salvar e selecionar`; `Após salvar, o cliente é vinculado à venda a prazo.`).
- **Equipe** — `Buscar na equipe` (pessoas ativas): consumo de funcionário fica na ficha dele (vira desconto no
  fechamento da folha no Financeiro).
- **Consumo da loja** — `Não é de ninguém: a loja usa. Pede a senha do administrador.` (PIN de gerente); não gera dívida,
  vira custo no Financeiro.
- Só o caixa (não o celular) lança fiado; fiado é sempre o valor restante ou parte dele, com motivo opcional.

### 5. Receber fiado
No perfil, `Receber` abre: valor (padrão = em aberto; pode ser parcial), forma (dinheiro/pix/débito/crédito), observação.
Exige caixa aberto; entra no resumo da sessão como **recebimento de fiado** por forma (dinheiro vai para a gaveta).
Abate as compras mais antigas primeiro (para o comprovante). Estorno de recebimento só com PIN de gerente e motivo.

## Dados
- Tabela `clientes` (cadastro, sincroniza "última edição vence"): id, loja_id, nome, telefone (só dígitos, único por loja
  entre ativos), email, aniversario_dia, aniversario_mes, tipo_documento ('cpf'|'cnpj'|null), documento, razao_social,
  inscricao_estadual, endereco JSON {cep, rua, numero, complemento, bairro, cidade, uf, referencia}, observacoes,
  atacado_liberado, arquivado, anonimizado, atualizado_em.
- **Fiado é evento** (livro, nunca editado): o pagamento `forma: 'fiado'` ganha `devedor: { tipo: 'cliente' | 'equipe' |
  'loja'; id: string | null }`; recebimento é evento de caixa novo `fiado_recebido { recebimentoId, clienteId|pessoaId,
  valorCentavos, forma, observacao }` e `fiado_recebimento_estornado`. Saldo do cliente = Σ fiado lançado − Σ recebido
  (+ estornos).
- Comanda ganha `clienteId` opcional (vincular cliente à comanda/balcão, para histórico e atacado liberado), comando
  `vincular_cliente`.
- Migração SQLite **v5 no fim** e Supabase `0004_clientes.sql`.

## Fora deste módulo
Mensagem automática de aniversário e cobrança automática (módulo Chat), fiado no celular do garçom, folha de
funcionário (Financeiro).
