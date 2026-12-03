import { useState } from 'react';
import { msgErro, reais } from '@origem/ui';
import type { RecorrenteAtivo } from '../../../../shared/api';
import { ErroTela } from '../comum';
import { ComGerente } from './Dialogos';
import { dataDoDia, useRecarregar } from './pecas';

/** Aba Recorrentes (pago todo mês): descrição, dia, valor, categoria, a próxima ocorrência e Encerrar (gerente). */
export function AbaRecorrentes() {
  const [itens, setItens] = useState<RecorrenteAtivo[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [alvo, setAlvo] = useState<RecorrenteAtivo | null>(null);
  const recarregar = useRecarregar(async () => {
    try {
      setItens(await window.api.financeiroRecorrentes());
      setErro(null);
    } catch (e) {
      setErro(msgErro(e));
    }
  }, null);

  if (!itens) return erro ? <ErroTela erro={erro} /> : <p>Carregando…</p>;
  return (
    <section className="fin-aba">
      <ErroTela erro={erro} />
      {itens.length === 0 ? <p className="fin-vazio">Nenhum recorrente. Lance o que é pago todo mês em + Lançar.</p> : (
        <ul className="fin-lista" aria-label="Recorrentes">
          {itens.map((r) => (
            <li key={r.recorrenteId} className="fin-linha">
              <span className="fin-desc">
                <strong>{r.descricao}</strong>
                <span className="fin-apagado">{[r.categoria, r.fornecedorNome].filter(Boolean).join(' · ')}</span>
              </span>
              <span className="fin-apagado">{`Todo dia ${r.dia}`}</span>
              <span className="fin-apagado">{r.proxima ? `Próxima: ${dataDoDia(r.proxima.vencimento)}` : 'Próxima: —'}</span>
              <strong className="fin-valor">{reais(r.valorCentavos)}</strong>
              <span className="fin-acoes"><button type="button" onClick={() => setAlvo(r)}>Encerrar</button></span>
            </li>
          ))}
        </ul>
      )}
      {alvo && (
        <ComGerente titulo={`Encerrar "${alvo.descricao}"?`} linha="O mês atual ainda fica em A pagar; os próximos não." botao="Encerrar" motivo={false}
          fazer={(_motivo, pin) => window.api.encerrarRecorrente(alvo.recorrenteId, pin)}
          aoConcluir={async () => { setAlvo(null); await recarregar(); }} aoFechar={() => setAlvo(null)} />
      )}
    </section>
  );
}
