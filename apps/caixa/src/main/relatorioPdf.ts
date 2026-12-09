// PDF dos Relatórios: o HTML (função pura) e a impressão por uma janela escondida (printToPDF A4). Nada de Electron
// aqui em tempo de execução: o main injeta a janela, o diálogo e a gravação (facilita testar).
import type { RelatorioPdf, TabelaPdf } from '../shared/api';

const NOME_DA_LOJA = 'Origem Porções';

const escapar = (t: string): string =>
  t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Papel branco: a paleta do PDF em variáveis, como no app (sem cor solta nas regras). */
const ESTILO = `
:root { --papel: #ffffff; --texto: #1c1917; --apagado: #6b6560; --borda: #e2ddd6; --faixa: #f5f2ed; --cor: #e0a106; }
@page { size: A4; margin: 14mm 12mm; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--papel); color: var(--texto); font: 11px/1.4 'Inter', 'Segoe UI', Arial, sans-serif; }
header { display: flex; justify-content: space-between; align-items: flex-end; padding-bottom: 8px; border-bottom: 2px solid var(--cor); margin-bottom: 12px; }
.loja { font-size: 12px; font-weight: 700; color: var(--apagado); }
h1 { margin: 2px 0 0; font-size: 20px; }
.periodo { color: var(--apagado); font-size: 12px; }
.cards { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; }
.card { flex: 1 1 120px; border: 1px solid var(--borda); border-radius: 6px; padding: 8px 10px; }
.card .rotulo { color: var(--apagado); }
.card .valor { font-size: 16px; font-weight: 800; }
.card .nota { color: var(--apagado); font-size: 9.5px; }
.cabeca { display: flex; justify-content: space-between; align-items: flex-end; padding: 8px 10px; background: var(--faixa); border: 1px solid var(--borda); border-bottom: 0; border-radius: 6px 6px 0 0; }
.cabeca h2 { margin: 0; font-size: 13px; }
.cabeca p { margin: 0; color: var(--apagado); font-size: 10px; }
.cabeca .total { text-align: right; }
.cabeca .total strong { display: block; font-size: 13px; }
section + section { margin-top: 14px; }
table { width: 100%; border-collapse: collapse; border: 1px solid var(--borda); }
th, td { text-align: left; padding: 5px 6px; border-bottom: 1px solid var(--borda); vertical-align: top; }
th { color: var(--apagado); font-size: 9.5px; text-transform: uppercase; }
tr { page-break-inside: avoid; }
tr.riscada td { text-decoration: line-through; color: var(--apagado); }
.vazio { padding: 14px 10px; border: 1px solid var(--borda); }
`;

/** Uma tabela com o cabeçalho dela (título, subtítulo, registros e total) ou "Sem registros no período.". */
function secaoTabela(t: TabelaPdf): string {
  const corpo = t.linhas.length === 0
    ? '<div class="vazio">Sem registros no período.</div>'
    : `<table><thead><tr>${t.colunas.map((c) => `<th>${escapar(c)}</th>`).join('')}</tr></thead><tbody>${
      t.linhas.map((l, k) => `<tr${t.riscadas?.[k] ? ' class="riscada"' : ''}>${l.map((c) => `<td>${escapar(c)}</td>`).join('')}</tr>`).join('')
    }</tbody></table>`;
  return `<section><div class="cabeca"><div><h2>${escapar(t.titulo)}</h2><p>${escapar(t.subtitulo)}</p></div>`
    + `<div class="total"><p>${escapar(t.registros)}</p><strong>${escapar(t.total)}</strong></div></div>${corpo}</section>`;
}

/**
 * O HTML do PDF: cabeçalho (Origem Porções, nome da aba, período), os cards, a tabela e as outras tabelas (se houver).
 * Texto sempre escapado.
 */
export function htmlRelatorio(r: RelatorioPdf): string {
  const cards = r.cards.map((c) => `<div class="card"><div class="rotulo">${escapar(c.rotulo)}</div><div class="valor">${escapar(c.valor)}</div>${
    c.nota ? `<div class="nota">${escapar(c.nota)}</div>` : ''}</div>`).join('');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${escapar(`${NOME_DA_LOJA} – ${r.aba}`)}</title><style>${ESTILO}</style></head><body>`
    + `<header><div><div class="loja">${NOME_DA_LOJA}</div><h1>${escapar(r.aba)}</h1></div><div class="periodo">${escapar(r.periodo)}</div></header>`
    + `<section class="cards">${cards}</section>`
    + [r.tabela, ...(r.outrasTabelas ?? [])].map(secaoTabela).join('')
    + '</body></html>';
}

/** O nome sugerido no "Salvar como". */
export const nomeDoPdf = (r: Pick<RelatorioPdf, 'aba'>): string => `Relatório – ${r.aba.replace(/[\\/:*?"<>|]/g, '-')}.pdf`;

/** A janela escondida que imprime (o main a faz com uma BrowserWindow sem preload e sem scripts). */
export interface JanelaPdf {
  /** carrega o HTML (o main grava num arquivo temporário: URL `data:` tem limite de tamanho no Chromium) */
  carregarHtml(html: string): Promise<void>;
  printToPDF(opcoes: { pageSize: 'A4'; printBackground: boolean }): Promise<Uint8Array>;
  destroy(): void;
}

export interface DependenciasPdf {
  criarJanela(): JanelaPdf;
  /** o "Salvar como" (null: o dono cancelou) */
  escolherCaminho(nomeSugerido: string): Promise<string | null>;
  gravar(caminho: string, dados: Uint8Array): Promise<void>;
}

/** Carrega o HTML numa janela escondida, imprime em A4 e grava onde o dono escolher. O caminho, ou null se cancelou. */
export async function salvarRelatorioPdf(html: string, nomeSugerido: string, deps: DependenciasPdf): Promise<string | null> {
  const janela = deps.criarJanela();
  try {
    await janela.carregarHtml(html);
    const pdf = await janela.printToPDF({ pageSize: 'A4', printBackground: true });
    const caminho = await deps.escolherCaminho(nomeSugerido);
    if (caminho === null) return null;
    await deps.gravar(caminho, pdf);
    return caminho;
  } finally {
    janela.destroy();
  }
}
