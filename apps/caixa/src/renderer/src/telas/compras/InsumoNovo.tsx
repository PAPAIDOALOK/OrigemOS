import { useId, useRef, useState, type FormEvent } from 'react';
import type { Insumo, Unidade } from '@origem/core';
import { msgErro, num } from '@origem/ui';
import './compras.css';

/** Cadastro curto de insumo a partir de uma linha da nota: nome, unidade e a embalagem da nota com o fator. */
export function InsumoNovo({ descricao, unidadeNota, aoSalvar, aoFechar }: {
  /** descrição e unidade comercial (CX, PCT...) da linha da nota */
  descricao: string; unidadeNota: string; aoSalvar: (i: Insumo) => void; aoFechar: () => void;
}) {
  const tituloId = useId();
  const [nome, setNome] = useState(descricao);
  const [unidade, setUnidade] = useState<Unidade>('un');
  const [embalagem, setEmbalagem] = useState(unidadeNota);
  const [fator, setFator] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const trava = useRef(false);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (trava.current) return;
    setErro(null);
    if (!nome.trim()) { setErro('Informe o nome'); return; }
    const f = num(fator);
    const comEmbalagem = embalagem.trim() !== '';
    if (comEmbalagem && (fator.trim() === '' || !Number.isFinite(f) || f <= 0)) {
      setErro('Informe quantas unidades vêm na embalagem'); return;
    }
    const i: Insumo = {
      id: crypto.randomUUID(), lojaId: '', nome: nome.trim(), unidade, tipo: 'simples', volumeMl: null,
      embalagens: comEmbalagem ? [{ nome: embalagem.trim(), fator: f }] : [], estoqueMinimo: 0, ativo: true, atualizadoEm: new Date().toISOString(),
    };
    trava.current = true;
    setSalvando(true);
    try {
      await window.api.salvarInsumo(i);
      aoSalvar(i);
    } catch (err) {
      setErro(msgErro(err));
    } finally {
      trava.current = false;
      setSalvando(false);
    }
  }

  return (
    <div className="cli-fundo-dialogo">
      <form className="cli-dialogo cmp-dialogo" role="dialog" aria-modal="true" aria-labelledby={tituloId} onSubmit={(e) => void salvar(e)} noValidate
        onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); aoFechar(); } }}>
        <h3 id={tituloId}>Insumo novo</h3>
        <label className="cmp-campo">
          <span className="cmp-rotulo">Nome</span>
          <input type="text" autoFocus value={nome} onChange={(e) => setNome(e.target.value)} />
        </label>
        <label className="cmp-campo">
          <span className="cmp-rotulo">Unidade</span>
          <select value={unidade} onChange={(e) => setUnidade(e.target.value as Unidade)}>
            <option value="un">un</option>
            <option value="ml">ml</option>
            <option value="g">g</option>
          </select>
        </label>
        <div className="cmp-linha-campos">
          <label className="cmp-campo">
            <span className="cmp-rotulo">Embalagem</span>
            <input type="text" value={embalagem} onChange={(e) => setEmbalagem(e.target.value)} />
          </label>
          <label className="cmp-campo">
            <span className="cmp-rotulo">Quantas unidades vêm na embalagem</span>
            <input type="text" inputMode="decimal" value={fator} onChange={(e) => setFator(e.target.value)} />
          </label>
        </div>
        {erro && <p className="erro" role="alert">{erro}</p>}
        <div className="cli-botoes">
          <button type="button" onClick={aoFechar}>Cancelar</button>
          <button type="submit" className="primario" disabled={salvando}>Salvar</button>
        </div>
      </form>
    </div>
  );
}
