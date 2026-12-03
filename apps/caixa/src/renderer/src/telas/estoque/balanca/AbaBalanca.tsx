import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { digitosDoValor, type Balanca, type Produto } from '@origem/core';
import { MSG_RESTAURANDO } from '../../../../../shared/api';
import { EVENTO_OPERADOR } from '../../comum';
import { msgErro } from '../../formato';
import { IconeBal, tituloDoTipo } from './Etiqueta';
import { FormBalanca } from './FormBalanca';
import { GuiaBalanca } from './GuiaBalanca';
import { TabelaBalanca } from './TabelaBalanca';
import { TestarEtiqueta } from './TestarEtiqueta';
import './balanca.css';

/** O formato de uma balança de etiqueta, na lista: "Prefixo 2 · código de 6 dígitos · peso em 5 dígitos". */
function formatoDe(b: Balanca): string | null {
  if (b.tipo === 'visor') return null;
  return `Prefixo ${b.prefixo} · código de ${b.digitos} dígitos · ${b.tipo === 'peso' ? 'peso' : 'preço'} em ${digitosDoValor(b)} dígitos`;
}

/** Dígitos da tabela para baixar: os da primeira balança que imprime etiqueta; sem nenhuma, 6 (o comum, como no print). */
const digitosDaTabela = (bs: readonly Balanca[]): number => bs.find((b) => b.tipo !== 'visor')?.digitos ?? 6;

/**
 * Aba Balança do Estoque (print `inventory_aba=balanca&ver=balancas`), nesta ordem: o guia, Minhas balanças, Adicionar
 * balança, Enviar a tabela para a balança e Testar uma etiqueta. Gravar (balança ou tabela) pede o gerente como os
 * outros cadastros: com o operador gerente, ou sem gerente ativo na loja, grava direto; senão pede o PIN de um gerente
 * uma vez e então grava. `restaurando` bloqueia gravar.
 */
export function AbaBalanca({ restaurando }: { restaurando: boolean }) {
  const id = useId();
  const [balancas, setBalancas] = useState<Balanca[] | null>(null);
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [erroLista, setErroLista] = useState<string | null>(null);
  const [editando, setEditando] = useState<Balanca | null>(null);
  /** muda a cada gravação: o formulário de adicionar volta em branco */
  const [versaoForm, setVersaoForm] = useState(0);
  const [pendente, setPendente] = useState<(() => Promise<void>) | null>(null);
  const [pin, setPin] = useState('');
  const [erroPin, setErroPin] = useState<string | null>(null);
  const confirmando = useRef(false);

  const recarregar = useCallback(async () => {
    try {
      const [bs, ps] = await Promise.all([
        Promise.resolve().then(() => window.api.listarBalancas()), Promise.resolve().then(() => window.api.listarProdutos()),
      ]);
      setBalancas(bs);
      setProdutos(ps);
      setErro(null);
    } catch (e) { setErro(msgErro(e)); }
  }, []);
  useEffect(() => { void recarregar(); }, [recarregar]);

  /** roda `acao` já (operador gerente, ou loja sem gerente) ou guarda para depois do PIN de um gerente */
  const autorizar = useCallback(async (acao: () => Promise<void>) => {
    const [operador, pessoas] = await Promise.all([window.api.operadorAtual(), window.api.listarPessoas()]);
    const gerenteAtivo = !!operador && pessoas.some((p) => p.id === operador.id && p.ativo && p.gerente);
    if (gerenteAtivo || !pessoas.some((p) => p.ativo && p.gerente)) await acao();
    else { setErroPin(null); setPendente(() => acao); }
  }, []);

  async function confirmarPin() {
    if (!pendente || confirmando.current || pin.trim() === '') return;
    confirmando.current = true;
    try {
      const gerente = await window.api.entrarOperador(pin.trim(), { exigirGerente: true });
      window.dispatchEvent(new CustomEvent(EVENTO_OPERADOR, { detail: gerente }));
      const acao = pendente;
      setPendente(null);
      await acao();
    } catch (e) {
      setErroPin(msgErro(e));
    } finally {
      setPin('');
      confirmando.current = false;
    }
  }

  const salvo = () => { setEditando(null); setVersaoForm((v) => v + 1); void recarregar(); };

  async function arquivar(b: Balanca) {
    if (restaurando) return;
    setErroLista(null);
    try {
      await autorizar(async () => {
        try {
          await window.api.salvarBalanca({ ...b, ativo: false, atualizadoEm: new Date().toISOString() });
          if (editando?.id === b.id) setEditando(null);
          void recarregar();
        } catch (e) { setErroLista(msgErro(e)); }
      });
    } catch (e) { setErroLista(msgErro(e)); }
  }

  const lista = balancas ?? [];
  return (
    <div className="bal-pagina">
      <GuiaBalanca />
      {erro && <p className="erro" role="alert">{erro}</p>}

      <section className="bal-cartao" aria-labelledby={`${id}-minhas`}>
        <h3 id={`${id}-minhas`} className="bal-minhas-titulo"><IconeBal nome="balanca" />Minhas balanças</h3>
        {balancas !== null && lista.length === 0 && (
          <p className="bal-vazio">Nenhuma balança cadastrada. Se a sua imprime etiqueta, cadastre para o caixa saber ler o código. Se só mostra o peso no visor, cadastre também: o caixa pergunta o peso ao tocar no item.</p>
        )}
        {lista.length > 0 && (
          <ul className="bal-lista" aria-label="Minhas balanças">
            {lista.map((b) => {
              const marca = [b.marca, b.modelo].filter(Boolean).join(' · ');
              const formato = formatoDe(b);
              return (
                <li key={b.id}>
                  <div className="bal-item">
                    <strong>{b.nome}</strong>
                    <span className="bal-selo">{tituloDoTipo(b.tipo)}</span>
                    {marca && <span className="bal-apagado">{marca}</span>}
                    {formato && <span className="bal-apagado">{formato}</span>}
                  </div>
                  <div className="bal-item-botoes">
                    <button type="button" className="bal-secundario" onClick={() => setEditando(b)}>Editar</button>
                    <button type="button" className="bal-secundario" disabled={restaurando} onClick={() => void arquivar(b)}>Arquivar</button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {erroLista && <p className="erro" role="alert">{erroLista}</p>}
      </section>

      <FormBalanca key={editando ? `e-${editando.id}` : `n-${versaoForm}`} editando={editando} restaurando={restaurando}
        autorizar={autorizar} aoSalvar={salvo} aoCancelar={() => setEditando(null)} />

      {pendente && (
        <form className="bal-cartao bal-gerente" onSubmit={(e) => { e.preventDefault(); void confirmarPin(); }}>
          <h4>Gerente</h4>
          <p className="bal-ajuda">Gravar precisa do PIN de um gerente.</p>
          <span className="bal-linha">
            <input type="password" inputMode="numeric" autoComplete="off" aria-label="PIN do gerente" value={pin} autoFocus
              onChange={(e) => setPin(e.target.value)} />
            <button type="submit" className="primario" disabled={restaurando || pin.trim() === ''}>{restaurando ? MSG_RESTAURANDO : 'Confirmar'}</button>
            <button type="button" className="bal-secundario" onClick={() => { setPendente(null); setPin(''); }}>Cancelar</button>
          </span>
          {erroPin && <p className="erro" role="alert">{erroPin}</p>}
        </form>
      )}

      <TabelaBalanca produtos={produtos} digitos={digitosDaTabela(lista)} restaurando={restaurando} autorizar={autorizar} aoAplicar={() => void recarregar()} />
      <TestarEtiqueta balancas={lista} produtos={produtos} />
    </div>
  );
}
