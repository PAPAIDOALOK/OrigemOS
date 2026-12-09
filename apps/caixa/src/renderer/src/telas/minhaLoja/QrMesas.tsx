import { useCallback, useRef, useState } from 'react';
import { msgErro } from '@origem/ui';
import type { MinhaLojaDados, QrMesa } from '../../../../shared/api';
import { ErroTela } from '../comum';
import { ComGerente } from '../financeiro/Dialogos';
import { useRecarregar } from '../financeiro/pecas';
import { Interruptor } from './pecas';

/**
 * QR das mesas: o QR de cada mesa ativa (o cliente abre o cardápio já naquela mesa), a folha A4 com 6 por página e
 * `Trocar os QRs` (só com o PIN de um gerente: tokens novos, os impressos deixam de valer).
 */
export function QrMesas({ dados, imprimir, ocupado, aoMudar }: {
  dados: MinhaLojaDados; imprimir: () => Promise<void>; ocupado: boolean; aoMudar: () => void | Promise<void>;
}) {
  const [mesas, setMesas] = useState<QrMesa[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [recado, setRecado] = useState<string | null>(null);
  const [trocando, setTrocando] = useState(false);
  const [aceitando, setAceitando] = useState<boolean | null>(null);
  const trocaId = useRef(crypto.randomUUID());
  const configId = useRef(crypto.randomUUID());
  const noAr = dados.endereco !== null;

  const carregar = useCallback(async () => {
    if (!noAr) { setMesas([]); return; }
    try {
      setMesas(await window.api.qrsDasMesas());
      setErro(null);
    } catch (e) {
      setErro(msgErro(e));
    }
  }, [noAr, dados.endereco]);
  const recarregar = useRecarregar(carregar, dados.endereco);

  return (
    <section className="mloja-bloco" aria-labelledby="mloja-mesas-titulo">
      <div className="mloja-bloco-topo">
        <div>
          <h2 id="mloja-mesas-titulo" className="mloja-bloco-titulo">QR das mesas</h2>
          <p className="mloja-bloco-sub">cada mesa tem o seu QR: o cliente pede já na mesa certa</p>
        </div>
        <div className="mloja-bloco-acoes">
          <button type="button" className="primario" disabled={!noAr || ocupado || (mesas?.length ?? 0) === 0} onClick={() => void imprimir()}>Imprimir os QRs das mesas</button>
          <button type="button" disabled={!noAr} onClick={() => setTrocando(true)}>Trocar os QRs</button>
        </div>
      </div>
      <div className="mloja-linha-interruptor">
        <span>Aceitar pedidos pelo QR das mesas</span>
        <Interruptor ligado={dados.config.mesas.aceitarPedidos} nome="Aceitar pedidos pelo QR das mesas" aoMudar={setAceitando} />
      </div>
      {!noAr && <p className="mloja-apagado">O servidor da loja não está no ar.</p>}
      {noAr && mesas?.length === 0 && <p className="mloja-apagado">Nenhuma mesa cadastrada. Cadastre as mesas em Equipe.</p>}
      {mesas && mesas.length > 0 && (
        <ul className="mloja-mesas">
          {mesas.map((m) => (
            <li key={m.mesaId}>
              <img src={m.qrDataUrl} alt={`QR da ${m.nome}`} width={112} height={112} />
              <strong>{m.nome}</strong>
            </li>
          ))}
        </ul>
      )}
      <ErroTela erro={erro} />
      {recado && <p className="ok" role="status">{recado}</p>}
      {trocando && (
        <ComGerente titulo="Trocar os QRs das mesas?" linha="Os QRs impressos deixam de abrir. Imprima os novos depois." botao="Trocar os QRs" motivo={false}
          fazer={async (_m, pin) => { await window.api.trocarQrsDasMesas(trocaId.current, pin); }}
          aoConcluir={async () => {
            trocaId.current = crypto.randomUUID();
            setTrocando(false);
            setRecado('QRs trocados. Imprima os QRs das mesas de novo.');
            await recarregar();
          }}
          aoFechar={() => setTrocando(false)} />
      )}
      {aceitando !== null && (
        <ComGerente titulo={aceitando ? 'Aceitar pedidos pelo QR das mesas?' : 'Parar de aceitar pedidos pelo QR das mesas?'}
          linha="Só um gerente liga ou desliga os pedidos pelo QR." botao="Confirmar" motivo={false}
          fazer={async (_m, pin) => { await window.api.configurarMinhaLoja({ configId: configId.current, parcial: { mesas: { aceitarPedidos: aceitando } } }, pin); }}
          aoConcluir={async () => { configId.current = crypto.randomUUID(); setAceitando(null); await aoMudar(); }}
          aoFechar={() => setAceitando(null)} />
      )}
    </section>
  );
}
