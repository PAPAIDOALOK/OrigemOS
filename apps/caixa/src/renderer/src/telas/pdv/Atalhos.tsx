import { useEffect, useRef } from 'react';

export type Atalho = 'F1' | 'F2' | 'F3' | 'F4' | 'Shift+F4' | 'F6' | 'F7' | 'F8' | '*' | 'F9' | 'F10' | 'F11' | 'Esc';

/** O rodapé, na ordem do print: tecla e o que ela faz. */
export const ATALHOS: readonly (readonly [Exclude<Atalho, 'Esc'>, string])[] = [
  ['F1', 'Ajuda'], ['F2', 'Catálogo/Bipe'], ['F3', 'Buscar'], ['F4', 'Finalizar'], ['Shift+F4', 'Orçamento'],
  ['F6', 'Consultar preço'], ['F7', 'Cancelar venda'], ['F8', 'Contas a receber'], ['*', 'Mudar quantidade'],
  ['F9', 'Devolução e troca'], ['F10', 'Fechar caixa'], ['F11', 'Tela cheia'],
];

/** Dentro de um campo de texto só o `*` fica com o campo (vira texto); as teclas F e o Esc não digitam nada e valem. */
const SO_FORA_DO_CAMPO: readonly Atalho[] = ['*'];

function atalhoDe(e: KeyboardEvent): Atalho | null {
  if (e.key === 'Escape') return 'Esc';
  // Alt+F4, Ctrl+F4…: do sistema, não do PDV (só o Shift vale, no Shift+F4)
  if (/^F\d+$/.test(e.key) && (e.ctrlKey || e.altKey || e.metaKey)) return null;
  if (e.key === '*') return '*';
  if (e.key === 'F4' && e.shiftKey) return 'Shift+F4';
  if (/^F([1-9]|1[01])$/.test(e.key) && e.key !== 'F5') return e.key as Atalho;
  return null;
}

/** O foco está num campo que recebe texto (busca, motivo, PIN…), e não num botão ou na página. */
export function emCampo(alvo: EventTarget | null): boolean {
  if (!(alvo instanceof HTMLElement)) return false;
  if (alvo.isContentEditable || alvo instanceof HTMLTextAreaElement || alvo instanceof HTMLSelectElement) return true;
  if (!(alvo instanceof HTMLInputElement)) return false;
  return !['button', 'checkbox', 'radio', 'submit', 'reset'].includes(alvo.type);
}

/** Liga as teclas do PDV na janela inteira enquanto o componente estiver montado. Só a tecla com ação no mapa é tomada. */
export function useAtalhos(mapa: Partial<Record<Atalho, () => void>>): void {
  const ref = useRef(mapa);
  ref.current = mapa;
  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      const atalho = atalhoDe(e);
      if (!atalho) return;
      const acao = ref.current[atalho];
      if (!acao) return;
      if (emCampo(e.target) && SO_FORA_DO_CAMPO.includes(atalho)) return;
      e.preventDefault();
      acao();
    };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, []);
}

/** Rodapé de atalhos do PDV; tocar numa tecla faz o mesmo que apertá-la (a que não vale agora fica apagada). */
export function RodapeAtalhos({ mapa }: { mapa: Partial<Record<Atalho, () => void>> }) {
  return (
    <footer className="pdv-atalhos" aria-label="Atalhos">
      {ATALHOS.map(([tecla, nome]) => (
        <button key={tecla} type="button" className="pdv-atalho" disabled={!mapa[tecla]} onClick={() => mapa[tecla]?.()}>
          <kbd>{tecla}</kbd><span>{nome}</span>
        </button>
      ))}
    </footer>
  );
}
