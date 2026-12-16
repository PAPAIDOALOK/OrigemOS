import { useState, type FormEvent } from 'react';
import type { Central, Plano } from '../central';
import { msg } from '../formato';
import { useCarga } from '../useCarga';
import { Codigo } from './Codigo';

export function NovaLoja({ central, aoVoltar }: { central: Central; aoVoltar: () => void }) {
  const planos = useCarga(() => central.planos(), central);
  const [nome, setNome] = useState('');
  const [plano, setPlano] = useState<string | null>(null);
  const [dias, setDias] = useState('7');
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [criada, setCriada] = useState<{ nome: string; codigo: string } | null>(null);

  const lista: Plano[] = planos.dados ?? [];
  const escolhido = plano ?? lista[0]?.id ?? '';
  // a loja nasce com plano: só depois de os planos carregarem e com um escolhido
  const podeCriar = !ocupado && nome.trim() !== '' && planos.dados !== null && escolhido !== '';

  async function criar(e: FormEvent) {
    e.preventDefault();
    if (!podeCriar) return;
    const n = Number(dias);
    if (!Number.isInteger(n) || n < 0 || n > 365) { setErro('Dias de teste: de 0 a 365'); return; }
    setErro(null);
    setOcupado(true);
    try {
      const r = await central.novaLoja(nome.trim(), escolhido, n);
      setCriada({ nome: nome.trim(), codigo: r.codigo });
    } catch (x) {
      setErro(msg(x));
    } finally {
      setOcupado(false);
    }
  }

  if (criada) {
    return (
      <div className="bloco estreito">
        <h1>Loja criada</h1>
        <p>{criada.nome} está em teste. Passe o código para a loja ativar o caixa.</p>
        <Codigo codigo={criada.codigo} nomeLoja={criada.nome} />
        <div className="acoes"><button type="button" className="botao" onClick={aoVoltar}>Voltar</button></div>
      </div>
    );
  }

  return (
    <form className="bloco estreito formulario" onSubmit={criar} noValidate>
      <h1>Nova loja</h1>
      <label htmlFor="nome">Nome da loja</label>
      <div className="controle"><input id="nome" value={nome} maxLength={80} onChange={(e) => setNome(e.target.value)} /></div>
      <label htmlFor="plano">Plano</label>
      <div className="controle">
        <select id="plano" value={escolhido} disabled={planos.dados === null} onChange={(e) => setPlano(e.target.value)}>
          {lista.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
        </select>
      </div>
      {planos.erro && <p className="erro" role="alert">{planos.erro}</p>}
      {planos.dados !== null && lista.length === 0 && <p className="apagado">Cadastre um plano antes de criar a loja</p>}
      <label htmlFor="dias">Dias de teste</label>
      <div className="controle"><input id="dias" type="number" min={0} max={365} value={dias} onChange={(e) => setDias(e.target.value)} /></div>
      {erro && <p className="erro" role="alert">{erro}</p>}
      <div className="acoes">
        <button type="submit" className="botao primario" disabled={!podeCriar}>Criar loja</button>
        <button type="button" className="botao" onClick={aoVoltar}>Cancelar</button>
      </div>
    </form>
  );
}
