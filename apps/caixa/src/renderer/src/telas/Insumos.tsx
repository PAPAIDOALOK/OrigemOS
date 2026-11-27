import { useCallback, useEffect, useRef, useState } from 'react';
import type { Insumo, Saldo } from '@origem/core';
import { fmtNum, textoSaldo } from './formato';
import './telas.css';

type Erros = Partial<Record<'nome' | 'volume' | 'minimo' | 'embalagens', string>>;
type LinhaEmb = { chave: number; nome: string; fator: string };

const num = (t: string) => Number(t.trim().replace(',', '.'));

function FormInsumo({ aoSalvar, aoCancelar }: { aoSalvar: (i: Insumo) => Promise<void>; aoCancelar: () => void }) {
  const [nome, setNome] = useState('');
  const [unidade, setUnidade] = useState<Insumo['unidade']>('un');
  const [tipo, setTipo] = useState<Insumo['tipo']>('simples');
  const [volume, setVolume] = useState('');
  const [minimo, setMinimo] = useState('0');
  const [embs, setEmbs] = useState<LinhaEmb[]>([]);
  const [erros, setErros] = useState<Erros>({});
  const [erroGeral, setErroGeral] = useState('');
  const proxima = useRef(0);

  const garrafa = tipo === 'garrafa';

  async function salvar() {
    const e: Erros = {};
    if (!nome.trim()) e.nome = 'Informe o nome';
    const vol = num(volume);
    if (garrafa && (volume.trim() === '' || !Number.isFinite(vol) || vol <= 0)) e.volume = 'Informe o volume da garrafa em ml';
    const min = num(minimo);
    if (minimo.trim() === '' || !Number.isFinite(min) || min < 0) e.minimo = 'Estoque mínimo inválido';
    const embalagens = embs.map((r) => ({ nome: r.nome.trim(), fator: num(r.fator), vazio: r.fator.trim() === '' }));
    if (embalagens.some((r) => !r.nome || r.vazio || !Number.isFinite(r.fator) || r.fator <= 0)) {
      e.embalagens = 'Preencha nome e fator (maior que zero) de cada embalagem';
    } else if (new Set(embalagens.map((r) => r.nome.toLowerCase())).size < embalagens.length) {
      e.embalagens = 'Embalagem repetida';
    }
    setErros(e);
    if (Object.keys(e).length > 0) return;
    try {
      await aoSalvar({
        id: crypto.randomUUID(),
        lojaId: '',
        nome: nome.trim(),
        unidade: garrafa ? 'un' : unidade,
        tipo,
        volumeMl: garrafa ? vol : null,
        embalagens: embalagens.map(({ nome: n, fator }) => ({ nome: n, fator })),
        estoqueMinimo: min,
        ativo: true,
        atualizadoEm: new Date().toISOString(),
      });
    } catch (err) {
      setErroGeral(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <form className="form" onSubmit={(ev) => { ev.preventDefault(); void salvar(); }} noValidate>
      <h3>Novo insumo</h3>
      <label>Nome<input value={nome} onChange={(ev) => setNome(ev.target.value)} /></label>
      {erros.nome && <p className="erro">{erros.nome}</p>}
      <label>Tipo
        <select value={tipo} onChange={(ev) => setTipo(ev.target.value as Insumo['tipo'])}>
          <option value="simples">simples</option>
          <option value="garrafa">garrafa</option>
        </select>
      </label>
      <label>Unidade
        <select value={garrafa ? 'un' : unidade} disabled={garrafa} onChange={(ev) => setUnidade(ev.target.value as Insumo['unidade'])}>
          <option value="un">un</option>
          <option value="ml">ml</option>
          <option value="g">g</option>
        </select>
      </label>
      {garrafa && (
        <>
          <label>Volume (ml)<input inputMode="decimal" value={volume} onChange={(ev) => setVolume(ev.target.value)} /></label>
          {erros.volume && <p className="erro">{erros.volume}</p>}
        </>
      )}
      <label>Estoque mínimo<input inputMode="decimal" value={minimo} onChange={(ev) => setMinimo(ev.target.value)} /></label>
      {erros.minimo && <p className="erro">{erros.minimo}</p>}
      <fieldset>
        <legend>Embalagens</legend>
        {embs.map((r, k) => (
          <div className="linha-emb" key={r.chave}>
            <input
              aria-label={`Nome da embalagem ${k + 1}`}
              placeholder="ex.: fardo"
              value={r.nome}
              onChange={(ev) => setEmbs(embs.map((x, j) => (j === k ? { ...x, nome: ev.target.value } : x)))}
            />
            <input
              aria-label={`Fator da embalagem ${k + 1}`}
              placeholder="fator"
              inputMode="decimal"
              value={r.fator}
              onChange={(ev) => setEmbs(embs.map((x, j) => (j === k ? { ...x, fator: ev.target.value } : x)))}
            />
            <button type="button" onClick={() => setEmbs(embs.filter((_, j) => j !== k))}>Remover</button>
          </div>
        ))}
        <button type="button" onClick={() => setEmbs([...embs, { chave: proxima.current++, nome: '', fator: '' }])}>Adicionar embalagem</button>
        {erros.embalagens && <p className="erro">{erros.embalagens}</p>}
      </fieldset>
      {erroGeral && <p className="erro">{erroGeral}</p>}
      <div className="acoes">
        <button type="submit" className="primario">Salvar</button>
        <button type="button" onClick={aoCancelar}>Cancelar</button>
      </div>
    </form>
  );
}

export function Insumos() {
  const [insumos, setInsumos] = useState<Insumo[]>([]);
  const [saldos, setSaldos] = useState<Map<string, Saldo>>(new Map());
  const [novo, setNovo] = useState(false);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    try {
      const [is, ss] = await Promise.all([window.api.listarInsumos(), window.api.saldos()]);
      setInsumos(is);
      setSaldos(new Map(ss.map((s) => [s.insumoId, s])));
      setErro('');
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  return (
    <section className="tela">
      <div className="barra">
        <button className="primario" onClick={() => setNovo(true)}>Novo insumo</button>
      </div>
      {erro && <p className="erro">{erro}</p>}
      {novo && (
        <FormInsumo
          aoCancelar={() => setNovo(false)}
          aoSalvar={async (i) => {
            await window.api.salvarInsumo(i);
            setNovo(false);
            await carregar();
          }}
        />
      )}
      <table className="tabela">
        <thead>
          <tr><th>Insumo</th><th>Saldo</th><th>Mínimo</th><th></th></tr>
        </thead>
        <tbody>
          {insumos.map((i) => {
            const s = saldos.get(i.id);
            const abaixo = (s?.principal ?? 0) < i.estoqueMinimo;
            return (
              <tr key={i.id} className={abaixo ? 'abaixo-minimo' : ''}>
                <td>{i.nome}</td>
                <td>{textoSaldo(i, s)}</td>
                <td>{fmtNum(i.estoqueMinimo)}</td>
                <td>{abaixo && <span className="selo">Abaixo do mínimo</span>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
