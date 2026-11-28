-- Comandas e caixa: o livro de eventos sobe para a nuvem (só insert, nunca editado nem apagado).

create table eventos (
  id text not null,
  seq bigint not null, -- ordem de gravação no aparelho de origem (criado_em e id podem empatar)
  loja_id text not null,
  comanda_id text,
  sessao_id text,
  tipo text not null,
  dados jsonb not null,
  pessoa_id text not null,
  aparelho text not null,
  criado_em text not null,
  recebido_em timestamptz not null default now(),
  primary key (loja_id, id)
);

create index idx_eventos_loja_criado on eventos (loja_id, criado_em, seq);
create index idx_eventos_comanda on eventos (loja_id, comanda_id);

alter table eventos enable row level security;

-- somente select/insert (sem UPDATE nem DELETE pela API), como movimentos
create policy eventos_select on eventos for select
  using (loja_id in (select loja_id from membros where user_id = auth.uid()));
create policy eventos_insert on eventos for insert
  with check (loja_id in (select loja_id from membros where user_id = auth.uid()));
