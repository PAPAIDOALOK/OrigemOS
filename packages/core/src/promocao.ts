import { MSG_POR_QUILO_COMBO, precoPorPeso } from './balanca';
import { precosDasUnidades } from './combinacao';
import type { EscolhaComponente, RetratoPreco } from './comanda/tipos';
import type { ConfigAtacado, Produto, PromocaoProduto, RegraLeveN } from './tipos';

/** Soma dos acréscimos das opções escolhidas, por unidade. */
export function acrescimoPorUnidade(produto: Produto, escolhas: Record<string, string[]>): number {
  let soma = 0;
  for (const [grupoId, opcaoIds] of Object.entries(escolhas)) {
    const grupo = produto.ficha.grupos.find((g) => g.id === grupoId);
    if (!grupo) continue;
    for (const opcaoId of opcaoIds) {
      soma += grupo.opcoes.find((o) => o.id === opcaoId)?.acrescimoCentavos ?? 0;
    }
  }
  return soma;
}

const inteiroPositivo = (n: number): boolean => Number.isInteger(n) && n > 0;
const instante = (iso: string): number => Date.parse(iso);

/** Valida a composição de um combo (`p.combo` precisa existir). */
export function validarCombo(p: Produto, produtos: Map<string, Produto>): void {
  const combo = p.combo;
  if (!combo) return;
  if (p.ficha.porQuilo) throw new Error(MSG_POR_QUILO_COMBO);
  for (const c of combo.componentes) if (!inteiroPositivo(c.quantidade)) throw new Error('Quantidade inválida');
  for (const u of combo.utensilios) if (!inteiroPositivo(u.quantidade)) throw new Error('Quantidade inválida');
  for (const c of combo.componentes) {
    if (c.produtoId === p.id) throw new Error('Combo não pode conter outro combo');
    const componente = produtos.get(c.produtoId);
    if (!componente) throw new Error('Produto do combo não encontrado');
    if (componente.combo) throw new Error('Combo não pode conter outro combo');
    // o componente do combo não leva sabores: a baixa da combinação sairia errada
    if (componente.ficha.combinacao) throw new Error('Combo não pode conter uma combinação');
    // o componente sairia por unidade (1 kg), sem peso
    if (componente.ficha.porQuilo) throw new Error('Combo não pode conter um produto por quilo');
  }
  const unidades = combo.componentes.reduce((t, c) => t + c.quantidade, 0);
  if (unidades < 2) throw new Error('Um combo precisa de pelo menos 2 produtos');
}

/**
 * Lê uma regra gravada no formato antigo: sem `produtos` vira `[]`; `acompanha` com `insumoId` (ou sem
 * `produtoId`) vira sem acompanha.
 */
export function normalizarRegraLeveN(r: RegraLeveN): RegraLeveN {
  const a = r.acompanha as { produtoId?: unknown; quantidade?: unknown } | null | undefined;
  const acompanha = a && typeof a.produtoId === 'string' && typeof a.quantidade === 'number'
    ? { produtoId: a.produtoId, quantidade: a.quantidade } : null;
  return { ...r, produtos: Array.isArray(r.produtos) ? r.produtos : [], acompanha };
}

export function validarRegraLeveN(regra: RegraLeveN): void {
  const r = normalizarRegraLeveN(regra);
  if (r.categorias.length === 0 && r.produtos.length === 0) throw new Error('Escolha pelo menos uma categoria ou produto');
  if (!Number.isInteger(r.n) || r.n < 2) throw new Error('N deve ser 2 ou mais');
  if (!inteiroPositivo(r.precoGrupoCentavos)) throw new Error('Preço do grupo inválido');
  if (r.acompanha && !(r.acompanha.quantidade > 0)) throw new Error('Quantidade inválida');
  if (r.inicio != null && r.fim != null && !(instante(r.inicio) < instante(r.fim))) {
    throw new Error('O fim deve ser depois do início');
  }
}

/** Início inclusivo, fim exclusivo. */
export function promocaoVigente(p: PromocaoProduto | null, em: string): boolean {
  if (!p) return false;
  const t = instante(em);
  return instante(p.inicio) <= t && t < instante(p.fim);
}

/** Regra ativa e dentro da janela (início inclusivo, fim exclusivo; sem limite vale sempre). */
export function regraVigente(r: RegraLeveN, em: string): boolean {
  if (!r.ativa) return false;
  const t = instante(em);
  if (r.inicio != null && t < instante(r.inicio)) return false;
  if (r.fim != null && t >= instante(r.fim)) return false;
  return true;
}

export const ATACADO_PADRAO: ConfigAtacado = { modo: 'sempre', inicio: '08:00', fim: '17:00', fuso: 'America/Sao_Paulo' };

const minutosDe = (hhmm: string): number | null => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
};

function minutosLocais(iso: string, fuso: string): number {
  let formato: Intl.DateTimeFormat;
  try {
    formato = new Intl.DateTimeFormat('en-US', { timeZone: fuso, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  } catch {
    formato = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  }
  const partes = formato.formatToParts(new Date(instante(iso)));
  const valor = (tipo: string) => Number(partes.find((p) => p.type === tipo)?.value ?? 0);
  return (valor('hour') % 24) * 60 + valor('minute');
}

/**
 * A faixa de atacado vale nesta hora? Modo `sempre`: sim. Modo `horario`: hora local (no fuso da config) dentro
 * da janela, início inclusivo e fim exclusivo; janela que vira a noite (22:00–02:00) funciona; início = fim vale
 * sempre. Horário mal escrito ou data inválida: vale (não esconde o atacado por erro de cadastro).
 */
export function atacadoValeEm(cfg: ConfigAtacado, iso: string): boolean {
  if (cfg.modo !== 'horario') return true;
  const inicio = minutosDe(cfg.inicio);
  const fim = minutosDe(cfg.fim);
  if (inicio === null || fim === null || inicio === fim || Number.isNaN(instante(iso))) return true;
  const agora = minutosLocais(iso, cfg.fuso);
  return inicio < fim ? inicio <= agora && agora < fim : agora >= inicio || agora < fim;
}

/**
 * Foto do preço no momento do lançamento (`em` = hora do lançamento). Combinação com `sabores`: o preço base de cada
 * unidade vem dos sabores dela (`precosBasePorUnidadeCentavos`) e a promoção da combinação não entra. Produto por quilo
 * com `peso`: o preço do peso vai em `precosBasePorUnidadeCentavos[0]` — o valor da etiqueta de preço (sem promoção), ou
 * o preço do quilo (o da promoção vigente, que fica em `promocao`) × gramas ÷ 1000.
 */
export function retratoDe(
  p: Produto, escolhas: Record<string, string[]>, escolhasCombo: EscolhaComponente[] | null,
  produtos: Map<string, Produto>, em: string, sabores?: readonly string[] | null,
  peso?: { pesoGramas?: number; valorEtiquetaCentavos?: number } | null,
): RetratoPreco {
  const combinacao = p.ficha.combinacao && sabores ? p.ficha.combinacao : null;
  const pesoGramas = p.ficha.porQuilo ? peso?.pesoGramas : undefined;
  const etiqueta = p.ficha.porQuilo ? peso?.valorEtiquetaCentavos : undefined;
  // combo: as escolhas vêm em blocos, um por unidade de combo (na ordem dos componentes)
  let acrescimos: number[] | null = null;
  if (p.combo) {
    const porCombo = Math.max(1, p.combo.componentes.reduce((t, c) => t + c.quantidade, 0));
    const lista = escolhasCombo ?? [];
    acrescimos = [];
    for (let k = 0; k < lista.length; k += porCombo) {
      acrescimos.push(lista.slice(k, k + porCombo).reduce((t, e) => {
        const componente = produtos.get(e.produtoId);
        return t + (componente ? acrescimoPorUnidade(componente, e.escolhas) : 0);
      }, 0));
    }
  }
  const promocao = !combinacao && etiqueta === undefined && promocaoVigente(p.promocao, em) ? structuredClone(p.promocao) : null;
  let porUnidade: number[] | null = null;
  if (combinacao && sabores) porUnidade = precosDasUnidades(combinacao, sabores, produtos);
  else if (etiqueta !== undefined) porUnidade = [etiqueta];
  else if (pesoGramas !== undefined) porUnidade = [precoPorPeso(promocao?.precoCentavos ?? p.precoCentavos, pesoGramas)];
  return {
    precoBaseCentavos: p.precoCentavos,
    promocao,
    combo: structuredClone(p.combo),
    acrescimoCentavos: acrescimoPorUnidade(p, escolhas),
    acrescimosPorUnidadeCentavos: acrescimos,
    ...(porUnidade ? { precosBasePorUnidadeCentavos: porUnidade } : {}),
  };
}
