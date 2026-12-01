import { useState } from 'react';
import * as XLSX from 'xlsx';
import { importarCardapio, importarExportSaipos, normalize, type Produto } from '@origem/core';
import { msgErro } from './formato';
import { EntrarComoGerente, ErroTela, MSG_PRECISA_GERENTE } from './comum';
import './telas.css';

interface Previa { novos: Produto[]; atualizados: Produto[]; ignoradas: { linha: number; motivo: string }[] }

export async function lerPlanilha(arquivo: File): Promise<Record<string, unknown>[]> {
  const bytes = await arquivo.arrayBuffer();
  let livro: XLSX.WorkBook;
  if (/\.csv$/i.test(arquivo.name)) {
    // SheetJS lê bytes de CSV como Latin-1; decodificamos nós mesmos (UTF-8, ou Windows-1252 se inválido)
    let texto = '';
    try { texto = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { texto = new TextDecoder('windows-1252').decode(bytes); }
    const cab = texto.split(String.fromCharCode(10), 1)[0] ?? '';
    const FS = (cab.match(/;/g)?.length ?? 0) > (cab.match(/,/g)?.length ?? 0) ? ';' : ',';
    livro = XLSX.read(texto, { type: 'string', FS });
  } else {
    livro = XLSX.read(bytes, { type: 'array' });
  }
  const nome = livro.SheetNames[0];
  const aba = nome === undefined ? undefined : livro.Sheets[nome];
  if (!aba) return [];
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(aba, { defval: '', raw: false });
}

export function Importar() {
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [falhas, setFalhas] = useState<{ nome: string; motivo: string }[]>([]);

  async function aoEscolher(arquivo: File | undefined, entrada?: HTMLInputElement) {
    setPrevia(null);
    setMsg(null);
    setFalhas([]);
    if (!arquivo) return;
    try {
      const linhas = await lerPlanilha(arquivo);
      const cabecalhos = new Set(Object.keys(linhas[0] ?? {}).map((h) => normalize(h)));
      const saipos = cabecalhos.has(normalize('Tipo')) && cabecalhos.has(normalize('Código Saipos'));
      const existentes = await window.api.listarProdutos();
      const ctx = { lojaId: 'origem', aparelho: 'caixa', agora: new Date().toISOString(), novoId: () => crypto.randomUUID() };
      setPrevia((saipos ? importarExportSaipos : importarCardapio)(linhas, existentes, ctx));
    } catch (e) {
      setMsg({ ok: false, texto: msgErro(e) });
    } finally {
      if (entrada) entrada.value = '';
    }
  }

  async function confirmar() {
    if (!previa || salvando) return;
    const itens = [...previa.novos, ...previa.atualizados];
    setSalvando(true);
    setPrevia(null);
    // um produto recusado (ex.: preço novo abaixo da promoção dele) não para os outros
    const falhas: { nome: string; motivo: string }[] = [];
    for (const p of itens) {
      try { await window.api.salvarProduto(p); } catch (e) { falhas.push({ nome: p.nome, motivo: msgErro(e) }); }
    }
    setFalhas(falhas);
    setMsg(falhas.length === 0 ? { ok: true, texto: 'Importação concluída' }
      : { ok: false, texto: `${falhas.length} ${falhas.length === 1 ? 'produto não foi atualizado' : 'produtos não foram atualizados'}:` });
    setSalvando(false);
  }

  const k = previa?.ignoradas.length ?? 0;
  return (
    <section className="tela importar">
      <label className="form">Planilha do cardápio
        <input type="file" accept=".xlsx,.xls,.csv" onChange={(e) => void aoEscolher(e.target.files?.[0], e.target)} />
      </label>
      {previa && (
        <div className="previa">
          <p className="resumo">{`${previa.novos.length} novos, ${previa.atualizados.length} atualizados, ${k} ${k === 1 ? 'ignorada' : 'ignoradas'}`}</p>
          {k > 0 && (
            <ul className="ignoradas">
              {previa.ignoradas.map((g) => <li key={g.linha}>{`Linha ${g.linha}: ${g.motivo}`}</li>)}
            </ul>
          )}
          <button className="primario" disabled={salvando} onClick={() => void confirmar()}>Confirmar importação</button>
        </div>
      )}
      {msg && (msg.ok ? <p className="ok" role="status">{msg.texto}</p> : <ErroTela erro={msg.texto} papel="status" />)}
      {falhas.length > 0 && (
        <ul className="ignoradas" aria-label="Produtos não atualizados">
          {falhas.map((f, i) => <li key={i}>{`${f.nome}: ${f.motivo}`}</li>)}
        </ul>
      )}
      {falhas.some((f) => f.motivo.includes(MSG_PRECISA_GERENTE)) && <EntrarComoGerente />}
    </section>
  );
}
