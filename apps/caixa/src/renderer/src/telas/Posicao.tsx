import { useEffect, useState } from 'react';
import type { Insumo, Movimento, Saldo, TipoMovimento } from '@origem/core';
import { fmtDif, msgErro, reais, textoSaldo } from './formato';
import './telas.css';

const TIPOS: { valor: TipoMovimento; rotulo: string }[] = [
  { valor: 'entrada', rotulo: 'Entrada' },
  { valor: 'venda', rotulo: 'Venda' },
  { valor: 'perda', rotulo: 'Perda' },
  { valor: 'ajuste_contagem', rotulo: 'Ajuste de contagem' },
  { valor: 'abertura_garrafa', rotulo: 'Abertura de garrafa' },
];
const rotuloTipo = (t: TipoMovimento) => TIPOS.find((x) => x.valor === t)?.rotulo ?? t;

/** quantidade na unidade base (garrafa: ml; simples: a unidade do insumo) */
function baseQtd(i: Insumo, s: Saldo | undefined): number {
  const principal = s?.principal ?? 0;
  return i.tipo === 'garrafa' ? principal * (i.volumeMl ?? 0) + (s?.abertaMl ?? 0) : principal;
}

function textoMovimento(m: Movimento, i: Insumo | undefined): string {
  const unidade = i?.tipo === 'garrafa' ? (m.parte === 'aberta' ? 'ml' : 'un') : (i?.unidade ?? '');
  return `${fmtDif(m.quantidade)} ${unidade}`.trim();
}

export function Posicao() {
  const [insumos, setInsumos] = useState<Insumo[]>([]);
  const [todos, setTodos] = useState<Insumo[]>([]);
  const [saldos, setSaldos] = useState<Map<string, Saldo>>(new Map());
  const [custos, setCustos] = useState<Record<string, number>>({});
  const [movimentos, setMovimentos] = useState<Movimento[]>([]);
  const [fInsumo, setFInsumo] = useState('');
  const [fTipo, setFTipo] = useState('');
  const [de, setDe] = useState('');
  const [ate, setAte] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([window.api.listarInsumos(), window.api.saldos(), window.api.custosBase()]).then(
      ([ins, sal, cus]) => {
        setTodos(ins);
        setInsumos(ins.filter((i) => i.ativo));
        setSaldos(new Map(sal.map((s) => [s.insumoId, s])));
        setCustos(cus);
      },
      (e: unknown) => setErro(msgErro(e)),
    );
  }, []);

  useEffect(() => {
    if (de && ate && de > ate) { setErro('Período inválido'); setMovimentos([]); return; }
    setErro(null);
    const filtro: { insumoId?: string; tipo?: TipoMovimento; de?: string; ate?: string } = {};
    if (fInsumo) filtro.insumoId = fInsumo;
    if (fTipo) filtro.tipo = fTipo as TipoMovimento;
    if (de) filtro.de = new Date(`${de}T00:00:00`).toISOString();
    if (ate) filtro.ate = new Date(`${ate}T23:59:59.999`).toISOString();
    window.api.listarMovimentos(filtro).then(
      (l) => setMovimentos([...l].sort((a, b) => b.criadoEm.localeCompare(a.criadoEm))),
      (e: unknown) => setErro(msgErro(e)),
    );
  }, [fInsumo, fTipo, de, ate]);

  const valorDe = (i: Insumo) => Math.round(baseQtd(i, saldos.get(i.id)) * (custos[i.id] ?? 0));
  const total = insumos.reduce((a, i) => a + valorDe(i), 0);
  const porId = new Map(todos.map((i) => [i.id, i]));

  return (
    <section className="tela posicao">
      {erro && <p className="erro" role="alert">{erro}</p>}
      <table className="tabela">
        <thead><tr><th>Insumo</th><th>Saldo</th><th>Valor em estoque</th></tr></thead>
        <tbody>
          {insumos.map((i) => (
            <tr key={i.id}>
              <td>{i.nome}</td>
              <td>{textoSaldo(i, saldos.get(i.id))}</td>
              <td>{reais(valorDe(i))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="total">{`Valor total em estoque: ${reais(total)}`}</p>

      <h3>Histórico</h3>
      <div className="filtros">
        <label>Insumo
          <select value={fInsumo} onChange={(e) => setFInsumo(e.target.value)}>
            <option value="">Todos</option>
            {insumos.map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}
          </select>
        </label>
        <label>Tipo
          <select value={fTipo} onChange={(e) => setFTipo(e.target.value)}>
            <option value="">Todos</option>
            {TIPOS.map((t) => <option key={t.valor} value={t.valor}>{t.rotulo}</option>)}
          </select>
        </label>
        <label>De<input type="date" value={de} onChange={(e) => setDe(e.target.value)} /></label>
        <label>Até<input type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></label>
      </div>
      <table className="tabela">
        <thead><tr><th>Data</th><th>Insumo</th><th>Tipo</th><th>Quantidade</th><th>Motivo</th></tr></thead>
        <tbody>
          {movimentos.map((m) => (
            <tr key={m.id}>
              <td>{new Date(m.criadoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</td>
              <td>{porId.get(m.insumoId)?.nome ?? m.insumoId}</td>
              <td>{rotuloTipo(m.tipo)}</td>
              <td>{textoMovimento(m, porId.get(m.insumoId))}</td>
              <td>{m.tipo === 'perda' && m.referencia ? m.referencia.replace(/^perda:/, '') : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
