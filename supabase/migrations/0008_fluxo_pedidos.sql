-- Pedidos da cozinha: o caminho de status por tipo de venda (Mesa, Comanda, Balcão) é config da loja, jsonb
-- {"mesa":{"preparo":true,"entrega":true},"comanda":{...},"balcao":{...}}; null = nunca salvo (vale o padrão).
-- O número do pedido e o status ficam nos eventos (`itens_lancados.numeroPedido`, `pedido_status`, jsonb livre):
-- a tabela eventos não muda. Só acrescenta. Aplicar antes de sincronizar um caixa com a v9 que já salvou o caminho.

alter table config_loja add column if not exists fluxo_pedidos jsonb;
