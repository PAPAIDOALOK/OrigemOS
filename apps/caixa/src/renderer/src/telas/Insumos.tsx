import { useCallback, useEffect, useRef, useState } from 'react';
import type { Insumo, Saldo } from '@origem/core';
import { fmtNum, msgErro, num, textoSaldo } from './formato';
import './telas.css';

type Erros = Partial<Record<'nome' | 'volume' | 'minimo' | 'embalagens', string>>;
type LinhaEmb = { chave: number; nome: string; fator: string };

const dec = (n: number): string => String(n).replace('.', ',');

export const AVISO_MUDANCA =
  'Este insumo já tem movimentos. Mudar o tipo ou o volume altera o estoque calculado. Confirmar?';

function FormInsumo({ inicial, aoSalvar, aoCancelar }: {
  inicial: Insumo | null;
  aoSalvar: (i: Insumo) => Promise<void>;
  aoCancelar: () => void;
}) {
  const [nome, setNome] = useState(inicial?.nome ?? '');
  const [unidade, setUnidade] = useState<Insumo['unidade']>(inicial?.unidade ?? 'un');
  const [tipo, setTipo] = useState<Insumo['tipo']>(inicial?.tipo ?? 'simples');
  const [volume, setVolume] = useState(inicial?.volumeMl != null ? dec(inicial.volumeMl) : '');
  const [minimo, setMinimo] = useState(inicial ? dec(inicial.estoqueMinimo) : '0');
  const [ativo, setAtivo] = useState(inicial?.ativo ?? true);
  const proxima = useRef(0);
  const [embs, setEmbs] = useState<LinhaEmb[]>(
    () => (inicial?.embalagens ?? []).map((e) => ({ chave: proxima.current++, nome: e.nome, fator: dec(e.fator) })),
  );
  const [erros, setErros] = useState<Erros>({});
  const [erroGeral, setErroGeral] = useState('');
  const [salvando, setSalvando] = useState(false);
  // insumo pronto para salvar, esperando o "Confirmar" do aviso de mudança
  const [aConfirmar, setAConfirmar] = useState<Insumo | null>(null);
  const ocupado = useRef(false); // trava síncrona: dois cliques no mesmo tick não passam

  const garrafa = tipo === 'garrafa';

  async function gravar(i: Insumo) {
    setSalvando(true);
    try {
      await aoSalvar(i);
    } catch (err) {
      setErroGeral(msgErro(err));
    } finally {
      setSalvando(false);
    }
  }

  async function salvar() {
    if (ocupado.current) return;
    setErroGeral('');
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
    const i: Insumo = {
      id: inicial?.id ?? crypto.randomUUID(),
      lojaId: inicial?.lojaId ?? '',
      nome: nome.trim(),
      unidade: garrafa ? 'un' : unidade,
      tipo,
      volumeMl: garrafa ? vol : null,
      embalagens: embalagens.map(({ nome: n, fator }) => ({ nome: n, fator })),
      estoqueMinimo: min,
      ativo,
      atualizadoEm: new Date().toISOString(),
    };
    ocupado.current = true;
    try {
      // mudar tipo/volume de quem já tem movimentos muda o saldo calculado: pede confirmação no próprio formulário
      if (inicial && (i.tipo !== inicial.tipo || i.volumeMl !== inicial.volumeMl)) {
        setSalvando(true);
        let temMovimentos: boolean;
        try {
          temMovimentos = (await window.api.listarMovimentos({ insumoId: inicial.id, limite: 1 })).length > 0;
        } catch (err) {
          setErroGeral(msgErro(err));
          setSalvando(false);
          return;
        }
        setSalvando(false);
        if (temMovimentos) { setAConfirmar(i); return; }
      }
      await gravar(i);
    } finally {
      ocupado.current = false;
    }
  }

  async function confirmarMudanca() {
    if (!aConfirmar || ocupado.current) return;
    const i = aConfirmar;
    ocupado.current = true;
    try {
      await gravar(i);
      setAConfirmar(null);
    } finally {
      ocupado.current = false;
    }
  }

  return (
    <form className="form" onSubmit={(ev) => { ev.preventDefault(); void salvar(); }} noValidate>
      <h3>{inicial ? `Editar ${inicial.nome}` : 'Novo insumo'}</h3>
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
      <label className="check">
        <input type="checkbox" checked={ativo} onChange={(ev) => setAtivo(ev.target.checked)} />
        Ativo
      </label>
      {erroGeral && <p className="erro">{erroGeral}</p>}
      {aConfirmar ? (
        <div className="confirmacao" role="alertdialog" aria-label="Confirmar mudança">
          <p className="aviso">{AVISO_MUDANCA}</p>
          <div className="acoes">
            <button type="button" className="primario" disabled={salvando} onClick={() => void confirmarMudanca()}>Confirmar</button>
            <button type="button" disabled={salvando} onClick={() => setAConfirmar(null)}>Cancelar</button>
          </div>
        </div>
      ) : (
        <div className="acoes">
          <button type="submit" className="primario" disabled={salvando}>Salvar</button>
          <button type="button" onClick={aoCancelar}>Cancelar</button>
        </div>
      )}
    </form>
  );
}

export function Insumos() {
  const [insumos, setInsumos] = useState<Insumo[]>([]);
  const [saldos, setSaldos] = useState<Map<string, Saldo>>(new Map());
  // null: formulário fechado; 'novo': cadastro; Insumo: edição
  const [form, setForm] = useState<'novo' | Insumo | null>(null);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    try {
      const [is, ss] = await Promise.all([window.api.listarInsumos(), window.api.saldos()]);
      setInsumos(is);
      setSaldos(new Map(ss.map((s) => [s.insumoId, s])));
      setErro('');
    } catch (e) {
      setErro(msgErro(e));
    }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  return (
    <section className="tela">
      <div className="barra">
        <button className="primario" onClick={() => setForm('novo')}>Novo insumo</button>
      </div>
      {erro && <p className="erro">{erro}</p>}
      {form !== null && (
        <FormInsumo
          key={form === 'novo' ? 'novo' : form.id}
          inicial={form === 'novo' ? null : form}
          aoCancelar={() => setForm(null)}
          aoSalvar={async (i) => {
            await window.api.salvarInsumo(i);
            setForm(null);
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
            const abaixo = i.ativo && (s?.principal ?? 0) < i.estoqueMinimo;
            const classe = [abaixo ? 'abaixo-minimo' : '', i.ativo ? '' : 'inativo'].filter(Boolean).join(' ');
            return (
              <tr key={i.id} className={classe}>
                <td><button type="button" className="link" onClick={() => setForm(i)}>{i.nome}</button></td>
                <td>{textoSaldo(i, s)}</td>
                <td>{fmtNum(i.estoqueMinimo)}</td>
                <td>
                  {!i.ativo
                    ? <span className="selo neutro">Inativo</span>
                    : abaixo && <span className="selo">Abaixo do mínimo</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
