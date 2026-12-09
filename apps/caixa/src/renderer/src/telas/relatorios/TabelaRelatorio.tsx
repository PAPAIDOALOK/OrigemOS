import { useState } from 'react';
import { msgErro, reais } from '@origem/ui';
import { Traco } from '../financeiro/pecas';
import { registros } from './dados';
import { dadosDoPdf, exportarCsv, textoCelula, type CardRelatorio, type DadosTabela } from './exportar';
import type { PeriodoRelatorio } from '@origem/core';

const DOWNLOAD = 'M12 3v12M7 10l5 5 5-5M4 21h16';
const DOCUMENTO = 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h8';

/**
 * A tabela do print ("Todas as vendas"): título e subtítulo à esquerda, "N registro(s)" e o total à direita; sem linhas,
 * "Sem registros no período.". `aoAbrir`: clicar na linha (ou Enter nela) abre o detalhe.
 */
export function TabelaRelatorio({ tabela, aoAbrir }: { tabela: DadosTabela; aoAbrir?: (indice: number) => void }) {
  const t = tabela;
  return (
    <section className="rel-tabela" aria-label={t.titulo}>
      <div className="rel-tabela-cabeca">
        <div>
          <h3>{t.titulo}</h3>
          <p>{t.subtitulo}</p>
        </div>
        <div className="rel-tabela-total">
          <span>{registros(t.linhas.length)}</span>
          <strong>{reais(t.totalCentavos)}</strong>
        </div>
      </div>
      {t.linhas.length === 0 ? <p className="rel-vazio">Sem registros no período.</p> : (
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
                    return <td key={i} className={tipo && tipo !== 'texto' ? 'rel-num' : undefined}>{textoCelula(c, tipo)}</td>;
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

/** `Exportar CSV` · `Exportar PDF` (a tabela visível; o PDF é feito e salvo pelo main). */
export function BarraExportar({ aba, periodo, textoPeriodo, cards, tabela }: {
  aba: string; periodo: PeriodoRelatorio | null; textoPeriodo: string; cards: readonly CardRelatorio[]; tabela: DadosTabela;
}) {
  const [gerando, setGerando] = useState(false);
  const [recado, setRecado] = useState<{ texto: string; erro: boolean } | null>(null);
  async function pdf() {
    if (gerando) return;
    setGerando(true);
    setRecado(null);
    try {
      const caminho = await window.api.exportarPdfRelatorio(dadosDoPdf(aba, textoPeriodo, cards, tabela));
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
