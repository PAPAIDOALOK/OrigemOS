import { useId, useRef, useState, type ChangeEvent } from 'react';
import { aplicarTabelaDaBalanca, lerTabelaDaBalanca, tabelaDaBalanca, type Produto } from '@origem/core';
import { MSG_RESTAURANDO } from '../../../../../shared/api';
import { msgErro, reais } from '../../formato';
import { baixarArquivo } from '../AbaProdutos';
import { IconeBal } from './Etiqueta';

/** Lê o arquivo como texto (FileReader: funciona no Electron e nos testes). */
function lerTexto(arquivo: File): Promise<string> {
  return new Promise((ok, falha) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result ?? ''));
    r.onerror = () => falha(r.error ?? new Error('Não deu para ler o arquivo'));
    r.readAsText(arquivo);
  });
}

type Leitura = ReturnType<typeof lerTabelaDaBalanca>;

/**
 * Enviar a tabela para a balança: `Baixar` gera o CSV `codigo;descricao;preco_kg` (código com zeros até os `digitos` da
 * balança; sem BOM, para o programa do fabricante ler o cabeçalho certo). `Subir` lê o CSV, mostra o que vai mudar, os
 * não encontrados e os códigos repetidos, e `Aplicar` grava os produtos casados (um PIN de gerente para o lote todo).
 */
export function TabelaBalanca({ produtos, digitos, restaurando, autorizar, aoAplicar }: {
  produtos: readonly Produto[]; digitos: number; restaurando: boolean;
  autorizar: (acao: () => Promise<void>) => Promise<void>; aoAplicar: () => void;
}) {
  const id = useId();
  const arquivo = useRef<HTMLInputElement>(null);
  const [leitura, setLeitura] = useState<Leitura | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [recado, setRecado] = useState<string | null>(null);
  const [aplicando, setAplicando] = useState(false);
  const temPorQuilo = produtos.some((p) => p.ativo && p.ficha.porQuilo);

  const baixar = () => baixarArquivo('tabela-balanca.csv', tabelaDaBalanca(produtos, digitos), { bom: false });

  async function escolher(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = ''; // o mesmo arquivo de novo também dispara
    if (!f) return;
    setErro(null);
    setRecado(null);
    try {
      setLeitura(lerTabelaDaBalanca(await lerTexto(f), produtos));
    } catch (err) { setErro(msgErro(err)); }
  }

  async function aplicar() {
    if (!leitura || restaurando || aplicando) return;
    setErro(null);
    setAplicando(true);
    try {
      await autorizar(async () => {
        let n = 0;
        try {
          const salvar = aplicarTabelaDaBalanca(produtos, leitura.mudancas, new Date().toISOString());
          // cada produto passa pelo salvarProduto do caixa (gerente e código único conferidos lá também)
          for (const p of salvar) { await window.api.salvarProduto(p); n++; }
          setLeitura(null);
          setRecado(`Tabela aplicada: ${n} ${n === 1 ? 'produto' : 'produtos'}.`);
        } catch (err) {
          setErro(n > 0 ? `${msgErro(err)} (${n} ${n === 1 ? 'produto já gravado' : 'produtos já gravados'})` : msgErro(err));
        } finally {
          if (n > 0) aoAplicar();
        }
      });
    } catch (err) { setErro(msgErro(err)); } finally { setAplicando(false); }
  }

  return (
    <section className="bal-cartao" aria-labelledby={`${id}-t`}>
      <h3 id={`${id}-t`} className="bal-secao-titulo">Enviar a tabela para a balança</h3>
      <p className="bal-ajuda">{`Baixa um CSV com código, descrição e preço por quilo. Você importa esse arquivo no programa do fabricante (Toledo, Filizola, Urano, Elgin), e é ele que fala com a balança. Quase todos aceitam mapear as colunas na primeira vez. Os códigos saem com os zeros no tamanho da balança (${digitos} dígitos).`}</p>
      <button type="button" className="bal-secundario" disabled={!temPorQuilo} onClick={baixar}><IconeBal nome="baixar" />Baixar tabela para a balança</button>
      <hr className="bal-divisor" />
      <p className="bal-ajuda">Já tem a balança programada com os seus itens? Exporte a tabela pelo programa do fabricante e suba aqui: o sistema casa cada código com o produto e mostra o que vai acontecer antes de gravar.</p>
      <button type="button" className="bal-secundario forte" onClick={() => arquivo.current?.click()}><IconeBal nome="subir" />Subir a tabela da balança</button>
      <input ref={arquivo} type="file" accept=".csv,.txt" aria-label="Arquivo da tabela da balança" className="so-leitor" onChange={(e) => void escolher(e)} />
      {recado && <p className="bal-recado" role="status">{recado}</p>}
      {erro && <p className="erro" role="alert">{erro}</p>}

      {leitura && (
        <section className="bal-mudancas" aria-labelledby={`${id}-m`}>
          <h4 id={`${id}-m`}>O que vai mudar</h4>
          {leitura.mudancas.length === 0 ? <p className="bal-ajuda">Nada muda: a tabela já bate com os produtos.</p> : (
            <ul aria-label="Mudanças">
              {leitura.mudancas.flatMap((m) => [
                m.precoKgCentavos && <li key={`${m.produtoId}-p`}>{`${m.nome}: preço muda de ${reais(m.precoKgCentavos.de)} para ${reais(m.precoKgCentavos.para)}`}</li>,
                m.codigoBalanca && <li key={`${m.produtoId}-c`}>{`${m.nome}: código novo para ${m.codigoBalanca.para}`}</li>,
              ].filter(Boolean))}
            </ul>
          )}
          {leitura.conflitos.length > 0 && (
            <ul aria-label="Códigos repetidos" className="bal-conflitos">
              {leitura.conflitos.map((c) => <li key={`${c.produtoId}-${c.codigo}`}>{`${c.nome}: código ${c.codigo} repetido — não aplicado`}</li>)}
            </ul>
          )}
          {leitura.naoEncontrados.length > 0 && (
            <>
              <h5>Não encontrados</h5>
              <ul aria-label="Não encontrados" className="bal-nao-encontrados">
                {leitura.naoEncontrados.map((l) => <li key={l.linha}>{`Linha ${l.linha}: ${l.codigo} ${l.descricao}`.trim()}</li>)}
              </ul>
            </>
          )}
          <div className="bal-botoes">
            <button type="button" className="primario" disabled={restaurando || aplicando || leitura.mudancas.length === 0} onClick={() => void aplicar()}>
              {restaurando ? MSG_RESTAURANDO : 'Aplicar'}
            </button>
            <button type="button" className="bal-secundario" onClick={() => setLeitura(null)}>Cancelar</button>
          </div>
        </section>
      )}
    </section>
  );
}
