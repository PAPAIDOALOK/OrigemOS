-- Central do dono (o projeto Supabase só dele): lojas clientes, planos, pagamentos e as licenças.
--
-- Quem alcança o quê:
--   * anon (o caixa, com a chave pública): nada. O caixa fala com as Edge Functions `ativar` e `conferir`, que usam a
--     service role e chamam só `_ativar` e `_licenca_da_loja`;
--   * authenticated cujo e-mail está em `donos` (o painel do dono): lê tudo; escreve planos, config e o nome/plano da
--     loja direto; o resto (criar loja, código, pagamento, correção, bloqueio) só pelas funções do dono abaixo;
--   * qualquer outro authenticated: nada (o RLS esconde as linhas e as funções do dono dizem "Acesso negado").
--
-- Segredos: o código de ativação e o token do aparelho nunca ficam aqui, só o sha256 deles (em hex).
-- Pagamentos e correções só crescem: ninguém da API edita nem apaga, nem o dono.
-- Para colar no SQL Editor de um projeto novo do Supabase (roda de novo sem erro).

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------------------------------------------------

-- os e-mails do Supabase Auth que mandam na central (inclua o seu pelo SQL Editor)
create table if not exists donos (
  email text primary key check (email = lower(email))
);

-- os planos mostrados no "Meu plano" do caixa (preços em centavos)
create table if not exists planos (
  id text primary key check (id ~ '^[a-z0-9_-]{1,40}$'),
  nome text not null check (length(nome) between 1 and 60),
  ordem int not null default 0,
  preco_mensal int not null default 0 check (preco_mensal >= 0),
  preco_semestral int not null default 0 check (preco_semestral >= 0),
  preco_anual int not null default 0 check (preco_anual >= 0),
  frase text not null default '',
  itens jsonb not null default '[]' check (jsonb_typeof(itens) = 'array'),
  mais_escolhido boolean not null default false
);

-- uma linha só: o WhatsApp de vendas e o cartão "Implementação feita por nós" ({titulo, texto, precoCentavos} ou null)
create table if not exists config (
  id boolean primary key default true check (id),
  whatsapp_vendas text not null default '',
  contato text not null default '',
  implementacao jsonb check (implementacao is null or jsonb_typeof(implementacao) = 'object')
);
insert into config (id) values (true) on conflict (id) do nothing;

create table if not exists lojas_clientes (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(btrim(nome)) between 1 and 80),
  plano_id text references planos (id) on update cascade,
  -- null = segue as datas; 'bloqueada' vence tudo; 'vitalicia' nunca vence
  situacao_manual text check (situacao_manual in ('bloqueada', 'vitalicia')),
  -- bloqueada que era vitalícia: liberar devolve a vitalícia (só bloquear, liberar e vitalicia mexem nele)
  vitalicia_antes boolean not null default false,
  teste_ate date,
  pago_ate date,
  codigo_hash text not null unique check (codigo_hash ~ '^[0-9a-f]{64}$'),
  codigo_gerado_em timestamptz not null default now(),
  criado_em timestamptz not null default now(),
  ultimo_contato timestamptz,
  versao_app text check (length(versao_app) <= 40)
);

-- cada caixa ativado com o código da loja (o token fica só no caixa; aqui, o hash)
create table if not exists aparelhos (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas_clientes (id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  nome text not null default 'Caixa' check (length(nome) <= 80),
  ativado_em timestamptz not null default now(),
  ultimo_contato timestamptz
);
create index if not exists aparelhos_loja on aparelhos (loja_id);

create table if not exists pagamentos (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas_clientes (id),
  valor_centavos int not null check (valor_centavos >= 0),
  periodo text not null check (periodo in ('mensal', 'semestral', 'anual')),
  pago_em date not null,
  -- o pago_ate da loja depois deste pagamento
  ate date not null,
  criado_em timestamptz not null default now()
);
create index if not exists pagamentos_loja on pagamentos (loja_id, pago_em);

-- "Corrigir pago até": o histórico das mudanças feitas à mão, com o motivo
create table if not exists correcoes (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas_clientes (id),
  de date,
  para date,
  motivo text not null check (length(btrim(motivo)) between 1 and 200),
  em timestamptz not null default now()
);
create index if not exists correcoes_loja on correcoes (loja_id, em);

-- as ativações com código errado (para o limite de tentativas); só a service role mexe, e duram 1 dia
create table if not exists ativacao_falhas (
  em timestamptz not null default now(),
  ip text not null
);
create index if not exists ativacao_falhas_em on ativacao_falhas (em);
create index if not exists ativacao_falhas_ip on ativacao_falhas (ip, em);

-- ---------------------------------------------------------------------------------------------------------------
-- Auxiliares
-- ---------------------------------------------------------------------------------------------------------------

-- o usuário logado é dono? security definer para ler `donos` sem cair no RLS dela mesma
create or replace function _e_dono() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(lower(auth.email()) in (select email from donos), false)
$$;

create or replace function _exigir_dono() returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not _e_dono() then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
end $$;

-- o dia da loja (o mesmo fuso do caixa). Os testes fixam o dia com a configuração `origem.hoje` (a API não tem como
-- mudar configurações da sessão; só quem já é superusuário no banco)
create or replace function _hoje() returns date
language sql stable set search_path = public, pg_temp as $$
  select coalesce(nullif(current_setting('origem.hoje', true), '')::date, (now() at time zone 'America/Sao_Paulo')::date)
$$;

-- soma meses a uma data; se ela é o último dia do mês, o resultado é o último dia do mês de destino
-- (31/01 + 1 = 28/02, e 28/02 + 1 = 31/03, não 28/03)
create or replace function _somar_meses(d date, meses int) returns date
language sql immutable set search_path = public, pg_temp as $$
  select case
    when (d + 1) = date_trunc('month', d + 1)::date
      then (date_trunc('month', d) + make_interval(months => meses + 1) - interval '1 day')::date
    else (d + make_interval(months => meses))::date
  end
$$;

-- ORIG-XXXX-XXXX com 32 símbolos sem 0/O/1/I: 256 é múltiplo de 32, então o resto de cada byte não tem viés
create or replace function _novo_codigo() returns text
language plpgsql volatile set search_path = public, pg_temp as $$
declare
  alfabeto constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  b bytea := extensions.gen_random_bytes(8);
  s text := '';
begin
  for i in 0..7 loop
    s := s || substr(alfabeto, get_byte(b, i) % 32 + 1, 1);
  end loop;
  return 'ORIG-' || substr(s, 1, 4) || '-' || substr(s, 5, 4);
end $$;

create or replace function _sha256(t text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select encode(sha256(convert_to(t, 'UTF8')), 'hex')
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- RLS: só o dono (authenticated com o e-mail em donos)
-- ---------------------------------------------------------------------------------------------------------------

alter table donos enable row level security;
alter table planos enable row level security;
alter table config enable row level security;
alter table lojas_clientes enable row level security;
alter table aparelhos enable row level security;
alter table pagamentos enable row level security;
alter table correcoes enable row level security;
alter table ativacao_falhas enable row level security;

drop policy if exists so_dono on donos;
create policy so_dono on donos for all to authenticated using (_e_dono()) with check (_e_dono());
drop policy if exists so_dono on planos;
create policy so_dono on planos for all to authenticated using (_e_dono()) with check (_e_dono());
drop policy if exists so_dono on config;
create policy so_dono on config for all to authenticated using (_e_dono()) with check (_e_dono());
drop policy if exists so_dono on lojas_clientes;
create policy so_dono on lojas_clientes for all to authenticated using (_e_dono()) with check (_e_dono());
drop policy if exists so_dono on aparelhos;
create policy so_dono on aparelhos for all to authenticated using (_e_dono()) with check (_e_dono());
drop policy if exists so_dono on pagamentos;
create policy so_dono on pagamentos for all to authenticated using (_e_dono()) with check (_e_dono());
drop policy if exists so_dono on correcoes;
create policy so_dono on correcoes for all to authenticated using (_e_dono()) with check (_e_dono());

-- o Supabase dá tudo a anon/authenticated por padrão: tira e devolve só o que o painel usa
revoke all on table donos, planos, config, lojas_clientes, aparelhos, pagamentos, correcoes
  from public, anon, authenticated;
grant select on table donos, planos, config, lojas_clientes, aparelhos, pagamentos, correcoes to authenticated;
grant insert, update, delete on table planos to authenticated;
grant update (whatsapp_vendas, contato, implementacao) on table config to authenticated;
-- datas, código e situação da loja mudam só pelas funções do dono (que deixam histórico)
grant update (nome, plano_id) on table lojas_clientes to authenticated;
grant all on table donos, planos, config, lojas_clientes, aparelhos, pagamentos, correcoes to service_role;
-- as falhas de ativação: só a service role (sem política: nem o dono lê pela API)
revoke all on table ativacao_falhas from public, anon, authenticated;
grant all on table ativacao_falhas to service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- Funções do dono (o painel chama pela API; cada uma confere `donos`)
-- ---------------------------------------------------------------------------------------------------------------

-- cria a loja em teste; o código aparece só nesta resposta (a tabela guarda o sha256)
create or replace function nova_loja(p_nome text, p_plano_id text, p_dias_teste int) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_codigo text;
  v_id uuid;
begin
  perform _exigir_dono();
  if p_nome is null or length(btrim(p_nome)) not between 1 and 80 then
    raise exception 'Nome da loja inválido';
  end if;
  if p_dias_teste is null or p_dias_teste not between 0 and 365 then
    raise exception 'Dias de teste inválidos';
  end if;
  if p_plano_id is not null and not exists (select 1 from planos where id = p_plano_id) then
    raise exception 'Plano não encontrado';
  end if;
  loop
    v_codigo := _novo_codigo();
    begin
      insert into lojas_clientes (nome, plano_id, teste_ate, codigo_hash)
      values (btrim(p_nome), p_plano_id, _hoje() + p_dias_teste, _sha256(v_codigo))
      returning id into v_id;
      exit;
    exception when unique_violation then
      -- outro código igual (raríssimo): sorteia de novo
    end;
  end loop;
  return jsonb_build_object('loja_id', v_id, 'codigo', v_codigo);
end $$;

-- troca o código da loja e desliga os caixas ativados com o anterior; o código novo aparece só aqui
create or replace function novo_codigo(p_loja_id uuid) returns text
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_codigo text;
begin
  perform _exigir_dono();
  if not exists (select 1 from lojas_clientes where id = p_loja_id) then
    raise exception 'Loja não encontrada';
  end if;
  loop
    v_codigo := _novo_codigo();
    begin
      update lojas_clientes set codigo_hash = _sha256(v_codigo), codigo_gerado_em = now() where id = p_loja_id;
      exit;
    exception when unique_violation then
    end;
  end loop;
  delete from aparelhos where loja_id = p_loja_id;
  return v_codigo;
end $$;

-- grava o pagamento e estende o pago_ate a partir do maior entre hoje e o pago_ate atual; devolve o novo pago_ate
create or replace function registrar_pagamento(p_loja_id uuid, p_valor_centavos int, p_periodo text, p_pago_em date)
returns date
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_atual date;
  v_ate date;
begin
  perform _exigir_dono();
  if p_valor_centavos is null or p_valor_centavos < 0 then
    raise exception 'Valor inválido';
  end if;
  if p_periodo is null or p_periodo not in ('mensal', 'semestral', 'anual') then
    raise exception 'Período inválido';
  end if;
  if p_pago_em is null then
    raise exception 'Data do pagamento inválida';
  end if;
  select pago_ate into v_atual from lojas_clientes where id = p_loja_id for update;
  if not found then
    raise exception 'Loja não encontrada';
  end if;
  v_ate := _somar_meses(greatest(_hoje(), coalesce(v_atual, _hoje())),
    case p_periodo when 'mensal' then 1 when 'semestral' then 6 else 12 end);
  update lojas_clientes set pago_ate = v_ate where id = p_loja_id;
  insert into pagamentos (loja_id, valor_centavos, periodo, pago_em, ate)
  values (p_loja_id, p_valor_centavos, p_periodo, p_pago_em, v_ate);
  return v_ate;
end $$;

-- conserta o pago_ate na mão (pagamento lançado errado, cortesia...): o motivo é obrigatório e fica no histórico
create or replace function corrigir_pago_ate(p_loja_id uuid, p_data date, p_motivo text) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_atual date;
begin
  perform _exigir_dono();
  if p_motivo is null or length(btrim(p_motivo)) = 0 then
    raise exception 'Informe o motivo da correção';
  end if;
  if length(btrim(p_motivo)) > 200 then
    raise exception 'O motivo passa de 200 letras';
  end if;
  select pago_ate into v_atual from lojas_clientes where id = p_loja_id for update;
  if not found then
    raise exception 'Loja não encontrada';
  end if;
  update lojas_clientes set pago_ate = p_data where id = p_loja_id;
  insert into correcoes (loja_id, de, para, motivo) values (p_loja_id, v_atual, p_data, btrim(p_motivo));
end $$;

create or replace function bloquear(p_loja_id uuid) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  perform _exigir_dono();
  -- guarda se era vitalícia; bloquear de novo uma bloqueada não perde o que estava guardado
  update lojas_clientes
    set vitalicia_antes = case when situacao_manual = 'bloqueada' then vitalicia_antes else situacao_manual is not distinct from 'vitalicia' end,
        situacao_manual = 'bloqueada'
    where id = p_loja_id;
  if not found then
    raise exception 'Loja não encontrada';
  end if;
end $$;

-- tira o bloqueio: volta a seguir as datas, ou volta a ser vitalícia se era antes do bloqueio (a vitalícia continua)
create or replace function liberar(p_loja_id uuid) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  perform _exigir_dono();
  if not exists (select 1 from lojas_clientes where id = p_loja_id) then
    raise exception 'Loja não encontrada';
  end if;
  update lojas_clientes
    set situacao_manual = case when vitalicia_antes then 'vitalicia' end, vitalicia_antes = false
    where id = p_loja_id and situacao_manual = 'bloqueada';
end $$;

-- liga (vale até sobre o bloqueio) ou desliga a licença sem vencimento
create or replace function vitalicia(p_loja_id uuid, p_ligar boolean) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  perform _exigir_dono();
  if not exists (select 1 from lojas_clientes where id = p_loja_id) then
    raise exception 'Loja não encontrada';
  end if;
  if p_ligar then
    update lojas_clientes set situacao_manual = 'vitalicia', vitalicia_antes = false where id = p_loja_id;
  else
    -- desligada enquanto bloqueada: o bloqueio fica e liberar volta a seguir as datas
    update lojas_clientes set vitalicia_antes = false where id = p_loja_id;
    update lojas_clientes set situacao_manual = null where id = p_loja_id and situacao_manual = 'vitalicia';
  end if;
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- Funções das Edge Functions (só a service role)
-- ---------------------------------------------------------------------------------------------------------------

-- liga um caixa à loja do código; devolve a loja ou null (código que não existe).
-- Limite de tentativas: com 10 erros deste IP, ou 300 de todos, na última hora, lança 'limite' (a Edge Function
-- responde 429). Cada erro vira uma linha em ativacao_falhas; as de mais de 1 dia são apagadas aqui mesmo.
drop function if exists _ativar(text, text, text); -- a versão sem o IP
create or replace function _ativar(p_codigo_hash text, p_aparelho text, p_token_hash text, p_ip text) returns uuid
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_loja uuid;
  v_ip text := coalesce(nullif(left(btrim(p_ip), 64), ''), 'desconhecido');
begin
  delete from ativacao_falhas where em < now() - interval '1 day';
  if (select count(*) from ativacao_falhas where ip = v_ip and em > now() - interval '1 hour') >= 10
     or (select count(*) from ativacao_falhas where em > now() - interval '1 hour') >= 300 then
    raise exception 'limite';
  end if;
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    return null;
  end if;
  select id into v_loja from lojas_clientes where codigo_hash = p_codigo_hash;
  if not found then
    insert into ativacao_falhas (ip) values (v_ip);
    return null;
  end if;
  insert into aparelhos (loja_id, token_hash, nome)
  values (v_loja, p_token_hash, coalesce(nullif(left(btrim(p_aparelho), 80), ''), 'Caixa'));
  return v_loja;
end $$;

-- desfaz a ativação de um aparelho (a Edge Function chama quando não conseguiu entregar a licença)
create or replace function _desfazer_aparelho(p_token_hash text) returns void
language sql volatile security definer set search_path = public, pg_temp as $$
  delete from aparelhos where token_hash = p_token_hash
$$;

-- os dados crus da licença do aparelho (a Edge Function decide a situação e assina); null = token desconhecido.
-- Marca o último contato do aparelho e da loja, e a versão do programa (se veio).
create or replace function _licenca_da_loja(p_token_hash text, p_versao text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_loja uuid;
begin
  update aparelhos set ultimo_contato = now() where token_hash = p_token_hash returning loja_id into v_loja;
  if v_loja is null then
    return null;
  end if;
  update lojas_clientes
     set ultimo_contato = now(), versao_app = coalesce(left(p_versao, 40), versao_app)
   where id = v_loja;
  return (
    select jsonb_build_object(
      'loja', jsonb_build_object(
        'id', l.id, 'nome', l.nome, 'plano_id', l.plano_id, 'situacao_manual', l.situacao_manual,
        'teste_ate', l.teste_ate, 'pago_ate', l.pago_ate),
      'planos', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', p.id, 'nome', p.nome, 'ordem', p.ordem, 'preco_mensal', p.preco_mensal,
          'preco_semestral', p.preco_semestral, 'preco_anual', p.preco_anual, 'frase', p.frase,
          'itens', p.itens, 'mais_escolhido', p.mais_escolhido) order by p.ordem, p.id)
        from planos p), '[]'::jsonb),
      'config', (select jsonb_build_object('whatsapp_vendas', c.whatsapp_vendas, 'implementacao', c.implementacao)
                   from config c where c.id),
      'pagamentos', coalesce((
        select jsonb_agg(jsonb_build_object(
          'pago_em', g.pago_em, 'valor_centavos', g.valor_centavos, 'periodo', g.periodo) order by g.pago_em, g.criado_em)
        from pagamentos g where g.loja_id = l.id), '[]'::jsonb))
    from lojas_clientes l where l.id = v_loja
  );
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- Quem chama o quê (o Supabase dá execute a anon/authenticated por padrão)
-- ---------------------------------------------------------------------------------------------------------------

revoke all on function _exigir_dono(), _hoje(), _somar_meses(date, int), _novo_codigo(), _sha256(text),
  _ativar(text, text, text, text), _desfazer_aparelho(text), _licenca_da_loja(text, text)
  from public, anon, authenticated;
grant execute on function _ativar(text, text, text, text), _desfazer_aparelho(text), _licenca_da_loja(text, text)
  to service_role;

-- o RLS chama _e_dono() com o papel de quem consulta
revoke all on function _e_dono() from public, anon;
grant execute on function _e_dono() to authenticated, service_role;

revoke all on function nova_loja(text, text, int), novo_codigo(uuid), registrar_pagamento(uuid, int, text, date),
  corrigir_pago_ate(uuid, date, text), bloquear(uuid), liberar(uuid), vitalicia(uuid, boolean)
  from public, anon;
grant execute on function nova_loja(text, text, int), novo_codigo(uuid), registrar_pagamento(uuid, int, text, date),
  corrigir_pago_ate(uuid, date, text), bloquear(uuid), liberar(uuid), vitalicia(uuid, boolean)
  to authenticated;
