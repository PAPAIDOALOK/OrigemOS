import { createContext, useContext, useState, type ReactNode } from 'react';
import type { Modo } from '@origem/core';
import { msgErro } from '../formato';
import { PedirDados } from '../comum';
import { JanelaPedidos } from '../pedidos/Configurar';
import { usePreviaTema } from './usePreviaTema';
import '../telas.css';
import './temas.css';

type Previa = ReturnType<typeof usePreviaTema>;
const PreviaContexto = createContext<Previa | null>(null);

/** O rascunho e a prévia da aba Temas, para as sub-abas (Paletas, Logos, Login). */
export function usePrevia(): Previa {
  const p = useContext(PreviaContexto);
  if (!p) throw new Error('usePrevia fora da aba Temas');
  return p;
}

export interface SubAba { id: 'paletas' | 'logos' | 'login'; rotulo: string; conteudo: ReactNode }

const MODOS: { modo: Modo; rotulo: string }[] = [{ modo: 'claro', rotulo: 'Claro' }, { modo: 'escuro', rotulo: 'Escuro' }, { modo: 'sistema', rotulo: 'Sistema' }];

/** Aba Temas: cabeçalho (modo, IA em breve, Salvar alterações) e as sub-abas. Salvar pede o PIN do gerente. */
export function Temas({ abas }: { abas: SubAba[] }) {
  const previa = usePreviaTema();
  const [ativa, setAtiva] = useState<SubAba['id']>('paletas');
  const [pedindoPin, setPedindoPin] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(false);

  async function confirmar(pin: string | undefined) {
    if (pin === undefined || ocupado) return;
    setOcupado(true);
    setErro(null);
    try {
      await previa.salvar(pin);
      setPedindoPin(false);
      setSalvo(true);
    } catch (e) {
      setErro(msgErro(e));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <PreviaContexto.Provider value={previa}>
      <section className="admin-temas tela temas" aria-label="Temas">
        <header className="temas-cabecalho">
          <div>
            <p className="temas-titulo">Temas &amp; Personalização</p>
            <p className="temas-subtitulo">Identidade visual completa do sistema (whitelabel).</p>
          </div>
          <div className="temas-acoes">
            <div className="temas-segmentado" role="group" aria-label="Modo">
              {MODOS.map((m) => (
                <button key={m.modo} type="button" aria-pressed={previa.rascunho.modo === m.modo} className={previa.rascunho.modo === m.modo ? 'ativo' : ''}
                  onClick={() => { setSalvo(false); previa.mudar({ modo: m.modo }); }}>{m.rotulo}</button>
              ))}
            </div>
            <button type="button" disabled>Gerar tema com IA <span className="temas-selo">em breve</span></button>
            <button type="button" className="primario" disabled={!previa.mudou} onClick={() => { setErro(null); setPedindoPin(true); }}>Salvar alterações</button>
          </div>
        </header>
        {salvo && !previa.mudou && <p className="ok" role="status">Tema salvo.</p>}
        <div className="temas-pilulas" role="tablist" aria-label="Temas">
          {abas.map((a) => (
            <button key={a.id} type="button" role="tab" aria-selected={a.id === ativa} className={`temas-pilula${a.id === ativa ? ' ativa' : ''}`} onClick={() => setAtiva(a.id)}>{a.rotulo}</button>
          ))}
        </div>
        {abas.find((a) => a.id === ativa)?.conteudo}
        {pedindoPin && (
          <JanelaPedidos titulo="Salvar alterações" aoFechar={() => setPedindoPin(false)}>
            <PedirDados titulo="Digite o PIN de um gerente para salvar o tema." pin pinObrigatorio ocupado={ocupado}
              aoConfirmar={(d) => void confirmar(d.pin)} aoVoltar={() => setPedindoPin(false)} />
            {erro && <p className="erro" role="alert">{erro}</p>}
          </JanelaPedidos>
        )}
      </section>
    </PreviaContexto.Provider>
  );
}
