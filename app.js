/* Orçamento familiar — app web (GitHub Pages) que conversa com o Apps Script. */
(function () {
'use strict';

var CONF = window.APP_CONFIG || {};
var MOCK = /[?&]mock\b/.test(location.search) || !CONF.API_URL;
var MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
var MES3 = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
var NB = ' ';

var S = {
  token: null, usuario: null, config: null, categorias: [], meses: [], painel: null,
  ref: null, aba: 'painel', visao: 'familia', abertos: {}, compSel: 0,
  lanc: null, lancFiltro: { origem: 'Todos', pessoa: 'Todas' }, lancAberto: null,
  envio: { csv: null, pdf: null, prints: [] }, envioRef: null, rev: null, resultado: null,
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

var ACOES_QUE_GRAVAM = { lancarRevisao: 1, lancarManual: 1, lancarFixos: 1, editarLancamento: 1, desfazer: 1, salvarConfig: 1, registrarRepasse: 1,
  parteA: 1, virarAno: 1, criarCategoria: 1, renomearCategoria: 1, excluirCategoria: 1 };
function api(acao, dados) {
  if (ACOES_QUE_GRAVAM[acao] && !(dados && dados.simular)) limparCachePainel();
  if (MOCK) return window.MockAPI(acao, dados || {});
  return fetch(CONF.API_URL, { method: 'POST', body: JSON.stringify({ token: S.token, acao: acao, dados: dados || {} }) })
    .then(function (r) { if (!r.ok) throw new Error('Servidor respondeu ' + r.status); return r.json(); })
    .then(function (j) {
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
  document.getElementById('app').innerHTML = '<div class="login"><h1>Orçamento familiar</h1>' +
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
    if (!S.envioRef) S.envioRef = r.proximoAEnviar;
    S.lanc = null; S.fixos = null;
    render();
    completarPainel(S.ref).then(function () { prefetchAnteriores(S.ref); }, function () { });
  }).catch(function (e) {
    S.ocupado = null;
    if (e.codigo === 'SEM_PERMISSAO' || e.codigo === 'LOGIN_INVALIDO') { gravarLocal('token', null); renderLogin(e.message); return; }
    S.erro = e.message; render();
  });
}

function trocarMesPainel(ano, mes) {
  var ref = { ano: ano, mes: mes }, c = CACHE_PAINEL[chaveRef(ref)];
  S.abertos = {}; S.compSel = 0; S.lanc = null;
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
function selo(o) { var t = { XP: 'XP', SAN: 'SAN', DEB: 'DÉB', MAN: 'MAN', FIX: 'FIXO', NU: 'NU' }[o] || o; return '<span class="selo ' + esc(o) + '">' + t + '</span>'; }
function nav() {
  var itens = [['painel', 'Painel'], ['lancamentos', 'Lançamentos'], ['enviar', 'Enviar'], ['manual', 'Manual'], ['ajustes', 'Ajustes']];
  var atual = S.aba === 'revisao' ? 'enviar' : S.aba;
  return '<nav class="nav"><span class="marca-app">Orçamento familiar</span>' + itens.map(function (i) {
    return '<button data-a="aba" data-v="' + i[0] + '" class="' + (atual === i[0] ? 'ativo' : '') + '">' + icone(i[0]) + '<span>' + i[1] + '</span></button>';
  }).join('') + '</nav>';
}
function caixaCarga() { return '<div class="carregando"><div class="roda"></div>' + esc(S.ocupado) + '</div>'; }
function caixaErro() { return S.erro ? '<div class="erro-box">' + esc(S.erro) + '</div>' : ''; }

// ------------------------------------------------------------------ painel

function telaPainel() {
  var p = S.painel;
  var h = topo('Orçamento familiar', nomeMes(p.ref), seletorMes('mesPainel', p.ref));
  h += '<div class="chips">' + [['familia', 'Família'], ['trindade', 'Trindade'], ['thuany', 'Thuany']].map(function (c) {
    return '<button class="chip ' + (S.visao === c[0] ? 'ativo' : '') + '" data-a="visao" data-v="' + c[0] + '">' + c[1] + '</button>';
  }).join('') + '</div>';
  if (S.ocupado) return h + caixaCarga();
  h += situacaoArquivos(p) + caixaErro();
  if ((S.visao === 'trindade' || S.visao === 'thuany') && !p.pessoais) return h + '<div class="carregando"><div class="roda"></div>carregando…</div>';
  if (S.visao === 'trindade') return h + pessoalTrindade(p);
  if (S.visao === 'thuany') return h + pessoalThuany(p);
  return h + kpis(p) + '<div class="grade"><div>' + oQueMudou(p) + categorias(p) + '</div><div>' + repasse(p) + compromissos(p) + '</div></div>';
}

function situacaoArquivos(p) {
  var s = p.situacao; if (!s || s.antigo) return '';
  var lista = [['XP', 'XP', s.xp, '#FBC105', '#000000'], ['SAN', 'SAN', s.san, '#B90020', '#FFFFFF'], ['DEB', 'DÉB', s.deb, '#B90020', '#FFFFFF'], ['NU', 'NU', s.nu, '#693BAA', '#FFFFFF']];
  var falta = lista.filter(function (x) { return x[2] === false; }).length;
  return '<div class="arquivos">' + lista.map(function (x) {
    var est = x[2] === null ? 'desligado' : x[2] ? 'feito' : 'falta';
    return '<button class="arq-ico ' + est + '" style="--cor:' + x[3] + ';--corTexto:' + x[4] + '" data-a="' + (est === 'falta' ? 'irEnviar' : 'nada') + '" aria-label="' + x[1] + ': ' +
      { desligado: 'desabilitado', feito: 'lançado', falta: 'falta enviar' }[est] + '">' + x[1] + (est === 'feito' ? '<i>✓</i>' : '') + '</button>';
  }).join('') + (falta ? '<span class="suave" style="font-size:12px">' + (falta === 1 ? 'falta 1 arquivo' : 'faltam ' + falta + ' arquivos') + '</span>' : '') + '</div>';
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
      h += '<div class="subs">' + g.subs.map(function (s) {
        return '<div class="s"><span class="nome" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(s.nome) + '</span>' +
          '<span class="trilho"><i style="width:' + Math.round(s.valor / ms * 100) + '%"></i></span><span>' + num(s.valor, 0) + '</span>' +
          '<span class="' + corVar(s.diferenca) + '">' + (Math.abs(s.diferenca) < 1 ? '—' : sinal(s.diferenca)) + '</span></div>';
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
    (sel.parcelas.length ? sel.parcelas.map(function (x) { return linha(x.fonte, x.nome, esc(x.parcela) + ' · ' + esc(rotuloCat(x.categoria)), x.valor); }).join('') : '<span class="suave" style="font-size:12px">Nenhuma parcela.</span>') +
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
    return '<div class="item">' + selo(x.origem) + '<div class="meio"><b>' + esc(semParcelaUnica(x.nome)) + '</b></div><span class="valor">' + brl(x.valor) + '</span></div>';
  }).join('') + '</div>';
}
function soma(arr) { return arr.reduce(function (s, x) { return s + Number(x.valor || 0); }, 0); }

function pessoalTrindade(p) {
  var l = p.pessoais.trindade;
  return '<div class="kpis"><div class="kpi"><span class="rot">Pessoal Trindade</span><span class="num">' + brl(soma(l)) + '</span><span class="det">informativo · fora do rateio</span></div></div>' +
    '<div class="card">' + cab('Pessoais no cartão XP', 'categoria PESSOAL · não entra no rateio', true) + listaSimples(l, 'Nenhum lançamento pessoal neste mês.') + '</div>';
}
function pessoalThuany(p) {
  var xp = p.pessoais.thuanyNoXP, san = p.pessoais.thuany, mae = p.pessoais.mae;
  return '<div class="kpis"><div class="kpi"><span class="rot">Pessoal Thuany</span><span class="num">' + brl(soma(san)) + '</span><span class="det">informativo</span></div>' +
    '<div class="kpi"><span class="rot">No cartão XP</span><span class="num">' + brl(soma(xp)) + '</span><span class="det">entra no repasse</span></div></div>' +
    '<div class="card">' + cab('Pessoais no cartão XP da família', 'Thuany repassa o valor integral a Trindade', true) + listaSimples(xp, 'Nenhum neste mês.') +
    (xp.length ? '<div class="linha-valor" style="border-top:1px solid var(--linha);padding-top:10px"><span>Somado no repasse do mês</span><b>+' + NB + brl(soma(xp)) + '</b></div>' : '') + '</div>' +
    '<div class="card">' + cab('Santander e débito · Thuany', 'informativo · não entra no rateio', true) + listaSimples(san, 'Nenhum neste mês.') + '</div>' +
    '<div class="card">' + cab('Mãe Thuany', 'informativo · não entra no rateio', true) + listaSimples(mae, 'Nenhum lançamento em ' + MESES[p.ref.mes - 1].toLowerCase() + '.') + '</div>';
}

// ------------------------------------------------------------------ lançamentos

function carregarLanc() {
  var ref = S.ref;
  comCarga('Lendo os lançamentos…', api('lancamentos', { ano: ref.ano, mes: ref.mes })).then(function (r) { S.lanc = r; render(); });
}
function origemFiltro(i) { return { XP: 'XP', SAN: 'Santander', DEB: 'Débito', MAN: 'Manual', FIX: 'Manual' }[i.origem] || 'XP'; }
function telaLancamentos() {
  var h = topo('Lançamentos', nomeMes(S.ref), seletorMes('mesLanc', S.ref));
  if (!S.lanc && !S.ocupado) { setTimeout(carregarLanc, 0); return h + '<div class="carregando"><div class="roda"></div>Lendo os lançamentos…</div>'; }
  if (S.ocupado) return h + caixaCarga();
  var f = S.lancFiltro;
  h += caixaErro();
  h += '<div class="chips peq rolar">' + ['Todos', 'XP', 'Santander', 'Débito', 'Manual'].map(function (o) {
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
  var h = '<div class="item-bloco"><div class="item clicavel" data-a="abrirLanc" data-v="' + esc(i.id) + '">' + selo(i.origem) + '<div class="meio"><b>' + (n ? (aberto ? '▾ ' : '▸ ') : '') + esc(semParcelaUnica(i.descricao)) + '</b>' +
    '<small>' + (n ? n + ' itens · ' : '') + esc(rotuloCat(i.categoria) || 'sem categoria') + ' · ' + esc(i.pessoa) + (parcelaReal(i.parcela) ? ' · ' + esc(i.parcela) : '') + '</small>';
  h += '</div><span class="valor">' + brl(i.valor) + '</span></div>';
  if (aberto) {
    h += '<div class="detalhe"><div class="l"><span class="suave">Origem</span><span>' + esc({ XP: 'Fatura XP', SAN: 'Fatura Santander', DEB: 'Extrato (débito/Pix)', MAN: 'Lançamento manual', FIX: 'Conta fixa' }[i.origem] || i.origem) +
      ' · ' + (i.destino === 'XP' ? 'ANO' + String(S.ref.ano).slice(2) : 'Lançamentos' + String(S.ref.ano).slice(2)) + ', linha ' + i.linha + '</span></div>' +
      (i.original && i.original !== i.descricao ? '<div class="l"><span class="suave">Na fatura</span><span style="text-align:right;overflow-wrap:anywhere">' + esc(i.original) + '</span></div>' : '') +
      (i.subitens || []).map(function (s) { return '<div class="l"><span>' + esc(s.data ? String(s.data).slice(0, 5) + ' · ' : '') + esc(s.descricao) + '</span><span class="v">' + brl(s.valor) + '</span></div>'; }).join('') +
      '<div class="chips peq rolar" style="margin-top:4px"><button class="chip" data-a="editarLanc" data-v="categoria">Mudar categoria</button>' +
      (i.destino === 'THUANY' ? '<button class="chip" data-a="editarLanc" data-v="pessoa">Mudar de quem é</button>' : '') +
      '<button class="chip" data-a="editarLanc" data-v="nome">Renomear</button></div></div>';
  }
  return h + '</div>';
}

function editarLanc(campo) {
  var i = S.lanc.itens.filter(function (x) { return x.id === S.lancAberto; })[0]; if (!i) return;
  var corpo = '';
  if (campo === 'categoria') corpo = '<label class="campo">Categoria<select id="f-val">' + opcoesCategorias(i.categoria, i.destino === 'THUANY' ? '(sem categoria)' : null) + '</select></label>';
  if (campo === 'pessoa') corpo = '<div class="chips" id="f-pessoa">' + ['Família', 'Thuany', 'Mãe Thuany'].map(function (p) { return '<button class="chip ' + (p === i.pessoa ? 'ativo' : '') + '" data-a="escolherChip" data-v="' + p + '">' + p + '</button>'; }).join('') + '</div>' +
    '<label class="campo">Categoria (só para Família)<select id="f-cat">' + opcoesCategorias(i.categoria, '(sem categoria)') + '</select></label>';
  if (campo === 'nome') corpo = '<label class="campo">Nome<input id="f-val" value="' + esc(i.descricao) + '"></label>';
  var aviso = i.destino === 'XP' ? '<span class="suave" style="font-size:12px">Na planilha da XP, nome e categoria ficam no dicionário (Val_Unicos): a mudança vale para todas as compras de “' + esc(i.chave) + '”.</span>' : '';
  folha('<h3>' + { categoria: 'Mudar categoria', pessoa: 'Mudar de quem é', nome: 'Renomear' }[campo] + '</h3>' + corpo + aviso +
    '<button class="botao" data-a="salvarEdicao" data-v="' + campo + '">Salvar</button><button class="botao sec" data-a="fecharFolha">Cancelar</button>');
}
function salvarEdicao(campo) {
  var i = S.lanc.itens.filter(function (x) { return x.id === S.lancAberto; })[0];
  var d = { destino: i.destino, ano: S.ref.ano, linha: i.linha, chave: i.chave };
  if (campo === 'categoria') d.categoria = document.getElementById('f-val').value;
  if (campo === 'nome') { if (i.destino === 'XP') d.nome = document.getElementById('f-val').value; else d.descricao = document.getElementById('f-val').value; }
  if (campo === 'pessoa') { var a = document.querySelector('#f-pessoa .ativo'); d.pessoa = a ? a.getAttribute('data-v') : i.pessoa; d.categoria = document.getElementById('f-cat').value; }
  fecharFolha();
  comCarga('Salvando…', api('editarLancamento', d)).then(function (r) { toast('Salvo · ' + r.alcance); S.lanc = null; render(); });
}

// ------------------------------------------------------------------ enviar

function telaEnviar() {
  var r = S.envioRef || S.proximo, e = S.envio, debMes = somarMes(r, -1);
  var h = topo('Enviar', nomeMes(r), seletorMes('mesEnvio', r, [S.proximo]));
  if (!S.rascSit || !igual(S.rascSit.ref, r)) {
    if (!S.ocupado) setTimeout(function () { comCarga('Conferindo o que já foi lido…', api('situacaoRascunho', { ano: r.ano, mes: r.mes })).then(function (x) { x.ref = r; S.rascSit = x; render(); }, function () { }); }, 0);
    return h + '<div class="carregando"><div class="roda"></div>Conferindo o que já foi lido…</div>';
  }
  if (S.ocupado) return h + caixaCarga();
  h += caixaErro();
  var sit = S.rascSit.fontes;
  h += '<div style="font-size:13px" class="suave">Mês de referência <b style="color:var(--texto)">' + MESES[r.mes - 1].toLowerCase() + '/' + r.ano + '</b>: faturas que vencem em ' + MESES[r.mes - 1].toLowerCase() +
    ' e débitos feitos em <b style="color:var(--texto)">' + MESES[debMes.mes - 1].toLowerCase() + '</b>. Cada arquivo é lido uma vez e fica salvo; a revisão continua de onde parou.</div>';
  var caixa = function (id, fonte, cor, corT, ico, tit, sub, escolhido, aceita, multi) {
    var lido = sit[fonte];
    var linha3 = escolhido ? '<span class="arq">' + esc(escolhido) + '</span><small style="color:var(--marca);font-weight:600">' + (lido ? 'será lido no lugar da leitura salva' : 'pronto para ler') + '</small>'
      : lido ? '<span class="arq ok">✓ lido ' + esc(quandoCurto(lido.quando)) + '</span><small>' + esc(lido.resumo || '') + ' · toque para trocar o arquivo</small>'
      : '<small style="color:var(--marca);font-weight:600">Toque para escolher</small>';
    return '<label class="envio' + (lido && !escolhido ? ' lido' : '') + '" style="--cor:' + cor + ';--corTexto:' + corT + '"><span class="ico">' + iconeArquivo(id === 'prints' ? 'foto' : 'doc') + '<small>' + ico + '</small></span><span class="meio"><b>' + tit + '</b><small>' + sub + '</small>' + linha3 + '</span>' +
      (escolhido ? '<button class="ajuste x" data-a="limparArq" data-v="' + id + '" aria-label="Tirar arquivo">×</button>' : '') +
      '<input type="file" class="oculto" data-c="arquivo" data-v="' + id + '" accept="' + aceita + '"' + (multi ? ' multiple' : '') + '></label>';
  };
  h += caixa('csv', 'XP', '#FBC105', '#000000', 'XP', 'Fatura XP · família', 'CSV exportado do app XP', e.csv && e.csv.nome, '.csv,text/csv');
  h += caixa('pdf', 'SAN', '#B90020', '#FFFFFF', 'SAN', 'Fatura Santander · Thuany', 'PDF da fatura', e.pdf && e.pdf.nome, 'application/pdf');
  h += caixa('prints', 'DEB', '#B90020', '#FFFFFF', 'DÉB', 'Débitos e Pix · Thuany', 'Prints do extrato · ' + MESES[debMes.mes - 1].toLowerCase(), e.prints.length ? e.prints.length + (e.prints.length > 1 ? ' prints' : ' print') : '', 'image/*', true);
  h += '<div class="envio desligado" style="--cor:#693BAA"><span class="ico">' + iconeArquivo('doc') + '<small>NU</small></span><span class="meio"><b>Fatura Nubank · Trindade</b><small>CSV ou PDF</small><small>em breve</small></span></div>';
  var escolhidos = (e.csv ? 1 : 0) + (e.pdf ? 1 : 0) + (e.prints.length ? 1 : 0);
  var lidos = ['XP', 'SAN', 'DEB'].filter(function (f) { return sit[f]; }).length;
  if (escolhidos) h += '<button class="botao" data-a="lerFontes">Ler ' + (escolhidos > 1 ? 'os ' + escolhidos + ' arquivos' : 'o arquivo') + '</button>';
  if (lidos) h += '<button class="botao' + (escolhidos ? ' sec' : '') + '" data-a="abrirRevisao">Revisar' + (S.rascSit.lancados ? ' · ' + S.rascSit.lancados + ' já lançados' : '') + '</button>' +
    (S.rascSit.salvoEm ? '<span class="suave" style="font-size:12px;text-align:center">Rascunho salvo ' + esc(quandoCurto(S.rascSit.salvoEm)) + '</span>' : '');
  h += '<div class="card" style="gap:0"><div class="item clicavel" data-a="aba" data-v="manual"><div class="meio"><b>Lançamento manual</b><small>Dinheiro, outro cartão</small></div><span class="suave">›</span></div>' +
    '<div class="item clicavel" data-a="aba" data-v="manual"><div class="meio"><b>Luz e contas fixas</b><small>Condomínio, internet, gás…</small></div><span class="suave">›</span></div></div>';
  return h;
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
  if (tipo === 'csv') {
    var f = arqs[0];
    lerArquivoTexto(f).then(function (t) {
      var linhas = t.split(/\r?\n/).filter(function (l) { return l.trim(); }).length - 1;
      var neg = (t.match(/;\s*"?R?\$?\s*-/g) || []).length;
      S.envio.csv = { nome: f.name, texto: t, info: linhas + ' linhas' + (neg ? ' · ' + neg + (neg > 1 ? ' pagamentos/estornos serão ignorados' : ' pagamento será ignorado') : '') };
      var m = f.name.match(/(\d{4})[-_.](\d{2})[-_.]\d{2}/);
      if (m) { var ref = { ano: +m[1], mes: +m[2] }; if (!igual(ref, S.envioRef)) { S.envioRef = ref; toast('Mês ajustado pelo nome do arquivo: ' + nomeMes(ref)); } }
      render();
    });
  } else if (tipo === 'pdf') {
    var p = arqs[0];
    lerBase64(p).then(function (b) { S.envio.pdf = { nome: p.name, base64: b, info: Math.round(p.size / 1024) + ' KB · lido ao revisar' }; render(); });
  } else {
    Promise.all(arqs.map(reduzirImagem)).then(function (imgs) { S.envio.prints = S.envio.prints.concat(imgs); render(); });
  }
}

// Lê cada fonte escolhida (uma chamada por fonte; a leitura fica salva no rascunho do mês).
function lerFontes() {
  var r = S.envioRef, e = S.envio, passos = Promise.resolve(), sit = S.rascSit.fontes;
  var trocar = [e.csv && sit.XP ? 'XP' : null, e.pdf && sit.SAN ? 'Santander' : null, e.prints.length && sit.DEB ? 'débitos' : null].filter(Boolean);
  if (trocar.length && !confirm('Já existe leitura salva de ' + trocar.join(', ') + '. Ler de novo substitui só essa(s) fonte(s); as escolhas de itens que continuarem iguais são mantidas. Continuar?')) return;
  var ler = function (fonte, msg, dados) {
    passos = passos.then(function () { return comCarga(msg, api('lerFonte', Object.assign({ ano: r.ano, mes: r.mes, fonte: fonte }, dados))).then(function (x) { x.ref = r; S.rascSit = x; }); });
  };
  if (e.csv) ler('XP', 'Lendo o CSV da XP…', { csv: e.csv.texto, nome: e.csv.nome });
  if (e.pdf) ler('SAN', 'Lendo a fatura do Santander… (pode levar até 1 minuto)', { base64: e.pdf.base64, nome: e.pdf.nome });
  if (e.prints.length) ler('DEB', 'Lendo ' + e.prints.length + ' print(s) do extrato…', { imagens: e.prints, nome: e.prints.length + ' prints' });
  passos.then(function () { S.envio = { csv: null, pdf: null, prints: [] }; toast('Leitura salva. Agora é só revisar.'); render(); }, function () { render(); });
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
    S.rev = rev; S.revSujo = {}; S.resultado = null;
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
  S.revSujo[i.chave] = { pessoa: i.pessoa, categoria: i.categoria, nome: i.nome, decisao: i.decisao, lembrar: i.lembrar };
  S.revSalvando = 'pendente';
  clearTimeout(TIMER_RASC); TIMER_RASC = setTimeout(salvarRascunho, 1500);
}
function salvarRascunho() {
  clearTimeout(TIMER_RASC);
  var d = S.revSujo || {}, r = S.rev;
  if (!r || !Object.keys(d).length) return Promise.resolve();
  S.revSujo = {}; S.revSalvando = 'salvando'; atualizarSelo();
  return api('salvarDecisoes', { ano: r.ano, mes: r.mes, decisoes: d }).then(function (x) {
    S.revSalvando = null; r.salvoEm = x.salvoEm; atualizarSelo();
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
      return '<tr class="' + (l.fora ? 'fora' : '') + '"><td>' + esc(String(l.data || '').slice(0, 5)) + '</td><td>' + esc(l.desc) + (l.motivo ? ' <small>(' + esc(l.motivo) + ')</small>' : '') + '</td><td>' + esc(l.parcela || '') + '</td><td class="v">' + num(l.valor, 2) + '</td></tr>';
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
    (L.DEB.tabela || []).map(function (l) { return { data: l.data, desc: l.tipo + (l.descricao ? ' · ' + l.descricao : '') + ' (print ' + l.imagem + ')', parcela: '', valor: l.valor, fora: l.entrada, motivo: l.entrada ? 'entrada' : '' }; }));
  h += '<div class="leitura-fonte"><div class="sec-comp" style="border-top:0;opacity:.5">' + selo('NU') + ' <span style="flex:1;margin-left:6px">Nubank</span><span>em breve</span></div></div>';
  return h + '</div>';
}

// ------------------------------------------------------------------ revisão

function xpPendente(i) { return i.decisao === 'lancar' && !i.categoria; }
function thPendente(i) { return i.decisao === 'lancar' && (!i.pessoa || (i.pessoa === 'Família' && !i.categoria)); }
function pendenciasRev() {
  var r = S.rev, n = 0;
  if (r.xp) r.xp.itens.forEach(function (i) { if (xpPendente(i)) n++; });
  if (r.thuany) r.thuany.itens.forEach(function (i) { if (thPendente(i)) n++; });
  return n;
}
function aLancar() {
  var r = S.rev, n = 0;
  if (r.xp) n += r.xp.itens.filter(function (i) { return i.decisao === 'lancar'; }).length;
  if (r.thuany) n += r.thuany.itens.filter(function (i) { return i.decisao === 'lancar'; }).length;
  return n;
}
function telaRevisao() {
  var r = S.rev;
  var h = topo('Revisão', nomeMes(r), '<button class="chip" data-a="sairRevisao">‹ Voltar</button>');
  if (S.ocupado) return h + caixaCarga();
  if (S.resultado) return h + telaResultado();
  h += caixaErro() + seloRascunho() + resultadoLeitura();
  if (r.lancados && r.lancados.length) h += '<div class="card" style="gap:0"><button class="item clicavel" style="background:none;border:0;width:100%;text-align:left;padding:0" data-a="mostrarLancados"><div class="meio"><b>' +
    (r.mostrarLancados ? '▾ ' : '▸ ') + '✓ ' + r.lancados.length + ' já lançados</b><small>para tirar, use "Desfazer último lançamento" em Lançamentos</small></div><span class="valor">' + brl(soma(r.lancados)) + '</span></button>' +
    (r.mostrarLancados ? r.lancados.map(function (i) { return '<div class="item">' + selo(i.origem || 'XP') + '<div class="meio"><b>' + esc(i.nome || i.estabelecimento || i.descricao) + '</b><small>' + esc(i.pessoa || '') + (i.categoria ? ' · ' + esc(rotuloCat(i.categoria)) : '') + '</small></div><span class="valor">' + brl(i.valor) + '</span></div>'; }).join('') : '') + '</div>';
  var xp = r.xp, th = r.thuany;
  var nSan = th ? th.itens.filter(function (i) { return i.origem === 'SAN' && i.situacao !== 'prevista'; }).length : 0,
    nDeb = th ? th.itens.filter(function (i) { return i.origem === 'DEB'; }).length : 0;
  var ignDeb = th ? th.ignorados.filter(function (i) { return !/anuidade|pagamento|tarifa/.test(i.motivo); }).length : 0;
  h += '<div class="resumo-rev">' +
    '<div><b>' + (xp ? xp.itens.length : 0) + '</b><small>XP · ' + (xp ? xp.itens.filter(function (i) { return i.conhecido && !i.duplicado; }).length : 0) + ' prontos</small></div>' +
    '<div><b>' + nSan + '</b><small>Santander' + (th ? ' · ' + th.itens.filter(function (i) { return i.origem === 'SAN' && i.grupo; }).length + ' grupo(s)' : '') + '</small></div>' +
    '<div><b>' + nDeb + '</b><small>Débito/Pix · ' + ignDeb + ' ignorados</small></div></div>';
  if (th && th.conferencia) {
    var c = th.conferencia;
    h += c.ok ? '<div class="ok" style="font-size:13px">✓ Santander: soma lida ' + v(brl(c.somaLida)) + ' = total da fatura</div>'
      : '<div class="aviso">Santander: a soma lida (' + v(brl(c.somaLida)) + ') não bate com o total da fatura (' + v(brl(c.totalDaFatura)) + '). Confira os itens antes de lançar.</div>';
  }
  if (xp && xp.jaExistemNoMes) h += '<div class="aviso">A ANO já tem ' + xp.jaExistemNoMes + ' lançamentos em ' + MESES[r.mes - 1].toLowerCase() + '. Os repetidos aparecem marcados abaixo.</div>';
  if (th && th.repetidosEntrePrints) h += '<div class="suave" style="font-size:12px">' + th.repetidosEntrePrints + ' movimento(s) apareciam em dois prints e foram contados uma vez.</div>';

  // duplicados
  var dups = [];
  if (xp) xp.itens.forEach(function (i, k) { if (i.duplicado) dups.push(['xp', k, i, i.estabelecimento]); });
  if (th) th.itens.forEach(function (i, k) { if (i.duplicado) dups.push(['th', k, i, i.descricao]); });
  if (dups.length) h += '<div class="card">' + cab('Possíveis duplicados', 'já estão na planilha', true) + dups.map(function (d) {
    var i = d[2];
    return '<div class="rev-item dup"><div class="lin1">' + selo(d[0] === 'xp' ? 'XP' : i.origem) + '<div class="meio" style="flex:1;min-width:0"><b>' + esc(d[3]) + '</b><div class="info">' + esc(i.data || '') + (i.parcela && i.parcela !== '-' ? ' · ' + esc(i.parcela) : '') + '</div></div><span class="valor">' + brl(i.valor) + '</span></div>' +
      '<div class="chips peq"><button class="chip ' + (i.decisao === 'remover' ? 'ativo' : '') + '" data-a="decisao" data-v="' + d[0] + ':' + d[1] + ':remover">Não lançar</button>' +
      '<button class="chip ' + (i.decisao === 'lancar' ? 'ativo' : '') + '" data-a="decisao" data-v="' + d[0] + ':' + d[1] + ':lancar">Lançar mesmo assim</button></div></div>';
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
        '<select data-c="revXP" data-v="' + k + ':categoria" aria-label="Categoria">' + opcoesCategorias(i.categoria, 'Escolher categoria') + '</select></div></div>';
    }).join('') + '</div>';
    h += '<div class="card" style="gap:0">' + '<button class="item clicavel" style="background:none;border:0;width:100%;text-align:left;padding:0" data-a="mostrarProntos"><div class="meio"><b>' + (r.mostrarProntos ? '▾ ' : '▸ ') + prontos.length + ' itens da XP já conhecidos</b><small>nome e categoria vêm do dicionário (Val_Unicos)</small></div><span class="valor">' + brl(soma(prontos)) + '</span></button>' +
      (r.mostrarProntos ? prontos.map(function (i) { return '<div class="item">' + selo('XP') + '<div class="meio"><b>' + esc(i.nome || i.estabelecimento) + '</b><small>' + esc(String(i.data).slice(0, 5)) + ' · ' + esc(rotuloCat(i.categoria)) + (i.parcela !== '-' ? ' · ' + esc(i.parcela) : '') + (i.grupo ? ' · ' + i.grupo.itens.length + ' compras' : '') + '</small></div><span class="valor">' + brl(i.valor) + '</span></div>'; }).join('') : '') + '</div>';
  }

  // Thuany
  if (th) {
    var comIndice = th.itens.map(function (i, k) { return [i, k]; });
    // 1. compras novas (à vista ou 1ª parcela) — as únicas que pedem decisão
    ['SAN', 'DEB'].forEach(function (o) {
      var lista = comIndice.filter(function (x) { var i = x[0]; return i.origem === o && i.situacao !== 'prevista' && i.situacao !== 'semRegistro' && (!i.duplicado || i.decisao === 'lancar'); });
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
          (i.pessoa ? ' · ' + esc(i.pessoa) : '') + (i.categoria ? ' · ' + esc(rotuloCat(i.categoria)) : '') + '</small></div><span class="valor">' + brl(i.valor) + '</span></div>';
      }).join('') : '') + '</div>';
    if (th.ignorados.length) h += '<div class="suave" style="font-size:12px;line-height:1.5"><b>Ignorados automaticamente:</b> ' + th.ignorados.map(function (i) { return esc(i.descricao) + ' ' + v(brl(Math.abs(i.valor))) + ' (' + esc(i.motivo) + ')'; }).join(' · ') + '</div>';
  }
  if (xp && xp.ignorados.length) h += '<div class="suave" style="font-size:12px">XP ignorados: ' + xp.ignorados.map(function (i) { return esc(i.descricao) + ' ' + v(brl(i.valor)) + ' (' + esc(i.motivo) + ')'; }).join(' · ') + '</div>';

  var pend = pendenciasRev(), prontos = aLancar() - pend;
  h += '<div class="barra-fixa">' + (prontos > 0 ? '<button class="botao" data-a="lancarRev">Lançar ' + prontos + (prontos > 1 ? ' prontos' : ' pronto') + (pend ? '' : ' nas planilhas') + '</button>' : '') +
    (pend ? '<button class="botao pend" data-a="irPendente">Falta escolher ' + pend + (pend > 1 ? ' itens' : ' item') + ' · mostrar</button>' : '') +
    (!prontos && !pend ? '<button class="botao" data-a="concluirRev">Concluir o mês</button>' : '') + '</div>' +
    '<div style="text-align:center;margin-top:8px"><a href="#" data-a="descartarRasc" class="suave" style="font-size:12px">Descartar rascunho e leituras deste mês</a></div>';
  return h;
}
function revThuany(i, k) {
  var info = esc(String(i.data || '').slice(0, 5)) + (i.grupo ? ' · ' + i.grupo.itens.length + ' itens · grupo automático' : '') + (i.parcela && i.parcela !== '-' ? ' · parcela ' + esc(i.parcela) : '') +
    (i.sugestaoDe === 'encargo' ? ' · encargo: pessoal da Thuany' : i.sugestaoDe === 'ultima' ? ' · você marcou como ' + esc(i.pessoa) + ' da última vez' :
      i.sugestaoDe ? ' · ' + esc(i.sugestaoDe) : '');
  var h = '<div class="rev-item' + (thPendente(i) ? ' pendente' + (!i.pessoa ? ' sem-pessoa' : '') : '') + '"><div class="lin1">' + selo(i.origem) + '<div class="meio" style="flex:1;min-width:0"><b>' + esc(i.descricao) + '</b><div class="info">' + info + '</div></div><span class="valor">' + brl(i.valor) + '</span></div>' +
    '<div class="chips peq">' + ['Família', 'Thuany', 'Mãe Thuany'].map(function (p) { return '<button class="chip ' + (i.pessoa === p ? 'ativo' : '') + '" data-a="revPessoa" data-v="' + k + ':' + p + '">' + p + '</button>'; }).join('') + '</div>';
  if (i.pessoa === 'Família') h += '<select data-c="revTh" data-v="' + k + ':categoria" aria-label="Categoria">' + opcoesCategorias(i.categoria, 'Escolher categoria') + '</select>';
  else if (i.pessoa) h += '<div class="info">Informativo: não entra no rateio. Vai para a planilha da Thuany e para a aba pessoal dela.</div>';
  if (i.origem === 'DEB' && !i.grupo && i.pessoa && !(i.sugestaoDe && /^regra/.test(i.sugestaoDe)))
    h += '<label class="info" style="display:flex;gap:8px;align-items:center"><input type="checkbox" style="width:18px;min-height:18px" data-c="revLembrar" data-v="' + k + '"' + (i.lembrar ? ' checked' : '') + '> Lembrar esta escolha para ' + esc(nucleo(i.descricao)) + '</label>';
  return h + '</div>';
}
function nucleo(desc) { return String(desc).replace(/^Pix\s*·\s*/i, '').replace(/\s*\(débito\)\s*$/i, '').trim(); }

function lancarRev(soConcluir) {
  var r = S.rev, dados = { ano: r.ano, mes: r.mes, xp: [], thuany: [], lembrar: [] }, pend = pendenciasRev();
  if (!soConcluir) {
    if (r.xp) r.xp.itens.forEach(function (i) {
      if (i.decisao !== 'lancar' || xpPendente(i)) return;
      dados.xp.push({ chave: i.chave, data: i.data, estabelecimento: i.estabelecimento, valor: i.valor, parcela: i.parcela, nome: String(i.nome || '').trim() || i.estabelecimento, categoria: i.categoria, grupo: i.grupo, forcar: !!i.duplicado });
    });
    if (r.thuany) r.thuany.itens.forEach(function (i) {
      if (i.decisao !== 'lancar' || thPendente(i)) return;
      dados.thuany.push({ chave: i.chave, descricao: i.descricao, pessoa: i.pessoa, categoria: i.pessoa === 'Família' ? i.categoria : '', valor: i.valor, parcela: i.parcela,
        origem: i.origem, data: i.data, original: i.original, grupo: i.grupo, forcar: !!i.duplicado });
      if (i.lembrar) dados.lembrar.push({ padrao: '*' + nucleo(i.descricao).toUpperCase() + '*', pessoa: i.pessoa, categoria: i.pessoa === 'Família' ? i.categoria : '' });
    });
  }
  dados.concluir = pend === 0;   // depois deste lançamento não sobra nada pendente
  salvarRascunho().then(function () {
    return comCarga('Gravando nas planilhas…', api('lancarRevisao', dados));
  }).then(function (res) {
    S.envio = { csv: null, pdf: null, prints: [] }; S.rascSit = null;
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
  return h + '<button class="botao" data-a="verPainelLancado">Ver o painel do mês</button></div>';
}

// ------------------------------------------------------------------ manual

function telaManual() {
  var r = S.envioRef || S.proximo;
  var h = topo('Lançamentos manuais', nomeMes(r), seletorMes('mesEnvio', r, [S.proximo]));
  if (!S.fixos && !S.ocupado) { setTimeout(function () { comCarga('Conferindo as contas fixas…', api('fixosDoMes', { ano: r.ano, mes: r.mes })).then(function (f) { S.fixos = f; render(); }); }, 0); return h + '<div class="carregando"><div class="roda"></div>Conferindo as contas fixas…</div>'; }
  if (S.ocupado) return h + caixaCarga();
  h += caixaErro();
  var f = S.fixos, faltam = f.fixos.filter(function (x) { return !x.lancado; });
  h += '<div class="card">' + cab('Casa · contas fixas de ' + MESES[r.mes - 1].toLowerCase(), faltam.length ? faltam.length + ' para lançar' : 'todas lançadas', true) +
    f.fixos.map(function (x) { return '<div class="linha-valor"><span>' + (x.lancado ? '<span class="ok">✓</span> ' : '') + esc(x.nome) + '</span><span>' + brl(x.valor) + '</span></div>'; }).join('');
  if (f.luz.pedir) {
    h += f.luz.lancado != null ? '<div class="linha-valor"><span><span class="ok">✓</span> Luz</span><span>' + brl(f.luz.lancado) + '</span></div>'
      : '<label class="campo">Luz · falta o valor' + (f.luz.media12 ? ' (média 12m ' + brl(f.luz.media12) + ')' : '') + '<input id="luz" inputmode="decimal" placeholder="R$ 0,00"></label>';
  }
  if (faltam.length || f.luz.lancado == null) h += '<button class="botao" data-a="lancarFixos">Lançar contas fixas</button>';
  h += '<span class="suave" style="font-size:12px">Valores e lista em Ajustes. Vão para a ANO com data 01/' + String(r.mes).padStart(2, '0') + '.</span></div>';

  var m = S.manual;
  var chips = function (campo, ops) { return '<div class="chips peq rolar">' + ops.map(function (o) { return '<button class="chip ' + (String(m[campo]) === String(o[0]) ? 'ativo' : '') + '" data-a="manual" data-v="' + campo + ':' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div>'; };
  var pessoas = m.quemPagou === 'Trindade' ? [['Família', 'Família'], ['Trindade', 'Trindade'], ['Thuany', 'Thuany']] : [['Família', 'Família'], ['Thuany', 'Thuany'], ['Mãe Thuany', 'Mãe Thuany']];
  h += '<div class="card">' + cab('Lançamento manual', 'dinheiro, outro cartão ou Pix', true) +
    '<div class="duas"><label class="campo">Valor<input id="m-valor" inputmode="decimal" placeholder="R$ 0,00"></label><label class="campo">Data<input id="m-data" type="date" value="' + hojeISO() + '"></label></div>' +
    '<label class="campo">Descrição<input id="m-desc" placeholder="Ex.: Feira de domingo"></label>' +
    '<label class="campo">Forma de pagamento</label>' + chips('forma', [['Dinheiro', 'Dinheiro'], ['Outro cartão', 'Outro cartão'], ['Pix', 'Pix']]) +
    '<label class="campo">Quem pagou</label>' + chips('quemPagou', [['Trindade', 'Trindade'], ['Thuany', 'Thuany']]) +
    '<label class="campo">De quem é</label>' + chips('pessoa', pessoas) +
    (m.pessoa === 'Família' ? '<label class="campo">Categoria<select id="m-cat">' + opcoesCategorias(m.categoria, 'Escolher categoria') + '</select></label>' : '') +
    '<label class="campo">Parcelas</label>' + chips('parcelas', [[1, 'À vista'], [2, '2x'], [3, '3x'], [6, '6x'], [10, '10x'], [12, '12x']]) +
    '<span class="suave" style="font-size:12px">' + explicaManual(m) + '</span>' +
    '<button class="botao" data-a="salvarManual">Salvar lançamento</button></div>';
  return h;
}
function explicaManual(m) {
  if (m.quemPagou === 'Trindade') return m.pessoa === 'Família' ? 'Vai para a ANO e entra no rateio.' : m.pessoa === 'Trindade' ? 'Vai para a ANO como PESSOAL (fora do rateio).' : 'Vai para a ANO como PESSOAL THUANY (entra inteiro no repasse).';
  return m.pessoa === 'Família' ? 'Vai para a planilha da Thuany e abate do repasse (metade).' : 'Vai para a planilha da Thuany, só informativo.';
}
function hojeISO() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function lerValor(s) { s = String(s || '').replace(/[R$\s]/g, ''); if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); var n = parseFloat(s); return isFinite(n) ? Math.round(n * 100) / 100 : NaN; }

function salvarManual() {
  var m = S.manual, r = S.envioRef || S.proximo;
  var valor = lerValor(document.getElementById('m-valor').value), desc = document.getElementById('m-desc').value.trim();
  var d = document.getElementById('m-data').value.split('-');
  var cat = m.pessoa === 'Família' ? (document.getElementById('m-cat') || {}).value : '';
  if (!(valor > 0) || !desc || (m.pessoa === 'Família' && !cat)) { toast('Preencha valor, descrição' + (m.pessoa === 'Família' ? ' e categoria' : '') + '.'); return; }
  var dados = { ano: r.ano, mes: r.mes, quemPagou: m.quemPagou, pessoa: m.pessoa, descricao: desc, valor: valor, data: d[2] + '/' + d[1] + '/' + d[0],
    categoria: cat, parcelas: m.parcelas, forma: m.forma };
  comCarga('Conferindo…', api('lancarManual', Object.assign({ simular: true }, dados))).then(function (sim) {
    if (sim.duplicados && sim.duplicados.length && !confirm('Parece que este lançamento já existe. Lançar mesmo assim?')) return;
    if (sim.duplicados && sim.duplicados.length) dados.forcar = true;
    return comCarga('Gravando…', api('lancarManual', Object.assign({ simular: false }, dados))).then(function () {
      toast('Lançado em ' + MESES[r.mes - 1].toLowerCase() + '.'); S.manual.categoria = ''; S.fixos = null; S.lanc = null; render();
    });
  }).catch(function () { });
}
function lancarFixos() {
  var r = S.envioRef || S.proximo, el = document.getElementById('luz'), luz = el ? lerValor(el.value) : null;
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
  h += '<div class="card">' + cab('Palavras-chave das sugestões', 'estabelecimento novo da XP cujo nome contém a palavra', true) + (c.palavrasChave || []).map(function (g, i) {
    return '<div class="ajuste"><div class="meio"><span>' + esc(g.palavra) + '</span><small>' + esc(rotuloCat(g.categoria)) + '</small></div><button class="x" data-a="tirarPalavra" data-v="' + i + '" aria-label="Remover">×</button></div>';
  }).join('') + '<button class="botao sec peq" data-a="novaPalavra">+ Nova palavra-chave</button></div>';
  h += '<div class="card">' + cab('Regras aprendidas', 'criadas nas revisões', true) + ((c.regrasAprendidas || []).length ? c.regrasAprendidas.map(function (g, i) {
    return '<div class="ajuste"><div class="meio"><span>' + esc(g.padrao) + '</span><small>' + esc(g.pessoa) + (g.categoria ? ' · ' + esc(rotuloCat(g.categoria)) : '') + '</small></div><button class="x" data-a="tirarAprendida" data-v="' + i + '" aria-label="Remover">×</button></div>';
  }).join('') : '<span class="suave" style="font-size:13px">Nenhuma ainda. Marque “Lembrar” na revisão.</span>') + '</div>';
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
    linha('Parte A', 'repasse pela lista da família e Relatorio lendo o ano escolhido', '<button class="botao sec peq" data-a="parteA">Ver</button>') +
    linha('Virada para ' + (new Date().getFullYear() + 1), 'cria ANO' + String(new Date().getFullYear() + 1).slice(2) + ' e Lançamentos' + String(new Date().getFullYear() + 1).slice(2) + ' com as parcelas que continuam', '<button class="botao sec peq" data-a="virada">Ver</button>') + '</div>';
  // desempenho
  h += '<div class="card">' + cab('Desempenho', 'tempo de cada abertura, em segundos', true) + ((S.tempos || []).length ? S.tempos.map(function (t) {
    var seg = function (ms) { return ms == null || ms === '' ? '—' : num(ms / 1000, 1); };
    return '<div class="ajuste"><div class="meio"><span>' + esc(t.o) + ' · ' + esc(t.quando) + '</span><small>' + (t.cache ? 'da memória' : 'leu as planilhas: XP ' + seg(t.lerXP) + ' s · Thuany ' + seg(t.lerThuany) + ' s') +
      ' · cálculo ' + seg(t.calcular) + ' s · servidor ' + seg(t.total) + ' s</small></div><b class="v">' + seg(t.tela) + ' s</b></div>';
  }).join('') + '<span class="suave" style="font-size:12px">O número da direita é o total visto por você: inclui a internet e o tempo do Apps Script acordar.</span>' : '<span class="suave" style="font-size:13px">Abra o painel para medir.</span>') + '</div>';
  h += '<div class="card">' + cab('Conta', '', true) + linha(esc(S.usuario.nome), esc(S.usuario.email), '<button class="botao sec peq" data-a="sair">Sair</button>') +
    '<span class="suave" style="font-size:12px">Versão ' + esc(S.usuario.versao) + (MOCK ? ' · modo demonstração (dados fictícios)' : '') + '</span></div>';
  return h;
}
var salvarCfgTimer = null, cfgPendente = {};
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
  aba: function (el) { if (S.aba === 'revisao') salvarRascunho(); S.aba = el.getAttribute('data-v'); S.erro = null; if (S.aba === 'enviar') S.rascSit = null; if (S.aba !== 'revisao') S.resultado = null; if (S.aba === 'lancamentos') S.lancFiltro.grupo = null; render(); window.scrollTo(0, 0); },
  tema: function () { S.tema = temaEfetivo() === 'noite' ? 'dia' : 'noite'; gravarLocal('tema', S.tema); aplicarTema(); render(); },
  temaFixo: function (el) { S.tema = el.getAttribute('data-v'); gravarLocal('tema', S.tema); aplicarTema(); render(); },
  visao: function (el) { S.visao = el.getAttribute('data-v'); render(); },
  abrirGrupo: function (el) { var n = el.getAttribute('data-v'); S.abertos[n] = !S.abertos[n]; render(); },
  compSel: function (el) { S.compSel = +el.getAttribute('data-v'); render(); },
  verLanc: function (el) { S.aba = 'lancamentos'; S.lancFiltro = { origem: 'Todos', pessoa: 'Todas', grupo: el.getAttribute('data-v') }; render(); window.scrollTo(0, 0); },
  irEnviar: function () { S.envioRef = S.ref; S.aba = 'enviar'; S.fixos = null; S.rascSit = null; render(); window.scrollTo(0, 0); },
  desfazer: function () {
    comCarga('Conferindo o último lançamento…', api('desfazer', { simular: true })).then(function (u) {
      var lista = u.itens.map(function (i) { return '<div class="linha-valor"><span>' + selo(i.destino === 'XP' ? 'XP' : 'SAN') + ' ' + esc(i.descricao) + ' <small>linha ' + i.linha + '</small>' +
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
  nada: function () { },
  limparGrupo: function () { S.lancFiltro.grupo = null; render(); },
  filtroOrigem: function (el) { S.lancFiltro.origem = el.getAttribute('data-v'); render(); },
  filtroPessoa: function (el) { S.lancFiltro.pessoa = el.getAttribute('data-v'); render(); },
  abrirLanc: function (el, ev) { if (ev.target.closest('[data-a="editarLanc"]')) return; var id = el.getAttribute('data-v'); S.lancAberto = S.lancAberto === id ? null : id; render(); },
  editarLanc: function (el) { editarLanc(el.getAttribute('data-v')); },
  salvarEdicao: function (el) { salvarEdicao(el.getAttribute('data-v')); },
  escolherChip: function (el) { el.parentNode.querySelectorAll('.chip').forEach(function (c) { c.classList.remove('ativo'); }); el.classList.add('ativo'); },
  fecharFolha: fecharFolha,
  limparArq: function (el, ev) { ev.preventDefault(); var t = el.getAttribute('data-v'); if (t === 'prints') S.envio.prints = []; else S.envio[t] = null; render(); },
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
  decisao: function (el) { var p = el.getAttribute('data-v').split(':'); var lista = p[0] === 'xp' ? S.rev.xp.itens : S.rev.thuany.itens; lista[+p[1]].decisao = p[2]; mudouItem(lista[+p[1]]); render(); },
  mostrarPrevistas: function () { S.rev.mostrarPrevistas = !S.rev.mostrarPrevistas; render(); },
  mostrarProntos: function () { S.rev.mostrarProntos = !S.rev.mostrarProntos; render(); },
  revPessoa: function (el) { var p = el.getAttribute('data-v').split(':'); var i = S.rev.thuany.itens[+p[0]]; i.pessoa = p[1]; mudouItem(i); render(); },
  lancarRev: lancarRev,
  irPendente: function () {
    var el = document.querySelector('.rev-item.pendente'); if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    var campo = el.querySelector('select, .chips'); if (campo && campo.focus) setTimeout(function () { campo.focus(); }, 400);
  },
  verPainelLancado: function () { var r = S.rev; S.resultado = null; S.rev = null; S.aba = 'painel'; S.visao = 'familia'; S.envioRef = somarMes(r, 1); carregarInicio({ ano: r.ano, mes: r.mes }); },
  manual: function (el) {
    var p = el.getAttribute('data-v').split(':'); var catEl = document.getElementById('m-cat'); if (catEl) S.manual.categoria = catEl.value;
    keepCampos(function () { S.manual[p[0]] = p[0] === 'parcelas' ? +p[1] : p[1];
      if (p[0] === 'quemPagou') { if (S.manual.quemPagou === 'Thuany' && S.manual.pessoa === 'Trindade') S.manual.pessoa = 'Família'; if (S.manual.quemPagou === 'Trindade' && S.manual.pessoa === 'Mãe Thuany') S.manual.pessoa = 'Família'; }
      render(); });
  },
  salvarManual: salvarManual,
  lancarFixos: lancarFixos,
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
  tirarAprendida: function (el) { var l = S.config.regrasAprendidas.slice(); l.splice(+el.getAttribute('data-v'), 1); salvarCfg({ regrasAprendidas: l }); render(); },
  sair: function () { sair(false); }
};
function keepCampos(fn) {   // preserva o que já foi digitado no formulário manual ao trocar um chip
  var ids = ['m-valor', 'm-desc', 'm-data'], vals = {};
  ids.forEach(function (i) { var e = document.getElementById(i); if (e) vals[i] = e.value; });
  fn();
  ids.forEach(function (i) { var e = document.getElementById(i); if (e && vals[i] != null) e.value = vals[i]; });
}
var MUDANCAS = {
  mesPainel: function (el) { var p = el.value.split('-'); trocarMesPainel(+p[0], +p[1]); },
  mesLanc: function (el) { var p = el.value.split('-'); S.lanc = null; trocarMesPainel(+p[0], +p[1]); },
  mesEnvio: function (el) { var p = el.value.split('-'); S.envioRef = { ano: +p[0], mes: +p[1] }; S.fixos = null; S.rascSit = null; render(); },
  arquivo: aoEscolherArquivo,
  revXP: function (el) { var p = el.getAttribute('data-v').split(':'), i = S.rev.xp.itens[+p[0]]; i[p[1]] = el.value; mudouItem(i); if (p[1] === 'categoria') render(); },
  revTh: function (el) { var p = el.getAttribute('data-v').split(':'), i = S.rev.thuany.itens[+p[0]]; i[p[1]] = el.value; mudouItem(i); render(); },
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
  cfgMesmo: function (el) { salvarCfg({ agruparMesmoEstabelecimento: el.checked }); }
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
}

aplicarTema();
iniciarLogin();
})();
