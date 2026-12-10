import { useState } from 'react';
import { Cadastros } from '../Cadastros';
import { EmConstrucao } from '../../casca/EmConstrucao';
import { Icone, type NomeIcone } from '../../casca/Menu';
import '../telas.css';
import '../relatorios/relatorios.css';
import './administracao.css';

const ABAS: { nome: string; icone: NomeIcone }[] = [
  { nome: 'Geral', icone: 'administracao' },
  { nome: 'Temas', icone: 'catalogo' },
  { nome: 'Auditoria', icone: 'relogio' },
  { nome: 'Segurança', icone: 'escudo' },
];

/** Administração: cabeçalho e abas. A aba Geral é a tela de cadastros de sempre; Temas é preenchida na Tarefa 6. */
export function Administracao() {
  const [aba, setAba] = useState('Geral');
  return (
    <div className="tela relatorios administracao">
      <header className="admin-cabecalho">
        <p className="admin-titulo">Administração</p>
        <p className="admin-subtitulo">Configurações do estabelecimento, usuários e segurança.</p>
      </header>
      <div className="rel-abas" role="tablist" aria-label="Administração">
        {ABAS.map((a) => (
          <button key={a.nome} type="button" role="tab" aria-selected={a.nome === aba} className={`rel-aba${a.nome === aba ? ' ativa' : ''}`} onClick={() => setAba(a.nome)}>
            <Icone nome={a.icone} />{a.nome}
          </button>
        ))}
      </div>
      {aba === 'Geral' ? <Cadastros parte="administracao" />
        : aba === 'Temas' ? <section className="admin-temas" aria-label="Temas" />
        : aba === 'Auditoria' ? <EmConstrucao nome="Auditoria" icone="relogio" />
        : <EmConstrucao nome="Segurança" icone="escudo" />}
    </div>
  );
}
