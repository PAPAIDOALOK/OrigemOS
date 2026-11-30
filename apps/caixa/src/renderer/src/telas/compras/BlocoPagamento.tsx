import { useEffect, useId, useState } from 'react';
import { parseReais, type FormaPagamentoCompra, type NovaCompra } from '@origem/core';
import { reais } from '@origem/ui';
import { NOME_FORMA_COMPRA } from '../fornecedores/PagarConta';
import { diaLocal } from '../Posicao';

/** As formas de pagar fornecedor, na ordem do print; "Dinheiro do caixa" entra no fim só com o caixa aberto. */
const FORMAS = (Object.keys(NOME_FORMA_COMPRA) as FormaPagamentoCompra[]).filter((f) => f !== 'dinheiro_caixa');

export interface LinhaParcela { chave: number; vencimento: string; valor: string }

/** O que o bloco guarda enquanto o dono preenche; `paraCompra` vira o pagamento da NovaCompra. */
export interface EstadoPagamento {
  tipo: 'pago' | 'a_prazo';
  forma: FormaPagamentoCompra | null;
  pagoEm: string;
  parcelas: LinhaParcela[];
  /** parcela única que acompanha o total enquanto o dono não mexe no valor */
  acompanhaTotal: boolean;
}

/** "R$ 1.320,00" → "1.320,00" */
export const semMoeda = (centavos: number): string => reais(centavos).replace(/^R\$\s*/, '');

let proxima = 0;
const parcela = (vencimento: string, valor: string): LinhaParcela => ({ chave: proxima++, vencimento, valor });

/** Pago (sem forma escolhida, como no print) e uma parcela de 30 dias pronta para quem trocar para A prazo. */
export function pagamentoInicial(): EstadoPagamento {
  return { tipo: 'pago', forma: null, pagoEm: diaLocal(), parcelas: [parcela(diaLocal(-30), '')], acompanhaTotal: true };
}

/** A prazo com as duplicatas da nota (sem duplicatas, o padrão). */
export function pagamentoDaNota(duplicatas: { vencimento: string; valorCentavos: number }[]): EstadoPagamento {
  if (duplicatas.length === 0) return pagamentoInicial();
  return {
    tipo: 'a_prazo', forma: null, pagoEm: diaLocal(),
    parcelas: duplicatas.map((d) => parcela(d.vencimento, semMoeda(d.valorCentavos))), acompanhaTotal: false,
  };
}

/** Os valores digitados de cada parcela (a única que acompanha o total usa o total). */
function valoresDasParcelas(p: EstadoPagamento, totalCentavos: number): string[] {
  return p.acompanhaTotal && p.parcelas.length === 1 ? [semMoeda(totalCentavos)] : p.parcelas.map((x) => x.valor);
}

/** O pagamento pronto para `validarCompra`, ou a pendência que ainda falta (texto para o dono). */
export function paraCompra(p: EstadoPagamento, totalCentavos: number): NovaCompra['pagamento'] | { pendencia: string } {
  if (p.tipo === 'pago') {
    if (p.forma === null) return { pendencia: 'Escolha como pagou.' };
    return { tipo: 'pago', forma: p.forma, pagoEm: p.pagoEm };
  }
  const valores = valoresDasParcelas(p, totalCentavos);
  const parcelas = [];
  for (const [i, x] of p.parcelas.entries()) {
    const v = parseReais(valores[i] ?? '');
    if (v === null || v <= 0) return { pendencia: `Valor inválido na parcela ${i + 1}` };
    parcelas.push({ numero: i + 1, vencimento: x.vencimento, valorCentavos: v });
  }
  return { tipo: 'a_prazo', parcelas };
}

/** AAAA-MM-DD mais `dias` dias, sem fuso (conta em UTC só para somar). */
function somarDias(dia: string, dias: number): string {
  const [a, m, d] = dia.split('-').map(Number);
  const t = new Date(Date.UTC(a!, m! - 1, d! + dias));
  return t.toISOString().slice(0, 10);
}

/**
 * Pagamento da compra (print compras-sem-nota): Pago (forma e "Pago em") ou A prazo (parcelas que somam o total).
 * "Dinheiro do caixa" só aparece com o caixa aberto, como em Pagar conta.
 */
export function BlocoPagamento({ valor, totalCentavos, aoMudar }: {
  valor: EstadoPagamento; totalCentavos: number; aoMudar: (p: EstadoPagamento) => void;
}) {
  const tituloId = useId();
  const formaId = useId();
  const [caixaAberto, setCaixaAberto] = useState(false);
  useEffect(() => {
    let vivo = true;
    Promise.resolve().then(() => window.api.sessaoAberta()).then((s) => { if (vivo) setCaixaAberto(s !== null); }, () => {});
    return () => { vivo = false; };
  }, []);

  const formas = caixaAberto ? [...FORMAS, 'dinheiro_caixa' as const] : FORMAS;
  const valores = valoresDasParcelas(valor, totalCentavos);
  const mudar = (m: Partial<EstadoPagamento>) => aoMudar({ ...valor, ...m });

  function mudarParcela(i: number, m: Partial<LinhaParcela>) {
    const parcelas = valor.parcelas.map((x, k) => (k === i ? { ...x, valor: valores[k] ?? '', ...m } : { ...x, valor: valores[k] ?? '' }));
    mudar({ parcelas, acompanhaTotal: valor.acompanhaTotal && m.valor === undefined });
  }

  /** + Parcela: vence 30 dias depois da última e o total é dividido igualmente (o resto dos centavos na última). */
  function maisParcela() {
    const ultima = valor.parcelas[valor.parcelas.length - 1];
    const vencimentos = [...valor.parcelas.map((x) => x.vencimento), somarDias(ultima?.vencimento ?? diaLocal(), 30)];
    const n = vencimentos.length;
    const cada = Math.floor(totalCentavos / n);
    const parcelas = vencimentos.map((v, i) => {
      const centavos = i === n - 1 ? totalCentavos - cada * (n - 1) : cada;
      return { ...(valor.parcelas[i] ?? parcela(v, '')), vencimento: v, valor: centavos > 0 ? semMoeda(centavos) : '' };
    });
    mudar({ parcelas, acompanhaTotal: false });
  }

  function tirarParcela(i: number) {
    mudar({ parcelas: valor.parcelas.filter((_, k) => k !== i).map((x, k) => ({ ...x, valor: valores[k >= i ? k + 1 : k] ?? '' })), acompanhaTotal: false });
  }

  return (
    <section className="cmp-cartao cmp-pagamento" aria-labelledby={tituloId}>
      <div className="cmp-pagamento-cabeca">
        <h4 id={tituloId}>Pagamento</h4>
        <div className="cmp-alternador">
          <button type="button" aria-pressed={valor.tipo === 'pago'} className={valor.tipo === 'pago' ? 'ativa' : ''}
            onClick={() => mudar({ tipo: 'pago' })}>Pago</button>
          <button type="button" aria-pressed={valor.tipo === 'a_prazo'} className={valor.tipo === 'a_prazo' ? 'ativa' : ''}
            onClick={() => mudar({ tipo: 'a_prazo' })}>A prazo</button>
        </div>
      </div>

      {valor.tipo === 'pago' ? (
        <>
          <div className="cmp-campo">
            <span className="cmp-rotulo" id={formaId}>Como pagou</span>
            <div className="cli-formas" role="radiogroup" aria-labelledby={formaId}>
              {formas.map((f) => (
                <label key={f} className={`cli-forma${valor.forma === f ? ' ativo' : ''}`}>
                  <input type="radio" name={`forma-compra-${formaId}`} value={f} checked={valor.forma === f} onChange={() => mudar({ forma: f })} />
                  {NOME_FORMA_COMPRA[f]}
                </label>
              ))}
            </div>
          </div>
          <label className="cmp-campo">
            <span className="cmp-rotulo">Pago em</span>
            <input type="date" value={valor.pagoEm} onChange={(e) => mudar({ pagoEm: e.target.value })} />
          </label>
          <p className="cmp-ajuda">A compra entra como paga no Financeiro, em Compras de estoque.</p>
        </>
      ) : (
        <>
          <ul className="cmp-parcelas">
            {valor.parcelas.map((x, i) => (
              <li key={x.chave} className="cmp-parcela">
                <span className="cmp-parcela-numero">{`Parcela ${i + 1}`}</span>
                <input type="date" aria-label={`Vencimento da parcela ${i + 1}`} value={x.vencimento}
                  onChange={(e) => mudarParcela(i, { vencimento: e.target.value })} />
                <span className="cmp-dinheiro">
                  <span aria-hidden="true">R$</span>
                  <input type="text" inputMode="decimal" aria-label={`Valor da parcela ${i + 1}`} placeholder="0,00" value={valores[i] ?? ''}
                    onChange={(e) => mudarParcela(i, { valor: e.target.value })} />
                </span>
                {valor.parcelas.length > 1 && (
                  <button type="button" className="cmp-tirar" aria-label={`Tirar a parcela ${i + 1}`} onClick={() => tirarParcela(i)}>×</button>
                )}
              </li>
            ))}
          </ul>
          <button type="button" className="cmp-mais-parcela" onClick={maisParcela}>+ Parcela</button>
          <p className="cmp-ajuda">A compra entra como conta a pagar no Financeiro, em Compras de estoque.</p>
        </>
      )}
    </section>
  );
}
