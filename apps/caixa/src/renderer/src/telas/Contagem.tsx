import { useEffect, useState } from 'react';
import type { Contado, Insumo, Saldo } from '@origem/core';
import { fmtDif, msgErro, num, reais, textoSaldo } from './formato';
import { MSG_RESTAURANDO } from '../../../shared/api';
import './telas.css';

type Fracao = 0 | 0.25 | 0.5 | 0.75 | 1;
const FRACOES: { rotulo: string; valor: Fracao }[] = [
  { rotulo: 'Cheia', valor: 1 },
  { rotulo: '3/4', valor: 0.75 },
  { rotulo: '1/2', valor: 0.5 },
  { rotulo: '1/4', valor: 0.25 },
  { rotulo: 'Vazia', valor: 0 },
];

interface Linha { fechadas: string; fracao: Fracao | null; ml: string; qtd: string }
const vazia: Linha = { fechadas: '', fracao: null, ml: '', qtd: '' };
interface Divergencia { insumoId: string; quantidadeBase: number; valorCentavos: number }

export function Contagem({ restaurando = false }: { restaurando?: boolean }) {
  const [insumos, setInsumos] = useState<Insumo[]>([]);
  const [saldos, setSaldos] = useState<Map<string, Saldo>>(new Map());
  const [linhas, setLinhas] = useState<Record<string, Linha>>({});
  const [resultado, setResultado] = useState<Divergencia[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    Promise.all([window.api.listarInsumos(), window.api.saldos()]).then(
      ([ins, sal]) => {
        setInsumos(ins.filter((i) => i.ativo));
        setSaldos(new Map(sal.map((s) => [s.insumoId, s])));
      },
      (e: unknown) => setErro(msgErro(e)),
    );
  }, []);

  const linha = (id: string): Linha => linhas[id] ?? vazia;
  const mudar = (id: string, p: Partial<Linha>) => setLinhas((l) => ({ ...l, [id]: { ...(l[id] ?? vazia), ...p } }));

  function montar(): { insumoId: string; contado: Contado }[] | string {
    const itens: { insumoId: string; contado: Contado }[] = [];
    for (const i of insumos) {
      const l = linha(i.id);
      if (i.tipo === 'garrafa') {
        const temAberta = l.fracao !== null || l.ml.trim() !== '';
        if (l.fechadas.trim() === '' && !temAberta) continue;
        if (l.fechadas.trim() === '') return `Informe as garrafas fechadas de ${i.nome}`;
        const principal = num(l.fechadas);
        if (!Number.isFinite(principal) || principal < 0) return `Quantidade inválida em ${i.nome}`;
        const contado: Contado = { principal };
        if (l.ml.trim() !== '') {
          const ml = num(l.ml);
          if (!Number.isFinite(ml) || ml < 0) return `Quantidade inválida em ${i.nome}`;
          contado.aberta = { ml };
        } else if (l.fracao !== null) {
          contado.aberta = { fracao: l.fracao };
        }
        itens.push({ insumoId: i.id, contado });
      } else {
        if (l.qtd.trim() === '') continue;
        const q = num(l.qtd);
        if (!Number.isFinite(q) || q < 0) return `Quantidade inválida em ${i.nome}`;
        itens.push({ insumoId: i.id, contado: { principal: q } });
      }
    }
    return itens;
  }

  async function confirmar() {
    if (salvando || restaurando) return;
    setErro(null);
    const itens = montar();
    if (typeof itens === 'string') { setErro(itens); return; }
    if (itens.length === 0) { setErro('Preencha ao menos um insumo'); return; }
    setSalvando(true);
    try {
      setResultado(await window.api.registrarContagem(itens));
      setLinhas({});
      window.api.saldos().then((s) => setSaldos(new Map(s.map((x) => [x.insumoId, x]))), () => undefined);
    } catch (e) {
      setErro(msgErro(e));
    } finally {
      setSalvando(false);
    }
  }

  const porId = new Map(insumos.map((i) => [i.id, i]));
  const total = (resultado ?? []).reduce((a, d) => a + d.valorCentavos, 0);

  return (
    <section className="tela contagem">
      <table className="tabela">
        <thead><tr><th>Insumo</th><th>Saldo atual</th><th>Contagem</th></tr></thead>
        <tbody>
          {insumos.map((i) => {
            const l = linha(i.id);
            return (
              <tr key={i.id}>
                <td>{i.nome}</td>
                <td>{textoSaldo(i, saldos.get(i.id))}</td>
                <td>
                  {i.tipo === 'garrafa' ? (
                    <div className="linha-contagem">
                      <input aria-label="Fechadas" placeholder="Fechadas" inputMode="decimal" value={l.fechadas}
                        onChange={(e) => mudar(i.id, { fechadas: e.target.value })} />
                      {FRACOES.map((f) => (
                        <button key={f.rotulo} type="button" data-fracao={f.valor} aria-pressed={l.fracao === f.valor}
                          className={l.fracao === f.valor ? 'ativo' : ''}
                          onClick={() => mudar(i.id, { fracao: f.valor, ml: '' })}>{f.rotulo}</button>
                      ))}
                      <input aria-label="ml" placeholder="ml" inputMode="decimal" value={l.ml}
                        onChange={(e) => mudar(i.id, { ml: e.target.value, fracao: null })} />
                    </div>
                  ) : (
                    <input aria-label={`Quantidade de ${i.nome}`} placeholder={i.unidade} inputMode="decimal" value={l.qtd}
                      onChange={(e) => mudar(i.id, { qtd: e.target.value })} />
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {erro && <p className="erro" role="alert">{erro}</p>}
      <button className="primario" disabled={salvando || restaurando} onClick={() => void confirmar()}>
        {restaurando ? MSG_RESTAURANDO : 'Confirmar contagem'}
      </button>

      {resultado && (
        <div className="divergencias">
          <h3>Divergências</h3>
          <table className="tabela">
            <thead><tr><th>Insumo</th><th>Diferença</th><th></th><th>Valor</th></tr></thead>
            <tbody>
              {resultado.map((d) => {
                const i = porId.get(d.insumoId);
                const classe = d.quantidadeBase > 0 ? 'sobra' : d.quantidadeBase < 0 ? 'falta' : '';
                const unidade = i?.tipo === 'garrafa' ? 'ml' : (i?.unidade ?? '');
                return (
                  <tr key={d.insumoId} className={classe}>
                    <td>{i?.nome ?? d.insumoId}</td>
                    <td>{`${fmtDif(d.quantidadeBase)} ${unidade}`}</td>
                    <td>{classe === 'sobra' ? 'Sobra' : classe === 'falta' ? 'Falta' : 'Sem diferença'}</td>
                    <td>{reais(d.valorCentavos)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className={`total ${total > 0 ? 'sobra' : total < 0 ? 'falta' : ''}`}>{`Total: ${reais(total)}`}</p>
        </div>
      )}
    </section>
  );
}
