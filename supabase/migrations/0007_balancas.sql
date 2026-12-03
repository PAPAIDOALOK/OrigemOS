-- Balanças (vender por peso): o cadastro das balanças da loja. Só acrescenta. É um cadastro como os fornecedores:
-- "última edição vence" pelo mesmo trigger. O produto por quilo fica na ficha (jsonb `ficha.porQuilo`) e o peso do
-- item vendido no evento (`itens_lancados`, jsonb livre): nem produtos nem eventos mudam.
-- Aplicar antes de sincronizar um caixa com a v8 (o caixa envia `balancas`).

create table balancas (
  id text not null,
  loja_id text not null,
  nome text not null,
  marca text not null default '',
  modelo text not null default '',
  tipo text not null check (tipo in ('peso', 'preco', 'visor')),
  prefixo text not null,              -- '2' (qualquer) ou de '20' a '29'
  digitos integer not null check (digitos in (4, 5, 6)),
  ativo boolean not null default true,
  atualizado_em text not null,
  recebido_em timestamptz not null default now(),
  primary key (loja_id, id)
);

create index idx_balancas_recebido on balancas (recebido_em);

create trigger balancas_edicao_mais_nova before insert or update on balancas
  for each row execute function manter_edicao_mais_nova();

alter table balancas enable row level security;

create policy balancas_select on balancas for select
  using (loja_id in (select loja_id from membros where user_id = auth.uid()));
create policy balancas_insert on balancas for insert
  with check (loja_id in (select loja_id from membros where user_id = auth.uid()));
create policy balancas_update on balancas for update
  using (loja_id in (select loja_id from membros where user_id = auth.uid()))
  with check (loja_id in (select loja_id from membros where user_id = auth.uid()));
