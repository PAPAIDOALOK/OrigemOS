import { useCallback, useEffect, useState } from 'react';
import type { Produto } from '@origem/core';
import { BuscaProdutos } from './BuscaProdutos';
import { FichaEditor } from './FichaEditor';
import { msgErro } from './formato';
import './telas.css';

export function Produtos() {
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [sel, setSel] = useState<Produto | null>(null);
  const [erro, setErro] = useState('');

  const carregar = useCallback(() => {
    window.api.listarProdutos().then(setProdutos, (e: unknown) => setErro(msgErro(e)));
  }, []);
  useEffect(carregar, [carregar]);

  if (sel) return <FichaEditor produto={sel} aoFechar={() => { setSel(null); carregar(); }} />;
  return (
    <section className="tela">
      {erro && <p className="erro">{erro}</p>}
      <BuscaProdutos produtos={produtos} aoEscolher={setSel} />
    </section>
  );
}
