-- Clientes e fiado: cadastro de clientes e a flag "atacado para todos" da loja.
-- Só acrescenta. Cliente é cadastro: "última edição vence" pelo mesmo trigger dos outros cadastros.
-- O fiado em si não tem tabela: vive nos eventos das comandas (insert-only), que já sobem.

create table clientes (
  id text not null,
  loja_id text not null,
  nome text not null,
  telefone text not null default '', -- só dígitos, sem o 55; vazio no anonimizado
  email text,
  aniversario_dia integer,
  aniversario_mes integer,
  tipo_documento text,               -- 'cpf' | 'cnpj' | null
  documento text,
  razao_social text,
  inscricao_estadual text,
  endereco jsonb,                    -- null = sem endereço
  observacoes text not null default '',
  atacado_liberado boolean not null default false,
  arquivado boolean not null default false,
  anonimizado boolean not null default false,
  atualizado_em text not null,
  recebido_em timestamptz not null default now(),
  primary key (loja_id, id)
);

alter table config_loja add column atacado_para_todos boolean not null default true;

create index idx_clientes_recebido on clientes (recebido_em);

create trigger clientes_edicao_mais_nova before insert or update on clientes
  for each row execute function manter_edicao_mais_nova();

-- LGPD: anonimizar é permanente. Depois de anonimizado, nenhuma versão (nem mais nova) devolve dados pessoais.
create function manter_cliente_anonimizado() returns trigger language plpgsql as $$
begin
  if old.anonimizado then
    new.anonimizado := true;
    new.nome := 'Cliente anonimizado';
    new.telefone := '';
    new.email := null;
    new.aniversario_dia := null;
    new.aniversario_mes := null;
    new.tipo_documento := null;
    new.documento := null;
    new.razao_social := null;
    new.inscricao_estadual := null;
    new.endereco := null;
    new.observacoes := '';
  end if;
  return new;
end;
$$;

create trigger clientes_anonimizado_permanente before update on clientes
  for each row execute function manter_cliente_anonimizado();

alter table clientes enable row level security;

create policy clientes_select on clientes for select
  using (loja_id in (select loja_id from membros where user_id = auth.uid()));
create policy clientes_insert on clientes for insert
  with check (loja_id in (select loja_id from membros where user_id = auth.uid()));
create policy clientes_update on clientes for update
  using (loja_id in (select loja_id from membros where user_id = auth.uid()))
  with check (loja_id in (select loja_id from membros where user_id = auth.uid()));
