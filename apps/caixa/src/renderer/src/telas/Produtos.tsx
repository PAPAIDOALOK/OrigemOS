import { useCallback, useEffect, useState } from 'react';
import type { Produto } from '@origem/core';
import { BuscaProdutos } from './BuscaProdutos';
import { Atacado } from './Atacado';
import { FichaEditor } from './FichaEditor';
import { msgErro } from './formato';
import './telas.css';

export function Produtos() {
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [sel, setSel] = useState<Produto | null>(null);
  const [atacado, setAtacado] = useState(false);
  const [erro, setErro] = useState('');

  const carregar = useCallback(() => {
    window.api.listarProdutos().then(setProdutos, (e: unknown) => setErro(msgErro(e)));
  }, []);
  useEffect(carregar, [carregar]);

  const fechar = () => { setSel(null); setAtacado(false); carregar(); };
  if (sel && atacado) return <Atacado produto={sel} aoFechar={fechar} />;
  if (sel) {
    return (
      <>
        <div className="tela"><button type="button" onClick={() => setAtacado(true)}>Preço de atacado</button></div>
        <FichaEditor produto={sel} aoFechar={fechar} />
      </>
    );
  }
  return (
    <section className="tela">
      {erro && <p className="erro">{erro}</p>}
      <BuscaProdutos produtos={produtos} aoEscolher={setSel} />
    </section>
  );
}
