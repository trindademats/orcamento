/* Service worker do Orçamento Familiar.
 * Serve só para o celular reconhecer o site como APLICATIVO (tela cheia, ícone próprio).
 * NÃO guarda dados nem telas antigas: tudo vem sempre da internet (você pediu para nunca ver número desatualizado).
 * Sem internet, mostra só um aviso. */
var VERSAO = 'orc-0.7.1';
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== CAIXA; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
/* "Compartilhar → Orçam. Familiar" (Android): o arquivo chega aqui num POST; guardamos numa caixa temporária
 * do próprio celular e abrimos o app na tela Enviar, que pega o arquivo e apaga a caixa. */
var CAIXA = 'orc-compartilhados';
self.addEventListener('fetch', function (e) {
  var url = new URL(e.request.url);
  if (e.request.method === 'POST' && /\/compartilhar\/?$/.test(url.pathname)) {
    e.respondWith((async function () {
      try {
        var form = await e.request.formData(), arqs = form.getAll('arquivos').filter(function (f) { return f && f.size; });
        var cx = await caches.open(CAIXA);
        for (var i = 0; i < arqs.length; i++) {
          var f = arqs[i];
          await cx.put('./compartilhado/' + Date.now() + '-' + i, new Response(f, { headers: { 'Content-Type': f.type || 'application/octet-stream', 'X-Nome': encodeURIComponent(f.name || ('arquivo' + i)) } }));
        }
      } catch (err) { }
      return Response.redirect('./?compartilhado=1', 303);
    })());
    return;
  }
  if (e.request.method !== 'GET' || e.request.mode !== 'navigate') return;   // o resto segue direto para a internet
  e.respondWith(fetch(e.request).catch(function () {
    return new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<body style="font-family:system-ui;background:#0d9488;color:#fff;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;text-align:center;padding:24px">' +
      '<div><h2>Sem internet</h2><p>O Orçamento Familiar precisa de internet para mostrar os números atualizados.</p></div></body>',
      { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  }));
});
