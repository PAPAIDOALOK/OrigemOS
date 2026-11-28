import { useState } from 'react';
import type { Conta, EstadoComanda, Mesa } from '@origem/core';
import { reais } from './formato';
import { BOTAO } from './estilo';

const OCUPADA = { background: '#ffe9c7', border: '2px solid #c77700' } as const;
const LIVRE = { background: '#eef6ee', border: '1px solid #8aa88a' } as const;

const minutosDesde = (iso: string, agora: number): number => Math.max(0, Math.floor((agora - Date.parse(iso)) / 60000));

/** `abertas` deve conter só comandas abertas. Mesas (livres e ocupadas) e, à parte, os cartões abertos. Comandas de balcão não aparecem. */
export function MapaMesas({ mesas, abertas, contas, aoAbrirMesa, aoAbrirCartao, aoVerComanda, agora = Date.now() }: {
  mesas: Mesa[]; abertas: EstadoComanda[]; contas: Map<string, Conta>;
  aoAbrirMesa: (mesaId: string) => void; aoAbrirCartao: (numero: number) => void; aoVerComanda: (comandaId: string) => void;
  agora?: number;
}) {
  const [numero, setNumero] = useState('');
  const doMesa = new Map<string, EstadoComanda>();
  for (const c of abertas) if (c.mesaId && !c.balcao) doMesa.set(c.mesaId, c);
  const cartoes = abertas.filter((c) => c.cartao !== null && c.mesaId === null && !c.balcao);
  const n = Number(numero);
  const numeroOk = numero.trim() !== '' && Number.isInteger(n) && n > 0;
  const resumo = (c: EstadoComanda) => `${reais(contas.get(c.id)?.totalCentavos ?? 0)} · ${minutosDesde(c.abertaEm, agora)} min`;

  return (
    <div className="mapa-mesas">
      <div className="mesas">
        {mesas.filter((m) => m.ativo).map((m) => {
          const c = doMesa.get(m.id);
          const rotulo = m.nome ? `${m.nome}` : `Mesa ${m.numero}`;
          return (
            <button key={m.id} type="button" style={{ ...BOTAO, minWidth: 96, ...(c ? OCUPADA : LIVRE) }} className={c ? 'mesa ocupada' : 'mesa livre'}
              onClick={() => (c ? aoVerComanda(c.id) : aoAbrirMesa(m.id))}>
              <strong>{rotulo}</strong>
              {m.nome && <span> (mesa {m.numero})</span>}
              {c && <span> {resumo(c)}</span>}
            </button>
          );
        })}
      </div>
      <h3>Cartões</h3>
      <ul aria-label="Cartões">
        {cartoes.map((c) => (
          <li key={c.id}>
            <button type="button" style={BOTAO} onClick={() => aoVerComanda(c.id)}>Cartão {c.cartao} {resumo(c)}</button>
          </li>
        ))}
      </ul>
      <form onSubmit={(e) => { e.preventDefault(); if (numeroOk) { aoAbrirCartao(n); setNumero(''); } }}>
        <label>Número do cartão
          <input type="number" min={1} step={1} style={BOTAO} value={numero} onChange={(e) => setNumero(e.target.value)} />
        </label>
        <button type="submit" style={BOTAO} disabled={!numeroOk}>Abrir cartão</button>
      </form>
    </div>
  );
}
