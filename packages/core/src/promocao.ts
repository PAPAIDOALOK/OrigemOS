import type { EscolhaComponente, RetratoPreco } from './comanda/tipos';
import type { Produto, PromocaoProduto, RegraLeveN } from './tipos';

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
  for (const c of combo.componentes) if (!inteiroPositivo(c.quantidade)) throw new Error('Quantidade inválida');
  for (const u of combo.utensilios) if (!inteiroPositivo(u.quantidade)) throw new Error('Quantidade inválida');
  for (const c of combo.componentes) {
    if (c.produtoId === p.id) throw new Error('Combo não pode conter outro combo');
    const componente = produtos.get(c.produtoId);
    if (!componente) throw new Error('Produto do combo não encontrado');
    if (componente.combo) throw new Error('Combo não pode conter outro combo');
  }
  const unidades = combo.componentes.reduce((t, c) => t + c.quantidade, 0);
  if (unidades < 2) throw new Error('Um combo precisa de pelo menos 2 produtos');
}

export function validarRegraLeveN(r: RegraLeveN): void {
  if (r.categorias.length === 0) throw new Error('Informe pelo menos uma categoria');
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

/** Foto do preço no momento do lançamento (`em` = hora do lançamento). */
export function retratoDe(
  p: Produto, escolhas: Record<string, string[]>, escolhasCombo: EscolhaComponente[] | null,
  produtos: Map<string, Produto>, em: string,
): RetratoPreco {
  let acrescimo = acrescimoPorUnidade(p, escolhas);
  for (const e of escolhasCombo ?? []) {
    const componente = produtos.get(e.produtoId);
    if (componente) acrescimo += acrescimoPorUnidade(componente, e.escolhas);
  }
  return {
    precoBaseCentavos: p.precoCentavos,
    promocao: promocaoVigente(p.promocao, em) ? structuredClone(p.promocao) : null,
    combo: structuredClone(p.combo),
    acrescimoCentavos: acrescimo,
  };
}
