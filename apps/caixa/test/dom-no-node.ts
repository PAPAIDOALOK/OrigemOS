// Testes de tela que também usam o banco de verdade (`node:sqlite`): rodam no ambiente Node (onde o Vite aceita módulos
// nativos do Node) com um jsdom montado aqui. Importe este arquivo antes de tudo, com `// @vitest-environment node`.
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true });
const janela = dom.window as unknown as Record<string, unknown>;
const global = globalThis as unknown as Record<string, unknown>;
for (const nome of Object.getOwnPropertyNames(janela)) {
  if (nome in global) continue;
  const valor = janela[nome];
  global[nome] = typeof valor === 'function' && !/^[A-Z]/.test(nome) ? (valor as (...a: unknown[]) => unknown).bind(dom.window) : valor;
}
// o Node já tem Event, CustomEvent e EventTarget próprios, mas a janela do jsdom só aceita os dela
for (const nome of ['Event', 'CustomEvent', 'EventTarget']) global[nome] = janela[nome];
for (const [nome, valor] of [['window', dom.window], ['document', dom.window.document], ['navigator', dom.window.navigator]] as const) {
  Object.defineProperty(globalThis, nome, { value: valor, configurable: true, writable: true });
}
