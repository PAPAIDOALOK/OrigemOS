import { useId, useState } from 'react';
import { digitosDoValor, montarEtiqueta, validarBalanca, type Balanca } from '@origem/core';
import { MSG_RESTAURANDO } from '../../../../../shared/api';
import { msgErro, reais } from '../../formato';
import { DesenhoEtiqueta, IconeBal, PREFIXOS, textoPrefixo, TIPOS } from './Etiqueta';

/** O valor da prévia: 1 kg (peso, em gramas) ou R$ 10,00 (preço, em centavos); cabe em qualquer formato (sobram ≥ 4). */
const VALOR_PREVIA = 1000;

/** A prévia "COM ESTA CONFIGURAÇÃO, A ETIQUETA SAI ASSIM": o produto 1 com 1 kg (ou R$ 10,00). */
function Previa({ tipo, prefixo, digitos }: Pick<Balanca, 'tipo' | 'prefixo' | 'digitos'>) {
  const codigo = montarEtiqueta({ prefixo, digitos }, 1, VALOR_PREVIA);
  const fimProduto = prefixo.length + digitos;
  const titulo = 'COM ESTA CONFIGURAÇÃO, A ETIQUETA SAI ASSIM';
  return (
    <div className="bal-previa">
      <p className="bal-previa-titulo" aria-hidden="true">{titulo}</p>
      <DesenhoEtiqueta pequeno rotulo={`${titulo}: ${codigo}`} partes={[
        { digitos: prefixo, rotulo: 'PREFIXO', tom: 'apagado' },
        { digitos: codigo.slice(prefixo.length, fimProduto), rotulo: 'O PRODUTO', tom: 'produto' },
        { digitos: codigo.slice(fimProduto, 12), rotulo: tipo === 'peso' ? '1,000 KG' : reais(VALOR_PREVIA), tom: 'valor' },
        { digitos: codigo.slice(12), rotulo: 'CONFERE', tom: 'apagado' },
      ]} />
      <p className="bal-ajuda">Não bate com a etiqueta que você tem na mão? Mude os dígitos ou o prefixo até bater.</p>
    </div>
  );
}

/**
 * Adicionar balança (ou Editar, com `editando`): os 3 cartões de tipo, Nome / Marca / Modelo, Prefixo e Dígitos, o
 * "Sobram N dígitos" e a prévia. No tipo visor, prefixo, dígitos e prévia somem (ficam os de antes, que valem só se
 * ela voltar a imprimir). `autorizar` pede o gerente antes de gravar, quando precisa.
 */
export function FormBalanca({ editando, restaurando, autorizar, aoSalvar, aoCancelar }: {
  editando: Balanca | null; restaurando: boolean;
  autorizar: (acao: () => Promise<void>) => Promise<void>; aoSalvar: () => void; aoCancelar: () => void;
}) {
  const id = useId();
  const [b, setB] = useState<Balanca>(() => editando ?? {
    id: crypto.randomUUID(), lojaId: '', nome: '', marca: '', modelo: '', tipo: 'peso', prefixo: '2', digitos: 6, ativo: true, atualizadoEm: '',
  });
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const mudar = (m: Partial<Balanca>) => setB((x) => ({ ...x, ...m }));
  const titulo = editando ? 'Editar balança' : 'Adicionar balança';

  async function enviar() {
    if (restaurando || salvando) return;
    const pronta: Balanca = { ...b, nome: b.nome.trim(), marca: b.marca.trim(), modelo: b.modelo.trim(), ativo: true, atualizadoEm: new Date().toISOString() };
    try { validarBalanca(pronta); } catch (e) { setErro(msgErro(e)); return; }
    setErro(null);
    setSalvando(true);
    try {
      await autorizar(async () => {
        try {
          await window.api.salvarBalanca(pronta);
          aoSalvar();
        } catch (e) { setErro(msgErro(e)); }
      });
    } catch (e) { setErro(msgErro(e)); } finally { setSalvando(false); }
  }

  return (
    <section className="bal-cartao" aria-labelledby={`${id}-t`}>
      <h3 id={`${id}-t`} className="bal-secao-titulo">{titulo}</h3>
      <p className="bal-ajuda">Primeiro diga o que ela faz. O formato da etiqueta vem do manual dela, ou do programa do fabricante. Na dúvida, use o campo de teste abaixo com uma etiqueta impressa na mão.</p>
      <div className="bal-tipos">
        {TIPOS.map((t) => (
          <button key={t.id} type="button" className={`bal-tipo${b.tipo === t.id ? ' ativo' : ''}`} aria-pressed={b.tipo === t.id} onClick={() => mudar({ tipo: t.id })}>
            <IconeBal nome={t.icone} />
            <span><strong>{t.titulo}</strong><span>{t.texto}</span></span>
          </button>
        ))}
      </div>
      <div className="bal-tres">
        <label className="bal-campo"><span>Nome</span>
          <input placeholder="Açougue" value={b.nome} onChange={(e) => mudar({ nome: e.target.value })} />
        </label>
        <label className="bal-campo"><span>Marca</span>
          <input placeholder="Toledo" value={b.marca} onChange={(e) => mudar({ marca: e.target.value })} />
        </label>
        <label className="bal-campo"><span>Modelo</span>
          <input placeholder="Prix 4 Uno" value={b.modelo} onChange={(e) => mudar({ modelo: e.target.value })} />
        </label>
      </div>
      {b.tipo !== 'visor' && (
        <>
          <div className="bal-duas">
            <label className="bal-campo"><span>Prefixo</span>
              <select value={b.prefixo} onChange={(e) => mudar({ prefixo: e.target.value })}>
                {PREFIXOS.map((p) => <option key={p} value={p}>{textoPrefixo(p)}</option>)}
              </select>
            </label>
            <label className="bal-campo"><span>Dígitos do código do produto</span>
              <select value={b.digitos} onChange={(e) => mudar({ digitos: Number(e.target.value) as Balanca['digitos'] })}>
                {[4, 5, 6].map((d) => <option key={d} value={d}>{`${d} dígitos`}</option>)}
              </select>
            </label>
          </div>
          <p className="bal-ajuda">{`Sobram ${digitosDoValor(b)} dígitos para o ${b.tipo === 'peso' ? 'peso' : 'preço'}.`}</p>
          <Previa tipo={b.tipo} prefixo={b.prefixo} digitos={b.digitos} />
        </>
      )}
      {erro && <p className="erro" role="alert">{erro}</p>}
      <div className="bal-botoes">
        <button type="button" className="primario" disabled={restaurando || salvando} onClick={() => void enviar()}>
          {restaurando ? MSG_RESTAURANDO : <>{!editando && <IconeBal nome="mais" />}{editando ? 'Salvar balança' : 'Cadastrar balança'}</>}
        </button>
        {editando && <button type="button" className="bal-secundario" onClick={aoCancelar}>Cancelar</button>}
      </div>
    </section>
  );
}
