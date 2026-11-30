-- Fornecedores e compras: cadastro de fornecedores e os códigos (EAN / código do fornecedor) que o caixa aprendeu
-- para ligar linhas de nota a insumos. Só acrescenta. Ambos são cadastros: "última edição vence" pelo mesmo trigger
-- dos outros. As compras em si não têm tabela: vivem nos eventos da loja (compra_lancada etc., tabela `eventos`
-- aceita qualquer tipo), que já sobem.

create table fornecedores (
  id text not null,
  loja_id text not null,
  nome text not null,
  cnpj text,                          -- 14 dígitos, sem pontuação; null = sem CNPJ
  telefone text not null default '',  -- só dígitos, sem o 55
  celular text not null default '',
  email text,
  endereco jsonb,                     -- null = sem endereço
  observacoes text not null default '',
  arquivado boolean not null default false,
  atualizado_em text not null,
  recebido_em timestamptz not null default now(),
  primary key (loja_id, id)
);

create index idx_fornecedores_recebido on fornecedores (recebido_em);

create trigger fornecedores_edicao_mais_nova before insert or update on fornecedores
  for each row execute function manter_edicao_mais_nova();

create table codigos_insumo (
  id text not null,
  loja_id text not null,
  tipo text not null check (tipo in ('ean', 'fornecedor')),
  codigo text not null,               -- o EAN, ou 'cnpj:cProd' do fornecedor
  insumo_id text,
  embalagem text,
  atualizado_em text not null,
  recebido_em timestamptz not null default now(),
  primary key (loja_id, id),
  unique (loja_id, tipo, codigo)
);

create index idx_codigos_insumo_recebido on codigos_insumo (recebido_em);

-- O mesmo código aprendido offline em dois aparelhos nasce com ids diferentes. O caixa envia com
-- `on conflict (loja_id, tipo, codigo)`: a linha da nuvem é a mesma e o envio não falha. Este trigger faz o id da
-- nuvem ficar (o caixa guarda o id dele e casa pela chave ao receber), e o de edição mais nova decide o resto.
-- Os nomes ordenam o id estável antes: triggers do mesmo evento rodam em ordem alfabética.
create function manter_id_do_codigo() returns trigger language plpgsql as $$
begin
  new.id := old.id;
  return new;
end;
$$;

create trigger codigos_insumo_1_id_estavel before update on codigos_insumo
  for each row execute function manter_id_do_codigo();
create trigger codigos_insumo_2_edicao_mais_nova before insert or update on codigos_insumo
  for each row execute function manter_edicao_mais_nova();

alter table fornecedores enable row level security;
alter table codigos_insumo enable row level security;

create policy fornecedores_select on fornecedores for select
  using (loja_id in (select loja_id from membros where user_id = auth.uid()));
create policy fornecedores_insert on fornecedores for insert
  with check (loja_id in (select loja_id from membros where user_id = auth.uid()));
create policy fornecedores_update on fornecedores for update
  using (loja_id in (select loja_id from membros where user_id = auth.uid()))
  with check (loja_id in (select loja_id from membros where user_id = auth.uid()));

create policy codigos_insumo_select on codigos_insumo for select
  using (loja_id in (select loja_id from membros where user_id = auth.uid()));
create policy codigos_insumo_insert on codigos_insumo for insert
  with check (loja_id in (select loja_id from membros where user_id = auth.uid()));
create policy codigos_insumo_update on codigos_insumo for update
  using (loja_id in (select loja_id from membros where user_id = auth.uid()))
  with check (loja_id in (select loja_id from membros where user_id = auth.uid()));
