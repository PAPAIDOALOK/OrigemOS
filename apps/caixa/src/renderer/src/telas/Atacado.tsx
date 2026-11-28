import { useState, type FormEvent } from 'react';
import { parseReais, type FaixaPreco, type Produto } from '@origem/core';
import { msgErro, reais } from './formato';
import { ErroTela } from './comum';
import './telas.css';

/** Preço de atacado: "a partir de N unidades, cada uma custa X". Cada mudança é salva na hora. */
export function Atacado({ produto, aoFechar }: { produto: Produto; aoFechar: () => void }) {
  const [atual, setAtual] = useState(produto);
  const [aPartirDe, setAPartirDe] = useState('');
  const [preco, setPreco] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  async function gravar(faixas: FaixaPreco[]): Promise<boolean> {
    const ordenadas = [...faixas].sort((a, b) => a.aPartirDe - b.aPartirDe);
    const novo = { ...atual, faixasPreco: ordenadas, atualizadoEm: new Date().toISOString() };
    setSalvando(true);
    try {
      await window.api.salvarProduto(novo);
      setAtual(novo);
      return true;
    } catch (e) {
      setErro(msgErro(e));
      return false;
    } finally {
      setSalvando(false);
    }
  }

  async function adicionar(e: FormEvent) {
    e.preventDefault();
    if (salvando) return;
    setErro(null);
    const qtd = Number(aPartirDe.trim().replace(',', '.'));
    if (aPartirDe.trim() === '' || !Number.isInteger(qtd) || qtd < 2) { setErro('A quantidade deve ser um número inteiro a partir de 2'); return; }
    const centavos = parseReais(preco);
    if (centavos === null || centavos <= 0) { setErro('Informe um preço válido'); return; }
    if (centavos >= atual.precoCentavos) { setErro('O preço da faixa deve ser menor que o normal'); return; }
    if (atual.faixasPreco.some((f) => f.aPartirDe === qtd)) { setErro(`Já existe uma faixa a partir de ${qtd}`); return; }
    if (await gravar([...atual.faixasPreco, { aPartirDe: qtd, precoUnitarioCentavos: centavos }])) {
      setAPartirDe('');
      setPreco('');
    }
  }

  async function remover(f: FaixaPreco) {
    if (salvando) return;
    setErro(null);
    await gravar(atual.faixasPreco.filter((x) => x.aPartirDe !== f.aPartirDe));
  }

  return (
    <section className="tela atacado">
      <div className="acoes"><button type="button" onClick={aoFechar}>Voltar</button></div>
      <h3>{`Preço de atacado: ${atual.nome}`}</h3>
      <p>{`Preço normal: ${reais(atual.precoCentavos)}`}</p>
      {atual.faixasPreco.length === 0 ? <p>Nenhuma faixa de atacado.</p> : (
        <ul>
          {atual.faixasPreco.map((f) => (
            <li key={f.aPartirDe}>
              {`A partir de ${f.aPartirDe}: ${reais(f.precoUnitarioCentavos)} cada `}
              <button type="button" aria-label={`Remover faixa a partir de ${f.aPartirDe}`} disabled={salvando} onClick={() => void remover(f)}>Remover</button>
            </li>
          ))}
        </ul>
      )}
      <form className="form" onSubmit={(e) => void adicionar(e)}>
        <label>A partir de
          <input inputMode="numeric" value={aPartirDe} onChange={(e) => setAPartirDe(e.target.value)} />
        </label>
        <label>Preço unitário (R$)
          <input inputMode="decimal" placeholder="0,00" value={preco} onChange={(e) => setPreco(e.target.value)} />
        </label>
        <ErroTela erro={erro} />
        <div className="acoes"><button type="submit" className="primario" disabled={salvando}>Adicionar faixa</button></div>
      </form>
    </section>
  );
}
