import { useId, useState } from 'react';
import { eanValido, type ProdutoDoCatalogo } from '@origem/core';
import type { PreenchimentoDoCatalogo } from '../../preenchimentoDoCatalogo';
import { QuadroFotoDoCatalogo } from './useFotoDoCatalogo';
import './catalogo.css';

const teor = (n: number): string => `${String(n).replace('.', ',')}%`;

/**
 * A janela de um produto do catálogo: duas colunas (UNIDADE e PACOTE DE N), cada uma com o código e a caixa "Levar…".
 * "Levar a unidade" começa marcada. Pacote sem código no catálogo pede para bipar o do pacote. "Cadastrar na loja" só vale com uma caixa marcada
 * e entrega o preenchimento para o cadastro (o dono diz o preço, quanto pagou e quantos entraram lá).
 */
export function JanelaDoProduto({ produto: p, aoFechar, aoCadastrar }: {
  produto: ProdutoDoCatalogo; aoFechar: () => void; aoCadastrar: (preenchido: PreenchimentoDoCatalogo) => void;
}) {
  const tituloId = useId();
  // "Levar a unidade" já vem marcada: o bar quase sempre vende a unidade; o dono desmarca se quiser só o pacote
  const [unidade, setUnidade] = useState(true);
  const [pacote, setPacote] = useState(false);
  const [bipado, setBipado] = useState('');
  const semCodigoDoPacote = p.pacote !== null && p.pacote.codigo === null;
  const codigoBipado = bipado.trim();
  // o código bipado só vale (e só trava) com "Levar o pacote" marcado
  const bipadoInvalido = pacote && semCodigoDoPacote && codigoBipado !== '' && !eanValido(codigoBipado);
  const podeCadastrar = (unidade || pacote) && !bipadoInvalido;

  function cadastrar() {
    if (!podeCadastrar) return;
    const codigoDoPacote = p.pacote?.codigo ?? (codigoBipado === '' ? null : codigoBipado);
    aoCadastrar({
      nome: p.nome, categoria: p.categoria, codigo: p.codigo, conferirCodigo: p.fonte === 'off',
      pacote: pacote && p.pacote ? { quantidade: p.pacote.quantidade, codigo: codigoDoPacote } : null,
      levarUnidade: unidade, codigoFoto: p.foto ? p.codigo : null,
    });
  }

  const detalhes = [p.marca, p.volume, p.teorAlcoolico !== null ? `${teor(p.teorAlcoolico)} de álcool` : ''].filter(Boolean).join(' · ');
  return (
    <div className="cat-fundo" onMouseDown={(e) => { if (e.target === e.currentTarget) aoFechar(); }}>
      <div className="cat-janela" role="dialog" aria-modal="true" aria-labelledby={tituloId}
        onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); aoFechar(); } }}>
        <header className="cat-janela-topo">
          <div>
            <h2 id={tituloId}>{p.nome}</h2>
            <p>{detalhes}</p>
          </div>
          <span className="cat-etiqueta">{p.categoria}</span>
          <button type="button" className="cat-fechar" aria-label="Fechar" onClick={aoFechar}>×</button>
        </header>

        <div className={`cat-colunas${p.pacote ? '' : ' cat-uma'}`}>
          <section className="cat-coluna">
            <QuadroFotoDoCatalogo codigo={p.codigo} nome={p.nome} temFoto={p.foto} classe="cat-foto-grande" />
            <h3>UNIDADE</h3>
            <p className="cat-codigo-caixa">{p.codigo}</p>
            <label className="cat-levar"><input type="checkbox" autoFocus checked={unidade} onChange={(e) => setUnidade(e.target.checked)} />Levar a unidade</label>
          </section>
          {p.pacote && (
            <section className="cat-coluna">
              <QuadroFotoDoCatalogo codigo={p.codigo} nome={p.nome} temFoto={p.foto} classe="cat-foto-grande" />
              <h3>{`PACOTE DE ${p.pacote.quantidade}`}</h3>
              {p.pacote.codigo !== null ? (
                <p className="cat-codigo-caixa">{p.pacote.codigo}</p>
              ) : (
                <div className="cat-codigo-caixa cat-bipar">
                  <input type="text" inputMode="numeric" placeholder="Bipe o código do pacote" aria-label="Bipe o código do pacote"
                    value={bipado} onChange={(e) => setBipado(e.target.value)} />
                </div>
              )}
              {bipadoInvalido && <p className="cat-erro" role="alert">Código inválido (confira os números)</p>}
              <label className="cat-levar"><input type="checkbox" checked={pacote} onChange={(e) => setPacote(e.target.checked)} />Levar o pacote</label>
            </section>
          )}
        </div>

        <dl className="cat-dados">
          <dt>Marca</dt><dd>{p.marca}</dd>
          <dt>Volume</dt><dd>{p.volume}</dd>
          {p.teorAlcoolico !== null && <><dt>Teor alcoólico</dt><dd>{teor(p.teorAlcoolico)}</dd></>}
          <dt>Setor</dt><dd>{`${p.setor} · ${p.categoria}`}</dd>
        </dl>
        {p.fonte === 'off' && <p className="cat-confira">Confira o código com a embalagem</p>}

        <footer className="cat-janela-rodape">
          <button type="button" className="primario" disabled={!podeCadastrar} onClick={cadastrar}>Cadastrar na loja</button>
          <p>Cadastrar leva a ficha para o seu estoque: você diz o preço, quanto pagou e quantos entraram.</p>
        </footer>
      </div>
    </div>
  );
}
