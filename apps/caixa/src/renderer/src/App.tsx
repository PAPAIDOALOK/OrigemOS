import { useEffect, useState } from 'react';
import type { EstadoSync } from '../../main/api';
import { Insumos } from './telas/Insumos';
import { Entrada } from './telas/Entrada';
import { Produtos } from './telas/Produtos';
import { SimularVenda } from './telas/SimularVenda';
import { Contagem } from './telas/Contagem';
import { Perdas } from './telas/Perdas';
import { Posicao } from './telas/Posicao';
import { Importar } from './telas/Importar';

export const TELAS = [
  'Insumos', 'Produtos', 'Entrada', 'Contagem', 'Perdas', 'Posição', 'Importar', 'Simular venda',
] as const;
type Tela = (typeof TELAS)[number];

function textoSync(s: EstadoSync | null): string {
  if (!s || !s.ativo) return 'Sincronização: desligada';
  if (s.erro) return `Sincronização: erro: ${s.erro}`;
  if (s.ultimo) {
    const hora = new Date(s.ultimo).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    return `Sincronização: ok às ${hora}`;
  }
  return 'Sincronização: aguardando';
}

export function App() {
  const [tela, setTela] = useState<Tela>('Insumos');
  const [sync, setSync] = useState<EstadoSync | null>(null);

  useEffect(() => {
    const ler = () => {
      window.api.estadoSync().then(setSync, () => setSync(null));
    };
    ler();
    const t = setInterval(ler, 5000);
    return () => clearInterval(t);
  }, []);

  return (
    <div className="app">
      <nav className="menu">
        <h1>Origem</h1>
        {TELAS.map((t) => (
          <button key={t} className={t === tela ? 'ativo' : ''} onClick={() => setTela(t)}>{t}</button>
        ))}
      </nav>
      <main className="conteudo">
        <h2>{tela}</h2>
        {tela === 'Insumos' ? <Insumos /> : tela === 'Entrada' ? <Entrada />
          : tela === 'Produtos' ? <Produtos />
          : tela === 'Contagem' ? <Contagem />
          : tela === 'Perdas' ? <Perdas />
          : tela === 'Posição' ? <Posicao />
          : tela === 'Importar' ? <Importar />
          : <SimularVenda />}
      </main>
      <footer className="rodape">{textoSync(sync)}</footer>
    </div>
  );
}
