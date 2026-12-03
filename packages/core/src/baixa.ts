import type { Aviso, ComponenteFicha, Contexto, GrupoEscolha, Insumo, Movimento, Produto, Saldo, TipoMovimento } from './tipos';

export interface ItemVenda {
  produto: Produto;
  quantidade: number;
  escolhas: Record<string, string[]>; // grupoId -> opcaoIds
  /** insumos que o cliente tirou; ausente = nenhum */
  removidos?: string[];
  /** só produto por quilo: quanto pesou (a ficha vale para 1 kg, então sai ficha × gramas ÷ 1000); ausente = por unidade */
  pesoGramas?: number;
}

/**
 * Os componentes que de fato saem: o que o cliente tirou não sai dos fixos nem das opções do grupo `tamanho`
 * (a receita); dos adicionais e dos outros grupos sai normalmente.
 */
export function semRemovidos(
  componentes: ComponenteFicha[], removidos: readonly string[] | undefined, grupo: GrupoEscolha | null,
): ComponenteFicha[] {
  if (!removidos || removidos.length === 0 || (grupo !== null && grupo.papel !== 'tamanho')) return componentes;
  return componentes.filter((c) => !removidos.includes(c.insumoId));
}

export class ErroEscolha extends Error {
  grupoId: string;
  constructor(grupoId: string, mensagem: string) {
    super(mensagem);
    this.name = 'ErroEscolha';
    this.grupoId = grupoId;
  }
}

export function calcularBaixa(
  item: ItemVenda,
  insumos: Map<string, Insumo>,
  saldos: Map<string, Saldo>,
  referencia: string,
  ctx: Contexto,
): { movimentos: Movimento[]; avisos: Aviso[] } {
  const componentes = componentesDaUnidade(item);
  const peso = item.pesoGramas;
  if (peso !== undefined && !(Number.isInteger(peso) && peso > 0)) throw new Error(`Peso inválido: ${peso}`);
  // Soma por insumo, na ordem da primeira aparição. Por quilo: cada componente sai ficha × gramas ÷ 1000 arredondado à
  // unidade do insumo (gramas, ml ou un inteiros), para o estoque não acumular frações (1000 × 679 ÷ 1000 = 679 exato).
  const totais = new Map<string, number>();
  for (const c of componentes) {
    const q = peso === undefined ? c.quantidade * item.quantidade : Math.round((c.quantidade * item.quantidade * peso) / 1000);
    totais.set(c.insumoId, (totais.get(c.insumoId) ?? 0) + q);
  }
  return baixarTotais(totais, insumos, saldos, 'venda', referencia, ctx);
}

/**
 * O que sai do estoque por unidade vendida (fixos, depois as opções escolhidas na ordem dos grupos, sem o que o cliente
 * tirou), validando a quantidade e as escolhas (lança ErroEscolha).
 */
export function componentesDaUnidade(item: ItemVenda): ComponenteFicha[] {
  if (!Number.isInteger(item.quantidade) || item.quantidade <= 0) {
    throw new Error(`Quantidade inválida: ${item.quantidade}`);
  }
  const { ficha } = item.produto;

  for (const grupoId of Object.keys(item.escolhas)) {
    if (!ficha.grupos.some((g) => g.id === grupoId)) {
      throw new ErroEscolha(grupoId, `Grupo desconhecido: ${grupoId}`);
    }
  }

  // Componentes em ordem determinística: fixos, depois grupos na ordem do produto.
  const componentes: ComponenteFicha[] = [...semRemovidos(ficha.fixos, item.removidos, null)];
  for (const grupo of ficha.grupos) {
    const escolhidas = item.escolhas[grupo.id] ?? [];
    if (escolhidas.length < grupo.min || escolhidas.length > grupo.max) {
      throw new ErroEscolha(grupo.id, `Escolha ${grupo.min} em ${grupo.nome}`);
    }
    for (const opcaoId of escolhidas) {
      const opcao = grupo.opcoes.find((o) => o.id === opcaoId);
      if (!opcao) throw new ErroEscolha(grupo.id, `Opção ${opcaoId} não existe em ${grupo.nome}`);
      componentes.push(...semRemovidos(opcao.componentes, item.removidos, grupo));
    }
  }
  return componentes;
}

/**
 * Baixa do estoque o total de cada insumo (na ordem do mapa), com o `tipo` dado: simples tira da parte principal;
 * garrafa (total em ml) tira da parte aberta, abrindo garrafas fechadas enquanto faltar. Nunca bloqueia: saldo
 * negativo vira aviso, e insumo inexistente, inativo ou garrafa sem volume é pulado com aviso.
 */
export function baixarTotais(
  totais: Map<string, number>,
  insumos: Map<string, Insumo>,
  saldos: Map<string, Saldo>,
  tipo: 'venda' | 'producao',
  referencia: string,
  ctx: Contexto,
): { movimentos: Movimento[]; avisos: Aviso[] } {
  const movimentos: Movimento[] = [];
  const avisos: Aviso[] = [];
  const mov = (insumoId: string, parte: Movimento['parte'], quantidade: number, t: TipoMovimento): void => {
    movimentos.push({
      id: ctx.novoId(), lojaId: ctx.lojaId, insumoId, parte, quantidade, tipo: t,
      custoUnitarioCentavos: null, custoTotalCentavos: null, referencia, aparelho: ctx.aparelho, criadoEm: ctx.agora,
    });
  };

  for (const [insumoId, total] of totais) {
    const insumo = insumos.get(insumoId);
    const volume = insumo?.volumeMl;
    const invalido = !insumo || !insumo.ativo ||
      (insumo.tipo === 'garrafa' && (volume == null || !(volume > 0)));
    if (invalido || !insumo) {
      avisos.push({ tipo: 'insumo_inexistente', insumoId });
      continue;
    }
    const atual = saldos.get(insumoId) ?? { insumoId, principal: 0, abertaMl: 0 };

    if (insumo.tipo === 'simples') {
      mov(insumoId, 'principal', -total, tipo);
      if (atual.principal - total < 0) avisos.push({ tipo: 'estoque_negativo', insumoId });
      continue;
    }

    const vol = volume as number;
    let fechadas = atual.principal;
    let aberta = atual.abertaMl;
    while (aberta < total && fechadas > 0) {
      mov(insumoId, 'principal', -1, 'abertura_garrafa');
      mov(insumoId, 'aberta', vol, 'abertura_garrafa');
      fechadas -= 1;
      aberta += vol;
    }
    mov(insumoId, 'aberta', -total, tipo);
    if (aberta - total < 0) avisos.push({ tipo: 'garrafa_sem_estoque', insumoId });
  }

  return { movimentos, avisos };
}
