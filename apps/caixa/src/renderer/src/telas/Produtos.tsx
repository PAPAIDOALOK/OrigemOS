import { useEffect, useState, type FormEvent } from 'react';
import { parseReais, type Produto } from '@origem/core';
import { Atacado } from './Atacado';
import { ErroTela } from './comum';
import { FichaEditor } from './FichaEditor';
import { msgErro } from './formato';
import './telas.css';

/** Cadastro de um produto (subpágina do Estoque): a ficha (FichaEditor) e o botão do preço de atacado. */
export function EditarProduto({ produto, aoFechar }: { produto: Produto; aoFechar: () => void }) {
  const [atacado, setAtacado] = useState(false);
  if (atacado) return <Atacado produto={produto} aoFechar={aoFechar} />;
  return (
    <>
      <div className="tela"><button type="button" onClick={() => setAtacado(true)}>Preço de atacado</button></div>
      <FichaEditor produto={produto} aoFechar={aoFechar} />
    </>
  );
}

/**
 * Cadastro manual (Cadastrar / Lançar produto → Um produto por vez): nome, categoria, preço e código. Salva o produto
 * com id novo e ficha vazia e devolve ele em `aoCriar`, para seguir no EditarProduto (ficha e atacado).
 */
export function NovoProduto({ aoCriar, aoCancelar }: { aoCriar: (p: Produto) => void; aoCancelar: () => void }) {
  const [nome, setNome] = useState('');
  const [categoria, setCategoria] = useState('');
  const [preco, setPreco] = useState('');
  const [codigo, setCodigo] = useState('');
  const [categorias, setCategorias] = useState<string[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    let vivo = true;
    Promise.resolve().then(() => window.api.listarProdutos()).then(
      (ps) => { if (vivo) setCategorias([...new Set(ps.map((p) => p.categoria).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'))); },
      () => { /* sem a lista, a categoria fica só digitada */ },
    );
    return () => { vivo = false; };
  }, []);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (salvando) return;
    const centavos = parseReais(preco);
    if (!nome.trim()) { setErro('Informe o nome'); return; }
    if (preco.trim() === '' || centavos === null || centavos < 0) { setErro('Preço inválido'); return; }
    const p: Produto = {
      id: crypto.randomUUID(), lojaId: 'origem', nome: nome.trim(), categoria: categoria.trim(), precoCentavos: centavos,
      codigo: codigo.trim() || null, faixasPreco: [], ficha: { fixos: [], grupos: [] }, combo: null, promocao: null,
      ativo: true, atualizadoEm: new Date().toISOString(),
    };
    setSalvando(true);
    setErro(null);
    try {
      await window.api.salvarProduto(p);
      aoCriar(p);
    } catch (err) {
      setErro(msgErro(err));
      setSalvando(false);
    }
  }

  return (
    <div className="tela">
      <form className="form" onSubmit={(e) => void salvar(e)}>
        <label>Nome<input value={nome} onChange={(e) => setNome(e.target.value)} /></label>
        <label>Categoria<input list="categorias-produto" value={categoria} onChange={(e) => setCategoria(e.target.value)} /></label>
        <datalist id="categorias-produto">{categorias.map((c) => <option key={c} value={c} />)}</datalist>
        <label>Preço (R$)<input inputMode="decimal" placeholder="0,00" value={preco} onChange={(e) => setPreco(e.target.value)} /></label>
        <label>Código (opcional)<input value={codigo} onChange={(e) => setCodigo(e.target.value)} /></label>
        <ErroTela erro={erro} />
        <div className="acoes">
          <button type="button" onClick={aoCancelar}>Cancelar</button>
          <button type="submit" className="primario" disabled={salvando}>Cadastrar produto</button>
        </div>
      </form>
    </div>
  );
}
