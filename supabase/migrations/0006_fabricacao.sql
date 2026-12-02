-- Fabricação própria (produção em lote): o insumo fabricado pela loja leva a receita e as tarjas. Só acrescenta.
-- Aplicar antes de sincronizar a versão do caixa com fabricação: o envio de insumos manda as duas colunas.
-- A produção em si grava movimentos 'producao' e 'entrada' (movimentos.tipo é texto livre), com
-- referencia = 'producao:<id>:<data de fabricação>'; não muda nada em movimentos.

alter table insumos add column receita jsonb;                          -- {componentes, rendimento}; null = comprado pronto
alter table insumos add column tarjas jsonb not null default '[]'::jsonb; -- 'zero_acucar' | 'zero_gluten' | 'zero_lactose'
