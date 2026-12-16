import { useState } from 'react';
import type { Central, ConfigCentral, Plano } from '../central';
import { centavos, emReais, msg } from '../formato';
import { useCarga } from '../useCarga';

const slug = (nome: string): string =>
  nome.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

function PlanoForm({ central, plano, novo, aoSalvar }: { central: Central; plano: Plano; novo: boolean; aoSalvar: () => void }) {
  const [nome, setNome] = useState(plano.nome);
  const [ordem, setOrdem] = useState(String(plano.ordem));
  const [mensal, setMensal] = useState(emReais(plano.precoMensal));
  const [semestral, setSemestral] = useState(emReais(plano.precoSemestral));
  const [anual, setAnual] = useState(emReais(plano.precoAnual));
  const [frase, setFrase] = useState(plano.frase);
  const [itens, setItens] = useState(plano.itens.join('\n'));
  const [mais, setMais] = useState(plano.maisEscolhido);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const k = plano.id || 'novo';

  async function salvar() {
    setErro(null);
    setAviso(null);
    const m = centavos(mensal), s = centavos(semestral), a = centavos(anual);
    const o = Number(ordem);
    const id = plano.id || slug(nome);
    if (!nome.trim()) { setErro('Informe o nome do plano'); return; }
    if (!id) { setErro('O nome precisa ter letras ou números'); return; }
    if (m === null || s === null || a === null) { setErro('Preço inválido: use um valor como 89,90'); return; }
    if (!Number.isInteger(o)) { setErro('A ordem é um número inteiro'); return; }
    try {
      await central.salvarPlano({
        id, nome: nome.trim(), ordem: o, precoMensal: m, precoSemestral: s, precoAnual: a, frase: frase.trim(),
        itens: itens.split('\n').map((i) => i.trim()).filter((i) => i !== ''), maisEscolhido: mais,
      }, novo);
      setAviso('Plano salvo');
      aoSalvar();
    } catch (x) {
      setErro(msg(x));
    }
  }

  return (
    <section className="bloco" aria-label={novo ? 'Novo plano' : `Plano ${plano.nome}`}>
      <div className="formulario grade">
        <div><label htmlFor={`nome-${k}`}>Nome</label><div className="controle"><input id={`nome-${k}`} value={nome} maxLength={60} onChange={(e) => setNome(e.target.value)} /></div></div>
        <div><label htmlFor={`ordem-${k}`}>Ordem</label><div className="controle"><input id={`ordem-${k}`} type="number" value={ordem} onChange={(e) => setOrdem(e.target.value)} /></div></div>
        <div><label htmlFor={`mensal-${k}`}>Mensal (R$)</label><div className="controle"><input id={`mensal-${k}`} inputMode="decimal" value={mensal} onChange={(e) => setMensal(e.target.value)} /></div></div>
        <div><label htmlFor={`semestral-${k}`}>Semestral (R$)</label><div className="controle"><input id={`semestral-${k}`} inputMode="decimal" value={semestral} onChange={(e) => setSemestral(e.target.value)} /></div></div>
        <div><label htmlFor={`anual-${k}`}>Anual (R$)</label><div className="controle"><input id={`anual-${k}`} inputMode="decimal" value={anual} onChange={(e) => setAnual(e.target.value)} /></div></div>
      </div>
      <div className="formulario">
        <label htmlFor={`frase-${k}`}>Frase</label>
        <div className="controle"><input id={`frase-${k}`} value={frase} onChange={(e) => setFrase(e.target.value)} /></div>
        <label htmlFor={`itens-${k}`}>Itens (um por linha)</label>
        <div className="controle"><textarea id={`itens-${k}`} rows={5} value={itens} onChange={(e) => setItens(e.target.value)} /></div>
        <label className="marca"><input type="checkbox" checked={mais} onChange={(e) => setMais(e.target.checked)} /> Mais escolhido</label>
        {erro && <p className="erro" role="alert">{erro}</p>}
        {aviso && <p className="aviso" role="status">{aviso}</p>}
        <button type="button" className="botao primario" onClick={() => void salvar()}>Salvar plano</button>
      </div>
    </section>
  );
}

function Implementacao({ central, config, aoSalvar }: { central: Central; config: ConfigCentral; aoSalvar: () => void }) {
  const i = config.implementacao;
  const [titulo, setTitulo] = useState(i?.titulo ?? '');
  const [texto, setTexto] = useState(i?.texto ?? '');
  const [preco, setPreco] = useState(i ? emReais(i.precoCentavos) : '');
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  async function gravar(valor: { titulo: string; texto: string; precoCentavos: number } | null) {
    setErro(null);
    setAviso(null);
    try {
      await central.salvarImplementacao(valor);
      setAviso(valor ? 'Implementação salva' : 'Cartão removido');
      aoSalvar();
    } catch (x) {
      setErro(msg(x));
    }
  }

  function salvar() {
    const c = preco.trim() === '' ? 0 : centavos(preco);
    if (!titulo.trim()) { setErro('Informe o título'); return; }
    if (c === null) { setErro('Preço inválido: use um valor como 300,00'); return; }
    void gravar({ titulo: titulo.trim(), texto: texto.trim(), precoCentavos: c });
  }

  return (
    <section className="bloco" aria-label="Implementação">
      <h2>Implementação feita por nós</h2>
      <p className="apagado">O cartão que aparece no "Meu plano" do caixa. Remova para esconder.</p>
      <div className="formulario">
        <label htmlFor="impl-titulo">Título da implementação</label>
        <div className="controle"><input id="impl-titulo" value={titulo} onChange={(e) => setTitulo(e.target.value)} /></div>
        <label htmlFor="impl-texto">Texto da implementação</label>
        <div className="controle"><textarea id="impl-texto" rows={3} value={texto} onChange={(e) => setTexto(e.target.value)} /></div>
        <label htmlFor="impl-preco">Preço da implementação (R$)</label>
        <div className="controle"><input id="impl-preco" inputMode="decimal" value={preco} onChange={(e) => setPreco(e.target.value)} /></div>
        {erro && <p className="erro" role="alert">{erro}</p>}
        {aviso && <p className="aviso" role="status">{aviso}</p>}
        <div className="acoes">
          <button type="button" className="botao primario" onClick={salvar}>Salvar implementação</button>
          {i && <button type="button" className="botao" onClick={() => void gravar(null)}>Remover cartão</button>}
        </div>
      </div>
    </section>
  );
}

export function Planos({ central }: { central: Central }) {
  const planos = useCarga(() => central.planos(), central);
  const config = useCarga(() => central.config(), central);
  const [novo, setNovo] = useState(false);
  const vazio: Plano = { id: '', nome: '', ordem: (planos.dados?.length ?? 0) + 1, precoMensal: 0, precoSemestral: 0, precoAnual: 0, frase: '', itens: [], maisEscolhido: false };

  return (
    <>
      <div className="barra-titulo">
        <h1>Planos</h1>
        {!novo && <button type="button" className="botao primario" onClick={() => setNovo(true)}>Novo plano</button>}
      </div>
      {planos.erro && <p className="erro" role="alert">{planos.erro}</p>}
      <div className="blocos">
        {(planos.dados ?? []).map((p) => <PlanoForm key={p.id} central={central} plano={p} novo={false} aoSalvar={planos.recarregar} />)}
        {novo && <PlanoForm central={central} plano={vazio} novo aoSalvar={() => { setNovo(false); planos.recarregar(); }} />}
      </div>
      {config.dados && <div className="blocos"><Implementacao central={central} config={config.dados} aoSalvar={config.recarregar} /></div>}
    </>
  );
}
