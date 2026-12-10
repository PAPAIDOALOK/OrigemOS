// O tema da loja no celular do garçom: as variáveis vêm de GET /api/tema e o sol/lua vale só neste aparelho.
// Sem tema salvo (ou com o caixa fora do ar) ficam as variáveis do estilo.css.
import { useTemaDaLoja, type TemaDaLoja } from '@origem/ui';
import type { Cliente } from './cliente';

export const CHAVE_TEMA = 'origem.garcom.tema';

export type TemaGarcom = TemaDaLoja;

/** O tema da loja no celular do garçom; o aviso `tema` do WebSocket chama `recarregarTema` (ver App.tsx). */
export function useTema(cliente: Cliente): TemaGarcom {
  return useTemaDaLoja({ chave: CHAVE_TEMA, padrao: 'sistema', buscar: () => cliente.tema() });
}

export function BotaoTema({ escuro, aoTrocar }: { escuro: boolean; aoTrocar: () => void }) {
  return (
    <button type="button" className="botao-tema" aria-label={escuro ? 'Usar tema claro' : 'Usar tema escuro'} onClick={aoTrocar}>
      {escuro
        ? <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" /></svg>
        : <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" /></svg>}
    </button>
  );
}
