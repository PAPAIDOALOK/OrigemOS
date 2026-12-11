-- Loja online (0009): o cardápio publicado pelo caixa, os pedidos feitos no site, as visitas e o bucket das fotos.
-- Só acrescenta: não toca a 0001–0008 e funciona sem elas.
--
-- Segurança (o site usa a chave anon, que é pública):
--   * as tabelas têm RLS ligado e nenhuma policy, e os privilégios de anon/authenticated são tirados: o público não lê
--     nem escreve tabela nenhuma;
--   * o público só chama 4 funções security definer, com search_path fixo: cardapio_online, fazer_pedido,
--     status_pedido e contar_visita. As funções auxiliares (_lo_*) não podem ser chamadas pelo público;
--   * o caixa usa a service_role, que ignora o RLS.
--
-- Pode ser colada mais de uma vez no SQL Editor do Supabase (if not exists / create or replace).

create schema if not exists extensions;
-- gen_random_bytes (código de acompanhamento e sal). No Supabase o pgcrypto já vem no schema extensions.
create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------------------------------------------------

-- Uma linha por loja: o batimento do caixa. O site só aceita pedido com now() < aceita_ate (o caixa grava a cada
-- 60 s; null = loja online desligada, caixa fechado ou fora do horário). O sal serve para o resumo do celular.
create table if not exists loja_online (
  loja_id text primary key,
  aceita_ate timestamptz,
  publicado_em timestamptz,
  sal text not null default encode(extensions.gen_random_bytes(16), 'hex')
);

-- O cardápio publicado: um jsonb por loja, com a versão.
-- dados: { loja:{nome,endereco}, cardapio, precos:{produtoId: centavos}, esgotados:[ids], pedidoMinimoCentavos,
--          entrega: EntregaConfig, retirada: boolean, tema, horarioTexto }
create table if not exists cardapio_publicado (
  loja_id text primary key,
  versao text,
  dados jsonb not null,
  publicado_em timestamptz not null default now()
);

-- Os pedidos do site. nome, telefone e endereço viram null na limpeza dos dados pessoais (30 dias depois do fim),
-- e o celular_resumo (sha256 do sal com o celular) fica para contar os clientes que voltaram.
create table if not exists pedidos_online (
  id uuid primary key default gen_random_uuid(),
  loja_id text not null,
  numero int not null,
  codigo text not null unique,
  criado_em timestamptz not null default now(),
  tipo text not null check (tipo in ('entrega', 'retirada')),
  nome text,
  telefone text,
  celular_resumo text,
  endereco jsonb,
  pagamento jsonb not null,
  taxa_centavos int not null default 0,
  itens jsonb not null,
  total_visto_centavos int not null,
  de text not null default '',
  status text not null default 'novo'
    check (status in ('novo', 'recebido', 'em_preparo', 'em_entrega', 'finalizado', 'cancelado', 'recusado')),
  motivo text,
  ip text,
  -- a chave que o site gera por tentativa de envio (uuid): repetir o envio devolve o mesmo pedido
  chave uuid,
  atualizado_em timestamptz not null default now(),
  unique (loja_id, numero)
);
-- colada de novo sobre uma 0009 anterior (sem a chave); o único (loja_id, chave) vale também para ela
alter table pedidos_online add column if not exists chave uuid;
create unique index if not exists pedidos_online_loja_chave on pedidos_online (loja_id, chave);
create index if not exists pedidos_online_loja_criado on pedidos_online (loja_id, criado_em);
create index if not exists pedidos_online_loja_status on pedidos_online (loja_id, status, numero);

-- Uma visita por aparelho (id aleatório do navegador) por dia. Não guarda IP nem nada pessoal.
create table if not exists visitas_online (
  loja_id text not null,
  dia date not null,
  visitante text not null,
  de text not null default 'direto',
  primary key (loja_id, dia, visitante)
);

-- O último número de pedido de cada loja. O "update ... returning" trava a linha: dois pedidos ao mesmo tempo
-- recebem números seguidos, e os limites de frequência contam um depois do outro.
create table if not exists contador_pedidos_online (
  loja_id text primary key,
  ultimo int not null
);

-- O público não alcança nenhuma tabela: RLS ligado sem policy, e sem privilégios (o Supabase dá todos por padrão).
alter table loja_online enable row level security;
alter table cardapio_publicado enable row level security;
alter table pedidos_online enable row level security;
alter table visitas_online enable row level security;
alter table contador_pedidos_online enable row level security;
revoke all on table loja_online, cardapio_publicado, pedidos_online, visitas_online, contador_pedidos_online
  from public, anon, authenticated;
grant all on table loja_online, cardapio_publicado, pedidos_online, visitas_online, contador_pedidos_online
  to service_role;

-- atualizado_em muda sozinho quando o caixa muda o pedido
create or replace function _lo_tocar_atualizado() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;
drop trigger if exists pedidos_online_atualizado on pedidos_online;
create trigger pedidos_online_atualizado before update on pedidos_online
  for each row execute function _lo_tocar_atualizado();

-- ---------------------------------------------------------------------------------------------------------------
-- Auxiliares (não são do público)
-- ---------------------------------------------------------------------------------------------------------------

-- O tamanho como o JavaScript conta (UTF-16): uma letra fora do plano básico (emoji) conta 2. Assim o banco e o
-- validarPedidoOnline do caixa recusam os mesmos textos.
create or replace function _lo_tam_js(s text) returns int
language sql immutable set search_path = public, pg_temp as $$
  select char_length(s) + (select count(*)::int from regexp_matches(s, '[\U00010000-\U0010FFFF]', 'g'));
$$;

-- Um texto do pedido: tem de ser string, com até max letras; vazio_ok = false recusa vazio ou só espaços.
create or replace function _lo_texto(v jsonb, max int, vazio_ok boolean) returns text
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  s text;
begin
  if jsonb_typeof(v) is distinct from 'string' then
    raise exception 'Pedido inválido';
  end if;
  s := v #>> '{}';
  if _lo_tam_js(s) > max
     or (not vazio_ok and s ~ '^[\s\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]*$') then
    raise exception 'Pedido inválido';
  end if;
  return s;
end;
$$;

-- Um número inteiro do pedido, entre min e max.
create or replace function _lo_inteiro(v jsonb, min bigint, max bigint) returns bigint
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  n numeric;
begin
  if jsonb_typeof(v) is distinct from 'number' then
    raise exception 'Pedido inválido';
  end if;
  n := (v #>> '{}')::numeric;
  if n <> trunc(n) or n < min or n > max then
    raise exception 'Pedido inválido';
  end if;
  return n::bigint;
end;
$$;

-- Um número qualquer do jsonb publicado (null se não for número).
create or replace function _lo_num(v jsonb) returns double precision
language sql immutable set search_path = public, pg_temp as $$
  select case when jsonb_typeof(v) = 'number' then (v #>> '{}')::double precision end;
$$;

-- Distância em linha reta (haversine, raio 6371 km), na mesma ordem de contas do distanciaKm do core.
create or replace function _lo_distancia_km(lat1 double precision, lng1 double precision,
                                            lat2 double precision, lng2 double precision) returns double precision
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  dlat double precision := ((lat2 - lat1) * pi()) / 180;
  dlng double precision := ((lng2 - lng1) * pi()) / 180;
  s1 double precision := sin(dlat / 2);
  s2 double precision := sin(dlng / 2);
  h double precision := s1 * s1 + cos((lat1 * pi()) / 180) * cos((lat2 * pi()) / 180) * (s2 * s2);
begin
  return 2 * 6371 * asin(least(1, sqrt(h)));
end;
$$;

-- A taxa de entrega até o ponto, pelo EntregaConfig publicado (o mesmo taxaDeEntrega do core). null = fora da área:
-- sem pino da loja, acima do raio ou (modo faixa) além da última faixa.
create or replace function _lo_taxa_entrega(e jsonb, lat double precision, lng double precision) returns int
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  plat double precision := _lo_num(e #> '{pino,lat}');
  plng double precision := _lo_num(e #> '{pino,lng}');
  raio double precision := _lo_num(e -> 'raioKm');
  km double precision;
  taxa int;
begin
  if plat is null or plng is null then
    return null;
  end if;
  km := _lo_distancia_km(plat, plng, lat, lng);
  if km is null or raio is null or km > raio then
    return null;
  end if;
  if e ->> 'modo' = 'fixa_km' then
    -- floor(x + 0,5) = Math.round do JavaScript (o round do Postgres em double arredonda o meio para o par)
    return (coalesce(_lo_num(e -> 'fixaCentavos'), 0) + floor(km * coalesce(_lo_num(e -> 'porKmCentavos'), 0) + 0.5))::int;
  end if;
  -- faixa: a primeira (por ateKm, mantendo a ordem em empate) com ateKm >= km
  select _lo_num(f -> 'taxaCentavos')::int into taxa
  from jsonb_array_elements(case when jsonb_typeof(e -> 'faixas') = 'array' then e -> 'faixas' else '[]'::jsonb end)
       with ordinality as x(f, ordem)
  where _lo_num(f -> 'ateKm') is not null and km <= _lo_num(f -> 'ateKm')
  order by _lo_num(f -> 'ateKm'), ordem
  limit 1;
  return taxa;
end;
$$;

-- Centavos em reais no formato do Brasil: 123456 -> 'R$ 1.234,56'.
create or replace function _lo_reais(c bigint) returns text
language sql immutable set search_path = public, pg_temp as $$
  select 'R$ ' || regexp_replace((c / 100)::text, '(\d)(?=(\d{3})+$)', '\1.', 'g') || ',' || lpad((c % 100)::text, 2, '0');
$$;

-- O IP de quem chamou, do x-forwarded-for que o Supabase repassa em request.headers (o primeiro da lista).
-- Sem o cabeçalho, ou com ele estragado: null, e o limite por IP não vale.
create or replace function _lo_ip() returns text
language plpgsql stable set search_path = public, pg_temp as $$
declare
  h text := nullif(current_setting('request.headers', true), '');
  ip text;
begin
  if h is null then
    return null;
  end if;
  ip := btrim(split_part(h::json ->> 'x-forwarded-for', ',', 1));
  return nullif(left(ip, 64), '');
exception when others then
  return null;
end;
$$;

-- O endereço da entrega, conferido campo a campo (os limites do validarPedidoOnline) e só com os campos conhecidos.
create or replace function _lo_endereco(v jsonb) returns jsonb
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  cep text;
  lat numeric;
  lng numeric;
begin
  if jsonb_typeof(v) is distinct from 'object' then
    raise exception 'Pedido inválido';
  end if;
  cep := _lo_texto(v -> 'cep', 8, true);
  if cep !~ '^[0-9]{8}$' then
    raise exception 'Pedido inválido';
  end if;
  -- confere em numeric antes de virar double (1e400 ou 1e-400 dariam "out of range" no double)
  if jsonb_typeof(v -> 'lat') is distinct from 'number' or abs((v ->> 'lat')::numeric) > 90
     or jsonb_typeof(v -> 'lng') is distinct from 'number' or abs((v ->> 'lng')::numeric) > 180 then
    raise exception 'Pedido inválido';
  end if;
  lat := (v ->> 'lat')::numeric;
  lng := (v ->> 'lng')::numeric;
  -- pequeno demais para o double: é zero
  if abs(lat) < 1e-300 then lat := 0; end if;
  if abs(lng) < 1e-300 then lng := 0; end if;
  return jsonb_build_object(
    'cep', cep,
    'rua', _lo_texto(v -> 'rua', 80, false),
    'numero', _lo_texto(v -> 'numero', 10, false),
    'complemento', _lo_texto(coalesce(nullif(v -> 'complemento', 'null'::jsonb), '""'::jsonb), 60, true),
    'bairro', _lo_texto(v -> 'bairro', 80, false),
    'cidade', _lo_texto(v -> 'cidade', 80, false),
    'referencia', _lo_texto(coalesce(nullif(v -> 'referencia', 'null'::jsonb), '""'::jsonb), 100, true),
    'lat', lat,
    'lng', lng);
end;
$$;

-- Um item do pedido, conferido (os limites do validarPedidoOnline) e só com as chaves conhecidas. As escolhas
-- (escolhas, escolhasCombo, sabores, removidos) passam sem mexer: o caixa as confere ao lançar.
create or replace function _lo_item(v jsonb) returns jsonb
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  item jsonb;
  k text;
begin
  if jsonb_typeof(v) is distinct from 'object' then
    raise exception 'Pedido inválido';
  end if;
  item := jsonb_build_object(
    'produtoId', _lo_texto(v -> 'produtoId', 100, false),
    'quantidade', _lo_inteiro(v -> 'quantidade', 1, 30));
  if v ? 'observacao' then
    item := item || jsonb_build_object('observacao', _lo_texto(v -> 'observacao', 140, true));
  end if;
  if v ? 'precoVistoCentavos' then
    item := item || jsonb_build_object('precoVistoCentavos', _lo_inteiro(v -> 'precoVistoCentavos', 0, 2147483647));
  end if;
  foreach k in array array['escolhas', 'escolhasCombo', 'sabores', 'removidos'] loop
    if v ? k and jsonb_typeof(v -> k) <> 'null' then
      if jsonb_typeof(v -> k) not in ('object', 'array') then
        raise exception 'Pedido inválido';
      end if;
      item := item || jsonb_build_object(k, v -> k);
    end if;
  end loop;
  return item;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- Funções públicas
-- ---------------------------------------------------------------------------------------------------------------

-- O cardápio publicado da loja, com "aberto" (now() < aceita_ate) e a versão. null = nada publicado.
create or replace function cardapio_online(p_loja text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select c.dados || jsonb_build_object('aberto', coalesce(now() < l.aceita_ate, false), 'versao', c.versao)
  from cardapio_publicado c
  left join loja_online l on l.loja_id = c.loja_id
  where c.loja_id = p_loja;
$$;

-- Recebe o pedido do site, confere tudo contra o cardápio publicado e grava como 'novo'. Devolve { numero, codigo };
-- qualquer recusa é um raise com a mensagem para o cliente. A taxa de entrega é calculada aqui (a do site é ignorada).
-- O preço quem confere é o caixa ao puxar (com acréscimos, combos e sabores): aqui o precoVisto só precisa ser um
-- inteiro válido. A `chave` (uuid, opcional) torna o envio repetível: a mesma chave devolve o pedido já gravado.
-- p: { tipo, nome, telefone, endereco|null, pagamento:{forma, trocoParaCentavos}, itens:[...], totalVistoCentavos, de, chave? }
create or replace function fazer_pedido(p_loja text, p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_aceita_ate timestamptz;
  v_dados jsonb;
  v_tipo text;
  v_nome text;
  v_telefone text;
  v_de text;
  v_endereco jsonb;
  v_forma text;
  v_troco bigint;
  v_total_visto bigint;
  v_itens jsonb := '[]'::jsonb;
  v_item jsonb;
  v_preco jsonb;
  v_soma bigint := 0;
  v_minimo bigint;
  v_taxa int := 0;
  v_ip text;
  v_numero int;
  v_codigo text;
  v_chave uuid;
  v_ja record;
begin
  -- 1. o tamanho do que veio (no máximo 64 KB de texto)
  if p is null or jsonb_typeof(p) <> 'object' or octet_length(p::text) > 65536 then
    raise exception 'Pedido inválido';
  end if;

  -- a chave do envio (uuid, opcional). Já gravada: é o mesmo envio repetido, devolve o pedido (mesmo que a loja
  -- tenha fechado no meio). A conferência de novo, com o contador travado, fica no passo 7.
  if coalesce(jsonb_typeof(p -> 'chave'), 'null') <> 'null' then
    if jsonb_typeof(p -> 'chave') <> 'string'
       or (p ->> 'chave') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'Pedido inválido';
    end if;
    v_chave := (p ->> 'chave')::uuid;
  end if;
  if v_chave is not null then
    select numero, codigo into v_ja from pedidos_online where loja_id = p_loja and chave = v_chave;
    if found then
      return jsonb_build_object('numero', v_ja.numero, 'codigo', v_ja.codigo);
    end if;
  end if;

  -- 2. a loja aceita pedido agora (o batimento do caixa)
  select aceita_ate into v_aceita_ate from loja_online where loja_id = p_loja;
  select dados into v_dados from cardapio_publicado where loja_id = p_loja;
  if v_dados is null or v_aceita_ate is null or now() >= v_aceita_ate then
    raise exception 'Loja fechada agora';
  end if;

  -- 3. o formato e os limites (os mesmos do validarPedidoOnline do core)
  v_tipo := p ->> 'tipo';
  if jsonb_typeof(p -> 'tipo') is distinct from 'string' or v_tipo not in ('entrega', 'retirada') then
    raise exception 'Pedido inválido';
  end if;
  v_nome := _lo_texto(p -> 'nome', 60, false);
  v_telefone := _lo_texto(p -> 'telefone', 11, true);
  if v_telefone !~ '^[0-9]{10,11}$' then
    raise exception 'Pedido inválido';
  end if;
  v_de := case when coalesce(jsonb_typeof(p -> 'de'), 'null') = 'null' then '' else _lo_texto(p -> 'de', 60, true) end;

  if jsonb_typeof(p -> 'itens') is distinct from 'array' or jsonb_array_length(p -> 'itens') not between 1 and 40 then
    raise exception 'Pedido inválido';
  end if;
  for v_item in select value from jsonb_array_elements(p -> 'itens') loop
    v_itens := v_itens || jsonb_build_array(_lo_item(v_item));
  end loop;

  if coalesce(jsonb_typeof(p -> 'endereco'), 'null') <> 'null' then
    v_endereco := _lo_endereco(p -> 'endereco');
  end if;

  if jsonb_typeof(p -> 'pagamento') is distinct from 'object' then
    raise exception 'Pedido inválido';
  end if;
  v_forma := p #>> '{pagamento,forma}';
  if jsonb_typeof(p #> '{pagamento,forma}') is distinct from 'string' or v_forma not in ('dinheiro', 'cartao', 'pix') then
    raise exception 'Pedido inválido';
  end if;
  if coalesce(jsonb_typeof(p #> '{pagamento,trocoParaCentavos}'), 'null') <> 'null' then
    v_troco := _lo_inteiro(p #> '{pagamento,trocoParaCentavos}', 0, 2147483647);
    if v_forma <> 'dinheiro' then
      raise exception 'Pedido inválido';
    end if;
  end if;
  v_total_visto := _lo_inteiro(p -> 'totalVistoCentavos', 0, 2147483647);

  -- a retirada não leva endereço e precisa estar ligada
  if v_tipo = 'retirada' and (v_endereco is not null or (v_dados -> 'retirada') is distinct from 'true'::jsonb) then
    raise exception 'Pedido inválido';
  end if;
  -- a entrega precisa do endereço e de estar ligada na loja online (taxa definida e "mostrar na loja online")
  if v_tipo = 'entrega' and (v_endereco is null
      or (v_dados #> '{entrega,mostrarNaLojaOnline}') is distinct from 'true'::jsonb
      or (v_dados #> '{entrega,taxaDefinida}') is distinct from 'true'::jsonb) then
    raise exception 'Pedido inválido';
  end if;

  -- 4. cada item está publicado, não está esgotado e traz o preço que o cliente viu (um inteiro: o _lo_item já
  --    conferiu o formato). O valor fica para o caixa, que confere o preço com acréscimos, combos e sabores.
  for v_item in select value from jsonb_array_elements(v_itens) loop
    if not v_item ? 'precoVistoCentavos' then
      raise exception 'Pedido inválido';
    end if;
    v_preco := v_dados -> 'precos' -> (v_item ->> 'produtoId');
    if jsonb_typeof(v_preco) is distinct from 'number'
       or coalesce((v_dados -> 'esgotados') ? (v_item ->> 'produtoId'), false) then
      raise exception 'Um item não está mais disponível';
    end if;
    v_soma := v_soma + (v_item ->> 'quantidade')::bigint * round((v_preco #>> '{}')::numeric)::bigint;
  end loop;

  -- 5. o pedido mínimo, pela soma dos preços publicados
  v_minimo := coalesce(round(_lo_num(v_dados -> 'pedidoMinimoCentavos'))::bigint, 0);
  if v_soma < v_minimo then
    raise exception 'Pedido mínimo %', _lo_reais(v_minimo);
  end if;

  -- 6. a taxa de entrega, calculada aqui com o pino, as faixas e o raio publicados
  if v_tipo = 'entrega' then
    v_taxa := _lo_taxa_entrega(v_dados -> 'entrega', (v_endereco ->> 'lat')::double precision,
                               (v_endereco ->> 'lng')::double precision);
    if v_taxa is null then
      raise exception 'Fora da área de entrega';
    end if;
  end if;

  -- o troco precisa cobrir os itens e a taxa
  if v_troco is not null and v_troco < v_total_visto + v_taxa then
    raise exception 'Pedido inválido';
  end if;

  -- 7. o número do pedido. Trava a linha do contador da loja: os limites abaixo contam um pedido depois do outro.
  --    Se algo for recusado daqui para a frente, o raise desfaz tudo e o número não é gasto.
  insert into contador_pedidos_online as c (loja_id, ultimo) values (p_loja, 1)
  on conflict (loja_id) do update set ultimo = c.ultimo + 1
  returning ultimo into v_numero;

  -- o mesmo envio repetido (a rede caiu antes da resposta): devolve o pedido já gravado, sem gastar número nem
  -- contar nos limites. Com a linha do contador travada, duas tentativas iguais ao mesmo tempo não gravam duas vezes.
  if v_chave is not null then
    select numero, codigo into v_ja from pedidos_online where loja_id = p_loja and chave = v_chave;
    if found then
      update contador_pedidos_online set ultimo = ultimo - 1 where loja_id = p_loja;
      return jsonb_build_object('numero', v_ja.numero, 'codigo', v_ja.codigo);
    end if;
  end if;

  -- 8. limites de frequência na última hora: 5 por celular, 10 por IP (quando o cabeçalho vier), 60 na loja
  if (select count(*) from pedidos_online
      where loja_id = p_loja and telefone = v_telefone and criado_em > now() - interval '1 hour') >= 5 then
    raise exception 'Muitos pedidos deste celular. Tente mais tarde';
  end if;
  v_ip := _lo_ip();
  if v_ip is not null and (select count(*) from pedidos_online
      where loja_id = p_loja and ip = v_ip and criado_em > now() - interval '1 hour') >= 10 then
    raise exception 'Muitos pedidos desta conexão. Tente mais tarde';
  end if;
  if (select count(*) from pedidos_online
      where loja_id = p_loja and criado_em > now() - interval '1 hour') >= 60 then
    raise exception 'Muitos pedidos agora. Tente mais tarde';
  end if;

  -- 9. grava. O código de acompanhamento: 16 bytes aleatórios em hex (o número curto sozinho não abre nada).
  v_codigo := encode(extensions.gen_random_bytes(16), 'hex');
  insert into pedidos_online (loja_id, numero, codigo, tipo, nome, telefone, endereco, pagamento, taxa_centavos, itens,
                              total_visto_centavos, de, status, ip, chave)
  values (p_loja, v_numero, v_codigo, v_tipo, v_nome, v_telefone, v_endereco,
          jsonb_build_object('forma', v_forma, 'trocoParaCentavos', v_troco), v_taxa, v_itens,
          v_total_visto, v_de, 'novo', v_ip, v_chave);

  return jsonb_build_object('numero', v_numero, 'codigo', v_codigo);
end;
$$;

-- O status do pedido pelo código secreto: número, status, tipo, motivo, itens resumidos, totais e pagamento.
-- Nunca o nome, o telefone nem o endereço. Código errado (ou só o número): null.
create or replace function status_pedido(p_codigo text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'numero', numero,
    'status', status,
    'tipo', tipo,
    'motivo', motivo,
    'criadoEm', criado_em,
    'itens', (select coalesce(jsonb_agg(jsonb_build_object(
                'produtoId', i -> 'produtoId', 'quantidade', i -> 'quantidade',
                'precoVistoCentavos', i -> 'precoVistoCentavos') order by ordem), '[]'::jsonb)
              from jsonb_array_elements(itens) with ordinality as x(i, ordem)),
    'totalVistoCentavos', total_visto_centavos,
    'taxaCentavos', taxa_centavos,
    'pagamento', jsonb_build_object('forma', pagamento -> 'forma', 'trocoParaCentavos', pagamento -> 'trocoParaCentavos'))
  from pedidos_online
  where p_codigo ~ '^[0-9a-f]{32}$' and codigo = p_codigo;
$$;

-- Conta uma visita por aparelho por dia (dia de Brasília). Ignora em silêncio loja sem cardápio publicado, id de
-- visitante fora do formato e, contra robôs, mais de 5000 visitantes num dia. Sem origem: 'direto'.
create or replace function contar_visita(p_loja text, p_visitante text, p_de text) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_dia date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if p_visitante is null or p_visitante !~ '^[A-Za-z0-9_-]{8,64}$' then
    return;
  end if;
  if not exists (select 1 from cardapio_publicado where loja_id = p_loja) then
    return;
  end if;
  if (select count(*) from visitas_online where loja_id = p_loja and dia = v_dia) >= 5000 then
    return;
  end if;
  insert into visitas_online (loja_id, dia, visitante, de)
  values (p_loja, v_dia, p_visitante, coalesce(nullif(btrim(left(p_de, 60)), ''), 'direto'))
  on conflict do nothing;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- Quem chama o quê
-- ---------------------------------------------------------------------------------------------------------------

-- as auxiliares: ninguém do público (o Supabase dá execute a anon/authenticated por padrão)
revoke all on function _lo_tocar_atualizado(), _lo_tam_js(text), _lo_texto(jsonb, int, boolean),
  _lo_inteiro(jsonb, bigint, bigint), _lo_num(jsonb),
  _lo_distancia_km(double precision, double precision, double precision, double precision),
  _lo_taxa_entrega(jsonb, double precision, double precision), _lo_reais(bigint), _lo_ip(), _lo_endereco(jsonb),
  _lo_item(jsonb)
  from public, anon, authenticated;

-- as 4 públicas
revoke all on function cardapio_online(text), fazer_pedido(text, jsonb), status_pedido(text),
  contar_visita(text, text, text) from public;
grant execute on function cardapio_online(text), fazer_pedido(text, jsonb), status_pedido(text),
  contar_visita(text, text, text) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- Fotos dos produtos: bucket público (só o caixa envia, com a service_role) e leitura pública
-- ---------------------------------------------------------------------------------------------------------------

insert into storage.buckets (id, name, public) values ('fotos-loja', 'fotos-loja', true)
on conflict (id) do update set public = true;

drop policy if exists "fotos-loja: leitura pública" on storage.objects;
create policy "fotos-loja: leitura pública" on storage.objects
  for select to public using (bucket_id = 'fotos-loja');
