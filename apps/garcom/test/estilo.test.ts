import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../src/estilo.css', import.meta.url), 'utf8');

describe('estilo do garçom', () => {
  it('usa as variáveis do tema: sem o verde e o vermelho fixos de antes', () => {
    expect(css).not.toContain('#1f6f3f');
    expect(css).not.toContain('#a00');
    expect(css).toContain("[data-theme='dark']");
  });

  it('as 4 cores de status do mapa continuam as mesmas', () => {
    for (const cor of ['#2e7d32', '#1565c0', '#ef6c00', '#b71c1c']) expect(css).toContain(`--status: ${cor}`);
  });
});
