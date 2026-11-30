import { useRef, useState, type ChangeEvent } from 'react';
import type { Aviso } from '@origem/core';
import { msgErro } from '@origem/ui';
import { HistoricoCompras } from './Compras';
import { NovaCompra, type Conferencia } from './NovaCompra';
import { usePagina } from '../../casca/navegacao';
import './compras.css';

/** Lê o arquivo como texto (FileReader: funciona no Electron e nos testes). */
function lerTexto(arquivo: File): Promise<string> {
  return new Promise((ok, falha) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result ?? ''));
    r.onerror = () => falha(r.error ?? new Error('Não deu para ler o arquivo'));
    r.readAsText(arquivo);
  });
}

/**
 * Lançar nota (print inventory_notas): o cartão "Enviar a nota" abre o seletor de .xml; o XML é lido no caixa
 * (`conferirNota`) e vira a NovaCompra preenchida para conferir e lançar. O arquivo não fica guardado.
 * Embaixo do cartão fica o Histórico das compras e notas (com o Estornar); depois de lançar, a página volta para ele.
 * `avisos`: os de uma compra lançada em outro lugar (ex.: a compra sem nota) que voltou para cá.
 */
export function LancarNota({ restaurando = false, avisos: avisosIniciais = [], aoVoltar }: {
  restaurando?: boolean; avisos?: readonly Aviso[]; aoVoltar: () => void;
}) {
  const [conferencia, setConferencia] = useState<Conferencia | null>(null);
  const [avisos, setAvisos] = useState<readonly Aviso[]>(avisosIniciais);
  const [erro, setErro] = useState<string | null>(null);
  const [lendo, setLendo] = useState(false);
  const arquivo = useRef<HTMLInputElement>(null);
  usePagina('Lançar nota', aoVoltar); // a conferência (NovaCompra) entra por cima com o título dela

  async function escolher(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = ''; // o mesmo arquivo de novo também dispara
    if (!f) return;
    setErro(null);
    setAvisos([]);
    setLendo(true);
    try {
      setConferencia(await window.api.conferirNota(await lerTexto(f)));
    } catch (err) {
      setErro(msgErro(err));
    } finally {
      setLendo(false);
    }
  }

  if (conferencia) {
    return (
      <NovaCompra nota={conferencia} restaurando={restaurando} aoVoltar={() => setConferencia(null)}
        aoLancar={(a) => { setAvisos(a); setConferencia(null); }} />
    );
  }

  return (
    <div className="cmp-nova">
      <section className="cmp-cartao cmp-enviar">
        <span className="cmp-enviar-icone" aria-hidden="true">
          <svg className="icone" viewBox="0 0 24 24"><path d="M12 15V3M7 8l5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" /></svg>
        </span>
        <div className="cmp-enviar-texto">
          <h4>Enviar a nota</h4>
          <p>O XML da nota do fornecedor. O sistema lê os produtos, você confere e lança. O arquivo não fica guardado.</p>
          <p className="cmp-apagado">Foto e PDF: em breve. Por enquanto, envie o XML.</p>
          {erro && <p className="erro" role="alert">{erro}</p>}
        </div>
        <button type="button" className="primario" disabled={lendo} onClick={() => arquivo.current?.click()}>Enviar a nota</button>
        <input ref={arquivo} type="file" accept=".xml" aria-label="Arquivo da nota" className="so-leitor" onChange={(e) => void escolher(e)} />
      </section>
      <HistoricoCompras avisos={avisos} />
    </div>
  );
}
