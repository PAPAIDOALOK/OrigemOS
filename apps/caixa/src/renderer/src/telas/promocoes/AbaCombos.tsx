import { useEffect, useState } from 'react';
import { combosDuplicados, economiaCombo, precoAvulsoCombo, type Produto } from '@origem/core';
import { msgErro, reais } from '@origem/ui';
import { ErroTela } from '../comum';
import { ComoFunciona, TRACOS } from './pecas';

const CHAVE_RECOLHIDO = 'origem.caixa.promocoes.combos.recolhido';

/** "Cerveja ×2 · Gelo": os produtos de dentro do combo, com a quantidade quando passa de 1. */
export function textoItensCombo(combo: Produto, produtos: Map<string, Produto>): string {
  return (combo.combo?.componentes ?? [])
    .map((c) => {
      const nome = produtos.get(c.produtoId)?.nome ?? 'Produto removido';
      return c.quantidade > 1 ? `${nome} ×${c.quantidade}` : nome;
    })
    .join(' · ');
}

/** "disp. 3", "sem controle" (combo sem insumo: nada limita) ou "Esgotado". */
export function textoDisponivel(n: number | null): string {
  if (n === null) return 'sem controle';
  return n <= 0 ? 'Esgotado' : `disp. ${n}`;
}

const EXEMPLOS = [
  { rotulo: 'DOIS QUE SEMPRE SAEM JUNTOS', titulo: '1 bebida + 1 salgadinho', nota: 'avulso R$ 18,00 · no combo R$ 15,90' },
  { rotulo: 'COM O QUE ACOMPANHA', titulo: '1 bebida + 2 copos + 1 gelo', nota: 'os copos saem dos insumos e baixam na venda' },
  { rotulo: 'KIT PARA LEVAR', titulo: '4 itens diferentes + 1 embalagem', nota: 'um só preço, uma só linha no caixa' },
] as const;

const BANNER = (
  <div className="promo-banner">
    <div className="promo-banner-arte" aria-hidden="true"><span /><span /><span /></div>
    <div>
      <span className="promo-rotulo promo-tinta">O BANNER É FEITO AQUI</span>
      <p className="promo-texto">
        Depois de escolher os itens, a última etapa gera a arte do combo com as fotos deles, em fundo branco. Dá para
        refazer quantas vezes quiser antes de salvar — e trocar depois.
      </p>
      <p className="promo-em-construcao">Em construção: a arte com IA chega numa próxima versão.</p>
    </div>
  </div>
);

/** Aba Combos e kits: o cartão explicativo, o botão de criar e a lista dos combos (tocar abre Editar combo). */
export function AbaCombos({ versao, aoNovo, aoEditar }: { versao: number; aoNovo: () => void; aoEditar: (p: Produto) => void }) {
  const [produtos, setProdutos] = useState<Produto[] | null>(null);
  const [disponivel, setDisponivel] = useState<Map<string, number | null>>(new Map());
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const ps = await window.api.listarProdutos();
        if (!vivo) return;
        setProdutos(ps);
        setErro(null);
        const combos = ps.filter((p) => p.combo);
        // cada "disp." vem do main; um que falhe fica sem o número
        const pares = await Promise.all(combos.map(async (c) => {
          try { return [c.id, await window.api.daParaMontar(c.id)] as const; } catch { return null; }
        }));
        if (vivo) setDisponivel(new Map(pares.filter((x): x is readonly [string, number | null] => x !== null)));
      } catch (e) {
        if (vivo) { setErro(msgErro(e)); setProdutos((l) => l ?? []); }
      }
    })();
    return () => { vivo = false; };
  }, [versao]);

  const porId = new Map((produtos ?? []).map((p) => [p.id, p]));
  const combos = (produtos ?? []).filter((p) => p.combo).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const duplicados = combosDuplicados(combos);

  return (
    <div className="promo-aba">
      <ComoFunciona chave={CHAVE_RECOLHIDO} titulo="Como funciona o combo" chamada="Junte o que você já vende e feche um preço"
        texto={'Um combo é um produto novo feito de produtos que já existem no seu estoque. O cliente leva tudo de uma vez, por um '
          + 'preço melhor que o da soma. Você não cadastra nada de novo: só escolhe o que entra e quanto de cada.'}
        exemplos={EXEMPLOS} extra={BANNER} icone={TRACOS.combo}
        rodape={<>Ao vender um combo, o sistema <strong>baixa cada item de dentro dele</strong>, um por um. O estoque continua certo sem você fazer conta.</>}>
        <button type="button" className="primario promo-criar" onClick={aoNovo}>
          <span aria-hidden="true">+</span>{combos.length === 0 ? 'Criar o primeiro combo' : 'Novo combo'}
        </button>
      </ComoFunciona>
      <ErroTela erro={erro} />
      {duplicados.map((g) => (
        <p key={g[0]!.id} className="promo-aviso" role="status">
          {`Combo repetido: "${g[0]!.nome}" aparece ${g.length} vezes com o mesmo preço.`}
        </p>
      ))}
      {produtos === null ? <p>Carregando…</p> : combos.length > 0 && (
        <ul className="promo-lista" aria-label="Combos">
          {combos.map((c) => {
            const avulso = precoAvulsoCombo(c, porId);
            const economia = economiaCombo(c, porId);
            const disp = disponivel.has(c.id) ? textoDisponivel(disponivel.get(c.id)!) : null;
            return (
              <li key={c.id}>
                <button type="button" className="promo-item" onClick={() => aoEditar(c)}>
                  <span className="promo-item-corpo">
                    <span className="promo-item-nome">{c.nome}</span>
                    <span className="promo-apagado">{textoItensCombo(c, porId)}</span>
                    <span>{avulso !== null ? `avulso ${reais(avulso)} → no combo ${reais(c.precoCentavos)}` : `no combo ${reais(c.precoCentavos)}`}</span>
                  </span>
                  <span className="promo-item-lado">
                    {economia !== null && economia > 0 && <span className="promo-selo promo-economia">{`economiza ${reais(economia)}`}</span>}
                    {disp && <span className={`promo-selo${disp === 'Esgotado' ? ' promo-esgotado' : ''}`}>{disp}</span>}
                    {!c.ativo && <span className="promo-selo">inativo</span>}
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
