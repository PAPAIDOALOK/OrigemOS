import { useEffect, useRef, useState, type FormEvent } from 'react';
import { eanValido, mesmoGtin, normalize, parseReais, type Insumo, type Produto } from '@origem/core';
import { Atacado } from './Atacado';
import { ErroTela } from './comum';
import { FichaEditor } from './FichaEditor';
import { msgErro, num } from './formato';
import { nomeDoPacote, type PreenchimentoDoCatalogo } from './preenchimentoDoCatalogo';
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
 *
 * Com `preenchido` (vindo do catálogo Origem) os campos chegam preenchidos e o dono confere e muda tudo antes de salvar.
 * Salvar manda tudo para o main numa chamada só (`cadastrarDoCatalogo`): insumo (com a embalagem "Pacote de N"), produto
 * ligado a ele pela ficha, códigos de barras e a entrada de estoque, tudo numa transação; a foto vai depois. Cancelar não
 * grava nada. Os ids nascem uma vez: tentar de novo depois de um erro regrava os mesmos.
 */
export function NovoProduto({ aoCriar, aoCancelar, preenchido }: {
  aoCriar: (p: Produto) => void; aoCancelar: () => void; preenchido?: PreenchimentoDoCatalogo;
}) {
  const [nome, setNome] = useState(preenchido?.nome ?? '');
  const [categoria, setCategoria] = useState(preenchido?.categoria ?? '');
  const [preco, setPreco] = useState('');
  const [codigo, setCodigo] = useState(preenchido?.codigo ?? '');
  const [codigoPacote, setCodigoPacote] = useState(preenchido?.pacote?.codigo ?? '');
  const [pagou, setPagou] = useState('');
  const [entraram, setEntraram] = useState('');
  const [categorias, setCategorias] = useState<string[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  /** cadastrado, mas a foto não copiou: o dono lê o aviso e segue */
  const [cadastrado, setCadastrado] = useState<{ produto: Produto; aviso: string } | null>(null);
  const produtoId = useRef(crypto.randomUUID());
  const insumoId = useRef(crypto.randomUUID());
  const ocupado = useRef(false);
  /** a categoria que o catálogo trouxe, ainda sem o dono mexer: só ela é trocada pela da loja */
  const categoriaDoCatalogo = useRef(preenchido?.categoria ?? null);

  useEffect(() => {
    let vivo = true;
    Promise.resolve().then(() => window.api.listarProdutos()).then(
      (ps) => {
        if (!vivo) return;
        const lista = [...new Set(ps.map((p) => p.categoria).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
        setCategorias(lista);
        const doCatalogo = categoriaDoCatalogo.current;
        const daLoja = doCatalogo === null ? undefined : lista.find((c) => normalize(c) === normalize(doCatalogo));
        if (daLoja !== undefined) setCategoria((atual) => (atual === doCatalogo ? daLoja : atual));
      },
      () => { /* sem a lista, a categoria fica só digitada */ },
    );
    return () => { vivo = false; };
  }, []);

  /**
   * A foto do catálogo só vale para o código do catálogo: se o dono trocou (ou apagou) o código, pode ser outro produto,
   * e a foto não é copiada. O mesmo UPC-A com ou sem o 0 na frente conta como o mesmo código.
   */
  const codigoMudou = preenchido !== undefined && !mesmoGtin(codigo, preenchido.codigo);
  const codigoFoto = preenchido?.codigoFoto != null && !codigoMudou ? preenchido.codigoFoto : null;

  /** a unidade de entrada: "Pacote de N" quando só o pacote foi marcado, senão a unidade */
  const embalagemDaEntrada = preenchido?.pacote && !preenchido.levarUnidade ? nomeDoPacote(preenchido.pacote.quantidade) : null;

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (salvando || ocupado.current) return;
    const centavos = parseReais(preco);
    if (!nome.trim()) { setErro('Informe o nome'); return; }
    if (preco.trim() === '' || centavos === null || centavos < 0) { setErro('Preço inválido'); return; }
    // quanto pagou e quantos entraram: os dois ou nenhum
    const pagouCentavos = parseReais(pagou);
    const quantos = num(entraram);
    const temEntrada = pagou.trim() !== '' || entraram.trim() !== '';
    if (temEntrada) {
      if (pagou.trim() === '' || pagouCentavos === null || pagouCentavos < 0) { setErro('Informe quanto pagou'); return; }
      if (entraram.trim() === '' || !Number.isFinite(quantos) || quantos <= 0) { setErro('Informe quantos entraram'); return; }
    }
    const codigoUnidade = codigo.trim();
    const codigoDoPacote = codigoPacote.trim();
    if (preenchido) {
      if ((codigoUnidade !== '' && !eanValido(codigoUnidade)) || (preenchido.pacote && codigoDoPacote !== '' && !eanValido(codigoDoPacote))) {
        setErro('Código de barras inválido (confira os números)');
        return;
      }
      if (preenchido.pacote && codigoDoPacote !== '' && codigoDoPacote === codigoUnidade) {
        setErro('O código do pacote precisa ser diferente do código da unidade');
        return;
      }
    }
    const p: Produto = {
      id: produtoId.current, lojaId: 'origem', nome: nome.trim(), categoria: categoria.trim(), precoCentavos: centavos,
      codigo: codigoUnidade || null, faixasPreco: [], ficha: { fixos: [], grupos: [] }, combo: null, promocao: null,
      ativo: true, atualizadoEm: new Date().toISOString(),
    };
    ocupado.current = true;
    setSalvando(true);
    setErro(null);
    try {
      if (preenchido) {
        const nomePacote = preenchido.pacote ? nomeDoPacote(preenchido.pacote.quantidade) : null;
        const insumo: Insumo = {
          id: insumoId.current, lojaId: '', nome: p.nome, unidade: 'un', tipo: 'simples', volumeMl: null,
          embalagens: preenchido.pacote && nomePacote ? [{ nome: nomePacote, fator: preenchido.pacote.quantidade }] : [],
          estoqueMinimo: 0, ativo: true, atualizadoEm: p.atualizadoEm,
        };
        p.ficha = { fixos: [{ insumoId: insumo.id, quantidade: 1 }], grupos: [] };
        const codigos: { codigo: string; embalagem: string | null }[] = [];
        if (codigoUnidade !== '') codigos.push({ codigo: codigoUnidade, embalagem: null });
        if (nomePacote && codigoDoPacote !== '') codigos.push({ codigo: codigoDoPacote, embalagem: nomePacote });
        const entrada = temEntrada && pagouCentavos !== null
          ? { embalagem: embalagemDaEntrada, quantidade: quantos, custoTotalCentavos: pagouCentavos } : null;
        const { aviso } = await window.api.cadastrarDoCatalogo({ produto: p, insumo, codigos, entrada }, codigoFoto);
        if (aviso) { setCadastrado({ produto: p, aviso }); return; }
      } else {
        await window.api.salvarProduto(p);
      }
      aoCriar(p);
    } catch (err) {
      setErro(msgErro(err));
      setSalvando(false);
    } finally {
      ocupado.current = false;
    }
  }

  if (cadastrado) {
    return (
      <div className="tela">
        <p className="nota" role="status">{cadastrado.aviso}</p>
        <div className="acoes"><button type="button" className="primario" onClick={() => aoCriar(cadastrado.produto)}>Continuar</button></div>
      </div>
    );
  }

  return (
    <div className="tela">
      <form className="form" onSubmit={(e) => void salvar(e)}>
        <label>Nome<input value={nome} onChange={(e) => setNome(e.target.value)} /></label>
        <label>Categoria
          <input list="categorias-produto" value={categoria} onChange={(e) => { categoriaDoCatalogo.current = null; setCategoria(e.target.value); }} />
        </label>
        <datalist id="categorias-produto">{categorias.map((c) => <option key={c} value={c} />)}</datalist>
        <label>Preço (R$)<input inputMode="decimal" placeholder="0,00" value={preco} onChange={(e) => setPreco(e.target.value)} /></label>
        <label>Código (opcional)
          <input className={preenchido?.conferirCodigo ? 'conferir' : undefined} value={codigo} onChange={(e) => setCodigo(e.target.value)} />
        </label>
        {preenchido?.conferirCodigo && <p className="nota">Confira o código com a embalagem</p>}
        {preenchido?.codigoFoto != null && codigoMudou && <p className="nota">A foto do catálogo não foi usada porque o código mudou</p>}
        {preenchido?.pacote && (
          <fieldset>
            <legend>Embalagem de compra</legend>
            <p>{nomeDoPacote(preenchido.pacote.quantidade)}</p>
            <label>Código do pacote (opcional)<input value={codigoPacote} onChange={(e) => setCodigoPacote(e.target.value)} /></label>
          </fieldset>
        )}
        {preenchido && (
          <fieldset>
            <legend>Entrada no estoque (opcional)</legend>
            <label>Quanto pagou (R$, no total)<input inputMode="decimal" placeholder="0,00" value={pagou} onChange={(e) => setPagou(e.target.value)} /></label>
            <label>{embalagemDaEntrada ? `Quantos entraram (${embalagemDaEntrada})` : 'Quantos entraram (unidades)'}
              <input inputMode="decimal" value={entraram} onChange={(e) => setEntraram(e.target.value)} />
            </label>
          </fieldset>
        )}
        <ErroTela erro={erro} />
        <div className="acoes">
          <button type="button" onClick={aoCancelar}>Cancelar</button>
          <button type="submit" className="primario" disabled={salvando}>Cadastrar produto</button>
        </div>
      </form>
    </div>
  );
}
