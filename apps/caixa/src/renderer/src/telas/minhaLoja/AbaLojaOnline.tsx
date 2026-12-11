import { useEffect, useRef, useState } from 'react';
import { FUSO_DA_LOJA, type PeriodoEscolhido } from '@origem/core';
import { msgErro, reais } from '@origem/ui';
import type { EstadoDaLojaOnline, MinhaLojaDados } from '../../../../shared/api';
import { ErroTela } from '../comum';
import { Traco } from '../financeiro/pecas';
import { CatalogoDaLoja } from './CatalogoBalcao';
import { ConectarNuvem, MSG_CONFERIR } from './ConectarNuvem';
import { PERIODO_PADRAO_BALCAO } from './DesempenhoBalcao';
import { DesempenhoOnline } from './DesempenhoOnline';
import { PedidoMinimo } from './PedidoMinimo';
import { PedidosOnline } from './PedidosOnline';
import { Interruptor } from './pecas';

export const TEXTO_TOPO_ONLINE = 'Na sacola, no cartão que vai junto do pedido, na porta e no story. Quem aponta a câmera vê o seu catálogo com preço online e pede com entrega.';
export { RODAPE_DESEMPENHO_ONLINE, VAZIOS_ONLINE } from './DesempenhoOnline';
export const MSG_CONECTE = 'Conecte à nuvem para pôr a loja no ar';
export const MSG_FALTA_SITE = 'Falta o endereço do site (passo 4)';
export const MSG_ATUALIZE_SITE = 'Atualize o site';

const ICONES = {
  entregador: 'M5.5 19a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM18.5 19a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM12 17.5 9 9h5l2 4.5M8 6h3',
  esgotados: 'M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.1A9.8 9.8 0 0 1 12 5c5 0 9 4.5 10 7a12 12 0 0 1-3 4.3M6.1 6.1A12 12 0 0 0 2 12c1 2.5 5 7 10 7a9.7 9.7 0 0 0 4-.9',
  minimo: 'M3 7h18v13H3zM8 7V4h8v3M3 13h18',
  taxa: 'M12 21s7-6.2 7-11.5a7 7 0 1 0-14 0C5 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  seta: 'M9 18l6-6-6-6',
  copiar: 'M9 9h11v11H9zM5 15V4h11',
  baixar: 'M12 3v12M7 10l5 5 5-5M4 20h16',
  whatsapp: 'M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-6.4A8 8 0 1 1 21 12z',
  nuvem: 'M7 18a4 4 0 0 1-.5-7.97A6 6 0 0 1 18 9.5 4.25 4.25 0 0 1 17.5 18z',
} as const;

/** Um cartão de configuração (o do print): ícone, título, a linha de baixo e a seta (ou o interruptor). */
function CartaoConfig({ icone, titulo, nota, aoAbrir, interruptor }: {
  icone: string; titulo: string; nota: string; aoAbrir?: () => void; interruptor?: { ligado: boolean; aoMudar: (v: boolean) => void };
}) {
  const miolo = (
    <>
      <span className="mloja-cartao-icone"><Traco d={icone} /></span>
      <span className="mloja-cartao-texto"><strong>{titulo}</strong><span className="mloja-apagado">{nota}</span></span>
    </>
  );
  return interruptor ? (
    <div className="mloja-cartao">
      {miolo}
      <Interruptor ligado={interruptor.ligado} nome={titulo} aoMudar={interruptor.aoMudar} />
    </div>
  ) : (
    <button type="button" className="mloja-cartao" onClick={aoAbrir}>{miolo}<span className="mloja-cartao-seta"><Traco d={ICONES.seta} /></span></button>
  );
}

/** "14:05" no horário da loja */
const horaDaLoja = (iso: string): string => new Date(iso).toLocaleTimeString('pt-BR', { timeZone: FUSO_DA_LOJA, hour: '2-digit', minute: '2-digit', hour12: false });

/** O link do site com a origem da visita (`?de=qr`, `?de=whatsapp`), que alimenta o "De onde vieram". */
export const linkComOrigem = (site: string, de: string): string => `${site.replace(/\/+$/, '')}/?de=${de}`;
export const linkDoWhatsApp = (site: string): string => `https://wa.me/?text=${encodeURIComponent(linkComOrigem(site, 'whatsapp'))}`;

/** A linha de estado da conexão, em linguagem simples (ou null enquanto não há conexão). */
export function textoDoEstado(n: EstadoDaLojaOnline | null): string | null {
  if (!n?.conectado) return null;
  if (n.erro) return MSG_CONFERIR[n.erro];
  return ['Conectado', n.publicadoEm ? `cardápio publicado às ${horaDaLoja(n.publicadoEm)}` : null, n.ultimoPedidoEm ? `último pedido às ${horaDaLoja(n.ultimoPedidoEm)}` : null]
    .filter(Boolean).join(' · ');
}

/**
 * A aba Loja online (print do 360giro, na paleta do Origem): o topo com o QR e o link de verdade (ou o "Conectar à nuvem"), os
 * cartões de configuração, o endereço para retirada, o desempenho real, os quadros, os pedidos online e o catálogo com o
 * "no ar" de cada produto. `nuvem` e `recarregarNuvem` vêm da Minha loja (o interruptor do canto usa o mesmo estado).
 */
export function AbaLojaOnline({ dados, recarregar, aoAbrirTaxa, aoAbrirModulo, aoAbrirPedido = () => {}, nuvem = null, recarregarNuvem = async () => {} }: {
  dados: MinhaLojaDados; recarregar: () => Promise<void>; aoAbrirTaxa: () => void; aoAbrirModulo: (id: 'equipe' | 'promocoes') => void;
  aoAbrirPedido?: (comandaId: string) => void; nuvem?: EstadoDaLojaOnline | null; recarregarNuvem?: () => Promise<void>;
}) {
  const { pedidoMinimoCentavos, mostrarEsgotados, entrega, enderecoRetirada } = dados.config.online;
  const [janela, setJanela] = useState<'minimo' | 'nuvem' | 'atualizar' | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [escolhido, setEscolhido] = useState<PeriodoEscolhido>(PERIODO_PADRAO_BALCAO);
  const [qr, setQr] = useState<string | null>(null);
  const [endereco, setEndereco] = useState(enderecoRetirada);
  const esgotadosId = useRef(crypto.randomUUID());
  const enderecoId = useRef(crypto.randomUUID());
  const site = nuvem?.conectado ? nuvem.site : null;

  useEffect(() => { setEndereco(enderecoRetirada); }, [enderecoRetirada]);
  useEffect(() => {
    setQr(null);
    if (!site) return;
    let vivo = true;
    Promise.resolve().then(() => window.api.qrDoLink(linkComOrigem(site, 'qr'))).then((u) => { if (vivo) setQr(u); }, (e: unknown) => { if (vivo) setErro(msgErro(e)); });
    return () => { vivo = false; };
  }, [site]);

  async function gravarEsgotados(valor: boolean) {
    setErro(null);
    try {
      await window.api.configurarMinhaLoja({ configId: esgotadosId.current, parcial: { online: { mostrarEsgotados: valor } } });
      esgotadosId.current = crypto.randomUUID();
      await recarregar();
    } catch (e) {
      esgotadosId.current = crypto.randomUUID();
      setErro(msgErro(e));
    }
  }
  async function gravarEndereco() {
    setErro(null);
    setAviso(null);
    try {
      await window.api.configurarMinhaLoja({ configId: enderecoId.current, parcial: { online: { enderecoRetirada: endereco.trim() } } });
      enderecoId.current = crypto.randomUUID();
      await recarregar();
      setAviso('Endereço para retirada salvo');
    } catch (e) {
      enderecoId.current = crypto.randomUUID();
      setErro(msgErro(e));
    }
  }
  async function copiarLink() {
    if (!site) return;
    setErro(null);
    try {
      await navigator.clipboard.writeText(site);
      setAviso('Link copiado');
    } catch {
      setErro('Não foi possível copiar o link');
    }
  }
  function baixarQr() {
    if (!qr) return;
    const a = document.createElement('a');
    a.href = qr;
    a.download = 'qr-loja-online.png';
    a.click();
  }
  async function mandarNoWhatsApp() {
    if (!site) return;
    setErro(null);
    try {
      await window.api.abrirLinkExterno(linkDoWhatsApp(site));
    } catch (e) {
      setErro(msgErro(e));
    }
  }
  const salvouMinimo = async () => { setJanela(null); await recarregar(); };
  const estado = textoDoEstado(nuvem);
  const notaTaxa = !entrega.taxaDefinida ? 'Taxa ainda não definida'
    : `Raio de ${String(entrega.raioKm).replace('.', ',')} km · ${entrega.modo === 'faixa' ? (entrega.faixas.length ? `${entrega.faixas.length} faixa(s)` : 'entrega grátis') : `fixa ${reais(entrega.fixaCentavos)} + ${reais(entrega.porKmCentavos)} por km`}`;

  return (
    <div className="mloja-aba">
      <section className="mloja-bloco mloja-destaque-bloco" aria-labelledby="mloja-online-titulo">
        <div className="mloja-qr-texto">
          <span className="mloja-eyebrow">LOJA ONLINE · ORIGEM PORÇÕES</span>
          <h2 id="mloja-online-titulo" className="mloja-qr-titulo">Mande este QR e o cliente recebe em casa</h2>
          <p className="mloja-qr-paragrafo">{TEXTO_TOPO_ONLINE}</p>

          {site ? (
            <>
              <div className="mloja-endereco"><code>{site}</code></div>
              <div className="mloja-botoes">
                <button type="button" className="primario" onClick={() => void copiarLink()}><Traco d={ICONES.copiar} />Copiar link</button>
                <button type="button" disabled={!qr} onClick={baixarQr}><Traco d={ICONES.baixar} />Baixar QR</button>
                <button type="button" onClick={() => void mandarNoWhatsApp()}><Traco d={ICONES.whatsapp} />Mandar no WhatsApp</button>
              </div>
            </>
          ) : (
            <div className="mloja-status">
              <strong>{nuvem?.conectado ? MSG_FALTA_SITE : MSG_CONECTE}</strong>
              <button type="button" className="primario" onClick={() => setJanela('nuvem')}><Traco d={ICONES.nuvem} />Conectar à nuvem</button>
            </div>
          )}
          {estado && (
            <div className="mloja-status">
              <span className={`mloja-ponto${nuvem?.erro ? '' : ' aberto'}`} aria-hidden="true" />
              <strong role="status">{estado}</strong>
              {site && <button type="button" className="mloja-link" onClick={() => setJanela('nuvem')}>ajustar a conexão ›</button>}
            </div>
          )}
          {site && nuvem?.siteDesatualizado && (
            <div className="mloja-status">
              <span className="mloja-ponto" aria-hidden="true" />
              <span className="mloja-cartao-texto">
                <strong>{MSG_ATUALIZE_SITE}</strong>
                <span className="mloja-apagado">Esta versão do programa trouxe um site novo: prepare a pasta de novo e envie ao Cloudflare.</span>
              </span>
              <button type="button" className="primario" onClick={() => setJanela('atualizar')}>Atualizar o site</button>
            </div>
          )}

          <div className="mloja-cartoes">
            <CartaoConfig icone={ICONES.entregador} titulo="Cadastrar entregadores" nota="Quem faz as entregas fica na Equipe" aoAbrir={() => aoAbrirModulo('equipe')} />
            <CartaoConfig icone={ICONES.esgotados} titulo="Mostrar esgotados"
              nota={mostrarEsgotados ? 'Ligado: o zerado aparece como esgotado' : 'Desligado: o zerado some da loja'}
              interruptor={{ ligado: mostrarEsgotados, aoMudar: (v) => void gravarEsgotados(v) }} />
            <CartaoConfig icone={ICONES.minimo} titulo="Pedido mínimo"
              nota={pedidoMinimoCentavos > 0 ? `Mínimo ${reais(pedidoMinimoCentavos)} em produtos` : 'Sem mínimo · qualquer valor entra'} aoAbrir={() => setJanela('minimo')} />
            <CartaoConfig icone={ICONES.taxa} titulo="Taxa e área de entrega" nota={notaTaxa} aoAbrir={aoAbrirTaxa} />
          </div>

          <form className="mloja-endereco-retirada" onSubmit={(e) => { e.preventDefault(); void gravarEndereco(); }}>
            <label className="cli-campo">
              <span className="cli-rotulo">Endereço para retirada</span>
              <input type="text" maxLength={200} autoComplete="off" placeholder="Rua, número e bairro: o cliente vê em &quot;Retirar na loja&quot;"
                value={endereco} onChange={(e) => setEndereco(e.target.value)} />
            </label>
            <button type="submit" disabled={endereco.trim() === enderecoRetirada}>Salvar endereço</button>
          </form>
          <ErroTela erro={erro} />
          {aviso && <p className="ok" role="status">{aviso}</p>}
        </div>
        <div className="mloja-folha mloja-folha-online">
          {qr ? <img src={qr} alt="QR da loja online" width={170} height={170} /> : <p className="mloja-folha-vazio">{site ? 'Gerando o QR…' : 'Sem link ainda'}</p>}
        </div>
      </section>

      <DesempenhoOnline escolhido={escolhido} aoEscolher={setEscolhido} />

      <PedidosOnline aoAbrir={aoAbrirPedido} />

      <CatalogoDaLoja modo="online" aoCriarPromocao={() => aoAbrirModulo('promocoes')} />

      {janela === 'minimo' && <PedidoMinimo centavos={pedidoMinimoCentavos} aoSalvar={salvouMinimo} aoFechar={() => setJanela(null)} />}
      {janela === 'nuvem' && <ConectarNuvem estado={nuvem} aoMudar={recarregarNuvem} aoFechar={() => setJanela(null)} />}
      {janela === 'atualizar' && <ConectarNuvem estado={nuvem} aoMudar={recarregarNuvem} aoFechar={() => setJanela(null)} abrirEm={4} />}
    </div>
  );
}
