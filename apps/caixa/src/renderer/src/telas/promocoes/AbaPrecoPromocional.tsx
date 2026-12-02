import { useEffect, useState } from 'react';
import { estadoPromocao, type EstadoPromocao, type Produto } from '@origem/core';
import { msgErro, reais } from '@origem/ui';
import { ErroTela } from '../comum';
import { ComoFunciona, dataCurta, TRACOS } from './pecas';

const CHAVE_RECOLHIDO = 'origem.caixa.promocoes.preco.recolhido';

export const ROTULO_ESTADO_PROMOCAO: Record<EstadoPromocao, string> = {
  valendo: 'valendo agora', agendada: 'agendada', encerrada: 'encerrada', invalida: 'inválida',
};

const EXEMPLOS = [
  { rotulo: 'A OFERTA DA SEMANA', titulo: 'De R$ 12,90 por R$ 9,90', nota: 'o card mostra o preço riscado ao lado' },
  { rotulo: 'AGENDADA', titulo: 'Começa sexta, acaba domingo', nota: 'entra e sai sozinha, na data que você marcar' },
  { rotulo: 'CAMPANHA DO MÊS', titulo: '30 dias com preço menor', nota: 'vale no balcão e na loja online ao mesmo tempo' },
] as const;

/** Aba Preço promocional (print `promocoes preco promocional.PNG`): o cartão, o botão e os produtos com promoção. */
export function AbaPrecoPromocional({ versao, aoNovo, aoEditar }: { versao: number; aoNovo: () => void; aoEditar: (p: Produto) => void }) {
  const [produtos, setProdutos] = useState<Produto[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    window.api.listarProdutos()
      .then((ps) => { if (vivo) { setProdutos(ps); setErro(null); } })
      .catch((e: unknown) => { if (vivo) { setErro(msgErro(e)); setProdutos((l) => l ?? []); } });
    return () => { vivo = false; };
  }, [versao]);

  const agora = new Date().toISOString();
  const ofertas = (produtos ?? []).filter((p) => p.promocao && !p.ficha.combinacao).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

  return (
    <div className="promo-aba">
      <ComoFunciona chave={CHAVE_RECOLHIDO} titulo="Como funciona o preço promocional" chamada="O mesmo produto, mais barato, por um tempo"
        texto={'Você põe um preço promocional e diz até quando ele vale. O de/por aparece no card da vitrine e o caixa cobra o '
          + 'valor novo enquanto a data durar.'}
        exemplos={EXEMPLOS} icone={TRACOS.calendario}
        rodape={<>Quando a data passa, o preço <strong>volta ao normal sozinho</strong>. Você não precisa lembrar de desligar a oferta.</>}>
        <button type="button" className="primario promo-criar" onClick={aoNovo}>
          <span aria-hidden="true">+</span>{ofertas.length === 0 ? 'Pôr o primeiro produto em oferta' : 'Novo preço promocional'}
        </button>
      </ComoFunciona>
      <ErroTela erro={erro} />
      {produtos === null ? <p>Carregando…</p> : ofertas.length > 0 && (
        <ul className="promo-lista" aria-label="Preços promocionais">
          {ofertas.map((p) => {
            const promo = p.promocao!;
            const estado = estadoPromocao(p, agora) ?? 'invalida';
            return (
              <li key={p.id}>
                <button type="button" className="promo-item" onClick={() => aoEditar(p)}>
                  <span className="promo-item-corpo">
                    <span className="promo-item-nome">{p.nome}</span>
                    <span>{`de ${reais(p.precoCentavos)} por ${reais(promo.precoCentavos)}`}</span>
                    <span className="promo-apagado">{`de ${dataCurta(promo.inicio)} até ${dataCurta(promo.fim)}`}</span>
                  </span>
                  <span className="promo-item-lado">
                    <span className={`promo-selo promo-estado-${estado}`}>{ROTULO_ESTADO_PROMOCAO[estado]}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
