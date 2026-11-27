-- Estoque e ficha técnica: espelho do schema local (SQLite) com RLS por loja.

create table membros (
  user_id uuid not null references auth.users (id) on delete cascade,
  loja_id text not null,
  primary key (user_id, loja_id)
);

create table insumos (
  id text not null,
  loja_id text not null,
  nome text not null,
  unidade text not null,
  tipo text not null,
  volume_ml double precision,
  embalagens jsonb not null,
  estoque_minimo double precision not null,
  ativo boolean not null,
  atualizado_em text not null,
  recebido_em timestamptz not null default now(),
  primary key (loja_id, id)
);

create table produtos (
  id text not null,
  loja_id text not null,
  nome text not null,
  categoria text not null,
  preco_centavos integer not null,
  codigo text,
  faixas_preco jsonb not null,
  ficha jsonb not null,
  ativo boolean not null,
  atualizado_em text not null,
  recebido_em timestamptz not null default now(),
  primary key (loja_id, id)
);

create table movimentos (
  id text not null,
  loja_id text not null,
  insumo_id text not null,
  parte text not null,
  quantidade double precision not null,
  tipo text not null,
  custo_unitario_centavos double precision, -- total / quantidade, sem arredondar
  custo_total_centavos bigint,              -- só em 'entrada': custo pago, exato
  referencia text,
  aparelho text not null,
  criado_em text not null,
  primary key (loja_id, id)
);

create index idx_movimentos_loja_insumo on movimentos (loja_id, insumo_id);
create index idx_insumos_recebido on insumos (recebido_em);
create index idx_produtos_recebido on produtos (recebido_em);

-- guarda + cursor do servidor: escrita mais antiga nunca sobrescreve a mais nova (mantém OLD, sem
-- mexer em recebido_em); insert e update que muda a linha recebem recebido_em = clock_timestamp(), o marco que
-- os aparelhos usam para receber (independe do relógio do cliente).
create function manter_edicao_mais_nova() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.recebido_em := clock_timestamp();
    return new;
  end if;
  if new.atualizado_em < old.atualizado_em then
    return old;
  end if;
  new.recebido_em := old.recebido_em;
  if new is distinct from old then
    new.recebido_em := clock_timestamp();
  end if;
  return new;
end;
$$;

create trigger insumos_edicao_mais_nova before insert or update on insumos
  for each row execute function manter_edicao_mais_nova();
create trigger produtos_edicao_mais_nova before insert or update on produtos
  for each row execute function manter_edicao_mais_nova();

alter table membros enable row level security;
alter table insumos enable row level security;
alter table produtos enable row level security;
alter table movimentos enable row level security;

create policy membros_select on membros for select
  using (user_id = auth.uid());

create policy insumos_select on insumos for select
  using (loja_id in (select loja_id from membros where user_id = auth.uid()));
create policy insumos_insert on insumos for insert
  with check (loja_id in (select loja_id from membros where user_id = auth.uid()));
create policy insumos_update on insumos for update
  using (loja_id in (select loja_id from membros where user_id = auth.uid()))
  with check (loja_id in (select loja_id from membros where user_id = auth.uid()));

create policy produtos_select on produtos for select
  using (loja_id in (select loja_id from membros where user_id = auth.uid()));
create policy produtos_insert on produtos for insert
  with check (loja_id in (select loja_id from membros where user_id = auth.uid()));
create policy produtos_update on produtos for update
  using (loja_id in (select loja_id from membros where user_id = auth.uid()))
  with check (loja_id in (select loja_id from membros where user_id = auth.uid()));

-- movimentos: somente select/insert (sem UPDATE nem DELETE pela API)
create policy movimentos_select on movimentos for select
  using (loja_id in (select loja_id from membros where user_id = auth.uid()));
create policy movimentos_insert on movimentos for insert
  with check (loja_id in (select loja_id from membros where user_id = auth.uid()));
