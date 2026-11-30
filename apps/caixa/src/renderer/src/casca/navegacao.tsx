import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';

/**
 * Navegação por páginas (como no 360giro): uma subpágina avisa o topo do título dela e do que fazer no "‹".
 * Guarda uma pilha: a última subpágina montada é a que vale (ex.: Lançar nota → Conferir a nota), e ao
 * desmontar ela sai e a de baixo volta a valer.
 * Atenção: pai e filho que registram subpágina não podem montar no mesmo commit (o efeito do filho roda antes, e o pai fica por cima com o título e o "‹" errados).
 */
/** `voltar` nulo: só troca o título do topo, sem "‹" (ver useTituloDoTopo). */
interface Pagina { id: string; titulo: string; voltar: { current: () => void } | null }
interface Registro {
  entrar: (p: Pagina) => void;
  renomear: (id: string, titulo: string) => void;
  sair: (id: string) => void;
}

const RegistroContexto = createContext<Registro | null>(null);
const PilhaContexto = createContext<readonly Pagina[]>([]);

export function NavegacaoProvider({ children }: { children: ReactNode }) {
  const [pilha, setPilha] = useState<readonly Pagina[]>([]);
  const registro = useMemo<Registro>(() => ({
    entrar: (p) => setPilha((s) => [...s.filter((x) => x.id !== p.id), p]),
    renomear: (id, titulo) => setPilha((s) => s.map((x) => (x.id === id && x.titulo !== titulo ? { ...x, titulo } : x))),
    sair: (id) => setPilha((s) => s.filter((x) => x.id !== id)),
  }), []);
  return (
    <RegistroContexto.Provider value={registro}>
      <PilhaContexto.Provider value={pilha}>{children}</PilhaContexto.Provider>
    </RegistroContexto.Provider>
  );
}

function useRegistrarNoTopo(titulo: string, voltar: (() => void) | null): void {
  const registro = useContext(RegistroContexto); // fora do provider (telas testadas sozinhas): não faz nada
  const id = useId();
  const voltarRef = useRef(voltar ?? (() => {}));
  voltarRef.current = voltar ?? (() => {});
  const tituloRef = useRef(titulo);
  tituloRef.current = titulo;
  const comVoltar = voltar !== null;
  useEffect(() => {
    if (!registro) return;
    registro.entrar({ id, titulo: tituloRef.current, voltar: comVoltar ? voltarRef : null });
    return () => registro.sair(id);
  }, [registro, id, comVoltar]);
  useEffect(() => { registro?.renomear(id, titulo); }, [registro, id, titulo]);
}

/** Uma subpágina se registra ao montar e sai ao desmontar; o topo mostra o título dela e o "‹" chama voltar. */
export function usePagina(titulo: string, voltar: () => void): void {
  useRegistrarNoTopo(titulo, voltar);
}

/**
 * Só troca o título do topo enquanto montado, sem "‹" (o "‹" segue com o histórico de módulos). Ex.: a aba Insumos
 * do Estoque, que no 360giro mostra "Insumos" no topo.
 */
export function useTituloDoTopo(titulo: string): void {
  useRegistrarNoTopo(titulo, null);
}

/** Subpágina aberta agora (a do topo da pilha), ou nada. */
export function useNavegacao(): { titulo: string | null; voltar: (() => void) | null } {
  const pilha = useContext(PilhaContexto);
  const topo = pilha[pilha.length - 1];
  const voltar = useCallback(() => topo?.voltar?.current(), [topo]);
  return { titulo: topo?.titulo ?? null, voltar: topo?.voltar ? voltar : null };
}

/** Atalho para quando a subpágina é só um trecho de JSX (sem componente próprio para chamar o hook). */
export function Pagina({ titulo, voltar, children }: { titulo: string; voltar: () => void; children: ReactNode }) {
  usePagina(titulo, voltar);
  return <>{children}</>;
}
