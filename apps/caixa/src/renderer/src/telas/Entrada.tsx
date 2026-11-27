import { useEffect, useState } from 'react';
import type { Insumo } from '@origem/core';
import { parseReais } from '@origem/core';
import { num } from './formato';
import { MSG_RESTAURANDO } from '../../../shared/api';
import './telas.css';

// Intl usa espaço não separável entre "R$" e o valor
const semNbsp = (t: string) => t.replace(/ /g, ' ');
const msgErro = (e: unknown) => (e instanceof Error ? e.message : String(e));
const unitarioFmt = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 4 });

/** restaurando: reinstalação puxando dados da nuvem; registrar fica bloqueado */
export function Entrada({ restaurando = false }: { restaurando?: boolean }) {
  const [insumos, setInsumos] = useState<Insumo[]>([]);
  const [filtro, setFiltro] = useState('');
  const [sel, setSel] = useState<Insumo | null>(null);
  const [embalagem, setEmbalagem] = useState('');
  const [quantidade, setQuantidade] = useState('1');
  const [custo, setCusto] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    window.api.listarInsumos().then(setInsumos, (e: unknown) => setMsg({ ok: false, texto: msgErro(e) }));
  }, []);

  const lista = insumos.filter((i) => i.ativo && i.nome.toLowerCase().includes(filtro.trim().toLowerCase()));
  const fator = sel?.embalagens.find((e) => e.nome === embalagem)?.fator ?? 1;
  const qtd = num(quantidade);
  const qtdOk = quantidade.trim() !== '' && Number.isFinite(qtd) && qtd > 0;
  const centavos = custo.trim() === '' ? null : parseReais(custo);
  const custoInvalido = custo.trim() !== '' && (centavos === null || centavos < 0);
  const rotuloUn = sel ? (sel.tipo === 'garrafa' ? 'garrafa' : sel.unidade) : '';
  // unitário exato (gelo: R$ 0,004 por g); até 4 casas só para mostrar
  const unitario =
    sel && qtdOk && centavos !== null && centavos >= 0
      ? semNbsp(`${unitarioFmt.format(centavos / (qtd * fator) / 100)} por ${rotuloUn}`)
      : null;

  async function confirmar() {
    if (!sel || salvando || restaurando) return;
    if (!qtdOk) { setMsg({ ok: false, texto: 'Quantidade inválida' }); return; }
    if (custo.trim() === '') { setMsg({ ok: false, texto: 'Informe o custo total' }); return; }
    if (centavos === null || centavos < 0) { setMsg(null); return; } // "Valor inválido" já aparece junto ao campo
    setSalvando(true);
    try {
      await window.api.registrarEntrada({
        insumoId: sel.id,
        embalagem: embalagem === '' ? null : embalagem,
        quantidade: qtd,
        custoTotalCentavos: centavos,
      });
      setMsg({ ok: true, texto: 'Entrada registrada' });
      setCusto('');
      setQuantidade('1');
    } catch (e) {
      setMsg({ ok: false, texto: msgErro(e) });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <section className="tela entrada">
      <div className="escolha">
        <input aria-label="Buscar insumo" placeholder="Buscar insumo" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
        <ul className="lista-insumos">
          {lista.map((i) => (
            <li key={i.id}>
              <button
                className={sel?.id === i.id ? 'ativo' : ''}
                onClick={() => { setSel(i); setEmbalagem(''); setMsg(null); }}
              >
                {i.nome}
              </button>
            </li>
          ))}
        </ul>
      </div>
      {sel && (
        <form className="form" onSubmit={(e) => { e.preventDefault(); void confirmar(); }} noValidate>
          <h3>{sel.nome}</h3>
          <label>Embalagem
            <select value={embalagem} onChange={(e) => setEmbalagem(e.target.value)}>
              <option value="">Unidade</option>
              {sel.embalagens.map((e) => <option key={e.nome} value={e.nome}>{e.nome}</option>)}
            </select>
          </label>
          <label>Quantidade<input inputMode="decimal" value={quantidade} onChange={(e) => setQuantidade(e.target.value)} /></label>
          <label>Custo total<input inputMode="decimal" placeholder="0,00" value={custo} onChange={(e) => setCusto(e.target.value)} /></label>
          {custoInvalido && <p className="erro">Valor inválido</p>}
          {unitario && <p className="unitario">{unitario}</p>}
          <button type="submit" className="primario" disabled={salvando || restaurando}>
            {restaurando ? MSG_RESTAURANDO : 'Confirmar entrada'}
          </button>
        </form>
      )}
      {msg && <p className={msg.ok ? 'ok' : 'erro'} role="status">{msg.texto}</p>}
    </section>
  );
}
