import { useId, useState } from 'react';
import type { Insumo } from '@origem/core';
import { fmtNum } from '@origem/ui';
import './compras.css';

/** Código bipado que o caixa não conhece: qual insumo é (a resposta é lembrada ao lançar). */
export function PerguntaCodigo({ codigo, insumos, aoEscolher, aoCancelar }: {
  codigo: string; insumos: Insumo[]; aoEscolher: (i: Insumo, embalagem: string) => void; aoCancelar: () => void;
}) {
  const idInsumo = useId();
  const idEmb = useId();
  const [insumoId, setInsumoId] = useState('');
  const [embalagem, setEmbalagem] = useState('');
  const ins = insumos.find((i) => i.id === insumoId);
  return (
    <fieldset className="cmp-cartao cmp-pergunta">
      <legend>{`Código ${codigo} ainda não cadastrado. Qual insumo é?`}</legend>
      <div className="cmp-linha-campos">
        <div className="cmp-campo cmp-campo-insumo">
          <label className="cmp-rotulo" htmlFor={idInsumo}>Insumo</label>
          <select id={idInsumo} value={insumoId} onChange={(e) => { setInsumoId(e.target.value); setEmbalagem(''); }}>
            <option value="" disabled>Escolha o insumo</option>
            {insumos.map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}
          </select>
        </div>
        {ins && (
          <div className="cmp-campo">
            <label className="cmp-rotulo" htmlFor={idEmb}>Embalagem</label>
            <select id={idEmb} value={embalagem} onChange={(e) => setEmbalagem(e.target.value)}>
              <option value="">{ins.unidade === 'un' ? 'Unidade' : ins.unidade}</option>
              {ins.embalagens.map((e) => <option key={e.nome} value={e.nome}>{`${e.nome} (${fmtNum(e.fator)} ${ins.unidade})`}</option>)}
            </select>
          </div>
        )}
      </div>
      <div className="cmp-botoes">
        <button type="button" onClick={aoCancelar}>Cancelar</button>
        <button type="button" className="primario" disabled={!ins} onClick={() => ins && aoEscolher(ins, embalagem)}>Adicionar</button>
      </div>
    </fieldset>
  );
}
