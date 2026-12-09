import { useRef, useState } from 'react';
import type { ConfigMinhaLoja, DiaDaSemana, HorarioBalcao as Horario, HorarioDoDia } from '@origem/core';
import { ComGerente, Dialogo } from '../financeiro/Dialogos';
import { Interruptor } from './pecas';

const DIAS: readonly { dia: DiaDaSemana; nome: string }[] = [
  { dia: 0, nome: 'Domingo' }, { dia: 1, nome: 'Segunda' }, { dia: 2, nome: 'Terça' }, { dia: 3, nome: 'Quarta' },
  { dia: 4, nome: 'Quinta' }, { dia: 5, nome: 'Sexta' }, { dia: 6, nome: 'Sábado' },
];
const MODOS: readonly { valor: HorarioDoDia['modo']; rotulo: string }[] = [
  { valor: 'fechado', rotulo: 'Fechado' }, { valor: 'dia_todo', rotulo: 'Aberto o dia todo' }, { valor: 'horario', rotulo: 'Das … às …' },
];

/**
 * O horário do QR do balcão, por dia da semana: fechado, o dia todo, ou das HH:MM às HH:MM (pode virar a noite; fuso da
 * loja). Vale só para o QR do balcão (o da mesa segue o caixa aberto). Salvar pede o PIN de um gerente, como o "aceitar
 * pedidos pelo QR".
 */
export function HorarioBalcao({ config, aoSalvar, aoFechar }: { config: ConfigMinhaLoja; aoSalvar: () => void | Promise<void>; aoFechar: () => void }) {
  const [horario, setHorario] = useState<Horario>(() => structuredClone(config.balcao.horario));
  const [aceitar, setAceitar] = useState(config.balcao.aceitarPedidos);
  const [pedindoPin, setPedindoPin] = useState(false);
  const configId = useRef(crypto.randomUUID());
  const mudar = (dia: DiaDaSemana, parte: Partial<HorarioDoDia>) => setHorario((h) => ({ ...h, [dia]: { ...h[dia], ...parte } }));

  if (pedindoPin) {
    return (
      <ComGerente titulo="Salvar o horário do balcão?" linha="O horário e o aceitar pedidos só mudam com o PIN de um gerente." botao="Salvar" motivo={false}
        fazer={async (_m, pin) => {
          await window.api.configurarMinhaLoja({ configId: configId.current, parcial: { balcao: { horario, aceitarPedidos: aceitar } } }, pin);
        }}
        aoConcluir={aoSalvar} aoFechar={() => setPedindoPin(false)} />
    );
  }
  return (
    <Dialogo titulo="Horário do balcão" linha="Quando o cliente pode pedir pelo QR do balcão. Fora do horário o cardápio abre com “Balcão fechado agora”." aoEnviar={() => setPedindoPin(true)}>
      <div className="mloja-horarios">
        {DIAS.map(({ dia, nome }) => (
          <div key={dia} className="mloja-horario-dia">
            <span className="mloja-horario-nome">{nome}</span>
            <select aria-label={`${nome}: situação`} value={horario[dia].modo} onChange={(e) => mudar(dia, { modo: e.target.value as HorarioDoDia['modo'] })}>
              {MODOS.map((m) => <option key={m.valor} value={m.valor}>{m.rotulo}</option>)}
            </select>
            {horario[dia].modo === 'horario' && (
              <span className="mloja-horario-horas">
                <input type="time" aria-label={`${nome}: abre às`} value={horario[dia].inicio} onChange={(e) => mudar(dia, { inicio: e.target.value })} />
                <span aria-hidden="true">às</span>
                <input type="time" aria-label={`${nome}: fecha às`} value={horario[dia].fim} onChange={(e) => mudar(dia, { fim: e.target.value })} />
              </span>
            )}
          </div>
        ))}
      </div>
      <div className="mloja-linha-interruptor">
        <span>Aceitar pedidos pelo QR do balcão</span>
        <Interruptor ligado={aceitar} nome="Aceitar pedidos pelo QR do balcão" aoMudar={setAceitar} />
      </div>
      <div className="cli-botoes">
        <button type="button" onClick={aoFechar}>Cancelar</button>
        <button type="submit" className="primario">Salvar</button>
      </div>
    </Dialogo>
  );
}
