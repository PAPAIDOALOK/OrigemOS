import { useState } from 'react';
import type { Conta, EstadoComanda, Mesa } from '@origem/core';
import { reais } from './formato';
import { BOTAO } from './estilo';

/** Cor da mesa ou comanda no mapa; a classe é `status-<cor>` (cada app pinta com o seu tema). */
export type StatusMapa = 'disponivel' | 'em-consumo' | 'pediu-conta' | 'ociosa';

const LEGENDA: { status: StatusMapa; texto: string }[] = [
  { status: 'disponivel', texto: 'Disponível' },
  { status: 'em-consumo', texto: 'Em consumo' },
  { status: 'pediu-conta', texto: 'Pediu a conta' },
  { status: 'ociosa', texto: 'Ociosa (30min sem consumo)' },
];

const OCIOSA_MS = 30 * 60000;

const minutosDesde = (iso: string, agora: number): number => Math.max(0, Math.floor((agora - Date.parse(iso)) / 60000));

/** Tempo aberta como no mapa: "9d 16h24m", "12h9m" ou "35m". */
export function tempoAberta(iso: string, agora: number): string {
  const total = minutosDesde(iso, agora);
  const d = Math.floor(total / 1440);
  const h = Math.floor((total % 1440) / 60);
  const m = total % 60;
  if (d > 0) return `${d}d ${h}h${m}m`;
  return h > 0 ? `${h}h${m}m` : `${m}m`;
}

/**
 * Cor de uma comanda aberta: pediu a conta (conferência pedida depois do último item lançado), ociosa (nenhum item
 * lançado nos últimos 30 min; sem itens, conta da abertura) ou em consumo.
 */
export function statusComanda(c: EstadoComanda, agora: number): StatusMapa {
  const lancados = c.itens.filter((i) => !i.cancelado).map((i) => Date.parse(i.lancadoEm)).filter((t) => !Number.isNaN(t));
  const ultimo = lancados.length > 0 ? Math.max(...lancados) : Date.parse(c.abertaEm);
  if (c.contaPedidaEm && Date.parse(c.contaPedidaEm) >= ultimo) return 'pediu-conta';
  return agora - ultimo >= OCIOSA_MS ? 'ociosa' : 'em-consumo';
}

/**
 * `abertas` deve conter só comandas abertas. Comandas sem mesa (por nome), mesas (livres e ocupadas) e, à parte, os
 * cartões abertos, com a cor de cada uma e a legenda. Comandas de balcão não aparecem.
 */
export function MapaMesas({ mesas, abertas, contas, aoAbrirMesa, aoAbrirCartao, aoAbrirNome, aoVerComanda, agora = Date.now() }: {
  mesas: Mesa[]; abertas: EstadoComanda[]; contas: Map<string, Conta>;
  aoAbrirMesa: (mesaId: string) => void; aoAbrirCartao: (numero: number) => void; aoAbrirNome: (nome: string) => void;
  aoVerComanda: (comandaId: string) => void;
  agora?: number;
}) {
  const [numero, setNumero] = useState('');
  const [nome, setNome] = useState('');
  const doMesa = new Map<string, EstadoComanda>();
  for (const c of abertas) if (c.mesaId && !c.balcao) doMesa.set(c.mesaId, c);
  // sem mesa e sem cartão: comanda por nome; cartão que ganhou nome continua nos cartões
  const porNome = abertas.filter((c) => c.nome && c.mesaId === null && c.cartao === null && !c.balcao);
  const cartoes = abertas.filter((c) => c.cartao !== null && c.mesaId === null && !c.balcao);
  const n = Number(numero);
  const numeroOk = numero.trim() !== '' && Number.isInteger(n) && n > 0;
  const nomeLimpo = nome.trim();
  const total = (c: EstadoComanda) => reais(contas.get(c.id)?.totalCentavos ?? 0);
  const resumo = (c: EstadoComanda) => `${total(c)} · ${minutosDesde(c.abertaEm, agora)} min`;

  return (
    <div className="mapa-mesas">
      <div className="mapa-topo">
        <form className="abrir-nome" onSubmit={(e) => { e.preventDefault(); if (nomeLimpo) { aoAbrirNome(nomeLimpo); setNome(''); } }}>
          <input aria-label="Nome da comanda" placeholder="Comanda" maxLength={40} style={BOTAO} value={nome}
            onChange={(e) => setNome(e.target.value)} />
          <button type="submit" style={BOTAO} disabled={!nomeLimpo}>Abrir comanda</button>
        </form>
        <ul className="legenda" aria-label="Legenda">
          {LEGENDA.map((l) => <li key={l.status} className={`status-${l.status}`}>{l.texto}</li>)}
        </ul>
      </div>

      {porNome.length > 0 && (
        <>
          <h3>Comandas sem mesa</h3>
          <ul className="comandas-nome" aria-label="Comandas sem mesa">
            {porNome.map((c) => (
              <li key={c.id}>
                <button type="button" style={BOTAO} className={`comanda-nome status-${statusComanda(c, agora)}`} onClick={() => aoVerComanda(c.id)}>
                  <span className="titulo"><strong>{c.nome}</strong>{c.numeroNome !== null && c.numeroNome !== undefined && <small> (C: {c.numeroNome})</small>}</span>
                  <span className="tempo">{tempoAberta(c.abertaEm, agora)}</span>
                  <span className="total">{total(c)}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="mesas">
        {mesas.filter((m) => m.ativo).map((m) => {
          const c = doMesa.get(m.id);
          const rotulo = m.nome ? `${m.nome}` : `Mesa ${m.numero}`;
          const status: StatusMapa = c ? statusComanda(c, agora) : 'disponivel';
          return (
            <button key={m.id} type="button" style={{ ...BOTAO, minWidth: 96 }}
              className={`${c ? 'mesa ocupada' : 'mesa livre'} status-${status}`}
              onClick={() => (c ? aoVerComanda(c.id) : aoAbrirMesa(m.id))}>
              <strong>{rotulo}</strong>
              {m.nome && <span> (mesa {m.numero})</span>}
              {c?.nome && <span> · {c.nome}</span>}
              {c && <span> {resumo(c)}</span>}
            </button>
          );
        })}
      </div>
      <h3>Cartões</h3>
      <ul aria-label="Cartões">
        {cartoes.map((c) => (
          <li key={c.id}>
            <button type="button" style={BOTAO} className={`cartao status-${statusComanda(c, agora)}`} onClick={() => aoVerComanda(c.id)}>
              Cartão {c.cartao}{c.nome ? ` · ${c.nome}` : ''} {resumo(c)}
            </button>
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
