import { useRef, useState, type CSSProperties } from 'react';
import type { Imagem1Bit } from '@origem/impressao';
import { Logo } from '../../casca/Menu';
import { useCasca } from '../../casca/contexto';
import { msgErro } from '../formato';
import { reduzirImagem } from '../minhaLoja/reduzirFoto';
import { pontosDaOrigem, pontosDe, type PontosRgba } from './canvasLogo';
import { bytesParaUrl, LARGURA_CUPOM, paraBmpUrl, paraUmBit } from './cupom1bit';
import { usePrevia } from './Temas';

const LIMITE_LOGO = 2 * 1024 * 1024;
const LARGURA_LOGO = 600;
const PADRAO_CUPOM = 55;
const PADRAO_MENU = 100;
type ModoLogo = 'claro' | 'escuro';
const MODOS: ModoLogo[] = ['claro', 'escuro'];

/** Um quadro de logo do sistema: a imagem (ou o Origem), o × e o Enviar imagem. */
function QuadroLogo({ modo, imagem, temLogo, estilo, aoRemover, aoEnviar }: {
  modo: ModoLogo; imagem: string | null; temLogo: boolean; estilo: CSSProperties | undefined; aoRemover: () => void; aoEnviar: (f: File) => void;
}) {
  const entrada = useRef<HTMLInputElement>(null);
  return (
    <div className="logos-quadro">
      <p className="logos-rotulo">Logo (modo {modo})</p>
      <div className="logos-moldura" style={estilo}>
        <Logo imagem={imagem} escala={100} />
        {temLogo && <button type="button" className="logos-x" aria-label={`Remover logo do modo ${modo}`} onClick={aoRemover}>×</button>}
      </div>
      <button type="button" className="logos-enviar" onClick={() => entrada.current?.click()}>Enviar imagem</button>
      <input ref={entrada} type="file" className="logos-arquivo" accept="image/png,image/jpeg" aria-label={`Arquivo do logo (modo ${modo})`}
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) aoEnviar(f); }} />
    </div>
  );
}

/** O papel da bobina com o logo em preto (a imagem de 1 bit, ou o Origem), no tamanho em % da largura. */
function PapelDoCupom({ cupom, percentual }: { cupom: Imagem1Bit | null; percentual: number }) {
  return (
    <div className="logos-papel" aria-label="Prévia do cupom">
      <div className="logos-papel-logo" style={{ width: `${percentual}%` }}>
        {cupom ? <img src={paraBmpUrl(cupom)} alt="Logo do cupom" /> : (
          <svg viewBox="0 0 220 64" role="img" aria-label="Origem">
            <circle cx="32" cy="32" r="27" className="logos-papel-marca" />
            <circle cx="32" cy="32" r="12" className="logos-papel-furo" />
            <text x="68" y="44" className="logos-papel-texto">origem</text>
          </svg>
        )}
      </div>
      <p>Rua Exemplo, 123 · Centro</p>
      <p>CNPJ: 00.000.000/0001-00</p>
      <p className="logos-papel-tracejado">CUPOM NÃO FISCAL</p>
      <p className="logos-papel-linha"><span>Cerveja Lata 269 ml</span><span>R$ 45,00</span></p>
      <p className="logos-papel-linha"><span>Água 500 ml</span><span>R$ 7,00</span></p>
      <p className="logos-papel-linha logos-papel-total"><span>TOTAL:</span><span>R$ 52,00</span></p>
    </div>
  );
}

function Regua({ rotulo, min, max, valor, padrao, rotuloRestaurar, aoMudar, mostrarValor }: {
  rotulo: string; min: number; max: number; valor: number; padrao: number; rotuloRestaurar: string; aoMudar: (v: number) => void; mostrarValor?: boolean;
}) {
  return (
    <div className="logos-regua">
      <div className="logos-regua-cab">
        <span className="logos-rotulo">Tamanho do logo</span>
        {mostrarValor && <span className="logos-valor">{valor}%</span>}
        <button type="button" className="logos-restaurar" onClick={() => aoMudar(padrao)}>{rotuloRestaurar}</button>
      </div>
      <input type="range" min={min} max={max} value={valor} aria-label={rotulo} onChange={(e) => aoMudar(Number(e.target.value))} />
    </div>
  );
}

/** Sub-aba Logos: logos do sistema, cupom impresso, histórico, prévia no menu lateral e (em breve) no WhatsApp. */
export function AbaLogos() {
  const { rascunho, mudar, variaveis } = usePrevia();
  const { tema } = useCasca();
  const [novos, setNovos] = useState<{ id: string; imagem: string }[]>([]);
  const [cupons, setCupons] = useState<Record<string, Imagem1Bit>>({});
  const [escolhendo, setEscolhendo] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const entradaCupom = useRef<HTMLInputElement>(null);

  const salvo = tema?.escolha;
  /** a imagem de um logo do rascunho: o que acabou de subir, o histórico ou o logo em uso */
  function imagemDe(id: string | null): string | null {
    if (!id) return null;
    return novos.find((n) => n.id === id)?.imagem ?? tema?.historico.find((h) => h.id === id)?.imagem
      ?? (id === salvo?.logos.claro ? tema?.logos.claro : id === salvo?.logos.escuro ? tema?.logos.escuro : null) ?? null;
  }
  const imagens: Record<ModoLogo, string | null> = { claro: imagemDe(rascunho.logos.claro), escuro: imagemDe(rascunho.logos.escuro) };
  const idCupom = rascunho.logos.cupom;
  const cupom: Imagem1Bit | null = idCupom ? (cupons[idCupom] ?? (idCupom === salvo?.logos.cupom ? tema?.cupom ?? null : null)) : null;
  const historico = [...(tema?.historico ?? []), ...novos.filter((n) => !tema?.historico.some((h) => h.id === n.id))];
  const estilo: Record<ModoLogo, CSSProperties | undefined> = { claro: variaveis?.claro as CSSProperties | undefined, escuro: variaveis?.escuro as CSSProperties | undefined };

  /** roda uma ação de envio: um por vez, com a mensagem de erro no lugar */
  async function fazer(acao: () => Promise<void>) {
    if (ocupado) return;
    setOcupado(true);
    setErro(null);
    try { await acao(); } catch (e) { setErro(msgErro(e)); } finally { setOcupado(false); }
  }

  const enviarLogo = (modo: ModoLogo, f: File) => fazer(async () => {
    if (f.type !== 'image/png' && f.type !== 'image/jpeg') throw new Error('O logo precisa ser PNG ou JPG');
    if (f.size > LIMITE_LOGO) throw new Error('O logo passa de 2 MB');
    const bytes = await reduzirImagem(f, { formato: 'png', max: LARGURA_LOGO, medida: 'largura' });
    const id = await window.api.enviarLogo(bytes); // o arquivo fica guardado já; só vale depois de Salvar alterações
    setNovos((n) => [...n, { id, imagem: bytesParaUrl(bytes) }]);
    mudar({ logos: { [modo]: id } });
  });

  /** o logo do cupom em 1 bit: grava o arquivo na hora e põe o id no rascunho */
  const enviarCupom = (pontos: () => Promise<PontosRgba> | PontosRgba) => fazer(async () => {
    const { rgba, largura, altura } = await pontos();
    const img = paraUmBit(rgba, largura, altura, LARGURA_CUPOM);
    const id = await window.api.enviarLogoCupom(img);
    setCupons((c) => ({ ...c, [id]: img }));
    mudar({ logos: { cupom: id } });
  });
  const subirCupom = (f: File) => {
    if (f.type !== 'image/png' && f.type !== 'image/jpeg') { setErro('A imagem do cupom precisa ser PNG ou JPG'); return; }
    if (f.size > LIMITE_LOGO) { setErro('A imagem do cupom passa de 2 MB'); return; }
    void enviarCupom(() => pontosDe(f));
  };
  // regenerar: do logo claro atual, ou do Origem desenhado quando a loja ainda não tem logo
  const regenerar = () => enviarCupom(() => (imagens.claro ? pontosDe(imagens.claro) : pontosDaOrigem()));

  return (
    <div className="logos">
      <section className="logos-bloco" aria-label="Logos do sistema">
        <div className="logos-cabeca">
          <div>
            <h3 className="temas-secao">Logos do sistema</h3>
            <p className="logos-texto">Gere os dois logos (claro e escuro) com IA ou envie manualmente.</p>
          </div>
          <button type="button" disabled>Criar logo com IA <span className="temas-selo">em breve</span></button>
        </div>
        <div className="logos-quadros">
          {MODOS.map((m) => (
            <QuadroLogo key={m} modo={m} imagem={imagens[m]} temLogo={rascunho.logos[m] !== null} estilo={estilo[m]}
              aoRemover={() => mudar({ logos: { [m]: null } })} aoEnviar={(f) => void enviarLogo(m, f)} />
          ))}
        </div>
        {erro && <p className="erro" role="alert">{erro}</p>}
      </section>

      <section className="logos-bloco" aria-label="Cupom impresso">
        <h3 className="temas-secao">Cupom impresso</h3>
        <p className="logos-texto">Como o logo sai na bobina térmica. É uma versão em preto puro, gerada do logo claro — a impressora não tem cor, e o que resolve o desenho ali é o tamanho.</p>
        <div className="logos-cupom">
          <PapelDoCupom cupom={cupom} percentual={rascunho.logoCupom} />
          <div className="logos-cupom-controles">
            <Regua rotulo="Tamanho do logo do cupom" min={20} max={100} valor={rascunho.logoCupom} padrao={PADRAO_CUPOM} rotuloRestaurar="Restaurar" mostrarValor
              aoMudar={(v) => mudar({ logoCupom: v })} />
            <p className="logos-texto">Porcentagem da largura do papel, para valer nas bobinas de 58 mm e 80 mm. Abaixo de 20% o logo borra na impressão térmica; acima de 100% ele sai cortado na margem.</p>
            <div className="logos-trocou">
              <p className="logos-rotulo">Trocou o logo da marca?</p>
              <p className="logos-texto">Você pode gerar de novo a partir do logo da marca, ou subir uma arte feita para o papel. Nos dois casos ela vira preto puro, porque a térmica não imprime cinza.</p>
              <div className="logos-botoes">
                <button type="button" disabled={ocupado} onClick={() => entradaCupom.current?.click()}>Subir imagem do cupom</button>
                <button type="button" disabled={ocupado} onClick={() => void regenerar()}>Regenerar logo do cupom</button>
              </div>
              <input ref={entradaCupom} type="file" className="logos-arquivo" accept="image/png,image/jpeg" aria-label="Arquivo da imagem do cupom"
                onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void subirCupom(f); }} />
            </div>
          </div>
        </div>
      </section>

      <section className="logos-bloco" aria-label="Logos que você já usou">
        <h3 className="temas-secao">Logos que você já usou</h3>
        <p className="logos-texto">Todo logo gerado ou enviado fica guardado aqui. Clique em um para voltar a usá-lo, sem precisar gerar de novo.</p>
        {historico.length === 0 ? (
          <p className="logos-vazio">Nenhum logo guardado ainda. O próximo que você gerar ou enviar aparece aqui.</p>
        ) : (
          <ul className="logos-grade">
            {historico.map((h, i) => (
              <li key={h.id} className="logos-item">
                <button type="button" className="logos-miniatura" aria-label={`Logo guardado ${i + 1}`} aria-expanded={escolhendo === h.id}
                  onClick={() => setEscolhendo(escolhendo === h.id ? null : h.id)}>
                  <img src={h.imagem} alt="" />
                </button>
                {escolhendo === h.id && (
                  <div className="logos-escolha" role="group" aria-label="Usar este logo">
                    {MODOS.map((m) => (
                      <button key={m} type="button" onClick={() => { setEscolhendo(null); mudar({ logos: { [m]: h.id } }); }}>Usar no modo {m}</button>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="logos-bloco" aria-label="Pré-visualização no menu lateral">
        <h3 className="temas-secao">Pré-visualização no menu lateral</h3>
        <p className="logos-texto">Veja como o logo aparece no topo da sidebar e ajuste o tamanho dele dentro do espaço reservado. As alterações só são salvas ao clicar em "Salvar alterações".</p>
        <div className="logos-quadros">
          {MODOS.map((m) => {
            const escala = rascunho.logoMenu[m];
            return (
              <div key={m} className="logos-menu-cartao">
                <div className="logos-menu-cab">
                  <span className="logos-rotulo">Modo {m}</span>
                  <span className="logos-texto">{escala}% · ~{Math.round((36 * escala) / 100)}px</span>
                </div>
                <div className="logos-menu-caixa" style={estilo[m]}>
                  <div className="logos-menu-logo"><Logo imagem={imagens[m]} escala={escala} /></div>
                  <p className="logos-menu-grupo">OPERAÇÃO</p>
                  <ul className="logos-menu-itens">
                    <li>Dashboard</li>
                    <li className="ativo">Caixa</li>
                    <li>Delivery</li>
                  </ul>
                </div>
                <Regua rotulo={`Tamanho do logo (modo ${m})`} min={50} max={150} valor={escala} padrao={PADRAO_MENU} rotuloRestaurar="Restaurar 100%"
                  aoMudar={(v) => mudar({ logoMenu: { [m]: v } })} />
                <p className="logos-texto">Ajuste entre 50% e 150% para encaixar logos quadrados ou horizontais sem cortar.</p>
              </div>
            );
          })}
        </div>
      </section>

      <section className="logos-bloco" aria-label="Pré-visualização no WhatsApp">
        <h3 className="temas-secao">Pré-visualização no WhatsApp</h3>
        <p className="logos-texto">É assim que o link da loja online aparece quando alguém manda no WhatsApp: o cartão usa o seu logo, desenhado sozinho a partir do logo do modo claro. Trocou o logo, o cartão refaz.</p>
        <p className="logos-vazio">Em breve: quando a loja online estiver no ar.</p>
      </section>
    </div>
  );
}
