import { useCallback, useEffect, useRef, useState } from 'react';
import { diaDaLoja, type Licenca, type PeriodoDePagamento, type PlanoPublico } from '@origem/core';
import { msgErro, reais } from '@origem/ui';
import type { EstadoDaLicenca } from '../../../../shared/api';
import { dataCurta } from '../../casca/useLicenca';
import './plano.css';

const PERIODOS: readonly PeriodoDePagamento[] = ['mensal', 'semestral', 'anual'];
const MESES: Record<PeriodoDePagamento, number> = { mensal: 1, semestral: 6, anual: 12 };
const PRECO: Record<PeriodoDePagamento, (p: PlanoPublico) => number> = {
  mensal: (p) => p.precoMensal, semestral: (p) => p.precoSemestral, anual: (p) => p.precoAnual,
};
const ROTULO_SITUACAO = { teste: 'Período de teste', ativa: 'Plano ativo', vencida: 'Plano vencido', bloqueada: 'Licença bloqueada', vitalicia: 'Plano vitalício' } as const;

const dataLonga = (dia: string): string => `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`;
const diasAte = (dia: string, hoje: string): number => {
  const utc = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
  return Math.round((utc(dia) - utc(hoje)) / 86_400_000);
};
/** O menor valor por mês entre os períodos com preço (o "a partir de" do cartão); `null` sem nenhum preço. */
function aPartirDe(p: PlanoPublico): number | null {
  const valores = PERIODOS.filter((x) => PRECO[x](p) > 0).map((x) => Math.round(PRECO[x](p) / MESES[x]));
  return valores.length === 0 ? null : Math.min(...valores);
}
/** O link do WhatsApp de vendas (só `wa.me`, que o main aceita) com o pedido já escrito. */
export function linkDeAssinatura(l: Licenca, plano: PlanoPublico, periodo: PeriodoDePagamento): string {
  const mensagem = `Quero assinar o plano ${plano.nome} ${periodo} para a loja ${l.nomeLoja}`;
  return `https://wa.me/${l.whatsappVendas.replace(/\D/g, '')}?text=${encodeURIComponent(mensagem)}`;
}

function CartaoDeSituacao({ estado, licenca }: { estado: EstadoDaLicenca; licenca: Licenca | null }) {
  if (!licenca) {
    return (
      <section className="plano-situacao" aria-label="Situação do plano">
        <p className="plano-situacao-rotulo">Origem ainda não ativado</p>
        {estado.tipo === 'prazo-ativacao' && <p className="plano-situacao-detalhe">Ative o Origem até {dataCurta(estado.ate)}</p>}
      </section>
    );
  }
  const nome = licenca.planos.find((p) => p.id === licenca.plano)?.nome ?? licenca.plano;
  const restam = licenca.validaAte === null ? null : diasAte(licenca.validaAte, diaDaLoja(new Date().toISOString()));
  return (
    <section className="plano-situacao" aria-label="Situação do plano">
      <p className="plano-situacao-rotulo">{ROTULO_SITUACAO[licenca.situacao]} · {nome}</p>
      {licenca.situacao === 'vitalicia' ? <p className="plano-situacao-dias">Sem vencimento</p>
        : restam !== null && licenca.situacao !== 'bloqueada' && (
          restam > 0 ? <p className="plano-situacao-dias">{restam} {restam === 1 ? 'dia' : 'dias'}</p>
            : <p className="plano-situacao-dias">{restam === 0 ? 'Vence hoje' : 'Vencido'}</p>
        )}
      {licenca.validaAte !== null && <p className="plano-situacao-detalhe">Vale até {dataLonga(licenca.validaAte)}</p>}
    </section>
  );
}

/** "Meu plano": a situação da licença, os planos para assinar pelo WhatsApp de vendas, a implementação e o histórico de pagamentos. */
export function MeuPlano({ aoConferir }: { aoConferir?: () => void } = {}) {
  const [estado, setEstado] = useState<EstadoDaLicenca | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [conferindo, setConferindo] = useState(false);
  const vivo = useRef(true);
  const ler = useCallback(() => {
    Promise.resolve().then(() => window.api.licencaEstado()).then((e) => { if (vivo.current) setEstado(e); }, (e) => { if (vivo.current) setErro(msgErro(e)); });
  }, []);
  useEffect(() => {
    vivo.current = true;
    ler();
    return () => { vivo.current = false; };
  }, [ler]);
  const [versao, setVersao] = useState<string | null>(null);
  useEffect(() => {
    let vivoVersao = true;
    Promise.resolve().then(() => window.api.versaoDoPrograma()).then((v) => { if (vivoVersao) setVersao(v); }, () => {});
    return () => { vivoVersao = false; };
  }, []);

  /** quem acabou de pagar confere na hora, sem esperar a próxima conferência (a cada 6 h) */
  async function conferirAgora() {
    setConferindo(true);
    setErro(null);
    try {
      await window.api.conferirLicencaAgora();
    } catch (e) {
      if (vivo.current) setErro(msgErro(e));
    } finally {
      if (vivo.current) setConferindo(false);
      ler();
      aoConferir?.();
    }
  }

  async function assinar(l: Licenca, plano: PlanoPublico, periodo: PeriodoDePagamento) {
    setErro(null);
    try {
      await window.api.abrirLinkExterno(linkDeAssinatura(l, plano, periodo));
    } catch (e) {
      setErro(msgErro(e));
    }
  }

  const rodape = versao && <p className="plano-versao">Versão {versao}</p>;
  if (!estado) return erro ? <p className="erro" role="alert">{erro}</p> : <p>Carregando…</p>;
  const licenca = estado.tipo === 'prazo-ativacao' ? null : estado.licenca;
  const planos = licenca ? [...licenca.planos].sort((a, b) => a.ordem - b.ordem) : [];
  // sem número do WhatsApp de vendas o link wa.me não leva a ninguém: sem os botões
  const temWhatsapp = licenca !== null && /\d/.test(licenca.whatsappVendas);

  return (
    <div className="tela plano">
      <CartaoDeSituacao estado={estado} licenca={licenca} />
      {licenca && (
        <div className="plano-conferir">
          <button type="button" disabled={conferindo} onClick={() => void conferirAgora()}>Conferir agora</button>
        </div>
      )}
      {erro && <p className="erro" role="alert">{erro}</p>}
      {licenca && (
        <>
          <header className="plano-cabecalho">
            <h3 className="plano-titulo">Escolha o plano da sua loja</h3>
            <p className="plano-sub">Cada plano leva tudo do anterior, e soma o dele.</p>
          </header>
          <div className="plano-grade">
            {planos.map((p, i) => {
              const minimo = aPartirDe(p);
              return (
                <article key={p.id} className={`plano-cartao${p.maisEscolhido ? ' destaque' : ''}`}>
                  {p.maisEscolhido && <span className="plano-faixa">Mais escolhido</span>}
                  <h4 className="plano-nome">{p.nome}</h4>
                  {minimo !== null && <p className="plano-preco">A partir de {reais(minimo)} /mês</p>}
                  <p className="plano-frase">{p.frase}</p>
                  <ul className="plano-itens">
                    {i > 0 && <li className="plano-anterior">+ Tudo do plano {planos[i - 1]!.nome}</li>}
                    {p.itens.map((item) => <li key={item}>{item}</li>)}
                  </ul>
                  <div className="plano-botoes">
                    {temWhatsapp ? PERIODOS.map((x) => (
                      <button key={x} type="button" className={p.maisEscolhido ? 'primario' : ''} onClick={() => void assinar(licenca, p, x)}>Assinar {x}</button>
                    )) : <p className="plano-sub">WhatsApp de vendas não configurado</p>}
                  </div>
                </article>
              );
            })}
          </div>
          {licenca.implementacao && (
            <section className="plano-implementacao" aria-label={licenca.implementacao.titulo}>
              <h3 className="plano-titulo">{licenca.implementacao.titulo}</h3>
              <p>{licenca.implementacao.texto}</p>
              <p className="plano-preco">{reais(licenca.implementacao.precoCentavos)}</p>
            </section>
          )}
          <section className="plano-historico" role="region" aria-label="Histórico de pagamentos">
            <h3 className="plano-titulo">Histórico de pagamentos</h3>
            {licenca.pagamentos.length === 0 ? <p className="plano-sub">Nenhuma cobrança registrada ainda.</p> : (
              <table>
                <tbody>
                  {licenca.pagamentos.map((g, i) => (
                    <tr key={i}>
                      <td>{dataLonga(g.pagoEm.slice(0, 10))}</td>
                      <td>{g.periodo.charAt(0).toUpperCase() + g.periodo.slice(1)}</td>
                      <td className="num">{reais(g.valorCentavos)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}
      {rodape}
    </div>
  );
}
