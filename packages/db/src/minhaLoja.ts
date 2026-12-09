import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import {
  desempenhoDoBalcao, ErroComando, exigirCaixa, exigirGerente, listarCategorias, montarCardapio, montarEvento, nomeDaCategoria, pedeGerente,
  produtoCardapio, renomearNaOrganizacao, SEM_CATEGORIA, tirarDaOrganizacao, validarOrganizacao, validarParcial, vendasDoPeriodo,
  type Autor, type CardapioPublico, type ConfigMinhaLoja, type Contexto, type DepartamentoListado, type DesempenhoBalcao, type Evento,
  type ParcialMinhaLoja, type Produto, type ProdutoCardapio,
} from '@origem/core';
import { comandasAbertas, eventosDaComanda, gravarEventos, jaExecutado } from './comandas';
import type { SqlDriver } from './driver';
import { minhaLojaDaLoja, eventosDoTipo, organizacaoDaLoja, visibilidadeDaLoja } from './minhaLojaLeitura';
import { comandasFechadasNoPeriodo } from './metricas';
import { baseDeEstoque, esgotadoNoCardapio, noCardapioDoBalcao } from './pedidoCliente';
import { categoriasCozinha, definirCategoriasCozinha, listarMesas } from './pessoas';
import { repo } from './repo';

// ---------------------------------------------------------------- configuração

/**
 * Configura a Minha loja com os campos de `parcial` (juntados com a configuração anterior na leitura). Wi-Fi, horário,
 * aceitar pedidos (balcão e mesas) e a taxa e área de entrega pedem o gerente; o resto, o caixa. Repetir o mesmo
 * `configId` não grava nada de novo.
 */
export function configurarMinhaLoja(
  db: SqlDriver, c: { configId: string; parcial: ParcialMinhaLoja }, autor: Autor, ctx: Contexto,
): { config: ConfigMinhaLoja; jaExecutado: boolean } {
  exigirCaixa(autor);
  const parcial = validarParcial(c.parcial);
  const gerente = pedeGerente(parcial) ? exigirGerente(autor) : null;
  return db.transaction(() => {
    const ja = jaExecutado(db, ctx, `minha_loja:${c.configId}`);
    if (!ja) {
      gravarEventos(db, [montarEvento(ctx, autor, null, null, { tipo: 'minha_loja_configurada', configId: c.configId, gerenteId: gerente?.id ?? null, parcial })]);
    }
    return { config: minhaLojaDaLoja(db, ctx.lojaId), jaExecutado: ja };
  });
}

/** A configuração da Minha loja agora. */
export const configDaMinhaLoja = minhaLojaDaLoja;

// ---------------------------------------------------------------- QRs das mesas

const novoToken = (): string => randomBytes(16).toString('base64url');

function tokensGravados(db: SqlDriver, lojaId: string): Map<string, string> {
  const mapa = new Map<string, string>();
  for (const e of eventosDoTipo(db, lojaId, 'tokens_mesas_definidos')) {
    if (e.tipo === 'tokens_mesas_definidos') for (const t of e.tokens) mapa.set(t.mesaId, t.token);
  }
  return mapa;
}

/** "Trocar os QRs" (gerente): um token novo de 16 bytes para cada mesa ativa; os impressos deixam de valer. */
export function trocarTokensMesas(db: SqlDriver, t: { trocaId: string }, autor: Autor, ctx: Contexto): { jaExecutado: boolean } {
  exigirCaixa(autor);
  const gerente = exigirGerente(autor);
  return db.transaction(() => {
    const ja = jaExecutado(db, ctx, `tokens_mesas:${t.trocaId}`);
    if (!ja) {
      const tokens = listarMesas(db, ctx.lojaId).filter((m) => m.ativo).map((m) => ({ mesaId: m.id, token: novoToken() }));
      gravarEventos(db, [montarEvento(ctx, autor, null, null, { tipo: 'tokens_mesas_definidos', trocaId: t.trocaId, gerenteId: gerente.id, tokens })]);
    }
    return { jaExecutado: ja };
  });
}

/**
 * O token de cada mesa ativa (mesaId → token). Mesa nova, sem token, ganha um aqui na leitura (um evento gravado pelo
 * sistema), para o QR dela já valer.
 */
export function tokensDasMesas(db: SqlDriver, lojaId: string): Map<string, string> {
  return db.transaction(() => {
    const gravados = tokensGravados(db, lojaId);
    const ativas = listarMesas(db, lojaId).filter((m) => m.ativo);
    const faltam = ativas.filter((m) => !gravados.has(m.id)).map((m) => ({ mesaId: m.id, token: novoToken() }));
    if (faltam.length > 0) {
      const evento: Evento = {
        id: randomUUID(), lojaId, comandaId: null, sessaoId: null, pessoaId: 'sistema', aparelho: 'caixa', criadoEm: new Date().toISOString(),
        tipo: 'tokens_mesas_definidos', trocaId: `auto:${randomUUID()}`, gerenteId: null, tokens: faltam,
      };
      gravarEventos(db, [evento]);
      for (const t of faltam) gravados.set(t.mesaId, t.token);
    }
    return new Map(ativas.map((m) => [m.id, gravados.get(m.id)!]));
  });
}

/** A mesa de um token (comparado com `timingSafeEqual`, sem parar no primeiro acerto), ou null se não vale. */
export function mesaDoToken(db: SqlDriver, lojaId: string, token: string): string | null {
  if (typeof token !== 'string' || token.length === 0 || token.length > 64) return null;
  const visto = Buffer.from(token);
  let achada: string | null = null;
  for (const [mesaId, t] of tokensDasMesas(db, lojaId)) {
    const esperado = Buffer.from(t);
    if (esperado.length === visto.length && timingSafeEqual(esperado, visto)) achada = mesaId;
  }
  return achada;
}

// ---------------------------------------------------------------- visibilidade e fotos

/** Liga ou desliga o produto no cardápio do balcão e/ou da loja online (operador). Repetir o `visId` não grava de novo. */
export function definirVisibilidade(
  db: SqlDriver, v: { visId: string; produtoId: string; balcao?: boolean; online?: boolean }, autor: Autor, ctx: Contexto,
): { jaExecutado: boolean } {
  exigirCaixa(autor);
  if ((v.balcao !== undefined && typeof v.balcao !== 'boolean') || (v.online !== undefined && typeof v.online !== 'boolean')
    || (v.balcao === undefined && v.online === undefined)) throw new ErroComando('Confira o cardápio');
  return db.transaction(() => {
    if (!repo.buscarProduto(db, ctx.lojaId, v.produtoId)) throw new ErroComando('Produto não encontrado');
    const ja = jaExecutado(db, ctx, `visibilidade:${v.visId}`);
    if (!ja) {
      gravarEventos(db, [montarEvento(ctx, autor, null, null, {
        tipo: 'cardapio_visibilidade', visId: v.visId, produtoId: v.produtoId,
        ...(v.balcao !== undefined ? { balcao: v.balcao } : {}), ...(v.online !== undefined ? { online: v.online } : {}),
      })]);
    }
    return { jaExecutado: ja };
  });
}

/** Registra que a foto do produto foi trocada ou removida (o arquivo é do caixa; o evento avisa os outros aparelhos). */
export function registrarFotoTrocada(
  db: SqlDriver, f: { fotoId: string; produtoId: string; removida: boolean }, autor: Autor, ctx: Contexto,
): { jaExecutado: boolean } {
  exigirCaixa(autor);
  return db.transaction(() => {
    if (!repo.buscarProduto(db, ctx.lojaId, f.produtoId)) throw new ErroComando('Produto não encontrado');
    const ja = jaExecutado(db, ctx, `foto:${f.fotoId}`);
    if (!ja) gravarEventos(db, [montarEvento(ctx, autor, null, null, { tipo: 'foto_produto_trocada', fotoId: f.fotoId, produtoId: f.produtoId, removida: f.removida === true })]);
    return { jaExecutado: ja };
  });
}

/** Os produtos que têm foto agora: a última troca de cada um não foi remoção. */
function produtosComFoto(db: SqlDriver, lojaId: string): Set<string> {
  const com = new Set<string>();
  for (const e of eventosDoTipo(db, lojaId, 'foto_produto_trocada')) {
    if (e.tipo !== 'foto_produto_trocada') continue;
    if (e.removida) com.delete(e.produtoId); else com.add(e.produtoId);
  }
  return com;
}

// ---------------------------------------------------------------- categorias

/** Organiza os departamentos e as categorias (a ordem do cardápio) e as categorias criadas vazias (operador). */
export function organizarCategorias(
  db: SqlDriver, o: { orgId: string; departamentos: { nome: string; categorias: string[] }[]; vazias: string[] }, autor: Autor, ctx: Contexto,
): { jaExecutado: boolean } {
  exigirCaixa(autor);
  const org = validarOrganizacao(o);
  return db.transaction(() => {
    const ja = jaExecutado(db, ctx, `categorias:${o.orgId}`);
    if (!ja) gravarEventos(db, [montarEvento(ctx, autor, null, null, { tipo: 'categorias_organizadas', orgId: o.orgId, ...org })]);
    return { jaExecutado: ja };
  });
}

/** As categorias da loja em departamentos; as dos produtos entram sozinhas em "Outros departamentos". */
export function categoriasDaLoja(db: SqlDriver, lojaId: string): { departamentos: DepartamentoListado[]; vazias: number } {
  return listarCategorias(repo.listarProdutos(db, lojaId).map((p) => p.categoria), organizacaoDaLoja(db, lojaId));
}

/**
 * Renomeia a categoria em todos os produtos dela, pelo mesmo caminho de salvar produto (`repo.salvarProduto`), e onde
 * mais o nome é guardado: as categorias da combinação, as regras Leve N, a cozinha e a organização. Renomear para uma
 * categoria que já existe junta as duas. Repetir o `comandoId` não faz nada de novo.
 */
export function renomearCategoria(
  db: SqlDriver, r: { de: string; para: string; comandoId: string }, autor: Autor, ctx: Contexto,
): { produtos: number; jaExecutado: boolean } {
  exigirCaixa(autor);
  const para = typeof r.para === 'string' ? r.para.trim().replace(/\s+/g, ' ') : '';
  if (para === '' || [...para].length > 40) throw new ErroComando('Dê um nome de 1 a 40 letras');
  if (para === SEM_CATEGORIA) throw new ErroComando('Escolha outro nome');
  return db.transaction(() => {
    if (jaExecutado(db, ctx, `renomear_categoria:${r.comandoId}`)) return { produtos: 0, jaExecutado: true };
    const lojaId = ctx.lojaId;
    const de = r.de === SEM_CATEGORIA ? '' : r.de;
    if (de === para) throw new ErroComando('Escolha outro nome');
    const org = organizacaoDaLoja(db, lojaId);
    const existe = repo.listarProdutos(db, lojaId).some((p) => p.categoria === de) || (org?.vazias.includes(r.de) ?? false);
    if (!existe) throw new ErroComando('Categoria não encontrada');

    let produtos = 0;
    for (const p of repo.listarProdutos(db, lojaId)) {
      const combinacao = p.ficha.combinacao;
      const mudaCombinacao = combinacao?.categorias.includes(r.de) === true;
      if (p.categoria !== de && !mudaCombinacao) continue;
      const ficha = mudaCombinacao && combinacao
        ? { ...p.ficha, combinacao: { ...combinacao, categorias: [...new Set(combinacao.categorias.map((c) => (c === r.de ? para : c)))] } } : p.ficha;
      repo.salvarProduto(db, { ...p, categoria: p.categoria === de ? para : p.categoria, ficha, atualizadoEm: ctx.agora });
      if (p.categoria === de) produtos += 1;
    }
    for (const regra of repo.listarRegrasLeveN(db, lojaId)) {
      if (regra.categorias.includes(r.de)) {
        repo.salvarRegraLeveN(db, { ...regra, categorias: [...new Set(regra.categorias.map((c) => (c === r.de ? para : c)))], atualizadoEm: ctx.agora });
      }
    }
    const cozinha = categoriasCozinha(db, lojaId);
    if (cozinha.includes(r.de)) definirCategoriasCozinha(db, lojaId, cozinha.map((c) => (c === r.de ? para : c)));
    const nova = renomearNaOrganizacao(org, r.de, para);
    if (nova && JSON.stringify(nova) !== JSON.stringify(org)) {
      gravarEventos(db, [montarEvento(ctx, autor, null, null, { tipo: 'categorias_organizadas', orgId: `renomear:${r.comandoId}`, ...nova })]);
    }
    return { produtos, jaExecutado: false };
  });
}

/** Apaga uma categoria: só o gerente e só se estiver vazia (sem nenhum produto, ativo ou não). */
export function apagarCategoria(
  db: SqlDriver, a: { categoria: string; comandoId: string }, autor: Autor, ctx: Contexto,
): { jaExecutado: boolean } {
  exigirCaixa(autor);
  exigirGerente(autor);
  return db.transaction(() => {
    if (jaExecutado(db, ctx, `apagar_categoria:${a.comandoId}`)) return { jaExecutado: true };
    const lojaId = ctx.lojaId;
    if (repo.listarProdutos(db, lojaId).some((p) => nomeDaCategoria(p.categoria) === a.categoria)) {
      throw new ErroComando('Só dá para apagar a categoria vazia');
    }
    const org = organizacaoDaLoja(db, lojaId);
    const nova = tirarDaOrganizacao(org, a.categoria);
    if (nova && JSON.stringify(nova) !== JSON.stringify(org)) {
      gravarEventos(db, [montarEvento(ctx, autor, null, null, { tipo: 'categorias_organizadas', orgId: `apagar:${a.comandoId}`, ...nova })]);
    }
    return { jaExecutado: false };
  });
}

// ---------------------------------------------------------------- cardápio

/**
 * O cardápio do balcão como o celular do cliente vê, na ordem da lista de Categorias. Só o que o `noCardapioDoBalcao`
 * deixa entrar (ativo, por unidade, ligado no balcão); `esgotado` pela regra do PDV (`esgotadoNoCardapio`, com o estoque
 * lido uma vez); com "Mostrar esgotados" desligado o esgotado sai. Nunca traz custo, saldo, ficha nem receita.
 */
export function cardapioPublico(db: SqlDriver, lojaId: string, canal: 'balcao', agora: string): CardapioPublico {
  if (canal !== 'balcao') throw new ErroComando('Canal desconhecido');
  const todos = repo.listarProdutos(db, lojaId);
  const base = baseDeEstoque(db, lojaId);
  const saldos = repo.saldos(db, lojaId);
  const nomes = new Map([...base.insumos].map(([id, i]) => [id, i.nome]));
  const regras = repo.listarRegrasLeveN(db, lojaId);
  const comFoto = produtosComFoto(db, lojaId);
  const mostrarEsgotados = minhaLojaDaLoja(db, lojaId).online.mostrarEsgotados;
  const visibilidade = visibilidadeDaLoja(db, lojaId);
  const visivel = (p: Produto) => noCardapioDoBalcao(db, lojaId, p, visibilidade);

  const listados: ProdutoCardapio[] = [];
  for (const p of todos) {
    if (!visivel(p)) continue;
    const esgotado = esgotadoNoCardapio(db, lojaId, p, 1, saldos, {}, base);
    if (esgotado && !mostrarEsgotados) continue;
    listados.push(produtoCardapio(p, nomes, regras, agora, { esgotado, temFoto: comFoto.has(p.id) }));
  }

  // o que a sequência de escolhas precisa e o cardápio não lista (os de dentro dos combos e os sabores das combinações)
  const noCardapio = new Set(listados.map((p) => p.id));
  const porId = new Map(todos.map((p) => [p.id, p]));
  const precisa = new Set<string>();
  for (const l of listados) {
    for (const c of l.escolhas?.combo?.componentes ?? []) precisa.add(c.produtoId);
    const comb = l.escolhas?.combinacao;
    if (comb) for (const s of todos) if (s.ativo && !s.ficha.porQuilo && !s.combo && !s.ficha.combinacao && comb.categorias.includes(s.categoria)) precisa.add(s.id);
  }
  const componentes = [...precisa].filter((id) => !noCardapio.has(id)).flatMap((id) => {
    const p = porId.get(id);
    return p && !p.ficha.porQuilo ? [produtoCardapio(p, nomes, regras, agora, { esgotado: false, temFoto: false })] : [];
  });
  return { departamentos: montarCardapio(listados, organizacaoDaLoja(db, lojaId)), componentes };
}

// ---------------------------------------------------------------- desempenho

/**
 * Quem escaneou o cartaz e pediu: as vendas dos Relatórios (`vendasDoPeriodo`, a regra de `partilharVenda`) das comandas
 * abertas pelo QR do balcão, mais as das mesas pelo QR num card à parte. Os pedidos ainda abertos contam como pedido.
 */
export function desempenhoBalcao(db: SqlDriver, lojaId: string, de: string, ate: string): DesempenhoBalcao {
  const comandas = comandasFechadasNoPeriodo(db, lojaId, de, ate).map((id) => eventosDaComanda(db, lojaId, id));
  const abertos = comandasAbertas(db, lojaId).filter((c) => c.qr === 'balcao' && c.abertaEm >= de && c.abertaEm < ate).map((c) => c.abertaEm);
  return desempenhoDoBalcao(vendasDoPeriodo(comandas).vendas, abertos, de, ate);
}

/** Quantos pedidos do QR do balcão estão abertos agora (o "N no balcão" do menu). */
export function pedidosBalcaoAbertos(db: SqlDriver, lojaId: string): number {
  return comandasAbertas(db, lojaId).filter((c) => c.qr === 'balcao').length;
}
