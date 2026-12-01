import { useEffect, useState } from 'react';
import { regraVigente, rotuloLeveN, type Produto, type RegraLeveN } from '@origem/core';
import { msgErro } from '@origem/ui';
import { ErroTela } from '../comum';
import { ComoFunciona, dataCurta, TRACOS } from './pecas';

const CHAVE_RECOLHIDO = 'origem.caixa.promocoes.leven.recolhido';

export type EstadoRegra = 'valendo' | 'agendada' | 'encerrada' | 'desativada';
export const ROTULO_ESTADO_REGRA: Record<EstadoRegra, string> = {
  valendo: 'valendo agora', agendada: 'agendada', encerrada: 'encerrada', desativada: 'desativada',
};

/** Situação da regra em `agora` (início inclusivo, fim exclusivo; sem data vale sempre). */
export function estadoRegra(r: RegraLeveN, agora: string): EstadoRegra {
  if (!r.ativa) return 'desativada';
  if (regraVigente(r, agora)) return 'valendo';
  // ativa e fora da janela: antes do início ou depois do fim
  return r.inicio != null && Date.parse(agora) < Date.parse(r.inicio) ? 'agendada' : 'encerrada';
}

/** "Cervejas · Coca lata": as categorias e depois os produtos soltos. */
export function textoAlvo(r: RegraLeveN, produtos: Map<string, Produto>): string {
  return [...r.categorias, ...r.produtos.map((id) => produtos.get(id)?.nome ?? 'Produto removido')].join(' · ');
}

export function textoVigencia(inicio: string | null, fim: string | null): string {
  if (inicio && fim) return `de ${dataCurta(inicio)} até ${dataCurta(fim)}`;
  if (inicio) return `a partir de ${dataCurta(inicio)}`;
  if (fim) return `até ${dataCurta(fim)}`;
  return 'sem data para acabar';
}

const EXEMPLOS = [
  { rotulo: 'O CLÁSSICO DO BALCÃO', titulo: 'Cervejas: 3 por R$ 25,00', nota: 'avulso R$ 30,00 · o cliente economiza R$ 5,00' },
  { rotulo: 'MISTURANDO DENTRO DA CATEGORIA', titulo: 'Vinhos: 2 por R$ 89,90', nota: 'pode ser um tinto e um branco, qualquer rótulo do grupo' },
  { rotulo: 'LEVE 5, PAGUE 4', titulo: 'Energéticos: 5 por R$ 40,00', nota: 'o quinto sai de graça, sem você dar desconto na mão' },
] as const;

/** Aba Leve N por X (print `promocoes leve n por x.PNG`): o cartão explicativo, o botão de criar e a lista das regras. */
export function AbaLeveN({ versao, aoNova, aoEditar }: { versao: number; aoNova: () => void; aoEditar: (r: RegraLeveN) => void }) {
  const [regras, setRegras] = useState<RegraLeveN[] | null>(null);
  const [produtos, setProdutos] = useState<Map<string, Produto>>(new Map());
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const [rs, ps] = await Promise.all([window.api.listarRegrasLeveN(), window.api.listarProdutos()]);
        if (!vivo) return;
        setRegras(rs);
        setProdutos(new Map(ps.map((p) => [p.id, p])));
        setErro(null);
      } catch (e) {
        if (vivo) { setErro(msgErro(e)); setRegras((l) => l ?? []); }
      }
    })();
    return () => { vivo = false; };
  }, [versao]);

  const agora = new Date().toISOString();
  const lista = [...(regras ?? [])].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

  return (
    <div className="promo-aba">
      <ComoFunciona chave={CHAVE_RECOLHIDO} titulo="Como funciona o Leve N por X" chamada="Um preço fechado para quem leva mais"
        texto={'Você escolhe as categorias e diz quanto custa levar N itens delas. Todo produto da categoria entra, e eles somam '
          + 'entre si: no caixa e na vitrine, quando a quantidade bate, o preço do grupo entra sozinho no lugar da soma.'}
        exemplos={EXEMPLOS} icone={TRACOS.camadas}
        rodape={<>O caixa <strong>fecha o grupo sozinho</strong> quando a quantidade bate, e o que sobrar sai pelo preço normal. Ninguém precisa decorar a regra.</>}>
        <button type="button" className="primario promo-criar" onClick={aoNova}>
          <span aria-hidden="true">+</span>{lista.length === 0 ? 'Criar a primeira regra' : 'Nova regra'}
        </button>
      </ComoFunciona>
      <ErroTela erro={erro} />
      {regras === null ? <p>Carregando…</p> : lista.length > 0 && (
        <ul className="promo-lista" aria-label="Regras Leve N">
          {lista.map((r) => {
            const estado = estadoRegra(r, agora);
            const junto = r.acompanha ? produtos.get(r.acompanha.produtoId) : undefined;
            return (
              <li key={r.id}>
                <button type="button" className="promo-item" onClick={() => aoEditar(r)}>
                  <span className="promo-item-corpo">
                    <span className="promo-item-nome">{r.nome}</span>
                    <span>{rotuloLeveN(r)}</span>
                    <span className="promo-apagado">{textoAlvo(r, produtos)}</span>
                    <span className="promo-apagado">{textoVigencia(r.inicio, r.fim)}</span>
                    {r.acompanha && (
                      <span className="promo-apagado">{`acompanha ${r.acompanha.quantidade}× ${junto?.nome ?? 'Produto removido'}`}</span>
                    )}
                  </span>
                  <span className="promo-item-lado">
                    <span className={`promo-selo promo-estado-${estado}`}>{ROTULO_ESTADO_REGRA[estado]}</span>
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
