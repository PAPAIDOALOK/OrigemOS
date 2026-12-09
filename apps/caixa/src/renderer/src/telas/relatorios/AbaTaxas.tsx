import { useState, type FormEvent } from 'react';
import { FORMAS_MAQUININHA, type FormaMaquininha, type PercentuaisMaquininha } from '@origem/core';
import { ErroTela } from '../comum';
import { ComGerente } from '../financeiro/Dialogos';
import type { PropsAba } from './Abas';
import { Cards } from './Cards';
import { dataDoDia, NOME_FORMA, useRelatorio } from './dados';
import { dinheiro, type CardRelatorio, type Coluna, type DadosTabela } from './exportar';
import { BarraExportar, TabelaRelatorio } from './TabelaRelatorio';

const COLUNAS: readonly Coluna[] = [
  { rotulo: 'Forma' }, { rotulo: 'Recebido', tipo: 'dinheiro' }, { rotulo: 'Taxa atual', tipo: 'percentual' }, { rotulo: 'Taxa estimada', tipo: 'dinheiro' },
];
const ESTIMATIVA = 'Estimativa: confira com o extrato da maquininha.';
const MSG_PERCENTUAL = 'Use um percentual de 0 a 100, como 1,99.';
/** O que ainda não existe no Origem (vem com a Minha loja). */
const NAO_COBRADAS = ['Taxa de serviço', 'Taxa de entrega'] as const;

/** centésimos de ponto percentual → "1,99" */
export const textoDoPercentual = (centesimos: number): string => (centesimos / 100).toFixed(2).replace('.', ',');

/** "1,99" / "1.99" / "2" → 199 (centésimos de ponto percentual); null se não é um percentual de 0 a 100 com até 2 casas. */
export function centesimosDoTexto(texto: string): number | null {
  const m = /^(\d{1,3})(?:[.,](\d{1,2}))?$/.exec(texto.trim());
  if (!m) return null;
  const valor = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  return valor <= 10000 ? valor : null;
}

const vazio = (): Record<FormaMaquininha, string> => ({ debito: '', credito: '', pix: '' });

/**
 * Taxas: as taxas da maquininha (Débito, Crédito e Pix, em %, editáveis com o PIN do gerente: valem de hoje em diante),
 * os cards Taxa estimada e um por forma (recebido × percentual do dia), e as taxas de serviço e de entrega, que ainda
 * não são cobradas no Origem.
 */
export function AbaTaxas({ aba, escolhido, periodo, textoPeriodo }: PropsAba) {
  const [versao, setVersao] = useState(0);
  const { dados, erro } = useRelatorio((p) => window.api.relatorioTaxas(p), escolhido, versao);
  const [recado, setRecado] = useState<string | null>(null);
  if (erro) return <ErroTela erro={erro} />;
  if (!dados) return <p className="rel-apagado">Carregando…</p>;
  const { porForma, totalCentavos, atual } = dados;
  const cards: CardRelatorio[] = [
    { rotulo: 'Taxa estimada', valor: dinheiro(totalCentavos), nota: ESTIMATIVA },
    ...FORMAS_MAQUININHA.map((f): CardRelatorio => ({
      rotulo: NOME_FORMA[f], valor: dinheiro(porForma[f].taxaCentavos), nota: `sobre ${dinheiro(porForma[f].recebidoCentavos)} recebido`,
    })),
  ];
  const tabela: DadosTabela = {
    titulo: 'Taxas por forma', subtitulo: 'O recebido no período em cada forma e a taxa estimada (a taxa que valia no dia de cada pagamento).',
    colunas: COLUNAS, totalCentavos,
    linhas: FORMAS_MAQUININHA.map((f) => [NOME_FORMA[f], porForma[f].recebidoCentavos, atual ? atual.percentuais[f] : null, porForma[f].taxaCentavos]),
  };
  return (
    <div className="rel-aba-conteudo">
      <FormTaxas key={atual?.definicaoId ?? 'nenhuma'} atual={atual?.percentuais ?? null} desde={atual?.desde ?? null}
        aoSalvar={() => { setRecado('Taxas salvas.'); setVersao((v) => v + 1); }} recado={recado} />
      <Cards itens={cards} />
      <BarraExportar aba={aba} periodo={periodo} textoPeriodo={textoPeriodo} cards={cards} tabela={tabela} />
      <TabelaRelatorio tabela={tabela} />
      <section className="rel-secao" aria-labelledby="rel-outras-taxas">
        <h3 id="rel-outras-taxas" className="rel-secao-titulo">Outras taxas</h3>
        <ul className="rel-nao-cobradas">
          {NAO_COBRADAS.map((t) => (
            <li key={t}><strong>{t}</strong><span className="rel-apagado">Ainda não cobrada no Origem.</span></li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function FormTaxas({ atual, desde, aoSalvar, recado }: {
  atual: PercentuaisMaquininha | null; desde: string | null; aoSalvar: () => void; recado: string | null;
}) {
  const [textos, setTextos] = useState<Record<FormaMaquininha, string>>(() =>
    (atual ? { debito: textoDoPercentual(atual.debito), credito: textoDoPercentual(atual.credito), pix: textoDoPercentual(atual.pix) } : vazio()));
  const [erro, setErro] = useState<string | null>(null);
  // a definição a gravar: o id fica o mesmo enquanto o diálogo do PIN está aberto (repetir não duplica)
  const [pedido, setPedido] = useState<{ definicaoId: string; percentuais: PercentuaisMaquininha } | null>(null);

  function salvar(e: FormEvent) {
    e.preventDefault();
    const valores = FORMAS_MAQUININHA.map((f) => centesimosDoTexto(textos[f] === '' ? '0' : textos[f]));
    if (valores.some((v) => v === null)) { setErro(MSG_PERCENTUAL); return; }
    const [debito, credito, pix] = valores as [number, number, number];
    setErro(null);
    setPedido({ definicaoId: crypto.randomUUID(), percentuais: { debito, credito, pix } });
  }

  // o diálogo do PIN é outro formulário: fica fora deste (formulário dentro de formulário não vale)
  return (
    <>
      <form className="rel-taxas" aria-labelledby="rel-taxas-titulo" onSubmit={salvar} noValidate>
        <h3 id="rel-taxas-titulo" className="rel-bloco-titulo">Taxas da maquininha</h3>
        <p className="rel-apagado">{desde ? `Em vigor desde ${dataDoDia(desde)}.` : 'Nenhuma taxa definida ainda: a estimativa fica em R$ 0,00.'}</p>
        <div className="rel-taxas-campos">
          {FORMAS_MAQUININHA.map((f) => (
            <label key={f} className="rel-taxa-campo">
              <span>{`${NOME_FORMA[f]} (%)`}</span>
              <input type="text" inputMode="decimal" placeholder="0,00" value={textos[f]}
                onChange={(e) => { const v = e.target.value; setTextos((t) => ({ ...t, [f]: v })); }} />
            </label>
          ))}
          <button type="submit" className="primario">Salvar</button>
        </div>
        {erro && <p className="erro" role="alert">{erro}</p>}
        {recado && !erro && <p className="ok" role="status">{recado}</p>}
      </form>
      {pedido && (
        <ComGerente titulo="Salvar as taxas da maquininha?" linha="Valem a partir de hoje." botao="Salvar" motivo={false}
          fazer={async (_m, pin) => { await window.api.definirTaxasMaquininha(pedido, pin); }}
          aoConcluir={() => { setPedido(null); aoSalvar(); }} aoFechar={() => setPedido(null)} />
      )}
    </>
  );
}
