// A página do leitor no celular, servida pelo servidor HTTPS do leitor (`leitorCelular.ts`). Sem framework e sem build:
// HTML, CSS e JS pequenos, com CSP só 'self' (nada inline). O visual segue o app do garçom (fundo branco, verde).
//
// O JS fica num String.raw: não usa crase nem "${" dentro dele.

export const PAGINA_LEITOR_HTML = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>Leitor de pedidos</title>
<link rel="stylesheet" href="/leitor.css">
<script src="/leitor.js" defer></script>
</head>
<body>
<main>
<h1>Leitor de pedidos</h1>
<p id="dica">Aponte a câmera para o código de barras impresso no pedido.</p>
<video id="camera" muted playsinline hidden></video>
<form id="manual" hidden>
<p>Este celular não lê código de barras pela câmera. Digite o número do pedido.</p>
<label for="numero">Número do pedido</label>
<input id="numero" name="numero" inputmode="numeric" maxlength="15" autocomplete="off">
<button type="submit" class="primario">Avançar</button>
</form>
<p id="resultado" role="status" aria-live="polite"></p>
</main>
</body>
</html>
`;

export const PAGINA_LEITOR_CSS = `* { box-sizing: border-box; }
body { margin: 0; font-family: system-ui, sans-serif; font-size: 16px; background: #fff; color: #111; }
main { padding: 12px; max-width: 520px; margin: 0 auto; }
h1 { font-size: 20px; margin: 4px 0 8px; }
#dica { margin: 0 0 12px; color: #555; }
video { display: block; width: 100%; max-height: 50vh; background: #111; border-radius: 8px; object-fit: cover; }
video[hidden], form[hidden] { display: none; }
label { display: block; margin: 8px 0 4px; }
input { display: block; width: 100%; padding: 10px; font-size: 24px; letter-spacing: 2px; }
button { margin-top: 10px; width: 100%; min-height: 48px; font-size: 18px; font-weight: 700; border-radius: 6px; }
.primario { background: #1f6f3f; color: #fff; border: 0; }
#resultado { margin: 16px 0 0; padding: 16px; border-radius: 8px; font-size: 28px; font-weight: 700; text-align: center; min-height: 1em; }
#resultado:empty { display: none; }
#resultado.ok { background: #e8f5e9; color: #1f6f3f; }
#resultado.erro { background: #ffebee; color: #a00; }
`;

export const PAGINA_LEITOR_JS = String.raw`(function () {
  'use strict';
  var CHAVE = 'origem.leitor.token';
  var MSG_QR_INVALIDO = 'QR code inválido — leia de novo no caixa';
  var REPETIDA_MS = 3000;
  var INTERVALO_MS = 250;

  var resultado = document.getElementById('resultado');
  var dica = document.getElementById('dica');
  var video = document.getElementById('camera');
  var form = document.getElementById('manual');
  var campo = document.getElementById('numero');

  // o token vem no fragmento do QR (#t=...); fica guardado no celular e sai da barra de endereço
  var token = '';
  var m = /(?:^#|&)t=([A-Za-z0-9_-]+)/.exec(location.hash);
  if (m) {
    token = m[1];
    try { localStorage.setItem(CHAVE, token); } catch (e) { /* sem Storage */ }
    try { history.replaceState(null, '', location.pathname); } catch (e) { /* sem History */ }
  } else {
    try { token = localStorage.getItem(CHAVE) || ''; } catch (e) { token = ''; }
  }

  var parado = false;
  var stream = null;
  var ultimo = { codigo: '', em: 0 };

  function mostrar(texto, erro) {
    resultado.textContent = texto;
    resultado.className = erro ? 'erro' : 'ok';
  }

  function novoId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
    var b = new Uint8Array(16);
    window.crypto.getRandomValues(b);
    var h = '';
    for (var i = 0; i < b.length; i++) h += (b[i] + 256).toString(16).slice(1);
    return h;
  }

  function parar() {
    parado = true;
    if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
    stream = null;
    video.hidden = true;
    form.hidden = true;
    dica.hidden = true;
  }

  function enviar(codigo, daCamera) {
    if (parado) return Promise.resolve();
    var agora = Date.now();
    // a câmera vê o mesmo código várias vezes seguidas: só a primeira leitura em 3 s conta
    if (daCamera && codigo === ultimo.codigo && agora - ultimo.em < REPETIDA_MS) return Promise.resolve();
    ultimo = { codigo: codigo, em: agora };
    return fetch('/api/leitor/avancar', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
      body: JSON.stringify({ codigo: codigo, comandoId: novoId() }),
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (corpo) {
        if (r.ok) return mostrar(corpo.texto || ('Pedido ' + codigo), false);
        mostrar(corpo.erro || 'Não foi possível avançar o pedido', true);
        if (r.status === 401) parar();
      });
    }, function () {
      mostrar('Sem conexão com o caixa', true);
    });
  }

  function usarCampo() {
    video.hidden = true;
    dica.hidden = true;
    form.hidden = false;
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var codigo = campo.value.trim();
    if (!/^\d{1,15}$/.test(codigo)) return mostrar('Digite só os números do pedido', true);
    enviar(codigo, false).then(function () { campo.value = ''; });
  });

  function ler(detector) {
    if (parado) return;
    detector.detect(video).then(function (codigos) {
      for (var i = 0; i < codigos.length; i++) {
        var v = String(codigos[i].rawValue || '').trim();
        if (/^\d{1,15}$/.test(v)) { enviar(v, true); break; }
      }
    }, function () { /* quadro sem imagem ainda */ }).then(function () {
      setTimeout(function () { ler(detector); }, INTERVALO_MS);
    });
  }

  function abrirCamera() {
    var detector = new window.BarcodeDetector({ formats: ['code_128'] });
    return navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }).then(function (s) {
      stream = s;
      video.srcObject = s;
      video.hidden = false;
      return Promise.resolve(video.play()).catch(function () {}).then(function () { ler(detector); });
    });
  }

  if (!token) {
    mostrar(MSG_QR_INVALIDO, true);
    parar();
    return;
  }

  var temDetector = typeof window.BarcodeDetector === 'function' && navigator.mediaDevices
    && typeof navigator.mediaDevices.getUserMedia === 'function';
  if (!temDetector) return usarCampo();
  var formatos = typeof window.BarcodeDetector.getSupportedFormats === 'function'
    ? window.BarcodeDetector.getSupportedFormats() : Promise.resolve(['code_128']);
  Promise.resolve(formatos).then(function (f) {
    if (f.indexOf('code_128') < 0) return usarCampo();
    return abrirCamera().catch(function () {
      mostrar('Não foi possível abrir a câmera', true);
      usarCampo();
    });
  }, usarCampo);
})();
`;
