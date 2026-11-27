import { normalize } from './busca';
import { parseReais } from './dinheiro';
import type { Contexto, Produto } from './tipos';

export interface MapaColunas { nome: string; categoria: string; preco: string; codigo?: string }

export const MAPA_SAIPOS: MapaColunas = { nome: 'Produto', categoria: 'Categoria', preco: 'Preço', codigo: 'Código' };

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
  mapa: MapaColunas = MAPA_SAIPOS,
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
