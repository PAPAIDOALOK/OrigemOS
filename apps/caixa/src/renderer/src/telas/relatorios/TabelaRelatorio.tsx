import { useState } from 'react';
import { msgErro } from '@origem/ui';
import { Traco } from '../financeiro/pecas';
import { registros } from './dados';
import { celulaNegativa, dadosDoPdf, dinheiro, exportarCsv, textoCelula, type CardRelatorio, type DadosTabela } from './exportar';
import type { PeriodoRelatorio } from '@origem/core';

const DOWNLOAD = 'M12 3v12M7 10l5 5 5-5M4 21h16';
const DOCUMENTO = 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h8';

/**
 * A tabela do print ("Todas as vendas"): título e subtítulo à esquerda, "N registro(s)" e o total à direita; sem linhas,
 * "Sem registros no período." (ou `vazio`). `aoAbrir`: clicar na linha (ou Enter nela) abre o detalhe. `semCabeca`: só
 * a tabela (quem chama já pôs o título, como nas seções de Mesas). Dinheiro negativo fica em vermelho.
 */
export function TabelaRelatorio({ tabela, aoAbrir, semCabeca = false, vazio = 'Sem registros no período.' }: {
  tabela: DadosTabela; aoAbrir?: (indice: number) => void; semCabeca?: boolean; vazio?: string;
}) {
  const t = tabela;
  return (
    <section className={`rel-tabela${semCabeca && t.linhas.length === 0 ? ' rel-tabela-vazia' : ''}`} aria-label={semCabeca ? undefined : t.titulo}>
      {!semCabeca && <div className="rel-tabela-cabeca">
        <div>
          <h3>{t.titulo}</h3>
          <p>{t.subtitulo}</p>
        </div>
        <div className="rel-tabela-total">
          <span>{registros(t.linhas.length)}</span>
          {t.totalCentavos !== null && <strong>{dinheiro(t.totalCentavos)}</strong>}
        </div>
      </div>}
      {t.linhas.length === 0 ? <p className="rel-vazio">{vazio}</p> : (
        <div className="rel-rolagem">
          <table>
            <thead>
              <tr>{t.colunas.map((c) => <th key={c.rotulo} className={c.tipo && c.tipo !== 'texto' ? 'rel-num' : undefined}>{c.rotulo}</th>)}</tr>
            </thead>
            <tbody>
              {t.linhas.map((l, k) => (
                <tr key={k} className={[t.riscadas?.[k] ? 'rel-riscada' : '', aoAbrir ? 'rel-clicavel' : ''].filter(Boolean).join(' ') || undefined}
                  tabIndex={aoAbrir ? 0 : undefined} onClick={aoAbrir ? () => aoAbrir(k) : undefined}
                  onKeyDown={aoAbrir ? (e) => { if (e.key === 'Enter') aoAbrir(k); } : undefined}>
                  {l.map((c, i) => {
                    const tipo = t.colunas[i]?.tipo;
                    const classe = [tipo && tipo !== 'texto' ? 'rel-num' : '', celulaNegativa(c, tipo) ? 'rel-negativo' : ''].filter(Boolean).join(' ');
                    return <td key={i} className={classe || undefined}>{textoCelula(c, tipo)}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/**
 * `Exportar CSV` · `Exportar PDF` (a tabela visível; o PDF é feito e salvo pelo main). `outras`: tabelas que só o PDF
 * leva, depois da principal (o CSV é sempre a principal).
 */
export function BarraExportar({ aba, periodo, textoPeriodo, cards, tabela, outras = [] }: {
  aba: string; periodo: PeriodoRelatorio | null; textoPeriodo: string; cards: readonly CardRelatorio[]; tabela: DadosTabela;
  outras?: readonly DadosTabela[];
}) {
  const [gerando, setGerando] = useState(false);
  const [recado, setRecado] = useState<{ texto: string; erro: boolean } | null>(null);
  async function pdf() {
    if (gerando) return;
    setGerando(true);
    setRecado(null);
    try {
      const caminho = await window.api.exportarPdfRelatorio(dadosDoPdf(aba, textoPeriodo, cards, tabela, outras));
      if (caminho !== null) setRecado({ texto: 'PDF salvo.', erro: false });
    } catch (e) {
      setRecado({ texto: msgErro(e), erro: true });
    } finally {
      setGerando(false);
    }
  }
  return (
    <div className="rel-exportar">
      {recado && <span className={recado.erro ? 'erro' : 'ok'} role={recado.erro ? 'alert' : 'status'}>{recado.texto}</span>}
      <button type="button" className="rel-link" onClick={() => exportarCsv(aba, periodo, tabela)}><Traco d={DOWNLOAD} />Exportar CSV</button>
      <button type="button" className="rel-link" disabled={gerando} onClick={() => void pdf()}><Traco d={DOCUMENTO} />Exportar PDF</button>
    </div>
  );
}
