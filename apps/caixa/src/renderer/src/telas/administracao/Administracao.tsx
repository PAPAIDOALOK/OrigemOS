import { useState } from 'react';
import { Cadastros } from '../Cadastros';
import { EmConstrucao } from '../../casca/EmConstrucao';
import { Icone, type NomeIcone } from '../../casca/Menu';
import { Temas, type SubAba } from './Temas';
import { AbaPaletas } from './AbaPaletas';
import './administracao.css';

const ABAS: { nome: string; icone: NomeIcone }[] = [
  { nome: 'Geral', icone: 'administracao' },
  { nome: 'Temas', icone: 'catalogo' },
  { nome: 'Auditoria', icone: 'relogio' },
  { nome: 'Segurança', icone: 'escudo' },
];

const EM_BREVE = <p className="admin-subtitulo">Em construção.</p>;
/** As sub-abas de Temas: só Paletas tem conteúdo; Logos e Login são preenchidas na Tarefa 7. */
const ABAS_TEMAS: SubAba[] = [
  { id: 'paletas', rotulo: 'Paletas', conteudo: <AbaPaletas /> },
  { id: 'logos', rotulo: 'Logos', conteudo: EM_BREVE },
  { id: 'login', rotulo: 'Login', conteudo: EM_BREVE },
];

/** Administração: cabeçalho e abas. A aba Geral é a tela de cadastros de sempre; Temas tem Paletas, Logos e Login. */
export function Administracao() {
  const [aba, setAba] = useState('Geral');
  return (
    <div className="administracao">
      <header className="admin-cabecalho">
        <p className="admin-titulo">Administração</p>
        <p className="admin-subtitulo">Configurações do estabelecimento, usuários e segurança.</p>
      </header>
      <div className="admin-abas" role="tablist" aria-label="Administração">
        {ABAS.map((a) => (
          <button key={a.nome} type="button" role="tab" aria-selected={a.nome === aba} className={`admin-aba${a.nome === aba ? ' ativa' : ''}`} onClick={() => setAba(a.nome)}>
            <Icone nome={a.icone} />{a.nome}
          </button>
        ))}
      </div>
      {aba === 'Geral' ? <Cadastros parte="administracao" />
        : aba === 'Temas' ? <Temas abas={ABAS_TEMAS} />
        : aba === 'Auditoria' ? <EmConstrucao nome="Auditoria" icone="relogio" />
        : <EmConstrucao nome="Segurança" icone="escudo" />}
    </div>
  );
}
