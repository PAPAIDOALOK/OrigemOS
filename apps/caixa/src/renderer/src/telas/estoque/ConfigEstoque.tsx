import { useCallback, useEffect, useRef, useState } from 'react';
import type { Insumo, Produto } from '@origem/core';
import { MSG_RESTAURANDO } from '../../../../shared/api';
import { SimularVenda } from '../SimularVenda';
import { fmtNum, msgErro, num } from '../formato';
import { itensDaFabricacao } from './AbaFabricacao';

type AbaMinimo = 'Produtos' | 'Insumos' | 'Fabricação própria' | 'Balança';
const ABAS_MINIMO: readonly AbaMinimo[] = ['Produtos', 'Insumos', 'Fabricação própria', 'Balança'];
type Medida = 'unidades' | 'pacotes';

/** "pacotes" = a maior embalagem do insumo (sem embalagem, conta a unidade). */
const maiorFator = (i: Insumo): number => Math.max(1, ...i.embalagens.map((e) => e.fator));
const plural = (n: number, um: string, varios: string): string => `${fmtNum(n)} ${n === 1 ? um : varios}`;

/**
 * Configurações do Estoque (engrenagem; print "Config do estoque"): Controle de validade (em construção), Estoque
 * mínimo em massa e, no fim, o Simular venda (teste). No Origem o mínimo existe só nos insumos: aplicar troca o
 * `estoqueMinimo` de cada insumo ativo (`salvarInsumo`, o resto do insumo igual); nas outras abas o botão fica desligado.
 */
export function ConfigEstoque({ restaurando, aoVoltar }: { restaurando: boolean; aoVoltar: () => void }) {
  const [insumos, setInsumos] = useState<Insumo[] | null>(null);
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [aba, setAba] = useState<AbaMinimo>('Produtos');
  const [valor, setValor] = useState('');
  const [medida, setMedida] = useState<Medida>('unidades');
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [aplicando, setAplicando] = useState(false);
  const [confirmando, setConfirmando] = useState(false); // mínimo 0 pede confirmação antes de aplicar
  const trava = useRef(false); // dois cliques no mesmo tick não aplicam duas vezes

  const carregar = useCallback(async () => {
    try {
      const [is, ps] = await Promise.all([window.api.listarInsumos(), window.api.listarProdutos()]);
      setInsumos(is);
      setProdutos(ps);
    } catch (e) {
      setMsg({ ok: false, texto: msgErro(e) });
    }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  const ativos = (insumos ?? []).filter((i) => i.ativo);
  const produtosAtivos = produtos.filter((p) => p.ativo);
  // a mesma regra da aba Fabricação própria: os fabricados (produto pronto conta uma vez) e os montados na hora
  const fabricacao = itensDaFabricacao(produtos, insumos ?? []);
  const quantos: Record<AbaMinimo, number> = {
    Produtos: produtosAtivos.length, Insumos: ativos.length, 'Fabricação própria': fabricacao.fabricados.length + fabricacao.montados.length, Balança: 0,
  };
  const n = quantos[aba];
  const minimo = num(valor);
  const valido = valor.trim() !== '' && Number.isFinite(minimo) && minimo >= 0;
  const podeAplicar = aba === 'Insumos' && insumos !== null && ativos.length > 0 && valido && !restaurando && !aplicando;

  // mínimo 0 tira o mínimo de quem tem (e some de Precisa de atenção): pede confirmação
  const comMinimo = ativos.filter((i) => i.estoqueMinimo > 0).length;
  const pedeConfirmar = minimo === 0 && comMinimo > 0;

  async function aplicar() {
    if (trava.current || !podeAplicar) return;
    if (pedeConfirmar && !confirmando) { setConfirmando(true); return; }
    setConfirmando(false);
    trava.current = true;
    setAplicando(true);
    setMsg(null);
    let feitos = 0;
    try {
      for (const i of ativos) {
        const novo = medida === 'pacotes' ? minimo * maiorFator(i) : minimo;
        await window.api.salvarInsumo({ ...i, estoqueMinimo: novo, atualizadoEm: new Date().toISOString() });
        feitos++;
      }
      setMsg({ ok: true, texto: `Mínimo aplicado a ${plural(feitos, 'insumo', 'insumos')}.` });
    } catch (e) {
      setMsg({ ok: false, texto: feitos > 0 ? `${msgErro(e)} (${plural(feitos, 'insumo já foi trocado', 'insumos já foram trocados')})` : msgErro(e) });
    } finally {
      trava.current = false;
      setAplicando(false);
      void carregar();
    }
  }

  const validade: { nome: string; detalhe: string }[] = [
    { nome: 'Produtos', detalhe: plural(produtosAtivos.length, 'produto', 'produtos') },
    { nome: 'Insumos', detalhe: plural(ativos.length, 'insumo', 'insumos') },
    { nome: 'Fabricação própria', detalhe: 'cada produção pede a validade do que foi feito' },
    { nome: 'Balança', detalhe: '0 produtos por quilo' },
  ];

  return (
    <div className="cfg-pagina">
      <div className="cfg-cabeca">
        <button type="button" className="cfg-voltar" onClick={aoVoltar}>
          <svg className="icone" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M12 19l-7-7 7-7" /></svg>Estoque
        </button>
        <h3>Configurações do Estoque</h3>
      </div>

      <section className="cfg-bloco" aria-labelledby="cfg-validade">
        <div className="cfg-bloco-topo">
          <div className="cfg-titulo"><h4 id="cfg-validade">Controle de validade</h4><span className="cfg-selo">Em construção</span></div>
          <p>
            Cada compra guarda a data de vencimento, a venda tira o que vence primeiro e o sistema avisa antes de vencer.
            Desligado, nenhuma tela pede validade e o produto mostra só a quantidade em estoque.
          </p>
        </div>
        {validade.map((v) => (
          <label key={v.nome} className="cfg-linha">
            <span><strong>{v.nome}</strong><span className="cfg-apagado">{v.detalhe}</span></span>
            <input type="checkbox" role="switch" className="cfg-chave" checked={false} disabled readOnly aria-label={`Controle de validade: ${v.nome}`} />
          </label>
        ))}
      </section>

      <section className="cfg-bloco" aria-labelledby="cfg-minimo">
        <div className="cfg-bloco-topo">
          <h4 id="cfg-minimo">Estoque mínimo</h4>
          <p>
            O sino avisa quando o estoque chega no mínimo. Aqui você troca o mínimo de todos os itens de uma aba de uma vez;
            depois dá para ajustar um a um na ficha.
          </p>
        </div>
        <div className="cfg-minimo">
          <div className="cfg-pilulas" role="tablist" aria-label="Aba do mínimo">
            {ABAS_MINIMO.map((a) => (
              <button key={a} type="button" role="tab" aria-selected={a === aba} className={`cfg-pilula${a === aba ? ' ativa' : ''}`}
                onClick={() => { setAba(a); setMsg(null); setConfirmando(false); }}>{a}</button>
            ))}
          </div>
          <div className="cfg-valor">
            <input aria-label="Valor do mínimo" inputMode="decimal" value={valor} onChange={(e) => { setValor(e.target.value); setMsg(null); setConfirmando(false); }} />
            <div className="cfg-medida">
              {(['unidades', 'pacotes'] as const).map((m) => (
                <button key={m} type="button" aria-pressed={m === medida} className={m === medida ? 'ativa' : ''} onClick={() => setMedida(m)}>{m}</button>
              ))}
            </div>
          </div>
          {aba !== 'Insumos' && <p className="cfg-apagado" role="note">O mínimo fica nos insumos.</p>}
          {valor.trim() !== '' && !valido && <p className="erro">Estoque mínimo inválido</p>}
          {confirmando ? (
            <>
              <p className="cfg-confirma" role="alert">
                {`Isso tira o mínimo de ${fmtNum(comMinimo)} insumos e eles deixam de aparecer em Precisa de atenção. Aplicar mesmo assim?`}
              </p>
              <div className="cfg-confirma-botoes">
                <button type="button" className="primario" disabled={!podeAplicar} onClick={() => void aplicar()}>Aplicar mesmo assim</button>
                <button type="button" onClick={() => setConfirmando(false)}>Cancelar</button>
              </div>
            </>
          ) : (
            <div>
              <button type="button" className="primario" disabled={!podeAplicar} onClick={() => void aplicar()}>
                {restaurando ? MSG_RESTAURANDO : `Aplicar aos ${fmtNum(n)} itens de ${aba.toLowerCase()}`}
              </button>
            </div>
          )}
          {msg && <p className={msg.ok ? 'ok' : 'erro'} role={msg.ok ? 'status' : 'alert'}>{msg.texto}</p>}
        </div>
      </section>

      <section className="cfg-bloco cfg-simular" aria-labelledby="cfg-simular">
        <div className="cfg-bloco-topo"><h4 id="cfg-simular">Simular venda (teste)</h4></div>
        <SimularVenda restaurando={restaurando} />
      </section>
    </div>
  );
}
