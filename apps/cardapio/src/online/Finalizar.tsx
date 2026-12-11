// Finalizar pedido, numa tela só: como receber (Retirar na loja ou Receber em casa), os dados do cliente e o pagamento
// na entrega ou na retirada. A taxa mostrada é a do `taxaDeEntrega` do core; o banco calcula de novo ao receber.
import { useState } from 'react';
import { LIMITES_ONLINE, taxaDeEntrega, type EnderecoOnline, type FormaPrevista, type TipoOnline } from '@origem/core';
import { reais } from '@origem/ui';
import type { Buscar } from '../api';
import { totalDaSacola, type LinhaSacola } from '../Sacola';
import type { DadosOnline } from './apiOnline';
import { Endereco, ENDERECO_VAZIO, errosDoEndereco, type EnderecoDigitado, type ErrosEndereco } from './Endereco';

export const MSG_FORA_DA_AREA = 'Fora da área de entrega';

/**
 * A soma que o pedido mínimo olha, igual à da nuvem (`fazer_pedido`): o preço publicado de cada produto × a quantidade,
 * sem acréscimos. Assim o site nunca deixa passar o que a nuvem vai recusar.
 */
export const somaParaOMinimo = (precos: Record<string, number>, sacola: readonly LinhaSacola[]): number =>
  sacola.reduce((t, l) => t + (precos[l.item.produtoId] ?? 0) * l.item.quantidade, 0);

const so = (t: string): string => t.replace(/\D/g, '');
const aparar = (t: string): string => t.trim().replace(/\s+/g, ' ');

/** 11912345678 → (11) 91234-5678; com 10 dígitos, (11) 1234-5678 (enquanto digita também) */
export function mascaraCelular(t: string): string {
  const d = so(t).slice(0, 11);
  if (d === '') return '';
  if (d.length <= 2) return `(${d}`;
  const ddd = d.slice(0, 2);
  const resto = d.slice(2);
  if (resto.length <= 4) return `(${ddd}) ${resto}`;
  const corte = d.length === 11 ? 5 : 4;
  return `(${ddd}) ${resto.slice(0, corte)}-${resto.slice(corte)}`;
}

/** "100" ou "100,50" em centavos; vazio é null; outro texto é NaN */
function centavosDe(t: string): number | null {
  const limpo = t.replace(/[R$\s.]/g, '').replace(',', '.');
  if (limpo === '') return null;
  return /^\d+(\.\d{1,2})?$/.test(limpo) ? Math.round(Number(limpo) * 100) : Number.NaN;
}

/** O que o Finalizar entrega para enviar (os itens e o total a tela de cima põe). */
export interface DadosDoPedido {
  tipo: TipoOnline; nome: string; telefone: string; endereco: EnderecoOnline | null;
  pagamento: { forma: FormaPrevista; trocoParaCentavos: number | null };
}

type Erros = ErrosEndereco & Partial<Record<'nome' | 'celular' | 'forma' | 'troco', string>>;

export const NOME_FORMA = (tipo: TipoOnline): Record<FormaPrevista, string> => ({
  dinheiro: 'Dinheiro',
  cartao: 'Cartão (na maquininha)',
  pix: tipo === 'entrega' ? 'Pix (na entrega)' : 'Pix (na retirada)',
});

export function Finalizar({ dados, sacola, buscar, enviando, erro, aoVoltar, aoEnviar }: {
  dados: DadosOnline; sacola: LinhaSacola[]; buscar: Buscar; enviando: boolean; erro: string | null;
  aoVoltar: () => void; aoEnviar: (p: DadosDoPedido) => void;
}) {
  const entregaLigada = dados.entrega.taxaDefinida && dados.entrega.mostrarNaLojaOnline && dados.entrega.pino !== null;
  const [tipo, setTipo] = useState<TipoOnline>(dados.retirada || !entregaLigada ? 'retirada' : 'entrega');
  const [nome, setNome] = useState('');
  const [celular, setCelular] = useState('');
  const [endereco, setEndereco] = useState<EnderecoDigitado>(ENDERECO_VAZIO);
  const [forma, setForma] = useState<FormaPrevista | null>(null);
  const [troco, setTroco] = useState('');
  const [erros, setErros] = useState<Erros>({});

  const subtotal = totalDaSacola(sacola);
  const taxa = tipo === 'entrega' && endereco.ponto ? taxaDeEntrega(dados.entrega, endereco.ponto) : null;
  const fora = taxa !== null && 'fora' in taxa;
  const taxaCentavos = taxa && 'taxaCentavos' in taxa ? taxa.taxaCentavos : 0;
  const total = subtotal + taxaCentavos;
  const faltaMinimo = somaParaOMinimo(dados.precos, sacola) < dados.pedidoMinimoCentavos;
  const formas = NOME_FORMA(tipo);

  function enviar() {
    const e: Erros = {};
    const n = aparar(nome);
    if (n === '' || n.length > LIMITES_ONLINE.nome) e.nome = 'Informe seu nome';
    const tel = so(celular);
    if (tel.length < 10 || tel.length > 11) e.celular = 'Celular com DDD, como (11) 91234-5678';
    if (tipo === 'entrega') Object.assign(e, errosDoEndereco(endereco));
    if (!forma) e.forma = 'Escolha como vai pagar';
    const trocoCentavos = forma === 'dinheiro' ? centavosDe(troco) : null;
    if (trocoCentavos !== null && (Number.isNaN(trocoCentavos) || trocoCentavos < total)) e.troco = `O troco precisa ser de pelo menos ${reais(total)}`;
    setErros(e);
    if (Object.keys(e).length > 0 || !forma) return;
    aoEnviar({
      tipo, nome: n, telefone: tel,
      endereco: tipo === 'entrega' && endereco.ponto ? {
        cep: so(endereco.cep), rua: aparar(endereco.rua), numero: aparar(endereco.numero), complemento: aparar(endereco.complemento),
        bairro: aparar(endereco.bairro), cidade: aparar(endereco.cidade), referencia: aparar(endereco.referencia),
        lat: endereco.ponto.lat, lng: endereco.ponto.lng,
      } : null,
      pagamento: { forma, trocoParaCentavos: trocoCentavos },
    });
  }

  const erroDo = (campo: keyof Erros) => (erros[campo] ? <span className="erro-campo" id={`erro-${campo}`}>{erros[campo]}</span> : null);
  const invalido = (campo: keyof Erros) => (erros[campo] ? { 'aria-invalid': true, 'aria-describedby': `erro-${campo}` } : {});

  return (
    <section className="finalizar" aria-labelledby="titulo-finalizar">
      <button type="button" className="voltar" onClick={aoVoltar}>Voltar ao cardápio</button>
      <h2 id="titulo-finalizar">Finalizar pedido</h2>

      <fieldset className="passo">
        <legend>Como você quer receber?</legend>
        {dados.retirada && (
          <label className="opcao">
            <input type="radio" name="tipo" checked={tipo === 'retirada'} onChange={() => setTipo('retirada')} /> Retirar na loja
          </label>
        )}
        {entregaLigada && (
          <label className="opcao">
            <input type="radio" name="tipo" checked={tipo === 'entrega'} onChange={() => setTipo('entrega')} /> Receber em casa
          </label>
        )}
        {tipo === 'retirada' && dados.loja.endereco !== '' && <p className="endereco-loja">{dados.loja.endereco}</p>}
      </fieldset>

      <fieldset className="passo">
        <legend>Seus dados</legend>
        <div className="contato">
          <label>Seu nome
            <input type="text" className="campo" autoComplete="name" maxLength={LIMITES_ONLINE.nome} value={nome}
              onChange={(e) => setNome(e.target.value)} {...invalido('nome')} />
          </label>
          {erroDo('nome')}
          <label>Celular
            <input type="tel" className="campo" inputMode="tel" autoComplete="tel-national" placeholder="(11) 91234-5678" value={celular}
              onChange={(e) => setCelular(mascaraCelular(e.target.value))} {...invalido('celular')} />
          </label>
          {erroDo('celular')}
        </div>
        {tipo === 'entrega' && dados.entrega.pino && (
          <Endereco buscar={buscar} valor={endereco} aoMudar={setEndereco} erros={erros} inicioDoMapa={dados.entrega.pino} />
        )}
        {fora && <p className="erro" role="alert">{MSG_FORA_DA_AREA}</p>}
        <p className="privacidade">Usamos seus dados só para entregar este pedido</p>
      </fieldset>

      <fieldset className="passo">
        <legend>{tipo === 'entrega' ? 'Pagamento na entrega' : 'Pagamento na retirada'}</legend>
        {(['dinheiro', 'cartao', 'pix'] as const).map((f) => (
          <label key={f} className="opcao">
            <input type="radio" name="forma" checked={forma === f} onChange={() => setForma(f)} /> {formas[f]}
          </label>
        ))}
        {erroDo('forma')}
        {forma === 'dinheiro' && (
          <>
            <label className="troco">Precisa de troco para quanto?
              <input type="text" className="campo" inputMode="decimal" placeholder="R$ (opcional)" value={troco}
                onChange={(e) => setTroco(e.target.value)} {...invalido('troco')} />
            </label>
            {erroDo('troco')}
          </>
        )}
      </fieldset>

      <div className="resumo">
        <ul className="resumo-itens">
          {sacola.map((l) => (
            <li key={l.item.id}><span>{l.item.quantidade}x {l.nome}</span> <span>{reais(l.unitCentavos * l.item.quantidade)}</span></li>
          ))}
        </ul>
        <p className="resumo-linha"><span>Subtotal</span> <span className="resumo-subtotal">{reais(subtotal)}</span></p>
        {tipo === 'entrega' && (
          <p className="resumo-linha"><span>Taxa de entrega</span> <span className="resumo-taxa">{taxa && !fora ? reais(taxaCentavos) : '—'}</span></p>
        )}
        <p className="resumo-linha resumo-total"><span>Total</span> <strong>{reais(total)}</strong></p>
      </div>
      {faltaMinimo && <p className="erro" role="status">Pedido mínimo {reais(dados.pedidoMinimoCentavos)}</p>}
      {erro && <p className="erro" role="alert">{erro}</p>}
      <button type="button" className="primario grande" disabled={enviando || fora || faltaMinimo || sacola.length === 0} onClick={enviar}>
        {enviando ? 'Enviando…' : 'Fazer pedido'}
      </button>
    </section>
  );
}
