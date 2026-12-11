import { useCallback, useEffect, useState } from 'react';
import { msgErro } from '@origem/ui';
import type { ItemFila } from '../../../shared/api';
import { useAtualizar } from './comum';
import './telas.css';

const ESTADOS: Record<ItemFila['estado'], string> = { pendente: 'Pendente', impresso: 'Impresso', erro: 'Erro' };

/** Pedido pendente há mais que isso conta como parado (a fila roda a cada 3 s; antes disso é só a impressão a caminho). */
export const PARADO_APOS_MS = 10_000;

/**
 * Para o aviso no topo de todas as telas: pedidos da cozinha não vistos que não saíram (com erro, ou pendentes há mais
 * de `PARADO_APOS_MS`) e a mensagem do erro mais recente da fila (cozinha ou caixa). `fila` vem do mais novo ao mais velho.
 */
export function resumoFila(fila: ItemFila[], agora: number): { semImprimir: number; erro: string | null } {
  const abertas = fila.filter((i) => !i.visto && i.estado !== 'impresso');
  const semImprimir = abertas.filter((i) => i.papel === 'cozinha'
    && (i.estado === 'erro' || agora - Date.parse(i.criadoEm) > PARADO_APOS_MS)).length;
  const erro = abertas.find((i) => i.estado === 'erro')?.erro ?? null;
  return { semImprimir, erro };
}

/** Aviso fixo no topo (todas as telas): impressora com erro e pedidos da cozinha sem imprimir. Clicar abre a Cozinha. */
export function AvisoImpressao({ aoAbrir }: { aoAbrir: () => void }) {
  const [resumo, setResumo] = useState<{ semImprimir: number; erro: string | null }>({ semImprimir: 0, erro: null });
  useEffect(() => {
    let vivo = true;
    const ler = () => {
      Promise.resolve().then(() => window.api.filaImpressao()).then(
        (fila) => { if (vivo) setResumo(resumoFila(fila, Date.now())); },
        () => {},
      );
    };
    ler();
    const t = setInterval(ler, 5000);
    return () => { vivo = false; clearInterval(t); };
  }, []);
  if (resumo.semImprimir === 0 && !resumo.erro) return null;
  const partes: string[] = [];
  if (resumo.erro) partes.push(`Impressora com erro: ${resumo.erro}`);
  if (resumo.semImprimir > 0) {
    partes.push(`${resumo.semImprimir} ${resumo.semImprimir === 1 ? 'pedido' : 'pedidos'} da cozinha sem imprimir`);
  }
  return <button type="button" className="aviso-impressao" onClick={aoAbrir}>{partes.join(' · ')}</button>;
}

function titulo(i: ItemFila): string {
  const c = i.conteudo;
  if (!c) return 'Impressão';
  if (c.tipo === 'pedido') return `Pedido: ${c.comanda}`;
  if (c.tipo === 'cancelamento') return `Cancelamento: ${c.comanda}`;
  if (c.tipo === 'comprovante_fiado') return `Comprovante de fiado: ${c.cliente}`;
  if (c.tipo === 'comprovante_a_receber') return `Comprovante A receber: ${c.cliente ?? 'sem cliente'}`;
  if (c.tipo === 'via_entrega') return `Via do entregador: pedido ${c.numeroCozinha ?? c.numeroOnline} · ${c.nome}`;
  return `Conferência: ${c.comanda}`;
}

function detalhe(i: ItemFila): string {
  const c = i.conteudo;
  if (!c || c.tipo === 'conferencia' || c.tipo === 'via_entrega' || c.tipo === 'comprovante_fiado') return '';
  if (c.tipo === 'comprovante_a_receber') return c.itens.map((x) => `${x.quantidade}x ${x.descricao}`).join(', ');
  return c.itens.map((x) => {
    // combinação: um texto por unidade; todas iguais saem uma vez só (como `textoSabores`)
    const porUnidade = x.sabores ?? [];
    const sabores = (porUnidade.every((t) => t === porUnidade[0]) ? porUnidade.slice(0, 1) : porUnidade).join(' · ');
    const sem = (x.removidos ?? []).map((n) => `sem ${n}`).join(', ');
    const detalhe = [x.peso ?? '', sabores, sem].filter((t) => t !== '').join(', ');
    return `${x.quantidade}x ${x.produto}${detalhe ? ` (${detalhe})` : ''}`;
  }).join(', ');
}

/** Fila de impressão ainda não vista: o que falta imprimir ou deu erro, com Reimprimir e Visto. */
export function Cozinha() {
  const [fila, setFila] = useState<ItemFila[]>([]);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    try {
      const todas = await window.api.filaImpressao();
      setFila(todas.filter((i) => !i.visto));
      setErro(null);
    } catch (e) {
      setErro(msgErro(e));
    }
  }, []);
  useAtualizar(carregar, 'cozinha');
  // a impressão acontece no main sem aviso para cá: olha a fila de novo a cada 5 s
  useEffect(() => {
    const t = setInterval(() => { void carregar(); }, 5000);
    return () => clearInterval(t);
  }, [carregar]);

  async function agir(acao: 'reimprimir' | 'marcarVisto', id: string) {
    try {
      await window.api[acao](id);
      await carregar();
    } catch (e) {
      setErro(msgErro(e));
    }
  }

  return (
    <section className="tela cozinha">
      {erro && <p className="erro" role="alert">{erro}</p>}
      {fila.length === 0 ? <p>Nada na fila.</p> : (
        <ul>
          {fila.map((i) => (
            <li key={i.id} className={i.estado === 'erro' ? 'falta' : ''}>
              <strong>{titulo(i)}</strong>
              {` · ${i.papel === 'cozinha' ? 'Cozinha' : 'Caixa'} · `}
              <span className="selo neutro">{ESTADOS[i.estado]}</span>
              {detalhe(i) && <div>{detalhe(i)}</div>}
              {i.erro && <div className="erro">{i.erro}</div>}
              {i.tentativas > 0 && <div>{`${i.tentativas} ${i.tentativas === 1 ? 'tentativa' : 'tentativas'}`}</div>}
              <div className="acoes">
                <button type="button" onClick={() => void agir('reimprimir', i.id)}>Reimprimir</button>
                <button type="button" onClick={() => void agir('marcarVisto', i.id)}>Visto</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
