import {
  normalize, parseReais, saboresPossiveis, type Combinacao, type ComponenteFicha, type FichaTecnica, type GrupoEscolha, type Produto,
} from '@origem/core';
import { dec, positivo } from './Produzir';

/** Contas da tela Nova combinação, sem React: ler um produto para a tela, montar a ficha, puxar dos sabores e validar. */

/** Uma embalagem ou um utensílio: insumo × quantidade (1 por unidade da combinação). */
export interface LinhaInsumo { chave: number; insumoId: string; quantidade: string }
/**
 * Um opcional: a categoria (o grupo de escolha, ex.: "Borda"), o nome da opção, um insumo × quantidade e o preço a mais.
 * `resto`: outros insumos que a opção já tinha (ficam). `idAntigo` / `grupoAntigo`: os ids gravados da opção e do grupo
 * dela (ao editar), para renomear sem trocar o id.
 */
export interface LinhaOpcional {
  chave: number; categoria: string; nome: string; insumoId: string; quantidade: string; preco: string; resto: ComponenteFicha[];
  idAntigo?: string; grupoAntigo?: string;
}
export interface TelaCombinacao {
  nome: string; explicacao: string; categoria: string; categorias: string[]; partes: Combinacao['partes']; preco: Combinacao['preco'];
  embalagens: LinhaInsumo[]; opcionais: LinhaOpcional[]; utensilios: LinhaInsumo[];
}

export const telaVazia = (): TelaCombinacao => ({
  nome: '', explicacao: '', categoria: '', categorias: [], partes: 2, preco: 'mais_cara', embalagens: [], opcionais: [], utensilios: [],
});

/** centavos no campo de preço: 1000 → "10,00" */
export const centavosEmTexto = (c: number): string => (c / 100).toFixed(2).replace('.', ',');
/** preço do opcional digitado: vazio vale 0, senão centavos >= 0, ou null */
export const precoOpcional = (t: string): number | null => {
  if (t.trim() === '') return 0;
  const c = parseReais(t);
  return c === null || c < 0 ? null : c;
};
/** a chave de juntar por nome (sem acento, sem caixa) */
const chaveNome = (t: string): string => normalize(t.trim());

/** Lê uma combinação gravada para a tela: os fixos que são utensílios vão para Utensílios; cada opção de cada grupo vira uma linha. */
export function lerCombinacao(p: Produto, chave: () => number): TelaCombinacao {
  const c = p.ficha.combinacao!;
  const ehUtensilio = new Set(c.utensilios);
  const linha = (x: ComponenteFicha): LinhaInsumo => ({ chave: chave(), insumoId: x.insumoId, quantidade: dec(x.quantidade) });
  return {
    nome: p.nome, explicacao: c.explicacao ?? '', categoria: p.categoria, categorias: [...c.categorias], partes: c.partes, preco: c.preco,
    embalagens: p.ficha.fixos.filter((x) => !ehUtensilio.has(x.insumoId)).map(linha),
    utensilios: p.ficha.fixos.filter((x) => ehUtensilio.has(x.insumoId)).map(linha),
    opcionais: p.ficha.grupos.flatMap((g) => g.opcoes.map((o) => ({
      chave: chave(), categoria: g.nome, nome: o.nome, insumoId: o.componentes[0]?.insumoId ?? '',
      quantidade: o.componentes[0] ? dec(o.componentes[0].quantidade) : '', preco: centavosEmTexto(o.acrescimoCentavos),
      resto: o.componentes.slice(1), idAntigo: o.id, grupoAntigo: g.id,
    }))),
  };
}

/** id que ainda não foi usado: "x", "x (2)", "x (3)"... */
function livre(id: string, usados: Set<string>): string {
  let r = id;
  for (let n = 2; usados.has(r); n++) r = `${id} (${n})`;
  usados.add(r);
  return r;
}

/**
 * Os opcionais em grupos, um por categoria (a mesma categoria, sem olhar acento e caixa, vira um grupo só; min 0, max =
 * quantas opções). Os ids nascem do nome (`combinar:<categoria>` e `combinar:<categoria>:<opção>`), mas o que já
 * existia fica com o id de antes, para as comandas abertas seguirem valendo:
 * - o grupo: o gravado com o mesmo nome; senão o grupo de onde veio a primeira linha (renomear a categoria), se ninguém
 *   o pegou;
 * - a opção: o id dela (renomear a opção), se a linha continua no mesmo grupo; senão a gravada com o mesmo nome.
 */
function gruposDosOpcionais(opcionais: readonly LinhaOpcional[], antigos: readonly GrupoEscolha[]): GrupoEscolha[] {
  const porCategoria = new Map<string, LinhaOpcional[]>();
  for (const o of opcionais) {
    const k = chaveNome(o.categoria);
    porCategoria.set(k, [...(porCategoria.get(k) ?? []), o]);
  }
  const pegos = new Set([...porCategoria.keys()].flatMap((k) => antigos.filter((g) => chaveNome(g.nome) === k).map((g) => g.id)));
  const idsGrupo = new Set<string>();
  return [...porCategoria.entries()].map(([k, ls]) => {
    const nome = ls[0]!.categoria.trim();
    const peloNome = antigos.find((g) => chaveNome(g.nome) === k);
    const daLinha = ls[0]!.grupoAntigo;
    const antigoId = peloNome?.id ?? (daLinha && !pegos.has(daLinha) ? daLinha : undefined);
    if (antigoId) pegos.add(antigoId);
    const antigo = antigos.find((g) => g.id === antigoId);
    const id = livre(antigoId ?? `combinar:${nome}`, idsGrupo);
    const proprios = new Set(ls.filter((o) => o.grupoAntigo === antigoId && o.idAntigo).map((o) => o.idAntigo!));
    const idsOpcao = new Set<string>();
    const opcoes = ls.map((o) => {
      const n = o.nome.trim();
      const mesmo = o.idAntigo && o.grupoAntigo === antigoId && !idsOpcao.has(o.idAntigo) ? o.idAntigo : undefined;
      const peloNomeOp = antigo?.opcoes.find((x) => chaveNome(x.nome) === chaveNome(n) && !idsOpcao.has(x.id) && !proprios.has(x.id))?.id;
      const insumo = o.insumoId === '' ? [] : [{ insumoId: o.insumoId, quantidade: positivo(o.quantidade) }];
      return {
        id: livre(mesmo ?? peloNomeOp ?? `combinar:${nome}:${n}`, idsOpcao), nome: n, componentes: [...insumo, ...o.resto],
        acrescimoCentavos: precoOpcional(o.preco) ?? 0,
      };
    });
    return { id, nome, min: 0, max: opcoes.length, opcoes };
  });
}

/** A ficha da combinação: fixos = embalagens e utensílios (nesta ordem), grupos = os opcionais. Supõe a tela validada. */
export function montarFichaCombinacao(t: TelaCombinacao, antigos: readonly GrupoEscolha[] = []): FichaTecnica {
  const comp = (l: LinhaInsumo): ComponenteFicha => ({ insumoId: l.insumoId, quantidade: positivo(l.quantidade) });
  const explicacao = t.explicacao.trim();
  return {
    fixos: [...t.embalagens.map(comp), ...t.utensilios.map(comp)],
    grupos: gruposDosOpcionais(t.opcionais, antigos),
    combinacao: {
      categorias: [...t.categorias], partes: t.partes, preco: t.preco, utensilios: t.utensilios.map((l) => l.insumoId),
      ...(explicacao ? { explicacao } : {}),
    },
  };
}

/** O que os sabores trazem: a embalagem do primeiro tamanho do Fabrico na hora (sem repetir) e os adicionais (juntados por nome). */
export interface Sugestoes {
  embalagens: ComponenteFicha[];
  opcionais: { categoria: string; nome: string; componentes: ComponenteFicha[]; acrescimoCentavos: number }[];
}
export function sugestoesDosSabores(sabores: readonly Produto[]): Sugestoes {
  const embalagens = new Map<string, ComponenteFicha>();
  const opcionais = new Map<string, Sugestoes['opcionais'][number]>();
  for (const s of sabores) {
    const e = s.ficha.fabrico?.tamanhos[0]?.embalagem;
    if (e && !embalagens.has(e.insumoId)) embalagens.set(e.insumoId, { ...e });
    for (const g of s.ficha.grupos.filter((x) => x.papel === 'adicionais')) {
      for (const o of g.opcoes) {
        const k = chaveNome(o.nome);
        if (!opcionais.has(k)) {
          opcionais.set(k, { categoria: g.nome, nome: o.nome, componentes: o.componentes.map((c) => ({ ...c })), acrescimoCentavos: o.acrescimoCentavos });
        }
      }
    }
  }
  return { embalagens: [...embalagens.values()], opcionais: [...opcionais.values()] };
}

/** O que foi tirado nesta tela (não volta ao remarcar uma categoria): embalagens por insumo, opcionais pelo nome. */
export interface Tirados { embalagens: ReadonlySet<string>; opcionais: ReadonlySet<string> }

/** Junta na tela o que os sabores das categorias marcadas trazem e ainda não está nela nem foi tirado. */
export function puxarDosSabores(t: TelaCombinacao, produtos: readonly Produto[], tirados: Tirados, chave: () => number): TelaCombinacao {
  const sabores = saboresPossiveis({ categorias: t.categorias, partes: t.partes, preco: t.preco, utensilios: [] }, produtos);
  const s = sugestoesDosSabores(sabores);
  const naTela = new Set([...t.embalagens, ...t.utensilios].map((l) => l.insumoId));
  const nomes = new Set(t.opcionais.map((o) => chaveNome(o.nome)));
  return {
    ...t,
    embalagens: [
      ...t.embalagens,
      ...s.embalagens.filter((e) => !naTela.has(e.insumoId) && !tirados.embalagens.has(e.insumoId))
        .map((e) => ({ chave: chave(), insumoId: e.insumoId, quantidade: dec(e.quantidade) })),
    ],
    opcionais: [
      ...t.opcionais,
      ...s.opcionais.filter((o) => !nomes.has(chaveNome(o.nome)) && !tirados.opcionais.has(chaveNome(o.nome))).map((o) => ({
        chave: chave(), categoria: o.categoria, nome: o.nome, insumoId: o.componentes[0]?.insumoId ?? '',
        quantidade: o.componentes[0] ? dec(o.componentes[0].quantidade) : '', preco: centavosEmTexto(o.acrescimoCentavos),
        resto: o.componentes.slice(1),
      })),
    ],
  };
}
export const chaveDoOpcional = (o: LinhaOpcional): string => chaveNome(o.nome);

/** O primeiro problema da tela, na ordem das seções, ou null. */
export function faltaNaCombinacao(t: TelaCombinacao, produtos: readonly Produto[]): string | null {
  if (t.nome.trim() === '') return 'Dê um nome à combinação';
  if (t.categoria.trim() === '') return 'Escolha a categoria do produto';
  const sabores = saboresPossiveis({ categorias: t.categorias, partes: t.partes, preco: t.preco, utensilios: [] }, produtos);
  if (t.categorias.length === 0 || sabores.length < t.partes) return `Marque categorias com pelo menos ${t.partes} sabores`;
  if (t.embalagens.some((l) => Number.isNaN(positivo(l.quantidade)))) return 'Informe a quantidade de cada embalagem';
  if (t.opcionais.some((o) => o.categoria.trim() === '')) return 'Dê uma categoria a cada opcional';
  if (t.opcionais.some((o) => o.nome.trim() === '')) return 'Dê um nome a cada opcional';
  if (t.opcionais.some((o) => o.insumoId !== '' && Number.isNaN(positivo(o.quantidade)))) return 'Informe a quantidade de cada opcional';
  if (t.opcionais.some((o) => precoOpcional(o.preco) === null)) return 'Preço do opcional inválido';
  if (t.utensilios.some((l) => Number.isNaN(positivo(l.quantidade)))) return 'Informe a quantidade de cada utensílio';
  return null;
}
