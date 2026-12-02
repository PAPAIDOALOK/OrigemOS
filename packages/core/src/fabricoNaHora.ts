import type { ComponenteFicha, FichaTecnica, GrupoEscolha, OpcaoEscolha, Produto, Unidade } from './tipos';

/** Um tamanho do produto: quanto tem (na unidade), a embalagem dele e o preço de balcão. */
export interface TamanhoFabrico { nome: string; quantidade: number; embalagem: ComponenteFicha | null; precoCentavos: number }
/** Um adicional: o que sai do estoque quando o cliente pede e quanto custa a mais. */
export interface AdicionalFabrico { nome: string; componentes: ComponenteFicha[]; precoCentavos: number }
/** O que o assistente Fabrico na hora junta: a receita de uma unidade, os tamanhos ([0] = a unidade) e os adicionais. */
export interface FabricoNaHora {
  unidade: Unidade; quantidadeUnidade: number; receita: ComponenteFicha[]; removiveis: string[];
  tamanhos: TamanhoFabrico[]; adicionais: AdicionalFabrico[];
}

export const GRUPO_TAMANHO = 'fabrico:tamanho';
export const GRUPO_ADICIONAIS = 'fabrico:adicionais';

const copia = (c: ComponenteFicha): ComponenteFicha => ({ insumoId: c.insumoId, quantidade: c.quantidade });
const vezes = (cs: ComponenteFicha[], fator: number): ComponenteFicha[] =>
  cs.map((c) => ({ insumoId: c.insumoId, quantidade: c.quantidade * fator }));
/** Tira o ruído da conta em ponto flutuante (200 × 4/3 ÷ 4/3 = 200,00000000000003). */
const limpo = (x: number): number => Math.round(x * 1e9) / 1e9;
/** o nome de um tamanho deixado em branco: a quantidade com vírgula e a unidade ("500 ml", "0,5 un") */
export const nomePadraoDoTamanho = (quantidade: number, unidade: Unidade): string => `${String(quantidade).replace('.', ',')} ${unidade}`;
const nomeDoTamanho = (t: TamanhoFabrico, unidade: Unidade): string => t.nome.trim() || nomePadraoDoTamanho(t.quantidade, unidade);

/** Ids derivados do nome (estáveis entre uma edição e outra); nome repetido ganha " (2)", " (3)"... */
function idsPeloNome(prefixo: string, nomes: string[]): string[] {
  const usados = new Set<string>();
  return nomes.map((nome) => {
    let id = `${prefixo}:${nome}`;
    for (let k = 2; usados.has(id); k++) id = `${prefixo}:${nome} (${k})`;
    usados.add(id);
    return id;
  });
}

/**
 * Monta a ficha técnica de um produto feito na hora:
 * - a receita é a de uma unidade (`quantidadeUnidade`); os fixos são a receita do primeiro tamanho
 *   (receita × tamanho₀/unidade);
 * - com mais de um tamanho, o grupo `tamanho` (escolha 1): a opção do primeiro leva só a embalagem dele, e as outras o
 *   que falta além do primeiro (receita × (tamanho − tamanho₀)/unidade) mais a embalagem delas, cobrando a diferença
 *   de preço. Os tamanhos crescem do menor para o maior, então nenhuma opção tem quantidade negativa;
 * - com um tamanho só, não há grupo e a embalagem vai junto dos fixos, no fim;
 * - os adicionais viram o grupo `adicionais` (opcional, até todos).
 * O preço do produto é o do primeiro tamanho.
 */
export function montarFichaFabricoNaHora(f: FabricoNaHora): { ficha: FichaTecnica; precoCentavos: number } {
  const primeiro = f.tamanhos[0];
  if (!primeiro || !(primeiro.quantidade > 0)) throw new Error('Informe o tamanho');
  if (!(f.quantidadeUnidade > 0)) throw new Error('Informe quanto tem uma unidade');
  for (let k = 1; k < f.tamanhos.length; k++) {
    if (!(f.tamanhos[k]!.quantidade > f.tamanhos[k - 1]!.quantidade)) throw new Error('Os tamanhos devem crescer do menor para o maior');
  }
  if (f.adicionais.some((a) => a.nome.trim() === '')) throw new Error('Dê um nome ao adicional');
  const receita = f.receita.map(copia);
  const naReceita = new Set(receita.map((c) => c.insumoId));
  const removiveis = [...new Set(f.removiveis)].filter((id) => naReceita.has(id));
  const grupos: GrupoEscolha[] = [];
  const fixos = vezes(receita, primeiro.quantidade / f.quantidadeUnidade);

  if (f.tamanhos.length > 1) {
    const nomes = f.tamanhos.map((t) => nomeDoTamanho(t, f.unidade));
    const ids = idsPeloNome('tamanho', nomes);
    const opcoes: OpcaoEscolha[] = f.tamanhos.map((t, k) => {
      const aMais = k === 0 ? [] : vezes(receita, (t.quantidade - primeiro.quantidade) / f.quantidadeUnidade)
        .filter((c) => c.quantidade !== 0);
      return {
        id: ids[k]!, nome: nomes[k]!, componentes: [...aMais, ...(t.embalagem ? [copia(t.embalagem)] : [])],
        acrescimoCentavos: k === 0 ? 0 : t.precoCentavos - primeiro.precoCentavos,
      };
    });
    grupos.push({ id: GRUPO_TAMANHO, nome: 'Tamanho', min: 1, max: 1, opcoes, papel: 'tamanho' });
  } else if (primeiro.embalagem) {
    fixos.push(copia(primeiro.embalagem));
  }

  if (f.adicionais.length > 0) {
    const ids = idsPeloNome('adicional', f.adicionais.map((a) => a.nome.trim()));
    grupos.push({
      id: GRUPO_ADICIONAIS, nome: 'Adicionais', min: 0, max: f.adicionais.length, papel: 'adicionais',
      opcoes: f.adicionais.map((a, k) => ({
        id: ids[k]!, nome: a.nome.trim(), componentes: a.componentes.map(copia), acrescimoCentavos: a.precoCentavos,
      })),
    });
  }

  return {
    ficha: {
      fixos, grupos, removiveis,
      fabrico: {
        unidade: f.unidade, quantidadeUnidade: f.quantidadeUnidade,
        tamanhos: f.tamanhos.map((t) => ({
          nome: nomeDoTamanho(t, f.unidade), quantidade: t.quantidade, embalagem: t.embalagem ? copia(t.embalagem) : null,
        })),
      },
    },
    precoCentavos: primeiro.precoCentavos,
  };
}

/** mesma quantidade, perdoando o ruído do ponto flutuante de dividir e multiplicar de novo */
const quase = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
const mesmos = (a: readonly ComponenteFicha[], b: readonly ComponenteFicha[]): boolean =>
  a.length === b.length && a.every((c, k) => c.insumoId === b[k]!.insumoId && quase(c.quantidade, b[k]!.quantidade));

/**
 * Lê de volta o que o assistente montou (para editar). null se a ficha não veio do assistente, ou se foi mexida fora
 * dele: a leitura é estrita — montar de novo o que foi lido tem de dar os mesmos fixos, as mesmas opções de tamanho
 * (a parte a mais e a embalagem) e o grupo de adicionais no formato dele. Assim, editar no assistente nunca perde nada.
 */
export function lerFichaFabricoNaHora(p: Produto): FabricoNaHora | null {
  const { ficha } = p;
  const medidas = ficha.fabrico;
  if (!medidas || medidas.tamanhos.length === 0) return null;
  const grupoTamanho = ficha.grupos.find((g) => g.papel === 'tamanho');
  const grupoAdicionais = ficha.grupos.find((g) => g.papel === 'adicionais');
  const varios = medidas.tamanhos.length > 1;
  if (varios ? grupoTamanho?.opcoes.length !== medidas.tamanhos.length : grupoTamanho !== undefined) return null;

  const embalagemNosFixos = !varios && medidas.tamanhos[0]!.embalagem !== null;
  if (embalagemNosFixos && ficha.fixos.length === 0) return null;
  const fator = medidas.tamanhos[0]!.quantidade / medidas.quantidadeUnidade;
  if (!(fator > 0)) return null;
  const receita = (embalagemNosFixos ? ficha.fixos.slice(0, -1) : ficha.fixos)
    .map((c) => ({ insumoId: c.insumoId, quantidade: limpo(c.quantidade / fator) }));

  const lido: FabricoNaHora = {
    unidade: medidas.unidade, quantidadeUnidade: medidas.quantidadeUnidade, receita,
    removiveis: [...(ficha.removiveis ?? [])],
    tamanhos: medidas.tamanhos.map((t, k) => {
      const opcao = grupoTamanho?.opcoes[k];
      return {
        nome: opcao?.nome ?? t.nome, quantidade: t.quantidade, embalagem: t.embalagem ? copia(t.embalagem) : null,
        precoCentavos: p.precoCentavos + (opcao?.acrescimoCentavos ?? 0),
      };
    }),
    adicionais: (grupoAdicionais?.opcoes ?? []).map((o) => ({
      nome: o.nome, componentes: o.componentes.map(copia), precoCentavos: o.acrescimoCentavos,
    })),
  };

  // conferir: o que o assistente montaria com o que foi lido tem de ser o que está gravado
  let refeita: FichaTecnica;
  try {
    refeita = montarFichaFabricoNaHora(lido).ficha;
  } catch {
    return null;
  }
  if (!mesmos(refeita.fixos, ficha.fixos)) return null;
  if (grupoTamanho) {
    const novo = refeita.grupos.find((g) => g.papel === 'tamanho')!;
    if (grupoTamanho.min !== 1 || grupoTamanho.max !== 1) return null;
    if (!novo.opcoes.every((o, k) => mesmos(o.componentes, grupoTamanho.opcoes[k]!.componentes))) return null;
    if (grupoTamanho.opcoes[0]!.acrescimoCentavos !== 0) return null;
  }
  if (grupoAdicionais) {
    const { opcoes } = grupoAdicionais;
    if (grupoAdicionais.min !== 0 || grupoAdicionais.max !== opcoes.length || opcoes.length === 0) return null;
    if (opcoes.some((o) => o.nome.trim() === '' || !(o.acrescimoCentavos >= 0))) return null;
  }
  if (ficha.grupos.filter((g) => g.papel === 'tamanho').length > 1 || ficha.grupos.filter((g) => g.papel === 'adicionais').length > 1) return null;
  return lido;
}
