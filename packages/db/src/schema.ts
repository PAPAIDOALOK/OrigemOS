/** v1: schema inicial (mantido igual para bancos já criados). */
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS insumos (
  id TEXT PRIMARY KEY,
  loja_id TEXT NOT NULL,
  nome TEXT NOT NULL,
  unidade TEXT NOT NULL,
  tipo TEXT NOT NULL,
  volume_ml REAL,
  embalagens TEXT NOT NULL,
  estoque_minimo REAL NOT NULL,
  ativo INTEGER NOT NULL,
  atualizado_em TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_insumos_loja ON insumos (loja_id);
CREATE INDEX IF NOT EXISTS idx_insumos_atualizado ON insumos (atualizado_em);

CREATE TABLE IF NOT EXISTS produtos (
  id TEXT PRIMARY KEY,
  loja_id TEXT NOT NULL,
  nome TEXT NOT NULL,
  categoria TEXT NOT NULL,
  preco_centavos INTEGER NOT NULL,
  codigo TEXT,
  faixas_preco TEXT NOT NULL,
  ficha TEXT NOT NULL,
  ativo INTEGER NOT NULL,
  atualizado_em TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_produtos_loja ON produtos (loja_id);
CREATE INDEX IF NOT EXISTS idx_produtos_atualizado ON produtos (atualizado_em);

CREATE TABLE IF NOT EXISTS movimentos (
  id TEXT PRIMARY KEY,
  loja_id TEXT NOT NULL,
  insumo_id TEXT NOT NULL,
  parte TEXT NOT NULL,
  quantidade REAL NOT NULL,
  tipo TEXT NOT NULL,
  custo_unitario_centavos INTEGER,
  referencia TEXT,
  aparelho TEXT NOT NULL,
  criado_em TEXT NOT NULL,
  sincronizado INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_movimentos_loja_insumo ON movimentos (loja_id, insumo_id);
CREATE INDEX IF NOT EXISTS idx_movimentos_referencia ON movimentos (referencia);
CREATE INDEX IF NOT EXISTS idx_movimentos_sincronizado ON movimentos (sincronizado);

CREATE TABLE IF NOT EXISTS sync_estado (
  chave TEXT PRIMARY KEY,
  valor TEXT
);
`;

/**
 * Migrações em ordem; a de índice k leva o banco para a versão k + 1 (PRAGMA user_version).
 * Nunca edite uma migração já publicada: acrescente outra no fim.
 */
export const MIGRACOES: readonly string[] = [
  SCHEMA,
  // v2: custo total exato da entrada (o unitário arredondado perdia insumos em g/ml) e índice do histórico
  `
ALTER TABLE movimentos ADD COLUMN custo_total_centavos INTEGER;
UPDATE movimentos SET custo_total_centavos = CAST(ROUND(custo_unitario_centavos * quantidade) AS INTEGER)
  WHERE tipo = 'entrada' AND custo_unitario_centavos IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_movimentos_loja_criado ON movimentos (loja_id, criado_em);
`,
  // v3: livro de eventos das comandas e do caixa, cadastros (pessoas, mesas, aparelhos, impressoras) e fila de impressão.
  // Só `eventos` vai para a nuvem.
  `
CREATE TABLE eventos (
  id TEXT PRIMARY KEY,
  seq INTEGER NOT NULL, -- ordem de gravação: o que decide a ordem dos eventos (criado_em e id podem empatar)
  loja_id TEXT NOT NULL,
  comanda_id TEXT,
  sessao_id TEXT,
  tipo TEXT NOT NULL,
  dados TEXT NOT NULL,
  pessoa_id TEXT NOT NULL,
  aparelho TEXT NOT NULL,
  criado_em TEXT NOT NULL,
  sincronizado INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_eventos_comanda ON eventos (comanda_id);
CREATE INDEX idx_eventos_sessao ON eventos (sessao_id);
CREATE INDEX idx_eventos_loja_tipo ON eventos (loja_id, tipo);
CREATE INDEX idx_eventos_sincronizado ON eventos (sincronizado);

-- ids de item já usados na loja (lançados ou criados por transferência), mantidos pelo gatilho abaixo:
-- vale também para eventos restaurados da nuvem; serve para recusar id repetido vindo do aparelho
CREATE TABLE itens_usados (
  loja_id TEXT NOT NULL,
  id TEXT NOT NULL,
  PRIMARY KEY (loja_id, id)
);
CREATE TRIGGER eventos_itens_usados AFTER INSERT ON eventos
WHEN NEW.tipo IN ('itens_lancados', 'itens_transferidos')
BEGIN
  INSERT OR IGNORE INTO itens_usados (loja_id, id)
  SELECT NEW.loja_id, COALESCE(json_extract(j.value, '$.novoItemId'), json_extract(j.value, '$.id'))
  FROM json_each(NEW.dados, '$.itens') j;
END;

CREATE TABLE comandos_executados (
  loja_id TEXT NOT NULL,
  id TEXT NOT NULL,
  criado_em TEXT NOT NULL,
  PRIMARY KEY (loja_id, id)
);

CREATE TABLE pessoas (
  id TEXT PRIMARY KEY,
  loja_id TEXT NOT NULL,
  nome TEXT NOT NULL,
  gerente INTEGER NOT NULL,
  ativo INTEGER NOT NULL,
  pin_hash TEXT,
  pin_sal TEXT,
  atualizado_em TEXT NOT NULL
);
CREATE INDEX idx_pessoas_loja ON pessoas (loja_id);

CREATE TABLE mesas (
  id TEXT PRIMARY KEY,
  loja_id TEXT NOT NULL,
  numero INTEGER NOT NULL,
  nome TEXT,
  ativo INTEGER NOT NULL,
  atualizado_em TEXT NOT NULL
);
CREATE INDEX idx_mesas_loja ON mesas (loja_id);

CREATE TABLE aparelhos (
  id TEXT PRIMARY KEY,
  loja_id TEXT NOT NULL,
  nome TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  aprovado INTEGER NOT NULL DEFAULT 0,
  criado_em TEXT NOT NULL
);

CREATE TABLE impressoras (
  id TEXT PRIMARY KEY,
  loja_id TEXT NOT NULL,
  nome TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('rede', 'windows')),
  endereco TEXT NOT NULL,
  largura INTEGER NOT NULL DEFAULT 80 CHECK (largura IN (58, 80)),
  papel TEXT NOT NULL CHECK (papel IN ('cozinha', 'caixa')),
  gaveta INTEGER NOT NULL DEFAULT 0,
  ativo INTEGER NOT NULL DEFAULT 1 -- 0 = removida no caixa (a linha fica: a fila guarda impressora_id)
);

CREATE TABLE categorias_cozinha (
  loja_id TEXT NOT NULL,
  categoria TEXT NOT NULL,
  PRIMARY KEY (loja_id, categoria)
);

-- itens: ids dos itens lançados que a linha imprime (para saber o que já foi impresso);
-- visto: sem impressora, o caixa marcou o pedido como visto na lista;
-- ja_impresso: o pedido já saiu na cozinha (impresso ou visto); nunca volta a 0, nem ao reimprimir
-- tentado_em: instante da última tentativa (linha com erro espera antes de tentar de novo)
CREATE TABLE fila_impressao (
  id TEXT PRIMARY KEY,
  loja_id TEXT NOT NULL,
  impressora_id TEXT,
  papel TEXT NOT NULL CHECK (papel IN ('cozinha', 'caixa')),
  conteudo BLOB NOT NULL,
  itens TEXT NOT NULL DEFAULT '[]',
  estado TEXT NOT NULL DEFAULT 'pendente' CHECK (estado IN ('pendente', 'impresso', 'erro')),
  visto INTEGER NOT NULL DEFAULT 0,
  ja_impresso INTEGER NOT NULL DEFAULT 0,
  tentativas INTEGER NOT NULL DEFAULT 0,
  tentado_em TEXT,
  erro TEXT,
  criado_em TEXT NOT NULL
);
CREATE INDEX idx_fila_estado ON fila_impressao (loja_id, estado);
`,
  // v4: preços e promoções — combo e promoção do produto (JSON; NULL = não tem), regras Leve N (JSON) e config da loja
  // (limite de desconto e horário do atacado). Só acrescenta: os dados da v3 ficam como estão.
  `
ALTER TABLE produtos ADD COLUMN combo TEXT;
ALTER TABLE produtos ADD COLUMN promocao TEXT;

CREATE TABLE regras_leve_n (
  id TEXT PRIMARY KEY,
  loja_id TEXT NOT NULL,
  dados TEXT NOT NULL,
  atualizado_em TEXT NOT NULL,
  sincronizado INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_regras_leve_n_loja ON regras_leve_n (loja_id);
CREATE INDEX idx_regras_leve_n_atualizado ON regras_leve_n (atualizado_em);

CREATE TABLE config_loja (
  loja_id TEXT PRIMARY KEY,
  desconto_maximo_percentual INTEGER NOT NULL DEFAULT 0,
  atacado TEXT NOT NULL DEFAULT '{"modo":"sempre","inicio":"08:00","fim":"17:00","fuso":"America/Sao_Paulo"}',
  atualizado_em TEXT NOT NULL
);
`,
  // v5: cadastro de clientes (endereco em JSON; telefone só dígitos, sem o 55; único entre os não arquivados da loja,
  // conferido no repo: da nuvem pode chegar repetido) e a chave "atacado para todos" da loja (padrão ligado, como era).
  // O fiado fica nos eventos. Só acrescenta: os dados da v4 ficam como estão.
  `
CREATE TABLE clientes (
  id TEXT PRIMARY KEY,
  loja_id TEXT NOT NULL,
  nome TEXT NOT NULL,
  telefone TEXT NOT NULL,
  email TEXT,
  aniversario_dia INTEGER,
  aniversario_mes INTEGER,
  tipo_documento TEXT,
  documento TEXT,
  razao_social TEXT,
  inscricao_estadual TEXT,
  endereco TEXT,
  observacoes TEXT NOT NULL DEFAULT '',
  atacado_liberado INTEGER NOT NULL DEFAULT 0,
  arquivado INTEGER NOT NULL DEFAULT 0,
  anonimizado INTEGER NOT NULL DEFAULT 0,
  atualizado_em TEXT NOT NULL,
  sincronizado INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_clientes_loja_telefone ON clientes (loja_id, telefone);
CREATE INDEX idx_clientes_atualizado ON clientes (atualizado_em);

ALTER TABLE config_loja ADD COLUMN atacado_para_todos INTEGER NOT NULL DEFAULT 1;
`,
  // v6: fornecedores (cnpj só dígitos, único entre os não arquivados da loja, conferido no repo; endereco em JSON) e os
  // códigos que a loja aprende nas notas (EAN ou 'cnpj:cProd' do fornecedor -> insumo). Só acrescenta.
  `
CREATE TABLE fornecedores (
  id TEXT PRIMARY KEY,
  loja_id TEXT NOT NULL,
  nome TEXT NOT NULL,
  cnpj TEXT,
  telefone TEXT NOT NULL DEFAULT '',
  celular TEXT NOT NULL DEFAULT '',
  email TEXT,
  endereco TEXT,
  observacoes TEXT NOT NULL DEFAULT '',
  arquivado INTEGER NOT NULL DEFAULT 0,
  atualizado_em TEXT NOT NULL,
  sincronizado INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_fornecedores_loja_cnpj ON fornecedores (loja_id, cnpj);
CREATE INDEX idx_fornecedores_atualizado ON fornecedores (atualizado_em);

CREATE TABLE codigos_insumo (
  id TEXT PRIMARY KEY,
  loja_id TEXT NOT NULL,
  tipo TEXT NOT NULL,
  codigo TEXT NOT NULL,
  insumo_id TEXT,
  embalagem TEXT,
  atualizado_em TEXT NOT NULL,
  sincronizado INTEGER NOT NULL DEFAULT 0,
  UNIQUE (loja_id, tipo, codigo)
);
CREATE INDEX idx_codigos_insumo_atualizado ON codigos_insumo (atualizado_em);
`,
  // v7: insumo fabricado pela loja — receita (JSON {componentes, rendimento}; NULL = comprado pronto) e tarjas (JSON).
  // A produção grava movimentos 'producao' e 'entrada' (tipo é texto livre, sem coluna nova). Só acrescenta.
  `
ALTER TABLE insumos ADD COLUMN receita TEXT;
ALTER TABLE insumos ADD COLUMN tarjas TEXT NOT NULL DEFAULT '[]';
`,
  // v8: balanças (vender por peso). O produto por quilo fica na ficha (JSON `porQuilo`) e o peso do item no evento:
  // nenhuma coluna nova em produtos. Só acrescenta.
  `
CREATE TABLE balancas (
  id TEXT PRIMARY KEY,
  loja_id TEXT NOT NULL,
  nome TEXT NOT NULL,
  marca TEXT NOT NULL DEFAULT '',
  modelo TEXT NOT NULL DEFAULT '',
  tipo TEXT NOT NULL,
  prefixo TEXT NOT NULL,
  digitos INTEGER NOT NULL,
  ativo INTEGER NOT NULL DEFAULT 1,
  atualizado_em TEXT NOT NULL,
  sincronizado INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_balancas_loja ON balancas (loja_id);
CREATE INDEX idx_balancas_atualizado ON balancas (atualizado_em);
`,
  // v9: pedidos da cozinha. O número e o status ficam nos eventos (`itens_lancados.numeroCozinha`, `pedido_status`); só
  // o caminho por tipo de venda é config da loja (JSON; NULL = o padrão). Só acrescenta.
  `
ALTER TABLE config_loja ADD COLUMN fluxo_pedidos TEXT;
`,
];

export const VERSAO_SCHEMA = MIGRACOES.length;
