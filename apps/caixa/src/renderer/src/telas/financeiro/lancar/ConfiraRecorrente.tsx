import { useId, useRef, useState } from 'react';
import { parseReais, validarRecorrente, type FormaPagamentoCompra } from '@origem/core';
import type { NovoRecorrente } from '@origem/db';
import { msgErro, reais } from '@origem/ui';
import { diaLocal } from '../../formato';
import {
  Cabeca, Campo, CampoFornecedor, EscolhaCategoria, PainelTotal, PilulaTipo, SelectForma, useDadosDoLancar, VoltarLink,
  type FornecedorEscolhido,
} from './comum';

/**
 * "Confira e lance" do Recorrente (pago todo mês): descrição, valor, dia do vencimento (1–31; o que passa do mês cai
 * no último dia), categoria, fornecedor (opcional), forma e `Começa em` (o mês, padrão este). O `recorrenteId` nasce
 * com a tela, então tentar de novo não cria dois.
 */
export function ConfiraRecorrente({ aoTrocar, aoVoltar, aoLancado }: { aoTrocar: () => void; aoVoltar: () => void; aoLancado: () => void }) {
  const { fornecedores, categorias, criarCategoria, erro: erroDados } = useDadosDoLancar();
  const [descricao, setDescricao] = useState('');
  const [valor, setValor] = useState('');
  const [dia, setDia] = useState(() => String(Number(diaLocal().slice(8, 10))));
  const [categoria, setCategoria] = useState('');
  const [fornecedor, setFornecedor] = useState<FornecedorEscolhido>({ id: null, nome: '' });
  const [forma, setForma] = useState<FormaPagamentoCompra>('dinheiro');
  const [desde, setDesde] = useState(() => diaLocal().slice(0, 7));
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const recorrenteId = useRef(crypto.randomUUID());
  const ids = { descricao: useId(), valor: useId(), dia: useId(), categoria: useId(), fornecedor: useId(), forma: useId(), desde: useId() };

  const centavos = valor.trim() === '' ? 0 : parseReais(valor);

  function montar(): NovoRecorrente | { pendencia: string } {
    if (descricao.trim() === '') return { pendencia: 'Informe a descrição' };
    if (centavos === null || centavos <= 0) return { pendencia: 'Informe o valor' };
    const d = Number(dia);
    if (!/^\d+$/.test(dia.trim()) || d < 1 || d > 31) return { pendencia: 'Escolha um dia de 1 a 31.' };
    if (categoria === '') return { pendencia: 'Escolha a categoria' };
    const r: NovoRecorrente = {
      recorrenteId: recorrenteId.current, descricao: descricao.trim(), valorCentavos: centavos, dia: d, categoria,
      fornecedorId: fornecedor.id, fornecedorNome: fornecedor.nome.trim() || null, forma, desde,
    };
    try {
      validarRecorrente(r);
    } catch (e) {
      return { pendencia: msgErro(e) };
    }
    return r;
  }

  const pronto = montar();

  async function lancar() {
    if (ocupado || 'pendencia' in pronto) return;
    setOcupado(true);
    setErro(null);
    try {
      await window.api.criarRecorrente(pronto);
      aoLancado();
    } catch (e) {
      setErro(msgErro(e));
      setOcupado(false);
    }
  }

  return (
    <div className="lan">
      <VoltarLink aoVoltar={aoVoltar} />
      <Cabeca titulo="Confira e lance" texto="Diga quanto é e o dia em que vence. Todo mês ele aparece em A pagar." />
      <div><PilulaTipo tipo="recorrente" aoTrocar={aoTrocar} /></div>
      {erroDados && <p className="erro" role="alert">{erroDados}</p>}

      <div className="lan-confira">
        <div className="lan-coluna">
          <section className="lan-bloco">
            <div className="lan-grade">
              <Campo rotulo="Descrição" para={ids.descricao}>
                <input id={ids.descricao} type="text" placeholder="Ex.: aluguel, internet, água" value={descricao}
                  onChange={(e) => setDescricao(e.target.value)} />
              </Campo>
              <Campo rotulo="Valor" para={ids.valor}>
                <span className="lan-dinheiro">
                  <span aria-hidden="true">R$</span>
                  <input id={ids.valor} type="text" inputMode="decimal" placeholder="0,00" value={valor} onChange={(e) => setValor(e.target.value)} />
                </span>
              </Campo>
              <Campo rotulo="Dia do vencimento" para={ids.dia} nota="Dia 31 cai no último dia dos meses mais curtos.">
                <input id={ids.dia} type="number" min={1} max={31} inputMode="numeric" value={dia} onChange={(e) => setDia(e.target.value)} />
              </Campo>
              <Campo rotulo="Categoria" para={ids.categoria}>
                <EscolhaCategoria id={ids.categoria} valor={categoria} categorias={categorias} vazio="Escolha a categoria"
                  aoMudar={setCategoria} aoCriar={criarCategoria} />
              </Campo>
              <Campo rotulo="Fornecedor (opcional)" para={ids.fornecedor}>
                <CampoFornecedor id={ids.fornecedor} valor={fornecedor} fornecedores={fornecedores} aoMudar={setFornecedor} />
              </Campo>
              <Campo rotulo="Forma de pagamento" para={ids.forma}>
                <SelectForma id={ids.forma} valor={forma} aoMudar={setForma} />
              </Campo>
              <Campo rotulo="Começa em" para={ids.desde}>
                <input id={ids.desde} type="month" value={desde} onChange={(e) => setDesde(e.target.value)} />
              </Campo>
            </div>
          </section>
        </div>

        <PainelTotal totalTexto={reais(centavos ?? 0)} botao="Lançar em Recorrentes"
          pendencia={'pendencia' in pronto ? pronto.pendencia : null} erro={erro} ocupado={ocupado} aoLancar={() => void lancar()} />
      </div>
    </div>
  );
}
