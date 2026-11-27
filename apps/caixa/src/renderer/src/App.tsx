import { useEffect, useState } from 'react';
import type { EstadoSync } from '../../main/api';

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
        <p>Em construção</p>
      </main>
      <footer className="rodape">{textoSync(sync)}</footer>
    </div>
  );
}
