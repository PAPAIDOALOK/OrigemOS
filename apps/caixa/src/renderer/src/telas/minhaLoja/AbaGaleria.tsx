import { useCallback, useRef, useState } from 'react';
import { msgErro } from '@origem/ui';
import type { ItemGaleria } from '../../../../shared/api';
import { ErroTela } from '../comum';
import { Dialogo } from '../financeiro/Dialogos';
import { Traco, useRecarregar } from '../financeiro/pecas';
import { recusaDaFoto, reduzirFoto } from './reduzirFoto';
import { fotoMudou, QuadroFoto } from './useFoto';

const norm = (t: string): string => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const ICONES = {
  busca: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
  enviar: 'M12 16V4M7 9l5-5 5 5M4 20h16',
};

/**
 * A Galeria de imagens: a grade dos produtos ativos com a foto (ou o quadro com a inicial), a busca e o filtro `Sem foto`.
 * `Enviar foto`, `Trocar` e `Remover` (este pede confirmação). JPG, PNG ou WEBP até 5 MB; a foto é reduzida a 800 px no
 * lado maior e vai em JPG ao caixa (userData/fotos). Formato errado ou arquivo grande é recusado com aviso.
 */
export function AbaGaleria() {
  const [itens, setItens] = useState<ItemGaleria[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
  const [semFoto, setSemFoto] = useState(false);
  const [removendo, setRemovendo] = useState<ItemGaleria | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const alvo = useRef<string | null>(null);
  const arquivo = useRef<HTMLInputElement>(null);

  const carregar = useCallback(async () => {
    try {
      setItens(await window.api.galeria());
      setErro(null);
    } catch (e) {
      setErro(msgErro(e));
    }
  }, []);
  const recarregar = useRecarregar(carregar, null);

  function escolher(produtoId: string) {
    alvo.current = produtoId;
    arquivo.current?.click();
  }
  async function aoEscolherArquivo(f: File | undefined) {
    const produtoId = alvo.current;
    if (arquivo.current) arquivo.current.value = '';
    if (!f || !produtoId) return;
    setErro(null);
    const recusa = recusaDaFoto(f);
    if (recusa) { setAviso(recusa); return; }
    setAviso(null);
    setOcupado(produtoId);
    try {
      const bytes = await reduzirFoto(f);
      await window.api.enviarFoto({ fotoId: crypto.randomUUID(), produtoId, bytes });
      fotoMudou(produtoId);
      await recarregar();
    } catch (e) {
      setErro(msgErro(e));
    } finally {
      setOcupado(null);
    }
  }
  async function remover(i: ItemGaleria) {
    setOcupado(i.produtoId);
    try {
      await window.api.removerFoto({ fotoId: crypto.randomUUID(), produtoId: i.produtoId });
      fotoMudou(i.produtoId);
      setRemovendo(null);
      await recarregar();
    } catch (e) {
      setRemovendo(null);
      setErro(msgErro(e));
    } finally {
      setOcupado(null);
    }
  }

  const q = norm(busca.trim());
  const faltam = (itens ?? []).filter((i) => !i.temFoto).length;
  const visiveis = (itens ?? []).filter((i) => (!semFoto || !i.temFoto) && (q === '' || norm(i.nome).includes(q) || norm(i.categoria).includes(q)));

  return (
    <section className="mloja-bloco" aria-labelledby="mloja-galeria-titulo">
      <div className="mloja-bloco-topo">
        <div>
          <h2 id="mloja-galeria-titulo" className="mloja-bloco-titulo">Galeria de imagens</h2>
          <p className="mloja-bloco-sub">A mesma foto aparece no cardápio, no Catálogo do balcão e no caixa. JPG, PNG ou WEBP, até 5 MB.</p>
        </div>
      </div>
      <div className="mloja-filtros">
        <label className="rel-busca">
          <Traco d={ICONES.busca} />
          <input type="search" aria-label="Buscar produto" placeholder="Buscar produto" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </label>
        <button type="button" role="switch" aria-checked={semFoto} className={`mloja-chip${semFoto ? ' ativa' : ''}`} onClick={() => setSemFoto((v) => !v)}>
          {`Sem foto (${faltam})`}
        </button>
      </div>
      <input ref={arquivo} type="file" hidden aria-label="Arquivo da foto" accept="image/jpeg,image/png,image/webp" onChange={(e) => void aoEscolherArquivo(e.target.files?.[0])} />
      {aviso && <p className="mloja-aviso" role="alert"><Traco d="M12 3 2 21h20zM12 10v5M12 18h.01" />{aviso}</p>}
      <ErroTela erro={erro} />
      {itens === null && !erro && <p className="mloja-apagado">Carregando…</p>}
      {itens !== null && visiveis.length === 0 && <p className="mloja-apagado">Nenhum produto encontrado.</p>}
      {visiveis.length > 0 && (
        <ul className="mloja-galeria">
          {visiveis.map((i) => (
            <li key={i.produtoId} className="mloja-galeria-item">
              <QuadroFoto produtoId={i.produtoId} nome={i.nome} quando={i.temFoto} classe="mloja-galeria-foto" />
              <strong className="mloja-galeria-nome" title={i.nome}>{i.nome}</strong>
              <span className="mloja-apagado">{i.categoria}</span>
              <div className="mloja-galeria-acoes">
                {i.temFoto ? (
                  <>
                    <button type="button" disabled={ocupado === i.produtoId} aria-label={`Trocar a foto de ${i.nome}`} onClick={() => escolher(i.produtoId)}>Trocar</button>
                    <button type="button" className="perigo" disabled={ocupado === i.produtoId} aria-label={`Remover a foto de ${i.nome}`} onClick={() => setRemovendo(i)}>Remover</button>
                  </>
                ) : (
                  <button type="button" className="primario" disabled={ocupado === i.produtoId} aria-label={`Enviar foto de ${i.nome}`} onClick={() => escolher(i.produtoId)}><Traco d={ICONES.enviar} />Enviar foto</button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {removendo && (
        <Dialogo titulo="Remover a foto?" linha={`A foto de ${removendo.nome} sai do cardápio, do Catálogo do balcão e do caixa.`} aoEnviar={() => void remover(removendo)}>
          <div className="cli-botoes">
            <button type="button" onClick={() => setRemovendo(null)}>Cancelar</button>
            <button type="submit" className="perigo" autoFocus>Remover</button>
          </div>
        </Dialogo>
      )}
    </section>
  );
}
