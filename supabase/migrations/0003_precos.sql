-- Preços e promoções: combo e promoção do produto, regras Leve N e config da loja (limite de desconto e atacado).
-- Só acrescenta. Regras e config são cadastros: "última edição vence" pelo mesmo trigger de insumos e produtos.

alter table produtos add column combo jsonb;    -- null = não é combo
alter table produtos add column promocao jsonb; -- null = sem preço promocional

create table regras_leve_n (
  id text not null,
  loja_id text not null,
  dados jsonb not null, -- a regra inteira; id, loja e data valem pelas colunas
  atualizado_em text not null,
  recebido_em timestamptz not null default now(),
  primary key (loja_id, id)
);

create table config_loja (
  loja_id text not null primary key,
  desconto_maximo_percentual integer not null default 0,
  atacado jsonb not null,
  atualizado_em text not null,
  recebido_em timestamptz not null default now()
);

create index idx_regras_leve_n_recebido on regras_leve_n (recebido_em);
create index idx_config_loja_recebido on config_loja (recebido_em);

create trigger regras_leve_n_edicao_mais_nova before insert or update on regras_leve_n
  for each row execute function manter_edicao_mais_nova();
create trigger config_loja_edicao_mais_nova before insert or update on config_loja
  for each row execute function manter_edicao_mais_nova();

alter table regras_leve_n enable row level security;
alter table config_loja enable row level security;

create policy regras_leve_n_select on regras_leve_n for select
  using (loja_id in (select loja_id from membros where user_id = auth.uid()));
create policy regras_leve_n_insert on regras_leve_n for insert
  with check (loja_id in (select loja_id from membros where user_id = auth.uid()));
create policy regras_leve_n_update on regras_leve_n for update
  using (loja_id in (select loja_id from membros where user_id = auth.uid()))
  with check (loja_id in (select loja_id from membros where user_id = auth.uid()));

create policy config_loja_select on config_loja for select
  using (loja_id in (select loja_id from membros where user_id = auth.uid()));
create policy config_loja_insert on config_loja for insert
  with check (loja_id in (select loja_id from membros where user_id = auth.uid()));
create policy config_loja_update on config_loja for update
  using (loja_id in (select loja_id from membros where user_id = auth.uid()))
  with check (loja_id in (select loja_id from membros where user_id = auth.uid()));
