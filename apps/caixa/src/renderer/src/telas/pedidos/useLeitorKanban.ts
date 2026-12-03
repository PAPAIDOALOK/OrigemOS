import { useEffect, useRef, useState } from 'react';
import { NOME_STATUS } from '@origem/core';
import { msgErro } from '../formato';
import { emCampo } from '../pdv/Atalhos';
import {
  EVENTO_PEDIDO_LIDO, INTERVALO_LEITURA_MS, MIN_DIGITOS_LEITURA, pausarLeitor, useEstadoLeitor, type EstadoLeitor,
} from './leitorKanban';

/** O aviso curto de cada leitura (`vez` muda a cada uma, para o tempo de sumir recomeçar). */
export interface AvisoLeitura { texto: string; erro: boolean; vez: number }
/** Quanto tempo o aviso de uma leitura fica na tela. */
export const AVISO_LEITURA_MS = 4000;
/** Marca a faixa do leitor: o clique nela não pausa a escuta. */
export const ATRIBUTO_FAIXA = 'data-faixa-leitor';

/**
 * Escuta do leitor Kanban (leitor USB/Bluetooth em modo teclado), na janela inteira enquanto está ativo e sem pausa.
 * Uma leitura é: dígitos com menos de `INTERVALO_LEITURA_MS` entre as teclas, pelo menos `MIN_DIGITOS_LEITURA`, e o
 * Enter no fim, com o foco fora de um campo de texto. Ela avança o pedido (`avancarPedido`) e mostra um aviso curto.
 * Qualquer outra coisa (tecla digitada à mão, digitar num campo, clique fora da faixa) é ação manual e pausa a escuta.
 */
export function useLeitorKanban(): EstadoLeitor & { aviso: AvisoLeitura | null } {
  const estado = useEstadoLeitor();
  const [aviso, setAviso] = useState<AvisoLeitura | null>(null);
  const vez = useRef(0);
  // a leitura termina depois: o aviso aparece mesmo se a escuta pausou no meio, só não depois de desmontar
  const montado = useRef(true);
  useEffect(() => { montado.current = true; return () => { montado.current = false; }; }, []);
  const ligado = estado.ativo && estado.escutando;

  useEffect(() => {
    if (!ligado) return;
    let lido = '';
    let ultima = 0;
    let espera: ReturnType<typeof setTimeout> | undefined;
    const limpar = () => { lido = ''; clearTimeout(espera); };
    const pausar = () => { limpar(); pausarLeitor(); };
    const mostrar = (texto: string, erro: boolean) => { if (montado.current) setAviso({ texto, erro, vez: ++vez.current }); };

    async function ler(codigo: string) {
      try {
        const a = await window.api.avancarPedido({ numero: codigo, comandoId: crypto.randomUUID() });
        mostrar(`Pedido ${a.pedido.numero} → ${NOME_STATUS[a.para]}`, false);
        window.dispatchEvent(new Event(EVENTO_PEDIDO_LIDO));
      } catch (e) {
        mostrar(msgErro(e), true);
      }
    }

    const aoTeclar = (e: KeyboardEvent) => {
      const agora = Date.now();
      if (emCampo(e.target) || e.ctrlKey || e.altKey || e.metaKey) { pausar(); return; }
      if (/^[0-9]$/.test(e.key)) {
        if (lido !== '' && agora - ultima >= INTERVALO_LEITURA_MS) { pausar(); return; }
        lido += e.key;
        ultima = agora;
        clearTimeout(espera);
        // sem a próxima tecla logo em seguida, foi alguém digitando
        espera = setTimeout(pausar, INTERVALO_LEITURA_MS);
        return;
      }
      if (e.key === 'Enter' && lido.length >= MIN_DIGITOS_LEITURA && agora - ultima < INTERVALO_LEITURA_MS) {
        // o Enter é do leitor: não aperta o botão que estiver com o foco
        e.preventDefault();
        e.stopPropagation();
        const codigo = lido;
        limpar();
        void ler(codigo);
        return;
      }
      pausar();
    };
    const aoClicar = (e: MouseEvent) => {
      if (e.target instanceof Element && e.target.closest(`[${ATRIBUTO_FAIXA}]`)) return;
      pausar();
    };
    window.addEventListener('keydown', aoTeclar, true);
    window.addEventListener('mousedown', aoClicar, true);
    return () => {
      limpar();
      window.removeEventListener('keydown', aoTeclar, true);
      window.removeEventListener('mousedown', aoClicar, true);
    };
  }, [ligado]);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), AVISO_LEITURA_MS);
    return () => clearTimeout(t);
  }, [aviso]);

  return { ...estado, aviso };
}
