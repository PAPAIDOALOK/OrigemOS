import { JanelaPedidos } from './Configurar';

/** Modo leitor status: em construção (a Task 3 troca esta janela pelo modal do print). */
export function LeitorStatus({ aoFechar }: { aoFechar: () => void }) {
  return (
    <JanelaPedidos titulo="Modo leitor status" aoFechar={aoFechar}>
      <p className="ped-apagado">Em construção. Em breve o leitor avança os pedidos por aqui.</p>
      <div className="ped-janela-botoes">
        <button type="button" className="ped-secundario" onClick={aoFechar}>Fechar</button>
      </div>
    </JanelaPedidos>
  );
}
