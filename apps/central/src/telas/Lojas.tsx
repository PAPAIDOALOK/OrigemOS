import { useMemo, useState } from 'react';
import type { Central, Plano } from '../central';
import { dia, haQuanto, ROTULO, situacao, type Situacao } from '../formato';
import { useCarga } from '../useCarga';

type Filtro = 'todas' | 'teste' | 'ativa' | 'vencida' | 'bloqueada';
const FILTROS: [Filtro, string][] = [
  ['todas', 'Todas'], ['teste', 'Em teste'], ['ativa', 'Ativas'], ['vencida', 'Vencidas'], ['bloqueada', 'Bloqueadas'],
];

export function Selo({ s }: { s: Situacao }) {
  return <span className={`selo selo-${s}`}>{ROTULO[s]}</span>;
}

export function Lojas({ central, aoAbrir, aoCriar }: { central: Central; aoAbrir: (id: string) => void; aoCriar: () => void }) {
  const lojas = useCarga(() => central.lojas(), central);
  const planos = useCarga(() => central.planos(), central);
  const [filtro, setFiltro] = useState<Filtro>('todas');
  const [busca, setBusca] = useState('');

  const nomeDoPlano = useMemo(() => new Map((planos.dados ?? []).map((p: Plano) => [p.id, p.nome])), [planos.dados]);
  const linhas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return (lojas.dados ?? [])
      .map((l) => ({ l, s: situacao(l) }))
      .filter(({ l, s }) => (filtro === 'todas' || s === filtro) && (q === '' || l.nome.toLowerCase().includes(q)));
  }, [lojas.dados, filtro, busca]);

  return (
    <>
      <div className="barra-titulo">
        <h1>Lojas</h1>
        <button type="button" className="botao primario" onClick={aoCriar}>Nova loja</button>
      </div>
      <div className="filtros">
        <input aria-label="Buscar loja" type="search" placeholder="Buscar loja" value={busca} onChange={(e) => setBusca(e.target.value)} />
        {FILTROS.map(([f, nome]) => (
          <button key={f} type="button" className={`filtro${filtro === f ? ' ativo' : ''}`} aria-pressed={filtro === f} onClick={() => setFiltro(f)}>{nome}</button>
        ))}
      </div>
      {lojas.erro && <p className="erro" role="alert">{lojas.erro}</p>}
      <div className="bloco">
        <table>
          <thead>
            <tr><th>Loja</th><th>Situação</th><th>Plano</th><th>Pago até</th><th>Último contato</th><th>Versão</th></tr>
          </thead>
          <tbody>
            {linhas.map(({ l, s }) => (
              <tr key={l.id}>
                <td><button type="button" className="link" onClick={() => aoAbrir(l.id)}>{l.nome}</button></td>
                <td><Selo s={s} /></td>
                <td>{(l.planoId && nomeDoPlano.get(l.planoId)) || '—'}</td>
                <td>{dia(l.pagoAte)}</td>
                <td>{haQuanto(l.ultimoContato)}</td>
                <td>{l.versaoApp ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {lojas.dados && linhas.length === 0 && <p className="vazio">Nenhuma loja por aqui.</p>}
      </div>
    </>
  );
}
