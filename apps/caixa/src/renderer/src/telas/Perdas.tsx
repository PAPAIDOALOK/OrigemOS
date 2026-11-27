import { useEffect, useState } from 'react';
import type { Insumo } from '@origem/core';
import { msgErro, num } from './formato';
import { MSG_RESTAURANDO } from '../../../shared/api';
import './telas.css';

export function Perdas({ restaurando = false }: { restaurando?: boolean }) {
  const [insumos, setInsumos] = useState<Insumo[]>([]);
  const [insumoId, setInsumoId] = useState('');
  const [parte, setParte] = useState<'principal' | 'aberta'>('principal');
  const [quantidade, setQuantidade] = useState('');
  const [motivo, setMotivo] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  useEffect(() => {
    window.api.listarInsumos().then(
      (l) => setInsumos(l.filter((i) => i.ativo)),
      (e: unknown) => setMsg({ ok: false, texto: msgErro(e) }),
    );
  }, []);

  const sel = insumos.find((i) => i.id === insumoId);
  const garrafa = sel?.tipo === 'garrafa';

  async function registrar() {
    if (salvando || restaurando) return;
    if (!sel) { setMsg({ ok: false, texto: 'Escolha o insumo' }); return; }
    const q = num(quantidade);
    if (quantidade.trim() === '' || !Number.isFinite(q) || q <= 0) { setMsg({ ok: false, texto: 'Quantidade inválida' }); return; }
    if (motivo.trim() === '') { setMsg({ ok: false, texto: 'Informe o motivo' }); return; }
    setSalvando(true);
    try {
      await window.api.registrarPerda({
        insumoId: sel.id, parte: garrafa ? parte : 'principal', quantidade: q, motivo: motivo.trim(),
      });
      setMsg({ ok: true, texto: 'Perda registrada' });
      setQuantidade('');
      setMotivo('');
    } catch (e) {
      setMsg({ ok: false, texto: msgErro(e) });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <section className="tela perdas">
      <form className="form" noValidate onSubmit={(e) => { e.preventDefault(); void registrar(); }}>
        <label>Insumo
          <select value={insumoId} onChange={(e) => { setInsumoId(e.target.value); setParte('principal'); setMsg(null); }}>
            <option value="">Escolha o insumo</option>
            {insumos.map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}
          </select>
        </label>
        {garrafa && (
          <label>Parte
            <select value={parte} onChange={(e) => setParte(e.target.value as 'principal' | 'aberta')}>
              <option value="principal">Garrafa fechada (un)</option>
              <option value="aberta">Garrafa aberta (ml)</option>
            </select>
          </label>
        )}
        <label>Quantidade<input inputMode="decimal" value={quantidade} onChange={(e) => setQuantidade(e.target.value)} /></label>
        <label>Motivo<input value={motivo} onChange={(e) => setMotivo(e.target.value)} /></label>
        <button type="submit" className="primario" disabled={salvando || restaurando}>
          {restaurando ? MSG_RESTAURANDO : 'Registrar perda'}
        </button>
      </form>
      {msg && <p className={msg.ok ? 'ok' : 'erro'} role="status">{msg.texto}</p>}
    </section>
  );
}
