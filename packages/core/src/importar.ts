import { normalize } from './busca';
import { parseReais } from './dinheiro';
import type { Contexto, GrupoEscolha, Produto } from './tipos';

export interface MapaColunas { nome: string; categoria: string; preco: string; codigo?: string }

export const MAPA_SIMPLES: MapaColunas = { nome: 'Produto', categoria: 'Categoria', preco: 'Preço', codigo: 'Código' };
export const MAPA_SAIPOS: MapaColunas = { nome: 'Descrição', categoria: 'Categoria', preco: 'Preço', codigo: 'Código Saipos' };

type Linha = Record<string, unknown>;

function celula(linha: Linha, coluna: string | undefined): unknown {
  if (coluna === undefined) return undefined;
  const alvo = normalize(coluna);
  for (const chave of Object.keys(linha)) {
    if (normalize(chave) === alvo) return linha[chave];
  }
  return undefined;
}

function texto(v: unknown): string {
  if (v === null || v === undefined) return '';
  return String(v).trim();
}

export function importarCardapio(
  linhas: Linha[],
  existentes: Produto[],
  ctx: Contexto,
  mapa: MapaColunas = MAPA_SIMPLES,
): { novos: Produto[]; atualizados: Produto[]; ignoradas: { linha: number; motivo: string }[] } {
  const novos: Produto[] = [];
  const atualizados: Produto[] = [];
  const ignoradas: { linha: number; motivo: string }[] = [];

  const porChave = new Map<string, Produto>();
  for (const p of existentes) {
    if (p.lojaId !== ctx.lojaId) continue;
    const k = `${normalize(p.categoria)}|${normalize(p.nome)}`;
    if (!porChave.has(k)) porChave.set(k, p);
  }
  const vistas = new Set<string>();

  linhas.forEach((l, i) => {
    const linha = i + 2;
    const nome = texto(celula(l, mapa.nome));
    if (!nome) { ignoradas.push({ linha, motivo: 'Sem nome' }); return; }
    const bruto = celula(l, mapa.preco);
    const preco = typeof bruto === 'string' || typeof bruto === 'number' ? parseReais(bruto) : null;
    if (preco === null || preco < 0) { ignoradas.push({ linha, motivo: 'Preço inválido' }); return; }
    const categoria = texto(celula(l, mapa.categoria));
    if (!categoria) { ignoradas.push({ linha, motivo: 'Sem categoria' }); return; }

    const chave = `${normalize(categoria)}|${normalize(nome)}`;
    if (vistas.has(chave)) { ignoradas.push({ linha, motivo: 'Duplicada na planilha' }); return; }
    vistas.add(chave);

    const existente = porChave.get(chave);
    if (existente) {
      if (existente.precoCentavos !== preco) {
        atualizados.push({ ...existente, precoCentavos: preco, atualizadoEm: ctx.agora });
      }
      return;
    }
    const codigo = texto(celula(l, mapa.codigo));
    novos.push({
      id: ctx.novoId(),
      lojaId: ctx.lojaId,
      nome,
      categoria,
      precoCentavos: preco,
      codigo: codigo || null,
      faixasPreco: [],
      ficha: { fixos: [], grupos: [] },
      ativo: true,
      atualizadoEm: ctx.agora,
    });
  });

  return { novos, atualizados, ignoradas };
}

function precoDe(v: unknown): number | null {
  const p = typeof v === 'string' || typeof v === 'number' ? parseReais(v) : null;
  return p === null || p < 0 ? null : p;
}

interface PratoLinha { linha: number; nome: string; categoria: string; tamanho: string; preco: number; codigo: string; ativo: boolean }

export interface ResumoImportacao { produtos: number; categorias: number; grupos: number; opcoes: number }

export function importarExportSaipos(
  linhas: Linha[],
  existentes: Produto[],
  ctx: Contexto,
): { novos: Produto[]; atualizados: Produto[]; ignoradas: { linha: number; motivo: string }[]; resumo: ResumoImportacao } {
  const ignoradas: { linha: number; motivo: string }[] = [];
  const atualizados: Produto[] = [];
  const M = MAPA_SAIPOS;

  const porChaveExistente = new Map<string, Produto>();
  for (const p of existentes) {
    if (p.lojaId !== ctx.lojaId) continue;
    const k = `${normalize(p.categoria)}|${normalize(p.nome)}`;
    if (!porChaveExistente.has(k)) porChaveExistente.set(k, p);
  }

  // Passo 1: PRATOs agrupados por chave (ordem de primeira aparição).
  const grupos = new Map<string, { unico: PratoLinha | null; tamanhos: PratoLinha[] }>();
  const complementos: { linha: number; l: Linha }[] = [];

  linhas.forEach((l, i) => {
    const linha = i + 2;
    const tipo = normalize(texto(celula(l, 'Tipo')));
    if (tipo === 'complemento') { complementos.push({ linha, l }); return; }
    if (tipo !== 'prato') { ignoradas.push({ linha, motivo: 'Tipo desconhecido' }); return; }
    const nome = texto(celula(l, M.nome));
    if (!nome) { ignoradas.push({ linha, motivo: 'Sem nome' }); return; }
    const categoria = texto(celula(l, M.categoria));
    if (!categoria) { ignoradas.push({ linha, motivo: 'Sem categoria' }); return; }
    const preco = precoDe(celula(l, M.preco));
    if (preco === null) { ignoradas.push({ linha, motivo: 'Preço inválido' }); return; }
    const tamanho = texto(celula(l, 'Tamanho'));
    const nt = normalize(tamanho);
    const comTamanho = nt !== '' && nt !== normalize('Único') && nt !== 'diversos';
    const prato: PratoLinha = {
      linha, nome, categoria, tamanho, preco, codigo: texto(celula(l, M.codigo)),
      ativo: normalize(texto(celula(l, 'Inativo'))) !== 'inativo',
    };
    const chave = `${normalize(categoria)}|${normalize(nome)}`;
    const g = grupos.get(chave);
    if (!g) {
      grupos.set(chave, comTamanho ? { unico: null, tamanhos: [prato] } : { unico: prato, tamanhos: [] });
      return;
    }
    if (comTamanho && g.unico === null && !g.tamanhos.some((t) => normalize(t.tamanho) === nt)) {
      g.tamanhos.push(prato);
      return;
    }
    ignoradas.push({ linha, motivo: 'Duplicada na planilha' });
  });

  // Passo 2: monta produtos.
  const novos: Produto[] = [];
  const porCodigo = new Map<string, Produto>();
  for (const [chave, g] of grupos) {
    const principal = g.unico ?? g.tamanhos.reduce((a, b) => (b.preco < a.preco ? b : a));
    const existente = porChaveExistente.get(chave);
    if (existente) {
      if (existente.precoCentavos !== principal.preco) {
        atualizados.push({ ...existente, precoCentavos: principal.preco, atualizadoEm: ctx.agora });
      }
      continue;
    }
    const grupoTamanho: GrupoEscolha[] = g.unico
      ? []
      : [{
          id: ctx.novoId(), nome: 'Tamanho', min: 1, max: 1,
          opcoes: g.tamanhos.map((t) => ({ id: ctx.novoId(), nome: t.tamanho, componentes: [], acrescimoCentavos: t.preco - principal.preco })),
        }];
    const produto: Produto = {
      id: ctx.novoId(), lojaId: ctx.lojaId, nome: principal.nome, categoria: principal.categoria,
      precoCentavos: principal.preco, codigo: principal.codigo || null, faixasPreco: [],
      ficha: { fixos: [], grupos: grupoTamanho }, ativo: principal.ativo, atualizadoEm: ctx.agora,
    };
    novos.push(produto);
    for (const p of g.unico ? [g.unico] : g.tamanhos) if (p.codigo) porCodigo.set(p.codigo, produto);
  }

  // Passo 3: complementos.
  const multi = new Set<GrupoEscolha>();
  for (const { linha, l } of complementos) {
    const codigoCompleto = texto(celula(l, M.codigo));
    const pai = porCodigo.get(codigoCompleto.split('.')[0] ?? '');
    if (!pai) { ignoradas.push({ linha, motivo: 'Complemento sem produto' }); continue; }
    const preco = precoDe(celula(l, M.preco));
    if (preco === null) { ignoradas.push({ linha, motivo: 'Preço inválido' }); continue; }
    const comp = texto(celula(l, 'Complemento'));
    const corte = comp.indexOf(' - ');
    const nomeGrupo = corte < 0 ? '' : comp.slice(0, corte).trim();
    const nomeOpcao = corte < 0 ? '' : comp.slice(corte + 3).trim();
    if (!nomeGrupo || !nomeOpcao) { ignoradas.push({ linha, motivo: 'Complemento inválido' }); continue; }
    let grupo = pai.ficha.grupos.find((x) => x.nome === nomeGrupo);
    if (!grupo) {
      grupo = { id: ctx.novoId(), nome: nomeGrupo, min: 0, max: 1, opcoes: [] };
      pai.ficha.grupos.push(grupo);
      const n = normalize(nomeGrupo);
      if (nomeGrupo.trimStart().startsWith('+') || n.startsWith('add') || n.startsWith('acompanhamentos') || n.startsWith('complementos')) multi.add(grupo);
    }
    grupo.opcoes.push({ id: ctx.novoId(), nome: nomeOpcao, componentes: [], acrescimoCentavos: preco });
    if (multi.has(grupo)) grupo.max = grupo.opcoes.length;
  }

  const resumo: ResumoImportacao = {
    produtos: novos.length,
    categorias: new Set(novos.map((p) => normalize(p.categoria))).size,
    grupos: novos.reduce((s, p) => s + p.ficha.grupos.length, 0),
    opcoes: novos.reduce((s, p) => s + p.ficha.grupos.reduce((t, g) => t + g.opcoes.length, 0), 0),
  };
  return { novos, atualizados, ignoradas, resumo };
}
