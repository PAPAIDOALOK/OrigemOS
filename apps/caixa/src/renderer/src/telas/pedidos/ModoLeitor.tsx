import { useId, useState } from 'react';
import { Icone } from '../../casca/Menu';
import { LeitorCelular } from './LeitorCelular';
import { ativarLeitor, desativarLeitor, useEstadoLeitor } from './leitorKanban';

type Aba = 'kanban' | 'celular';

/**
 * Modo leitor status (prints `Leitor Kanban.PNG` e `Leitor pelo Celular.PNG`): o selo diz se o leitor está ativo neste
 * computador. LEITOR KANBAN ativa ou desativa o leitor deste computador; LEITOR NO CELULAR mostra o QR que liga o celular
 * à página do leitor (câmera), servida pelo caixa em HTTPS.
 */
export function ModoLeitor({ aoFechar }: { aoFechar: () => void }) {
  const { ativo } = useEstadoLeitor();
  const [aba, setAba] = useState<Aba>('kanban');
  const id = useId();
  const abas: readonly { aba: Aba; nome: string }[] = [{ aba: 'kanban', nome: 'LEITOR KANBAN' }, { aba: 'celular', nome: 'LEITOR NO CELULAR' }];
  return (
    <div className="ped-fundo" onMouseDown={(e) => { if (e.target === e.currentTarget) aoFechar(); }}>
      <div className="ped-janela leitor-janela" role="dialog" aria-modal="true" aria-labelledby={`${id}-t`}
        onKeyDown={(e) => { if (e.key === 'Escape') aoFechar(); }}>
        <div className="leitor-cabeca">
          <h3 id={`${id}-t`}>Modo leitor status</h3>
          <span className={`leitor-selo${ativo ? ' ativo' : ''}`}>{ativo ? 'ATIVO' : 'INATIVO'}</span>
        </div>
        <p className="leitor-subtitulo">Leia o código de barras impresso no pedido e ele avança para o próximo status</p>
        <div className="leitor-abas" role="tablist" aria-label="Modo leitor status">
          {abas.map((a) => (
            <button key={a.aba} type="button" role="tab" id={`${id}-${a.aba}`} aria-selected={aba === a.aba} aria-controls={`${id}-painel`}
              className={aba === a.aba ? 'ativa' : ''} onClick={() => setAba(a.aba)}>{a.nome}</button>
          ))}
        </div>
        <div className="leitor-painel" role="tabpanel" id={`${id}-painel`} aria-labelledby={`${id}-${aba}`}>
          {aba === 'kanban' ? (
            <>
              <p className="leitor-como">Como funciona</p>
              <ul className="leitor-itens">
                <li><Icone nome="monitor" /><span>A ativação vale só para <strong>este computador</strong>. Cada terminal ativa o seu leitor.</span></li>
                <li><Icone nome="teclado" /><span>O leitor precisa ser USB ou Bluetooth no modo <strong>teclado (HID)</strong> — sem app dedicado.</span></li>
                <li><Icone nome="pausarCirculo" /><span>Qualquer ação manual no sistema <strong>pausa</strong> a escuta. Reative por aqui ou pela faixa verde.</span></li>
                <li><Icone nome="seta" /><span>A leitura sempre avança o pedido para o <strong>próximo status</strong> configurado para o tipo de venda.</span></li>
              </ul>
            </>
          ) : (
            <LeitorCelular />
          )}
        </div>
        <div className="ped-janela-botoes leitor-botoes">
          {aba === 'kanban' ? (
            <>
              <button type="button" className="leitor-texto" onClick={aoFechar}>CANCELAR</button>
              {ativo
                ? <button type="button" className="ped-primario" onClick={() => { desativarLeitor(); aoFechar(); }}>DESATIVAR NESTE COMPUTADOR</button>
                : <button type="button" className="ped-primario" onClick={() => { ativarLeitor(); aoFechar(); }}>ATIVAR NESTE COMPUTADOR</button>}
            </>
          ) : (
            <button type="button" className="leitor-texto" onClick={aoFechar}>FECHAR</button>
          )}
        </div>
      </div>
    </div>
  );
}
