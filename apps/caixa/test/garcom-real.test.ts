// Fumaça do app do garçom de verdade: o servidor da loja serve o build (apps/caixa/out/garcom) com o index.html,
// o manifesto e os arquivos que o index pede. Sem o build (pnpm --filter caixa build), o teste é pulado.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { driverNodeSqlite, migrar, type SqlDriver } from '@origem/db';
import { iniciarServidor, type ServidorLoja } from '../src/main/servidor';

const PASTA = join(import.meta.dirname, '..', 'out', 'garcom');
const construido = existsSync(join(PASTA, 'index.html'));

describe.skipIf(!construido)('app do garçom construído, servido pelo caixa', () => {
  let db: SqlDriver;
  let srv: ServidorLoja;
  let base: string;

  beforeAll(async () => {
    db = driverNodeSqlite(':memory:');
    migrar(db);
    srv = await iniciarServidor({ db, lojaId: 'origem', porta: 0, pastaGarcom: PASTA, host: '127.0.0.1', aoMudar: () => {} });
    base = `http://127.0.0.1:${new URL(srv.endereco).port}`;
  });
  afterAll(async () => {
    await srv.parar();
    db.close();
  });

  it('index.html, manifesto e cada arquivo que o index pede', async () => {
    const r = await fetch(`${base}/`);
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toContain('text/html');
    const html = await r.text();
    expect(html).toBe(readFileSync(join(PASTA, 'index.html'), 'utf8'));
    expect(html).toContain('rel="manifest"');

    const m = await fetch(`${base}/manifest.webmanifest`);
    expect(m.status).toBe(200);
    expect(m.headers.get('content-type')).toContain('application/manifest+json');
    const manifesto = (await m.json()) as { name?: string; start_url?: string };
    expect(typeof manifesto.name).toBe('string');

    const pedidos = [...html.matchAll(/(?:src|href)="\.?\/?([^"]+)"/g)].map((x) => x[1]!).filter((p) => !/^https?:/.test(p));
    expect(pedidos.some((p) => p.endsWith('.js'))).toBe(true);
    for (const caminho of pedidos) {
      const a = await fetch(`${base}/${caminho}`);
      expect(a.status, caminho).toBe(200);
      if (caminho.endsWith('.js')) expect(a.headers.get('content-type')).toContain('javascript');
      if (caminho.endsWith('.css')) expect(a.headers.get('content-type')).toContain('text/css');
    }
  });
});
