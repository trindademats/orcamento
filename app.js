/* Orçamento Familiar — app web (GitHub Pages) que conversa com o Apps Script. */
(function () {
'use strict';

var CONF = window.APP_CONFIG || {};
var MOCK = /[?&]mock\b/.test(location.search) || !CONF.API_URL;
var MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
var MES3 = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
var NB = ' ';

function envioVazio() { return { csv: null, pdf: null, prints: [], nu: null, maisPrints: [] }; }   // um só lugar: a tela Enviar conta com todos estes campos
var S = {
  token: null, usuario: null, config: null, categorias: [], meses: [], painel: null,
  ref: null, aba: 'painel', visao: 'familia', abertos: {}, compSel: 0,
  lanc: null, lancFiltro: { origem: 'Todos', pessoa: 'Todas' }, lancAberto: null,
  envio: envioVazio(), envioRef: null, rev: null, resultado: null,
  fixos: null, manual: { quemPagou: 'Trindade', pessoa: 'Família', forma: 'Dinheiro', parcelas: 1 },
  tema: lerLocal('tema') || 'auto', ocupado: null, erro: null
};

// ------------------------------------------------------------------ util

function lerLocal(k) { try { return localStorage.getItem('orc_' + k); } catch (e) { return null; } }
function gravarLocal(k, v) { try { if (v == null) localStorage.removeItem('orc_' + k); else localStorage.setItem('orc_' + k, v); } catch (e) { } }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function num(v, casas) {
  return Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
}
function brl(v, casas) { if (casas == null) casas = 2; var n = Number(v || 0); return (n < 0 ? '−' + NB : '') + 'R$' + NB + num(Math.abs(n), casas); }
function brl0(v) { return brl(v, 0); }
function sinal(v, casas) { var n = Number(v || 0); return (n >= 0 ? '+' : '−') + NB + 'R$' + NB + num(Math.abs(n), casas == null ? 0 : casas); }
function pct(v) { if (v == null || !isFinite(v)) return '—'; var p = Math.round(v * 100); return (p > 0 ? '+' : p < 0 ? '−' : '') + Math.abs(p) + '%'; }
function corVar(v) { return v == null ? '' : v > 0 ? 'alta' : v < 0 ? 'baixa' : ''; }
function sentido(v) {   // repasse positivo: Thuany → Trindade; negativo (raro): Trindade → Thuany, em vermelho
  return v < 0 ? { rotulo: 'Trindade → Thuany', classe: 'alta', forte: true } : { rotulo: 'Thuany → Trindade', classe: '', forte: false };
}
function mesAberto(p) { var s = p.situacao; return !!(s && !s.antigo && !s.xp); }
function nomeMes(r) { return MESES[r.mes - 1] + ' ' + r.ano; }
function mesCurto(r) { return MES3[r.mes - 1] + '/' + String(r.ano).slice(2); }
function somarMes(r, n) { var t = r.ano * 12 + (r.mes - 1) + n; return { ano: Math.floor(t / 12), mes: t % 12 + 1 }; }
function igual(a, b) { return a && b && a.ano === b.ano && a.mes === b.mes; }
function v(s) { return '<span class="v">' + s + '</span>'; }
function temaEfetivo() {
  if (S.tema === 'auto') return window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'noite' : 'dia';
  return S.tema;
}
function aplicarTema() { document.documentElement.setAttribute('data-tema', temaEfetivo()); }
function toast(msg) {
  var t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t);
  setTimeout(function () { t.remove(); }, 3200);
}
function rotuloCat(c) {
  if (!c) return '';
  var m = String(c).match(/^(.+?)\s+-\s+(.+)$/);
  var t = function (s) { s = s.toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); };
  return m ? t(m[1]) + ' · ' + m[2] : t(c);
}
function opcoesCategorias(sel, vazio) {
  var lista = (S.categorias || []).filter(function (c) { return c !== 'PAGAMENTO CARTÃO'; });
  return (vazio ? '<option value="">' + vazio + '</option>' : '') + lista.map(function (c) {
    return '<option value="' + esc(c) + '"' + (c === sel ? ' selected' : '') + '>' + esc(rotuloCat(c)) + '</option>';
  }).join('');
}
function catsPessoais() { var l = (S.config && S.config.categoriasPessoais) || []; return l.indexOf('Taxas') >= 0 ? l : l.concat(['Taxas']); }
function opcoesPessoais(sel, vazio) {
  return (vazio ? '<option value="">' + vazio + '</option>' : '') + catsPessoais().map(function (c) { return '<option value="' + esc(c) + '"' + (c === sel ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('');
}
function opcoesEventos(sel) {
  return '<option value="">(nenhum)</option>' + ((S.config && S.config.eventos) || []).map(function (e) { return '<option value="' + esc(e.nome) + '"' + (e.nome === sel ? ' selected' : '') + '>' + esc(e.nome) + '</option>'; }).join('');
}
/** Evento antigo, sem "vale para", vale só para o Trindade (foi criado quando eventos eram só pessoais). */
function valePara(e) { return e.valePara && e.valePara.length ? e.valePara : ['Trindade']; }
/** "dd/mm/aaaa" ou "aaaa-mm-dd" + dono (Trindade, Thuany ou Família) -> evento cadastrado que cobre a data e vale para o dono */
function eventoDaData(dataBR, dono) {
  var m = String(dataBR || '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/), iso = m ? m[3] + '-' + m[2] + '-' + m[1] : String(dataBR || '').slice(0, 10);
  var e = ((S.config && S.config.eventos) || []).filter(function (x) { return iso >= x.inicio && iso <= x.fim && (!dono || valePara(x).indexOf(dono) >= 0); })[0];
  return e ? e.nome : '';
}
function macrosViagem() { return (S.config && S.config.macrosViagem && S.config.macrosViagem.length) ? S.config.macrosViagem : ['Transporte', 'Hospedagem', 'Alimentação', 'Passeios', 'Compras', 'Presentes e lembranças', 'Taxas e seguros', 'Outros']; }
function opcoesMacros(sel) { return macrosViagem().map(function (c) { return '<option value="' + esc(c) + '"' + (c === sel ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join(''); }
/** Macro da viagem pelo nome e pela categoria (mesma regra do servidor). */
function macroSugerida(nome, categoria) {
  var sa = function (x) { return String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase(); };
  var n = sa(nome).replace(/[^A-Z0-9 ]/g, ' '), c = sa(categoria), m = null;
  if (/HOTEL|POUSADA|AIRBNB|BOOKING|HOSTEL|RESORT|CHALE/.test(n)) m = 'Hospedagem';
  else if (/LATAM|\bGOL\b|\bAZUL\b|RODOVIARIA|PASSAGE|UBER|99APP|99 TAXI|TAXI|LOCALIZA|MOVIDA|UNIDAS|PEDAGIO|POSTO|COMBUST|ESTACION/.test(n)) m = 'Transporte';
  else if (/\bIOF\b|SEGURO|CAMBIO|TARIFA|ANUIDADE/.test(n) || c === 'TAXAS') m = 'Taxas e seguros';
  else if (/COMER FORA|RESTAURANTE|IFOOD|CAFE|PADARIA|MERCADO|ACOUGUE|LANCHE/.test(c)) m = 'Alimentação';
  else if (/^CARRO|^UBER/.test(c)) m = 'Transporte';
  else if (/LAZER|PARQUINHO|PASSEIO|INGRESSO/.test(c) || /INGRESSO|PARQUE|MUSEU|CINEMA|TEATRO/.test(n)) m = 'Passeios';
  else if (/PRESENTE/.test(c)) m = 'Presentes e lembranças';
  else if (/VIAGE/.test(c)) m = 'Hospedagem';
  else if (/COMPRA|VESTU/.test(c)) m = 'Compras';
  var l = macrosViagem();
  return m && l.indexOf(m) >= 0 ? m : (l.indexOf('Outros') >= 0 ? 'Outros' : l[l.length - 1]);
}
/** Dono de um item da revisão, para saber quais eventos valem para ele. */
function donoRev(i, lista) {
  if (lista === 'xp') { var c = String(i.categoria || '').trim().toUpperCase(); return c === 'PESSOAL' ? 'Trindade' : c === 'PESSOAL THUANY' ? 'Thuany' : 'Família'; }
  if (lista === 'th') return i.pessoa === 'Família' ? 'Família' : i.pessoa === 'Trindade' ? 'Trindade' : 'Thuany';
  return i.pessoa === 'Trindade' ? 'Trindade' : i.pessoa === 'Thuany' ? 'Thuany' : 'Família';
}
/** Sugestão de evento (pela data e pelo dono) e de macro, enquanto você não escolher à mão. Parcelas antigas não ganham evento. */
function sugerirEventoMacro(i, lista) {
  if (!i.eventoManual) i.evento = (!i.parcela || i.parcela === '-' || /^0?1\s*(de|\/)/.test(String(i.parcela))) ? eventoDaData(i.data, donoRev(i, lista)) : '';
  if (!i.macroManual) i.macro = i.evento ? macroSugerida(i.nome || i.estabelecimento || i.descricao, i.categoria) : '';
}
/** Caixas de evento e macro de um item da revisão (só aparecem se existir algum evento cadastrado). */
function caixasEvento(lista, k, i) {
  if (!((S.config && S.config.eventos) || []).length) return '';
  return '<div class="duas"><select data-c="revEv" data-v="' + lista + ':' + k + ':evento" aria-label="Evento">' + opcoesEventos(i.evento) + '</select>' +
    (i.evento ? '<select data-c="revEv" data-v="' + lista + ':' + k + ':macro" aria-label="Macro da viagem">' + opcoesMacros(i.macro) + '</select>' : '<span></span>') + '</div>';
}
function tagEvento(i) { return i.evento ? ' · <span class="tag-evento">' + esc(i.evento) + (i.macro ? ' · ' + esc(i.macro) : '') + '</span>' : ''; }
var ICONES = {
  painel: '<path d="M3 13h8V3H3zM13 21h8V11h-8zM3 21h8v-6H3zM13 3v6h8V3z"/>',
  lancamentos: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  enviar: '<path d="M12 19V5M5 12l7-7 7 7"/>',
  manual: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  ajustes: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  sol: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  lua: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>'
};
function icone(n, t) { return '<svg width="' + (t || 22) + '" height="' + (t || 22) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONES[n] + '</svg>'; }

// ------------------------------------------------------------------ API

var ACOES_QUE_GRAVAM = { editarFixoDoMes: 1, salvarCatThuany: 1, definirEvento: 1, redefinir: 1, lancarRevisao: 1, lancarManual: 1, lancarFixos: 1, editarLancamento: 1, desfazer: 1, salvarConfig: 1, registrarRepasse: 1,
  parteA: 1, virarAno: 1, criarCategoria: 1, renomearCategoria: 1, excluirCategoria: 1 };
function api(acao, dados) {
  if (ACOES_QUE_GRAVAM[acao] && !(dados && dados.simular)) limparCachePainel();
  if (MOCK) return window.MockAPI(acao, dados || {});
  return fetch(CONF.API_URL, { method: 'POST', body: JSON.stringify({ token: S.token, acao: acao, dados: dados || {} }) })
    .catch(function () {   // "Failed to fetch": a conexão caiu ou o Google derrubou o pedido (passou de 6 min) sem resposta legível
      var e = new Error(acao === 'lerFonte' ? 'A conexão caiu antes da resposta chegar (o leitor pode ter passado do tempo). Se foi a fatura do Santander ou os prints, use a "Coleta manual" logo abaixo do cartão.'
        : 'Não consegui falar com o servidor (sem internet ou o servidor demorou demais). Tente de novo.');
      e.codigo = 'REDE'; throw e;
    })
    .then(function (r) { if (!r.ok) throw new Error('Servidor respondeu ' + r.status); return r.json(); })
    .then(function (j) {
      if (j.sessao) {   // o servidor trocou o login do Google por uma sessão de 6 horas
        S.token = j.sessao.token; gravarLocal('token', j.sessao.token); gravarLocal('tokenExp', String(j.sessao.expira));
      }
      if (j.ok) return j.dados;
      if (j.codigo === 'LOGIN_INVALIDO' || j.codigo === 'SEM_LOGIN') { sair(true); }
      var e = new Error(j.erro || 'Erro'); e.codigo = j.codigo; throw e;
    });
}

function comCarga(msg, promessa) {
  S.ocupado = msg; S.erro = null; render();
  return promessa.then(function (r) { S.ocupado = null; return r; }, function (e) { S.ocupado = null; S.erro = e.message || String(e); render(); throw e; });
}

// ------------------------------------------------------------------ login

function iniciarLogin() {
  if (MOCK) { S.token = 'mock'; return carregarInicio(); }
  var salvo = lerLocal('token'), exp = Number(lerLocal('tokenExp') || 0);
  if (salvo && exp > Date.now() + 60000) { S.token = salvo; return carregarInicio(); }
  renderLogin();
  esperarGoogle(function () {
    google.accounts.id.initialize({ client_id: CONF.CLIENT_ID, callback: aoLogar, auto_select: true, cancel_on_tap_outside: false });
    var alvo = document.getElementById('botao-google');
    if (alvo) google.accounts.id.renderButton(alvo, { theme: temaEfetivo() === 'noite' ? 'filled_black' : 'outline', size: 'large', text: 'signin_with', locale: 'pt-BR' });
    google.accounts.id.prompt();
  });
}
function esperarGoogle(fn) { if (window.google && google.accounts && google.accounts.id) fn(); else setTimeout(function () { esperarGoogle(fn); }, 150); }
function aoLogar(resp) {
  S.token = resp.credential;
  try {
    var corpo = JSON.parse(atob(resp.credential.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    gravarLocal('token', S.token); gravarLocal('tokenExp', String(corpo.exp * 1000));
  } catch (e) { }
  carregarInicio();
}
function sair(expirou) {
  gravarLocal('token', null); gravarLocal('tokenExp', null); S.token = null; S.usuario = null;
  if (window.google && google.accounts && google.accounts.id) google.accounts.id.disableAutoSelect();
  if (expirou) toast('Seu login expirou. Entre de novo.');
  iniciarLogin();
}
function renderLogin(msg) {
  document.getElementById('app').className = '';
  document.getElementById('app').innerHTML = '<div class="login"><h1>Orçamento Familiar</h1>' +
    '<span class="suave">Entre com a sua conta Google.</span><div id="botao-google"></div>' +
    (msg ? '<div class="erro-box">' + esc(msg) + '</div>' : '') + '</div>';
}

// Painel em etapas: 1) o essencial do mês; 2) compromissos, subcategorias e abas pessoais; 3) os 3 meses anteriores, guardados
// para trocar de mês na hora. Qualquer gravação feita pelo app apaga essa memória (nada de número velho).
var CACHE_PAINEL = {}, PREFETCH_ATIVO = 0;
function chaveRef(r) { return r.ano + '-' + r.mes; }
function limparCachePainel() { CACHE_PAINEL = {}; PREFETCH_ATIVO++; }
function guardarPainel(p) { if (p && p.etapa === 'completo') CACHE_PAINEL[chaveRef(p.ref)] = p; }
function anotarTempos(p, nome) { if (p && p.tempos) { S.tempos = S.tempos || []; S.tempos.unshift(Object.assign({ quando: new Date().toLocaleTimeString('pt-BR'), o: nome + ' ' + mesCurto(p.ref) }, p.tempos)); S.tempos = S.tempos.slice(0, 8); } }

function completarPainel(ref) {
  var t0 = Date.now();
  return api('painel', { ano: ref.ano, mes: ref.mes, etapa: 'completo' }).then(function (p) {
    p.tempos = Object.assign({}, p.tempos, { tela: Date.now() - t0 });
    anotarTempos(p, 'completo'); guardarPainel(p);
    if (S.painel && igual(S.painel.ref, ref)) { S.painel = p; render(); }
    return p;
  });
}
function prefetchAnteriores(ref) {
  var geracao = PREFETCH_ATIVO, k = 1;
  (function proximo() {
    if (geracao !== PREFETCH_ATIVO || k > 3) return;
    var r = somarMes(ref, -k); k++;
    if (CACHE_PAINEL[chaveRef(r)]) return proximo();
    api('painel', { ano: r.ano, mes: r.mes, etapa: 'completo' }).then(function (p) { if (geracao === PREFETCH_ATIVO) guardarPainel(p); proximo(); }, function () { });
  })();
}

function carregarInicio(ref) {
  S.ocupado = 'Abrindo as planilhas…'; render();
  var t0 = Date.now();
  limparCachePainel();
  return api('inicio', ref || {}).then(function (r) {
    S.ocupado = null;
    S.usuario = r.usuario; S.config = r.config; S.categorias = r.categorias; S.meses = r.meses;
    r.painel.tempos = Object.assign({}, r.painel.tempos, { tela: Date.now() - t0 });
    anotarTempos(r.painel, 'abrir');
    S.painel = r.painel; S.ref = r.painel.ref; S.ultimo = r.ultimoLancado; S.proximo = r.proximoAEnviar;
    S.envioRef = r.painel.ref;   // Enviar e Manual abrem no mês do painel; quem troca de mês é você
    S.lanc = null; S.fixos = null;
    render();
    if (r.fixosAuto && r.fixosAuto.lancadas) toast('Contas fixas de ' + MESES[r.fixosAuto.mes - 1].toLowerCase() + ' lançadas sozinhas (' + r.fixosAuto.lancadas + '). Falta a luz.');
    completarPainel(S.ref).then(function () { prefetchAnteriores(S.ref); }, function () { });
    pegarCompartilhados();
  }).catch(function (e) {
    S.ocupado = null;
    if (e.codigo === 'SEM_PERMISSAO' || e.codigo === 'LOGIN_INVALIDO') { gravarLocal('token', null); renderLogin(e.message); return; }
    S.erro = e.message; render();
  });
}

// Um mês só para o app inteiro: trocou em qualquer tela, vale para Painel, Lançamentos, Enviar e Manual.
function definirMes(ref) {
  S.ref = { ano: ref.ano, mes: ref.mes }; S.envioRef = S.ref;
  S.lanc = null; S.fixos = null; S.rascSit = null; S.falhou = {};
}
function trocarMesPainel(ano, mes) {
  var ref = { ano: ano, mes: mes }, c = CACHE_PAINEL[chaveRef(ref)];
  S.abertos = {}; S.compSel = 0; definirMes(ref);
  if (c) { S.painel = c; S.ref = c.ref; render(); prefetchAnteriores(ref); return; }
  var t0 = Date.now();
  comCarga('Calculando ' + MESES[mes - 1].toLowerCase() + '…', api('painel', { ano: ano, mes: mes, etapa: 'essencial' })).then(function (p) {
    p.tempos = Object.assign({}, p.tempos, { tela: Date.now() - t0 }); anotarTempos(p, 'essencial');
    S.painel = p; S.ref = p.ref; render();
    completarPainel(ref).then(function () { prefetchAnteriores(ref); }, function () { });
  });
}

// ------------------------------------------------------------------ partes comuns

function seletorMes(acao, atual, extras) {
  var lista = (S.meses || []).slice();
  (extras || []).forEach(function (x) { if (!lista.some(function (m) { return igual(m, x); })) lista.push(x); });
  if (atual && !lista.some(function (m) { return igual(m, atual); })) lista.push(atual);
  lista.sort(function (a, b) { return (a.ano * 12 + a.mes) - (b.ano * 12 + b.mes); });
  lista = lista.slice(-24).reverse();
  return '<select class="seletor-mes" data-c="' + acao + '" aria-label="Mês">' + lista.map(function (m) {
    return '<option value="' + m.ano + '-' + m.mes + '"' + (igual(m, atual) ? ' selected' : '') + '>' + mesCurto(m) + '</option>';
  }).join('') + '</select>';
}
function topo(pequeno, grande, direita) {
  return '<div class="topo"><div class="titulo"><small>' + esc(pequeno) + '</small><b>' + esc(grande) + '</b></div><div class="acoes">' +
    (direita || '') + '<button class="redondo" data-a="tema" aria-label="Alternar modo dia e noite">' + icone(temaEfetivo() === 'noite' ? 'lua' : 'sol', 18) + '</button></div></div>';
}
function cab(titulo, sub, esq) { return '<div class="cab' + (esq ? ' esq' : '') + '"><b>' + titulo + '</b>' + (sub ? '<span>' + sub + '</span>' : '') + '</div>'; }
function selo(o) {
  if (o === 'SANTRI') return '<span class="selo SAN tri">SAN<i>TRI</i></span>';   // Santander do Trindade
  var t = { XP: 'XP', SAN: 'SAN', DEB: 'DÉB', MAN: 'MAN', PIX: 'PIX', FIX: 'FIXO', NU: 'NU' }[o] || o; return '<span class="selo ' + esc(o) + '">' + t + '</span>';
}
/** Débitos da Thuany: Pix ganha o selo PIX (verde-água); débito no cartão, DÉB (laranja). */
function seloItem(i) {
  if (i && i.origem === 'DEB' && /^pix\b|pix enviado|\bpix\b/i.test(String(i.descricao || '') + ' ' + String(i.original || ''))) return '<span class="selo PIXD">PIX</span>';
  return selo(i && i.origem);
}
function nav() {
  var itens = [['painel', 'Painel'], ['lancamentos', 'Lançamentos'], ['enviar', 'Enviar'], ['manual', 'Manual'], ['ajustes', 'Ajustes']];
  var atual = S.aba === 'revisao' ? 'enviar' : S.aba;
  return '<nav class="nav"><span class="marca-app">Orçamento Familiar</span>' + itens.map(function (i) {
    return '<button data-a="aba" data-v="' + i[0] + '" class="' + (atual === i[0] ? 'ativo' : '') + '">' + icone(i[0]) + '<span>' + i[1] + '</span></button>';
  }).join('') + '</nav>';
}
function caixaCarga() { return '<div class="carregando"><div class="roda"></div>' + esc(S.ocupado) + '</div>'; }
function caixaErro() { return S.erro ? '<div class="erro-box">' + esc(S.erro) + '</div>' : ''; }
// Telas que carregam sozinhas ao abrir: se o servidor der erro, mostram o erro e um botão, em vez de pedir de novo sem parar.
S.falhou = {};
function carregarUmaVez(chave, msg, promessa, aoChegar) {
  setTimeout(function () {
    comCarga(msg, promessa()).then(function (x) { delete S.falhou[chave]; aoChegar(x); render(); }, function (e) { S.falhou[chave] = e.message || String(e); render(); });
  }, 0);
}
function telaFalhou(chave) {
  return '<div class="erro-box">Não consegui carregar: ' + esc(S.falhou[chave]) + '</div><button class="botao" data-a="tentarDeNovo" data-v="' + chave + '">Tentar de novo</button>';
}

// ------------------------------------------------------------------ painel

function telaPainel() {
  var p = S.painel;
  if (S.ref && !igual(p.ref, S.ref)) {   // o mês foi trocado em outra tela: o painel acompanha
    if (!S.ocupado) setTimeout(function () { trocarMesPainel(S.ref.ano, S.ref.mes); }, 0);
    return topo('Orçamento Familiar', nomeMes(S.ref), seletorMes('mesPainel', S.ref)) + '<div class="carregando"><div class="roda"></div>Calculando ' + MESES[S.ref.mes - 1].toLowerCase() + '…</div>';
  }
  var h = topo('Orçamento Familiar', nomeMes(p.ref), seletorMes('mesPainel', p.ref));
  h += '<div class="chips">' + [['familia', 'Família'], ['trindade', 'Trindade'], ['thuany', 'Thuany']].map(function (c) {
    return '<button class="chip ' + (S.visao === c[0] ? 'ativo' : '') + '" data-a="visao" data-v="' + c[0] + '">' + c[1] + '</button>';
  }).join('') + '</div>';
  if (S.ocupado) return h + caixaCarga();
  h += situacaoArquivos(p) + caixaErro();
  if ((S.visao === 'trindade' || S.visao === 'thuany') && !p.pessoais) return h + '<div class="carregando"><div class="roda"></div>carregando…</div>';
  if (S.visao === 'trindade') return h + pessoalTrindade(p);
  if (S.visao === 'thuany') return h + pessoalThuany(p);
  // "Eventos separados": o mês mostra só o dia a dia; as viagens ficam no quadro Eventos (o repasse não muda)
  var pv = S.eventosSeparados && p.semEventos ? Object.assign({}, p, p.semEventos) : p;
  var chipsEv = p.semEventos ? '<div class="chips peq"><button class="chip ' + (!S.eventosSeparados ? 'ativo' : '') + '" data-a="eventosSep" data-v="0">Mês com os eventos</button><button class="chip ' + (S.eventosSeparados ? 'ativo' : '') + '" data-a="eventosSep" data-v="1">Eventos separados</button></div>' : '';
  var an = p.analise;
  return h + kpis(pv) + chipsEv + '<div class="grade"><div>' + oQueMudou(pv) + categorias(pv) +
    pizza(pv.grupos.map(function (g) { return { nome: g.nome, valor: g.valor }; }), 'Para onde foi o dinheiro', 'família · ' + MESES[p.ref.mes - 1].toLowerCase()) +
    cardEventos(p.eventos, 'fam') + cardRanking(an, 'família · últimos 12 meses') + '</div><div>' + repasse(p) +
    (an ? cardComprometido(an.mensal, 'Comprometido × novo · família') : '') + cardTerminam(an) + compromissos(p) + '</div></div>';
}

function situacaoArquivos(p) {
  // feito = lançado pelo app; andamento = revisão pela metade ("SAN 20/30"); falta = nada enviado ainda
  var s = p.situacao; if (!s || s.antigo) return '';
  var lista = [['XP', 'XP', s.xp, '#FBC105', '#000000'], ['SAN', 'SAN', s.san, '#B90020', '#FFFFFF'], ['DEB', 'DÉB', s.deb, '#E8590C', '#FFFFFF'], ['NU', 'NU', s.nu, '#693BAA', '#FFFFFF']];
  // 5º: contas fixas da casa — "feito" quando a luz do mês foi lançada; as outras entram sozinhas no 1º acesso do mês
  if ('luz' in s) lista.push(['FIX', 'CASA', s.luz, '#0F6E56', '#FFFFFF']);
  var falta = 0;
  var botoes = lista.map(function (x) {
    var pr = s.progresso && s.progresso[x[0]], lido = s.lidos && s.lidos[x[0]];
    var est = x[2] === null ? 'desligado' : 'falta', conta = '';
    if (pr && pr.total > 0 && pr.lancados < pr.total) { est = 'andamento'; conta = pr.lancados + '/' + pr.total; }
    else if (x[2]) est = 'feito';
    else if (lido) { est = 'andamento'; conta = pr ? pr.lancados + '/' + pr.total : 'lido'; }
    if (x[0] === 'FIX' && !x[2]) { est = 'falta'; if (s.fix) conta = 'luz'; }
    if (est === 'falta') falta++;
    var rot = { desligado: 'desabilitado', feito: 'lançado', falta: 'falta enviar', andamento: 'revisão em andamento ' + conta }[est];
    return '<button class="arq-ico ' + est + '" style="--cor:' + x[3] + ';--corTexto:' + x[4] + '" data-a="' + (est === 'falta' || est === 'andamento' ? 'irEnviar' : 'nada') + '" aria-label="' + x[1] + ': ' + (x[0] === 'FIX' && est === 'falta' ? 'falta o valor da luz' : rot) + '">' +
      x[1] + (est === 'feito' ? '<i>✓</i>' : '') + (conta ? '<small>' + conta + '</small>' : '') + '</button>';
  }).join('');
  return '<div class="arquivos">' + botoes + (falta ? '<span class="suave" style="font-size:12px">' + (falta === 1 ? 'falta 1 item' : 'faltam ' + falta + ' itens') + '</span>' : '') + '</div>';
}

function kpis(p) {
  var r = p.repasse, ap = somarMes(p.ref, -12);
  var maior = Math.max.apply(null, p.serie.map(function (s) { return s.total; }).concat([1]));
  var barras = p.serie.map(function (s, i) {
    var atual = i === p.serie.length - 1;
    return '<div class="' + (atual ? 'atual' : '') + '"><span>' + num(s.total / 1000, 1) + '</span><i style="height:' + Math.max(3, Math.round(s.total / maior * 52)) + 'px"></i><span>' + MES3[s.mes - 1].charAt(0).toUpperCase() + '</span></div>';
  }).join('');
  var invMes = r.investimento, sf = sentido(r.final), si = sentido(r.inicial), aberto = mesAberto(p);
  return '<div class="kpis">' +
    '<div class="kpi"><span class="rot"><span>Repasse do mês</span><span class="' + sf.classe + '"' + (sf.forte ? ' style="font-weight:800"' : '') + '>' + sf.rotulo + '</span></span>' +
      '<span class="num ' + (sf.classe || 'marca') + '">' + brl(Math.abs(r.final)) + '</span>' +
      '<span class="det">Repasse inicial <b class="v ' + si.classe + '">' + brl(Math.abs(r.inicial)) + '</b></span><span class="det" style="font-size:11px">' + v('−' + NB + brl0(invMes)) + ' investimento</span></div>' +
    '<div class="kpi"><span class="rot">Gasto família</span><span class="num">' + brl0(p.total) + '</span>' +
      (aberto ? '<span class="det">mês em aberto</span><span class="det">aguardando as faturas</span>'
        : '<span class="det"><b>' + pct(p.variacaoMedia) + '</b> vs média 12m</span><span class="det"><b>' + pct(p.variacaoAnoPassado) + '</b> vs ' + mesCurto(ap) + '</span>') + '</div>' +
    '<div class="kpi"><span class="rot">Gasto família · últimos 6 meses (mil R$)</span><div class="mini">' + barras + '</div></div>' +
    '<div class="kpi"><span class="rot">Guardado total</span><span class="num">' + brl0(p.guardado) + '</span>' +
      (p.guardadoNoMes > 0 ? '<span class="det baixa" style="font-weight:600">' + v('+' + brl0(p.guardadoNoMes)) + ' este mês</span>' : '') + '</div>' +
    '</div>';
}

function oQueMudou(p) {
  var ap = somarMes(p.ref, -12);
  if (mesAberto(p)) return '<div class="card">' + cab('O que mudou no mês', '') + '<span class="suave" style="font-size:14px">Aguardando as faturas de ' + MESES[p.ref.mes - 1].toLowerCase() +
    '. As comparações aparecem quando a fatura da XP for lançada.</span></div>';
  var dm = p.total - p.media12, da = p.total - p.totalAnoPassado;
  var frase = 'Total de <b class="v">' + brl0(p.total) + '</b>: ' + v(brl0(Math.abs(dm))) + ' ' + (dm >= 0 ? 'acima' : 'abaixo') +
    ' da média de 12 meses (' + pct(p.variacaoMedia) + ')' +
    (p.totalAnoPassado ? ' e ' + v(brl0(Math.abs(da))) + ' ' + (da >= 0 ? 'acima' : 'abaixo') + ' de ' + mesCurto(ap) + ' (' + pct(p.variacaoAnoPassado) + ')' : '') + '.';
  var alerta = Math.round((S.config.alertaVariacao || 0.1) * 100);
  var linhas = p.mudancas.map(function (m) {
    var t = '<b>' + esc(m.grupo) + '</b>: ' + v(brl0(m.valor)) + ' vs média 12m de ' + v(brl0(m.media));
    if (m.destaque) t += '. Maior ' + (m.diferenca > 0 ? 'alta' : 'queda') + ' em ' + esc(m.destaque.nome) + ': ' + v(sinal(m.destaque.diferenca)) + (m.destaque.variacao != null ? ' (' + pct(m.destaque.variacao) + ')' : '') + '.';
    else t += ' (' + v(sinal(m.diferenca)) + ').';
    return '<div class="mudou"><span class="pct ' + corVar(m.variacao) + '">' + pct(m.variacao) + '</span><span>' + t + '</span></div>';
  }).join('');
  return '<div class="card">' + cab('O que mudou no mês', 'variação ±' + alerta + '%') + '<div style="font-size:14px;line-height:1.5">' + frase + '</div>' +
    (linhas || '<span class="suave" style="font-size:13px">Nenhuma categoria passou de ±' + alerta + '% contra a média.</span>') + '</div>';
}

function categorias(p) {
  var maior = Math.max.apply(null, p.grupos.map(function (g) { return Math.max(g.valor, g.media); }).concat([1]));
  var linhas = p.grupos.map(function (g, i) {
    var aberto = !!S.abertos[g.nome];
    var dif = g.variacao;
    var h = '<div class="grupo"><button class="lin" data-a="abrirGrupo" data-v="' + esc(g.nome) + '" aria-expanded="' + aberto + '">' +
      '<span class="suave" style="font-size:11px">' + (aberto ? '▾' : '▸') + '</span><span class="nome">' + esc(g.nome) + '</span>' +
      '<span class="trilho"><i style="width:' + Math.round(g.valor / maior * 100) + '%"></i></span>' +
      '<span class="num">' + num(g.valor, 0) + '</span><span class="med">' + num(g.media, 0) + '</span>' +
      '<span class="dif ' + (mesAberto(p) ? '' : corVar(dif)) + '">' + (mesAberto(p) ? '—' : pct(dif)) + '</span></button>';
    if (aberto && !g.subs) h += '<div class="subs"><span class="suave" style="font-size:12px">carregando…</span></div>';
    if (aberto && g.subs) {
      var ms = Math.max.apply(null, g.subs.map(function (s) { return s.valor; }).concat([1]));
      S.abertosSub = S.abertosSub || {};
      h += '<div class="subs">' + graficoSerie(g.serie, g.prox, g.media, p.ref) + g.subs.map(function (s) {
        var idS = g.nome + '|' + s.nome, abS = !!S.abertosSub[idS] && s.serie;
        return '<' + (s.serie ? 'button data-a="abrirSub" data-v="' + esc(idS) + '"' : 'div') + ' class="s' + (s.serie ? ' clicavel' : '') + '"><span class="nome" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + (s.serie ? (abS ? '▾ ' : '▸ ') : '') + esc(s.nome) + '</span>' +
          '<span class="trilho"><i style="width:' + Math.round(s.valor / ms * 100) + '%"></i></span><span>' + num(s.valor, 0) + '</span>' +
          '<span class="' + corVar(s.diferenca) + '">' + (Math.abs(s.diferenca) < 1 ? '—' : sinal(s.diferenca)) + '</span></' + (s.serie ? 'button' : 'div') + '>' +
          (abS ? '<div class="sub-graf">' + graficoSerie(s.serie, s.prox, s.media, p.ref) + '</div>' : '');
      }).join('') + '<div class="rodape"><span>' + (g.porItem ? 'Itens do mês · diferença vs média' : 'Diferença vs média 12m') + '</span>' +
        '<a href="#" data-a="verLanc" data-v="' + esc(g.nome) + '" style="font-weight:600">Ver lançamentos →</a></div></div>';
    }
    return h + '</div>';
  }).join('');
  return '<div class="card tab-cat" style="gap:6px">' + cab('Categorias', 'toque para abrir') +
    '<div class="lin tit"><span></span><span>Categoria</span><span></span><span>' + MES3[p.ref.mes - 1].replace(/^./, function (c) { return c.toUpperCase(); }) + '</span><span>Méd 12m</span><span>Δ</span></div>' +
    linhas + '<a href="#" data-a="aba" data-v="lancamentos" style="border-top:1px solid var(--linha);padding-top:10px;font-size:13px;font-weight:600;text-align:center">Ver todos os lançamentos do mês →</a></div>';
}

function repasse(p) {
  var r = p.repasse;
  var lv = function (a, b) { return '<div class="linha-valor"><span>' + a + '</span><span>' + b + '</span></div>'; };
  var sf = sentido(r.final), si = sentido(r.inicial);
  return '<div class="card">' + cab('Repasse do mês', '<span class="' + sf.classe + '"' + (sf.forte ? ' style="font-weight:800"' : '') + '>' + sf.rotulo + '</span>', true) +
    lv('Família no XP', brl(r.familiaXP)) + lv('Família no Santander', '−' + NB + brl(r.familiaSantander)) +
    lv('Diferença ÷ 2', brl((r.familiaXP - r.familiaSantander) / 2)) + lv('Pessoal Thuany no XP', '+' + NB + brl(r.pessoalThuanyXP)) +
    (r.soTrindade ? lv('Só Trindade, pago pela Thuany', '−' + NB + brl(r.soTrindade)) : '') +
    '<div style="border-top:1px solid var(--linha);padding-top:10px" class="linha-valor"><span>Repasse inicial' + (r.inicial < 0 ? ' <span class="alta">(Trindade → Thuany)</span>' : '') + '</span><span class="' + si.classe + '" style="font-size:17px;font-weight:700">' + brl(Math.abs(r.inicial)) + '</span></div>' +
    '<div class="linha-valor"><span>Abatimento · investimento <a href="#" data-a="editarInvest" style="font-size:12px">alterar</a></span><span>−' + NB + brl(r.investimento) + '</span></div>' +
    '<div class="total-repasse"><span class="' + sf.classe + '" style="font-size:13px;font-weight:' + (sf.forte ? 800 : 600) + ';white-space:nowrap">' + sf.rotulo + '</span><b class="' + sf.classe + '">' + brl(Math.abs(r.final)) + '</b></div>' +
    (p.repasseFeito ? '<div class="linha-valor"><span class="ok">✓ Repasse feito' + (p.repasseFeito.data ? ' em ' + esc(p.repasseFeito.data) : '') + '</span><span>' + brl(p.repasseFeito.valor) + ' · <a href="#" data-a="registrarRepasse">alterar</a></span></div>' +
      (Math.abs(p.repasseFeito.valor - Math.abs(r.final)) >= 0.01 ? '<div class="aviso">O valor feito difere do calculado em ' + brl(Math.abs(p.repasseFeito.valor - Math.abs(r.final))) + '.</div>' : '')
      : '<button class="botao sec peq" data-a="registrarRepasse">Registrar repasse feito</button>') + '</div>';
}

function compromissos(p) {
  // Barra = o que já é certo (parcelas + fixos) + sazonal conhecido; linha tracejada = média de 12 meses; folga = média − comprometido.
  var c = p.compromissos;
  if (c == null) return '<div class="card">' + cab('Compromissos dos próximos meses', 'já comprometido × média 12m') + '<div class="carregando" style="padding:20px 0"><div class="roda"></div>carregando…</div></div>';
  if (!c.length) return '';
  var media = c[0].media || 0;
  var maior = Math.max.apply(null, c.map(function (m) { return m.comprometido; }).concat([media, 1]));
  var H = 128, sel = c[S.compSel] || c[0];
  var yMedia = Math.round(media / maior * H);
  var cols = c.map(function (m, i) {
    var certo = m.totalParcelas + m.totalFixos, hCerto = Math.max(4, Math.round(certo / maior * H)), hSaz = Math.round(m.totalSazonais / maior * H);
    var acima = m.comprometido > media;
    return '<button data-a="compSel" data-v="' + i + '" class="' + (i === S.compSel ? 'sel' : '') + (acima ? ' acima' : '') + '" aria-label="Detalhar ' + MESES[m.mes - 1] + '">' +
      '<span class="tot">' + num(m.comprometido, 0) + '</span><span class="pilha">' +
      (hSaz ? '<span class="saz" style="height:' + hSaz + 'px"></span>' : '') +
      '<span class="prev" style="height:' + hCerto + 'px"></span></span>' +
      '<span class="mes">' + MES3[m.mes - 1].replace(/^./, function (x) { return x.toUpperCase(); }) + '</span></button>';
  }).join('');
  var linhaMedia = media ? '<span class="linha-media" style="bottom:' + (yMedia + 21) + 'px"><small>média 12m ' + v(brl0(media)) + '</small></span>' : '';
  var tit = function (nome, qtd, total) { return '<div class="sec-comp"><span>' + nome + ' · ' + qtd + '</span><span>' + brl(total) + '</span></div>'; };
  var linha = function (seloTxt, nome, meta, valor) {
    return '<div class="lin-comp"><span>' + (seloTxt ? selo(seloTxt) + ' ' : '') + '<b>' + esc(nome) + '</b>' + (meta ? ' <span class="suave">· ' + meta + '</span>' : '') + '</span><span class="v">' + brl(valor) + '</span></div>';
  };
  var folga = sel.folga;
  var det = '<div class="caixa">' +
    '<div class="linha-valor" style="color:var(--texto)"><b style="font-size:14px">' + MES3[sel.mes - 1].replace(/^./, function (x) { return x.toUpperCase(); }) + ' · comprometido</b><b style="font-size:15px">' + brl(sel.comprometido) + '</b></div>' +
    '<div class="linha-valor"><span>Média de 12 meses ' + v(brl0(media)) + '</span><span class="' + (folga < 0 ? 'alta' : 'baixa') + '" style="font-weight:700">' +
      (folga < 0 ? 'acima da média ' + brl(-folga) : 'folga ' + brl(folga)) + '</span></div>' +
    tit('Parcelas', sel.parcelas.length, sel.totalParcelas) +
    (sel.parcelas.length ? sel.parcelas.map(function (x) { return linha(x.fonte, x.nome, esc(x.parcela) + ' · ' + esc(rotuloCat(x.categoria)) + (x.projetada ? ' · pelo rótulo' : ''), x.valor); }).join('') : '<span class="suave" style="font-size:12px">Nenhuma parcela.</span>') +
    tit('Fixos', sel.fixos.length, sel.totalFixos) +
    sel.fixos.map(function (x) { return linha('', x.nome, x.tipo === 'estimado' ? 'estimado' : 'fixo', x.valor); }).join('') +
    (sel.sazonais.length ? tit('Sazonais', sel.sazonais.length, sel.totalSazonais) +
      sel.sazonais.map(function (x) { return linha('', x.nome, 'em ' + esc(x.quando) + ' · ' + esc(rotuloCat(x.categoria)), x.valor); }).join('') : '') +
    '</div>';
  return '<div class="card">' + cab('Compromissos dos próximos meses', 'já comprometido × média 12m') +
    '<div class="colunas-wrap">' + linhaMedia + '<div class="colunas">' + cols + '</div></div>' +
    '<div class="legenda"><span><i></i>Parcelas + fixos</span><span><i style="opacity:.55"></i>Sazonal (ano passado)</span><span><i class="tracejado"></i>Média 12m</span></div>' + det + '</div>';
}

function listaSimples(itens, vazio) {
  if (!itens.length) return '<span class="suave" style="font-size:13px">' + vazio + '</span>';
  return '<div>' + itens.map(function (x) {
    return '<div class="item">' + seloItem(x) + '<div class="meio"><b>' + esc(semParcelaUnica(x.nome)) + '</b>' + (x.evento ? '<small><span class="tag-evento">' + esc(x.evento) + '</span></small>' : '') + '</div><span class="valor">' + brl(x.valor) + '</span></div>';
  }).join('') + '</div>';
}
function soma(arr) { return arr.reduce(function (s, x) { return s + Number(x.valor || 0); }, 0); }

// ------------------------------------------------------------------ gráficos (0.5.7)

var CORES_PIZZA = ['#0d9488', '#534AB7', '#D85A30', '#BA7517', '#378ADD', '#D4537E', '#1D9E75', '#7F77DD', '#E8590C', '#5DCAA5', '#993556', '#888780'];
/** 8 meses anteriores + o mês (destaque) + o próximo só com as parcelas já comprometidas (tracejado) e a média de 12m em cima. */
function graficoSerie(serie, prox, media, ref) {
  if (!serie) return '';
  var meses = []; for (var i = 8; i >= 1; i--) meses.push(somarMes(ref, -i)); meses.push(ref); var px = somarMes(ref, 1);
  var maior = Math.max.apply(null, serie.concat([prox || 0, media || 0, 1])), H = 64;
  var col = function (val, m, cls, extra) {
    return '<div class="gs-col ' + cls + '"><span class="gs-v">' + (val >= 1000 ? num(val / 1000, 1) + 'k' : num(val, 0)) + '</span>' +
      '<i style="height:' + Math.max(2, Math.round(val / maior * H)) + 'px">' + (extra || '') + '</i><span class="gs-m">' + MES3[m.mes - 1].charAt(0).toUpperCase() + '</span></div>';
  };
  var marca = media ? '<b class="gs-media" style="bottom:' + Math.round(media / maior * H) + 'px" title="média 12m"></b>' : '';
  return '<div class="gs"><div class="gs-cols">' + serie.map(function (v, i) { return col(v, meses[i], i === 8 ? 'atual' : ''); }).join('') +
    col(prox || 0, px, 'prox', marca) + '</div><div class="gs-leg"><span>8 meses e ' + MES3[ref.mes - 1] + '</span><span><i class="tracejado"></i>' + MES3[px.mes - 1] + ': parcelas já comprometidas' +
    (media ? ' · média 12m ' + brl0(media) : '') + '</span></div></div>';
}
/** Gráfico circular com % e valor em R$ ao lado. */
function pizza(lista, titulo, sub) {
  var itens = lista.filter(function (x) { return x.valor > 0; }).sort(function (a, b) { return b.valor - a.valor; });
  if (!itens.length) return '';
  if (itens.length > 9) { var resto = itens.slice(8); itens = itens.slice(0, 8).concat([{ nome: 'Outras (' + resto.length + ')', valor: soma(resto) }]); }
  var tot = soma(itens), a0 = -Math.PI / 2, R = 52, r = 34, cx = 60, cy = 60;
  var fatias = itens.map(function (x, i) {
    var ang = x.valor / tot * Math.PI * 2, a1 = a0 + ang, larga = ang > Math.PI ? 1 : 0;
    var p = function (rad, a) { return (cx + rad * Math.cos(a)).toFixed(2) + ' ' + (cy + rad * Math.sin(a)).toFixed(2); };
    var d = itens.length === 1 ? 'M ' + p(R, 0) + ' A ' + R + ' ' + R + ' 0 1 1 ' + p(R, Math.PI) + ' A ' + R + ' ' + R + ' 0 1 1 ' + p(R, 0) + ' M ' + p(r, 0) + ' A ' + r + ' ' + r + ' 0 1 0 ' + p(r, Math.PI) + ' A ' + r + ' ' + r + ' 0 1 0 ' + p(r, 0)
      : 'M ' + p(R, a0) + ' A ' + R + ' ' + R + ' 0 ' + larga + ' 1 ' + p(R, a1) + ' L ' + p(r, a1) + ' A ' + r + ' ' + r + ' 0 ' + larga + ' 0 ' + p(r, a0) + ' Z';
    a0 = a1;
    return '<path d="' + d + '" fill="' + CORES_PIZZA[i % CORES_PIZZA.length] + '" fill-rule="evenodd"></path>';
  }).join('');
  return '<div class="card">' + cab(titulo, sub || '', true) + '<div class="pizza"><svg viewBox="0 0 120 120" role="img" aria-label="' + esc(titulo) + '">' + fatias +
    '<text x="60" y="58" text-anchor="middle" class="pz-t">' + brl0(tot) + '</text><text x="60" y="72" text-anchor="middle" class="pz-s">total</text></svg>' +
    '<div class="pz-leg">' + itens.map(function (x, i) {
      return '<div><i style="background:' + CORES_PIZZA[i % CORES_PIZZA.length] + '"></i><span class="pz-n">' + esc(rotuloCat(x.nome) || x.nome) + '</span><b>' + Math.round(x.valor / tot * 100) + '%</b><span class="pz-v">' + brl0(x.valor) + '</span></div>';
    }).join('') + '</div></div></div>';
}
/** Barras do mês divididas: parcelas de compras antigas × compras novas (o último é o mês seguinte, só parcelas). */
function cardComprometido(mensal, titulo) {
  if (!mensal || !mensal.length) return '';
  var maior = Math.max.apply(null, mensal.map(function (m) { return m.total; }).concat([1])), H = 70;
  return '<div class="card">' + cab(titulo || 'Comprometido × novo', 'parcelas de compras antigas × compras do mês', true) + '<div class="cn">' + mensal.map(function (m, i) {
    var hp = Math.round(m.parcelas / maior * H), hn = Math.round((m.total - m.parcelas) / maior * H), atual = i === mensal.length - 2;
    return '<div class="cn-col' + (atual ? ' atual' : '') + (m.futuro ? ' futuro' : '') + '"><span class="gs-v">' + (m.total >= 1000 ? num(m.total / 1000, 1) + 'k' : num(m.total, 0)) + '</span>' +
      '<span class="cn-pilha"><i class="novo" style="height:' + Math.max(0, hn) + 'px"></i><i class="parc" style="height:' + Math.max(m.parcelas ? 2 : 0, hp) + 'px"></i></span><span class="gs-m">' + MES3[m.mes - 1].charAt(0).toUpperCase() + '</span></div>';
  }).join('') + '</div><div class="legenda"><span><i class="parc"></i>Parcelas antigas</span><span><i></i>Compras novas</span><span><i class="tracejado"></i>Próximo mês (já comprometido)</span></div></div>';
}
function cardTerminam(an) {
  if (!an || !an.terminam || !an.terminam.length) return '';
  var renov = an.terminam.filter(function (t) { return t.renova; });
  return '<div class="card">' + cab('Terminam neste mês', 'libera ' + brl(an.liberaNoProximo) + ' a partir do mês que vem', true) + an.terminam.map(function (t) {
    return '<div class="item"><div class="meio"><b>' + esc(t.nome) + '</b><small>' + esc(t.parcela) + ' · ' + esc(rotuloCat(t.cat) || t.cat || '') + (t.renova ? ' · <b class="alta">costuma renovar</b>' : '') + '</small></div><span class="valor">' + brl(t.valor) + '</span></div>';
  }).join('') + (renov.length ? '<span class="suave" style="font-size:12px">Fique de olho na renovação de ' + renov.map(function (t) { return esc(t.nome); }).join(', ') + ': ela costuma vir logo depois.</span>' : '') + '</div>';
}
function cardRanking(an, sub) {
  if (!an || !an.ranking || !an.ranking.length) return '';
  var maior = an.ranking[0].total || 1;
  return '<div class="card">' + cab('Onde mais gastou', sub || 'lojas dos últimos 12 meses', true) + an.ranking.map(function (r, i) {
    return '<div class="rk"><span class="rk-n">' + (i + 1) + '</span><span class="rk-nome">' + esc(r.nome) + '<small>' + r.vezes + (r.vezes === 1 ? ' compra' : ' compras') + '</small></span>' +
      '<span class="trilho"><i style="width:' + Math.round(r.total / maior * 100) + '%"></i></span><span class="v">' + brl0(r.total) + '</span></div>';
  }).join('') + '</div>';
}

function pessoalTrindade(p) {
  var pt = p.pessoalTrindade;
  if (!pt) return '<div class="carregando"><div class="roda"></div>carregando…</div>';
  var separar = !!S.eventosSeparados;
  // com "eventos separados", o mês mostra só o dia a dia e as viagens ficam no quadro de eventos
  var cats = pt.categorias.map(function (c) {
    var itens = separar ? c.itens.filter(function (i) { return !i.evento; }) : c.itens;
    return { nome: c.nome, media: c.media, itens: itens, valor: soma(itens), serie: c.serie, prox: c.prox };
  }).filter(function (c) { return c.valor > 0 || c.media; }).sort(function (a, b) { return b.valor - a.valor; });
  var total = soma(cats), maior = Math.max.apply(null, cats.map(function (c) { return Math.max(c.valor, c.media || 0); }).concat([1]));
  var h = '<div class="kpis"><div class="kpi"><span class="rot">Gasto pessoal · Trindade</span><span class="num">' + brl(total) + '</span>' +
    (pt.media != null ? '<span class="det">média ' + v(brl0(pt.media)) + (pt.mesesNaMedia < 12 ? ' (' + pt.mesesNaMedia + (pt.mesesNaMedia > 1 ? ' meses' : ' mês') + ')' : ' 12m') + '</span>' : '') +
    '<span class="det">fora do rateio</span></div>' +
    '<div class="kpi"><span class="rot">Eventos do mês</span><span class="num">' + brl(pt.totalEventos) + '</span><span class="det">' + (pt.eventos.length ? pt.eventos.length + (pt.eventos.length > 1 ? ' eventos' : ' evento') : 'nenhum') + '</span></div></div>';
  if (pt.eventos.length) h += '<div class="chips peq"><button class="chip ' + (!separar ? 'ativo' : '') + '" data-a="eventosSep" data-v="0">Mês com os eventos</button><button class="chip ' + (separar ? 'ativo' : '') + '" data-a="eventosSep" data-v="1">Eventos separados</button></div>';
  S.abertosPes = S.abertosPes || {};
  h += '<div class="card tab-cat" style="gap:6px">' + cab('Categorias pessoais', 'toque para ver os gastos') +
    '<div class="lin tit"><span></span><span>Categoria</span><span></span><span>' + MES3[p.ref.mes - 1].replace(/^./, function (x) { return x.toUpperCase(); }) + '</span><span>Média</span><span>Itens</span></div>' +
    (cats.length ? cats.map(function (c) {
      var ab = !!S.abertosPes[c.nome];
      var linha = '<div class="grupo"><button class="lin" data-a="abrirPes" data-v="' + esc(c.nome) + '" aria-expanded="' + ab + '"><span class="suave" style="font-size:11px">' + (ab ? '▾' : '▸') + '</span>' +
        '<span class="nome">' + esc(c.nome) + '</span><span class="trilho"><i style="width:' + Math.round(c.valor / maior * 100) + '%"></i></span><span class="num">' + num(c.valor, 0) + '</span>' +
        '<span class="med">' + (c.media ? num(c.media, 0) : '—') + '</span><span class="dif">' + c.itens.length + '</span></button>';
      if (ab) linha += '<div class="subs">' + graficoSerie(c.serie, c.prox, c.media, p.ref) + c.itens.map(function (i) {
        return '<div class="item">' + seloItem(i) + '<div class="meio"><b>' + esc(semParcelaUnica(i.nome)) + '</b><small>' + (i.data ? esc(String(i.data).slice(0, 5)) : '') +
          (parcelaReal(i.parcela) ? ' · ' + esc(i.parcela) : '') + (i.evento ? ' · <span class="tag-evento">' + esc(i.evento) + '</span>' : '') + '</small></div><span class="valor">' + brl(i.valor) + '</span></div>';
      }).join('') + '</div>';
      return linha + '</div>';
    }).join('') : '<span class="suave" style="font-size:13px">Nenhum gasto pessoal neste mês.</span>') + '</div>';
  h += pizza(cats.map(function (c) { return { nome: c.nome, valor: c.valor }; }), 'Para onde foi o dinheiro', 'pessoal · Trindade');
  h += cardEventos(pt.eventos, 'pes');
  if (pt.analise) h += cardComprometido(pt.analise.mensal, 'Comprometido × novo · Trindade') + cardTerminam(pt.analise) + cardRanking(pt.analise);
  if (pt.futuras.length) h += '<div class="card">' + cab('Parcelas pessoais que ainda vão cair', 'próximos 6 meses', true) + pt.futuras.map(function (f) {
    var ab = !!S.abertosPes['fut' + f.ano + f.mes];
    return '<button class="item clicavel" style="background:none;border:0;width:100%;text-align:left;padding:4px 0" data-a="abrirPes" data-v="fut' + f.ano + f.mes + '"><div class="meio"><b>' + (ab ? '▾ ' : '▸ ') + mesCurto(f) + '</b><small>' + f.itens.length + (f.itens.length > 1 ? ' parcelas' : ' parcela') + '</small></div><span class="valor">' + brl(f.total) + '</span></button>' +
      (ab ? f.itens.map(function (i) { return '<div class="item">' + seloItem(i) + '<div class="meio"><b>' + esc(i.nome) + '</b><small>' + esc(i.parcela) + ' · ' + esc(i.categoria || '') + (i.projetada ? ' · previsto' : '') + '</small></div><span class="valor">' + brl(i.valor) + '</span></div>'; }).join('') : '');
  }).join('') + '</div>';
  return h;
}
/** Quadro Eventos: total da viagem, quanto caiu em cada mês e a divisão pelas macros (toque numa macro para ver os itens). */
function cardEventos(lista, pref) {
  if (!lista || !lista.length) return '';
  S.abertosEv = S.abertosEv || {};
  return '<div class="card">' + cab('Eventos', 'viagens e períodos cadastrados em Ajustes · não mudam o repasse', true) + lista.map(function (e) {
    var meses = e.meses.length > 1 ? e.meses.map(function (m) { return brl0(m.total) + ' em ' + MES3[m.mes - 1]; }).join(' + ') : '';
    var maior = Math.max.apply(null, e.porMacro.map(function (x) { return x.total; }).concat([1]));
    return '<div class="caixa"><div class="linha-valor" style="color:var(--texto)"><b>' + esc(e.nome) + '</b><b>' + brl(e.total) + '</b></div>' +
      (meses ? '<span class="suave" style="font-size:12px">' + meses + '</span>' : '') +
      e.porMacro.map(function (x) {
        var id = pref + '|' + e.nome + '|' + x.macro, ab = !!S.abertosEv[id];
        return '<button class="lin-macro" data-a="abrirEv" data-v="' + esc(id) + '"><span>' + (ab ? '▾ ' : '▸ ') + esc(x.macro) + '</span><span class="trilho"><i style="width:' + Math.round(x.total / maior * 100) + '%"></i></span><span class="v">' + brl(x.total) + '</span></button>' +
          (ab ? x.itens.map(function (i) { return '<div class="item">' + selo(i.origem || 'XP') + '<div class="meio"><b>' + esc(semParcelaUnica(i.nome)) + '</b><small>' + esc(rotuloCat(i.categoria) || '') + ' · ' + MES3[i.mes % 100 - 1] + '</small></div><span class="valor">' + brl(i.valor) + '</span></div>'; }).join('') : '');
      }).join('') + '</div>';
  }).join('') + '</div>';
}
function pessoalThuany(p) {
  var xp = p.pessoais.thuanyNoXP, mae = p.pessoais.mae, tri = p.pessoais.soTrindade || [], pt = p.pessoalThuany;
  if (!pt) return '<div class="carregando"><div class="roda"></div>carregando…</div>';
  if (S.classThu) return telaClassificarThuany(pt);
  S.abertosPes = S.abertosPes || {};
  var cats = pt.categorias, maior = Math.max.apply(null, cats.map(function (c) { return Math.max(c.valor, c.media || 0); }).concat([1]));
  var h = '<div class="kpis"><div class="kpi"><span class="rot">Gasto pessoal · Thuany</span><span class="num">' + brl(pt.total) + '</span>' +
    (pt.media != null ? '<span class="det">média ' + v(brl0(pt.media)) + (pt.mesesNaMedia < 12 ? ' (' + pt.mesesNaMedia + (pt.mesesNaMedia > 1 ? ' meses' : ' mês') + ')' : ' 12m') + '</span>' : '') +
    '<span class="det">fora do rateio</span></div>' +
    '<div class="kpi"><span class="rot">No cartão XP</span><span class="num">' + brl(soma(xp)) + '</span><span class="det">entra no repasse</span></div></div>';
  if (pt.aClassificar.length) h += '<div class="aviso" style="display:flex;justify-content:space-between;align-items:center;gap:10px"><span><b>' + pt.aClassificar.length + '</b> ' + (pt.aClassificar.length > 1 ? 'gastos dos últimos 12 meses estão' : 'gasto dos últimos 12 meses está') + ' com categoria sugerida ou sem categoria.</span><button class="botao peq" data-a="classThu">Classificar</button></div>';
  h += '<div class="card tab-cat" style="gap:6px">' + cab('Categorias pessoais', 'toque para ver os gastos') +
    '<div class="lin tit"><span></span><span>Categoria</span><span></span><span>' + MES3[p.ref.mes - 1].replace(/^./, function (x) { return x.toUpperCase(); }) + '</span><span>Média</span><span>Itens</span></div>' +
    (cats.length ? cats.map(function (c) {
      var id = 'thu|' + c.nome, ab = !!S.abertosPes[id];
      var linha = '<div class="grupo"><button class="lin" data-a="abrirPes" data-v="' + esc(id) + '" aria-expanded="' + ab + '"><span class="suave" style="font-size:11px">' + (ab ? '▾' : '▸') + '</span>' +
        '<span class="nome">' + esc(c.nome) + '</span><span class="trilho"><i style="width:' + Math.round(c.valor / maior * 100) + '%"></i></span><span class="num">' + num(c.valor, 0) + '</span>' +
        '<span class="med">' + (c.media ? num(c.media, 0) : '—') + '</span><span class="dif">' + c.itens.length + '</span></button>';
      if (ab) linha += '<div class="subs">' + graficoSerie(c.serie, c.prox, c.media, p.ref) + c.itens.map(function (i) {
        return '<div class="item">' + seloItem(i) + '<div class="meio"><b>' + esc(semParcelaUnica(i.nome)) + '</b><small>' + (parcelaReal(i.parcela) ? esc(i.parcela) : '') +
          (i.sugerida ? (parcelaReal(i.parcela) ? ' · ' : '') + 'categoria sugerida' : '') + (i.evento ? ' · <span class="tag-evento">' + esc(i.evento) + '</span>' : '') + '</small></div><span class="valor">' + brl(i.valor) + '</span></div>';
      }).join('') + '</div>';
      return linha + '</div>';
    }).join('') : '<span class="suave" style="font-size:13px">Nenhum gasto pessoal neste mês.</span>') + '</div>';
  h += pizza(cats.map(function (c) { return { nome: c.nome, valor: c.valor }; }), 'Para onde foi o dinheiro', 'pessoal · Thuany');
  if (pt.analise) h += cardComprometido(pt.analise.mensal, 'Comprometido × novo · Thuany') + cardTerminam(pt.analise) + cardRanking(pt.analise);
  if (pt.futuras.length) h += '<div class="card">' + cab('Parcelas pessoais que ainda vão cair', 'próximos 6 meses', true) + pt.futuras.map(function (f) {
    var id = 'thufut' + f.ano + f.mes, ab = !!S.abertosPes[id];
    return '<button class="item clicavel" style="background:none;border:0;width:100%;text-align:left;padding:4px 0" data-a="abrirPes" data-v="' + id + '"><div class="meio"><b>' + (ab ? '▾ ' : '▸ ') + mesCurto(f) + '</b><small>' + f.itens.length + (f.itens.length > 1 ? ' parcelas' : ' parcela') + '</small></div><span class="valor">' + brl(f.total) + '</span></button>' +
      (ab ? f.itens.map(function (i) { return '<div class="item">' + seloItem(i) + '<div class="meio"><b>' + esc(i.nome) + '</b><small>' + esc(i.parcela) + ' · ' + esc(i.categoria || '') + '</small></div><span class="valor">' + brl(i.valor) + '</span></div>'; }).join('') : '');
  }).join('') + '</div>';
  h += '<div class="card">' + cab('Pessoais no cartão XP da família', 'Thuany repassa o valor integral a Trindade', true) + listaSimples(xp, 'Nenhum neste mês.') +
    (xp.length ? '<div class="linha-valor" style="border-top:1px solid var(--linha);padding-top:10px"><span>Somado no repasse do mês</span><b>+' + NB + brl(soma(xp)) + '</b></div>' : '') + '</div>' +
    (tri.length ? '<div class="card">' + cab('Pagos pela Thuany para o Trindade', 'Trindade devolve o valor integral: desconta do repasse', true) + listaSimples(tri, '') +
      '<div class="linha-valor" style="border-top:1px solid var(--linha);padding-top:10px"><span>Descontado do repasse</span><b>−' + NB + brl(soma(tri)) + '</b></div></div>' : '') +
    '<div class="card">' + cab('Mãe Thuany', 'informativo · não entra no rateio', true) + listaSimples(mae, 'Nenhum lançamento em ' + MESES[p.ref.mes - 1].toLowerCase() + '.') + '</div>';
  return h;
}
/** Classificação em lote: o app sugere pela loja; a Thuany confirma ou troca e salva tudo de uma vez. */
function telaClassificarThuany(pt) {
  S.classSel = S.classSel || {};
  var opcoes = function (sel) { return '<option value="">— sem categoria —</option>' + pt.categoriasLista.map(function (c) { return '<option' + (c === sel ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join(''); };
  return '<div class="card">' + cab('Classificar gastos da Thuany', pt.aClassificar.length + ' itens dos últimos 12 meses · a sugestão vem pela loja') +
    '<span class="suave" style="font-size:12.5px">As categorias ficam guardadas no app; a planilha da Thuany não muda.</span>' +
    pt.aClassificar.map(function (it, i) {
      var k = it.aba + '|' + it.linha, sel = S.classSel[k] != null ? S.classSel[k] : it.sugestao;
      return '<div class="item"><div class="meio"><b>' + esc(it.descricao) + '</b><small>' + esc(it.aba) + ', linha ' + it.linha + ' · ' + brl(it.total) + (it.sugestao ? ' · sugerida' : '') + '</small></div>' +
        '<select data-c="classThuSel" data-v="' + esc(k) + '" style="max-width:48%">' + opcoes(sel) + '</select></div>';
    }).join('') +
    '<button class="botao" data-a="salvarClassThu">Salvar todas</button><button class="botao sec" data-a="fecharClassThu">Voltar</button></div>';
}

// ------------------------------------------------------------------ lançamentos

function carregarLanc() {
  var ref = S.ref;
  comCarga('Lendo os lançamentos…', api('lancamentos', { ano: ref.ano, mes: ref.mes })).then(function (r) { S.lanc = r; render(); });
}
function origemFiltro(i) { return { XP: 'XP', SAN: 'Santander', DEB: 'Débito', MAN: 'Manual', PIX: 'Manual', SANTRI: 'Manual', FIX: 'Manual', NU: 'Nubank' }[i.origem] || 'XP'; }
function telaLancamentos() {
  var h = topo('Lançamentos', nomeMes(S.ref), seletorMes('mesLanc', S.ref));
  if (!S.lanc && S.falhou.lanc) return h + telaFalhou('lanc');
  if (!S.lanc && !S.ocupado) { var rl = S.ref; carregarUmaVez('lanc', 'Lendo os lançamentos…', function () { return api('lancamentos', { ano: rl.ano, mes: rl.mes }); }, function (x) { S.lanc = x; }); return h + '<div class="carregando"><div class="roda"></div>Lendo os lançamentos…</div>'; }
  if (S.ocupado) return h + caixaCarga();
  var f = S.lancFiltro;
  h += caixaErro();
  h += '<div class="chips peq rolar">' + ['Todos', 'XP', 'Santander', 'Débito', 'Nubank', 'Manual'].map(function (o) {
    return '<button class="chip ' + (f.origem === o ? 'ativo' : '') + '" data-a="filtroOrigem" data-v="' + o + '">' + o + '</button>'; }).join('') + '</div>';
  h += '<div class="chips peq rolar">' + ['Todas', 'Família', 'Trindade', 'Thuany', 'Mãe Thuany'].map(function (o) {
    return '<button class="chip ' + (f.pessoa === o ? 'ativo' : '') + '" data-a="filtroPessoa" data-v="' + o + '">' + (o === 'Todas' ? 'Todas as pessoas' : o) + '</button>'; }).join('') + '</div>';
  if (f.grupo) h += '<div class="aviso">Mostrando só <b>' + esc(f.grupo) + '</b>. <a href="#" data-a="limparGrupo">Mostrar tudo</a></div>';
  var itens = S.lanc.itens.filter(function (i) {
    if (f.origem !== 'Todos' && origemFiltro(i) !== f.origem) return false;
    if (f.pessoa !== 'Todas' && i.pessoa !== f.pessoa) return false;
    if (f.grupo && grupoDaCategoria(i.categoria) !== f.grupo) return false;
    return true;
  });
  var aRev = S.lanc.aRevisar || [];
  if (aRev.length) h += '<div class="card a-revisar"><div class="cab"><h3>A revisar</h3><span class="suave">vieram do envio de outro mês · entram na revisão deste mês · ainda não somam</span></div>' +
    aRev.map(function (t) { return '<div class="item">' + seloItem(t) + '<div class="meio"><b>' + esc(t.descricao) + '</b><small>' + esc(String(t.data).slice(0, 5)) + ' · veio do envio de ' + esc(t.trazidoDe || '') + '</small></div><span class="valor">' + brl(t.valor) + '</span></div>'; }).join('') + '</div>';
  h += '<div class="linha-valor"><span>' + itens.length + ' lançamentos · toque para ver detalhes</span><b>' + brl(soma(itens)) + '</b></div>';
  h += '<button class="botao sec peq" style="align-self:flex-start" data-a="desfazer">↶ Desfazer último lançamento</button>';
  var blocos = {}, ordem = [];
  itens.forEach(function (i) {
    var dia = i.subitens && i.subitens.length > 1 ? 'Agrupados do mês' : (i.data || (i.subitens && i.subitens[0] && i.subitens[0].data) || 'Planilha da Thuany');
    var k = dia.length === 10 ? dia.slice(6) + dia.slice(3, 5) + dia.slice(0, 2) : (dia === 'Agrupados do mês' ? '99999999' : '00000000');
    if (!blocos[dia]) { blocos[dia] = { k: k, itens: [] }; ordem.push(dia); }
    blocos[dia].itens.push(i);
  });
  ordem.sort(function (a, b) { return blocos[b].k.localeCompare(blocos[a].k); });
  h += '<div class="card" style="gap:0">' + (ordem.length ? ordem.map(function (d) {
    return '<div class="dia">' + esc(d.length === 10 ? d.slice(0, 5) : d) + '</div>' + blocos[d].itens.map(itemLanc).join('');
  }).join('') : '<span class="suave">Nada com esses filtros.</span>') + '</div>';
  return h;
}
function semParcelaUnica(nome) { return String(nome || '').replace(/\s*\((1\s*)?de\s*1\)\s*$/i, ''); }   // "Multa (de 1)" -> "Multa"
function parcelaReal(p) { return p && p !== '-' && !/^(1\s*)?de\s*1$|^1\/1$|^01\/01$/i.test(String(p).trim()); }
function grupoDaCategoria(cat) {
  var g = S.painel && S.painel.grupos.filter(function (g) { return g.cats && g.cats.indexOf(cat) >= 0; })[0];
  if (g) return g.nome;
  var mapa = { 'MERCADO': 'Supermercado', 'AÇOUGUE': 'Supermercado', 'PADARIA': 'Supermercado', 'RESTAURANTE': 'Sair pra comer', 'COMER FORA': 'Sair pra comer',
    'CAFÉ DA TARDE': 'Sair pra comer', 'DESPESAS CASA': 'Casa', 'IFOOD': 'iFood', 'COMPRAS': 'Compras', 'LAZER': 'Lazer', 'VIAGENS': 'Viagens', 'PRESENTES/DOAÇÕES': 'Presentes' };
  if (mapa[cat]) return mapa[cat];
  var m = String(cat || '').match(/^(.+?)\s+-\s+/); var t = (m ? m[1] : String(cat || '')).toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}
function itemLanc(i) {
  var aberto = S.lancAberto === i.id, n = i.subitens && i.subitens.length > 1 ? i.subitens.length : 0;
  var h = '<div class="item-bloco"><div class="item clicavel" data-a="abrirLanc" data-v="' + esc(i.id) + '">' + seloItem(i) + '<div class="meio"><b>' + (n ? (aberto ? '▾ ' : '▸ ') : '') + esc(semParcelaUnica(i.descricao)) + '</b>' +
    '<small>' + (n ? n + ' itens · ' : '') + esc(rotuloCat(i.categoria) || 'sem categoria') + ' · ' + esc(i.pessoa) + (parcelaReal(i.parcela) ? ' · ' + esc(i.parcela) : '') + tagEvento(i) + '</small>';
  h += '</div><span class="valor">' + brl(i.valor) + '</span></div>';
  if (aberto) {
    var aba = i.destino === 'XP' ? 'ANO' + String(S.ref.ano).slice(2) : i.destino === 'PESSOAL' ? 'Pessoal Trindade' : 'Lançamentos' + String(S.ref.ano).slice(2);
    h += '<div class="detalhe"><div class="l"><span class="suave">Origem</span><span>' + esc({ XP: 'Fatura XP', SAN: 'Fatura Santander', DEB: 'Extrato (débito/Pix)', MAN: 'Lançamento manual', PIX: 'Pix (manual)',
      SANTRI: 'Santander do Trindade (manual)', FIX: 'Conta fixa', NU: 'Fatura Nubank' }[i.origem] || i.origem) + ' · ' + aba + ', linha ' + i.linha + '</span></div>' +
      (i.evento ? '<div class="l"><span class="suave">Evento</span><span>' + esc(i.evento) + '</span></div>' : '') +
      (i.original && i.original !== i.descricao ? '<div class="l"><span class="suave">Na fatura</span><span style="text-align:right;overflow-wrap:anywhere">' + esc(i.original) + '</span></div>' : '') +
      (i.subitens || []).map(function (s) { return '<div class="l"><span>' + esc(s.data ? String(s.data).slice(0, 5) + ' · ' : '') + esc(s.descricao) + '</span><span class="v">' + brl(s.valor) + '</span></div>'; }).join('') +
      '<div class="chips peq rolar" style="margin-top:4px"><button class="chip" data-a="editarLanc" data-v="categoria">Mudar categoria</button>' +
      (i.destino === 'THUANY' ? '<button class="chip" data-a="editarLanc" data-v="pessoa">Mudar de quem é</button>' : '') +
      '<button class="chip" data-a="eventoLanc">Evento</button>' +
      (i.destino !== 'THUANY' ? '<button class="chip" data-a="redefLanc">Mudar de quem é</button>' : '') +
      '<button class="chip" data-a="editarLanc" data-v="nome">Renomear</button></div></div>';
  }
  return h + '</div>';
}

function editarLanc(campo) {
  var i = S.lanc.itens.filter(function (x) { return x.id === S.lancAberto; })[0]; if (!i) return;
  var corpo = '';
  if (campo === 'categoria') corpo = '<label class="campo">Categoria<select id="f-val">' + (i.destino === 'PESSOAL' ? opcoesPessoais(i.categoria) : opcoesCategorias(i.categoria, i.destino === 'THUANY' ? '(sem categoria)' : null)) + '</select></label>';
  if (campo === 'evento') corpo = '<label class="campo">Evento<select id="f-val">' + opcoesEventos(i.evento) + '</select></label>';
  if (campo === 'pessoa') corpo = '<div class="chips rolar" id="f-pessoa">' + ['Família', 'Thuany', 'Mãe Thuany', 'Trindade'].map(function (p) { return '<button class="chip ' + (p === i.pessoa ? 'ativo' : '') + '" data-a="escolherChip" data-v="' + p + '">' + p + '</button>'; }).join('') + '</div>' +
    '<label class="campo">Categoria (só para Família)<select id="f-cat">' + opcoesCategorias(i.categoria, '(sem categoria)') + '</select></label>';
  if (campo === 'nome') corpo = '<label class="campo">Nome<input id="f-val" value="' + esc(i.descricao) + '"></label>';
  var aviso = i.destino === 'XP' ? '<span class="suave" style="font-size:12px">Na planilha da XP, nome e categoria ficam no dicionário (Val_Unicos): a mudança vale para todas as compras de “' + esc(i.chave) + '”.</span>' : '';
  if (campo === 'pessoa') aviso = '<span class="suave" style="font-size:12px">Trindade = gasto só dele que a Thuany pagou: ele devolve o valor inteiro (desconta do repasse).</span>';
  folha('<h3>' + { categoria: 'Mudar categoria', pessoa: 'Mudar de quem é', nome: 'Renomear', evento: 'Evento' }[campo] + '</h3>' + corpo + aviso +
    '<button class="botao" data-a="salvarEdicao" data-v="' + campo + '">Salvar</button><button class="botao sec" data-a="fecharFolha">Cancelar</button>');
}
function salvarEdicao(campo) {
  var i = S.lanc.itens.filter(function (x) { return x.id === S.lancAberto; })[0];
  var d = { destino: i.destino, ano: S.ref.ano, linha: i.linha, chave: i.chave };
  if (campo === 'categoria') d.categoria = document.getElementById('f-val').value;
  if (campo === 'evento') d.evento = document.getElementById('f-val').value;
  if (campo === 'nome') { if (i.destino === 'XP') d.nome = document.getElementById('f-val').value; else d.descricao = document.getElementById('f-val').value; }
  if (campo === 'pessoa') { var a = document.querySelector('#f-pessoa .ativo'); d.pessoa = a ? a.getAttribute('data-v') : i.pessoa; d.categoria = document.getElementById('f-cat').value; }
  fecharFolha();
  comCarga('Salvando…', api('editarLancamento', d)).then(function (r) { toast('Salvo · ' + r.alcance); S.lanc = null; render(); });
}

// ------------------------------------------------------------------ enviar

function telaEnviar() {
  var r = S.envioRef || S.ref, e = S.envio, debMes = somarMes(r, -1);
  var h = topo('Enviar', nomeMes(r), seletorMes('mesEnvio', r, [S.proximo]));
  if (!S.rascSit || !igual(S.rascSit.ref, r)) {
    if (S.falhou.enviar) return h + telaFalhou('enviar');
    if (!S.ocupado) carregarUmaVez('enviar', 'Conferindo o que já foi enviado…', function () { return api('situacaoRascunho', { ano: r.ano, mes: r.mes }); }, function (x) { x.ref = r; S.rascSit = x; });
    return h + '<div class="carregando"><div class="roda"></div>Conferindo o que já foi enviado…</div>';
  }
  if (S.ocupado) return h + caixaCarga();
  if (S.coleta && igual(S.coleta.ref, r)) return h + telaColeta();
  h += blocoEmail();
  if (S.compartilhados) { var cps = S.compartilhados; S.compartilhados = null; setTimeout(function () { soltarArquivos(cps); toast(cps.length + (cps.length > 1 ? ' arquivos recebidos' : ' arquivo recebido') + ' pelo Compartilhar.'); }, 0); }
  h += caixaErro();
  if (temMouse()) h += '<div class="suave dica-arrastar">Dica: arraste os arquivos para cá ou cole um print (Ctrl+V).</div>';
  var sit = S.rascSit.fontes, lanc = S.rascSit.lancadosApp || {};
  h += '<div style="font-size:13px" class="suave">Mês de referência <b style="color:var(--texto)">' + MESES[r.mes - 1].toLowerCase() + '/' + r.ano + '</b>: faturas que vencem em ' + MESES[r.mes - 1].toLowerCase() +
    ' e débitos feitos em <b style="color:var(--texto)">' + MESES[debMes.mes - 1].toLowerCase() + '</b>. Cada arquivo é lido uma vez e fica salvo; a revisão continua de onde parou.</div>';
  var NOMES = { XP: 'XP', SAN: 'Santander', DEB: 'Débitos', NU: 'Nubank' };
  var est = {};
  ['XP', 'SAN', 'DEB', 'NU'].forEach(function (f) { est[f] = estadoFonte(f, sit[f], lanc[f], (S.rascSit.progresso || {})[f]); });
  h += resumoEnvio(est, NOMES);
  // id = campo do envio; fonte = XP/SAN/DEB/NU
  var caixa = function (id, fonte, cor, corT, ico, tit, sub, escolhido, aceita, multi) {
    var st = est[fonte], lido = sit[fonte];
    var input = function (dv, extra) { return '<input type="file" class="oculto" data-c="arquivo" data-v="' + dv + '" accept="' + aceita + '"' + (multi ? ' multiple' : '') + (extra || '') + '>'; };
    var feito = st.fase !== 'enviar' && !escolhido;
    var PILULA = { enviar: ['cinza', 'Falta enviar'], revisar: ['amarela', 'Falta revisar'], lancar: ['azul', 'Falta lançar'], concluido: ['verde', 'Concluído'] };
    var pil = escolhido ? ['azul', 'Pronto para ler'] : PILULA[st.fase];
    var lendoEmail = !lido && ((S.rascSit.email || {}).lendo || []).some(function (l) { return l.fonte === fonte; });
    if (lendoEmail && !escolhido) pil = ['azul', 'Lendo do e-mail…'];
    var abre = (feito ? '<div class="envio lido fase-' + st.fase + '"' : '<label class="envio"') + ' data-fonte="' + fonte + '"';
    var fecha = feito ? '</div>' : '</label>';
    var hBox = abre + ' style="--cor:' + cor + ';--corTexto:' + corT + '"><span class="ico">' + iconeArquivo(id === 'prints' ? 'foto' : 'doc') + '<small>' + ico + '</small>' +
      (feito && st.fase === 'concluido' ? '<i class="ok-ico">✓</i>' : '') + '</span>' +
      '<span class="meio"><span class="tit-envio"><b>' + tit + '</b><span class="pilula ' + pil[0] + '">' + pil[1] + '</span></span><small>' + sub + '</small>';
    if (escolhido) hBox += '<span class="arq">' + esc(escolhido) + '</span><small style="color:var(--marca);font-weight:600">' + (lido ? 'vai substituir a leitura salva' : 'pronto para ler') + '</small>';
    else if (!feito) hBox += '<small style="color:var(--marca);font-weight:600">Toque para escolher' + (temMouse() ? ' ou arraste aqui' : '') + '</small>';
    else hBox += (lido && lido.porEmail ? '<small class="por-email">Lido automaticamente do e-mail ' + esc(quandoCurto(lido.quando)) + (st.fase === 'revisar' ? ' · aguardando revisão' : '') + '</small>' : '') + etapasFonte(st, fonte, NOMES);
    if (feito) {
      hBox += '<span class="acoes-envio">' +
        (st.fase === 'revisar' && lido ? '<button class="botao peq" data-a="abrirRevisao">Revisar' + (st.faltam ? ' estes ' + st.faltam : '') + '</button>' : '') +
        '<label class="botao sec peq">Enviar de novo' + input(id, ' data-denovo="1"') + '</label>' +
        (fonte === 'DEB' && lido ? '<label class="botao sec peq">+ Mais fotos' + input('maisPrints') + '</label>' : '') + '</span>';
    }
    hBox += '</span>' + (escolhido ? '<button class="ajuste x" data-a="limparArq" data-v="' + id + '" aria-label="Tirar arquivo">×</button>' : '') + (feito ? '' : input(id)) + fecha;
    return hBox;
  };
  h += caixa('csv', 'XP', '#FBC105', '#000000', 'XP', 'Fatura XP · família', 'CSV exportado do app XP', e.csv && e.csv.nome, '.csv,text/csv');
  h += caixa('pdf', 'SAN', '#B90020', '#FFFFFF', 'SAN', 'Fatura Santander · Thuany', 'PDF da fatura', e.pdf && e.pdf.nome, 'application/pdf');
  h += linkColeta('SAN');
  h += caixa('prints', 'DEB', '#E8590C', '#FFFFFF', 'DÉB', 'Débitos e Pix · Thuany', 'Prints do extrato · ' + MESES[debMes.mes - 1].toLowerCase(), e.prints.length ? e.prints.length + (e.prints.length > 1 ? ' prints' : ' print') : '', 'image/*', true);
  if (e.maisPrints.length) h += '<div class="aviso">+ ' + e.maisPrints.length + (e.maisPrints.length > 1 ? ' prints novos' : ' print novo') + ' para juntar aos já lidos. <a href="#" data-a="limparArq" data-v="maisPrints">tirar</a></div>';
  h += linkColeta('DEB');
  h += caixa('nu', 'NU', '#693BAA', '#FFFFFF', 'NU', 'Fatura Nubank · Trindade', 'CSV exportado do app Nubank · pessoal', e.nu && e.nu.nome, '.csv,text/csv');
  h += cartaoFixos(r);
  var escolhidos = (e.csv ? 1 : 0) + (e.pdf ? 1 : 0) + (e.prints.length ? 1 : 0) + (e.nu ? 1 : 0) + (e.maisPrints.length ? 1 : 0);
  if (escolhidos) h += '<button class="botao" data-a="lerFontes">Ler ' + (escolhidos > 1 ? 'os ' + escolhidos + ' arquivos' : 'o arquivo') + '</button>';
  var fontes = ['XP', 'SAN', 'DEB', 'NU'];
  var aRev = fontes.filter(function (f) { return est[f].fase === 'revisar'; }), aLanc = fontes.filter(function (f) { return est[f].fase === 'lancar'; });
  var soma = function (l, c) { return l.reduce(function (t, f) { return t + (est[f][c] || 0); }, 0); };
  var sec = escolhidos ? ' sec' : '';
  if (aRev.length) h += '<button class="botao' + sec + '" data-a="abrirRevisao">Continuar revisão' + (soma(aRev, 'faltam') ? ' · faltam ' + soma(aRev, 'faltam') : '') + ' (' + aRev.map(function (f) { return NOMES[f]; }).join(', ') + ')</button>';
  else if (aLanc.length) h += '<button class="botao' + sec + '" data-a="lancarDaTela">Lançar · ' + soma(aLanc, 'prontos') + ' itens prontos (' + aLanc.map(function (f) { return NOMES[f]; }).join(', ') + ')</button>';
  else if (fontes.some(function (f) { return sit[f]; })) h += '<button class="botao sec" data-a="abrirRevisao">Ver a revisão</button>';
  if (S.rascSit.salvoEm && fontes.some(function (f) { return sit[f]; })) h += '<span class="suave" style="font-size:12px;text-align:center">Rascunho salvo ' + esc(quandoCurto(S.rascSit.salvoEm)) + '</span>';
  h += '<div class="card" style="gap:0"><div class="item clicavel" data-a="aba" data-v="manual"><div class="meio"><b>Lançamento manual</b><small>Dinheiro, Pix, Santander</small></div><span class="suave">›</span></div></div>';
  return h;
}
// ------------------------------------------------------------------ etapas de cada fonte na tela Enviar: lido → revisão → lançado

/** fase: enviar | revisar | lancar | concluido. pr = andamento salvo { total, lancados, pendentes } (só existe depois de abrir a revisão). */
function estadoFonte(f, lido, la, pr) {
  var st = { lido: lido, la: la, pr: pr, nLanc: la ? (la.n || 0) : 0, quandoLanc: la && la.quando };
  if (!lido && !la) st.fase = 'enviar';
  else if (!lido) st.fase = 'concluido';
  else if (!pr) { st.fase = 'revisar'; st.faltam = lido.aRevisar || 0; }
  else if (pr.total === 0) st.fase = 'concluido';
  else if (pr.pendentes == null ? pr.lancados < pr.total : pr.pendentes > 0) { st.fase = 'revisar'; st.faltam = pr.pendentes == null ? pr.total - pr.lancados : pr.pendentes; }
  else if (pr.lancados < pr.total) { st.fase = 'lancar'; st.prontos = pr.total - pr.lancados; }
  else st.fase = 'concluido';
  return st;
}
function etapasFonte(st, fonte) {
  var l = st.lido, pr = st.pr, h = '<span class="etapas">';
  var caixa = function (cl, tit, txt, extra) { return '<span class="etapa ' + cl + '"><b>' + tit + '</b>' + (txt ? '<span>' + txt + '</span>' : '') + (extra || '') + '</span>'; };
  // 1) lido
  if (l) h += caixa('ok', '✓ Lido', esc(quandoCurto(l.quando).replace(/^em /, '')) + ' · ' + esc(String(l.resumo || '').replace(/\s*·\s*\d+ a revisar/, '').replace(/\s*·\s*✓ soma confere/, '')));
  else h += caixa('ok', '✓ Lido', 'rascunho já concluído');
  // 2) revisão
  var ign = l && l.ignorados ? '<span>' + l.ignorados + (l.ignorados > 1 ? ' ignorados' : ' ignorado') + '<i class="so-pc"> (entradas, pagamentos, aplicação)</i></span>' : '';
  if (!l) h += caixa('ok', '✓ Revisado', '');
  else if (!pr) h += caixa('pe', 'Revisão', (l.aRevisar != null ? l.aRevisar + ' a revisar · ' : '') + 'ainda não aberta', ign);
  else if (pr.total === 0) h += caixa('ok', '✓ Revisado', 'nada para lançar', ign);
  else {
    var feitos = pr.pendentes == null ? pr.lancados : pr.total - pr.pendentes;
    if (feitos >= pr.total) h += caixa('ok', '✓ Revisado', pr.total + ' de ' + pr.total, ign);
    else h += caixa('pe', 'Revisão ' + feitos + ' de ' + pr.total, '', '<span class="barra-et"><i style="width:' + Math.round(100 * feitos / pr.total) + '%"></i></span>' + ign);
  }
  // 3) lançado
  if (st.fase === 'concluido') h += caixa('ok', '✓ Lançado', (st.nLanc ? st.nLanc + (st.nLanc > 1 ? ' itens' : ' item') : (pr ? pr.lancados + ' itens' : '')) + (st.quandoLanc ? ' · ' + esc(quandoCurto(st.quandoLanc).replace(/^em /, '')) : ''));
  else if (st.fase === 'lancar') h += caixa('az', 'Lançar', st.prontos + (st.prontos > 1 ? ' itens prontos' : ' item pronto') + (pr.lancados ? ' · ' + pr.lancados + ' já lançados' : ''), '<button class="botao peq" data-a="lancarDaTela">Lançar</button>');
  else h += caixa('', 'Lançado', pr && pr.lancados ? pr.lancados + ' de ' + pr.total : 'ainda não');
  return h + '</span>';
}
function resumoEnvio(est, NOMES) {
  var fs = ['XP', 'SAN', 'DEB', 'NU'];
  var lidas = fs.filter(function (f) { return est[f].fase !== 'enviar'; }), concl = fs.filter(function (f) { return est[f].fase === 'concluido'; });
  if (!lidas.length) return '';
  var faltaEnviar = fs.filter(function (f) { return est[f].fase === 'enviar'; });
  var rev = fs.filter(function (f) { return est[f].fase === 'revisar'; }), lan = fs.filter(function (f) { return est[f].fase === 'lancar'; });
  var nRev = rev.reduce(function (t, f) { return t + (est[f].faltam || 0); }, 0), nLan = lan.reduce(function (t, f) { return t + (est[f].prontos || 0); }, 0);
  var pil = rev.length ? ['amarela', 'Falta revisar' + (nRev ? ' ' + nRev + (nRev > 1 ? ' itens' : ' item') : '')] : lan.length ? ['azul', 'Falta lançar ' + nLan + (nLan > 1 ? ' itens' : ' item')]
    : faltaEnviar.length ? ['cinza', 'Falta enviar'] : ['verde', 'Mês concluído'];
  var partes = [lidas.length + ' de 4 fontes lidas', concl.length + (concl.length === 1 ? ' já lançada' : ' já lançadas')];
  if (faltaEnviar.length) partes.push(faltaEnviar.map(function (f) { return NOMES[f]; }).join(', ') + ' ainda não ' + (faltaEnviar.length > 1 ? 'enviados' : 'enviado'));
  return '<div class="resumo-envio pil-' + pil[0] + '"><span class="tit-envio"><b>Resumo de ' + MESES[(S.envioRef || S.ref).mes - 1].toLowerCase() + '</b><span class="pilula ' + pil[0] + '">' + pil[1] + '</span></span><small>' + partes.join(' · ') + '</small></div>';
}
/** "Lançar" na tela Enviar: abre a revisão (com as escolhas salvas), confere e grava. */
function lancarDaTela() {
  abrirRevisao().then(function () {
    if (!S.rev) return;
    var pend = pendenciasRev();
    if (pend) { toast(pend + (pend > 1 ? ' itens ainda precisam' : ' item ainda precisa') + ' de escolha. Confira na revisão.'); return; }
    var n = 0; [].concat(S.rev.xp ? S.rev.xp.itens : [], S.rev.thuany ? S.rev.thuany.itens : [], S.rev.nu ? S.rev.nu.itens : []).forEach(function (i) { if (i.decisao === 'lancar') n++; });
    if (!n) { toast('Nada pronto para lançar.'); return; }
    if (confirm('Lançar ' + n + (n > 1 ? ' itens' : ' item') + ' nas planilhas agora?')) lancarRev(false);
  });
}
/** Andamento por fonte calculado na revisão: vai junto com as escolhas para a tela Enviar mostrar "Revisão x de y". */
function progressoRev() {
  var r = S.rev, prog = {};
  var conta = function (i, pend) {
    var f = String(i.chave || '').split('|')[0]; if (!/^(XP|SAN|DEB|NU)$/.test(f)) return;
    prog[f] = prog[f] || { total: 0, lancados: 0, pendentes: 0 };
    if (i.lancado) { prog[f].total++; prog[f].lancados++; }
    else if (i.decisao !== 'remover') { prog[f].total++; if (pend(i)) prog[f].pendentes++; }
  };
  if (r.xp) r.xp.itens.forEach(function (i) { conta(i, xpPendente); });
  if (r.thuany) r.thuany.itens.forEach(function (i) { conta(i, thPendente); });
  if (r.nu) r.nu.itens.forEach(function (i) { conta(i, nuPendente); });
  (r.lancados || []).forEach(function (i) { conta(i, function () { return false; }); });
  return prog;
}
function quandoCurto(iso) {
  if (!iso) return ''; var d = new Date(iso); if (isNaN(d)) return String(iso);
  return 'em ' + String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + ' às ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}

function iconeArquivo(tipo) {   // documento (CSV/PDF) ou foto (prints), como no layout aprovado
  var d = tipo === 'foto' ? '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="M21 15l-5-5L5 21"/>'
    : '<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5"/>';
  return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
}
function lerArquivoTexto(f) {
  return new Promise(function (ok, falha) {
    var r = new FileReader();
    r.onload = function () {
      var t = r.result;
      if (t.indexOf('�') >= 0) { var r2 = new FileReader(); r2.onload = function () { ok(r2.result); }; r2.onerror = falha; r2.readAsText(f, 'windows-1252'); }
      else ok(t);
    };
    r.onerror = falha; r.readAsText(f, 'utf-8');
  });
}
function lerBase64(f) {
  return new Promise(function (ok, falha) { var r = new FileReader(); r.onload = function () { ok(String(r.result).split(',')[1]); }; r.onerror = falha; r.readAsDataURL(f); });
}
function reduzirImagem(f) {   // prints grandes viram JPEG de até 1600 px (lê melhor e sobe mais rápido)
  return new Promise(function (ok) {
    var url = URL.createObjectURL(f), img = new Image();
    img.onload = function () {
      var lado = Math.max(img.width, img.height), k = Math.min(1, 1600 / lado);
      var c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      ok({ base64: c.toDataURL('image/jpeg', 0.85).split(',')[1], mime: 'image/jpeg', nome: f.name });
    };
    img.onerror = function () { lerBase64(f).then(function (b) { ok({ base64: b, mime: f.type || 'image/jpeg', nome: f.name }); }); };
    img.src = url;
  });
}
function aoEscolherArquivo(el) {
  var tipo = el.getAttribute('data-v'), arqs = Array.prototype.slice.call(el.files || []);
  if (!arqs.length) return;
  receberArquivos(tipo, arqs, !!el.getAttribute('data-denovo'), el);
}
var AVISO_DENOVO = 'Este arquivo já foi enviado neste mês. Enviar de novo substitui só a leitura dele: as escolhas dos itens que continuarem iguais são mantidas e o que já foi lançado continua nas planilhas. Continuar?';
function receberArquivos(tipo, arqs, denovo, el) {
  if (denovo && !confirm(AVISO_DENOVO)) { if (el) el.value = ''; return; }
  if (tipo === 'csv' || tipo === 'nu') {
    var f = arqs[0];
    lerArquivoTexto(f).then(function (t) {
      var linhas = t.split(/\r?\n/).filter(function (l) { return l.trim(); }).length - 1;
      S.envio[tipo] = { nome: f.name, texto: t, info: linhas + ' linhas' };   // o mês NÃO muda sozinho: se o arquivo for de outro mês, o app pergunta ao ler
      render();
    });
  } else if (tipo === 'pdf') {
    var p = arqs[0];
    lerBase64(p).then(function (b) { S.envio.pdf = { nome: p.name, base64: b, info: Math.round(p.size / 1024) + ' KB' }; render(); });
  } else if (tipo === 'maisPrints') {
    Promise.all(arqs.map(reduzirImagem)).then(function (imgs) { S.envio.maisPrints = S.envio.maisPrints.concat(imgs); render(); });
  } else {
    Promise.all(arqs.map(reduzirImagem)).then(function (imgs) { S.envio.prints = S.envio.prints.concat(imgs); render(); });
  }
}

// ------------------------------------------------------------------ arrastar e soltar / colar print

function temMouse() { return !!(window.matchMedia && matchMedia('(pointer: fine)').matches); }
function ehCSVNubank(t) { var c = String(t).replace(/^﻿/, '').split(/\r?\n/)[0].toLowerCase(); return /\btitle\b/.test(c) && /\bamount\b/.test(c); }
/** Arquivos soltos na tela Enviar: no cartão vão para ele; fora, o app descobre pelo tipo (PDF = Santander, imagem = prints, CSV = XP ou Nubank). */
/** Arquivos que chegaram pelo "Compartilhar" do Android (guardados pelo sw.js). Vão para a tela Enviar como se fossem arrastados. */
function pegarCompartilhados() {
  if (!/compartilhado=1/.test(location.search) || !window.caches) return;
  try { history.replaceState(null, '', location.pathname); } catch (e) { }
  caches.open('orc-compartilhados').then(function (cx) {
    return cx.keys().then(function (ks) {
      return Promise.all(ks.map(function (k) {
        return cx.match(k).then(function (r) { return r.blob().then(function (b) {
          cx.delete(k);
          return new File([b], decodeURIComponent(r.headers.get('X-Nome') || 'arquivo'), { type: r.headers.get('Content-Type') || b.type });
        }); });
      }));
    });
  }).then(function (arqs) {
    if (!arqs.length) { toast('Não chegou nenhum arquivo. Tente compartilhar de novo.'); return; }
    S.compartilhados = arqs; S.aba = 'enviar'; render();
  }).catch(function () { toast('Não consegui pegar o arquivo compartilhado.'); });
}
function soltarArquivos(arqs, fonteAlvo) {
  if (!arqs.length || S.aba !== 'enviar' || S.ocupado || S.coleta || !S.rascSit) return;
  var sit = S.rascSit.fontes || {};
  var pdfs = arqs.filter(function (f) { return /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name); });
  var imgs = arqs.filter(function (f) { return /^image\//i.test(f.type); });
  var csvs = arqs.filter(function (f) { return /csv/i.test(f.type) || /\.csv$/i.test(f.name); });
  var errado = function (o) { toast('Esse cartão recebe ' + o + '.'); };
  if (fonteAlvo === 'SAN' && !pdfs.length) return errado('o PDF da fatura');
  if (fonteAlvo === 'DEB' && !imgs.length) return errado('prints (imagens)');
  if ((fonteAlvo === 'XP' || fonteAlvo === 'NU') && !csvs.length) return errado('o arquivo CSV');
  var usados = 0;
  if (pdfs.length && (!fonteAlvo || fonteAlvo === 'SAN')) { usados++; receberArquivos('pdf', [pdfs[0]], !!sit.SAN); }
  if (imgs.length && (!fonteAlvo || fonteAlvo === 'DEB')) { usados++; receberArquivos(sit.DEB ? 'maisPrints' : 'prints', imgs, false); if (sit.DEB) toast(imgs.length + ' print(s) para juntar aos já lidos.'); }
  if (csvs.length && (!fonteAlvo || fonteAlvo === 'XP' || fonteAlvo === 'NU')) {
    usados++;
    csvs.forEach(function (f) {
      lerArquivoTexto(f).then(function (t) {
        var fonte = fonteAlvo || (ehCSVNubank(t) ? 'NU' : 'XP');
        if (fonteAlvo && (fonte === 'NU') !== ehCSVNubank(t)) toast('Esse CSV parece ' + (ehCSVNubank(t) ? 'do Nubank' : 'da XP') + '. Confira antes de ler.');
        receberArquivos(fonte === 'NU' ? 'nu' : 'csv', [f], !!sit[fonte]);
      });
    });
  }
  if (!usados) toast('Não reconheci o arquivo. Envie o CSV (XP ou Nubank), o PDF do Santander ou os prints.');
}
(function () {
  var alvoAtual = null;
  var marcar = function (el) { if (alvoAtual === el) return; if (alvoAtual) alvoAtual.classList.remove('soltar-aqui'); alvoAtual = el; if (el) el.classList.add('soltar-aqui'); };
  var temArquivo = function (ev) { return ev.dataTransfer && Array.prototype.indexOf.call(ev.dataTransfer.types || [], 'Files') >= 0; };
  document.addEventListener('dragover', function (ev) {
    if (!temArquivo(ev) || S.aba !== 'enviar') return;
    ev.preventDefault(); ev.dataTransfer.dropEffect = 'copy';
    document.body.classList.add('arrastando'); marcar(ev.target.closest && ev.target.closest('[data-fonte]'));
  });
  document.addEventListener('dragleave', function (ev) { if (!ev.relatedTarget) { document.body.classList.remove('arrastando'); marcar(null); } });
  document.addEventListener('drop', function (ev) {
    if (!temArquivo(ev)) return;
    ev.preventDefault(); document.body.classList.remove('arrastando');
    var card = ev.target.closest && ev.target.closest('[data-fonte]'); marcar(null);
    soltarArquivos(Array.prototype.slice.call(ev.dataTransfer.files || []), card ? card.getAttribute('data-fonte') : null);
  });
  document.addEventListener('paste', function (ev) {   // print copiado (Win+Shift+S) colado direto na tela Enviar
    if (S.aba !== 'enviar' || S.coleta || !ev.clipboardData) return;
    var arqs = Array.prototype.slice.call(ev.clipboardData.files || []);
    if (!arqs.length) return;
    ev.preventDefault();
    soltarArquivos(arqs.map(function (f, i) { return f.name && f.name !== 'image.png' ? f : new File([f], 'print colado ' + new Date().toLocaleTimeString('pt-BR').replace(/:/g, 'h').slice(0, 5) + (arqs.length > 1 ? ' ' + (i + 1) : '') + '.png', { type: f.type }); }), null);
  });
})();

// ------------------------------------------------------------------ coleta manual (outra IA lê; o app confere igual à leitura automática)

function linkColeta(fonte) {
  return '<a href="#" class="link-coleta" data-a="abrirColeta" data-v="' + fonte + '">Leitor travou? <b>Coleta manual</b> ›</a>';
}
function promptColeta(fonte, ref) {
  if (fonte === 'SAN') return 'Extraia os dados desta fatura de cartão de crédito Santander e responda SOMENTE com um bloco de código JSON, sem nenhum texto antes ou depois, neste formato:\n' +
    '{"vencimento":"dd/mm/aaaa","totalAPagar":0.00,"totalDespesasBrasil":0.00,"lancamentos":[{"cartaoFinal":"1234","secao":"DESPESAS","data":"dd/mm","descricao":"","parcela":"","valor":0.00}]}\n' +
    'Regras:\n- Liste TODOS os lançamentos do "Detalhamento da Fatura", de todos os cartões (inclusive adicionais) e de todas as páginas, na ordem em que aparecem, sem pular nenhum e sem inventar.\n' +
    '- cartaoFinal: os 4 últimos dígitos do cartão do bloco.\n- secao: PAGAMENTOS_E_CREDITOS, PARCELAMENTOS ou DESPESAS.\n- descricao: exatamente como está escrita.\n' +
    '- parcela: no formato 03/10 quando houver; vazia quando não houver.\n- valor: número com ponto decimal; negativo para pagamentos e créditos.\n' +
    '- Ignore as linhas "VALOR TOTAL".\n- totalDespesasBrasil: o valor da linha "(+) Total Despesas/Débitos no Brasil" do Resumo da Fatura.\n' +
    '- Se a resposta ficar longa demais, pare num item inteiro e eu peço a continuação.';
  var deb = somarMes(ref, -1), nm = MESES[deb.mes - 1].toLowerCase(), mm = String(deb.mes).padStart(2, '0');
  return 'Estas imagens são prints do extrato da conta corrente de um banco brasileiro, com movimentos de ' + nm + ' de ' + deb.ano + '. Responda SOMENTE com um bloco de código JSON, sem nenhum texto antes ou depois, neste formato:\n' +
    '{"movimentos":[{"imagem":1,"data":"dd/mm","tipo":"","descricao":"","valor":0.00,"entrada":false}]}\n' +
    'Regras:\n- Liste TODOS os movimentos de todas as imagens, na ordem, sem pular e sem inventar.\n- imagem: o número do print (1, 2, 3…) na ordem em que anexei.\n' +
    '- data: a do cabeçalho do grupo onde o movimento está ("Terça, 10 de ' + nm + '" vira 10/' + mm + '; "Hoje" vira HOJE).\n' +
    '- tipo: a linha de cima (ex.: Pix enviado, Debito visa electron brasil).\n- descricao: a linha de baixo (favorecido ou estabelecimento), exatamente como escrita.\n' +
    '- valor: número sem sinal, com ponto decimal.\n- entrada: true só quando o valor NÃO tem "-"; false quando tem.\n- Ignore o saldo do topo da tela.\n' +
    '- Se o mesmo movimento aparecer em dois prints (emenda), liste nos dois: eu tiro a repetição.';
}
function abrirColeta(fonte) {
  var r = S.envioRef || S.ref, sit = (S.rascSit && S.rascSit.fontes) || {};
  if (sit[fonte] && !confirm(AVISO_DENOVO)) return;
  S.coleta = { ref: r, fonte: fonte, textos: [], problema: null, rascunho: '' }; S.erro = null;
  render(); window.scrollTo(0, 0);
}
function telaColeta() {
  var c = S.coleta, nome = c.fonte === 'SAN' ? 'Fatura Santander' : 'Débitos e Pix (prints)';
  var anexo = c.fonte === 'SAN' ? 'o PDF da fatura' : 'os prints do extrato, na ordem';
  var h = '<div class="card coleta"><h3 style="margin:0">Coleta manual · ' + nome + '</h3>' +
    '<span class="suave" style="font-size:13px;line-height:1.5">Outra IA lê o documento e você cola a resposta aqui. O app confere do mesmo jeito que a leitura automática (soma, emenda dos prints, mês).</span>';
  h += '<div class="passo"><span><b>1.</b> Copie o pedido</span><button class="botao peq" data-a="copiarColeta" data-v="prompt">Copiar pedido</button>' +
    '<details><summary class="suave">ver o pedido</summary><pre id="txt-prompt">' + esc(promptColeta(c.fonte, c.ref)) + '</pre></details></div>';
  h += '<div class="passo"><span><b>2.</b> Abra o Gemini ou o ChatGPT, anexe ' + anexo + ', cole o pedido e envie.</span></div>';
  if (c.problema) {
    var p = c.problema;
    h += '<div class="problema-coleta"><b>⚠ ' + esc(p.titulo) + '</b><span>' + esc(p.explicacao) + '</span>' +
      '<pre id="txt-correcao">' + esc(p.correcao) + '</pre><button class="botao sec peq" data-a="copiarColeta" data-v="correcao">Copiar correção</button>' +
      (p.podeSeguir ? '<button class="botao sec peq" data-a="conferirColeta" data-v="aceitar">Seguir assim mesmo</button>' : '') + '</div>';
  }
  var guardados = c.problema && c.problema.parcial ? c.problema.itensGuardados : 0;
  h += '<div class="passo"><span><b>3.</b> ' + (guardados ? 'Cole aqui <b>só a continuação</b> (' + (guardados === 1 ? '1 item da primeira parte já está guardado' : guardados + ' itens da primeira parte já estão guardados') + ')' : c.problema ? 'Cole aqui a nova resposta da IA' : 'Copie a resposta da IA e cole aqui') + '</span>' +
    '<textarea id="txt-coleta" rows="8" placeholder="Cole aqui o bloco que começa com {">' + esc(c.rascunho || '') + '</textarea></div>';
  h += caixaErro();
  h += '<button class="botao" data-a="conferirColeta">Conferir</button>' +
    (c.textos.length ? '<button class="botao sec" data-a="recomecarColeta">Recomeçar do zero</button>' : '') +
    '<button class="botao sec" data-a="fecharColeta">Cancelar</button></div>';
  return h;
}
function copiarTexto(t) {
  var feito = function () { toast('Copiado. Agora cole na IA.'); };
  if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(t).then(feito, function () { copiarAntigo(t); feito(); });
  copiarAntigo(t); feito();
}
function copiarAntigo(t) { var a = document.createElement('textarea'); a.value = t; a.style.position = 'fixed'; a.style.opacity = '0'; document.body.appendChild(a); a.select(); try { document.execCommand('copy'); } catch (e) { } a.remove(); }
function conferirColeta(aceitar) {
  var c = S.coleta, caixa = document.getElementById('txt-coleta'), novo = caixa ? caixa.value.trim() : '';
  var textos;
  if (aceitar) textos = c.ultimos || [];                                  // mesma resposta, agora aceitando o aviso
  else {
    if (!novo) { toast('Cole a resposta da IA na caixa.'); return; }
    textos = (c.problema && c.problema.parcial ? c.textos : []).concat([novo]);   // continuação só depois de resposta cortada
  }
  c.rascunho = novo;
  comCarga('Conferindo a resposta…', api('lerFonte', { ano: c.ref.ano, mes: c.ref.mes, fonte: c.fonte, manual: textos, aceitar: !!aceitar })).then(function (x) {
    if (x.manual) {
      c.problema = x.manual; c.ultimos = textos;
      c.textos = x.manual.parcial ? textos : [];
      c.rascunho = '';
      render(); window.scrollTo(0, 0); return;
    }
    S.coleta = null;
    if (x.pendente) { render(); return perguntarMes(x.pendente).then(function () { S.rascSit = null; render(); }); }
    x.ref = c.ref; S.rascSit = x; toast('Coleta salva. Agora é só revisar.'); render();
  }, function () { render(); });
}

// Lê cada fonte escolhida (uma chamada por fonte; a leitura fica salva no rascunho do mês).
// Se o arquivo parecer de outro mês, o servidor não salva e o app pergunta: lançar no mês do arquivo, manter ou cancelar.
function lerFontes() {
  var r = S.envioRef, e = S.envio, passos = Promise.resolve(), salvos = 0;
  var ler = function (fonte, msg, dados) {
    passos = passos.then(function () {
      return comCarga(msg, api('lerFonte', Object.assign({ ano: r.ano, mes: r.mes, fonte: fonte }, dados))).then(function (x) {
        if (x.pendente) { render(); return perguntarMes(x.pendente); }
        x.ref = r; S.rascSit = x; salvos++;
      });
    });
  };
  if (e.csv) ler('XP', 'Lendo o CSV da XP…', { csv: e.csv.texto, nome: e.csv.nome });
  if (e.nu) ler('NU', 'Lendo o CSV do Nubank…', { csv: e.nu.texto, nome: e.nu.nome });
  if (e.pdf) ler('SAN', 'Lendo a fatura do Santander… (pode levar até 1 minuto)', { base64: e.pdf.base64, nome: e.pdf.nome });
  if (e.prints.length) ler('DEB', 'Lendo ' + e.prints.length + ' print(s) do extrato…', { imagens: e.prints, nome: e.prints.length + ' prints' });
  if (e.maisPrints.length) ler('DEB', 'Lendo ' + e.maisPrints.length + ' print(s) novo(s) e juntando com os anteriores…', { imagens: e.maisPrints, modo: 'adicionar' });
  passos.then(function () {
    S.envio = envioVazio(); S.rascSit = null;
    if (salvos) toast('Leitura salva. Agora é só revisar.');
    render();
  }, function () { render(); });
}
function perguntarMes(p) {
  return new Promise(function (ok) {
    var nomeR = MESES[p.ref.mes - 1].toLowerCase() + '/' + p.ref.ano, nomeD = MESES[p.detectado.mes - 1].toLowerCase() + '/' + p.detectado.ano;
    var fonte = { XP: 'Fatura XP', SAN: 'Fatura Santander', DEB: 'Prints do extrato', NU: 'Fatura Nubank' }[p.fonte];
    folha('<h3>Mês diferente?</h3><span style="font-size:14px;line-height:1.5">O arquivo <b>' + esc(p.arquivo || fonte) + '</b> foi lido e parece ser de <b>' + nomeD + '</b>: ' +
      p.motivos.map(esc).join('; ') + '. Você está enviando para <b>' + nomeR + '</b>.</span>' +
      '<button class="botao" id="pm-trocar">Salvar em ' + nomeD + '</button><button class="botao sec" id="pm-manter">Manter em ' + nomeR + '</button><button class="botao sec" id="pm-cancelar">Cancelar este arquivo</button>');
    var fim = function (dados, msg) {
      fecharFolha();
      comCarga(msg, api('confirmarLeitura', Object.assign({ id: p.id }, dados))).then(function (x) {
        if (!dados.cancelar) { if (dados.ano === p.detectado.ano && dados.mes === p.detectado.mes && !igual(p.detectado, p.ref)) toast('Salvo em ' + nomeD + '. Troque o mês no topo para ver.'); }
        ok();
      }, function () { ok(); });
    };
    document.getElementById('pm-trocar').onclick = function () { fim({ ano: p.detectado.ano, mes: p.detectado.mes }, 'Salvando em ' + nomeD + '…'); };
    document.getElementById('pm-manter').onclick = function () { fim({ ano: p.ref.ano, mes: p.ref.mes }, 'Salvando em ' + nomeR + '…'); };
    document.getElementById('pm-cancelar').onclick = function () { fim({ cancelar: true }, 'Cancelando…'); };
  });
}

function abrirRevisao(manterPosicao) {
  var r = S.envioRef, y = window.scrollY;
  return comCarga('Montando a revisão…', api('abrirRevisao', { ano: r.ano, mes: r.mes })).then(function (rev) {
    if (rev.categorias) S.categorias = rev.categorias;
    rev.mostrarProntos = false; rev.lancados = [];
    var separar = function (lista) {
      return lista.filter(function (i) {
        if (i.decisao == null) i.decisao = (i.duplicado || i.situacao === 'prevista') ? 'remover' : 'lancar';
        if (i.lancado) { rev.lancados.push(i); return false; }
        return true;
      });
    };
    if (rev.xp) rev.xp.itens = separar(rev.xp.itens);
    if (rev.thuany) { rev.thuany.itens.forEach(function (i) { if (i.lembrar == null) i.lembrar = false; }); rev.thuany.itens = separar(rev.thuany.itens); }
    if (rev.nu) rev.nu.itens = separar(rev.nu.itens);
    if (rev.categoriasPessoais) S.config.categoriasPessoais = rev.categoriasPessoais;
    if (rev.eventos) S.config.eventos = rev.eventos;
    S.rev = rev; S.revSujo = {}; S.resultado = null; S.rascSit = null;   // a revisão recalcula o andamento por fonte
    if (S.aba === 'enviar' || S.aba === 'revisao') S.aba = 'revisao';   // não arrasta quem já foi para outra tela
    render();
    window.scrollTo(0, manterPosicao ? y : 0);
  }).catch(function () { });
}

// rascunho: cada escolha é salva sozinha alguns segundos depois
var TIMER_RASC = null;
function mudouItem(i) {
  if (!i || !i.chave) return;
  S.revSujo = S.revSujo || {};
  var d = { pessoa: i.pessoa, categoria: i.categoria, nome: i.nome, decisao: i.decisao, lembrar: i.lembrar };
  if (i.parcelaDecidida) d.parcelaDecidida = i.parcelaDecidida;
  if (i.eventoManual) { d.evento = i.evento; d.eventoManual = true; }   // o evento só é salvo quando você mexe na caixa do evento
  if (i.macroManual) { d.macro = i.macro; d.macroManual = true; }
  S.revSujo[i.chave] = d;
  S.revSalvando = 'pendente';
  clearTimeout(TIMER_RASC); TIMER_RASC = setTimeout(salvarRascunho, 1500);
}
function salvarRascunho() {
  clearTimeout(TIMER_RASC);
  var d = S.revSujo || {}, r = S.rev;
  if (!r || !Object.keys(d).length) return Promise.resolve();
  S.revSujo = {}; S.revSalvando = 'salvando'; atualizarSelo();
  return api('salvarDecisoes', { ano: r.ano, mes: r.mes, decisoes: d, progresso: progressoRev() }).then(function (x) {
    S.revSalvando = null; r.salvoEm = x.salvoEm; S.rascSit = null; atualizarSelo();
  }, function (e) { Object.keys(d).forEach(function (k) { if (!S.revSujo[k]) S.revSujo[k] = d[k]; }); S.revSalvando = 'erro'; atualizarSelo(); toast('Rascunho não salvou: ' + e.message); });
}
function seloRascunho() {
  var r = S.rev, t = S.revSalvando === 'salvando' ? 'salvando…' : S.revSalvando === 'pendente' ? 'alterações por salvar' : S.revSalvando === 'erro' ? '⚠ não salvou' : (r.salvoEm ? 'rascunho salvo ' + quandoCurto(r.salvoEm) : '');
  return '<span id="selo-rasc" class="suave" style="font-size:12px">' + esc(t) + '</span>';
}
function atualizarSelo() { var el = document.getElementById('selo-rasc'); if (el) el.outerHTML = seloRascunho(); }
window.addEventListener('beforeunload', function (e) { if (S.revSujo && Object.keys(S.revSujo).length) { salvarRascunho(); e.preventDefault(); e.returnValue = ''; } });

// "Resultado da Leitura": tudo como está em cada fatura/print, na ordem, para conferir linha a linha
function resultadoLeitura() {
  var L = S.rev.leitura || {}, aberto = S.rev.mostrarLeitura;
  var h = '<div class="card" style="gap:0"><button class="item clicavel" style="background:none;border:0;width:100%;text-align:left;padding:0" data-a="mostrarLeitura"><div class="meio"><b>' +
    (aberto ? '▾ ' : '▸ ') + 'Resultado da Leitura</b><small>o que foi lido de cada arquivo, como está na fatura</small></div></button>';
  if (!aberto) return h + '</div>';
  var tabela = function (sigla, titulo, info, linhas) {
    var tot = 0;
    var corpo = linhas.map(function (l) {
      if (!l.fora) tot += l.valor;
      return '<tr class="' + (l.fora ? 'fora' : '') + (l.emenda ? ' emenda' : '') + '"><td>' + esc(String(l.data || '').slice(0, 5)) + '</td><td>' + esc(l.desc) + (l.motivo ? ' <small>(' + esc(l.motivo) + ')</small>' : '') + '</td><td>' + esc(l.parcela || '') + '</td><td class="v">' + num(l.valor, 2) + '</td></tr>';
    }).join('');
    return '<div class="leitura-fonte"><div class="sec-comp" style="border-top:0">' + selo(sigla) + ' <span style="flex:1;margin-left:6px">' + titulo + '</span><span>' + linhas.length + ' linhas</span></div>' +
      (info ? '<div class="suave" style="font-size:12px">' + info + '</div>' : '') +
      '<table class="tabela-leitura"><thead><tr><th>Data</th><th>Descrição</th><th>Parcela</th><th>R$</th></tr></thead><tbody>' + corpo +
      '</tbody><tfoot><tr><td></td><td>Total considerado</td><td></td><td class="v">' + num(tot, 2) + '</td></tr></tfoot></table></div>';
  };
  if (L.XP) h += tabela('XP', 'Fatura XP · ' + esc(L.XP.arquivo || ''), 'lido ' + esc(quandoCurto(L.XP.quando)),
    L.XP.linhas.map(function (l) { return { data: l.data, desc: l.estabelecimento, parcela: l.parcela === '-' ? '' : l.parcela, valor: l.valor, fora: !(l.valor > 0), motivo: l.valor > 0 ? '' : 'pagamento/estorno' }; }));
  if (L.SAN) h += tabela('SAN', 'Fatura Santander · ' + esc(L.SAN.arquivo || ''), 'lido ' + esc(quandoCurto(L.SAN.quando)) + (L.SAN.conferencia ? ' · ' + (L.SAN.conferencia.ok ? '✓ soma ' + num(L.SAN.conferencia.somaLida, 2) + ' = total da fatura' : '⚠ soma ' + num(L.SAN.conferencia.somaLida, 2) + ' ≠ fatura ' + num(L.SAN.conferencia.totalDaFatura, 2)) : ''),
    (L.SAN.tabela || []).map(function (l) { var pag = l.secao === 'PAGAMENTOS_E_CREDITOS'; return { data: l.data, desc: (l.cartao ? '[' + l.cartao + '] ' : '') + l.descricao, parcela: l.parcela, valor: l.valor, fora: pag, motivo: pag ? 'pagamento/crédito' : '' }; }));
  if (L.DEB) h += tabela('DEB', 'Extrato · ' + esc(L.DEB.arquivo || ''), 'lido ' + esc(quandoCurto(L.DEB.quando)),
    (L.DEB.tabela || []).map(function (l) { return { data: l.data, desc: l.tipo + (l.descricao ? ' · ' + l.descricao : '') + ' (print ' + l.imagem + ')', parcela: '', valor: l.valor,
      fora: l.entrada || !!l.emenda || !!l.motivo, emenda: !!l.emenda, motivo: l.emenda ? 'repete o fim do print ' + l.emenda + ' (emenda)' : (l.motivo || (l.entrada ? 'entrada' : '')) }; }));
  if (L.NU) h += tabela('NU', 'Fatura Nubank · ' + esc(L.NU.arquivo || ''), 'lido ' + esc(quandoCurto(L.NU.quando)),
    L.NU.linhas.map(function (l) { return { data: l.data, desc: l.descricao, parcela: l.parcela === '-' ? '' : l.parcela, valor: l.valor, fora: !(l.valor > 0), motivo: l.valor > 0 ? '' : 'pagamento/estorno' }; }));
  return h + '</div>';
}

// ------------------------------------------------------------------ revisão

function xpPendente(i) { return i.decisao === 'lancar' && !i.categoria; }
function thPendente(i) { return i.decisao === 'lancar' && ((i.parcelaSuspeita && !i.parcelaDecidida) || !i.pessoa || (i.pessoa === 'Família' && !i.categoria)); }
function nuPendente(i) { return i.decisao === 'lancar' && (!i.pessoa || (i.pessoa !== 'Thuany' && !i.categoria)); }
function pendenciasRev() {
  var r = S.rev, n = 0;
  if (r.xp) r.xp.itens.forEach(function (i) { if (xpPendente(i)) n++; });
  if (r.thuany) r.thuany.itens.forEach(function (i) { if (thPendente(i)) n++; });
  if (r.nu) r.nu.itens.forEach(function (i) { if (nuPendente(i)) n++; });
  return n;
}
function aLancar() {
  var r = S.rev, n = 0;
  [r.xp, r.thuany, r.nu].forEach(function (b) { if (b) n += b.itens.filter(function (i) { return i.decisao === 'lancar'; }).length; });
  return n;
}
function telaRevisao() {
  var r = S.rev;
  if (r.xp) r.xp.itens.forEach(function (i) { sugerirEventoMacro(i, 'xp'); });
  if (r.thuany) r.thuany.itens.forEach(function (i) { aplicarParcela(i); sugerirEventoMacro(i, 'th'); });
  if (r.nu) r.nu.itens.forEach(function (i) { sugerirEventoMacro(i, 'nu'); });
  var h = topo('Revisão', nomeMes(r), '<button class="chip" data-a="sairRevisao">‹ Voltar</button>');
  if (S.ocupado) return h + caixaCarga();
  if (S.resultado) return h + telaResultado();
  h += caixaErro() + seloRascunho() + resultadoLeitura();
  if (r.lancados && r.lancados.length) h += '<div class="card" style="gap:0"><button class="item clicavel" style="background:none;border:0;width:100%;text-align:left;padding:0" data-a="mostrarLancados"><div class="meio"><b>' +
    (r.mostrarLancados ? '▾ ' : '▸ ') + '✓ ' + r.lancados.length + (r.lancados.length > 1 ? ' itens deste mês já gravados pelo app' : ' item deste mês já gravado pelo app') + '</b><small>' + esc(ondeForam(r.lancados)) + ' · toque para ver e redefinir</small></div><span class="valor">' + brl(soma(r.lancados)) + '</span></button>' +
    (r.mostrarLancados ? r.lancados.map(function (i, k) { return '<div class="item">' + selo(i.origem || 'XP') + '<div class="meio"><b>' + esc(i.nome || i.estabelecimento || i.descricao) + '</b><small>' + esc(pessoaDoItem(i)) + (i.categoria ? ' · ' + esc(rotuloCat(i.categoria)) : '') + (i.evento ? ' · <span class="tag-evento">' + esc(i.evento) + '</span>' : '') + '</small></div><span class="valor">' + brl(i.valor) + '</span>' +
      '<button class="chip peq-chip" data-a="redefLancado" data-v="' + k + '">Redefinir</button></div>'; }).join('') : '') + '</div>';
  var xp = r.xp, th = r.thuany;
  var nSan = th ? th.itens.filter(function (i) { return i.origem === 'SAN' && i.situacao !== 'prevista'; }).length : 0,
    nDeb = th ? th.itens.filter(function (i) { return i.origem === 'DEB'; }).length : 0;
  var ignDeb = th ? th.ignorados.filter(function (i) { return !/anuidade|pagamento|tarifa/.test(i.motivo); }).length : 0;
  var tiles = [];   // só as fontes lidas neste mês
  if (xp) tiles.push('<div><b>' + xp.itens.length + '</b><small>XP · ' + xp.itens.filter(function (i) { return i.conhecido && !i.duplicado; }).length + ' prontos</small></div>');
  if (th && th.itens.some(function (i) { return i.origem === 'SAN'; })) tiles.push('<div><b>' + nSan + '</b><small>Santander · ' + th.itens.filter(function (i) { return i.origem === 'SAN' && i.grupo; }).length + ' grupo(s)</small></div>');
  if (th && th.itens.some(function (i) { return i.origem === 'DEB'; })) tiles.push('<div><b>' + nDeb + '</b><small>Débito/Pix · ' + ignDeb + ' ignorados</small></div>');
  if (r.nu) tiles.push('<div><b>' + r.nu.itens.length + '</b><small>Nubank · ' + r.nu.itens.filter(function (i) { return i.categoria && !nuPendente(i); }).length + ' prontos</small></div>');
  if (tiles.length) h += '<div class="resumo-rev">' + tiles.join('') + '</div>';
  if (th && th.conferencia) {
    var c = th.conferencia;
    h += c.ok ? '<div class="ok" style="font-size:13px">✓ Santander: soma lida ' + v(brl(c.somaLida)) + ' = total da fatura</div>'
      : '<div class="aviso">Santander: a soma lida (' + v(brl(c.somaLida)) + ') não bate com o total da fatura (' + v(brl(c.totalDaFatura)) + '). Confira os itens antes de lançar.</div>';
  }
  var ja = xp && xp.jaExistemNoMes, jaN = ja && (typeof ja === 'number' ? ja : ja.total);
  if (jaN) {
    var orig = typeof ja === 'object' ? Object.keys(ja.porOrigem) : [];
    var det = orig.map(function (o) { return o + ' ' + ja.porOrigem[o]; }).join(', ');
    var abaANO = (ja && ja.aba) || 'ANO' + String(r.ano).slice(2);
    var desteRasc = (r.lancados || []).filter(function (i) { var f = fonteDaChave(i); return f === 'XP' || (f === 'NU' && i.pessoa !== 'Trindade'); }).length;
    h += '<div class="aviso">A aba <b>' + esc(abaANO) + '</b> de ' + MESES[r.mes - 1].toLowerCase() + ' já tem <b>' + jaN + (jaN > 1 ? ' linhas' : ' linha') + '</b>' + (det ? ' (' + esc(det) + ')' : '') +
      (desteRasc >= jaN ? ', todas gravadas por este rascunho.' : desteRasc ? ': ' + desteRasc + ' gravadas por este rascunho e ' + (jaN - desteRasc) + ' de antes ou digitadas na planilha.' : ', de antes ou digitadas na planilha.') +
      ' Item desta revisão igual a uma delas aparece em “Possíveis duplicados”, dizendo qual é.</div>';
  }
  if (th && th.repetidosEntrePrints) h += '<div class="suave" style="font-size:12px">' + th.repetidosEntrePrints + ' movimento(s) apareciam em dois prints e foram contados uma vez.</div>';

  // duplicados (e "possível igual": mesmo valor, outro nome) — sempre dizendo com qual linha
  var dups = [];
  if (xp) xp.itens.forEach(function (i, k) { if (i.duplicado) dups.push(['xp', k, i, i.estabelecimento, i.duplicado, false]); });
  if (th) th.itens.forEach(function (i, k) { if (i.duplicado) dups.push(['th', k, i, i.nome || i.descricao, i.duplicado, false]); else if (i.parecido) dups.push(['th', k, i, i.nome || i.descricao, i.parecido, true]); });
  if (r.nu) r.nu.itens.forEach(function (i, k) { if (i.duplicado) dups.push(['nu', k, i, i.descricao, i.duplicado, false]); });
  if (dups.length) h += '<div class="card">' + cab('Possíveis duplicados', 'o app achou uma linha igual na planilha · você decide', true) + dups.map(function (d) {
    var i = d[2], parecido = d[5];
    return '<div class="rev-item dup"><div class="lin1">' + selo(d[0] === 'xp' ? 'XP' : d[0] === 'nu' ? 'NU' : i.origem) + '<div class="meio" style="flex:1;min-width:0"><b>' + esc(d[3]) + '</b><div class="info">' + esc(String(i.data || '').slice(0, 10)) + (i.parcela && i.parcela !== '-' ? ' · ' + esc(i.parcela) : '') +
      (parecido ? ' · <b>mesmo valor, nome diferente</b>' : '') + '</div></div><span class="valor">' + brl(i.valor) + '</span></div>' + textoIgual(d[4], d[0], r.mes) +
      '<div class="chips peq"><button class="chip ' + (i.decisao === 'remover' ? 'ativo' : '') + '" data-a="decisao" data-v="' + d[0] + ':' + d[1] + ':remover">' + (parecido ? 'Não lançar (é a mesma)' : 'Não lançar') + '</button>' +
      '<button class="chip ' + (i.decisao === 'lancar' ? 'ativo' : '') + '" data-a="decisao" data-v="' + d[0] + ':' + d[1] + ':lancar">' + (parecido ? 'Lançar (é outra compra)' : 'Lançar mesmo assim') + '</button></div></div>';
  }).join('') + '</div>';

  // XP
  if (xp) {
    var novos = xp.itens.map(function (i, k) { return [i, k]; }).filter(function (x) { return (!x[0].conhecido || !x[0].categoria) && (!x[0].duplicado || x[0].decisao === 'lancar'); });
    var prontos = xp.itens.filter(function (i) { return i.conhecido && i.categoria && (!i.duplicado || i.decisao === 'lancar'); });
    if (novos.length) h += '<div class="card">' + cab('Estabelecimentos novos · XP', novos.length + ' de ' + xp.itens.length + ' · confira a sugestão', true) + novos.map(function (x) {
      var i = x[0], k = x[1];
      return '<div class="rev-item' + (xpPendente(i) ? ' pendente' : '') + '"><div class="lin1">' + selo('XP') + '<div class="meio" style="flex:1;min-width:0"><b>' + esc(i.estabelecimento) + '</b><div class="info">' + esc(String(i.data).slice(0, 5)) +
        (i.grupo ? ' · ' + i.grupo.itens.length + ' compras agrupadas' : '') + (i.parcela !== '-' ? ' · parcela ' + esc(i.parcela) : '') + (i.sugestaoDe ? ' · ' + esc(i.sugestaoDe) : '') + '</div></div><span class="valor">' + brl(i.valor) + '</span></div>' +
        '<div class="duas"><input data-c="revXP" data-v="' + k + ':nome" value="' + esc(i.nome) + '" placeholder="' + esc(i.estabelecimento) + '" aria-label="Nome amigável (vazio = nome da fatura)">' +
        '<select data-c="revXP" data-v="' + k + ':categoria" aria-label="Categoria">' + opcoesCategorias(i.categoria, 'Escolher categoria') + '</select></div>' + caixasEvento('xp', k, i) + '</div>';
    }).join('') + '</div>';
    h += '<div class="card" style="gap:0">' + '<button class="item clicavel" style="background:none;border:0;width:100%;text-align:left;padding:0" data-a="mostrarProntos"><div class="meio"><b>' + (r.mostrarProntos ? '▾ ' : '▸ ') + prontos.length + ' itens da XP já conhecidos</b><small>nome e categoria vêm do dicionário (Val_Unicos)</small></div><span class="valor">' + brl(soma(prontos)) + '</span></button>' +
      (r.mostrarProntos ? prontos.map(function (i) { return '<div class="item">' + selo('XP') + '<div class="meio"><b>' + esc(i.nome || i.estabelecimento) + '</b><small>' + esc(String(i.data).slice(0, 5)) + ' · ' + esc(rotuloCat(i.categoria)) + (i.parcela !== '-' ? ' · ' + esc(i.parcela) : '') + (i.grupo ? ' · ' + i.grupo.itens.length + ' compras' : '') + tagEvento(i) + '</small></div><span class="valor">' + brl(i.valor) + '</span>' +
        (((S.config && S.config.eventos) || []).length ? '<button class="chip peq-chip" data-a="eventoRev" data-v="xp:' + xp.itens.indexOf(i) + '">Evento</button>' : '') + '</div>'; }).join('') : '') + '</div>';
  }

  // Thuany
  if (th) {
    var comIndice = th.itens.map(function (i, k) { return [i, k]; });
    // 1. compras novas (à vista ou 1ª parcela) — as únicas que pedem decisão
    ['SAN', 'DEB'].forEach(function (o) {
      var lista = comIndice.filter(function (x) { var i = x[0]; return i.origem === o && i.situacao !== 'prevista' && i.situacao !== 'semRegistro' && ((!i.duplicado && !(i.parecido && i.decisao === 'remover')) || i.decisao === 'lancar'); });
      if (!lista.length) return;
      h += '<div class="card">' + cab(o === 'SAN' ? 'Compras novas · Santander' : 'Débito e Pix · Thuany', 'de quem é · categoria só para Família', true) + lista.map(function (x) { return revThuany(x[0], x[1]); }).join('') + '</div>';
    });
    // 2. parcelas sem a compra na planilha — cria a linha com as parcelas que faltam
    var sem = comIndice.filter(function (x) { return x[0].situacao === 'semRegistro'; });
    if (sem.length) h += '<div class="card">' + cab('Parcelas sem a compra na planilha', 'cria a linha com as parcelas que faltam', true) + sem.map(function (x) {
      return revThuany(x[0], x[1]) + '<div class="info" style="margin:-4px 0 6px">Nova linha: ' + esc(x[0].rotuloNovo || '') + ' · <a href="#" data-a="decisao" data-v="th:' + x[1] + ':' + (x[0].decisao === 'lancar' ? 'remover' : 'lancar') + '">' +
        (x[0].decisao === 'lancar' ? 'não criar' : 'criar mesmo assim') + '</a></div>';
    }).join('') + '</div>';
    // 3. parcelas que já estavam na planilha — só informa
    var prev = comIndice.filter(function (x) { return x[0].situacao === 'prevista'; });
    if (prev.length) h += '<div class="card" style="gap:0"><button class="item clicavel" style="background:none;border:0;width:100%;text-align:left;padding:0" data-a="mostrarPrevistas"><div class="meio"><b>' +
      (r.mostrarPrevistas ? '▾ ' : '▸ ') + prev.length + (prev.length > 1 ? ' parcelas já previstas' : ' parcela já prevista') + '</b><small>já estavam na planilha desde a 1ª parcela · nada a fazer</small></div><span class="valor">' + brl(soma(prev.map(function (x) { return x[0]; }))) + '</span></button>' +
      (r.mostrarPrevistas ? prev.map(function (x) {
        var i = x[0], j = i.linhaPlanilha || {}, dif = Math.round((i.valor - (j.valorPlanilha || 0)) * 100) / 100;
        return '<div class="item">' + selo('SAN') + '<div class="meio"><b>' + esc(i.descricao) + ' · ' + esc(String(i.parcela).replace(/^0?(\d+)\/0?(\d+)$/, '$1 de $2')) + '</b>' +
          '<small>→ ' + esc(j.descricaoPlanilha || '') + ' (' + esc(j.aba || '') + ', linha ' + (j.linhaPlanilha || '') + ') · previsto ' + brl(j.valorPlanilha) + (Math.abs(dif) >= 0.01 ? ' · diferença ' + brl(Math.abs(dif)) : '') +
          (i.parcelaSuspeita ? ' · parcela corrigida de ' + esc(i.parcelaSuspeita.lida) + ' (<a href="#" data-a="parcelaDecidir" data-v="' + x[1] + ':lida">desfazer</a>)' : '') +
          (i.pessoa ? ' · ' + esc(i.pessoa) : '') + (i.categoria ? ' · ' + esc(rotuloCat(i.categoria)) : '') + '</small></div><span class="valor">' + brl(i.valor) + '</span></div>';
      }).join('') : '') + '</div>';
    if (th.ignorados.length) h += '<div class="suave" style="font-size:12px;line-height:1.5"><b>Ignorados automaticamente:</b> ' + th.ignorados.map(function (i) { return esc(i.descricao) + ' ' + v(brl(Math.abs(i.valor))) + ' (' + esc(i.motivo) + ')'; }).join(' · ') + '</div>';
  }
  // Nubank (Trindade)
  if (r.nu) {
    var nuIdx = r.nu.itens.map(function (i, k) { return [i, k]; }).filter(function (x) { return !x[0].duplicado || x[0].decisao === 'lancar'; });
    var conferir = nuIdx.filter(function (x) { var i = x[0]; return nuPendente(i) || !i.sugestaoDe || i.sugestaoDe === 'sugestão da IA' || i.pessoa !== 'Trindade' || x[0].mexido; });
    var reconhecidos = nuIdx.filter(function (x) { return conferir.indexOf(x) < 0; });
    if (conferir.length) h += '<div class="card">' + cab('Nubank · Trindade · para conferir', 'de quem é · categoria pessoal', true) + conferir.map(function (x) { return revNu(x[0], x[1]); }).join('') + '</div>';
    if (reconhecidos.length) h += '<div class="card" style="gap:0"><button class="item clicavel" style="background:none;border:0;width:100%;text-align:left;padding:0" data-a="mostrarNuProntos"><div class="meio"><b>' +
      (r.mostrarNuProntos ? '▾ ' : '▸ ') + reconhecidos.length + ' itens do Nubank já reconhecidos</b><small>pela última vez, palavra-chave ou taxa · toque para conferir</small></div><span class="valor">' + brl(soma(reconhecidos.map(function (x) { return x[0]; }))) + '</span></button>' +
      (r.mostrarNuProntos ? reconhecidos.map(function (x) { return revNu(x[0], x[1]); }).join('') : '') + '</div>';
    if (r.nu.ignorados.length) h += '<div class="suave" style="font-size:12px">Nubank ignorados: ' + r.nu.ignorados.map(function (i) { return esc(i.descricao) + ' ' + v(brl(Math.abs(i.valor))) + ' (' + esc(i.motivo) + ')'; }).join(' · ') + '</div>';
  }
  if (xp && xp.ignorados.length) h += '<div class="suave" style="font-size:12px">XP ignorados: ' + xp.ignorados.map(function (i) { return esc(i.descricao) + ' ' + v(brl(i.valor)) + ' (' + esc(i.motivo) + ')'; }).join(' · ') + '</div>';

  var pend = pendenciasRev(), prontos = aLancar() - pend;
  h += '<div class="barra-fixa">' + (prontos > 0 ? '<button class="botao" data-a="lancarRev">Lançar ' + prontos + (prontos > 1 ? ' prontos' : ' pronto') + (pend ? '' : ' nas planilhas') + '</button>' : '') +
    (pend ? '<button class="botao pend" data-a="irPendente">Falta escolher ' + pend + (pend > 1 ? ' itens' : ' item') + ' · mostrar</button>' : '') +
    (!prontos && !pend ? '<button class="botao" data-a="concluirRev">Concluir o mês</button>' : '') + '</div>' +
    '<div style="text-align:center;margin-top:8px"><a href="#" data-a="descartarRasc" class="suave" style="font-size:12px">Descartar rascunho e leituras deste mês</a></div>';
  return h;
}
var PESSOA_PLANILHA = { 'Trindade': 'Família', 'Meu': 'Thuany', 'Mãe': 'Mãe Thuany', 'Só Trindade': 'Trindade' };
function fonteDaChave(i) { var f = String(i.chave || '').split('|')[0]; return /^(XP|SAN|DEB|NU)$/.test(f) ? f : (i.origem || 'XP'); }
/** "XP 45 → ANO26 · Nubank 54 → 53 em Pessoal Trindade, 1 na ANO26" */
function ondeForam(lista) {
  var c = { XP: 0, SAN: 0, DEB: 0, NUp: 0, NUa: 0 };
  lista.forEach(function (i) { var f = fonteDaChave(i); if (f === 'NU') c[i.pessoa === 'Trindade' ? 'NUp' : 'NUa']++; else c[f] = (c[f] || 0) + 1; });
  var p = [], abaA = 'ANO' + String((S.rev && S.rev.ano) || '').slice(2);
  if (c.XP) p.push('XP ' + c.XP + ' → ' + abaA);
  if (c.NUp + c.NUa) p.push('Nubank ' + (c.NUp + c.NUa) + ' → ' + [c.NUp ? c.NUp + ' em Pessoal Trindade' : '', c.NUa ? c.NUa + ' na ' + abaA : ''].filter(Boolean).join(', '));
  if (c.SAN + c.DEB) p.push('Santander/Débitos ' + (c.SAN + c.DEB) + ' → planilha da Thuany');
  return p.join(' · ');
}
/** Com qual linha o item é igual: onde está, o que tem nela e de onde veio. */
function textoIgual(j, lista, mes) {
  if (!j || typeof j !== 'object') return '<div class="igual">Já existe uma linha igual na planilha.</div>';
  var planilha = lista === 'th' ? 'Planilha da Thuany' : 'Orçamento Familiar';
  var quem = lista === 'th' && j.pessoaPlanilha ? ' · ' + esc(PESSOA_PLANILHA[j.pessoaPlanilha] || j.pessoaPlanilha) : (j.portador ? ' · ' + esc(j.portador) : '');
  var detalhe = '“' + esc(j.descricaoPlanilha || '') + '”' + quem + (j.categoriaPlanilha ? ' · ' + esc(rotuloCat(j.categoriaPlanilha)) : '') + ' · ' + brl(j.valorPlanilha) +
    (lista === 'th' ? ' em ' + MESES[mes - 1].slice(0, 3).toUpperCase() : (j.dataPlanilha ? ' · ' + esc(String(j.dataPlanilha).slice(0, 10)) : '')) + (j.parcelaPlanilha && j.parcelaPlanilha !== '-' ? ' · ' + esc(j.parcelaPlanilha) : '');
  var NOMES_ORIGEM = { XP: 'fatura XP', SAN: 'fatura Santander', DEB: 'débitos', NU: 'Nubank', MAN: 'manual', FIX: 'contas fixas' };
  var deOnde = j.fixa ? 'Linha fixa: tem valor em ' + (j.outrosMeses + 1) + ' meses (digitada para o ano todo).'
    : j.peloApp ? 'Lançada pelo app ' + esc(quandoCurto(j.trilha && j.trilha.quando)) + (j.trilha && j.trilha.origem ? ' (' + esc(NOMES_ORIGEM[j.trilha.origem] || j.trilha.origem) + ')' : '') + '.'
    : 'Digitada direto na planilha.';
  return '<div class="igual"><span><b>Igual a:</b> ' + planilha + ' → ' + esc(j.aba || '') + ', linha ' + (j.linhaPlanilha || '?') +
    (j.url ? ' · <a href="' + esc(j.url) + '" target="_blank" rel="noopener">abrir na planilha</a>' : '') + '</span><span>' + detalhe + '</span><span class="suave">' + deOnde + '</span></div>';
}
/** Parcela impossível ("32/10"): o app aponta e sugere; a decisão é sua. */
function alertaParcela(i, k) {
  var sp = i.parcelaSuspeita; if (!sp) return '';
  var j = sp.prevista;
  var h = '<div class="alerta-parcela"><span>⚠ Parcela lida como <b>' + esc(sp.lida) + '</b>: impossível (a parcela é maior que o total). ' +
    (sp.sugerida ? 'Provável: <b>' + esc(sp.sugerida) + '</b>' + (j ? ', que confere com “' + esc(j.descricaoPlanilha) + '” (' + esc(j.aba) + ', linha ' + j.linhaPlanilha + ', ' + brl(j.valorPlanilha) + ' neste mês). Com ' + esc(sp.sugerida) + ' nada é lançado: a parcela já está na planilha.'
      : '. Não achei essa parcela na planilha: com ' + esc(sp.sugerida) + ' o app cria a linha com as parcelas que faltam.') : 'Não consegui sugerir a leitura certa.') + '</span>' +
    '<div class="chips peq">' + (sp.sugerida ? '<button class="chip ' + (i.parcelaDecidida === 'sugerida' ? 'ativo' : '') + '" data-a="parcelaDecidir" data-v="' + k + ':sugerida">Usar ' + esc(sp.sugerida) + '</button>' : '') +
    '<button class="chip ' + (i.parcelaDecidida === 'lida' ? 'ativo' : '') + '" data-a="parcelaDecidir" data-v="' + k + ':lida">Manter como veio (à vista)</button>' +
    '<button class="chip ' + (i.decisao === 'remover' && i.parcelaDecidida !== 'sugerida' ? 'ativo' : '') + '" data-a="decisao" data-v="th:' + k + ':remover">Não lançar</button></div></div>';
  return h;
}
function aplicarParcela(i) {
  var sp = i.parcelaSuspeita; if (!sp) return;
  if (i.parcelaDecidida === 'sugerida' && sp.sugerida) {
    i.parcela = sp.sugerida;
    if (sp.prevista && !i.lancado) { i.situacao = 'prevista'; i.linhaPlanilha = sp.prevista; }
  } else { i.parcela = sp.lida; if (i.situacao === 'prevista') i.situacao = 'nova'; }
}
function revThuany(i, k) {
  var info = esc(String(i.data || '').slice(0, 5)) + (i.trazidoDe ? ' · <b>veio do envio de ' + esc(i.trazidoDe) + '</b>' : '') + (i.grupo ? ' · ' + i.grupo.itens.length + ' itens · grupo automático' : '') + (i.parcela && i.parcela !== '-' ? ' · parcela ' + esc(i.parcela) : '') +
    (i.sugestaoDe === 'encargo' ? ' · encargo: pessoal da Thuany' : i.sugestaoDe === 'ultima' ? ' · você marcou como ' + esc(i.pessoa) + ' da última vez' :
      i.sugestaoDe ? ' · ' + esc(i.sugestaoDe) : '');
  var h = '<div class="rev-item' + (thPendente(i) ? ' pendente' + (!i.pessoa ? ' sem-pessoa' : '') : '') + '"><div class="lin1">' + seloItem(i) + '<div class="meio" style="flex:1;min-width:0"><b>' + esc(i.descricao) + '</b><div class="info">' + info + '</div></div><span class="valor">' + brl(i.valor) + '</span></div>' +
    alertaParcela(i, k) +
    '<input class="nome-amigavel" data-c="revThNome" data-v="' + k + '" value="' + esc(i.nome || '') + '" placeholder="Nome amigável (vazio = como veio na fatura)" aria-label="Nome amigável">' +
    (i.nomeSugerido && i.nome ? '<div class="info">nome amigável lembrado de outra fatura</div>' : '') +
    '<div class="chips peq rolar">' + ['Família', 'Thuany', 'Mãe Thuany', 'Trindade'].map(function (p) { return '<button class="chip ' + (i.pessoa === p ? 'ativo' : '') + '" data-a="revPessoa" data-v="' + k + ':' + p + '">' + p + '</button>'; }).join('') + '</div>';
  if (i.pessoa === 'Família') h += '<select data-c="revTh" data-v="' + k + ':categoria" aria-label="Categoria">' + opcoesCategorias(i.categoria, 'Escolher categoria') + '</select>';
  else if (i.pessoa === 'Trindade') h += '<div class="info">Só do Trindade, pago pela Thuany: ele devolve o valor inteiro (desconta do repasse). Aparece na tela pessoal dele.</div>';
  else if (i.pessoa) h += '<div class="info">Informativo: não entra no rateio. Vai para a planilha da Thuany e para a aba pessoal dela.</div>';
  if (i.pessoa) h += caixasEvento('th', k, i);
  if (i.origem === 'DEB' && !i.grupo && i.pessoa && !(i.sugestaoDe && /^regra/.test(i.sugestaoDe)))
    h += '<label class="info" style="display:flex;gap:8px;align-items:center"><input type="checkbox" style="width:18px;min-height:18px" data-c="revLembrar" data-v="' + k + '"' + (i.lembrar ? ' checked' : '') + '> Lembrar esta escolha para ' + esc(nucleo(i.descricao)) + '</label>';
  return h + '</div>';
}
function revNu(i, k) {
  var orig = { ultima: 'como da última vez', taxa: 'taxa: conta nos seus gastos', 'sugestão da IA': 'sugestão da IA' }[i.sugestaoDe] || i.sugestaoDe || '';
  var info = esc(String(i.data || '').slice(0, 5)) + (i.parcela && i.parcela !== '-' ? ' · parcela ' + esc(i.parcela) : '') + (orig ? ' · ' + esc(orig) : '');
  var h = '<div class="rev-item' + (nuPendente(i) ? ' pendente' : '') + '"><div class="lin1">' + selo('NU') + '<div class="meio" style="flex:1;min-width:0"><b>' + esc(i.descricao) + '</b><div class="info">' + info + '</div></div><span class="valor">' + brl(i.valor) + '</span></div>' +
    '<div class="chips peq">' + [['Trindade', 'Meu'], ['Família', 'Família'], ['Thuany', 'Thuany']].map(function (p) { return '<button class="chip ' + (i.pessoa === p[0] ? 'ativo' : '') + '" data-a="revNuPessoa" data-v="' + k + ':' + p[0] + '">' + p[1] + '</button>'; }).join('') + '</div>';
  if (i.pessoa === 'Trindade') {
    h += '<select data-c="revNu" data-v="' + k + ':categoria" aria-label="Categoria pessoal">' + opcoesPessoais(i.categoria, 'Escolher categoria') + '</select>';
  } else if (i.pessoa === 'Família') {
    h += '<select data-c="revNu" data-v="' + k + ':categoria" aria-label="Categoria da família">' + opcoesCategorias(i.categoria, 'Escolher categoria da família') + '</select>' +
      '<div class="info">Vai para a ANO com o selo NU e entra no rateio.</div>';
  } else if (i.pessoa === 'Thuany') h += '<div class="info">Vai para a ANO como PESSOAL THUANY: ela te repassa o valor inteiro.</div>';
  if (i.pessoa) h += caixasEvento('nu', k, i);
  return h + '</div>';
}
/** De quem é um item da revisão ou da lista do mês. */
function pessoaDoItem(i) {
  if (i.pessoa) return i.pessoa;
  var c = String(i.categoria || '').trim().toUpperCase();
  return c === 'PESSOAL' ? 'Trindade' : c === 'PESSOAL THUANY' ? 'Thuany' : 'Família';
}
var ORIGEM_MOVEL = { NU: 1, MAN: 1, PIX: 1, SANTRI: 1 };
/** Janela "Redefinir": de quem é + categoria (+ evento, se for gasto pessoal). alvo = { item, chave? | destino, ano, linha } */
function abrirRedefinir(alvo) {
  var i = alvo.item, daThuany = alvo.destino === 'THUANY' || i.origem === 'SAN' || i.origem === 'DEB';
  S.redef = { alvo: alvo, pessoa: pessoaDoItem(i), categoria: i.categoria && !/^PESSOAL/i.test(String(i.categoria).trim()) ? String(i.categoria).trim() : '', evento: i.evento || '', macro: i.macro || '',
    opcoes: daThuany ? ['Família', 'Thuany', 'Mãe Thuany', 'Trindade'] : ['Família', 'Trindade', 'Thuany'] };
  desenharRedefinir();
}
function desenharRedefinir() {
  var d = S.redef, i = d.alvo.item, origem = i.origem || (d.alvo.destino === 'PESSOAL' ? 'MAN' : 'XP');
  var pessoalAba = d.pessoa === 'Trindade' && (d.alvo.destino === 'PESSOAL' || ORIGEM_MOVEIS(origem)) && !(d.alvo.destino === 'THUANY' || origem === 'SAN' || origem === 'DEB');
  var corpo = '<div class="chips rolar" id="rd-pessoa">' + d.opcoes.map(function (p) { return '<button class="chip ' + (p === d.pessoa ? 'ativo' : '') + '" data-a="redefPessoa" data-v="' + p + '">' + (p === 'Trindade' && origem === 'NU' ? 'Meu' : p) + '</button>'; }).join('') + '</div>';
  if (d.pessoa === 'Família') corpo += '<label class="campo">Categoria da família<select id="rd-cat">' + opcoesCategorias(catsFam(d.categoria), 'Escolher categoria') + '</select></label>';
  if (pessoalAba) corpo += '<label class="campo">Categoria pessoal<select id="rd-cat">' + opcoesPessoais(d.categoria, 'Escolher categoria') + '</select></label>';
  if (((S.config && S.config.eventos) || []).length) corpo += '<div class="duas"><label class="campo">Evento<select id="rd-ev">' + opcoesEventos(d.evento) + '</select></label>' +
    '<label class="campo">Macro da viagem<select id="rd-ma">' + opcoesMacros(d.macro || macroSugerida(i.nome || i.estabelecimento || i.descricao, i.categoria)) + '</select></label></div>';
  var aviso = '';
  if ((d.alvo.destino === 'XP' || (!d.alvo.destino && origem === 'XP')) && !ORIGEM_MOVEIS(origem))
    aviso = 'Item da fatura XP: categoria e "de quem é" ficam no dicionário (Val_Unicos), então a mudança vale para todas as compras deste estabelecimento. Trindade = PESSOAL; Thuany = PESSOAL THUANY.';
  else if (pessoalAba && d.alvo.destino !== 'PESSOAL' && pessoaDoItem(i) !== 'Trindade') aviso = 'Sai da família (aba ANO) e vai para a sua aba Pessoal Trindade.';
  else if (!pessoalAba && (d.alvo.destino === 'PESSOAL' || (pessoaDoItem(i) === 'Trindade' && ORIGEM_MOVEIS(origem)))) aviso = 'Sai da sua aba Pessoal Trindade e vai para a família (aba ANO), com o selo ' + (origem === 'NU' ? 'NU' : origem === 'SANTRI' ? 'SAN·TRI' : 'MAN') + '.';
  else if (d.pessoa === 'Trindade') aviso = 'Só do Trindade, pago pela Thuany: desconta o valor inteiro do repasse.';
  folha('<h3>Redefinir · ' + esc(i.nome || i.estabelecimento || i.descricao) + '</h3><span class="suave" style="font-size:13px">' + brl(i.valor) + '</span>' + corpo +
    (aviso ? '<span class="suave" style="font-size:12px;line-height:1.45">' + aviso + '</span>' : '') +
    '<button class="botao" data-a="salvarRedef">Salvar</button><button class="botao sec" data-a="fecharFolha">Cancelar</button>');
}
function ORIGEM_MOVEIS(o) { return !!ORIGEM_MOVEL[o]; }
function catsFam(c) { return c && (S.categorias || []).indexOf(c) >= 0 ? c : ''; }
function salvarRedefinir() {
  var d = S.redef, cat = document.getElementById('rd-cat'), ev = document.getElementById('rd-ev'), ma = document.getElementById('rd-ma');
  var dados = Object.assign({ pessoa: d.pessoa, categoria: cat ? cat.value : '', evento: ev ? ev.value : null, macro: ev && ev.value && ma ? ma.value : (ev ? '' : null), origem: d.alvo.item.origem || '' },
    d.alvo.chave ? { chave: d.alvo.chave, revAno: d.alvo.revAno, revMes: d.alvo.revMes } : { destino: d.alvo.destino, ano: d.alvo.ano, linha: d.alvo.linha });
  if (cat && !cat.value) { toast('Escolha a categoria.'); return; }
  fecharFolha();
  comCarga('Mudando…', api('redefinir', dados)).then(function (r) {
    toast('Feito · ' + (r && r.alcance || ''));
    S.lanc = null; S.redef = null;
    if (d.alvo.chave && S.rev) abrirRevisao(true); else render();
  }, function () { });
}
function nucleo(desc) { return String(desc).replace(/^Pix\s*·\s*/i, '').replace(/\s*\(débito\)\s*$/i, '').trim(); }

function lancarRev(soConcluir) {
  var r = S.rev, dados = { ano: r.ano, mes: r.mes, xp: [], thuany: [], lembrar: [] }, pend = pendenciasRev();
  if (!soConcluir) {
    if (r.xp) r.xp.itens.forEach(function (i) {
      if (i.decisao !== 'lancar' || xpPendente(i)) return;
      dados.xp.push({ chave: i.chave, data: i.data, estabelecimento: i.estabelecimento, valor: i.valor, parcela: i.parcela, nome: String(i.nome || '').trim() || i.estabelecimento, categoria: i.categoria, grupo: i.grupo, forcar: !!i.duplicado,
        evento: i.evento || '', macro: i.evento ? i.macro || '' : '' });
    });
    if (r.thuany) r.thuany.itens.forEach(function (i) {
      if (i.decisao !== 'lancar' || thPendente(i)) return;
      var nomeAm = String(i.nome || '').trim();
      if (nomeAm && nomeAm !== i.descricao && !i.grupo) (dados.nomesThuany = dados.nomesThuany || []).push({ padrao: '*' + nucleo(i.descricao).toUpperCase() + '*', nome: nomeAm });
      dados.thuany.push({ chave: i.chave, descricao: i.descricao, nome: nomeAm, pessoa: i.pessoa, categoria: i.pessoa === 'Família' ? i.categoria : '', valor: i.valor, parcela: i.parcela,
        origem: i.origem, data: i.data, original: i.original, grupo: i.grupo, forcar: !!i.duplicado, evento: i.evento || '', macro: i.evento ? i.macro || '' : '' });
      if (i.lembrar) dados.lembrar.push({ padrao: '*' + nucleo(i.descricao).toUpperCase() + '*', pessoa: i.pessoa, categoria: i.pessoa === 'Família' ? i.categoria : '' });
    });
    if (r.nu) { dados.nu = []; r.nu.itens.forEach(function (i) {
      if (i.decisao !== 'lancar' || nuPendente(i)) return;
      dados.nu.push({ chave: i.chave, data: i.data, descricao: i.descricao, original: i.original, valor: i.valor, parcela: i.parcela, pessoa: i.pessoa,
        categoria: i.pessoa === 'Thuany' ? '' : i.categoria, evento: i.evento || '', macro: i.evento ? i.macro || '' : '', forcar: !!i.duplicado });
    }); }
  }
  dados.concluir = pend === 0;   // depois deste lançamento não sobra nada pendente
  salvarRascunho().then(function () {
    return comCarga('Gravando nas planilhas…', api('lancarRevisao', dados));
  }).then(function (res) {
    S.envio = envioVazio(); S.rascSit = null;
    if (dados.concluir) { S.resultado = res; render(); window.scrollTo(0, 0); }
    else { toast((res.gravadas || []).length + ' itens lançados. O resto continua no rascunho.'); abrirRevisao(true); }
  }).catch(function () { });
}
function telaResultado() {
  var x = S.resultado.xp, t = S.resultado.thuany, h = '<div class="card">' + cab('Lançado', 'confira nas planilhas', true);
  if (x) {
    h += '<div class="linha-valor"><span>XP → ' + esc(x.aba) + '</span><span>' + x.aGravar + ' linhas · ' + brl(x.total) + '</span></div>';
    if (x.duplicados.length) h += '<div class="suave" style="font-size:12px">' + x.duplicados.length + ' repetido(s) não gravado(s).</div>';
    if (x.dicionario && x.dicionario.pendentes && x.dicionario.pendentes.length) h += '<div class="aviso">Não consegui preencher nome/categoria de: ' + x.dicionario.pendentes.map(esc).join(', ') + '. Complete na Val_Unicos.</div>';
  }
  if (t) {
    h += '<div class="linha-valor"><span>Thuany → ' + esc(t.aba) + '</span><span>' + t.aGravar + ' linhas · família ' + brl(t.totalFamilia) + '</span></div>';
    var fut = t.previa.filter(function (p) { return p.ficamParaAVirada; }).length;
    if (fut) h += '<div class="suave" style="font-size:12px">' + fut + ' parcelamento(s) passam de fevereiro: as parcelas restantes ficam guardadas para a virada do ano.</div>';
  }
  var np = S.resultado.nuPessoal, nf = S.resultado.nuFamilia;
  if (np) h += '<div class="linha-valor"><span>Nubank → Pessoal Trindade</span><span>' + np.aGravar + ' linhas · ' + brl(np.total) + '</span></div>';
  if (nf) h += '<div class="linha-valor"><span>Nubank → ' + esc(nf.aba) + ' (família/Thuany)</span><span>' + nf.aGravar + ' linhas · ' + brl(nf.total) + '</span></div>';
  return h + '<button class="botao" data-a="verPainelLancado">Ver o painel do mês</button></div>';
}

/** Topo do Enviar: botão "Checar e-mail" e o que a leitura automática encontrou. */
function blocoEmail() {
  var em = S.rascSit.email || {}, lendo = em.lendo || [];
  var h = '<div class="card email-bloco" style="gap:6px"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px">' +
    '<div class="meio"><b style="font-size:14px">E-mail</b><small class="suave" style="display:block;font-size:12px">' +
    (S.checandoEmail ? 'Procurando e-mails…' : em.ultima ? 'Última checagem ' + esc(quandoCurto(em.ultima)) + (em.ligada ? ' · automática ligada' : '') : (em.ligada ? 'leitura automática ligada' : 'leitura automática desligada (Ajustes)')) + '</small></div>' +
    (S.checandoEmail ? '<div class="roda peq"></div>' : '<button class="botao peq sec" data-a="checarEmail">Checar e-mail</button>') + '</div>';
  if (S.emailMsg && !S.checandoEmail) h += '<div class="' + (S.emailMsg.erro ? 'erro-box' : 'aviso') + '" style="margin:0">' + S.emailMsg.texto + '</div>';
  if (lendo.length) h += '<small class="suave">Lendo em segundo plano: ' + lendo.map(function (l) { return esc(NOMES_EMAIL[l.fonte] || l.fonte) + (l.tentativas ? ' (tentativa ' + (l.tentativas + 1) + ')' : ''); }).join(', ') + ' · volte em alguns minutos</small>';
  return h + '</div>';
}
var NOMES_EMAIL = { NU: 'Nubank', XP: 'XP', SAN: 'Santander', DEB: 'prints do extrato', LUZ: 'luz' };
function textoAchados(res) {
  var novos = (res.achados || []).filter(function (a) { return a.estado === 'lido' || a.estado === 'fila'; });
  var outros = (res.achados || []).filter(function (a) { return a.estado === 'jaTinha'; }), erros = (res.achados || []).filter(function (a) { return a.estado === 'erro'; });
  var mes = function (a) { return a.mes ? ' (' + MES3[a.mes.mes - 1] + '/' + String(a.mes.ano).slice(2) + ')' : ''; };
  var t = novos.length ? 'Encontrei <b>' + novos.length + (novos.length > 1 ? ' novos' : ' novo') + '</b>: ' + novos.map(function (a) {
    return esc(NOMES_EMAIL[a.fonte] || a.fonte) + mes(a) + (a.estado === 'fila' ? ' · lendo em segundo plano' : a.fonte === 'LUZ' ? ' · confirme o valor' : ' · lido, falta revisar');
  }).join('; ') + '.' : 'Nada novo' + (S.rascSit && S.rascSit.email && S.rascSit.email.ultima ? ' desde ' + esc(quandoCurto(S.rascSit.email.ultima).replace(/^em /, '')) : '') + '.';
  if (outros.length) t += ' ' + outros.length + ' já estava' + (outros.length > 1 ? 'm' : '') + ' no app (não mexi).';
  if (erros.length) t += ' Não consegui ler: ' + erros.map(function (a) { return esc(NOMES_EMAIL[a.fonte] || a.fonte) + ' — ' + esc(a.detalhe || ''); }).join('; ') + '.';
  return { texto: t, erro: !novos.length && erros.length > 0 };
}
function checarEmail() {
  if (S.checandoEmail) return;
  S.checandoEmail = true; S.emailMsg = null; render();
  api('checarEmail', {}).then(function (res) {
    S.checandoEmail = false;
    if (res.ocupado) { S.emailMsg = { texto: esc(res.mensagem) }; render(); return; }
    S.emailMsg = textoAchados(res);
    S.rascSit = null; S.fixos = null; limparCachePainel(); render();
    toast('Checagem do e-mail concluída.');
  }, function (e) { S.checandoEmail = false; S.emailMsg = { texto: 'Não consegui checar o e-mail: ' + esc(e.message || e), erro: true }; render(); });
}

/** 5º cartão do Enviar: contas fixas da casa. As fixas entram sozinhas no 1º acesso do mês; aqui só falta a luz. */
function cartaoFixos(r) {
  var lanc = S.rascSit.lancadosApp || {}, luz = lanc.LUZ, fix = lanc.FIX;
  var pil = luz ? ['verde', 'Concluído'] : S.rascSit.luzEmail ? ['amarela', 'Confirmar a luz'] : ['cinza', 'Falta o valor da luz'];
  var h = '<div class="envio' + (luz ? ' lido fase-concluido' : '') + '" data-fonte="FIX" style="--cor:#0F6E56;--corTexto:#FFFFFF"><span class="ico">' + iconeArquivo('doc') + '<small>CASA</small>' + (luz ? '<i class="ok-ico">✓</i>' : '') + '</span>' +
    '<span class="meio"><span class="tit-envio"><b>Contas fixas da casa</b><span class="pilula ' + pil[0] + '">' + pil[1] + '</span></span>' +
    '<small>' + (fix ? 'Condomínio, internet, gás… lançados' + (fix.quando ? ' ' + esc(quandoCurto(fix.quando)) : '') : 'Condomínio, internet, gás… entram sozinhos no 1º acesso do mês') + '</small>';
  if (luz) h += '<small>Luz: <b>' + brl(luz.valor) + '</b></small>';
  else if (S.rascSit.luzEmail) h += '<small>Luz lida do e-mail da Light: <b>' + brl(S.rascSit.luzEmail.valor) + '</b> · vence ' + esc(S.rascSit.luzEmail.vencimento) + '</small>' +
    '<span class="acoes-envio" style="align-items:center"><input id="luzEnvio" inputmode="decimal" value="' + num(S.rascSit.luzEmail.valor, 2) + '" style="max-width:130px"><button class="botao peq" data-a="lancarLuz">Confirmar luz</button></span>';
  else h += '<span class="acoes-envio" style="align-items:center"><input id="luzEnvio" inputmode="decimal" placeholder="Luz R$ 0,00" style="max-width:130px">' +
    '<button class="botao peq" data-a="lancarLuz">Lançar luz</button></span>';
  return h + '<span class="acoes-envio"><button class="botao sec peq" data-a="aba" data-v="manual">Ver contas fixas</button></span></span></div>';
}
function lancarLuz() {
  var r = S.envioRef || S.ref, el = document.getElementById('luzEnvio'), luz = el ? lerValor(el.value) : null;
  if (!(luz > 0)) { toast('Digite o valor da luz.'); return; }
  comCarga('Lançando a luz…', api('lancarFixos', { ano: r.ano, mes: r.mes, luz: luz, simular: false })).then(function () {
    toast('Luz lançada: ' + brl(luz) + '.'); S.fixos = null; S.lanc = null; S.rascSit = null; limparCachePainel(); render();
  }).catch(function () { });
}

// ------------------------------------------------------------------ manual

function telaManual() {
  var r = S.envioRef || S.ref;
  var h = topo('Lançamentos manuais', nomeMes(r), seletorMes('mesEnvio', r, [S.proximo]));
  if (!S.fixos && S.falhou.fixos) return h + telaFalhou('fixos');
  if (!S.fixos && !S.ocupado) { carregarUmaVez('fixos', 'Conferindo as contas fixas…', function () { return api('fixosDoMes', { ano: r.ano, mes: r.mes }); }, function (f) { S.fixos = f; }); return h + '<div class="carregando"><div class="roda"></div>Conferindo as contas fixas…</div>'; }
  if (S.ocupado) return h + caixaCarga();
  h += caixaErro();
  var f = S.fixos, faltam = f.fixos.filter(function (x) { return !x.lancado; });
  h += '<div class="card">' + cab('Casa · contas fixas de ' + MESES[r.mes - 1].toLowerCase(), faltam.length ? faltam.length + ' para lançar' : 'todas lançadas', true) +
    f.fixos.map(function (x) {
      if (S.editFixo === x.nome) return '<div class="linha-valor" style="gap:8px"><span>' + esc(x.nome) + ' · só neste mês</span><span style="display:flex;gap:6px"><input id="fixoValor" inputmode="decimal" value="' + num(x.valor, 2) + '" style="max-width:100px">' +
        '<button class="botao peq" data-a="salvarFixo" data-v="' + esc(x.nome) + '">Salvar</button><button class="botao sec peq" data-a="editarFixo" data-v="">×</button></span></div>';
      return '<div class="linha-valor"><span>' + (x.lancado ? '<span class="ok">✓</span> ' : '') + esc(x.nome) + (x.lancado && x.valor !== x.padrao ? ' <small class="suave">(padrão ' + brl(x.padrao) + ')</small>' : '') + '</span><span>' + brl(x.valor) +
        (x.lancado && x.linha ? ' <button class="lapis" data-a="editarFixo" data-v="' + esc(x.nome) + '" aria-label="Mudar o valor só neste mês">✎</button>' : '') + '</span></div>';
    }).join('');
  if (f.luz.pedir) {
    h += f.luz.lancado != null ? '<div class="linha-valor"><span><span class="ok">✓</span> Luz</span><span>' + brl(f.luz.lancado) + '</span></div>'
      : '<label class="campo">Luz · falta o valor' + (f.luz.media12 ? ' (média 12m ' + brl(f.luz.media12) + ')' : '') + '<input id="luz" inputmode="decimal" placeholder="R$ 0,00"></label>';
  }
  if (faltam.length || f.luz.lancado == null) h += '<button class="botao" data-a="lancarFixos">' + (faltam.length ? 'Lançar contas fixas' : 'Lançar luz') + '</button>';
  h += '<span class="suave" style="font-size:12px">As fixas entram sozinhas no 1º acesso do mês (menos a luz). ✎ muda o valor só neste mês; o padrão fica em Ajustes.</span></div>';

  var m = S.manual;
  var chips = function (campo, ops) { return '<div class="chips peq rolar">' + ops.map(function (o) { return '<button class="chip ' + (String(m[campo]) === String(o[0]) ? 'ativo' : '') + '" data-a="manual" data-v="' + campo + ':' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div>'; };
  var pessoas = m.quemPagou === 'Trindade' ? [['Família', 'Família'], ['Trindade', 'Trindade'], ['Thuany', 'Thuany']] : [['Família', 'Família'], ['Thuany', 'Thuany'], ['Mãe Thuany', 'Mãe Thuany'], ['Trindade', 'Trindade']];
  var formas = m.quemPagou === 'Trindade' ? [['Dinheiro', 'Dinheiro'], ['Pix', 'Pix'], ['Santander', 'Santander']] : [['Dinheiro', 'Dinheiro'], ['Pix', 'Pix'], ['Cartão', 'Cartão']];
  var pessoalMeu = m.quemPagou === 'Trindade' && m.pessoa === 'Trindade';
  var parc = '<select id="m-parc" data-c="manualParc" aria-label="Parcelas">' + [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(function (n) { return '<option value="' + n + '"' + (m.parcelas === n ? ' selected' : '') + '>' + (n === 1 ? '1x · à vista' : n + 'x') + '</option>'; }).join('') + '</select>';
  h += '<div class="card">' + cab('Lançamento manual', 'dinheiro, Pix ou cartão', true) +
    '<div class="duas"><label class="campo">Valor<input id="m-valor" inputmode="decimal" placeholder="R$ 0,00"></label><label class="campo">Data<input id="m-data" type="date" value="' + (m.data || hojeISO()) + '" data-c="manualData"></label></div>' +
    '<label class="campo">Descrição<input id="m-desc" placeholder="Ex.: Feira de domingo"></label>' +
    '<label class="campo">Quem pagou</label>' + chips('quemPagou', [['Trindade', 'Trindade'], ['Thuany', 'Thuany']]) +
    '<label class="campo">Forma de pagamento</label>' + chips('forma', formas) +
    '<label class="campo">De quem é</label>' + chips('pessoa', pessoas) +
    (m.pessoa === 'Família' ? '<label class="campo">Categoria da família<select id="m-cat">' + opcoesCategorias(m.categoria, 'Escolher categoria') + '</select></label>' : '') +
    (pessoalMeu ? '<label class="campo">Categoria pessoal<select id="m-cat">' + opcoesPessoais(m.categoria, 'Escolher categoria') + '</select></label>' : '') +
    (((S.config && S.config.eventos) || []).length ? (function () {
      var dono = m.pessoa === 'Família' ? 'Família' : m.pessoa === 'Trindade' ? 'Trindade' : 'Thuany';
      var ev = m.evento != null ? m.evento : eventoDaData(m.data || hojeISO(), dono);
      return '<div class="duas"><label class="campo">Evento<select id="m-evento">' + opcoesEventos(ev) + '</select></label>' +
        (ev ? '<label class="campo">Macro da viagem<select id="m-macro">' + opcoesMacros(m.macro || macroSugerida('', m.categoria)) + '</select></label>' : '<span></span>') + '</div>';
    })() : '') +
    '<label class="campo">Parcelas' + parc + '</label>' +
    '<span class="suave" style="font-size:12px;line-height:1.45">' + explicaManual(m) + '</span>' +
    '<button class="botao" data-a="salvarManual">Salvar lançamento</button></div>';
  return h;
}
function explicaManual(m) {
  var parc = m.parcelas > 1 ? ' As ' + m.parcelas + ' parcelas entram uma em cada mês, a partir deste.' : '';
  var tri = m.forma === 'Santander' ? ' Aparece com o selo SAN·TRI (seu Santander).' : '';
  if (m.quemPagou === 'Trindade') {
    if (m.pessoa === 'Família') return 'Vai para os gastos da família (aba ANO) e entra no rateio: a Thuany paga metade.' + tri + parc;
    if (m.pessoa === 'Trindade') return 'Vai para a sua aba Pessoal Trindade, na categoria escolhida. Não entra no repasse.' + tri + parc;
    return 'Vai para a família como gasto da Thuany (PESSOAL THUANY). Ela te repassa o valor inteiro.' + tri + parc;
  }
  if (m.pessoa === 'Família') return 'Vai para a planilha da Thuany como gasto da família e entra no rateio: você paga metade.' + parc;
  if (m.pessoa === 'Trindade') return 'Vai para a planilha da Thuany como "Só Trindade": você devolve o valor inteiro (desconta do repasse) e aparece na sua tela pessoal.' + parc;
  return 'Vai para a planilha da Thuany, só informativo: não entra no repasse.' + parc;
}
function dataCurta(iso) { var p = String(iso || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0].slice(2) : iso; }
function hojeISO() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function lerValor(s) { s = String(s || '').replace(/[R$\s]/g, ''); if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); var n = parseFloat(s); return isFinite(n) ? Math.round(n * 100) / 100 : NaN; }

function salvarManual() {
  var m = S.manual, r = S.envioRef || S.ref;
  var valor = lerValor(document.getElementById('m-valor').value), desc = document.getElementById('m-desc').value.trim();
  var d = document.getElementById('m-data').value.split('-');
  var precisaCat = m.pessoa === 'Família' || (m.pessoa === 'Trindade' && m.quemPagou === 'Trindade');
  var cat = precisaCat ? (document.getElementById('m-cat') || {}).value : '';
  var ev = document.getElementById('m-evento') ? document.getElementById('m-evento').value : '', ma = ev && document.getElementById('m-macro') ? document.getElementById('m-macro').value : '';
  if (!(valor > 0) || !desc || (precisaCat && !cat)) { toast('Preencha valor, descrição' + (precisaCat ? ' e categoria' : '') + '.'); return; }
  var dados = { ano: r.ano, mes: r.mes, quemPagou: m.quemPagou, pessoa: m.pessoa, descricao: desc, valor: valor, data: d[2] + '/' + d[1] + '/' + d[0],
    categoria: cat, parcelas: m.parcelas, forma: m.forma, evento: ev, macro: ma };
  comCarga('Conferindo…', api('lancarManual', Object.assign({ simular: true }, dados))).then(function (sim) {
    if (sim.duplicados && sim.duplicados.length && !confirm('Parece que este lançamento já existe. Lançar mesmo assim?')) return;
    if (sim.duplicados && sim.duplicados.length) dados.forcar = true;
    return comCarga('Gravando…', api('lancarManual', Object.assign({ simular: false }, dados))).then(function (res) {
      toast('Lançado em ' + MESES[r.mes - 1].toLowerCase() + '.' + (res && res.aviso ? ' ' + res.aviso : ''));
      S.manual.categoria = ''; S.manual.evento = null; S.manual.macro = ''; S.fixos = null; S.lanc = null; render();
    });
  }).catch(function () { });
}
function salvarFixo(el) {
  var r = S.envioRef || S.ref, nome = el.getAttribute('data-v'), x = S.fixos.fixos.filter(function (f) { return f.nome === nome; })[0];
  var v = lerValor(document.getElementById('fixoValor').value);
  if (!(v > 0)) { toast('Valor inválido.'); return; }
  comCarga('Mudando ' + nome + '…', api('editarFixoDoMes', { ano: r.ano, mes: r.mes, linha: x.linha, nome: x.nome, estab: x.estab, valor: v })).then(function () {
    toast(nome + ': ' + brl(v) + ' em ' + MESES[r.mes - 1].toLowerCase() + '.'); S.editFixo = null; S.fixos = null; S.lanc = null; limparCachePainel(); render();
  }).catch(function () { });
}
function lancarFixos() {
  var r = S.envioRef || S.ref, el = document.getElementById('luz'), luz = el ? lerValor(el.value) : null;
  if (el && el.value && !(luz > 0)) { toast('Valor da luz inválido.'); return; }
  comCarga('Lançando as contas fixas…', api('lancarFixos', { ano: r.ano, mes: r.mes, luz: luz > 0 ? luz : null, simular: false })).then(function (res) {
    toast(res.aGravar + ' conta(s) lançada(s)' + (res.duplicados.length ? ' · ' + res.duplicados.length + ' já estavam' : '') + '.'); S.fixos = null; S.lanc = null; render();
  }).catch(function () { });
}

// ------------------------------------------------------------------ ajustes

function telaAjustes() {
  var c = S.config;
  var h = topo('Configurações', 'Ajustes');
  if (S.ocupado) return h + caixaCarga();
  h += caixaErro();
  var linha = function (tit, sub, dir) { return '<div class="ajuste"><div class="meio"><span>' + tit + '</span>' + (sub ? '<small>' + sub + '</small>' : '') + '</div>' + dir + '</div>'; };
  var campo = function (chave, val, extra) { return '<input inputmode="decimal" data-c="cfgNum" data-v="' + chave + '" value="' + esc(val) + '"' + (extra || '') + '>'; };
  h += '<div class="card">' + cab('Aparência', 'cada um escolhe no seu aparelho', true) + '<div class="chips">' + [['dia', 'Dia'], ['noite', 'Noite'], ['auto', 'Automático']].map(function (t) {
    return '<button class="chip ' + (S.tema === t[0] ? 'ativo' : '') + '" data-a="temaFixo" data-v="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div></div>';
  // leitura automática do Gmail
  if (!S.emailEstado && !S.falhou.email) carregarUmaVez('email', 'Conferindo a leitura do e-mail…', function () { return api('estadoEmail', {}); }, function (e) { S.emailEstado = e; });
  var ee = S.emailEstado;
  h += '<div class="card">' + cab('Leitura automática do e-mail', 'Gmail: Nubank, XP ("xp"), Santander, prints ("extrato") e luz', true) +
    linha('Leitura automática', ee ? (ee.ultima ? 'última ' + esc(quandoCurto(ee.ultima).replace(/^em /, '')) : 'ainda não rodou') : '…',
      '<button class="chave ' + (ee && ee.ligada ? 'ligada' : '') + '" data-a="leituraAuto" role="switch" aria-checked="' + !!(ee && ee.ligada) + '"><i></i></button>') +
    '<span class="suave" style="font-size:12px">Do dia 23 ao fim do mês: a cada 3 horas. Nos outros dias: 1 vez, de manhã. O botão "Checar e-mail" no Enviar lê na hora. Nada é sobrescrito; e-mails lidos ganham o marcador "Orçamento/lido".</span></div>';
  // categorias pessoais da Thuany
  h += '<div class="card">' + cab('Categorias pessoais da Thuany', 'ficam no app; a planilha dela não muda', true) +
    '<div class="chips" style="flex-wrap:wrap;overflow:visible">' + listaCatThu().map(function (n) { return '<span class="chip">' + esc(n) + ' <button class="x-chip" data-a="catThuDel" data-v="' + esc(n) + '" aria-label="Tirar ' + esc(n) + '">×</button></span>'; }).join('') + '</div>' +
    '<div style="display:flex;gap:8px"><input id="novaCatThu" placeholder="Nova categoria" style="flex:1"><button class="botao peq" data-a="catThuAdd">Adicionar</button></div></div>';
  var chaveMes = S.ref.ano + '-' + String(S.ref.mes).padStart(2, '0');
  var invMes = (c.investimentos || {})[chaveMes];
  h += '<div class="card">' + cab('Repasse', 'Thuany → Trindade', true) +
    linha('Valor para investir', 'padrão de todo mês', campo('investimentoPadrao', num(c.investimentoPadrao, 2))) +
    linha('Investido em ' + mesCurto(S.ref), 'deixe vazio para usar o padrão', '<input inputmode="decimal" data-c="cfgInvMes" value="' + (invMes != null ? num(invMes, 2) : '') + '" placeholder="' + num(c.investimentoPadrao, 2) + '">') +
    linha('Guardado inicial', 'acumulado antes de ' + mesCurto({ ano: +String(c.guardadoDesde || '2026-12').slice(0, 4), mes: +String(c.guardadoDesde || '2026-12').slice(5) }) + '; daí em diante o painel soma o investido de cada mês', campo('guardadoInicial', num(c.guardadoInicial, 2))) + '</div>';
  h += '<div class="card">' + cab('Painel', 'como o app compara os meses', true) +
    linha('Alerta de variação', '“O que mudou” mostra a partir de', '<select data-c="cfgAlerta" style="width:110px">' + [0.05, 0.1, 0.15, 0.2].map(function (x) { return '<option value="' + x + '"' + (Math.abs(x - c.alertaVariacao) < 1e-9 ? ' selected' : '') + '>±' + Math.round(x * 100) + '%</option>'; }).join('') + '</select>') +
    linha('Média de referência', '', '<span class="suave">12 meses</span>') + '</div>';
  h += '<div class="card">' + cab('Casa · contas fixas', 'lançadas pelo botão da tela Manual', true) + (c.fixosCasa || []).map(function (f, i) {
    return '<div class="ajuste"><div class="meio" style="flex:1"><span>' + esc(f.nome) + '</span><small>' + esc(rotuloCat(f.categoria)) + '</small></div><input inputmode="decimal" data-c="cfgFixo" data-v="' + i + '" value="' + num(f.valor, 2) + '"><button class="x" data-a="tirarFixo" data-v="' + i + '" aria-label="Remover">×</button></div>';
  }).join('') + linha('Luz', 'pedir o valor todo mês', '<input type="checkbox" style="width:22px;min-height:22px" data-c="cfgLuz"' + (c.luzPedirTodoMes !== false ? ' checked' : '') + '>') +
    '<button class="botao sec peq" data-a="novoFixo">+ Nova conta fixa</button></div>';
  h += '<div class="card">' + cab('Regras de agrupamento', 'juntam vários itens numa linha do mês (Santander)', true) + (c.regrasAgrupamento || []).map(function (g, i) {
    return '<div class="ajuste"><div class="meio"><span>' + esc(g.padrao) + '</span><small>' + esc(g.nome) + '</small></div><button class="x" data-a="tirarRegra" data-v="' + i + '" aria-label="Remover">×</button></div>';
  }).join('') + linha('Mesmo estabelecimento no mesmo mês', 'vale para XP e Santander · parcelas nunca agrupam', '<input type="checkbox" style="width:22px;min-height:22px" data-c="cfgMesmo"' + (c.agruparMesmoEstabelecimento !== false ? ' checked' : '') + '>') +
    '<button class="botao sec peq" data-a="novaRegra">+ Nova regra</button></div>';
  h += '<div class="card">' + cab('Compromissos', 'próximos meses no painel', true) +
    linha('Avisar gastos sazonais', 'o que só aparece naquele mês do ano (IPVA, matrícula…)', '<input type="checkbox" style="width:22px;min-height:22px" data-c="cfgSaz"' + (c.sazonais !== false ? ' checked' : '') + '>') + '</div>';
  var sanfona = function (id, titulo, sub, corpo) {   // seção que abre e fecha (começa fechada)
    S.sanfonas = S.sanfonas || {}; var ab = !!S.sanfonas[id];
    return '<div class="card" style="gap:' + (ab ? '10px' : '0') + '"><button class="item clicavel" style="background:none;border:0;width:100%;text-align:left;padding:0" data-a="sanfona" data-v="' + id + '" aria-expanded="' + ab + '">' +
      '<div class="meio"><b>' + (ab ? '▾ ' : '▸ ') + titulo + '</b><small>' + sub + '</small></div></button>' + (ab ? corpo : '') + '</div>';
  };
  h += sanfona('palavras', 'Palavras-chave das sugestões · família', (c.palavrasChave || []).length + ' palavras · estabelecimento novo da XP cujo nome contém a palavra', (c.palavrasChave || []).map(function (g, i) {
    return '<div class="ajuste"><div class="meio"><span>' + esc(g.palavra) + '</span><small>' + esc(rotuloCat(g.categoria)) + '</small></div><button class="x" data-a="tirarPalavra" data-v="' + i + '" aria-label="Remover">×</button></div>';
  }).join('') + '<button class="botao sec peq" data-a="novaPalavra">+ Nova palavra-chave</button>');
  // pessoal do Trindade
  h += '<div class="card">' + cab('Categorias pessoais · Trindade', 'Nubank, dinheiro, Pix e Santander dele · não se misturam com as da família', true) + catsPessoais().map(function (g) {
    return '<div class="ajuste"><div class="meio"><span>' + esc(g) + '</span></div><span class="chips peq" style="flex:none"><button class="chip" data-a="renomearCatPes" data-v="' + esc(g) + '">Renomear</button>' +
      (g === 'Taxas' ? '' : '<button class="chip" data-a="tirarCatPes" data-v="' + esc(g) + '">Tirar</button>') + '</span></div>';
  }).join('') + '<span class="suave" style="font-size:12px">"Família" não é categoria: é a opção que manda o gasto para a ANO, com as categorias da família.</span>' +
    '<button class="botao sec peq" data-a="novaCatPes">+ Nova categoria pessoal</button></div>';
  h += '<div class="card">' + cab('Eventos', 'viagens e períodos: os gastos nessas datas, de quem estiver marcado, já vêm com o evento', true) + ((c.eventos || []).length ? c.eventos.map(function (e, i) {
    var vp = valePara(e);
    return '<div class="ajuste" style="flex-wrap:wrap"><div class="meio"><span>' + esc(e.nome) + '</span><small>' + esc(dataCurta(e.inicio)) + ' a ' + esc(dataCurta(e.fim)) + '</small></div><button class="x" data-a="tirarEvento" data-v="' + i + '" aria-label="Remover">×</button>' +
      '<div class="chips peq" style="width:100%"><span class="suave" style="font-size:12px;align-self:center">vale para</span>' + ['Trindade', 'Thuany', 'Família'].map(function (q) {
        return '<button class="chip ' + (vp.indexOf(q) >= 0 ? 'ativo' : '') + '" data-a="evValePara" data-v="' + i + ':' + q + '">' + q + '</button>'; }).join('') + '</div></div>';
  }).join('') : '<span class="suave" style="font-size:13px">Nenhum evento.</span>') + '<button class="botao sec peq" data-a="novoEvento">+ Novo evento</button></div>';
  h += sanfona('macros', 'Macros da viagem', macrosViagem().length + ' macros · em que foi gasto o dinheiro de um evento', macrosViagem().map(function (g, i) {
    return '<div class="ajuste"><div class="meio"><span>' + esc(g) + '</span></div>' + (g === 'Outros' ? '' : '<button class="x" data-a="tirarMacro" data-v="' + i + '" aria-label="Remover">×</button>') + '</div>';
  }).join('') + '<button class="botao sec peq" data-a="novaMacro">+ Nova macro</button>');
  h += sanfona('palavrasPes', 'Palavras-chave das sugestões · pessoal', (c.palavrasPessoais || []).length + ' palavras · gasto do Nubank cujo nome contém a palavra', (c.palavrasPessoais || []).map(function (g, i) {
    return '<div class="ajuste"><div class="meio"><span>' + esc(g.palavra) + '</span><small>' + esc(g.categoria) + '</small></div><button class="x" data-a="tirarPalavraPes" data-v="' + i + '" aria-label="Remover">×</button></div>';
  }).join('') + '<button class="botao sec peq" data-a="novaPalavraPes">+ Nova palavra-chave</button>');
  h += '<div class="card">' + cab('Regras aprendidas', 'criadas nas revisões', true) + ((c.regrasAprendidas || []).length ? c.regrasAprendidas.map(function (g, i) {
    return '<div class="ajuste"><div class="meio"><span>' + esc(g.padrao) + '</span><small>' + esc(g.pessoa) + (g.categoria ? ' · ' + esc(rotuloCat(g.categoria)) : '') + '</small></div><button class="x" data-a="tirarAprendida" data-v="' + i + '" aria-label="Remover">×</button></div>';
  }).join('') : '<span class="suave" style="font-size:13px">Nenhuma ainda. Marque “Lembrar” na revisão.</span>') + '</div>';
  h += sanfona('nomesTh', 'Nomes amigáveis · planilha da Thuany', (c.nomesThuany || []).length + ' nomes · o que vem na fatura → o que vai para a planilha', ((c.nomesThuany || []).length ? c.nomesThuany.map(function (g, i) {
    return '<div class="ajuste"><div class="meio"><span>' + esc(g.nome) + '</span><small>' + esc(g.padrao) + '</small></div><button class="chip peq-chip" data-a="editarNomeTh" data-v="' + i + '">Editar</button><button class="x" data-a="tirarNomeTh" data-v="' + i + '" aria-label="Remover">×</button></div>';
  }).join('') : '<span class="suave" style="font-size:13px">Nenhum ainda.</span>') + '<span class="suave" style="font-size:12px">O app lembra sozinho quando você digita um nome amigável na revisão.</span>');
  // categorias
  h += '<div class="card">' + cab('Categorias', 'lista oficial da Val_Unicos', true);
  if (!S.cats) h += '<button class="botao sec peq" data-a="verCategorias">Gerenciar categorias</button>';
  else {
    h += S.cats.filter(function (c) { return c.nome; }).map(function (c, i) {
      return '<div class="ajuste"><div class="meio"><span>' + esc(rotuloCat(c.nome)) + '</span><small>' + (c.familia ? 'família · entra no rateio' : 'fora do rateio') + (c.original ? '' : ' · criada pelo app') + '</small></div>' +
        (c.protegida ? '<span class="suave" style="font-size:12px">fixa</span>' : '<span class="chips peq" style="flex:none"><button class="chip" data-a="renomearCat" data-v="' + esc(c.nome) + '">Renomear</button>' +
          (c.original ? '' : '<button class="chip" data-a="excluirCat" data-v="' + esc(c.nome) + '">Apagar</button>') + '</span>') + '</div>';
    }).join('');
    var vagas = (S.cats.filter(function (c) { return c.vagas != null; })[0] || {}).vagas;
    h += '<span class="suave" style="font-size:12px">' + vagas + ' vaga(s) para categorias novas. As que já existiam têm quadro no Relatorio: podem ser renomeadas, não apagadas.</span>' +
      (vagas ? '<button class="botao sec peq" data-a="novaCat">+ Nova categoria</button>' : '');
  }
  h += '</div>';
  // planilhas
  h += '<div class="card">' + cab('Planilhas', 'manutenção (simula antes de aplicar)', true) +
    linha('Conferir o dicionário', 'Val_Unicos: nome/categoria de cada chave no lugar certo', '<button class="botao sec peq" data-a="conferirDic">Conferir</button>') +
    linha('Virada para ' + (new Date().getFullYear() + 1), 'cria ANO' + String(new Date().getFullYear() + 1).slice(2) + ' e Lançamentos' + String(new Date().getFullYear() + 1).slice(2) + ' com as parcelas que continuam', '<button class="botao sec peq" data-a="virada">Ver</button>') + '</div>';
  // desempenho
  h += '<div class="card">' + cab('Desempenho', 'tempo de cada abertura, em segundos', true) + ((S.tempos || []).length ? S.tempos.map(function (t) {
    var seg = function (ms) { return ms == null || ms === '' ? '—' : num(ms / 1000, 1); };
    return '<div class="ajuste"><div class="meio"><span>' + esc(t.o) + ' · ' + esc(t.quando) + '</span><small>' + (t.cache ? 'planilhas da memória' : 'leu as planilhas: XP ' + seg(t.lerXP) + ' s · Thuany ' + seg(t.lerThuany) + ' s · pessoal ' + seg(t.lerPessoal) + ' s') +
      ' · login ' + seg(t.login) + ' s' + (t.config != null ? ' · ajustes ' + seg(t.config) + ' s' : '') + ' · cálculo ' + seg(t.calcular) + ' s' + (t.situacao != null ? ' · ícones ' + seg(t.situacao) + ' s' : '') +
      ' · servidor ' + seg(t.total) + ' s · internet e Apps Script acordar ' + seg(Math.max(0, (t.tela || 0) - (t.total || 0))) + ' s</small></div><b class="v">' + seg(t.tela) + ' s</b></div>';
  }).join('') + '<span class="suave" style="font-size:12px">O número da direita é o total visto por você: inclui a internet e o tempo do Apps Script acordar.</span>' : '<span class="suave" style="font-size:13px">Abra o painel para medir.</span>') + '</div>';
  h += '<div class="card">' + cab('Conta', '', true) + linha(esc(S.usuario.nome), esc(S.usuario.email), '<button class="botao sec peq" data-a="sair">Sair</button>') +
    '<span class="suave" style="font-size:12px">Versão ' + esc(S.usuario.versao) + (MOCK ? ' · modo demonstração (dados fictícios)' : '') + '</span></div>';
  return h;
}
var salvarCfgTimer = null, cfgPendente = {};
function listaCatThu() { return (S.config.categoriasThuany || (S.painel && S.painel.pessoalThuany && S.painel.pessoalThuany.categoriasLista) || []).slice(); }
function salvarCfg(parcial) {
  Object.assign(cfgPendente, parcial); Object.assign(S.config, parcial);
  clearTimeout(salvarCfgTimer);
  salvarCfgTimer = setTimeout(function () {
    var d = cfgPendente; cfgPendente = {};
    api('salvarConfig', d).then(function (c) { var fam = S.config.categoriasFamilia; S.config = c; S.config.categoriasFamilia = fam; toast('Ajustes salvos'); })
      .catch(function (e) { toast('Não salvou: ' + e.message); });
  }, 700);
}

// ------------------------------------------------------------------ folha (janela)

function folha(html) { fecharFolha(); var f = document.createElement('div'); f.className = 'fundo'; f.id = 'fundo'; f.innerHTML = '<div class="folha" role="dialog">' + html + '</div>'; document.body.appendChild(f); }
function fecharFolha() { var f = document.getElementById('fundo'); if (f) f.remove(); }

// ------------------------------------------------------------------ eventos

var ACOES = {
  abrirSub: function (el) { var n = el.getAttribute('data-v'); S.abertosSub = S.abertosSub || {}; S.abertosSub[n] = !S.abertosSub[n]; render(); },
  classThu: function () { S.classThu = true; S.classSel = {}; render(); window.scrollTo(0, 0); },
  fecharClassThu: function () { S.classThu = false; render(); },
  salvarClassThu: function () {
    var pt = S.painel.pessoalThuany, itens = pt.aClassificar.map(function (it) {
      var k = it.aba + '|' + it.linha, c = S.classSel[k] != null ? S.classSel[k] : it.sugestao;
      return { aba: it.aba, linha: it.linha, descricao: it.descricao, categoria: c };
    }).filter(function (it) { return it.categoria; });
    if (!itens.length) { toast('Escolha ao menos uma categoria.'); return; }
    comCarga('Salvando ' + itens.length + ' categorias…', api('salvarCatThuany', { itens: itens })).then(function () {
      S.classThu = false; toast('Categorias salvas.'); trocarMesPainel(S.painel.ref.ano, S.painel.ref.mes);
    }, function () { render(); });
  },
  parcelaDecidir: function (el, ev) {
    if (ev) ev.preventDefault();
    var p = el.getAttribute('data-v').split(':'), i = S.rev.thuany.itens[+p[0]], sp = i.parcelaSuspeita;
    i.parcelaDecidida = p[1];
    i.decisao = p[1] === 'sugerida' && sp.prevista ? 'remover' : 'lancar';   // parcela já prevista na planilha: não grava nada
    aplicarParcela(i); mudouItem(i); render();
  },
  tirarNomeTh: function (el) { var l = (S.config.nomesThuany || []).slice(); l.splice(+el.getAttribute('data-v'), 1); salvarCfg({ nomesThuany: l }); render(); },
  editarNomeTh: function (el) {
    var l = (S.config.nomesThuany || []).map(function (x) { return Object.assign({}, x); }), k = +el.getAttribute('data-v');
    var n = prompt('Nome amigável para ' + l[k].padrao + ':', l[k].nome); if (n == null || !n.trim()) return;
    l[k].nome = n.trim(); salvarCfg({ nomesThuany: l }); render();
  },
  lancarDaTela: function () { lancarDaTela(); },
  abrirColeta: function (el, ev) { ev.preventDefault(); abrirColeta(el.getAttribute('data-v')); },
  copiarColeta: function (el) { var n = document.getElementById('txt-' + el.getAttribute('data-v')); if (n) copiarTexto(n.textContent); },
  conferirColeta: function (el) { conferirColeta(el.getAttribute('data-v') === 'aceitar'); },
  recomecarColeta: function () { S.coleta.textos = []; S.coleta.problema = null; S.coleta.rascunho = ''; S.erro = null; render(); },
  fecharColeta: function () { S.coleta = null; S.erro = null; render(); },
  aba: function (el) {
    if (S.aba === 'revisao') salvarRascunho();
    var de = S.aba, para = el.getAttribute('data-v');
    S.envioRef = S.ref;   // um mês só para o app inteiro
    S.aba = para; S.falhou = {}; S.erro = null; if (S.aba === 'enviar') S.rascSit = null; if (S.aba !== 'revisao') S.resultado = null; if (S.aba === 'lancamentos') S.lancFiltro.grupo = null; render(); window.scrollTo(0, 0); },
  tema: function () { S.tema = temaEfetivo() === 'noite' ? 'dia' : 'noite'; gravarLocal('tema', S.tema); aplicarTema(); render(); },
  temaFixo: function (el) { S.tema = el.getAttribute('data-v'); gravarLocal('tema', S.tema); aplicarTema(); render(); },
  visao: function (el) { S.visao = el.getAttribute('data-v'); render(); },
  abrirGrupo: function (el) { var n = el.getAttribute('data-v'); S.abertos[n] = !S.abertos[n]; render(); },
  compSel: function (el) { S.compSel = +el.getAttribute('data-v'); render(); },
  verLanc: function (el) { S.aba = 'lancamentos'; S.lancFiltro = { origem: 'Todos', pessoa: 'Todas', grupo: el.getAttribute('data-v') }; render(); window.scrollTo(0, 0); },
  irEnviar: function () { S.envioRef = S.ref; S.aba = 'enviar'; S.fixos = null; S.rascSit = null; render(); window.scrollTo(0, 0); },
  desfazer: function () {
    comCarga('Conferindo o último lançamento…', api('desfazer', { simular: true })).then(function (u) {
      var lista = u.itens.map(function (i) { return '<div class="linha-valor"><span>' + selo(i.destino === 'XP' ? 'XP' : i.destino === 'PESSOAL' ? 'NU' : 'SAN') + ' ' + esc(i.descricao) + ' <small>linha ' + i.linha + '</small>' +
        (i.ok ? '' : ' <span class="alta">· mudou na planilha</span>') + '</span><span>' + brl(i.valor) + '</span></div>'; }).join('');
      folha('<h3>Desfazer o último lançamento</h3><span class="suave" style="font-size:13px">Lançado ' + esc(quandoCurto(u.quando)) + ' por ' + esc(u.quem) + ' · ' + u.itens.length + ' linha(s)</span>' +
        '<div class="caixa" style="max-height:40vh;overflow-y:auto">' + lista + '</div>' +
        (u.problemas ? '<div class="erro-box">' + u.problemas + ' linha(s) não estão mais como o app gravou. Por segurança, nada será apagado. Corrija na planilha.</div><button class="botao sec" data-a="fecharFolha">Fechar</button>'
          : '<span class="suave" style="font-size:12px">Essas linhas saem da planilha e os itens voltam a ficar pendentes na revisão do mês (se o rascunho ainda existir).</span>' +
            '<button class="botao pend" data-a="confirmarDesfazer">Desfazer ' + u.itens.length + ' linha(s)</button><button class="botao sec" data-a="fecharFolha">Cancelar</button>'));
    }, function () { });
  },
  confirmarDesfazer: function () {
    fecharFolha();
    comCarga('Desfazendo…', api('desfazer', { simular: false })).then(function (u) {
      toast('Desfeito: ' + u.itens.length + ' linha(s) apagada(s)' + (u.voltaramAoRascunho ? ' · ' + u.voltaramAoRascunho + ' de volta à revisão' : '') + '.');
      S.lanc = null; S.rascSit = null; render();
    }, function () { });
  },
  redefLancado: function (el) { var r = S.rev, i = r.lancados[+el.getAttribute('data-v')]; abrirRedefinir({ item: i, chave: i.chave, revAno: r.ano, revMes: r.mes }); },
  redefLanc: function () { var i = S.lanc.itens.filter(function (x) { return x.id === S.lancAberto; })[0]; if (i) abrirRedefinir({ item: i, destino: i.destino, ano: S.ref.ano, linha: i.linha }); },
  redefPessoa: function (el) { var cat = document.getElementById('rd-cat'), ev = document.getElementById('rd-ev'), ma = document.getElementById('rd-ma'); if (ev) S.redef.evento = ev.value; if (ma) S.redef.macro = ma.value;
    var p = el.getAttribute('data-v'); if (p !== S.redef.pessoa) { S.redef.pessoa = p; S.redef.categoria = ''; } else if (cat) S.redef.categoria = cat.value; desenharRedefinir(); },
  salvarRedef: salvarRedefinir,
  nada: function () { },
  eventoRev: function (el) {   // evento de um item da XP já conhecido (lista recolhida)
    var p = el.getAttribute('data-v').split(':'), i = S.rev.xp.itens[+p[1]]; S.evRev = i;
    folha('<h3>Evento · ' + esc(i.nome || i.estabelecimento) + '</h3><div class="duas"><label class="campo">Evento<select id="er-ev">' + opcoesEventos(i.evento) + '</select></label>' +
      '<label class="campo">Macro da viagem<select id="er-ma">' + opcoesMacros(i.macro || macroSugerida(i.nome || i.estabelecimento, i.categoria)) + '</select></label></div>' +
      '<button class="botao" data-a="salvarEventoRev">Salvar</button><button class="botao sec" data-a="fecharFolha">Cancelar</button>');
  },
  salvarEventoRev: function () {
    var i = S.evRev; i.evento = document.getElementById('er-ev').value; i.macro = i.evento ? document.getElementById('er-ma').value : '';
    i.eventoManual = true; i.macroManual = true; fecharFolha(); mudouItem(i); render();
  },
  eventoLanc: function () {
    var i = S.lanc.itens.filter(function (x) { return x.id === S.lancAberto; })[0]; if (!i) return; S.evLanc = i;
    folha('<h3>Evento · ' + esc(semParcelaUnica(i.descricao)) + '</h3><div class="duas"><label class="campo">Evento<select id="el-ev">' + opcoesEventos(i.evento) + '</select></label>' +
      '<label class="campo">Macro da viagem<select id="el-ma">' + opcoesMacros(i.macro || macroSugerida(i.descricao, i.categoria)) + '</select></label></div>' +
      '<button class="botao" data-a="salvarEventoLanc">Salvar</button><button class="botao sec" data-a="fecharFolha">Cancelar</button>');
  },
  salvarEventoLanc: function () {
    var i = S.evLanc, ev = document.getElementById('el-ev').value, ma = ev ? document.getElementById('el-ma').value : ''; fecharFolha();
    comCarga('Salvando…', api('definirEvento', { destino: i.destino, ano: S.ref.ano, linha: i.linha, evento: ev, macro: ma })).then(function (r) { toast('Feito · ' + r.alcance); S.lanc = null; render(); }, function () { });
  },
  tentarDeNovo: function (el) { delete S.falhou[el.getAttribute('data-v')]; S.erro = null; render(); },
  limparGrupo: function () { S.lancFiltro.grupo = null; render(); },
  filtroOrigem: function (el) { S.lancFiltro.origem = el.getAttribute('data-v'); render(); },
  filtroPessoa: function (el) { S.lancFiltro.pessoa = el.getAttribute('data-v'); render(); },
  abrirLanc: function (el, ev) { if (ev.target.closest('[data-a="editarLanc"]')) return; var id = el.getAttribute('data-v'); S.lancAberto = S.lancAberto === id ? null : id; render(); },
  editarLanc: function (el) { editarLanc(el.getAttribute('data-v')); },
  salvarEdicao: function (el) { salvarEdicao(el.getAttribute('data-v')); },
  escolherChip: function (el) { el.parentNode.querySelectorAll('.chip').forEach(function (c) { c.classList.remove('ativo'); }); el.classList.add('ativo'); },
  fecharFolha: fecharFolha,
  limparArq: function (el, ev) { ev.preventDefault(); var t = el.getAttribute('data-v'); if (t === 'prints' || t === 'maisPrints') S.envio[t] = []; else S.envio[t] = null; render(); },
  lerFontes: lerFontes,
  abrirRevisao: function () { abrirRevisao(false); },
  sairRevisao: function () { salvarRascunho(); S.aba = 'enviar'; S.rascSit = null; S.resultado = null; render(); window.scrollTo(0, 0); },
  mostrarLeitura: function () { S.rev.mostrarLeitura = !S.rev.mostrarLeitura; render(); },
  mostrarLancados: function () { S.rev.mostrarLancados = !S.rev.mostrarLancados; render(); },
  concluirRev: function () { lancarRev(true); },
  descartarRasc: function () {
    if (!confirm('Apagar as leituras e todas as escolhas deste mês? O que já foi lançado continua nas planilhas.')) return;
    var r = S.rev; S.revSujo = {}; clearTimeout(TIMER_RASC);
    comCarga('Descartando…', api('descartarRascunho', { ano: r.ano, mes: r.mes })).then(function () { S.rev = null; S.rascSit = null; S.aba = 'enviar'; render(); });
  },
  registrarRepasse: function () {
    var p = S.painel, r = p.repasse, f = p.repasseFeito, sf = sentido(r.final);
    folha('<h3>Repasse feito · ' + nomeMes(p.ref) + '</h3><span class="suave" style="font-size:13px">' + sf.rotulo + ' · calculado ' + brl(Math.abs(r.final)) + '</span>' +
      '<div class="duas"><label class="campo">Valor<input id="rp-v" inputmode="decimal" value="' + num(f ? f.valor : Math.abs(r.final), 2) + '"></label><label class="campo">Data<input id="rp-d" type="date" value="' + hojeISO() + '"></label></div>' +
      '<button class="botao" data-a="salvarRepasse">Salvar</button>' + (f ? '<button class="botao sec" data-a="apagarRepasse">Apagar registro</button>' : '') + '<button class="botao sec" data-a="fecharFolha">Cancelar</button>');
  },
  salvarRepasse: function () {
    var val = lerValor(document.getElementById('rp-v').value), d = document.getElementById('rp-d').value.split('-'), p = S.painel;
    if (!(val >= 0)) { toast('Valor inválido.'); return; }
    fecharFolha();
    comCarga('Salvando…', api('registrarRepasse', { ano: p.ref.ano, mes: p.ref.mes, valor: val, data: d[2] + '/' + d[1] + '/' + d[0], sentido: sentido(p.repasse.final).rotulo }))
      .then(function (x) { p.repasseFeito = x; render(); });
  },
  apagarRepasse: function () { var p = S.painel; fecharFolha(); comCarga('Apagando…', api('registrarRepasse', { ano: p.ref.ano, mes: p.ref.mes, valor: '' })).then(function () { p.repasseFeito = null; render(); }); },
  decisao: function (el) { var p = el.getAttribute('data-v').split(':'); var lista = p[0] === 'xp' ? S.rev.xp.itens : p[0] === 'nu' ? S.rev.nu.itens : S.rev.thuany.itens; lista[+p[1]].decisao = p[2]; mudouItem(lista[+p[1]]); render(); },
  mostrarPrevistas: function () { S.rev.mostrarPrevistas = !S.rev.mostrarPrevistas; render(); },
  mostrarProntos: function () { S.rev.mostrarProntos = !S.rev.mostrarProntos; render(); },
  mostrarNuProntos: function () { S.rev.mostrarNuProntos = !S.rev.mostrarNuProntos; render(); },
  revNuPessoa: function (el) { var p = el.getAttribute('data-v').split(':'), i = S.rev.nu.itens[+p[0]]; if (i.pessoa !== p[1]) { i.pessoa = p[1]; i.categoria = ''; i.mexido = true; } mudouItem(i); render(); },
  revPessoa: function (el) { var p = el.getAttribute('data-v').split(':'); var i = S.rev.thuany.itens[+p[0]]; i.pessoa = p[1]; mudouItem(i); render(); },
  lancarRev: function () { lancarRev(false); },   // (o clique passaria o botão como 1º argumento e viraria "só concluir")
  irPendente: function () {
    var el = document.querySelector('.rev-item.pendente'); if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    var campo = el.querySelector('select, .chips'); if (campo && campo.focus) setTimeout(function () { campo.focus(); }, 400);
  },
  verPainelLancado: function () { var r = S.rev; S.resultado = null; S.rev = null; S.aba = 'painel'; S.visao = 'familia'; carregarInicio({ ano: r.ano, mes: r.mes }); },
  manual: function (el) {
    var p = el.getAttribute('data-v').split(':'); var catEl = document.getElementById('m-cat'); if (catEl) S.manual.categoria = catEl.value;
    var evEl = document.getElementById('m-evento'); if (evEl) S.manual.evento = evEl.value;
    keepCampos(function () { S.manual[p[0]] = p[0] === 'parcelas' ? +p[1] : p[1];
      if (p[0] === 'quemPagou') {
        if (S.manual.quemPagou === 'Trindade' && S.manual.pessoa === 'Mãe Thuany') S.manual.pessoa = 'Família';
        S.manual.forma = S.manual.quemPagou === 'Trindade' ? (S.manual.forma === 'Cartão' ? 'Santander' : S.manual.forma) : (S.manual.forma === 'Santander' ? 'Cartão' : S.manual.forma);
      }
      if (p[0] === 'pessoa' || p[0] === 'quemPagou') { S.manual.categoria = ''; S.manual.evento = null; S.manual.macro = ''; }
      render(); });
  },
  salvarManual: salvarManual,
  lancarFixos: lancarFixos,
  lancarLuz: lancarLuz,
  checarEmail: checarEmail,
  leituraAuto: function () {
    var lig = !(S.emailEstado && S.emailEstado.ligada);
    comCarga(lig ? 'Ligando a leitura automática…' : 'Desligando…', api('configurarLeituraAuto', { ligar: lig })).then(function (e) { S.emailEstado = e; toast(lig ? 'Leitura automática ligada.' : 'Leitura automática desligada.'); render(); }, function () { render(); });
  },
  catThuAdd: function () {
    var el = document.getElementById('novaCatThu'), n = el && el.value.trim(); if (!n) return;
    var l = listaCatThu(); if (l.some(function (c) { return c.toLowerCase() === n.toLowerCase(); })) { toast('Já existe.'); return; }
    salvarCfg({ categoriasThuany: l.concat([n]) }); render();
  },
  catThuDel: function (el) { var n = el.getAttribute('data-v'); salvarCfg({ categoriasThuany: listaCatThu().filter(function (c) { return c !== n; }) }); render(); },
  salvarFixo: salvarFixo,
  editarFixo: function (el) { S.editFixo = el.getAttribute('data-v') || null; render(); },
  editarInvest: function () { S.aba = 'ajustes'; render(); window.scrollTo(0, 0); },
  tirarFixo: function (el) { var l = S.config.fixosCasa.slice(); l.splice(+el.getAttribute('data-v'), 1); salvarCfg({ fixosCasa: l }); render(); },
  novoFixo: function () {
    folha('<h3>Nova conta fixa</h3><label class="campo">Nome<input id="nf-nome"></label><label class="campo">Valor<input id="nf-valor" inputmode="decimal"></label><label class="campo">Categoria<select id="nf-cat">' + opcoesCategorias('DESPESAS CASA') + '</select></label>' +
      '<button class="botao" data-a="salvarNovoFixo">Adicionar</button><button class="botao sec" data-a="fecharFolha">Cancelar</button>');
  },
  salvarNovoFixo: function () {
    var n = document.getElementById('nf-nome').value.trim(), val = lerValor(document.getElementById('nf-valor').value), c = document.getElementById('nf-cat').value;
    if (!n || !(val > 0)) { toast('Preencha nome e valor.'); return; }
    fecharFolha(); salvarCfg({ fixosCasa: S.config.fixosCasa.concat([{ nome: n, valor: val, categoria: c }]) }); render();
  },
  tirarRegra: function (el) { var l = S.config.regrasAgrupamento.slice(); l.splice(+el.getAttribute('data-v'), 1); salvarCfg({ regrasAgrupamento: l }); render(); },
  novaRegra: function () {
    folha('<h3>Nova regra de agrupamento</h3><label class="campo">Padrão (use * para “qualquer coisa” e | para “ou”)<input id="nr-p" placeholder="*NETFLIX*"></label>' +
      '<label class="campo">Nome da linha ({MES} vira o mês)<input id="nr-n" placeholder="Netflix"></label><button class="botao" data-a="salvarNovaRegra">Adicionar</button><button class="botao sec" data-a="fecharFolha">Cancelar</button>');
  },
  salvarNovaRegra: function () {
    var p = document.getElementById('nr-p').value.trim(), n = document.getElementById('nr-n').value.trim();
    if (!p || !n) { toast('Preencha os dois campos.'); return; }
    fecharFolha(); salvarCfg({ regrasAgrupamento: S.config.regrasAgrupamento.concat([{ padrao: p, nome: n }]) }); render();
  },
  tirarPalavra: function (el) { var l = S.config.palavrasChave.slice(); l.splice(+el.getAttribute('data-v'), 1); salvarCfg({ palavrasChave: l }); render(); },
  novaPalavra: function () {
    folha('<h3>Nova palavra-chave</h3><label class="campo">Palavra (o começo basta: SORVET pega SORVETERIA)<input id="np-p" placeholder="SORVET"></label>' +
      '<label class="campo">Categoria<select id="np-c">' + opcoesCategorias('', 'Escolher categoria') + '</select></label><button class="botao" data-a="salvarPalavra">Adicionar</button><button class="botao sec" data-a="fecharFolha">Cancelar</button>');
  },
  salvarPalavra: function () {
    var p = document.getElementById('np-p').value.trim().toUpperCase(), c = document.getElementById('np-c').value;
    if (!p || !c) { toast('Preencha a palavra e a categoria.'); return; }
    fecharFolha(); salvarCfg({ palavrasChave: [{ palavra: p, categoria: c }].concat(S.config.palavrasChave || []) }); render();
  },
  verCategorias: function () { comCarga('Lendo categorias…', api('categorias', {})).then(function (c) { S.cats = c; render(); }); },
  novaCat: function () {
    folha('<h3>Nova categoria</h3><label class="campo">Nome (ex.: CARRO - Multas, ou EDUCAÇÃO)<input id="nc-n"></label>' +
      '<label style="display:flex;gap:8px;align-items:center;font-size:14px"><input type="checkbox" id="nc-f" checked style="width:20px;min-height:20px"> Entra no rateio da família</label>' +
      '<span class="suave" style="font-size:12px">"GRUPO - Sub" cai dentro do grupo no painel. Categorias novas não ganham quadro no Relatorio, mas entram no repasse e no app.</span>' +
      '<button class="botao" data-a="salvarNovaCat">Criar</button><button class="botao sec" data-a="fecharFolha">Cancelar</button>');
  },
  salvarNovaCat: function () {
    var n = document.getElementById('nc-n').value.trim(), f = document.getElementById('nc-f').checked;
    if (!n) { toast('Dê um nome.'); return; }
    fecharFolha(); comCarga('Criando…', api('criarCategoria', { nome: n, familia: f })).then(function (c) { S.cats = c; S.categorias = c.filter(function (x) { return x.nome; }).map(function (x) { return x.nome; }); toast('Categoria criada.'); render(); });
  },
  renomearCat: function (el) {
    var de = el.getAttribute('data-v');
    folha('<h3>Renomear ' + esc(rotuloCat(de)) + '</h3><label class="campo">Novo nome<input id="rc-n" value="' + esc(de) + '"></label>' +
      '<span class="suave" style="font-size:12px">Troca em todo lugar: lista, dicionário, Lançamentos de todos os anos, lista da família e Ajustes. O Relatorio acompanha sozinho.</span>' +
      '<button class="botao" data-a="salvarRenomearCat" data-v="' + esc(de) + '">Renomear</button><button class="botao sec" data-a="fecharFolha">Cancelar</button>');
  },
  salvarRenomearCat: function (el) {
    var de = el.getAttribute('data-v'), para = document.getElementById('rc-n').value.trim();
    if (!para || para === de) { fecharFolha(); return; }
    fecharFolha(); comCarga('Renomeando em todas as planilhas…', api('renomearCategoria', { de: de, para: para })).then(function (r) { S.cats = r.lista; S.categorias = r.lista.filter(function (x) { return x.nome; }).map(function (x) { return x.nome; }); toast(r.trocados + ' registros atualizados.'); render(); });
  },
  excluirCat: function (el) {
    var nome = el.getAttribute('data-v');
    folha('<h3>Apagar ' + esc(rotuloCat(nome)) + '</h3><label class="campo">Os itens desta categoria passam para<select id="ec-a">' + opcoesCategorias('', 'Escolher categoria') + '</select></label>' +
      '<button class="botao pend" data-a="salvarExcluirCat" data-v="' + esc(nome) + '">Apagar e mover os itens</button><button class="botao sec" data-a="fecharFolha">Cancelar</button>');
  },
  salvarExcluirCat: function (el) {
    var nome = el.getAttribute('data-v'), alvo = document.getElementById('ec-a').value;
    if (!alvo) { toast('Escolha para onde vão os itens.'); return; }
    fecharFolha(); comCarga('Apagando…', api('excluirCategoria', { nome: nome, moverPara: alvo })).then(function (r) { S.cats = r.lista; S.categorias = r.lista.filter(function (x) { return x.nome; }).map(function (x) { return x.nome; }); toast(r.movidos + ' registros movidos.'); render(); });
  },
  conferirDic: function () {
    comCarga('Conferindo a Val_Unicos…', api('conferirDicionario', {})).then(function (r) {
      folha('<h3>Dicionário (Val_Unicos)</h3>' + (r.desalinhadas ? '<div class="erro-box">' + r.desalinhadas + ' de ' + r.linhas + ' linhas com nome/categoria de outra chave. O próximo lançamento do app corrige sozinho.</div>' :
        '<div class="ok">✓ ' + r.linhas + ' linhas, todas no lugar certo.</div>') + '<span class="suave" style="font-size:12px">A coluna D guarda a chave dona de cada nome. Se estiver vazia, ela é preenchida no próximo lançamento.</span><button class="botao sec" data-a="fecharFolha">Fechar</button>');
    });
  },
  parteA: function () {
    comCarga('Simulando…', api('parteA', { simular: true })).then(function (r) {
      folha('<h3>Parte A</h3>' + (r.mudancas.length ? r.mudancas.map(function (m) { return '<div class="caixa"><b style="font-size:13px">' + esc(m.celula) + '</b><small class="suave" style="overflow-wrap:anywhere">de: ' + esc(m.de) + '</small><small style="overflow-wrap:anywhere">para: ' + esc(m.para) + '</small></div>'; }).join('') +
        '<button class="botao" data-a="aplicarParteA">Aplicar ' + r.mudancas.length + ' mudança(s)</button>' : '<div class="ok">✓ Já aplicada nestas planilhas.</div>') + '<button class="botao sec" data-a="fecharFolha">Fechar</button>');
    });
  },
  aplicarParteA: function () { fecharFolha(); comCarga('Aplicando…', api('parteA', { simular: false })).then(function (r) { toast('Parte A aplicada · conferência: ' + (r.conferencia || '')); }); },
  virada: function () {
    var ano = new Date().getFullYear() + 1;
    comCarga('Simulando a virada…', api('virarAno', { ano: ano, simular: true })).then(function (r) {
      folha('<h3>Virada para ' + ano + '</h3>' + r.passos.map(function (p) { return '<div style="font-size:13px">• ' + esc(p) + '</div>'; }).join('') +
        (r.avisos.length ? '<div class="aviso">' + r.avisos.map(esc).join('<br>') + '</div>' : '') +
        '<div class="caixa" style="max-height:35vh;overflow-y:auto"><h4>Parcelas que continuam (' + r.continuacoes.length + ')</h4>' + r.continuacoes.map(function (c) { return '<div class="linha-valor"><span>' + esc(c.descricao) + '</span><span>' + c.valores + ' mês(es) · ' + esc(c.origem) + '</span></div>'; }).join('') + '</div>' +
        '<button class="botao" data-a="aplicarVirada" data-v="' + ano + '">Fazer a virada</button><button class="botao sec" data-a="fecharFolha">Cancelar</button>');
    });
  },
  aplicarVirada: function (el) {
    var ano = +el.getAttribute('data-v'); fecharFolha();
    if (!confirm('Criar as abas de ' + ano + ' nas planilhas configuradas? (faça antes nas cópias)')) return;
    comCarga('Fazendo a virada… (pode levar 1 minuto)', api('virarAno', { ano: ano, simular: false })).then(function () { toast('Virada feita.'); carregarInicio(); });
  },
  sanfona: function (el) { var id = el.getAttribute('data-v'); S.sanfonas = S.sanfonas || {}; S.sanfonas[id] = !S.sanfonas[id]; render(); },
  abrirEv: function (el) { var id = el.getAttribute('data-v'); S.abertosEv = S.abertosEv || {}; S.abertosEv[id] = !S.abertosEv[id]; render(); },
  eventosSep: function (el) { S.eventosSeparados = el.getAttribute('data-v') === '1'; render(); },
  abrirPes: function (el) { var n = el.getAttribute('data-v'); S.abertosPes = S.abertosPes || {}; S.abertosPes[n] = !S.abertosPes[n]; render(); },
  novaCatPes: function () {
    folha('<h3>Nova categoria pessoal</h3><label class="campo">Nome<input id="ncp-n" placeholder="Ex.: Roupas"></label><button class="botao" data-a="salvarCatPes">Criar</button><button class="botao sec" data-a="fecharFolha">Cancelar</button>');
  },
  salvarCatPes: function () {
    var n = document.getElementById('ncp-n').value.trim(); if (!n) { toast('Dê um nome.'); return; }
    if (catsPessoais().some(function (c) { return c.toLowerCase() === n.toLowerCase(); })) { toast('Já existe.'); return; }
    fecharFolha(); salvarCfg({ categoriasPessoais: catsPessoais().concat([n]) }); render();
  },
  tirarCatPes: function (el) {
    var n = el.getAttribute('data-v');
    if (!confirm('Tirar "' + n + '" da lista? Os gastos que já estão com ela continuam assim na aba Pessoal Trindade.')) return;
    salvarCfg({ categoriasPessoais: catsPessoais().filter(function (c) { return c !== n; }) }); render();
  },
  renomearCatPes: function (el) {
    var de = el.getAttribute('data-v');
    folha('<h3>Renomear ' + esc(de) + '</h3><label class="campo">Novo nome<input id="rcp-n" value="' + esc(de) + '"></label><span class="suave" style="font-size:12px">Troca também nos gastos já lançados na aba Pessoal Trindade e nas palavras-chave.</span>' +
      '<button class="botao" data-a="salvarRenCatPes" data-v="' + esc(de) + '">Renomear</button><button class="botao sec" data-a="fecharFolha">Cancelar</button>');
  },
  salvarRenCatPes: function (el) {
    var de = el.getAttribute('data-v'), para = document.getElementById('rcp-n').value.trim(); fecharFolha();
    if (!para || para === de) return;
    comCarga('Renomeando…', api('renomearCategoriaPessoal', { de: de, para: para })).then(function (r) { var fam = S.config.categoriasFamilia; S.config = r.config; S.config.categoriasFamilia = fam; toast(r.trocados + ' gasto(s) atualizado(s).'); render(); });
  },
  novoEvento: function () {
    folha('<h3>Novo evento</h3><label class="campo">Nome<input id="ne-n" placeholder="Ex.: Férias em família"></label><div class="duas"><label class="campo">Início<input id="ne-i" type="date"></label><label class="campo">Fim<input id="ne-f" type="date"></label></div>' +
      '<label class="campo">Vale para</label><div class="chips peq" id="ne-vp">' + ['Trindade', 'Thuany', 'Família'].map(function (q) { return '<button class="chip" data-a="alternarChip" data-v="' + q + '">' + q + '</button>'; }).join('') + '</div>' +
      '<span class="suave" style="font-size:12px">Os gastos de quem estiver marcado, com data dentro do período, já vêm com o evento. Viagem a trabalho: só Trindade. A categoria continua normal e o repasse não muda.</span>' +
      '<button class="botao" data-a="salvarEvento">Criar</button><button class="botao sec" data-a="fecharFolha">Cancelar</button>');
  },
  salvarEvento: function () {
    var n = document.getElementById('ne-n').value.trim(), i = document.getElementById('ne-i').value, f = document.getElementById('ne-f').value;
    var vp = Array.prototype.map.call(document.querySelectorAll('#ne-vp .chip.ativo'), function (b) { return b.getAttribute('data-v'); });
    if (!n || !i || !f || f < i) { toast('Preencha nome, início e fim (fim depois do início).'); return; }
    if (!vp.length) { toast('Marque para quem o evento vale.'); return; }
    fecharFolha(); salvarCfg({ eventos: (S.config.eventos || []).concat([{ nome: n, inicio: i, fim: f, valePara: vp }]) }); render();
  },
  alternarChip: function (el) { el.classList.toggle('ativo'); },
  evValePara: function (el) {
    var p = el.getAttribute('data-v').split(':'), l = (S.config.eventos || []).map(function (e) { return Object.assign({}, e); }), e = l[+p[0]], vp = valePara(e).slice();
    var k = vp.indexOf(p[1]); if (k >= 0) vp.splice(k, 1); else vp.push(p[1]);
    if (!vp.length) { toast('O evento precisa valer para alguém.'); return; }
    e.valePara = vp; salvarCfg({ eventos: l }); render();
  },
  tirarMacro: function (el) { var l = macrosViagem().slice(); l.splice(+el.getAttribute('data-v'), 1); salvarCfg({ macrosViagem: l }); render(); },
  novaMacro: function () {
    folha('<h3>Nova macro da viagem</h3><label class="campo">Nome<input id="nm-n" placeholder="Ex.: Aluguel de carro"></label><button class="botao" data-a="salvarMacro">Criar</button><button class="botao sec" data-a="fecharFolha">Cancelar</button>');
  },
  salvarMacro: function () {
    var n = document.getElementById('nm-n').value.trim(); if (!n) { toast('Dê um nome.'); return; }
    var l = macrosViagem().filter(function (x) { return x !== 'Outros'; }).concat([n, 'Outros']); fecharFolha(); salvarCfg({ macrosViagem: l }); render();
  },
  tirarEvento: function (el) { var l = (S.config.eventos || []).slice(); l.splice(+el.getAttribute('data-v'), 1); salvarCfg({ eventos: l }); render(); },
  tirarPalavraPes: function (el) { var l = (S.config.palavrasPessoais || []).slice(); l.splice(+el.getAttribute('data-v'), 1); salvarCfg({ palavrasPessoais: l }); render(); },
  novaPalavraPes: function () {
    folha('<h3>Nova palavra-chave pessoal</h3><label class="campo">Palavra (o começo basta)<input id="npp-p" placeholder="BARBEAR"></label>' +
      '<label class="campo">Categoria<select id="npp-c">' + opcoesPessoais('', 'Escolher categoria') + '</select></label><button class="botao" data-a="salvarPalavraPes">Adicionar</button><button class="botao sec" data-a="fecharFolha">Cancelar</button>');
  },
  salvarPalavraPes: function () {
    var pw = document.getElementById('npp-p').value.trim().toUpperCase(), c = document.getElementById('npp-c').value;
    if (!pw || !c) { toast('Preencha a palavra e a categoria.'); return; }
    fecharFolha(); salvarCfg({ palavrasPessoais: [{ palavra: pw, categoria: c }].concat(S.config.palavrasPessoais || []) }); render();
  },
  tirarAprendida: function (el) { var l = S.config.regrasAprendidas.slice(); l.splice(+el.getAttribute('data-v'), 1); salvarCfg({ regrasAprendidas: l }); render(); },
  sair: function () { sair(false); }
};
function keepCampos(fn) {   // preserva o que já foi digitado no formulário manual ao trocar um chip
  var ids = ['m-valor', 'm-desc', 'm-data'], vals = {};
  ids.forEach(function (i) { var e = document.getElementById(i); if (e) vals[i] = e.value; });
  var c = document.getElementById('m-cat'), ev = document.getElementById('m-evento'), ma = document.getElementById('m-macro');
  if (c) S.manual.categoria = c.value;
  if (ev) S.manual.evento = ev.value;
  if (ma) S.manual.macro = ma.value;
  fn();
  ids.forEach(function (i) { var e = document.getElementById(i); if (e && vals[i] != null) e.value = vals[i]; });
}
var MUDANCAS = {
  classThuSel: function (el) { S.classSel[el.getAttribute('data-v')] = el.value; },
  mesPainel: function (el) { var p = el.value.split('-'); trocarMesPainel(+p[0], +p[1]); },
  mesLanc: function (el) { var p = el.value.split('-'); S.lanc = null; trocarMesPainel(+p[0], +p[1]); },
  mesEnvio: function (el) { var p = el.value.split('-'); definirMes({ ano: +p[0], mes: +p[1] }); render(); },
  arquivo: aoEscolherArquivo,
  revXP: function (el) { var p = el.getAttribute('data-v').split(':'), i = S.rev.xp.itens[+p[0]]; i[p[1]] = el.value; mudouItem(i); if (p[1] === 'categoria') render(); },
  revThNome: function (el) { var i = S.rev.thuany.itens[+el.getAttribute('data-v')]; i.nome = el.value.trim(); i.nomeSugerido = false; mudouItem(i); },
  revTh: function (el) { var p = el.getAttribute('data-v').split(':'), i = S.rev.thuany.itens[+p[0]]; i[p[1]] = el.value; mudouItem(i); render(); },
  revNu: function (el) { var p = el.getAttribute('data-v').split(':'), i = S.rev.nu.itens[+p[0]]; i[p[1]] = el.value; i.mexido = true; if (p[1] === 'evento') i.eventoManual = true; mudouItem(i); render(); },
  revEv: function (el) {
    var p = el.getAttribute('data-v').split(':'), lista = { xp: S.rev.xp, th: S.rev.thuany, nu: S.rev.nu }[p[0]].itens, i = lista[+p[1]];
    i[p[2]] = el.value; i[p[2] + 'Manual'] = true;
    if (p[2] === 'evento') { i.macroManual = false; i.macro = el.value ? macroSugerida(i.nome || i.estabelecimento || i.descricao, i.categoria) : ''; }
    if (p[0] === 'nu') i.mexido = true;
    mudouItem(i); render();
  },
  revLembrar: function (el) { var i = S.rev.thuany.itens[+el.getAttribute('data-v')]; i.lembrar = el.checked; mudouItem(i); },
  cfgNum: function (el) { var n = lerValor(el.value); if (!(n >= 0)) { toast('Valor inválido'); return; } var o = {}; o[el.getAttribute('data-v')] = n; salvarCfg(o); },
  cfgInvMes: function (el) {
    var k = S.ref.ano + '-' + String(S.ref.mes).padStart(2, '0'), inv = Object.assign({}, S.config.investimentos || {});
    if (el.value.trim() === '') delete inv[k]; else { var n = lerValor(el.value); if (!(n >= 0)) { toast('Valor inválido'); return; } inv[k] = n; }
    salvarCfg({ investimentos: inv });
  },
  cfgAlerta: function (el) { salvarCfg({ alertaVariacao: +el.value }); },
  cfgFixo: function (el) { var n = lerValor(el.value); if (!(n >= 0)) return; var l = S.config.fixosCasa.map(function (f) { return Object.assign({}, f); }); l[+el.getAttribute('data-v')].valor = n; salvarCfg({ fixosCasa: l }); },
  cfgLuz: function (el) { salvarCfg({ luzPedirTodoMes: el.checked }); },
  cfgSaz: function (el) { salvarCfg({ sazonais: el.checked }); },
  cfgMesmo: function (el) { salvarCfg({ agruparMesmoEstabelecimento: el.checked }); },
  manualParc: function (el) { S.manual.parcelas = +el.value; keepCampos(function () { render(); }); },
  manualData: function (el) { S.manual.data = el.value; keepCampos(function () { S.manual.evento = null; render(); }); }   // evento volta a ser sugerido pela data
};
document.addEventListener('click', function (ev) {
  var el = ev.target.closest('[data-a]'); if (!el) { if (ev.target.id === 'fundo') fecharFolha(); return; }
  var fn = ACOES[el.getAttribute('data-a')]; if (!fn) return;
  if (el.tagName === 'A') ev.preventDefault();
  fn(el, ev);
});
document.addEventListener('change', function (ev) { var el = ev.target.closest('[data-c]'); if (el && MUDANCAS[el.getAttribute('data-c')]) MUDANCAS[el.getAttribute('data-c')](el); });
if (window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () { if (S.tema === 'auto') { aplicarTema(); render(); } });

// ------------------------------------------------------------------ desenho

/** Revisão: em cada quadro, um item com fundo cinza leve e o seguinte sem fundo, alternando (fica mais fácil seguir a linha). */
function listrar(raiz) {
  raiz.querySelectorAll('.card').forEach(function (c) {
    var n = 0;
    Array.prototype.forEach.call(c.children, function (el) {
      if (!el.classList.contains('rev-item') && !el.classList.contains('item')) return;
      if (el.tagName === 'BUTTON') return;   // cabeçalho clicável das seções que abrem e fecham
      el.classList.toggle('listra', n % 2 === 0); n++;
    });
  });
}

function render() {
  aplicarTema();
  var app = document.getElementById('app');
  if (!S.usuario) {
    if (S.ocupado || S.erro) { app.className = ''; app.innerHTML = '<div class="tela">' + (S.ocupado ? caixaCarga() : '') + caixaErro() + (S.erro ? '<button class="botao" onclick="location.reload()">Tentar de novo</button>' : '') + '</div>'; }
    return;
  }
  var telas = { painel: telaPainel, lancamentos: telaLancamentos, enviar: telaEnviar, revisao: telaRevisao, manual: telaManual, ajustes: telaAjustes };
  var estreita = S.aba !== 'painel';
  app.className = 'com-nav';
  app.innerHTML = nav() + '<main class="tela' + (estreita ? ' estreita' : '') + '">' + (telas[S.aba] || telaPainel)() + '</main>';
  if (S.aba === 'revisao') listrar(app);
}

aplicarTema();
iniciarLogin();
if (MOCK) window.__teste = { S: S, salvarRascunho: salvarRascunho };   // só no modo demonstração (testes automáticos)
})();
