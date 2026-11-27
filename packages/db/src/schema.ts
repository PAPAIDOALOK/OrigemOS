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
];

export const VERSAO_SCHEMA = MIGRACOES.length;
