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
  lanc: null, lancFiltro: { origem: 'Todos', pessoa: 'Todas', busca: '' }, lancAberto: null,
  envio: envioVazio(), envioRef: null, rev: null, resultado: null,
  fixos: null, manual: { quemPagou: 'Trindade', pessoa: 'Família', forma: 'Dinheiro', parcelas: 1 },
  tema: lerLocal('tema') || 'auto', ocupado: null, erro: null
};

// ------------------------------------------------------------------ util

function lerLocal(k) { try { return localStorage.getItem('orc_' + k); } catch (e) { return null; } }
function gravarLocal(k, v) { try { if (v == null) localStorage.removeItem('orc_' + k); else localStorage.setItem('orc_' + k, v); } catch (e) { } }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function mesCap(m) { return m.charAt(0).toUpperCase() + m.slice(1); }   // jul → Jul (rótulo dos gráficos)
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
/** Fontes que entram no repasse e ainda não foram lançadas no mês (o repasse fica parcial). */
function faltaRepasse(p) {
  var s = p.situacao || {}, f = []; if (s.antigo) return '';
  if (s.xp === false) f.push('XP'); if (s.san === false) f.push('Santander'); if (s.deb === false) f.push('débitos');
  return f.length ? 'parcial · falta ' + (f.length > 1 ? f.slice(0, -1).join(', ') + ' e ' + f[f.length - 1] : f[0]) : '';
}
var VERSAO_SITE = '0.8.0';
function mesAberto(p) { var s = p.situacao; return !!p.projecao || !!(s && !s.antigo && !s.xp); }   // em aberto: a fatura da XP do mês ainda não entrou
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
function norm(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); }
function plural(n, um, varios) { return n + ' ' + (n === 1 ? um : varios); }
function rotuloCat(c) {
  if (!c) return '';
  var m = String(c).match(/^(.+?)\s+-\s+(.+)$/);
  // só reescreve quando veio TUDO EM MAIÚSCULAS da planilha; nomes já escritos (Cursos/Livros, iFood) ficam como estão
  var t = function (s) {
    if (s !== s.toUpperCase()) return s;
    s = s.toLowerCase(); s = s.charAt(0).toUpperCase() + s.slice(1);
    return s.replace(/\bifood\b/i, 'iFood').replace(/\b(thuany|trindade|sophie)\b/gi, function (w) { return w.charAt(0).toUpperCase() + w.slice(1); }).replace(/\bxp\b/gi, 'XP');
  };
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
function opcoesEventos(sel, vazio) {
  return '<option value="">' + (vazio || '(nenhum)') + '</option>' + ((S.config && S.config.eventos) || []).map(function (e) { return '<option value="' + esc(e.nome) + '"' + (e.nome === sel ? ' selected' : '') + '>' + esc(e.nome) + '</option>'; }).join('');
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
/** Categoria macro da viagem pelo nome e pela categoria (mesma regra do servidor). */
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
  return '<div class="duas"><select data-c="revEv" data-v="' + lista + ':' + k + ':evento" aria-label="Evento">' + opcoesEventos(i.evento, 'Sem evento') + '</select>' +
    (i.evento ? '<select data-c="revEv" data-v="' + lista + ':' + k + ':macro" aria-label="Categoria macro da viagem">' + opcoesMacros(i.macro) + '</select>' : '<span></span>') + '</div>';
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

var ACOES_QUE_GRAVAM = { editarLoja: 1, juntarLojas: 1, aplicarEvento: 1, renomearPessoasThuany: 1, salvarItem: 1, salvarClassificacao: 1, renomearPessoalComPrevia: 1, unificarCategorias: 1, renomearCatThuany: 1, editarFixoDoMes: 1, salvarCatThuany: 1, definirEvento: 1, redefinir: 1, redefinirVarios: 1, lancarRevisao: 1, lancarManual: 1, lancarFixos: 1, editarLancamento: 1, desfazer: 1, salvarConfig: 1, registrarRepasse: 1,
  parteA: 1, virarAno: 1, criarCategoria: 1, renomearCategoria: 1, excluirCategoria: 1, mudarValor: 1, separarCompraXP: 1, atualizarDados: 1, categorizarRadar: 1 };
/** Toda gravação invalida o radar quando começa e de novo quando termina, e o radar não é relido enquanto alguma gravação está em andamento
 *  (senão a leitura feita no meio da gravação voltava com os dados antigos e a compra salva continuava na lista). */
function invalidarRadar() { if (S.radar) S.radarVelho = S.radar; S.radar = null; S.radarGer = (S.radarGer || 0) + 1; }
function api(acao, dados) {
  var grava = ACOES_QUE_GRAVAM[acao] && !(dados && dados.simular), p = apiBruto(acao, dados);
  if (grava) {
    S.gravando = (S.gravando || 0) + 1;
    var fim = function () { S.gravando--; invalidarRadar(); setTimeout(buscarRadar, 80); };
    p.then(fim, fim);
  }
  return p;
}
function apiBruto(acao, dados) {
  if (ACOES_QUE_GRAVAM[acao] && !(dados && dados.simular)) { limparCachePainel(); invalidarRadar(); }
  if (ACOES_QUE_GRAVAM[acao] && !(dados && dados.simular) && !MOCK) { clearTimeout(S.tAquecer); S.tAquecer = setTimeout(function () { api('aquecer', { ano: (S.ref || {}).ano }).catch(function () { }); }, 5000); }
  if (MOCK) return window.MockAPI(acao, dados || {});
  // limite de tempo: a tela nunca fica esperando para sempre (o Google derruba qualquer pedido perto de 6 minutos)
  var limite = acao === 'foraDoRadar' || acao === 'lancamentos' ? 90000 : acao === 'categorizarRadar' ? 180000 : 420000;
  var corta = window.AbortController ? new AbortController() : null, relogio = corta && setTimeout(function () { corta.abort(); }, limite);
  return fetch(CONF.API_URL, { method: 'POST', body: JSON.stringify({ token: S.token, acao: acao, dados: dados || {} }), signal: corta ? corta.signal : undefined })
    .then(function (r) { return r.text().then(function (t) { clearTimeout(relogio); return { ok: r.ok, status: r.status, json: function () { return JSON.parse(t); } }; }); })
    .catch(function () {
      clearTimeout(relogio);   // "Failed to fetch": a conexão caiu ou o Google derrubou o pedido (passou de 6 min) sem resposta legível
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
function limparCachePainel() { CACHE_PAINEL = {}; PREFETCH_ATIVO++; S.anual = null; }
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
    S.usuario = r.usuario; S.config = r.config; baseCfg(); S.categorias = r.categorias; S.meses = r.meses;
    r.painel.tempos = Object.assign({}, r.painel.tempos, { tela: Date.now() - t0 });
    anotarTempos(r.painel, 'abrir');
    S.painel = r.painel; S.ref = r.painel.ref; S.ultimo = r.ultimoLancado; S.proximo = r.proximoAEnviar;
    S.avisoMes = r.avisoMes ? { texto: r.avisoMes } : null;
    S.envioRef = r.painel.ref;   // Enviar e Manual abrem no mês do painel; quem troca de mês é você
    S.lanc = null; S.fixos = null;
    render();
    if (r.fixosAuto && r.fixosAuto.lancadas) toast('Contas fixas de ' + MESES[r.fixosAuto.mes - 1].toLowerCase() + ' lançadas sozinhas (' + r.fixosAuto.lancadas + '). Falta a luz.');
    completarPainel(S.ref).then(function () { prefetchAnteriores(S.ref); trocarPessoasSozinho(); }, function () { });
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
    if (!igual(S.ref, ref)) return;   // trocou de mês de novo enquanto este carregava: não sobrescreve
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
  var itens = [['painel', 'Painel'], ['enviar', 'Lançar'], ['lancamentos', 'Lançamentos'], ['manual', 'Manual'], ['ajustes', 'Ajustes']];
  var atual = S.aba === 'revisao' ? 'enviar' : S.aba === 'radar' ? 'lancamentos' : S.aba;
  return '<nav class="nav"><span class="marca-app">Orçamento Familiar</span>' + itens.map(function (i) {
    return '<button data-a="aba" data-v="' + i[0] + '" class="' + (atual === i[0] ? 'ativo' : '') + '">' + icone(i[0]) + '<span class="rt">' + i[1] + '</span>' + (i[0] === 'lancamentos' ? selosRadarNav() : '') + '</button>';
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

/** Na primeira abertura: a coluna Pessoa da Thuany passa a usar "Família" e "Trindade" (o painel mostra o resumo, com Desfazer). */
function trocarPessoasSozinho() {
  var c = S.config || {}; if (c.pessoasThuanyNovas || S.trocandoPessoas) return;
  S.trocandoPessoas = true;
  api('renomearPessoasThuany', { simular: false }).then(function () { S.trocandoPessoas = false; S.config.pessoasThuanyNovas = true; limparCachePainel(); S.lanc = null; },
    function () { S.trocandoPessoas = false; });
}
function telaPainel() {
  if (S.cl) return telaClassificar();
  var p = S.painel;
  if (S.ref && !igual(p.ref, S.ref)) {   // o mês foi trocado em outra tela: o painel acompanha
    if (!S.ocupado) setTimeout(function () { trocarMesPainel(S.ref.ano, S.ref.mes); }, 0);
    return topo('Orçamento Familiar', nomeMes(S.ref), seletorMesAno(S.ref)) + esqueleto('painel', 'Calculando ' + MESES[S.ref.mes - 1].toLowerCase() + '…');
  }
  if (S.modoPainel === 'ano') return telaAnual(topo('Orçamento Familiar', String(S.anoSel), seletorMesAno(p.ref)));
  var h = topo('Orçamento Familiar', nomeMes(p.ref), seletorMesAno(p.ref));
  h += '<div class="chips">' + [['familia', 'Família'], ['trindade', 'Trindade'], ['thuany', 'Thuany'], ['eventos', 'Eventos']].map(function (c) {
    return '<button class="chip ' + (S.visao === c[0] ? 'ativo' : '') + '" data-a="visao" data-v="' + c[0] + '">' + c[1] + '</button>';
  }).join('') + '</div>';
  if (S.ocupado) return h + caixaCarga();
  if (S.visao === 'eventos') return h + caixaErro() + painelEventos();
  if (S.avisoMes) h += '<div class="aviso">⚠ ' + esc(S.avisoMes.texto) + '</div>';
  h += situacaoArquivos(p) + caixaErro();
  var faixaRd = S.visao === 'familia' ? faixaRadarPainelMes(p.ref) : '';
  if ((S.visao === 'trindade' || S.visao === 'thuany') && !p.pessoais) return h + '<div class="carregando"><div class="roda"></div>carregando…</div>';
  if (S.visao === 'trindade') return h + pessoalTrindade(p);
  if (S.visao === 'thuany') return h + pessoalThuany(p);
  // "Eventos separados": o mês mostra só o dia a dia; as viagens ficam no quadro Eventos (o repasse não muda)
  var pv = S.eventosSeparados && p.semEventos ? Object.assign({}, p, p.semEventos) : p;
  var chipsEv = p.semEventos ? '<div class="chips peq"><button class="chip ' + (!S.eventosSeparados ? 'ativo' : '') + '" data-a="eventosSep" data-v="0">Mês com os eventos</button><button class="chip ' + (S.eventosSeparados ? 'ativo' : '') + '" data-a="eventosSep" data-v="1">Eventos separados</button></div>' : '';
  var an = p.analise;
  var ordem = [oQueMudou(pv), categorias(pv),
    pizza(pv.grupos.map(function (g) { return { nome: g.nome, valor: g.valor }; }), 'Para onde foi o dinheiro', 'família · ' + MESES[p.ref.mes - 1].toLowerCase() + ' · toque para ver os lançamentos', true),
    ondeSeCome(p), cardEventos(p.eventos, 'fam'), cardRanking(an, 'família · ' + MESES[p.ref.mes - 1].toLowerCase()),
    an ? cardComprometido(an.mensal, 'Comprometido × novo · família') : '', cardTerminam(an), compromissos(p), cardAssinaturas(p)];
  // a ordem é a do celular; no computador os quadros se repartem em duas colunas, sempre pondo o próximo na coluna mais baixa (equilibrarGrade)
  return h + faixaRd + kpis(pv) + chipsEv + alertaParcelasPainel(p) + '<div class="grade-o"><div class="gcol">' +
    ordem.map(function (c, n) { return c ? '<div class="gi" data-ord="' + n + '">' + c + '</div>' : ''; }).join('') + '</div><div class="gcol"></div></div>';
}

/** Parcelas com problema neste mês (repetida, faltando, fora de ordem, parou). Some quando não há nada. */
function alertaParcelasPainel(p) {
  var a = p.alertasParcelas || []; if (!a.length) return '';
  var grave = a.some(function (x) { return x.tipo === 'repetida'; });
  return '<div class="alerta-parc' + (grave ? ' grave' : '') + '"><b>' + (grave ? 'Parcela lançada duas vezes' : 'Confira ' + plural(a.length, 'parcela', 'parcelas')) + '</b>' +
    a.slice(0, 4).map(function (x) { return '<span>' + esc(nomeBonito(x.nome)) + ': ' + esc(x.texto) + '</span>'; }).join('') +
    '<button class="chip peq-chip" data-a="conferirParcelas">Conferir todas</button></div>';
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
    if (x[0] === 'FIX' && !x[2]) { est = 'falta'; conta = ''; }
    if (est === 'falta') falta++;
    var rot = { desligado: 'desabilitado', feito: 'lançado', falta: 'falta enviar', andamento: 'revisão em andamento ' + conta }[est];
    return '<button class="arq-ico ' + est + (conta && est === 'falta' ? ' comtexto' : '') + '" style="--cor:' + x[3] + ';--corTexto:' + x[4] + '" data-a="' + (est === 'falta' || est === 'andamento' ? 'irEnviar' : 'nada') + '" aria-label="' + x[1] + ': ' + (x[0] === 'FIX' && est === 'falta' ? 'falta o valor da luz' : rot) + '">' +
      x[1] + (est === 'feito' ? '<i>✓</i>' : '') + (conta ? '<small>' + conta + '</small>' : '') + '</button>';
  }).join('');
  return '<div class="arquivos">' + botoes + (falta ? '<span class="suave" style="font-size:12px">' + (falta === 1 ? 'falta 1 item' : 'faltam ' + falta + ' itens') + '</span>' : '') + '</div>';
}

/** Radar: toda compra precisa de categoria. Grave = repasse/total da família errado; estatística = compra pessoal sem categoria. */
function radarAtual() { return S.radar || S.radarVelho || null; }
function radarContar(itens, filtro) {
  var c = { grave: 0, estat: 0 };
  (itens || []).forEach(function (i) { if (filtro && !filtro(i)) return; c[i.gravidade === 'grave' ? 'grave' : 'estat']++; });
  return c;
}
/** Busca o radar sem travar a tela; some o resultado antigo se algo foi gravado no meio do caminho. */
function buscarRadar() {
  if (S.radar || S.radarCarregando || !S.usuario || S.gravando > 0) return;
  if (S.radarFalhou && Date.now() - S.radarFalhou < 30000) return;
  S.radarCarregando = true; var g = S.radarGer || 0;
  api('foraDoRadar', {}).then(function (r) {
    S.radarCarregando = false;
    if (g !== (S.radarGer || 0)) { buscarRadar(); return; }
    S.radar = r; S.radarVelho = null; S.radarFalhou = 0;
    var a = document.activeElement;
    if (!(a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)) && !S.ed) render();
  }, function () { S.radarCarregando = false; S.radarFalhou = Date.now(); if (S.aba === 'radar' && !S.ed) render(); });
}
/** Contador do menu (todos os anos): bolinha vermelha = grave, amarela = estatística. */
function selosRadarNav() {
  var R = radarAtual(); if (!R) return '';
  var c = radarContar(R.itens); if (!c.grave && !c.estat) return '';
  return '<span class="rd-pts">' + (c.grave ? '<i class="rd-n g">' + c.grave + '</i>' : '') + (c.estat ? '<i class="rd-n e">' + c.estat + '</i>' : '') + '</span>' +
    '<b class="rd-bd ' + (c.grave ? 'g' : 'e') + '">' + (c.grave || c.estat) + '</b>';
}
/** Faixa fixa de Lançamentos: o estado do mês aberto. */
function faixaRadarLanc() {
  var R = radarAtual();
  if (!R) return '<div class="rd-faixa neutra"><span class="rd-txt">Conferindo as categorias…</span></div>';
  var nTx = (R.textos || []).filter(function (t) { return t.ano === S.ref.ano && t.mes === S.ref.mes; }).length;
  var ref = S.ref, doMes = R.itens.filter(function (i) { return i.ano === ref.ano && i.mes === ref.mes; }), c = radarContar(doMes), fora = R.itens.length - doMes.length, cls, txt;
  if (c.grave) { cls = 'grave'; txt = '<b>● ' + plural(c.grave, 'grave', 'graves') + '</b>' + (c.estat ? ', ' + c.estat + ' sem categoria' : '') + ' · repasse incompleto'; }
  else if (c.estat) { cls = 'estat'; txt = '<b>●</b> ' + plural(c.estat, 'compra sem categoria', 'compras sem categoria') + ' neste mês'; }
  else if (fora) { cls = 'ok'; txt = '✓ Este mês está certo · ' + fora + ' em outros meses'; }
  else { cls = 'ok'; txt = '✓ Tudo categorizado neste mês'; }
  if (nTx) { if (cls === 'ok') { cls = 'estat'; txt = '<b>⚠</b> ' + plural(nTx, 'valor gravado como texto', 'valores gravados como texto') + ' neste mês'; } else txt += ' · ⚠ ' + nTx + ' como texto'; }
  return '<button class="rd-faixa ' + cls + '" data-a="radarAbrir" data-v="todos"><span class="rd-txt">' + txt + '</span><span class="rd-seta">Radar ›</span></button>';
}
/** Painel · mês: só aparece se existe item grave no mês (o repasse está errado). */
function faixaRadarPainelMes(ref) {
  var R = radarAtual(); if (!R) return '';
  var c = radarContar(R.itens, function (i) { return i.ano === ref.ano && i.mes === ref.mes; });
  if (!c.grave) return '';
  return '<button class="rd-faixa grave" data-a="radarAbrir" data-v="' + ref.ano + '"><span class="rd-txt"><b>● ' + plural(c.grave, 'compra grave', 'compras graves') + '</b> neste mês · repasse incompleto</span><span class="rd-seta">Corrigir ›</span></button>';
}
/** Painel · ano: as duas contagens do ano, se houver qualquer pendência. */
function faixaRadarPainelAno(ano) {
  var R = radarAtual(); if (!R) return '';
  var c = radarContar(R.itens, function (i) { return i.ano === ano; });
  if (!c.grave && !c.estat) return '';
  var t = [];
  if (c.grave) t.push('<b class="g">● ' + plural(c.grave, 'grave', 'graves') + '</b>');
  if (c.estat) t.push('<b class="e">● ' + c.estat + '</b> sem categoria');
  return '<button class="rd-faixa ' + (c.grave ? 'grave' : 'estat') + '" data-a="radarAbrir" data-v="' + ano + '"><span class="rd-txt">' + t.join(' · ') + ' em ' + ano + '</span><span class="rd-seta">Radar ›</span></button>';
}
function radarOrigem(i) { return { XP: 'Fatura XP', THUANY: 'Planilha da Thuany', PESSOAL: 'Pessoal Trindade' }[i.destino] || ''; }
var RD_LISTAS = { familia: 'Família', trindade: 'Pessoal Trindade', thuany: 'Pessoal Thuany' };
function radarChave(i) { return i.destino + '|' + i.anoAba + '|' + i.linha; }
/** O que está na tela: o ano escolhido nos chips. */
function radarVisiveis(R) { var a = S.radarAno; return R.itens.filter(function (i) { return a === undefined || a === 'todos' || i.ano === a; }); }
function radarFiltroAtual() { return S.radarAno === undefined ? 'todos' : S.radarAno; }
/** Chave da escolha de uma loja: vale para as compras dela no ano que estava na tela quando a categoria foi escolhida. */
function radarChaveGrupo(id) { return 'g#' + radarFiltroAtual() + '#' + id; }
function radarChaveItem(i) { return 'i#' + radarChave(i); }
/**
 * Escolhas ainda não gravadas, já resolvidas para as compras de cada uma: [{ key, cat, itens }].
 * Lojas primeiro e compras soltas depois (a escolha da compra solta vale sobre a da loja); escolha de algo que já saiu do radar é ignorada.
 */
function radarEscolhas(R) {
  var esc = S.radarEsc || {}, out = [];
  if (!R) return out;
  Object.keys(esc).forEach(function (k) {
    if (!esc[k] || k.slice(0, 2) !== 'g#') return;
    var p = k.split('#'), f = p[1] === 'todos' ? 'todos' : Number(p[1]), id = p.slice(2).join('#');
    var its = R.itens.filter(function (i) { return i.grupo === id && (f === 'todos' || i.ano === f); });
    if (its.length) out.push({ key: k, cat: esc[k], itens: its });
  });
  Object.keys(esc).forEach(function (k) {
    if (!esc[k] || k.slice(0, 2) !== 'i#') return;
    var its = R.itens.filter(function (i) { return radarChaveItem(i) === k; });
    if (its.length) out.push({ key: k, cat: esc[k], itens: its });
  });
  return out;
}
/** Uma categoria por compra (a última escolha vence): [{ cat, item }] sem repetir compra. */
function radarPares(escolhas) {
  var por = {}, ordem = [];
  escolhas.forEach(function (e) { e.itens.forEach(function (i) { var c = radarChave(i); if (!por[c]) ordem.push(c); por[c] = { cat: e.cat, item: i }; }); });
  return ordem.map(function (c) { return por[c]; });
}
/**
 * Divide o que vai ser gravado em pacotes de até `max` compras. Cada pacote leva blocos (uma categoria + a lista dela + as compras);
 * a barra de progresso anda a cada pacote que o servidor termina.
 */
function radarEmPacotes(pares, max) {
  var out = [];
  for (var i = 0; i < pares.length; i += max) {
    var fatia = pares.slice(i, i + max), por = {}, blocos = [];
    fatia.forEach(function (p) {
      var k = p.cat + '|' + p.item.lista;
      if (!por[k]) { por[k] = { categoria: p.cat, itens: [] }; blocos.push(por[k]); }
      por[k].itens.push({ destino: p.item.destino, ano: p.item.anoAba, linha: p.item.linha, original: p.item.original, lista: p.item.lista });
    });
    out.push({ n: fatia.length, chaves: fatia.map(function (p) { return radarChave(p.item); }), blocos: blocos });
  }
  return out;
}
/** Uma compra: o nome abre o editor; a categoria escolhida aqui só vale depois de "Salvar tudo". */
function radarLinha(R, i, comEscolha) {
  var r = { ano: i.ano, mes: i.mes }, k = radarChaveItem(i), sel = (S.radarEsc || {})[k] || '';
  var topo = '<button class="rd-abre" data-a="abrirRadar" data-v="' + [r.ano, r.mes, i.destino, i.anoAba || r.ano, i.linha].join('|') + '"><div class="meio"><b>' + esc(i.descricao) + '</b>' +
    '<small>' + esc(MESES[r.mes - 1].slice(0, 3)) + '/' + r.ano + ' · ' + radarOrigem(i) + (i.categoria ? ' · ' + esc(i.categoria) : '') + '</small>' +
    '<span class="selos">' + (i.selos || []).map(function (s) { return '<span class="selo-radar' + (i.gravidade === 'grave' ? ' grave' : '') + '">' + esc(s) + '</span>'; }).join('') + '</span>' +
    (pendenteDe({ destino: i.destino, ano: i.anoAba || r.ano, linha: i.linha, refMes: r.mes }) ? '<span class="tag-pend">alterado · falta salvar</span>' : '') + '</div>' +
    '<span class="valor">' + brl(i.valor) + '</span></button>';
  return '<div class="item radar-it' + (sel ? ' escolhida' : '') + '">' + topo +
    (comEscolha ? '<div class="rd-iacao"><select data-c="radarCatItem" data-v="' + esc(k) + '" aria-label="Categoria de ' + esc(i.descricao) + '">' + radarOpcoes(R, i.lista, sel) + '</select>' + (sel ? '<span class="rd-ok-esc">✓ escolhida</span>' : '') + '</div>' : '') + '</div>';
}
function radarOpcoes(R, lista, sel) {
  var l = (R.listas && R.listas[lista]) || [];
  return '<option value="">Escolha a categoria</option>' + l.map(function (c) { return '<option value="' + esc(c) + '"' + (c === sel ? ' selected' : '') + '>' + esc(rotuloCat(c) || c) + '</option>'; }).join('');
}
/** Uma loja que se repete: escolhe a categoria uma vez para todas as compras dela. */
function radarGrupo(R, g) {
  var aberto = !!(S.radarAbertos || {})[g.id], k = radarChaveGrupo(g.id), sel = (S.radarEsc || {})[k] || '', total = g.itens.reduce(function (s, x) { return s + x.valor; }, 0);
  return '<div class="card rd-grupo' + (sel ? ' escolhida' : '') + '"><div class="rd-gcab"><div class="meio"><b>' + esc(g.nome) + '</b><small>' + plural(g.itens.length, 'compra', 'compras') + ' · ' + brl(total) + ' · ' + esc(RD_LISTAS[g.lista]) + '</small></div>' +
    '<button class="chip peq-chip" data-a="radarAbrirGrupo" data-v="' + esc(g.id) + '">' + (aberto ? 'Esconder' : 'Ver compras') + '</button></div>' +
    '<div class="rd-gacao"><select data-c="radarCat" data-v="' + esc(k) + '" aria-label="Categoria de ' + esc(g.nome) + '">' + radarOpcoes(R, g.lista, sel) + '</select>' + (sel ? '<span class="rd-ok-esc">✓ escolhida</span>' : '') + '</div>' +
    (aberto ? g.itens.map(function (i) { return radarLinha(R, i, false); }).join('') : '') + '</div>';
}
function radarSecao(R, itens, grave) {
  var titulo = grave ? '<span class="rd-bol g">●</span> Graves · repasse incompleto' : '<span class="rd-bol e">●</span> Estatística · sem categoria';
  var h = '<div class="rd-sec ' + (grave ? 'g' : 'e') + '"><b>' + titulo + '</b><span>' + itens.length + '</span></div>';
  var por = {}; itens.forEach(function (i) { (por[i.grupo] = por[i.grupo] || []).push(i); });
  var grupos = [], soltos = [];
  Object.keys(por).forEach(function (k) {
    var l = por[k]; if (l.length >= 2) grupos.push({ id: k, nome: nomeBonito(String(l[0].descricao || k.split('|')[0]).replace(/\s*\(\s*\d+\s*de\s*\d+\s*\)\s*$/i, '').replace(/\s+\d+\s*x\s*(\([^)]*\))?\s*$/i, '')), lista: l[0].lista, itens: l }); else soltos.push(l[0]);
  });
  grupos.sort(function (a, b) { return b.itens.length - a.itens.length; });
  h += grupos.map(function (g) { return radarGrupo(R, g); }).join('');
  var mes = {}, ordem = [];
  soltos.forEach(function (i) { var k = i.ano * 100 + i.mes; if (!mes[k]) { mes[k] = []; ordem.push(k); } mes[k].push(i); });
  ordem.sort(function (a, b) { return b - a; });
  h += ordem.map(function (k) {
    return '<div class="card">' + cab(nomeMes({ ano: Math.floor(k / 100), mes: k % 100 }), plural(mes[k].length, 'compra', 'compras'), true) + mes[k].map(function (i) { return radarLinha(R, i, true); }).join('') + '</div>';
  }).join('');
  return h;
}
/** Aviso fixo no alto: algo está rodando (com barra de progresso quando é a gravação das escolhas). */
function radarTextos(R) {
  var a = S.radarAno, l = (R.textos || []).filter(function (t) { return a === undefined || a === 'todos' || t.ano === a; });
  if (!l.length) return '';
  return '<div class="card rd-textos"><b>⚠ ' + plural(l.length, 'valor gravado como texto', 'valores gravados como texto') + '</b><span class="suave">A planilha não soma esses valores, e o total dela fica diferente do app. Corrija a célula para número na planilha da Thuany.</span>' +
    l.map(function (t) { return '<div class="item"><div class="meio"><b>' + esc(t.descricao) + '</b><small>' + esc(t.aba) + ' · célula ' + esc(t.cel) + ' · ' + esc(MESES[t.mes - 1].slice(0, 3)) + '/' + t.ano + '</small></div><span class="valor">' + brl(t.valor) + '</span></div>'; }).join('') + '</div>';
}
function radarAvisoOcupado(msg) {
  var P = S.radarProg;
  if (P) { var pc = P.total ? Math.round(100 * P.feitas / P.total) : 0;
    return '<div class="rd-ocupado prog" role="status"><div class="rd-pt"><span id="rd-prog-t">Salvando… ' + P.feitas + ' de ' + plural(P.total, 'compra', 'compras') + '</span><b id="rd-prog-p">' + pc + '%</b></div><div class="rd-trilha"><i id="rd-prog-b" style="width:' + pc + '%"></i></div><small>Não feche a tela até terminar</small></div>'; }
  return '<div class="rd-ocupado" role="status"><i class="roda mini"></i><span>' + esc(msg) + '</span></div>';
}
function radarProgAtualizar() {
  var P = S.radarProg; if (!P) return;
  var pc = P.total ? Math.round(100 * P.feitas / P.total) : 0, t = document.getElementById('rd-prog-t'), p = document.getElementById('rd-prog-p'), b = document.getElementById('rd-prog-b');
  if (t) t.textContent = 'Salvando… ' + P.feitas + ' de ' + plural(P.total, 'compra', 'compras'); if (p) p.textContent = pc + '%'; if (b) b.style.width = pc + '%';
}
function telaRadar() {
  var R = radarAtual(), h = topo('Lançamentos', 'Radar', '<button class="chip" data-a="radarVoltar">‹ Voltar</button>');
  var falhou = !S.radar && S.radarFalhou && !S.radarCarregando;
  var tentar = '<div class="card rd-falhou"><b>Não consegui atualizar o radar</b><span class="suave">' + (R ? 'A lista abaixo pode estar desatualizada.' : 'Confira a conexão e tente de novo.') + '</span><button class="botao sec" data-a="radarTentar">Tentar de novo</button></div>';
  if (!R) { if (falhou) return h + tentar; buscarRadar(); return h + '<div class="carregando"><div class="roda"></div>Conferindo as categorias…</div>'; }
  // enquanto algo roda (abrir um lançamento, salvar, reler o radar) a lista fica travada e o aviso aparece por cima: nada de clique sem resposta
  var msg = S.ocupado || (!S.radar && !falhou ? 'Atualizando o radar…' : ''), blq = !!msg;
  if (blq) h += radarAvisoOcupado(msg);
  if (S.radarSalvo) h += '<div class="rd-salvo' + (S.radarSalvoErro ? ' erro' : '') + '" role="status">' + (S.radarSalvoErro ? '' : '✓ ') + esc(S.radarSalvo) + '</div>';
  if (falhou) h += tentar;
  var corpo = telaRadarCorpo(R);
  return h + (blq ? '<div class="rd-bloq">' + corpo + '</div>' : corpo);
}
function telaRadarCorpo(R) {
  var h = '';
  var anos = {}; R.itens.forEach(function (i) { anos[i.ano] = 1; }); anos[mesDeHoje().ano] = 1;
  var lista = Object.keys(anos).map(Number).sort(function (a, b) { return a - b; });
  var sel = S.radarAno === undefined || S.radarAno === 'todos' ? 'todos' : S.radarAno, tot = radarContar(R.itens);
  var pts = function (c) { return (c.grave ? '<i class="rd-p g">' + c.grave + '</i>' : '') + (c.estat ? '<i class="rd-p e">' + c.estat + '</i>' : '') || '<i class="rd-ok">✓</i>'; };
  h += '<div class="chips rolar rd-anos"><button class="chip ' + (sel === 'todos' ? 'ativo' : '') + '" data-a="radarAnoSel" data-v="todos">Todos ' + pts(tot) + '</button>' + lista.map(function (a) {
    return '<button class="chip ' + (sel === a ? 'ativo' : '') + '" data-a="radarAnoSel" data-v="' + a + '">' + a + ' ' + pts(radarContar(R.itens, function (i) { return i.ano === a; })) + '</button>';
  }).join('') + '</div>' + caixaErro();
  var itens = radarVisiveis(R), escs = radarEscolhas(R), pend = (S.pendentes || []).length;
  h += radarTextos(R);
  if (!itens.length && !escs.length) return h + (pend ? radarBarra(escs) : '') + '<div class="card rd-vazio"><b>✓ Tudo categorizado</b><span class="suave">' + (sel === 'todos' ? 'Nenhuma compra sem categoria em nenhum ano.' : 'Nenhuma compra sem categoria em ' + sel + '.') + '</span></div>';
  var gr = itens.filter(function (i) { return i.gravidade === 'grave'; }), es = itens.filter(function (i) { return i.gravidade !== 'grave'; });
  if (itens.length) h += '<div class="info" style="font-size:12.5px;line-height:1.45">Escolha a categoria de cada loja ou compra. Nada é gravado até tocar em “Salvar tudo”, na barra de baixo.</div>';
  if (gr.length) h += '<div class="info" style="font-size:12.5px;line-height:1.45">Compras da família sem categoria (ou fora da lista) e linhas sem “de quem é”: o rateio e o total do painel ficam errados enquanto não forem corrigidas.</div>' + radarSecao(R, gr, true);
  if (es.length) h += '<div class="info" style="font-size:12.5px;line-height:1.45">Compras pessoais sem categoria: não mudam o repasse, mas entram nas estatísticas como “sem categoria”.</div>' + radarSecao(R, es, false);
  if (escs.length || pend) h += radarBarra(escs);
  return h;
}
/** Barra de baixo do Radar, a única: categorias escolhidas aqui e mudanças guardadas pelo editor. */
function radarBarra(escs) {
  var n = radarPares(escs).length, pend = (S.pendentes || []).length, partes = [];
  if (escs.length) partes.push(plural(escs.length, 'escolha', 'escolhas') + ' · ' + plural(n, 'compra', 'compras'));
  if (pend) partes.push(plural(pend, 'mudança guardada', 'mudanças guardadas'));
  return '<div class="rd-espaco"></div><div class="rd-barra"><div class="rd-bin"><div class="rd-bsup"><b>' + partes.join(' + ') + '</b><span>ainda sem gravar</span></div>' +
    '<div class="rd-bbot">' + (escs.length ? '<button class="chip peq-chip" data-a="radarLimpar">Limpar escolhas</button>' : '') + (pend ? '<button class="chip peq-chip" data-a="descartarPendentes">Descartar mudanças</button>' : '') + '</div>' +
    '<button class="botao" data-a="radarSalvarTudo">Salvar tudo</button></div></div>';
}
var RADAR_PACOTE = 25;
/**
 * Grava tudo o que está pendente no Radar, com uma barra de progresso só: primeiro as categorias escolhidas (em pacotes; não movem linhas),
 * depois as mudanças guardadas pelo editor (que podem mover linhas).
 */
function radarSalvarTudo() {
  if (S.ocupado || S.radarSalvando || S.salvandoPend) return;
  var R = radarAtual(), escs = radarEscolhas(R), pend = (S.pendentes || []).slice(); if (!R || (!escs.length && !pend.length)) return;
  var pares = radarPares(escs), pacotes = radarEmPacotes(pares, RADAR_PACOTE), feitos = 0, pulados = 0, tratadas = {}, mud = null, y = window.scrollY;
  S.radarSalvando = true; S.radarSalvo = null; S.radarSalvoErro = false; S.radarProg = { feitas: 0, total: pares.length + pend.length };
  var corrente = Promise.resolve();
  pacotes.forEach(function (pk) {
    corrente = corrente.then(function () {
      return api('categorizarRadar', { blocos: pk.blocos }).then(function (r) {
        feitos += r.feitos; pulados += r.pulados; pk.chaves.forEach(function (c) { tratadas[c] = 1; });
        S.radarProg.feitas += pk.n; radarProgAtualizar();
      });
    });
  });
  if (pend.length) corrente = corrente.then(function () {
    return executarPendentes(pend, function (n) { S.radarProg.feitas = pares.length + n; radarProgAtualizar(); }).then(function (r) { mud = r; });
  });
  var fim = function () {
    S.radarSalvando = false; S.radarProg = null; S.lanc = null; S.anual = null; S.evDet = null; limparCachePainel();
    // tira as escolhas que já foram gravadas; as que não chegaram a rodar continuam
    escs.forEach(function (e) { if (e.itens.every(function (i) { return tratadas[radarChave(i)]; })) delete S.radarEsc[e.key]; });
    if (S.radarVelho) S.radarVelho = { itens: S.radarVelho.itens.filter(function (i) { return !tratadas[radarChave(i)]; }), listas: S.radarVelho.listas, textos: S.radarVelho.textos };
  };
  comCarga('Salvando…', corrente).then(function () {
    fim();
    var txt = [];
    if (pares.length) txt.push(plural(feitos, 'compra', 'compras') + ' em ' + plural(escs.length, 'escolha', 'escolhas'));
    if (mud) txt.push(plural(mud.feitos, 'mudança guardada', 'mudanças guardadas'));
    var falhou = mud && mud.falhas.length;
    S.radarSalvo = 'Salvo: ' + txt.join(' e ') + '.' + (pulados ? ' ' + plural(pulados, 'não confere', 'não conferem') + ' com a planilha e ficou de fora.' : '') +
      (falhou ? ' Não deu para salvar: ' + mud.falhas.join(' · ') + '. Essas continuam guardadas.' : '');
    S.radarSalvoErro = !!falhou;
    render(); window.scrollTo(0, y);
  }, function () {
    var salvas = Object.keys(tratadas).length; fim();
    S.radarSalvo = 'Parou no meio: ' + salvas + ' de ' + plural(pares.length, 'compra', 'compras') + ' foram gravadas. O que faltou continua marcado; toque em “Salvar tudo” para continuar.'; S.radarSalvoErro = true;
    render();
  });
}
/** O mês do calendário (o mês em aberto também aparece na lista do painel). */
function mesDeHoje() { var d = new Date(); return { ano: d.getFullYear(), mes: d.getMonth() + 1 }; }
/** Esqueleto enquanto carrega: o formato da tela aparece na hora, com o aviso do que está sendo feito. */
function esqueleto(tipo, msg) {
  var b = function (h, w) { return '<i class="sk" style="height:' + h + 'px;width:' + (w || 100) + '%"></i>'; };
  var c = tipo === 'painel'
    ? '<div class="sk-card">' + b(12, 45) + b(28, 60) + b(12, 70) + b(92) + '</div><div class="sk-card">' + b(12, 40) + b(28, 50) + b(92) + '</div><div class="sk-card">' + b(14, 50) + b(10) + b(10) + b(10, 80) + '</div>'
    : '<div class="sk-card">' + [1, 2, 3, 4, 5, 6].map(function () { return '<div class="sk-lin">' + b(36, 12) + '<span>' + b(12, 70) + b(10, 45) + '</span>' + b(14, 18) + '</div>'; }).join('') + '</div>';
  return '<div class="esqueleto" aria-busy="true"><span class="suave sk-msg"><span class="roda mini"></span>' + esc(msg || 'Carregando…') + '</span>' + c + '</div>';
}

/** Mesma chave do servidor (chaveItem_): loja sem sufixos e sem o nome do mês. */
function chaveItemCli(d) {
  var t = String(d || '').replace(/\s*·\s*(\d{2}\/\d{2}|linha \d+)(\s*\(\d+\))?\s*$/i, '').replace(/\s*\d{1,2}\s*x\s*\([^)]*\)\s*$/i, '');
  t = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
  return t.replace(/\b(JANEIRO|FEVEREIRO|MARCO|ABRIL|MAIO|JUNHO|JULHO|AGOSTO|SETEMBRO|OUTUBRO|NOVEMBRO|DEZEMBRO|JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ)\b\/?(\d{2,4})?/g, '').replace(/\s+/g, ' ').trim();
}
function assinaturaDe(i) {
  var a = S.painel && S.painel.assinaturas; if (!a) return null;
  var c1 = chaveItemCli(i.descricao), c2 = chaveItemCli(i.original);
  return a.itens.filter(function (x) { var k = chaveItemCli(x.chave); return k === c1 || k === c2; })[0] || null;
}
/** No editor: o histórico da assinatura (últimos 6 meses). */
function linhaAssinatura(i) {
  var a = assinaturaDe(i); if (!a) return '';
  var h = a.historico.slice(-6).map(function (m) { return MES3[m.mes - 1].toLowerCase() + ' ' + (m.valor != null ? num(m.valor, 2) : '—'); }).join(' · ');
  return '<div class="info" style="font-size:12.5px;margin-top:6px"><b>Assinatura</b> · ' + h + (a.avisos.length ? ' · <span style="color:var(--aviso);font-weight:700">' + a.avisos.join(', ') + '</span>' : '') + '</div>';
}
/** Painel Família: assinaturas (fechado; abre com a lista e os avisos). */
function cardAssinaturas(p) {
  var a = p.assinaturas; if (!a || !a.itens.length) return '';
  var ab = !!S.abertos.__ass, nAv = a.itens.filter(function (x) { return x.avisos.length; }).length;
  var h = '<div class="card"><button class="lin-card" data-a="abrirGrupo" data-v="__ass" aria-expanded="' + ab + '">' +
    cab('Assinaturas', plural(a.itens.length, 'cobrança que se repete', 'cobranças que se repetem') + ' todo mês · ' + brl0(a.total) + ' neste mês' + (nAv ? ' · <span style="color:var(--aviso);font-weight:700">' + plural(nAv, 'aviso', 'avisos') + '</span>' : ''), true) +
    '<span class="suave">' + (ab ? '▾' : '▸') + '</span></button>';
  if (ab) h += a.itens.map(function (x) {
    return '<div class="linha-valor ass"><span>' + esc(x.nome) + (x.avisos.length ? ' ' + x.avisos.map(function (t) { return '<span class="selo-radar">' + esc(t) + '</span>'; }).join(' ') : '') +
      (x.anterior != null && x.valor != null && Math.abs(x.valor - x.anterior) >= 0.5 ? '<small class="suave"> · antes ' + brl(x.anterior) + '</small>' : '') + '</span><span>' + (x.valor != null ? brl(x.valor) : '<small class="suave">não veio</small>') + '</span></div>';
  }).join('');
  return h + '</div>';
}

/** Ajustes › Lojas: grupos do dicionário da XP que são a mesma loja; "Juntar" deixa todos com o nome e a categoria escolhidos. */
function telaLojas() {
  var h = topo('Ajustes', 'Lojas', '<button class="chip" data-a="fecharLojas">‹ Ajustes</button>');
  if (!S.lojas && S.falhou.lojas) return h + telaFalhou('lojas');
  if (!S.lojas) { if (!S.ocupado) carregarUmaVez('lojas', 'Lendo as lojas…', function () { return api('lojas', {}); }, function (x) { S.lojas = x; }); return h + '<div class="carregando"><div class="roda"></div>Lendo as lojas…</div>'; }
  if (S.ocupado) return h + caixaCarga();
  var f = S.lojasFiltro || 'conflito', gs = S.lojas.grupos;
  var n = { conflito: gs.filter(function (g) { return g.conflito; }).length, todas: gs.length, separadas: gs.filter(function (g) { return g.separadas; }).length };
  h += caixaErro() + '<div class="chips peq rolar">' + [['conflito', 'Com conflito'], ['todas', 'Todas'], ['separadas', 'Compras separadas']].map(function (o) {
    return '<button class="chip ' + (f === o[0] ? 'ativo' : '') + '" data-a="filtroLojas" data-v="' + o[0] + '">' + o[1] + ' · ' + n[o[0]] + '</button>'; }).join('') + '</div>';
  var lista = gs.filter(function (g) { return f === 'todas' || S.lojaOk === g.id || (f === 'conflito' ? g.conflito : g.separadas); });
  if (!lista.length) return h + '<div class="card"><span class="suave">' + (f === 'conflito' ? 'Nenhuma loja com nomes ou categorias diferentes.' : 'Nada aqui.') + '</span></div>';
  var cats = (S.lojas.categorias || S.categorias || []).concat(['PESSOAL', 'PESSOAL THUANY']);
  return h + lista.map(function (g, gi) {
    var id = gs.indexOf(g), ok = S.lojaOk === g.id;
    return '<div class="card loja"><div class="cab esq"><b>' + esc(g.nome) + '</b><span>' + plural(g.entradas.length, 'jeito de aparecer', 'jeitos de aparecer') + ' na fatura' + (g.conflito ? ' · <span style="color:var(--aviso);font-weight:700">nomes ou categorias diferentes</span>' : '') + '</span></div>' +
      g.entradas.map(function (e) {
        return '<div class="loja-ent"><code>' + esc(e.chave) + '</code><span>' + esc(e.nome || '(sem nome)') + ' · ' + esc(rotuloCat(e.categoria) || e.categoria || 'sem categoria') + (e.ultimo ? ' · última em ' + mesCurto(e.ultimo) : '') + '</span></div>';
      }).join('') +
      '<div class="loja-junta"><label class="campo">Nome<input id="lj-nome-' + id + '" value="' + esc(g.nome) + '"></label>' +
      '<label class="campo">Categoria<select id="lj-cat-' + id + '">' + cats.map(function (c) { return '<option value="' + esc(c) + '"' + (c === g.categoria ? ' selected' : '') + '>' + esc(rotuloCat(c) || c) + '</option>'; }).join('') + '</select></label>' +
      '<button class="botao peq" data-a="juntarLojas" data-v="' + id + '">Juntar</button>' + (ok ? '<span class="ok" style="font-size:12.5px">✓ Juntadas</span>' : '') + '</div></div>';
  }).join('');
}

// ------------------------------------------------------------------ quadros de cima do painel (0.7.0)
var BX_H = 92;
function kRot(x) { x = Math.abs(x); return x >= 1000 ? num(x / 1000, 1) + 'k' : num(x, 0); }
/** Barras de 13–14 meses com rolagem: cols = [{ v, rot, cls, pilha? }]; media = linha tracejada. */
function barrasMeses(cols, media, id) {
  var maior = Math.max.apply(null, cols.map(function (c) { return c.total != null ? c.total : Math.abs(c.v || 0); }).concat([media || 0, 1]));
  var alt = function (x) { return Math.max(3, Math.round(Math.abs(x) / maior * BX_H)); };
  var h = cols.map(function (c) {
    var corpo;
    if (c.v == null && !c.pilha) corpo = '<span class="v">—</span>';
    else if (c.pilha) {
      var tot = c.pilha.reduce(function (s, p) { return s + p.v; }, 0), hp = alt(tot);
      corpo = '<span class="v" style="bottom:' + (hp + 2) + 'px">' + kRot(tot) + '</span><span class="pilha" style="height:' + hp + 'px">' +
        c.pilha.slice().reverse().map(function (p) { return p.v > 0 ? '<i class="' + p.cls + '" style="flex:' + p.v + '"></i>' : ''; }).join('') + '</span>';
    } else corpo = '<span class="v" style="bottom:' + (alt(c.v) + 2) + 'px">' + kRot(c.v) + '</span><i style="height:' + alt(c.v) + 'px"></i>';
    return '<div class="c ' + (c.cls || '') + '"><span class="area">' + corpo + '</span><span class="m">' + c.rot + '</span></div>';
  }).join('');
  var med = media ? '<b class="med" style="top:' + (BX_H - Math.round(media / maior * BX_H)) + 'px"></b>' : '';
  return '<div class="bx" data-fim="1"><div class="gr">' + h + med + '</div></div>';
}
function legIcone(estilo) { return '<i style="' + estilo + '"></i>'; }

/** Quadro 1: repasse do mês + guardado total, com o repasse dos últimos 13 meses. */
function quadroRepasse(p) {
  var r = p.repasse, sf = sentido(r.final), fr = faltaRepasse(p), f = p.repasseFeito, ap = somarMes(p.ref, -12);
  var cor = r.final < 0 ? 'var(--repasse-th)' : 'var(--marca)';
  var serie = p.serieRepasse || [];
  var cols = serie.map(function (m, i) {
    var val = m.feito != null ? m.feito : m.valor, ult = i === serie.length - 1;
    var cls = val == null ? 'vazio' : (val < 0 ? 'rep-th' : 'rep-t') + (i === 0 ? ' ano' : '') + (ult ? ' atual' : ' passado');
    return { v: val, rot: mesCap(MES3[m.mes - 1]), cls: cls };
  });
  var guard = '<div class="kq-guard"><div><span class="rot">Guardado total</span>' +
    (p.guardadoNoMes > 0 ? '<span class="det">Com <b class="baixa">' + v('+' + brl0(p.guardadoNoMes)) + '</b> deste mês fica</span>' : '') + '</div>' +
    '<div class="grande g2">' + brl0(p.guardado) + '</div></div>';
  var det = S.repAba === 'detalhes';
  var abas = '<div class="chips peq kq-abas"><button class="chip ' + (!det ? 'ativo' : '') + '" data-a="repAba" data-v="resumo">Resumo</button><button class="chip ' + (det ? 'ativo' : '') + '" data-a="repAba" data-v="detalhes">Detalhes</button></div>';
  return '<div class="kq">' +
    '<span class="rot">Repasse do mês · <span style="color:' + cor + ';font-weight:700">' + sf.rotulo + '</span></span>' + abas +
    '<div class="grande" style="color:' + cor + '">' + brl(Math.abs(r.final)) + '</div>' +
    (det ? '' : '<div class="det">inicial ' + v(brl(Math.abs(r.inicial))) + ' ' + v('−' + NB + brl0(r.investimento)) + ' investimento' + (r.parteTrindadePct !== 100 ? ' (' + num(r.parteTrindadePct, 0) + '%)' : '') + '</div>') +
    (fr ? '<span class="selo-parcial" style="display:inline-block;margin-top:6px">' + fr + '</span>' : '') +
    (det ? detalheRepasse(p) : guard +
    (cols.length ? barrasMeses(cols) : '') +
    '<div class="leg"><span>' + legIcone('background:var(--marca)') + 'Thuany → Trindade</span><span>' + legIcone('background:var(--repasse-th)') + 'Trindade → Thuany</span><span>' + legIcone('outline:2px solid var(--marca);outline-offset:-2px') + mesCurto(ap) + '</span></div>') +
    '<div class="kq-pe">' + (f ? '<span class="ok">✓ Repasse feito' + (f.data ? ' em ' + esc(f.data) : '') + ' · ' + brl(f.valor) + '</span><a href="#" data-a="registrarRepasse">Alterar ›</a>'
      : '<a href="#" data-a="registrarRepasse">Registrar repasse feito ›</a>') + '</div></div>';
}

/** Quadro 2: gasto da família, 14 meses (o mesmo mês do ano passado até o próximo, que mostra o que já é certo). */
function quadroGasto(p) {
  var ap = somarMes(p.ref, -12), px = somarMes(p.ref, 1), pr = p.projecao, aberto = !!pr, pc = p.proximoCerto;
  var serie = p.serieLonga || (p.serie || []).map(function (s) { return s; });
  var cols = serie.map(function (m, i) {
    var ult = i === serie.length - 1;
    if (ult && aberto) return { total: pr.total, rot: mesCap(MES3[m.mes - 1]), cls: 'atual', pilha: [{ v: pr.lancado, cls: 'lan' }, { v: pr.jaCerto, cls: 'certo' }, { v: pr.ritmo, cls: 'ritmo' }] };
    return { v: m.total, rot: mesCap(MES3[m.mes - 1]), cls: i === 0 && serie.length >= 13 ? 'ano' : ult ? 'atual' : '' };
  });
  if (pc && pc.valor > 0) cols.push({ v: pc.valor, rot: mesCap(MES3[px.mes - 1]), cls: 'prox' });
  var chip = function (x, txt) { return x == null ? '' : '<span class="chip-var ' + corVar(x) + '">' + pct(x) + ' ' + txt + '</span>'; };
  var base = aberto ? pr.total : p.total;
  var vm = p.media12 ? (base - p.media12) / p.media12 : null, va = p.totalAnoPassado ? (base - p.totalAnoPassado) / p.totalAnoPassado : null;
  var h = '<div class="kq"><span class="rot">Gasto família · ' + MESES[p.ref.mes - 1].toLowerCase() + (aberto ? ' (em aberto)' : '') + '</span>' +
    '<div class="grande">' + brl0(p.total) + (aberto ? ' <small class="suave" style="font-size:14px;font-weight:600">até agora</small>' : '') + '</div>' +
    (aberto ? '<div class="det">projeção do mês <b style="color:var(--texto)">' + brl0(pr.total) + '</b></div>' : '') +
    '<div class="chips-v">' + chip(vm, (aberto ? 'projeção ' : '') + 'vs média 12m') + chip(va, 'vs ' + mesCurto(ap)) +
      (pc && pc.valor > 0 ? '<span class="chip-var neutro">' + MES3[px.mes - 1].toLowerCase() + ' já tem ' + brl0(pc.valor) + '</span>' : '') + '</div>' +
    barrasMeses(cols, p.media12) +
    '<div class="leg">' + (aberto ? '<span>' + legIcone('background:var(--marca)') + 'lançado</span><span>' + legIcone('background:color-mix(in srgb,var(--marca) 45%,transparent)') + 'já certo (parcelas e fixas)</span><span>' + legIcone('background:repeating-linear-gradient(45deg,var(--marca) 0 2px,transparent 2px 5px)') + 'ritmo de costume</span>' : '') +
      '<span>' + legIcone('outline:2px solid var(--marca);outline-offset:-2px') + mesCurto(ap) + '</span>' +
      (pc && pc.valor > 0 ? '<span>' + legIcone('outline:1.5px dashed var(--marca);outline-offset:-1.5px') + MES3[px.mes - 1].toLowerCase() + ': já certo (parcelas e contas fixas)</span>' : '') +
      (p.media12 ? '<span>' + legIcone('border-top:2px dashed var(--media);height:0;border-radius:0;width:14px') + 'média 12m ' + brl0(p.media12) + '</span>' : '') + '</div></div>';
  return h;
}
function kpis(p) { return '<div class="kqs">' + quadroRepasse(p) + quadroGasto(p) + '</div>'; }
/** Gráficos com rolagem abrem mostrando o mês atual (a ponta da direita). */
function rolarBarras(raiz) { Array.prototype.forEach.call(raiz.querySelectorAll('.bx[data-fim]'), function (b) { b.scrollLeft = b.scrollWidth; }); }

/** Onde se come: em casa (iFood + Supermercado) × na rua (Sair pra comer). No gráfico, quem gastou menos no mês fica apagado. */
function ondeSeCome(p) {
  var o = p.ondeCome; if (!o || !o.meses) return '';
  var casa = o.casa, rua = o.rua, ganha = casa.total >= rua.total ? 'casa' : 'rua';
  var k = function (x) { return x >= 1000 ? num(x / 1000, 1) + 'k' : num(x, 0); };
  var lado = function (l, tit, cls) {
    return '<div class="oc-lado ' + cls + (ganha === cls ? ' ganha' : '') + '"><span class="oc-tit">' + tit + '</span><b class="oc-tot">' + brl0(l.total) + '</b>' +
      l.subs.map(function (s) { return '<div class="oc-sub"><span>' + esc(rotuloCat(s.nome) || s.nome) + '</span><span>' + brl0(s.valor) + '</span></div>'; }).join('') + '</div>';
  };
  var maior = Math.max.apply(null, o.meses.map(function (m) { return m.casa + m.rua; }).concat([1])), H = 96;
  var cols = o.meses.map(function (m, i) {
    var g = m.casa >= m.rua ? 'casa' : 'rua', atual = i === o.meses.length - 1;
    return '<div class="oc-col' + (atual ? ' atual' : '') + '"><span class="oc-v casa' + (g !== 'casa' ? ' perde' : '') + '">' + k(m.casa) + '</span>' +
      '<span class="oc-pilha"><i class="casa' + (g !== 'casa' ? ' perde' : '') + '" style="height:' + Math.round(m.casa / maior * H) + 'px"></i>' +
      '<i class="rua' + (g !== 'rua' ? ' perde' : '') + '" style="height:' + Math.round(m.rua / maior * H) + 'px"></i></span>' +
      '<span class="oc-v rua' + (g !== 'rua' ? ' perde' : '') + '">' + k(m.rua) + '</span><span class="gs-m">' + mesCap(MES3[m.mes - 1]) + '</span></div>';
  }).join('');
  return '<div class="card oc">' + cab('Onde se come', 'família · ' + MESES[p.ref.mes - 1].toLowerCase(), true) +
    '<div class="oc-lados">' + lado(casa, 'Em casa', 'casa') + '<span class="oc-x">×</span>' + lado(rua, 'Na rua', 'rua') + '</div>' +
    '<div class="oc-graf">' + cols + '</div>' +
    '<div class="legenda"><span><i style="background:var(--oc-casa)"></i>Em casa · iFood e Supermercado</span><span><i style="background:var(--oc-rua)"></i>Na rua · Sair pra comer</span><span><i style="background:var(--suave);opacity:.5"></i>Apagado: o lado que gastou menos no mês</span></div></div>';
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
        var idS = g.nome + '|' + s.nome;
        if (!s.serie && s.serieItem) { s.serie = s.serieItem; s.semProx = true; }   // item que muda de valor (conta de luz…): abre com os meses
        var abS = !!S.abertosSub[idS] && s.serie;
        return '<' + (s.serie ? 'button data-a="abrirSub" data-v="' + esc(idS) + '"' : 'div') + ' class="s' + (s.serie ? ' clicavel' : '') + '"><span class="nome" style="white-space:normal;overflow-wrap:anywhere;line-height:1.25">' + (s.serie ? (abS ? '▾ ' : '▸ ') : '') + esc(s.nome) + '</span>' +
          '<span class="trilho"><i style="width:' + Math.round(s.valor / ms * 100) + '%"></i></span><span>' + num(s.valor, 0) + '</span>' +
          '<span class="' + corVar(s.diferenca) + '">' + (Math.abs(s.diferenca) < 1 ? '—' : sinal(s.diferenca)) + '</span></' + (s.serie ? 'button' : 'div') + '>' +
          (abS ? '<div class="sub-graf">' + graficoSerie(s.serie, s.prox, s.media, p.ref, s.semProx) + '</div>' : '');
      }).join('') + '<div class="rodape"><span>' + (g.porItem ? 'Itens do mês · diferença vs média' : 'Diferença vs média 12m') + '</span>' +
        '<a href="#" data-a="verLanc" data-v="' + esc(g.nome) + '" style="font-weight:600">Ver lançamentos →</a></div></div>';
    }
    return h + '</div>';
  }).join('');
  return '<div class="card tab-cat" style="gap:6px">' + cab('Categorias', 'toque para abrir') +
    '<div class="lin tit"><span></span><span>Categoria</span><span class="sem-trilho"></span><span>' + MES3[p.ref.mes - 1].replace(/^./, function (c) { return c.toUpperCase(); }) + '</span><span>Méd 12m</span><span>%</span></div>' +
    linhas + '<a href="#" data-a="aba" data-v="lancamentos" style="border-top:1px solid var(--linha);padding-top:10px;font-size:13px;font-weight:600;text-align:center">Ver todos os lançamentos do mês →</a></div>';
}

/** Aba Detalhes do quadro de repasse: a conta do mês, linha por linha. */
function detalheRepasse(p) {
  var r = p.repasse;
  var lv = function (a, b) { return '<div class="linha-valor"><span>' + a + '</span><span>' + b + '</span></div>'; };
  var sf = sentido(r.final), si = sentido(r.inicial);
  return '<div class="kq-det">' +
    lv('Família no XP', brl(r.familiaXP)) + lv('Família no Santander', '−' + NB + brl(r.familiaSantander)) +
    lv('Diferença ÷ 2', brl((r.familiaXP - r.familiaSantander) / 2)) + lv('Pessoal Thuany no XP', '+' + NB + brl(r.pessoalThuanyXP)) +
    (r.soTrindade ? lv('Só Trindade, pago pela Thuany', '−' + NB + brl(r.soTrindade)) : '') +
    '<div style="border-top:1px solid var(--linha);padding-top:10px" class="linha-valor"><span>Repasse inicial' + (r.inicial < 0 ? ' <span class="alta">(Trindade → Thuany)</span>' : '') + '</span><span class="' + si.classe + '" style="font-size:17px;font-weight:700">' + brl(Math.abs(r.inicial)) + '</span></div>' +
    '<div class="linha-valor"><span>Abatimento · investimento' + (r.investimentoCasal != null && r.parteTrindadePct !== 100 ? ' <small class="suave">(' + num(r.parteTrindadePct, 0) + '% de ' + brl0(r.investimentoCasal) + ')</small>' : '') + ' <a href="#" data-a="editarInvest" style="font-size:12px">alterar</a></span><span>−' + NB + brl(r.investimento) + '</span></div>' +
    '<div class="total-repasse"><span class="' + sf.classe + '" style="font-size:13px;font-weight:' + (sf.forte ? 800 : 600) + ';white-space:nowrap">' + sf.rotulo + '</span><b class="' + sf.classe + '">' + brl(Math.abs(r.final)) + '</b></div>' +
    (p.repasseFeito && Math.abs(p.repasseFeito.valor - Math.abs(r.final)) >= 0.01 ? '<div class="aviso">O valor feito difere do calculado em ' + brl(Math.abs(p.repasseFeito.valor - Math.abs(r.final))) + '.</div>' : '') + '</div>';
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

var CORES_PIZZA = ['#0d9488', '#534AB7', '#D85A30', '#E0A92B', '#378ADD', '#D4537E', '#639922', '#9B8FE8', '#8A5A3C'];
/** 8 meses anteriores + o mês (destaque) + o próximo só com as parcelas já comprometidas (tracejado) e a média de 12m em cima. */
function graficoSerie(serie, prox, media, ref, semProx) {
  if (!serie) return '';
  var n = serie.length - 1, meses = []; for (var i = n; i >= 1; i--) meses.push(somarMes(ref, -i)); meses.push(ref); var px = somarMes(ref, 1);
  var maior = Math.max.apply(null, serie.concat([prox || 0, media || 0, 1])), H = 64;
  var col = function (val, m, cls, extra) {
    return '<div class="gs-col ' + cls + '"><span class="gs-v">' + (val >= 1000 ? num(val / 1000, 1) + 'k' : num(val, 0)) + '</span>' +
      '<i style="height:' + Math.max(2, Math.round(val / maior * H)) + 'px">' + (extra || '') + '</i><span class="gs-m">' + mesCap(MES3[m.mes - 1]) + '</span></div>';
  };
  // a linha da média fica por cima de todas as barras, na altura da média (barras: 64px + rótulo do mês embaixo)
  var marca = media ? '<b class="gs-media" style="bottom:' + (Math.round(media / maior * H) + 17) + 'px"></b>' : '';
  return '<div class="gs"><div class="gs-cols" style="grid-template-columns:repeat(' + (serie.length + (semProx ? 0 : 1)) + ',minmax(0,1fr))">' + serie.map(function (v, i) { return col(v, meses[i], i === n ? 'atual' : ''); }).join('') +
    (semProx ? '' : col(prox || 0, px, 'prox')) + marca + '</div><div class="gs-leg">' + (media ? '<span><i class="traco-media"></i>média 12m ' + brl0(media) + '</span>' : '') + '</div></div>';
}
function corPizza(x, i) { return /^Outras \(/.test(x.nome) ? '#9CA3AF' : CORES_PIZZA[i % CORES_PIZZA.length]; }
/** Gráfico circular com % e valor em R$ ao lado. */
function pizza(lista, titulo, sub, clicavel) {   // clicavel: tocar numa fatia mostra os lançamentos daquela categoria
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
    var lk = clicavel && !/^Outras \(/.test(x.nome);
    return '<path d="' + d + '" fill="' + corPizza(x, i) + '" fill-rule="evenodd"' + (lk ? ' data-a="verLanc" data-v="' + esc(x.nome) + '" style="cursor:pointer"' : '') + '></path>';
  }).join('');
  return '<div class="card">' + cab(titulo, sub || '', true) + '<div class="pizza"><svg viewBox="0 0 120 120" role="img" aria-label="' + esc(titulo) + '">' + fatias +
    '<text x="60" y="58" text-anchor="middle" class="pz-t">' + brl0(tot) + '</text><text x="60" y="72" text-anchor="middle" class="pz-s">total</text></svg>' +
    '<div class="pz-leg">' + itens.map(function (x, i) {
      var lk = clicavel && !/^Outras \(/.test(x.nome);
      return '<' + (lk ? 'button class="pz-lk" data-a="verLanc" data-v="' + esc(x.nome) + '"' : 'div') + '><i style="background:' + corPizza(x, i) + '"></i><span class="pz-n">' + esc(rotuloCat(x.nome) || x.nome) + '</span><b>' + Math.round(x.valor / tot * 100) + '%</b><span class="pz-v">' + brl0(x.valor) + (lk ? ' ›' : '') + '</span></' + (lk ? 'button' : 'div') + '>';
    }).join('') + '</div></div></div>';
}
/** Barras do mês divididas: parcelas de compras antigas × compras novas (o último é o mês seguinte, só parcelas). */
function cardComprometido(mensal, titulo) {
  if (!mensal || !mensal.length) return '';
  var maior = Math.max.apply(null, mensal.map(function (m) { return m.total; }).concat([1])), H = 70;
  return '<div class="card">' + cab(titulo || 'Comprometido × novo', 'parcelas de compras antigas × compras do mês', true) + '<div class="cn">' + mensal.map(function (m, i) {
    var hp = Math.round(m.parcelas / maior * H), hn = Math.round((m.total - m.parcelas) / maior * H), atual = i === mensal.length - 2;
    var emK = maior >= 2000;
    return '<div class="cn-col' + (atual ? ' atual' : '') + (m.futuro ? ' futuro' : '') + '"><span class="gs-v">' + (emK ? num(m.total / 1000, 1) + 'k' : num(m.total, 0)) + '</span>' +
      '<span class="cn-pilha"><i class="novo" style="height:' + Math.max(0, hn) + 'px"></i><i class="parc" style="height:' + Math.max(m.parcelas ? 2 : 0, hp) + 'px"></i></span><span class="gs-m">' + mesCap(MES3[m.mes - 1]) + '</span></div>';
  }).join('') + '</div><div class="legenda"><span><i class="parc"></i>Parcelas antigas</span><span><i class="novo"></i>Compras novas</span><span><i class="tracejado-roxo"></i>Mês que vem (só parcelas)</span></div></div>';
}
function cardTerminam(an) {
  if (!an || !an.terminam || !an.terminam.length) return '';
  var renov = an.terminam.filter(function (t) { return t.renova; });
  return '<div class="card">' + cab('Terminam neste mês', 'libera ' + brl(an.liberaNoProximo) + ' a partir do mês que vem', true) + an.terminam.map(function (t) {
    return '<div class="item"><div class="meio"><b>' + esc(t.nome) + '</b><small>' + esc(t.parcela) + ' · ' + esc(rotuloCat(t.cat) || t.cat || '') + (t.renova ? ' · <b class="alta">costuma renovar</b>' : '') + '</small></div><span class="valor">' + brl(t.valor) + '</span></div>';
  }).join('') + (renov.length ? '<span class="suave" style="font-size:12px">Fique de olho na renovação de ' + renov.map(function (t) { return esc(t.nome); }).join(', ') + ': ela costuma vir logo depois.</span>' : '') + '</div>';
}
/** "CHURCHILL RESTAURANTE" → "Churchill Restaurante" (só quando veio tudo em maiúsculas). */

function nomeBonito(n) {
  n = String(n || ''); if (n !== n.toUpperCase() || n.length <= 3) return n;
  return n.toLowerCase().replace(/(^|[\s\/*-])([a-zà-ú])/g, function (m, a, b) { return a + b.toUpperCase(); });
}
/** Onde mais gastou no mês que está na tela (as lojas dos últimos 12 meses ficam no modo Ano). */
function cardRanking(an, sub) {
  var rk = an && an.rankingMes;
  if (!rk || !rk.length) return '';
  var maior = rk[0].total || 1;
  return '<div class="card">' + cab('Onde mais gastou', sub || 'lojas do mês', true) + rk.map(function (r, i) {
    var vz = r.vezes || 1;
    return '<div class="rk"><span class="rk-n">' + (i + 1) + '</span><span class="rk-nome">' + esc(nomeBonito(r.nome)) + '<small>' + vz + (vz === 1 ? ' compra' : ' compras') + '</small></span>' +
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
    return { nome: c.nome, media: c.media, itens: itens, valor: soma(itens), serie: c.serie, prox: c.prox,
      subs: c.subs ? c.subs.map(function (sb) { var it = separar ? (sb.itens || []).filter(function (i) { return !i.evento; }) : sb.itens; return Object.assign({}, sb, { itens: it, valor: it ? soma(it) : sb.valor }); }) : null };
  }).filter(function (c) { return c.valor > 0 || c.media; }).sort(function (a, b) { return b.valor - a.valor; });
  var total = soma(cats), maior = Math.max.apply(null, cats.map(function (c) { return Math.max(c.valor, c.media || 0); }).concat([1]));
  var h = '<div class="kpis"><div class="kpi"><span class="rot">Gasto pessoal · Trindade</span><span class="num">' + brl(total) + '</span>' +
    (pt.media != null ? '<span class="det">média ' + (pt.mesesNaMedia < 12 ? 'de ' + plural(pt.mesesNaMedia, 'mês', 'meses') : '12m') + ' ' + v(brl0(pt.media)) + '</span>' : '') +
    '<span class="det">fora do rateio</span></div>' +
    '<div class="kpi"><span class="rot">Eventos do mês</span><span class="num">' + brl(pt.totalEventos) + '</span><span class="det">' + (pt.eventos.length ? pt.eventos.length + (pt.eventos.length > 1 ? ' eventos' : ' evento') : 'nenhum') + '</span></div></div>';
  if (pt.eventos.length) h += '<div class="chips peq"><button class="chip ' + (!separar ? 'ativo' : '') + '" data-a="eventosSep" data-v="0">Mês com os eventos</button><button class="chip ' + (separar ? 'ativo' : '') + '" data-a="eventosSep" data-v="1">Eventos separados</button></div>';
  S.abertosPes = S.abertosPes || {};
  h += '<button class="botao sec" data-a="classTri">Classificar gastos · nome, item e categoria</button>';
  h += '<div class="card tab-cat" style="gap:6px">' + cab('Categorias pessoais', 'toque para ver os gastos') +
    '<div class="lin tit"><span></span><span>Categoria</span><span class="sem-trilho"></span><span>' + MES3[p.ref.mes - 1].replace(/^./, function (x) { return x.toUpperCase(); }) + '</span><span>Média</span><span>Itens</span></div>' +
    (cats.length ? cats.map(function (c) {
      var ab = !!S.abertosPes[c.nome];
      var linha = '<div class="grupo"><button class="lin" data-a="abrirPes" data-v="' + esc(c.nome) + '" aria-expanded="' + ab + '"><span class="suave" style="font-size:11px">' + (ab ? '▾' : '▸') + '</span>' +
        '<span class="nome">' + esc(c.nome) + '</span><span class="trilho"><i style="width:' + Math.round(c.valor / maior * 100) + '%"></i></span><span class="num">' + num(c.valor, 0) + '</span>' +
        '<span class="med">' + (c.media ? num(c.media, 0) : '—') + '</span><span class="dif">' + c.itens.length + '</span></button>';
      if (ab) linha += '<div class="subs">' + graficoSerie(c.serie, c.prox, c.media, p.ref) + corpoCatPessoal(c, 'tri|' + c.nome, p.ref, function (i) {
        return '<div class="item">' + seloItem(i) + '<div class="meio"><b>' + esc(semParcelaUnica(i.nome)) + (i.item ? ' · ' + esc(i.item) : '') + '</b><small>' + (i.data ? esc(String(i.data).slice(0, 5)) : '') +
          (parcelaReal(i.parcela) ? ' · ' + esc(i.parcela) : '') + (i.evento ? ' · <span class="tag-evento">' + esc(i.evento) + '</span>' : '') + '</small></div><span class="valor">' + brl(i.valor) + '</span>' + (i.destino ? (pendenteDe(i) ? '<span class="tag-pend">alterado</span>' : '') + '<button class="lapis ed-lanc" data-a="editarDe" data-v="' + esc(refEd(i)) + '" aria-label="Editar este lançamento">✎</button>' : '') + '</div>';
      }) + '</div>';
      return linha + '</div>';
    }).join('') : '<span class="suave" style="font-size:13px">Nenhum gasto pessoal neste mês.</span>') + '</div>';
  h += pizza(cats.map(function (c) { return { nome: c.nome, valor: c.valor }; }), 'Para onde foi o dinheiro', 'pessoal · Trindade');
  h += cardEventos(pt.eventos, 'pes');
  if (pt.analise) h += cardComprometido(pt.analise.mensal, 'Comprometido × novo · Trindade') + cardTerminam(pt.analise) + cardRanking(pt.analise, 'pessoal · Trindade · ' + MESES[p.ref.mes - 1].toLowerCase());
  if (pt.futuras.length) h += '<div class="card">' + cab('Parcelas pessoais que ainda vão cair', 'próximos 6 meses', true) + pt.futuras.map(function (f) {
    var ab = !!S.abertosPes['fut' + f.ano + f.mes];
    return '<div class="item clicavel" role="button" tabindex="0" data-a="abrirPes" data-v="fut' + f.ano + f.mes + '"><div class="meio"><b>' + (ab ? '▾ ' : '▸ ') + mesCurto(f) + '</b><small>' + f.itens.length + (f.itens.length > 1 ? ' parcelas' : ' parcela') + '</small></div><span class="valor">' + brl(f.total) + '</span></div>' +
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
          (ab ? x.itens.map(function (i) { return '<div class="item">' + selo(i.origem || 'XP') + '<div class="meio"><b>' + esc(semParcelaUnica(i.nome)) + '</b><small>' + (i.data ? esc(String(i.data).slice(0, 5)) + ' · ' : '') + esc(rotuloCat(i.categoria) || '') + (i.data ? '' : ' · ' + MES3[i.mes % 100 - 1]) + (i.data && S.painel && i.mes !== S.painel.ref.ano * 100 + S.painel.ref.mes ? ' · fatura de ' + MES3[i.mes % 100 - 1] : '') + '</small></div><span class="valor">' + brl(i.valor) + '</span></div>'; }).join('') : '');
      }).join('') + '</div>';
  }).join('') + '</div>';
}
/** Dentro de uma categoria pessoal aberta: as subcategorias (cada uma abre o seu gráfico e os seus gastos) ou, sem subcategoria, os gastos. */
function corpoCatPessoal(c, id, ref, linhaItem) {
  if (!c.subs || !c.subs.length) return c.itens.map(linhaItem).join('');
  var ms = Math.max.apply(null, c.subs.map(function (s) { return s.valor; }).concat([1]));
  S.abertosSub = S.abertosSub || {};
  return c.subs.map(function (sb) {
    var k = id + '|' + sb.nome, ab = !!S.abertosSub[k];
    return '<button class="s clicavel sub-pes" data-a="abrirSub" data-v="' + esc(k) + '" aria-expanded="' + ab + '"><span>' + (ab ? '▾ ' : '▸ ') + esc(sb.nome) + '</span>' +
      '<span class="trilho"><i style="width:' + Math.round(sb.valor / ms * 100) + '%"></i></span><span class="num">' + num(sb.valor, 0) + '</span><span class="med">' + (sb.media ? num(sb.media, 0) : '—') + '</span></button>' +
      (ab ? '<div class="sub-graf">' + (sb.serie ? graficoSerie(sb.serie, sb.prox, sb.media, ref) : '') + sb.itens.map(linhaItem).join('') + '</div>' : '');
  }).join('');
}
function pessoalThuany(p) {
  var xp = p.pessoais.thuanyNoXP, mae = p.pessoais.mae, tri = p.pessoais.soTrindade || [], pt = p.pessoalThuany;
  if (!pt) return '<div class="carregando"><div class="roda"></div>carregando…</div>';
  S.abertosPes = S.abertosPes || {};
  var cats = pt.categorias, maior = Math.max.apply(null, cats.map(function (c) { return Math.max(c.valor, c.media || 0); }).concat([1]));
  var h = '<div class="kpis"><div class="kpi"><span class="rot">Gasto pessoal · Thuany</span><span class="num">' + brl(pt.total) + '</span>' +
    (pt.media != null ? '<span class="det">média ' + (pt.mesesNaMedia < 12 ? 'de ' + plural(pt.mesesNaMedia, 'mês', 'meses') : '12m') + ' ' + v(brl0(pt.media)) + '</span>' : '') +
    '<span class="det">fora do rateio</span></div>' +
    '<div class="kpi"><span class="rot">No cartão XP</span><span class="num">' + brl(soma(xp)) + '</span><span class="det">entra no repasse</span></div></div>';
  if (!pt.aClassificar.length) h += '<button class="botao sec" data-a="classThu">Classificar gastos · nome, item e categoria</button>';
  if (pt.aClassificar.length) h += '<div class="aviso" style="display:flex;justify-content:space-between;align-items:center;gap:10px"><span><b>' + pt.aClassificar.length + '</b> ' + (pt.aClassificar.length > 1 ? 'gastos dos últimos 12 meses estão' : 'gasto dos últimos 12 meses está') + ' com categoria sugerida ou sem categoria.</span><button class="botao peq" data-a="classThu">Classificar</button></div>';
  h += '<div class="card tab-cat" style="gap:6px">' + cab('Categorias pessoais', 'toque para ver os gastos') +
    '<div class="lin tit"><span></span><span>Categoria</span><span class="sem-trilho"></span><span>' + MES3[p.ref.mes - 1].replace(/^./, function (x) { return x.toUpperCase(); }) + '</span><span>Média</span><span>Itens</span></div>' +
    (cats.length ? cats.map(function (c) {
      var id = 'thu|' + c.nome, ab = !!S.abertosPes[id];
      var linha = '<div class="grupo"><button class="lin" data-a="abrirPes" data-v="' + esc(id) + '" aria-expanded="' + ab + '"><span class="suave" style="font-size:11px">' + (ab ? '▾' : '▸') + '</span>' +
        '<span class="nome">' + esc(c.nome) + '</span><span class="trilho"><i style="width:' + Math.round(c.valor / maior * 100) + '%"></i></span><span class="num">' + num(c.valor, 0) + '</span>' +
        '<span class="med">' + (c.media ? num(c.media, 0) : '—') + '</span><span class="dif">' + c.itens.length + '</span></button>';
      if (ab) linha += '<div class="subs">' + graficoSerie(c.serie, c.prox, c.media, p.ref) + corpoCatPessoal(c, id, p.ref, function (i) {
        return '<div class="item">' + seloItem(i) + '<div class="meio"><b>' + esc(semParcelaUnica(i.nome)) + (i.item ? ' · ' + esc(i.item) : '') + '</b><small>' + (parcelaReal(i.parcela) ? esc(i.parcela) : '') +
          (i.sugerida ? (parcelaReal(i.parcela) ? ' · ' : '') + 'categoria sugerida' : '') + (i.evento ? ' · <span class="tag-evento">' + esc(i.evento) + '</span>' : '') + '</small></div><span class="valor">' + brl(i.valor) + '</span>' + (i.destino ? (pendenteDe(i) ? '<span class="tag-pend">alterado</span>' : '') + '<button class="lapis ed-lanc" data-a="editarDe" data-v="' + esc(refEd(i)) + '" aria-label="Editar este lançamento">✎</button>' : '') + '</div>';
      }) + '</div>';
      return linha + '</div>';
    }).join('') : '<span class="suave" style="font-size:13px">Nenhum gasto pessoal neste mês.</span>') + '</div>';
  h += pizza(cats.map(function (c) { return { nome: c.nome, valor: c.valor }; }), 'Para onde foi o dinheiro', 'pessoal · Thuany');
  if (pt.analise) h += cardComprometido(pt.analise.mensal, 'Comprometido × novo · Thuany') + cardTerminam(pt.analise) + cardRanking(pt.analise, 'pessoal · Thuany · ' + MESES[p.ref.mes - 1].toLowerCase());
  if (pt.futuras.length) h += '<div class="card">' + cab('Parcelas pessoais que ainda vão cair', 'próximos 6 meses', true) + pt.futuras.map(function (f) {
    var id = 'thufut' + f.ano + f.mes, ab = !!S.abertosPes[id];
    return '<div class="item clicavel" role="button" tabindex="0" data-a="abrirPes" data-v="' + id + '"><div class="meio"><b>' + (ab ? '▾ ' : '▸ ') + mesCurto(f) + '</b><small>' + f.itens.length + (f.itens.length > 1 ? ' parcelas' : ' parcela') + '</small></div><span class="valor">' + brl(f.total) + '</span></div>' +
      (ab ? f.itens.map(function (i) { return '<div class="item">' + seloItem(i) + '<div class="meio"><b>' + esc(i.nome) + '</b><small>' + esc(i.parcela) + ' · ' + esc(i.categoria || '') + '</small></div><span class="valor">' + brl(i.valor) + '</span></div>'; }).join('') : '');
  }).join('') + '</div>';
  h += '<div class="card">' + cab('Pessoais no cartão XP da família', 'Thuany repassa o valor integral a Trindade', true) + listaSimples(xp, 'Nenhum neste mês.') +
    (xp.length ? '<div class="linha-valor" style="border-top:1px solid var(--linha);padding-top:10px"><span>Somado no repasse do mês</span><b>+' + NB + brl(soma(xp)) + '</b></div>' : '') + '</div>' +
    (tri.length ? '<div class="card">' + cab('Pagos pela Thuany para o Trindade', 'Trindade devolve o valor integral: desconta do repasse', true) + listaSimples(tri, '') +
      '<div class="linha-valor" style="border-top:1px solid var(--linha);padding-top:10px"><span>Descontado do repasse</span><b>−' + NB + brl(soma(tri)) + '</b></div></div>' : '') +
    '<div class="card">' + cab('Mãe Thuany', 'informativo · não entra no rateio', true) + listaSimples(mae, 'Nenhum lançamento em ' + MESES[p.ref.mes - 1].toLowerCase() + '.') + '</div>';
  return h;
}
// ------------------------------------------------------------------ classificar gastos (Trindade e Thuany)

function abrirClassificar(quem, antigos) {
  var ref = (S.painel && S.painel.ref) || S.ref;
  comCarga('Juntando os gastos ' + (quem === 'thuany' ? 'da Thuany' : 'do Trindade') + '…', api('classificar', { quem: quem, ano: ref.ano, mes: ref.mes, antigos: !!antigos })).then(function (d) {
    var velho = S.cl && S.cl.quem === quem ? S.cl : null;
    S.cl = { quem: quem, d: d, sel: velho ? velho.sel : {}, nomes: velho ? velho.nomes : {}, abertos: velho ? velho.abertos : {}, trocas: velho ? velho.trocas : {} };
    render(); if (!velho) window.scrollTo(0, 0);
  }, function () { });
}
function mesDaChave(k) { k = +k; return mesCurto({ ano: Math.floor(k / 100), mes: k % 100 }); }
/** Categoria que vale para o gasto agora: a que você escolheu nele, senão a troca da loja (se ele está marcado), senão a atual. */
function catEfetiva(g, it) {
  var c = S.cl, s = c.sel[it.ref];
  if (s && s.cat != null) return s.cat;
  var t = c.trocas[g.loja]; if (t && t.marcados[it.ref]) return t.cat;
  return it.categoria || '';
}
function itemEfetivo(it) { var s = S.cl.sel[it.ref]; return s && s.item != null ? s.item : it.item || ''; }
function itemClPorRef(r) { var x = null; S.cl.d.grupos.forEach(function (g) { g.itens.forEach(function (it) { if (it.ref === r) x = it; }); }); return x; }
function temEventos() { return ((S.config && S.config.eventos) || []).length > 0; }
/** Evento e macro de um gasto em Classificar: o escolhido na tela ou o que já está gravado. */
function evEfetivo(it) { var s = S.cl.sel[it.ref] || {}; return { ev: s.ev != null ? s.ev : (it.evento || ''), ma: s.ma != null ? s.ma : (it.macro || '') }; }
function mudouEvCl(it) { var e = evEfetivo(it); return e.ev !== (it.evento || '') || (!!e.ev && e.ma !== (it.macro || '')); }
function mudancasCl() {
  var c = S.cl, n = 0, nSug = 0, fam = [];
  c.d.grupos.forEach(function (g) {
    if (c.nomes[g.loja] != null && c.nomes[g.loja] !== g.nome) n++;
    g.itens.forEach(function (it) {
      var cat = catEfetiva(g, it), mudouCat = cat !== (it.categoria || '') || (it.sugerida && cat);
      if (mudouCat || itemEfetivo(it) !== (it.item || '') || mudouEvCl(it)) { n++; if (cat === it.categoria && it.sugerida && itemEfetivo(it) === (it.item || '') && !mudouEvCl(it)) nSug++; }
      if (mudouCat && /^FAM:/.test(cat)) fam.push({ g: g, it: it, cat: cat.slice(4) });
    });
  });
  return { n: n, sug: nSug, familia: fam };
}
function opcoesCl(sel) {
  var d = S.cl.d, pes = d.categorias.slice().sort(function (a, b) { return a.localeCompare(b, 'pt'); });
  // categoria que o gasto já tem mas não está na lista (nome antigo ou criado à mão): aparece para não parecer "sem categoria"
  if (sel && sel !== '__' && !/^FAM:/.test(sel) && pes.indexOf(sel) < 0) pes.unshift(sel);
  return '<option value="">— sem categoria —</option><optgroup label="Pessoal · ' + (d.quem === 'thuany' ? 'Thuany' : 'Trindade') + '">' +
    pes.map(function (c) { return '<option' + (c === sel ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</optgroup><optgroup label="Família (entra no rateio)">' +
    d.categoriasFamilia.map(function (c) { var v = 'FAM:' + c; return '<option value="' + esc(v) + '"' + (v === sel ? ' selected' : '') + '>' + esc(rotuloCat(c)) + '</option>'; }).join('') + '</optgroup>';
}
/** A tela: um cartão por loja (nome amigável e categoria da loja); "compras e itens" abre cada gasto (Item e categoria próprios). */
function telaClassificar() {
  var c = S.cl, d = c.d, quem = d.quem === 'thuany' ? 'Thuany' : 'Trindade';
  var h = topo('Classificar gastos', quem, '<button class="chip" data-a="fecharCl">‹ Voltar</button>');
  h += '<div class="card" style="gap:8px"><div class="seg-chave">' + ['trindade', 'thuany'].map(function (q) { return '<button class="' + (q === d.quem ? 'ativo' : '') + '" data-a="clQuem" data-v="' + q + '">' + (q === 'thuany' ? 'Thuany' : 'Trindade') + '</button>'; }).join('') + '</div>' +
    '<span class="suave" style="font-size:12.5px;line-height:1.4">' + d.grupos.reduce(function (s, g) { return s + g.itens.length; }, 0) + ' gastos em ' + plural(d.grupos.length, 'loja', 'lojas') + ' · ' + (d.antigos ? 'todo o histórico' : mesDaChave(d.kIni) + ' a ' + mesDaChave(d.K)) +
    '. Por loja: nome amigável e categoria. Em "compras e itens", cada gasto ganha <b>Item</b> (o que foi comprado) e categoria própria. ' + (d.quem === 'thuany' ? 'A planilha da Thuany só muda quando um gasto vai para a família.' : 'Grava na aba Pessoal Trindade.') + '</span></div>';
  if (!d.grupos.length) h += '<div class="card"><span class="suave">Nenhum gasto pessoal no período.</span></div>';
  d.grupos.forEach(function (g) {
    var ab = c.abertos[g.loja] != null ? !!c.abertos[g.loja] : g.itens.length <= 3, t = c.trocas[g.loja];   // até 3 compras: já vem aberta
    var cats = g.itens.map(function (it) { return catEfetiva(g, it); }), igual = cats.every(function (x) { return x === cats[0]; });
    var ks = g.itens.map(function (it) { return it.k; }), mi = Math.min.apply(null, ks), ma = Math.max.apply(null, ks.concat(g.itens.map(function (it) { return it.kFim || it.k; })));
    var nSugG = g.itens.filter(function (it) { return it.sugerida && catEfetiva(g, it) === it.categoria; }).length;
    h += '<div class="card class-grupo"><div class="cg-topo"><div class="meio"><b>' + esc(g.loja) + '</b>' + (nSugG ? '<span class="sug-selo">' + (nSugG === g.itens.length ? 'categoria sugerida' : plural(nSugG, 'sugerida', 'sugeridas')) + '</span>' : '') + '<small>como veio · ' + plural(g.itens.length, 'gasto', 'gastos') + ' · ' + brl(g.total) + ' · ' + mesDaChave(mi) + (ma !== mi ? ' a ' + mesDaChave(ma) : '') + '</small></div>' +
      '<button class="chip peq-chip" data-a="clAbrir" data-v="' + esc(g.loja) + '">' + (ab ? 'fechar' : plural(g.itens.length, 'compra', 'compras') + ' e itens ›') + '</button></div>' +
      '<div class="camada"><label><span class="lb">Nome amigável (a loja)</span><input data-c="clNome" data-v="' + esc(g.loja) + '" value="' + esc(c.nomes[g.loja] != null ? c.nomes[g.loja] : g.nome) + '"></label>' +
      '<label><span class="lb">Categoria da loja</span><select data-c="clLoja" data-v="' + esc(g.loja) + '">' + (igual ? '' : '<option value="__varias" selected>— várias —</option>') + opcoesCl(igual ? cats[0] : '__') + '</select></label></div>';
    if (t) {
      var nm = Object.keys(t.marcados).length;
      h += '<div class="m-perg"><b>Trocar ' + esc(nomeCatCl(t.cat)) + ' em quais gastos?</b>Marcados: ' + nm + ' de ' + g.itens.length + '. Desmarque os que ficam como estão.</div>';
    }
    if (ab || t) h += g.itens.map(function (it) {
      var cat = catEfetiva(g, it), man = c.sel[it.ref] && c.sel[it.ref].cat != null, fam = /^FAM:/.test(cat) && cat !== it.categoria;
      var desc = mesDaChave(it.k) + (it.kFim && it.kFim !== it.k ? '–' + mesDaChave(it.kFim) : '') + (it.data ? ' · ' + esc(it.data.slice(0, 5)) : '') + ' · ' + esc(it.descricao);
      var antes = it.categoria ? nomeCatCl(it.categoria) + (it.sugerida ? ' (sugerida)' : '') : 'sem categoria';
      return '<div class="m-lin' + (t ? '' : ' sem-caixa') + (t && !t.marcados[it.ref] ? ' m-fora' : '') + '">' + (t ? '<input type="checkbox" data-c="clMarca" data-v="' + esc(g.loja + '|' + it.ref) + '"' + (t.marcados[it.ref] ? ' checked' : '') + (man ? ' disabled' : '') + '>' : '') +
        '<div><div class="t">' + desc + (itemEfetivo(it) ? '<span class="it">Item: ' + esc(itemEfetivo(it)) + '</span>' : '') + '</div><div class="s">' +
        (man && t ? 'continua em ' + esc(nomeCatCl(cat)) + ' (escolhido no gasto)' : cat !== (it.categoria || '') ? esc(antes) + ' <span class="mud">→ ' + esc(nomeCatCl(cat) || 'sem categoria') + '</span>' : esc(antes)) + '</div></div>' +
        '<span class="v">' + brl(it.valor) + '</span>' +
        '<div class="m-campos"><input data-c="clItem" data-v="' + esc(it.ref) + '" placeholder="Item (opcional)" value="' + esc(itemEfetivo(it)) + '"><select data-c="clCat" data-v="' + esc(it.ref) + '" aria-label="Categoria">' + opcoesCl(cat) + '</select>' +
          (temEventos() ? '<select data-c="clEv" data-v="' + esc(it.ref) + '" aria-label="Evento">' + opcoesEventos(evEfetivo(it).ev, 'Sem evento') + '</select>' +
            (evEfetivo(it).ev ? '<select data-c="clMa" data-v="' + esc(it.ref) + '" aria-label="Categoria macro da viagem"><option value="">Sem categoria macro</option>' + opcoesMacros(evEfetivo(it).ma) + '</select>' : '') : '') + '</div>' +
        (fam ? '<div class="m-aviso">' + (d.quem === 'thuany' ? 'Vai para a família: entra no rateio e muda Pessoa e Categoria desta linha na planilha da Thuany.' : 'Vai para a família: sai da aba Pessoal Trindade e entra na aba ANO.' + (itemEfetivo(it) ? ' O Item fica para trás: diga de novo em Lançamentos depois.' : '')) + '</div>' : '') + '</div>';
    }).join('');
    h += '</div>';
  });
  if (!d.antigos) h += '<button class="botao sec" data-a="clAntigos">Ver mais antigos</button>';
  var m = mudancasCl();
  return h + '<div class="barra-fixa dupla"><button class="botao" data-a="clSalvar"' + (m.n ? '' : ' disabled') + '>' + (!m.n ? 'Nada mudou ainda' : m.sug === m.n ? 'Aceitar ' + plural(m.n, 'sugestão', 'sugestões') : 'Salvar ' + plural(m.n, 'mudança', 'mudanças')) + '</button><button class="botao sec" style="padding-left:18px;padding-right:18px" data-a="fecharCl">Voltar</button></div>';
}
function nomeCatCl(c) { return /^FAM:/.test(c || '') ? 'Família · ' + rotuloCat(c.slice(4)) : (c || ''); }
function salvarCl(confirmado) {
  var c = S.cl, d = c.d, m = mudancasCl();
  if (m.familia.length && !confirmado) {
    folha('<h3>Mandar para a família?</h3><span class="suave" style="font-size:13px;line-height:1.45">' + (d.quem === 'thuany'
      ? 'Estes gastos saem do pessoal da Thuany e entram no rateio. Na planilha da Thuany, a linha muda: Pessoa vira ' + (S.config.pessoasThuanyNovas ? '"Família"' : '"Trindade" (que lá quer dizer família)') + ' e a Categoria vira a escolhida.'
      : 'Estes gastos saem da aba Pessoal Trindade e entram na aba ANO, na categoria escolhida.') + '</span><div class="previa-ren">' +
      m.familia.map(function (x) { return '<div class="pr-lin" style="grid-template-columns:minmax(0,1fr) auto"><span>' + (itemEfetivo(x.it) ? esc(itemEfetivo(x.it)) + ' · ' : '') + esc(x.it.descricao) + ' · <b>' + esc(rotuloCat(x.cat)) + '</b></span><b>' + brl(x.it.valor) + '</b></div>'; }).join('') +
      '</div><button class="botao" data-a="clConfirmar">Confirmar e salvar</button><button class="botao sec" data-a="fecharFolha">Voltar</button>');
    return;
  }
  var nomes = [], itens = [];
  d.grupos.forEach(function (g) {
    if (c.nomes[g.loja] != null && c.nomes[g.loja] !== g.nome) nomes.push({ loja: g.loja, nome: c.nomes[g.loja], linhas: g.itens.map(function (it) { return { linha: it.linha, original: it.original || it.descricao }; }) });
    g.itens.forEach(function (it) {
      var cat = catEfetiva(g, it), mudouCat = cat !== (it.categoria || '') || (it.sugerida && cat), mudouItem = itemEfetivo(it) !== (it.item || ''), mudouEv = mudouEvCl(it), e = evEfetivo(it);
      if (!mudouCat && !mudouItem && !mudouEv) return;
      itens.push({ ref: it.ref, categoria: mudouCat && !/^FAM:/.test(cat) ? cat : null, familia: mudouCat && /^FAM:/.test(cat) ? cat.slice(4) : '', item: mudouItem ? itemEfetivo(it) : undefined,
        evento: mudouEv ? e.ev : undefined, macro: mudouEv ? (e.ev ? e.ma : '') : undefined, ano: it.ano,
        chaveDet: it.chaveDet, descricao: it.descricao, original: it.original || it.descricao });
    });
  });
  fecharFolha();
  comCarga('Salvando…', api('salvarClassificacao', { quem: d.quem, nomes: nomes, itens: itens })).then(function (r) {
    var partes = [];
    if (r.categorias) partes.push(plural(r.categorias, 'categoria', 'categorias'));
    if (r.itens) partes.push(plural(r.itens, 'item', 'itens'));
    if (r.nomes) partes.push(plural(r.nomes, 'nome', 'nomes'));
    if (r.eventos) partes.push(plural(r.eventos, 'evento', 'eventos'));
    if (r.familia) partes.push(plural(r.familia, 'gasto para a família', 'gastos para a família'));
    toast('Salvo: ' + (partes.join(', ') || 'nada') + '.' + (r.mudaram ? ' ' + plural(r.mudaram, 'linha mudou', 'linhas mudaram') + ' de lugar na planilha e não foram gravadas: abra de novo.' : ''));
    S.cl = null; limparCachePainel(); trocarMesPainel(S.painel.ref.ano, S.painel.ref.mes);
  }, function () { render(); });
}

// ------------------------------------------------------------------ lançamentos

function carregarLanc() {
  var ref = S.ref;
  comCarga('Lendo os lançamentos…', api('lancamentos', { ano: ref.ano, mes: ref.mes })).then(function (r) { S.lanc = r; aplicarPendentesNaLista(); render(); });
}
function origemFiltro(i) { return { XP: 'XP', SAN: 'Santander', DEB: 'Débito', MAN: 'Manual', PIX: 'Manual', SANTRI: 'Manual', FIX: 'Manual', NU: 'Nubank' }[i.origem] || 'XP'; }
function telaLancamentos() {
  var h = topo('Lançamentos', nomeMes(S.ref), seletorMes('mesLanc', S.ref));
  if (!S.lanc && S.falhou.lanc) return h + telaFalhou('lanc');
  if (!S.lanc && !S.ocupado) { var rl = S.ref; carregarUmaVez('lanc', 'Lendo os lançamentos…', function () { return api('lancamentos', { ano: rl.ano, mes: rl.mes }); }, function (x) { S.lanc = x; aplicarPendentesNaLista(); if (S.voltarRolagem != null) { var y = S.voltarRolagem; S.voltarRolagem = null; setTimeout(function () { window.scrollTo(0, y); }, 0); } }); return h + esqueleto('lista', 'Lendo os lançamentos…'); }
  if (S.ocupado) return h + caixaCarga();
  var f = S.lancFiltro;
  h += caixaErro();
  h += '<div class="chips peq rolar">' + ['Todos', 'XP', 'Santander', 'Débito', 'Nubank', 'Manual'].map(function (o) {
    return '<button class="chip ' + (f.origem === o ? 'ativo' : '') + '" data-a="filtroOrigem" data-v="' + o + '">' + o + '</button>'; }).join('') + '</div>';
  h += '<div class="chips peq rolar">' + ['Todas', 'Família', 'Trindade', 'Thuany', 'Mãe Thuany'].map(function (o) {
    return '<button class="chip ' + (f.pessoa === o ? 'ativo' : '') + '" data-a="filtroPessoa" data-v="' + o + '">' + (o === 'Todas' ? 'Todas as pessoas' : o) + '</button>'; }).join('') + '</div>';
  // busca + faixa do Radar (sempre visível: mostra se o mês está certo)
  h += '<div class="busca-linha"><input id="lanc-busca" type="search" data-d="lancBusca" placeholder="Buscar loja, categoria ou valor" value="' + esc(f.busca || '') + '" aria-label="Buscar"></div>' + faixaRadarLanc();
  if (f.grupo) h += '<div class="aviso">Mostrando só <b>' + esc(f.grupo) + '</b>. <a href="#" data-a="limparGrupo">Mostrar tudo</a></div>';
  var qb = norm(f.busca || '');
  var itens = S.lanc.itens.filter(function (i) {
    if (qb && norm([i.descricao, i.original, i.categoria, i.catPessoal, i.item, num(i.valor, 2), i.pessoa].join(' ')).indexOf(qb) < 0) return false;
    if (f.origem !== 'Todos' && origemFiltro(i) !== f.origem) return false;
    if (f.pessoa !== 'Todas' && i.pessoa !== f.pessoa) return false;
    if (f.grupo && grupoDaCategoria(i.categoria) !== f.grupo) return false;
    return true;
  });
  var aRev = S.lanc.aRevisar || [];
  if (aRev.length) h += '<div class="card a-revisar"><div class="cab"><h3>A revisar</h3><span class="suave">vieram do envio de outro mês · entram na revisão deste mês · ainda não somam</span></div>' +
    aRev.map(function (t) { return '<div class="item">' + seloItem(t) + '<div class="meio"><b>' + esc(t.descricao) + '</b><small>' + esc(String(t.data).slice(0, 5)) + ' · veio do envio de ' + esc(t.trazidoDe || '') + '</small></div><span class="valor">' + brl(t.valor) + '</span></div>'; }).join('') + '</div>';
  h += '<div class="linha-valor"><span>' + plural(itens.length, 'lançamento', 'lançamentos') + ' · toque para ver detalhes</span><b>' + brl(soma(itens)) + '</b></div>';
  h += '<button class="botao sec peq" style="align-self:flex-start" data-a="desfazer">↶ Desfazer último lançamento</button>';
  var blocos = {}, ordem = [];
  // mesma loja no mês: um grupo só na tela (na planilha cada compra é uma linha)
  if ((S.config || {}).agruparMesmoEstabelecimento !== false) {
    var porLoja = {}, soltos = [];
    itens.forEach(function (i) { if (parcelaReal(i.parcela)) { soltos.push(i); return; }
      var k = i.destino + '|' + norm(semParcelaUnica(i.descricao)) + '|' + i.pessoa; (porLoja[k] = porLoja[k] || []).push(i); });
    var final = soltos.slice();
    S.gruposTela = {};
    Object.keys(porLoja).forEach(function (k) { var l = porLoja[k];
      if (l.length < 2) { final.push(l[0]); return; }
      S.gruposTela['G|' + k] = l;
      l.sort(function (a, b) { return chaveDataLanc(a) - chaveDataLanc(b); });
      var selosG = []; l.forEach(function (x) { (x.selos || []).forEach(function (t) { if (selosG.indexOf(t) < 0) selosG.push(t); }); });
      final.push({ grupoTela: true, id: 'G|' + k, itens: l, selos: selosG, destino: l[0].destino, descricao: l[0].descricao, categoria: l[0].categoria, catPessoal: l[0].catPessoal, pessoa: l[0].pessoa, origem: l[0].origem,
        valor: l.reduce(function (s, x) { return s + x.valor; }, 0) }); });
    itens = final;
  }
  itens.forEach(function (i) {
    var dia = i.grupoTela || i.subitens && i.subitens.length > 1 ? 'Agrupados do mês' : (i.data || (i.subitens && i.subitens[0] && i.subitens[0].data) || 'Planilha da Thuany · sem dia, valem para o mês');
    var k = dia.length === 10 ? dia.slice(6) + dia.slice(3, 5) + dia.slice(0, 2) : (dia === 'Agrupados do mês' ? '99999999' : '00000000');
    if (!blocos[dia]) { blocos[dia] = { k: k, itens: [] }; ordem.push(dia); }
    blocos[dia].itens.push(i);
  });
  ordem.sort(function (a, b) { return blocos[b].k.localeCompare(blocos[a].k); });
  h += '<div class="card" style="gap:0">' + (ordem.length ? ordem.map(function (d) {
    return '<div class="dia">' + esc(d.length === 10 ? d.slice(0, 5) : d) + '</div>' + blocos[d].itens.map(function (i) { return i.grupoTela ? grupoLanc(i) : itemLanc(i); }).join('');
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
function chaveDataLanc(i) { var d = i.data || ((i.subitens || [])[0] || {}).data || ''; var p = String(d).split('/'); return p.length < 3 ? 0 : +p[2] * 10000 + +p[1] * 100 + +p[0]; }
/** Grupo só de tela: a mesma loja no mês, cada compra continua uma linha (abre e edita uma por uma). */
function grupoLanc(g) {
  S.lancGrAb = S.lancGrAb || {}; var ab = !!S.lancGrAb[g.id];
  return '<div class="item-bloco"><div class="item clicavel" data-a="abrirGrupoLanc" data-v="' + esc(g.id) + '">' + seloItem(g) + '<div class="meio"><b>' + (ab ? '▾ ' : '▸ ') + esc(semParcelaUnica(g.descricao)) + '</b>' +
    '<small>' + g.itens.length + ' compras · ' + esc(g.catPessoal || rotuloCat(g.categoria) || 'sem categoria') + ' · ' + esc(g.pessoa) + '</small>' + selosLinha(g.selos) + '</div><span class="valor">' + brl(g.valor) + '</span></div>' +
    (ab ? '<div class="grupo-tela"><button class="botao sec peq" style="margin:2px 0 6px" data-a="editarGrupoLanc" data-v="' + esc(g.id) + '">✎ Editar as ' + g.itens.length + ' compras</button>' +
      g.itens.map(function (i) { return itemLanc(i, true); }).join('') + '</div>' : '') + '</div>';
}
/** Os mesmos avisos do Fora do radar, na linha do lançamento. */
function selosLinha(selos) { return selos && selos.length ? '<span class="selos">' + selos.map(function (x) { return '<span class="selo-radar">' + esc(x) + '</span>'; }).join('') + '</span>' : ''; }
function itemLanc(i, noGrupo) {
  var aberto = S.lancAberto === i.id, n = i.subitens && i.subitens.length > 1 ? i.subitens.length : 0;
  var h = '<div class="item-bloco"><div class="item clicavel" data-a="abrirLanc" data-v="' + esc(i.id) + '">' + seloItem(i) + '<div class="meio"><b>' + (n ? (aberto ? '▾ ' : '▸ ') : '') + esc(semParcelaUnica(i.descricao)) + (i.item ? '<span class="it">' + esc(i.item) + '</span>' : '') + '</b>' +
    '<small>' + (noGrupo && (i.data || (i.subitens || [])[0]) ? esc(String(i.data || i.subitens[0].data).slice(0, 5)) + ' · ' : '') + (n ? n + ' itens · ' : '') + esc(i.catPessoal || rotuloCat(i.categoria) || 'sem categoria') + ' · ' + esc(i.pessoa) + (parcelaReal(i.parcela) ? ' · ' + esc(i.parcela) : '') + tagEvento(i) + '</small>' + selosLinha(i.selos);
  h += (i.pendente ? '<span class="tag-pend">alterado · falta salvar</span>' : '') + '</div><span class="valor">' + brl(i.valor) + '</span></div>';
  if (aberto) {
    var aba = i.destino === 'XP' ? 'ANO' + String(S.ref.ano).slice(2) : i.destino === 'PESSOAL' ? 'Pessoal Trindade' : 'Lançamentos' + String(S.ref.ano).slice(2);
    h += '<div class="detalhe"><div class="l"><span class="suave">Origem</span><span>' + esc({ XP: 'Fatura XP', SAN: 'Fatura Santander', DEB: 'Extrato (débito/Pix)', MAN: 'Lançamento manual', PIX: 'Pix (manual)',
      SANTRI: 'Santander do Trindade (manual)', FIX: 'Conta fixa', NU: 'Fatura Nubank' }[i.origem] || i.origem) + ' · ' + aba + ', linha ' + i.linha + '</span></div>' +
      (i.evento ? '<div class="l"><span class="suave">Evento</span><span>' + esc(i.evento) + '</span></div>' : '') +
      (i.original && i.original !== i.descricao ? '<div class="l"><span class="suave">Na fatura</span><span style="text-align:right;overflow-wrap:anywhere">' + esc(i.original) + '</span></div>' : '') +
      (i.subitens || []).map(function (s) { return '<div class="l"><span>' + esc(s.data ? String(s.data).slice(0, 5) + ' · ' : '') + esc(s.descricao) + '</span><span class="v">' + brl(s.valor) + '</span></div>'; }).join('') +
      (i.item ? '<div class="l"><span class="suave">Item</span><span>' + esc(i.item) + '</span></div>' : '') +
      '<div class="acoes-lanc"><button class="botao sec peq" data-a="editarTudo">✎ Editar lançamento</button>' +
      '<button class="botao sec peq bt-porque" data-a="porque" data-v="' + esc(i.id) + '" aria-label="De onde veio esta categoria e outras compras" aria-expanded="' + !!(S.porque && S.porque[chavePorque(i)] && S.porque[chavePorque(i)].aberto) + '">?</button></div>' + blocoPorque(i) + '</div>';
  }
  return h + '</div>';
}

// "?" do lançamento: de onde veio a categoria e o que ajuda a lembrar da compra
function chavePorque(i) { return (S.ref.ano * 100 + S.ref.mes) + '|' + i.id + '|' + i.valor + '|' + i.categoria + '|' + (i.item || ''); }
function blocoPorque(i) {
  var p = S.porque && S.porque[chavePorque(i)];
  if (!p || !p.aberto) return '';
  if (p.erro) return '<div class="porque"><span class="suave">' + esc(p.erro) + '</span></div>';
  if (!p.d) return '<div class="porque"><div class="roda peq"></div></div>';
  var d = p.d, linha = function (x, comNome) {
    return '<div class="l"><span>' + esc(x.quando) + (comNome ? ' · ' + esc(x.nome) : '') + (x.item ? ' <span class="it">' + esc(x.item) + '</span>' : '') +
      '<small>' + esc(x.categoria ? rotuloCat(x.categoria) : 'sem categoria') + '</small></span><span class="v">' + brl(x.valor) + '</span></div>';
  };
  return '<div class="porque">' + (d.pista ? '<div class="aviso">' + esc(d.pista) + '</div>' : '') +
    '<b>De onde veio a categoria</b><span>' + esc(d.origem) + '</span>' +
    '<b>Mesma loja em outros lançamentos</b>' + (d.loja.length ? d.loja.map(function (x) { return linha(x); }).join('') : '<span class="suave">Nenhum nos últimos três anos.</span>') +
    (d.temDia ? '<b>Outras compras no mesmo dia</b>' + (d.dia.length ? d.dia.map(function (x) { return linha(x, true); }).join('') : '<span class="suave">Nenhuma.</span>') : '') + '</div>';
}
function abrirPorque(id) {
  var i = S.lanc.itens.filter(function (x) { return x.id === id; })[0]; if (!i) return;
  S.porque = S.porque || {};
  var k = chavePorque(i), p = S.porque[k];
  if (p && !p.erro) { p.aberto = !p.aberto; render(); return; }
  p = S.porque[k] = { aberto: true }; render();
  api('porque', { ano: S.ref.ano, mes: S.ref.mes, destino: i.destino, linha: i.linha }).then(function (d) { p.d = d; render(); },
    function (e) { p.erro = (e && e.message) || 'Não deu para consultar agora.'; render(); });
}
function editarLanc(campo) {
  var i = S.lanc.itens.filter(function (x) { return x.id === S.lancAberto; })[0]; if (!i) return;
  var corpo = '';
  if (campo === 'categoria') corpo = '<label class="campo">Categoria' + (i.destino === 'THUANY' && i.pessoa !== 'Família' ? ' · ' + esc(i.pessoa) : '') + '<select id="f-val">' + opcoesCatDe(i.destino === 'PESSOAL' ? 'Trindade' : i.destino === 'THUANY' ? i.pessoa : 'Família', i.categoria) + '</select></label>';
  if (campo === 'evento') corpo = '<label class="campo">Evento<select id="f-val">' + opcoesEventos(i.evento) + '</select></label>';
  if (campo === 'pessoa') {
    var pq = S.edPessoa || i.pessoa, mesma = pq === i.pessoa;
    corpo = '<div class="chips rolar" id="f-pessoa">' + ['Família', 'Thuany', 'Mãe Thuany', 'Trindade'].map(function (p) { return '<button class="chip ' + (p === pq ? 'ativo' : '') + '" data-a="pessoaLanc" data-v="' + p + '">' + p + '</button>'; }).join('') + '</div>' +
      (pq === 'Mãe Thuany' ? '<span class="suave" style="font-size:12px">Gasto da mãe da Thuany: informativo, sem categoria.</span>' :
        '<label class="campo">' + { 'Família': 'Categoria da família', Thuany: 'Categoria pessoal · Thuany', Trindade: 'Categoria pessoal · Trindade' }[pq] + '<select id="f-cat">' + opcoesCatDe(pq, mesma ? i.categoria : '') + '</select></label>');
  }
  if (campo === 'nome') corpo = '<label class="campo">Nome<input id="f-val" value="' + esc(i.descricao) + '"></label>';
  if (campo === 'item') corpo = '<label class="campo">Item (o que foi comprado)<input id="f-val" maxlength="60" placeholder="ex.: Geladeira, Tênis de corrida" value="' + esc(i.item || '') + '"></label>';
  var aviso = i.destino === 'XP' ? '<span class="suave" style="font-size:12px">Na planilha da XP, nome e categoria ficam no dicionário (Val_Unicos): a mudança vale para todas as compras de “' + esc(i.chave) + '”.</span>' : '';
  if (campo === 'item') aviso = '<span class="suave" style="font-size:12px">Só deste gasto. Fica guardado no app (aba oculta App_Detalhes); a planilha não muda. Deixe vazio para apagar.</span>';
  if (campo === 'pessoa') aviso = '<span class="suave" style="font-size:12px;line-height:1.4">' + {
    'Família': 'Família entra no rateio; a categoria vai para a planilha da Thuany.',
    Thuany: 'Gasto da Thuany: informativo, não entra no rateio. A categoria pessoal fica guardada no app (a planilha da Thuany só tem categoria da família).',
    'Mãe Thuany': 'Gasto da mãe da Thuany: informativo, não entra no rateio.',
    Trindade: 'Gasto só do Trindade que a Thuany pagou: o Trindade devolve o valor inteiro (desconta do repasse). A categoria entra no pessoal do Trindade.' }[S.edPessoa || i.pessoa] + '</span>';
  folha('<h3>' + { categoria: 'Mudar categoria', pessoa: 'Mudar de quem é', nome: 'Renomear', evento: 'Evento', item: 'Item · ' + esc(semParcelaUnica(i.descricao)) }[campo] + '</h3>' + corpo + aviso +
    '<button class="botao" data-a="salvarEdicao" data-v="' + campo + '">Salvar</button><button class="botao sec" data-a="fecharFolha">Cancelar</button>');
}
// ------------------------------------------------------------------ editar um lançamento: tudo numa janela só
/** Que categoria cabe para a pessoa escolhida, conforme a planilha onde o gasto está. */
function catDoEditar(e) {
  var i = e.i, origem = i.origem || (i.destino === 'PESSOAL' ? 'MAN' : 'XP');
  if (e.pessoa === 'Mãe Thuany') return null;
  if (i.destino === 'THUANY') return e.pessoa;                       // Família, Thuany ou Trindade (pago pela Thuany)
  if (e.pessoa === 'Família') return 'Família';
  if (e.pessoa === 'Trindade' && (i.destino === 'PESSOAL' || ORIGEM_MOVEIS(origem))) return 'Trindade';
  if (e.pessoa === 'Trindade' && i.destino === 'XP') return 'Trindade';   // XP pessoal do Trindade: coluna PESSOAL; a categoria fica guardada à parte
  if (e.pessoa === 'Thuany' && i.destino === 'XP') return 'Thuany';   // a coluna fica PESSOAL THUANY; a categoria pessoal é guardada à parte
  return null;                                                        // XP pessoal: vai como PESSOAL / PESSOAL THUANY, sem categoria
}
/** "destino|ano|linha|anoRef|mesRef" de um gasto do painel ou de um evento. */
function refEd(i) { var r = i.mes ? { ano: i.ano, mes: i.mes } : (S.painel && S.painel.ref) || S.ref; return [i.destino, i.ano, i.linha, r.ano, r.mes].join('|'); }
/** Regra aprendida: pedaço do nome → de quem é + categoria (vale para XP, Nubank e planilha da Thuany). */
function formRegraAprendida(idx) {
  var g = regraCli(idx == null ? { padrao: '', pessoa: 'Família', categoria: '' } : S.config.regrasAprendidas[idx]);
  var pes = S.raPessoa || g.pessoa, txt = String(g.padrao || '').replace(/^\*|\*$/g, '');
  var qc = pes === 'Família' ? 'Família' : pes === 'Trindade' ? 'Trindade' : pes === 'Thuany' ? 'Thuany' : null;
  folha('<h3>' + (idx == null ? 'Nova regra' : 'Editar regra') + '</h3>' +
    '<label class="campo">Pedaço do nome (como vem na fatura)<input id="ra-padrao" value="' + esc(S.raTexto != null ? S.raTexto : txt) + '" placeholder="ex.: LOJA DA ANA"></label>' +
    '<span class="campo-rot">De quem é</span><div class="chips rolar">' + ['Família', 'Trindade', 'Thuany', 'Mãe Thuany'].map(function (p) {
      return '<button class="chip ' + (p === pes ? 'ativo' : '') + '" data-a="raPessoa" data-v="' + p + '">' + p + '</button>'; }).join('') + '</div>' +
    '<label class="campo">Categoria da família<select id="ra-cat">' + opcoesCatDe('Família', g.categoria) + '</select></label>' +
    (qc === 'Trindade' || qc === 'Thuany' ? '<label class="campo">Categoria pessoal · ' + qc + '<select id="ra-catp">' + opcoesCatDe(qc, pes === g.pessoa ? g.catPessoal : '') + '</select></label>' : '') +
    '<span class="suave" style="font-size:12px;line-height:1.45">A categoria vale para a loja nos três cartões. De quem é: Família vale em todos; gasto pessoal fica do Trindade no Nubank e da Thuany no Santander/débito, e na XP (cartão da família) continua Família. Na revisão dá para trocar.</span>' +
    '<button class="botao" data-a="salvarAprendida" data-v="' + (idx == null ? '' : idx) + '">Salvar</button><button class="botao sec" data-a="fecharFolha">Cancelar</button>');
}
// a linha da planilha da Thuany vale para vários meses (parcelas): a mudança guardada é do mês em que foi feita
function chaveEd(i) { return i.destino + '|' + (i.ano || (S.ref || {}).ano || '') + '|' + i.linha + (i.destino === 'THUANY' ? '|' + (i.refMes || (S.ref || {}).mes || '') : ''); }
function iniciarEditar(i, ref) {
  var p = pendenteDe(i);
  if (p) { S.ed = Object.assign({}, p.e, { i: p.i, ref: p.ref }); desenharEditar(); return; }
  var pes = i.destino === 'THUANY' && !i.pessoa ? '' : pessoaDoItem(i);
  if (i.destino === 'XP' && ['Família', 'Trindade', 'Thuany', 'Mãe Thuany'].indexOf(pes) < 0) pes = 'Família';   // 'Outro' = categoria fora da lista: escolhe-se uma da família
  var cat = i.catPessoal ? String(i.catPessoal) : i.categoria && !/^PESSOAL|^Sem categoria|^Pago pela|^Cartão XP/i.test(String(i.categoria)) ? String(i.categoria) : '';
  S.ed = { i: i, ref: ref, nome: i.descricao, nome0: i.descricao, item: i.item || '', item0: i.item || '', pessoa: pes, pessoa0: pes, cat: cat, cat0: cat,
    ev: i.evento || '', ev0: i.evento || '', ma: i.macro || '', ma0: i.macro || '', valor: String(i.valor).replace('.', ','), valor0: String(i.valor).replace('.', ','), alcance: '' };
  desenharEditar();
}
/** Abre o editor de um lançamento que está em outra tela: lê os lançamentos do mês e acha a linha. */
function editarLancamentoEm(destino, ano, linha, ref) {
  comCarga('Abrindo o lançamento…', api('lancamentos', { ano: ref.ano, mes: ref.mes })).then(function (L) {
    var i = L.itens.filter(function (x) { return x.destino === destino && Number(x.linha) === Number(linha); })[0];
    render(); if (!i) { toast('Este lançamento não está mais em ' + nomeMes(ref) + ' (a planilha mudou). Atualize a tela.'); return; }
    if (!i.ano) i.ano = ref.ano;
    i.refMes = ref.mes;
    iniciarEditar(i, ref);
  }, function () { render(); });
}
function lerEditar() {
  var e = S.ed; if (!e) return;
  ['nome', 'item', 'cat', 'ev', 'ma', 'valor'].forEach(function (k) { var el = document.getElementById('ed-' + k); if (el) e[k] = el.value; });
}
function desenharEditar() {
  var e = S.ed, i = e.i, op = i.destino === 'THUANY' ? ['Família', 'Thuany', 'Mãe Thuany', 'Trindade'] : ['Família', 'Trindade', 'Thuany'];
  var qc = catDoEditar(e), xp = i.destino === 'XP', loja = semParcelaUnica(i.descricao);
  var avCat = (i.selos || []).filter(function (x) { return x === 'categoria fora da lista' || x === 'sem categoria'; })[0];
  var h = '<h3>Editar · ' + esc(loja) + '</h3><span class="suave" style="font-size:13px;display:flex;align-items:center;gap:6px">' + seloItem(i) + '<span>' + (e.grupo ? e.grupo + ' compras neste mês' : (i.data ? esc(i.data) : 'sem data') + (parcelaReal(i.parcela) ? ' · parcela ' + esc(i.parcela) : '')) + '</span></span>' +
    (avCat ? '<div class="aviso">' + (avCat === 'sem categoria' ? 'Este gasto está sem categoria.' : 'A categoria “' + esc(i.categoria) + '” não está na lista oficial.') + ' Escolha uma abaixo: enquanto isso ele fica fora do rateio e do total do painel.</div>' : '') +
    linhaAssinatura(i);
  var mudouLoja = e.nome.trim() !== e.nome0 || e.cat !== e.cat0 || e.pessoa !== e.pessoa0, fixo = i.origem === 'FIX';
  if (fixo) e.alcance = 'todas';
  var escolha = !e.grupo && mudouLoja && !fixo && (i.destino === 'XP' || i.destino === 'THUANY' || i.destino === 'PESSOAL') ?
    '<div class="escolha-alc' + (e.faltaAlc && !e.alcance ? ' falta' : '') + '"><span class="campo-rot">A mudança vale para</span>' + (e.faltaAlc && !e.alcance ? '<span class="alc-aviso">Escolha uma das duas para guardar.</span>' : '') + '<div class="chips">' +
      '<button class="chip ' + (e.alcance === 'uma' ? 'ativo' : '') + '" data-a="edAlcance" data-v="uma">Só esta compra</button>' +
      '<button class="chip ' + (e.alcance === 'todas' ? 'ativo' : '') + '" data-a="edAlcance" data-v="todas">Todas desta loja</button></div></div>' : '';
  h +=
    (e.grupo ? '<label class="campo">Nome<input id="ed-nome" value="' + esc(e.nome) + '"></label>'   // valor e item são de cada compra: ficam no editor de cada uma
      : '<div class="duas"><label class="campo">Nome<input id="ed-nome" value="' + esc(e.nome) + '"></label>' +
      '<label class="campo">Valor (R$)<input id="ed-valor" inputmode="decimal" value="' + esc(e.valor) + '"></label></div>') +
    (i.chaveDet && !e.grupo ? '<label class="campo">Item (o que foi comprado)<input id="ed-item" maxlength="60" placeholder="ex.: Geladeira, Tênis de corrida" value="' + esc(e.item) + '"></label>' : '') +
    '<span class="campo-rot">De quem é</span><div class="chips rolar">' + op.map(function (p) { return '<button class="chip ' + (p === e.pessoa ? 'ativo' : '') + '" data-a="edPessoa" data-v="' + p + '">' + p + '</button>'; }).join('') + '</div>' +
    (qc ? '<label class="campo">' + { 'Família': 'Categoria da família', Thuany: 'Categoria pessoal · Thuany', Trindade: 'Categoria pessoal · Trindade' }[qc] + '<select id="ed-cat">' + opcoesCatDe(qc, e.cat) + '</select></label>' : '') +
    (temEventos() && !e.grupo ? '<div class="duas"><label class="campo">Evento<select id="ed-ev" data-c="edEv">' + opcoesEventos(e.ev, 'Sem evento') + '</select></label>' +
      (e.ev ? '<label class="campo">Categoria macro da viagem<select id="ed-ma"><option value="">Sem categoria macro</option>' + opcoesMacros(e.ma) + '</select></label>' : '') + '</div>' : '');
  h += escolha;
  var av = [];
  if (fixo && mudouLoja) av.push('Conta fixa: a mudança vale para todos os meses de “' + esc(loja) + '”.');
  else if (!mudouLoja || !e.alcance) { }
  else if (e.alcance === 'uma') av.push('Só esta compra: ' + (xp ? 'ela ganha nome e categoria próprios; ' : '') + 'as outras compras de “' + esc(loja) + '” não mudam.');
  else av.push('Todas desta loja: ' + (i.destino === 'PESSOAL' ? 'nome e categoria mudam' : 'nome, categoria e de quem é mudam') + ' em todas as compras de “' + esc(loja) + '”' +
    (i.destino === 'THUANY' ? ' do ano' : ', em qualquer mês') + ', e as próximas faturas já vêm assim.' + (i.destino === 'PESSOAL' && e.pessoa !== e.pessoa0 ? ' De quem é muda só nesta compra.' : ''));
  if (e.pessoa !== e.pessoa0) {
    if (i.destino === 'THUANY') av.push({ 'Família': 'Família entra no rateio; a categoria vai para a planilha da Thuany.', Thuany: 'Gasto da Thuany: informativo, não entra no rateio. A categoria pessoal fica guardada no app (a planilha da Thuany só tem categoria da família).',
      'Mãe Thuany': 'Gasto da mãe da Thuany: informativo, não entra no rateio.', Trindade: 'Gasto só do Trindade que a Thuany pagou: o Trindade devolve o valor inteiro (desconta do repasse).' }[e.pessoa]);
    else if (xp && !ORIGEM_MOVEIS(i.origem)) av.push('Na fatura XP: Trindade = PESSOAL; Thuany = PESSOAL THUANY.');
    else if (qc === 'Trindade') av.push('Sai da família (aba ANO) e vai para a aba Pessoal Trindade.');
    else if (i.destino === 'PESSOAL') av.push('Sai da aba Pessoal Trindade e vai para a família (aba ANO).');
  }
  if (i.chaveDet && !e.grupo) av.push('O Item é só deste gasto e fica guardado no app; a planilha não muda.');
  folha(h + (av.length ? '<span class="suave" style="font-size:12px;line-height:1.45">' + av.join(' ') + '</span>' : '') +
    '<button class="botao" data-a="salvarTudo">Guardar mudança</button><button class="botao sec" data-a="fecharFolha">Cancelar</button>' +
    '<span class="suave" style="font-size:12px;text-align:center">As mudanças ficam guardadas; tudo vai para a planilha em “Salvar tudo”.</span>');
}
function numBR(t) { var v = Number(String(t || '').replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')); return isFinite(v) ? Math.round(v * 100) / 100 : NaN; }
/** O que mudou num lançamento editado (serve para guardar e, no fim, para gravar). */
function mudancasEd(e) {
  var i = e.i, qc = catDoEditar(e);
  return { nome: !!e.nome.trim() && e.nome.trim() !== e.nome0, item: !!i.chaveDet && e.item.trim() !== e.item0, pes: e.pessoa !== e.pessoa0, cat: !!qc && e.cat !== e.cat0,
    ev: e.ev !== e.ev0 || (!!e.ev && e.ma !== e.ma0), valor: numBR(e.valor) !== numBR(e.valor0), qc: qc };
}
// ------------------------------------------------------------------ mudanças guardadas: editar vários e salvar tudo de uma vez
function guardarPendentes() { try { localStorage.setItem('orc:pendentes', JSON.stringify(S.pendentes || [])); } catch (x) { } }
function lerPendentes() { try { S.pendentes = JSON.parse(localStorage.getItem('orc:pendentes') || '[]') || []; } catch (x) { S.pendentes = []; } }
function pendenteDe(i) { var k = chaveEd(i); return (S.pendentes || []).filter(function (p) { return p.k === k; })[0]; }
/** Mostra na lista o lançamento já com a mudança guardada (antes de ir para a planilha). */
function aplicarPendentesNaLista() {
  if (!S.lanc) return;
  (S.pendentes || []).forEach(function (p) {
    var e = p.e, xpThu = p.i.destino === 'XP' && (e.pessoa === 'Thuany' || (e.pessoa === 'Trindade' && !ORIGEM_MOVEIS(p.i.origem)));
    function poeCat(i) { if (!e.cat) return; if (xpThu) i.catPessoal = e.cat; else i.categoria = e.cat; }
    S.lanc.itens.forEach(function (i) {
      if (chaveEd(i) === p.k) {
        i.descricao = e.nome.trim() || i.descricao; i.item = e.item; i.pessoa = e.pessoa; poeCat(i); i.evento = e.ev; i.macro = e.ma;
        var v = numBR(e.valor); if (isFinite(v) && v) i.valor = v; i.pendente = true; return;
      }
      // "Todas desta loja": as outras compras da mesma loja no mês também aparecem já mudadas
      if (e.alcance === 'todas' && i.destino === p.i.destino && semParcelaUnica(i.original || i.descricao) === semParcelaUnica(p.i.original || p.i.descricao)) {
        if (e.nome.trim() !== e.nome0) i.descricao = e.nome.trim();
        if (p.i.destino !== 'PESSOAL') i.pessoa = e.pessoa;
        if (e.cat !== e.cat0) poeCat(i); i.pendente = true;
      }
    });
  });
}
function salvarEditar() {
  lerEditar(); var e = S.ed, i = e.i, m = mudancasEd(e);
  if (m.qc === 'Família' && (m.pes || m.cat) && !e.cat && i.destino !== 'THUANY') { toast('Escolha a categoria da família.'); return; }
  if (m.valor && !(numBR(e.valor) > 0)) { toast('Valor inválido.'); return; }
  if ((m.nome || m.cat || m.pes) && !e.alcance && !e.grupo && i.origem !== 'FIX' && (i.destino === 'XP' || i.destino === 'THUANY' || i.destino === 'PESSOAL')) { e.faltaAlc = true; desenharEditar(); return; }
  S.pendentes = (S.pendentes || []).filter(function (p) { return p.k !== chaveEd(i); });
  if (m.nome || m.item || m.pes || m.cat || m.ev || m.valor) {
    var ed = Object.assign({}, e); delete ed.i; delete ed.ref;
    S.pendentes.push({ k: chaveEd(i), i: i, ref: e.ref || S.ref, e: ed });
  }
  guardarPendentes(); fecharFolha(); S.ed = null; aplicarPendentesNaLista(); render();
}
/** Os passos de gravação de um lançamento editado, na ordem certa. */
var API = function (a, d) { return api(a, d); };
function passosDe(p) {
  var e = Object.assign({}, p.e, { i: p.i }), i = p.i, ano = (p.ref || S.ref).ano, mes = (p.ref || S.ref).mes, m = mudancasEd(e), qc = m.qc, passos = [], chave = i.chave;
  // o servidor confere se a linha ainda é a mesma compra antes de gravar (outro aparelho, Desfazer ou linha movida mudam a numeração)
  var xpPess = i.destino === 'XP' && (qc === 'Thuany' || (qc === 'Trindade' && !ORIGEM_MOVEIS(i.origem || 'XP')));
  var esp = { desc: i.destino === 'PESSOAL' ? i.descricao : (i.original || i.descricao), valor: i.destino === 'THUANY' ? null : i.valor };
  function api(acao, d) { if (d && d.linha) d.esperado = Object.assign({}, esp); return API(acao, d); }
  // valor e item primeiro (a linha ainda está no lugar); "só esta compra" separa a chave; depois nome; por fim quem/categoria/evento, que podem mover a linha
  if (m.valor) passos.push(function () { return api('mudarValor', { destino: i.destino, ano: ano, mes: mes, linha: i.linha, valor: numBR(e.valor) }).then(function () { if (esp.valor != null) esp.valor = numBR(e.valor); }); });
  if (m.cat && i.chaveDet) passos.push(function () { return api('salvarItem', { chaveDet: i.chaveDet, origem: 'escolha' }); });
  if (m.item) passos.push(function () { return api('salvarItem', { chaveDet: i.chaveDet, item: e.item.trim() }); });
  if (i.destino === 'XP' && e.alcance === 'uma' && (m.nome || m.pes || (m.cat && !xpPess)))
    passos.push(function () { return api('separarCompraXP', { ano: ano, linha: i.linha }).then(function (r) { chave = r.chave; if (r.estab) esp.desc = r.estab; }); });
  var loja = e.alcance === 'todas' && i.destino !== 'XP';
  if (loja) {   // Nubank e planilha da Thuany: a loja inteira de uma vez
    var dl = { destino: i.destino, ano: ano, linha: i.linha };
    if (m.nome) dl.nome = e.nome.trim();
    if (i.destino === 'THUANY') { if (m.pes) dl.pessoa = e.pessoa; if (m.cat || m.pes) { if (qc === 'Família') dl.categoria = e.cat; else if (qc) dl.catPessoal = e.cat; } }
    else if (m.cat && !m.pes) dl.categoria = e.cat;
    if (dl.nome || dl.pessoa || dl.categoria || dl.catPessoal != null) passos.push(function () { return api('editarLoja', dl).then(function (r) { if (dl.nome) esp.desc = dl.nome; return r; }); });
    if (i.destino === 'THUANY') { if (m.ev) passos.push(function () { return api('definirEvento', { destino: 'THUANY', ano: ano, linha: i.linha, evento: e.ev, macro: e.ev ? e.ma : '' }); }); return passos; }
    m = Object.assign({}, m, { nome: false, cat: m.pes && m.cat });   // Nubank: de quem é muda só nesta compra (abaixo)
  }
  if (m.nome) passos.push(function () { var d = { destino: i.destino, ano: ano, linha: i.linha, chave: chave }; if (i.destino === 'XP') d.nome = e.nome.trim(); else d.descricao = e.nome.trim(); return api('editarLancamento', d).then(function (r) { if (i.destino !== 'XP') esp.desc = (r && r.descricao) || e.nome.trim(); return r; }); });
  if (xpPess) {   // gasto pessoal na XP: PESSOAL THUANY na planilha + categoria pessoal guardada à parte
    if (m.pes) passos.push(function () { return api('redefinir', { destino: 'XP', ano: ano, linha: i.linha, pessoa: e.pessoa, categoria: '', evento: temEventos() ? e.ev : null, macro: temEventos() ? (e.ev ? e.ma : '') : null, origem: i.origem || '' }); });
    else if (m.ev) passos.push(function () { return api('definirEvento', { destino: 'XP', ano: ano, linha: i.linha, evento: e.ev, macro: e.ev ? e.ma : '' }); });
    if (m.cat || (m.pes && e.cat)) passos.push(function () { return e.alcance === 'todas' ? api('editarLoja', { destino: 'XP', ano: ano, linha: i.linha, catPessoal: e.cat })
      : api('editarLancamento', { destino: 'XP', ano: ano, linha: i.linha, catPessoal: e.cat }); });
    return passos;
  }
  if (i.destino === 'THUANY') {
    if (m.pes || m.cat) passos.push(function () { var d = { destino: 'THUANY', ano: ano, linha: i.linha, chave: chave }; if (m.pes) d.pessoa = e.pessoa;
      if (qc === 'Família') d.categoria = e.cat; else if (qc) d.catPessoal = e.cat; return api('editarLancamento', d); });
    if (m.ev) passos.push(function () { return api('definirEvento', { destino: 'THUANY', ano: ano, linha: i.linha, evento: e.ev, macro: e.ev ? e.ma : '' }); });
  } else if (m.pes || m.cat) {
    passos.push(function () { return api('redefinir', { destino: i.destino, ano: ano, linha: i.linha, pessoa: e.pessoa, categoria: qc ? e.cat : '', evento: temEventos() ? e.ev : null, macro: temEventos() ? (e.ev ? e.ma : '') : null, origem: i.origem || '' }); });
  } else if (m.ev) passos.push(function () { return api('definirEvento', { destino: i.destino, ano: ano, linha: i.linha, evento: e.ev, macro: e.ev ? e.ma : '' }); });
  return passos;
}
/** Grava as mudanças guardadas, uma depois da outra. aoAndar(feitos) a cada uma; resolve com { feitos, falhas }. */
function executarPendentes(lista, aoAndar) {
  // linhas que podem mudar de lugar (de quem é na aba Pessoal / ANO) vão por último, de baixo para cima, para não deslocar as outras
  lista.sort(function (a, b) { var ma = mudancasEd(Object.assign({}, a.e, { i: a.i })).pes, mb = mudancasEd(Object.assign({}, b.e, { i: b.i })).pes;
    return (ma - mb) || (ma && mb ? b.i.linha - a.i.linha : 0); });
  var feitos = 0, falhas = [], p = Promise.resolve();
  lista.forEach(function (x) {
    p = p.then(function () {
      var q = Promise.resolve(); passosDe(x).forEach(function (f) { q = q.then(f); });
      return q.then(function () { feitos++; S.pendentes = S.pendentes.filter(function (y) { return y.k !== x.k; }); guardarPendentes(); if (aoAndar) aoAndar(feitos); },
        function (err) { falhas.push(semParcelaUnica(x.i.descricao) + ': ' + ((err && err.message) || err)); });
    });
  });
  return p.then(function () { return { feitos: feitos, falhas: falhas }; });
}
function salvarPendentes() {
  var lista = (S.pendentes || []).slice(); if (!lista.length || S.salvandoPend) return;
  S.salvandoPend = { feito: 0, total: lista.length };
  var p = executarPendentes(lista, function (n) { S.salvandoPend.feito = n; atualizarBarraPend(); });
  render();
  p.then(function (r) {
    S.salvandoPend = null; S.lanc = null; S.evDet = null; S.anual = null; limparCachePainel();
    S.voltarRolagem = window.scrollY;   // depois de recarregar a lista, volta para onde estava
    if (r.falhas.length) S.erro = 'Não deu para salvar: ' + r.falhas.join(' · ') + '. Essas continuam guardadas.';
    else toast(plural(r.feitos, 'mudança salva', 'mudanças salvas') + '.');
    if (S.aba === 'painel' && S.painel) return trocarMesPainel(S.painel.ref.ano, S.painel.ref.mes);
    if (S.rev && S.aba === 'revisao') return abrirRevisao(true);
    render();
  }, function () { S.salvandoPend = null; render(); });
}
/** Barra fixa com as mudanças guardadas: Salvar tudo / Descartar. */
function atualizarBarraPend() { var b = document.querySelector('.barra-pend'); if (b) b.outerHTML = barraPendentes(); }
function barraPendentes() {
  var sp = S.salvandoPend;
  if (S.aba === 'radar') return '';   // no Radar a barra é uma só (radarBarra)
  if (sp) return '<div class="barra-pend salvando"><span><b>Salvando ' + Math.min(sp.feito + 1, sp.total) + ' de ' + sp.total + '…</b></span><span class="barra-prog"><i style="width:' + Math.round(sp.feito / sp.total * 100) + '%"></i></span></div>';
  var n = (S.pendentes || []).length; if (!n) return '';
  return '<div class="barra-pend"><span><b>' + plural(n, 'mudança guardada', 'mudanças guardadas') + '</b></span>' +
    '<button class="botao sec peq" data-a="descartarPendentes">Descartar</button><button class="botao peq" data-a="salvarPendentes">Salvar tudo</button></div>';
}
/** Opções de categoria de quem é o gasto: família, pessoais da Thuany ou pessoais do Trindade. */
function opcoesCatDe(quem, sel) {
  if (quem === 'Família') return opcoesCategorias(sel, '(sem categoria)');
  var l = quem === 'Thuany' ? listaCatThu() : catsPessoais(); if (sel && l.indexOf(sel) < 0 && !/^Pago pela|^Cartão XP|^Pessoais no/.test(sel)) l = [sel].concat(l);
  return '<option value="">(sem categoria)</option>' + l.map(function (c) { return '<option value="' + esc(c) + '"' + (c === sel ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('');
}
function salvarEdicao(campo) {
  var i = S.lanc.itens.filter(function (x) { return x.id === S.lancAberto; })[0];
  var d = { destino: i.destino, ano: S.ref.ano, linha: i.linha, chave: i.chave };
  if (campo === 'item') {
    var novo = document.getElementById('f-val').value.trim(); fecharFolha();
    return comCarga('Salvando…', api('salvarItem', { chaveDet: i.chaveDet, item: novo })).then(function () { toast(novo ? 'Item salvo: ' + novo : 'Item apagado.'); S.lanc = null; limparCachePainel(); render(); }, function () { });
  }
  if (campo === 'categoria') { if (i.destino === 'THUANY' && i.pessoa !== 'Família') d.catPessoal = document.getElementById('f-val').value; else d.categoria = document.getElementById('f-val').value; }
  if (campo === 'evento') d.evento = document.getElementById('f-val').value;
  if (campo === 'nome') { if (i.destino === 'XP') d.nome = document.getElementById('f-val').value; else d.descricao = document.getElementById('f-val').value; }
  if (campo === 'pessoa') { var a = document.querySelector('#f-pessoa .ativo'), fc = document.getElementById('f-cat'); d.pessoa = a ? a.getAttribute('data-v') : i.pessoa; S.edPessoa = null;
    if (d.pessoa === 'Família') d.categoria = fc ? fc.value : ''; else if (fc && (d.pessoa === 'Thuany' || d.pessoa === 'Trindade')) d.catPessoal = fc.value; }
  fecharFolha();
  comCarga('Salvando…', api('editarLancamento', d)).then(function (r) { toast('Salvo · ' + r.alcance); S.lanc = null; render(); });
}

// ------------------------------------------------------------------ enviar

function telaEnviar() {
  var r = S.envioRef || S.ref, e = S.envio, debMes = somarMes(r, -1);
  var h = topo('Lançar', nomeMes(r), seletorMes('mesEnvio', r, [S.proximo]));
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
      var temLanc = !!(lanc[fonte] && lanc[fonte].n);
      if (!lido && temLanc && st.fase === 'concluido') hBox += '<small class="suave sem-leitura">A leitura do arquivo não ficou guardada; os lançamentos estão em "Mudar lançamentos". Para ver a leitura, envie o arquivo de novo.</small>';
      hBox += '<span class="acoes-envio">' +
        (st.fase === 'revisar' && lido ? '<button class="botao peq" data-a="abrirRevisao">Revisar' + (st.faltam ? ' estes ' + st.faltam : '') + '</button>' : '') +
        (st.fase !== 'revisar' && lido ? '<button class="botao sec peq" data-a="verLeitura" data-v="' + fonte + '">Ver leitura</button>' : '') +
        (temLanc ? '<button class="botao sec peq" data-a="mudarLancados" data-v="' + fonte + '">Mudar lançamentos ›</button>' : '') +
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
  var la = (S.rascSit && S.rascSit.lancadosApp) || {};
  if ('LUZ' in la && !la.LUZ) partes.push('falta o valor da luz');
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
    lancarRev(false);   // o botão já diz o que faz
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
/** "hoje às 15h", "amanhã às 06h", "sex 08/12 às 09h" (a hora é aproximada: a tarefa do Google não tem horário exato). */
function quandoProximo(iso) {
  var d = new Date(iso); if (isNaN(d)) return '';
  var h = String(d.getHours()).padStart(2, '0') + 'h', hoje = new Date(), am = new Date(); am.setDate(am.getDate() + 1);
  var mesmo = function (a, b) { return a.toDateString() === b.toDateString(); };
  return (mesmo(d, hoje) ? 'hoje' : mesmo(d, am) ? 'amanhã' : ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][d.getDay()] + ' ' + String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0')) + ' por volta das ' + h;
}
function quandoCurto(iso) {
  if (!iso) return ''; var d = new Date(iso); if (isNaN(d)) return String(iso);
  return 'em ' + String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + ' às ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}

function iconeArquivo(tipo) {   // documento (CSV/PDF) ou foto (prints), como no layout aprovado
  if (tipo === 'casa') return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/></svg>';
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
var AVISO_DENOVO = 'Este arquivo já foi enviado neste mês. Enviar de novo substitui só a leitura desse arquivo: as escolhas dos itens que continuarem iguais são mantidas e o que já foi lançado continua nas planilhas. Continuar?';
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
        if (i.decisao == null) i.decisao = (i.duplicado || i.situacao === 'prevista' || (i.alertaParcela && i.alertaParcela.tipo === 'repetida')) ? 'remover' : 'lancar';
        if (i.lancado) { rev.lancados.push(i); return false; }
        return true;
      });
    };
    if (rev.xp) rev.xp.itens = separar(rev.xp.itens);
    [rev.thuany, rev.nu].forEach(function (f) { if (f) f.itens.forEach(function (i) { if (!i.sug0) i.sug0 = { pessoa: i.pessoa || '', categoria: i.categoria || '' }; }); });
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
  if (i.item !== undefined) d.item = i.item;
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
  if (L.XP && filtroRev().XP) h += tabela('XP', 'Fatura XP · ' + esc(L.XP.arquivo || ''), 'lido ' + esc(quandoCurto(L.XP.quando)),
    L.XP.linhas.map(function (l) { var pag = !(l.valor > 0) && /pagamento/i.test(l.estabelecimento); return { data: l.data, desc: l.estabelecimento, parcela: l.parcela === '-' ? '' : l.parcela, valor: l.valor, fora: pag || !l.valor, motivo: l.valor > 0 ? '' : pag ? 'pagamento' : 'estorno · entra negativo' }; }));
  if (L.SAN && filtroRev().SAN) h += tabela('SAN', 'Fatura Santander · ' + esc(L.SAN.arquivo || ''), 'lido ' + esc(quandoCurto(L.SAN.quando)) + (L.SAN.conferencia ? ' · ' + (L.SAN.conferencia.ok ? '✓ soma ' + num(L.SAN.conferencia.somaLida, 2) + ' = total da fatura' : '⚠ soma ' + num(L.SAN.conferencia.somaLida, 2) + ' ≠ fatura ' + num(L.SAN.conferencia.totalDaFatura, 2)) : ''),
    (L.SAN.tabela || []).map(function (l) { var pag = l.secao === 'PAGAMENTOS_E_CREDITOS'; return { data: l.data, desc: (l.cartao ? '[' + l.cartao + '] ' : '') + l.descricao, parcela: l.parcela, valor: l.valor, fora: pag, motivo: pag ? 'pagamento/crédito' : '' }; }));
  if (L.DEB && filtroRev().DEB) h += tabela('DEB', 'Extrato · ' + esc(L.DEB.arquivo || ''), 'lido ' + esc(quandoCurto(L.DEB.quando)),
    (L.DEB.tabela || []).map(function (l) { return { data: l.data, desc: l.tipo + (l.descricao ? ' · ' + l.descricao : '') + ' (print ' + l.imagem + ')', parcela: '', valor: l.valor,
      fora: l.entrada || !!l.emenda || !!l.motivo, emenda: !!l.emenda, motivo: l.emenda ? 'repete o fim do print ' + l.emenda + ' (emenda)' : (l.motivo || (l.entrada ? 'entrada' : '')) }; }));
  if (L.NU && filtroRev().NU) h += tabela('NU', 'Fatura Nubank · ' + esc(L.NU.arquivo || ''), 'lido ' + esc(quandoCurto(L.NU.quando)),
    L.NU.linhas.map(function (l) { return { data: l.data, desc: l.descricao, parcela: l.parcela === '-' ? '' : l.parcela, valor: l.valor, fora: !(l.valor > 0), motivo: l.valor > 0 ? '' : 'pagamento/estorno' }; }));
  return h + '</div>';
}

// ------------------------------------------------------------------ revisão

/** "dd/mm/aaaa" → número aaaammdd (para ordenar e filtrar por período); sem data → 0 */
function chaveData(d) { var m = String(d || '').match(/(\d{2})\/(\d{2})\/(\d{4})/); return m ? +(m[3] + m[2] + m[1]) : 0; }
var DIA_SEM = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
function rotuloDia(k) { if (!k) return 'Sem data'; var a = Math.floor(k / 10000), m = Math.floor(k / 100) % 100, d = k % 100; return DIA_SEM[new Date(a, m - 1, d).getDay()] + ', ' + String(d).padStart(2, '0') + '/' + String(m).padStart(2, '0'); }
/**
 * "Já gravados pelo app": cada item com a data, agrupado por dia (mais novo primeiro), com busca pelo nome,
 * filtro de período e "Selecionar" para redefinir vários de uma vez (salva e recarrega uma vez só, no fim).
 */
function cartaoLancadosRev() {
  var r = S.rev; if (!r.lancados || !r.lancados.length) return '';
  var F = filtroRev(), sel = r.selLanc, de = r.deLanc ? +r.deLanc.replace(/-/g, '') : 0, ate = r.ateLanc ? +r.ateLanc.replace(/-/g, '') : 0;
  var lista = r.lancados.map(function (i, k) { return { i: i, k: k, d: chaveData(i.data) }; }).filter(function (x) {
    return F[fonteDaChave(x.i)] !== false && (!de || (x.d && x.d >= de)) && (!ate || (x.d && x.d <= ate));
  }).sort(function (a, b) { return b.d - a.d || a.k - b.k; });
  var h = '<div class="card" style="gap:0"><button class="item clicavel" style="background:none;border:0;width:100%;text-align:left;padding:0" data-a="mostrarLancados"><div class="meio"><b>' +
    (r.mostrarLancados ? '▾ ' : '▸ ') + '✓ ' + r.lancados.length + (r.lancados.length > 1 ? ' itens deste mês já gravados pelo app' : ' item deste mês já gravado pelo app') + '</b><small>' + esc(ondeForam(r.lancados)) + ' · toque para ver e redefinir</small></div><span class="valor">' + brl(soma(r.lancados)) + '</span></button>';
  if (!r.mostrarLancados) return h + '</div>';
  h += '<div class="lanc-ctl"><input type="search" data-d="buscaLanc" placeholder="Buscar pelo nome" value="' + esc(r.buscaLanc || '') + '" aria-label="Buscar nos já gravados">' +
    '<div class="lanc-per"><label>de<input type="date" data-c="deLanc" value="' + esc(r.deLanc || '') + '"></label><label>até<input type="date" data-c="ateLanc" value="' + esc(r.ateLanc || '') + '"></label>' +
    (de || ate ? '<button class="chip peq-chip" data-a="limparPeriodo">limpar</button>' : '') + '</div>' +
    '<div class="lanc-sel">' + (sel ? '<span>' + Object.keys(sel).length + ' selecionados</span><button class="chip peq-chip" data-a="selTodosLanc">marcar os ' + lista.length + ' visíveis</button><button class="chip peq-chip" data-a="selLanc">cancelar</button>'
      : '<span class="suave">' + lista.length + (lista.length === 1 ? ' item' : ' itens') + (de || ate ? ' no período' : '') + '</span><button class="chip peq-chip" data-a="selLanc">Selecionar vários</button>') + '</div></div>';
  var dia = null, q = norm(r.buscaLanc || '');
  lista.forEach(function (x) {
    var i = x.i, nome = i.nome || i.estabelecimento || i.descricao || '';
    if (x.d !== dia) { dia = x.d; h += '<div class="dia-lanc" data-dia="' + x.d + '">' + rotuloDia(x.d) + '</div>'; }
    var esc0 = q && norm(nome).indexOf(q) < 0;
    h += '<div class="item lr' + (sel && sel[x.k] ? ' marcado' : '') + '" data-busca="' + esc(norm(nome)) + '" data-dia-de="' + x.d + '"' + (esc0 ? ' hidden' : '') + '>' +
      (sel ? '<input type="checkbox" class="ck-lanc" data-c="marcarLanc" data-v="' + x.k + '"' + (sel[x.k] ? ' checked' : '') + ' aria-label="Selecionar ' + esc(nome) + '">' : '') +
      selo(i.origem || 'XP') + '<div class="meio"><b>' + esc(nome) + '</b><small>' + esc(pessoaDoItem(i)) + (i.categoria ? ' · ' + esc(rotuloCat(i.categoria)) : '') +
      (i.evento ? ' · <span class="tag-evento">' + esc(i.evento) + '</span>' : '') + '</small></div><span class="valor">' + brl(i.valor) + '</span>' +
      (sel ? '' : '<button class="chip peq-chip" data-a="editarLancado" data-v="' + x.k + '">✎ Editar</button>') + '</div>';
  });
  if (!lista.length) h += '<span class="suave" style="font-size:13px;padding:8px 0">Nada neste período.</span>';
  return h + '</div>';
}
/** Fontes presentes nesta revisão, na ordem dos selos. */
function fontesRev() {
  var r = S.rev, th = r.thuany, L = r.leitura || {}, out = [];
  if (r.xp || L.XP) out.push('XP');
  if (L.SAN || (th && th.itens.some(function (i) { return i.origem === 'SAN'; }))) out.push('SAN');
  if (L.DEB || (th && th.itens.some(function (i) { return i.origem === 'DEB'; }))) out.push('DEB');
  if (r.nu || L.NU) out.push('NU');
  (r.lancados || []).forEach(function (i) { var f = fonteDaChave(i); if (out.indexOf(f) < 0) out.push(f); });
  return ['XP', 'SAN', 'DEB', 'NU'].filter(function (f) { return out.indexOf(f) >= 0; });
}
/** Quais fontes estão ligadas no filtro do topo (todas, se você não mexeu). */
function filtroRev() {
  var f = S.rev.filtro, o = {};
  ['XP', 'SAN', 'DEB', 'NU'].forEach(function (k) { o[k] = !f || !!f[k]; });
  return o;
}
var COR_FONTE = { XP: ['#FBC105', '#000'], SAN: ['#B90020', '#fff'], DEB: ['#E8590C', '#fff'], NU: ['#693BAA', '#fff'] };
var NOME_FONTE = { XP: 'XP', SAN: 'Santander', DEB: 'Débitos', NU: 'Nubank' };
function contagemFonte(f) {
  var r = S.rev, n = 0;
  if (f === 'XP' && r.xp) n = r.xp.itens.length;
  if ((f === 'SAN' || f === 'DEB') && r.thuany) n = r.thuany.itens.filter(function (i) { return i.origem === f; }).length;
  if (f === 'NU' && r.nu) n = r.nu.itens.length;
  return n + (r.lancados || []).filter(function (i) { return fonteDaChave(i) === f; }).length;
}
/** Ícones no topo da revisão: toque liga/desliga cada fonte; as desligadas ficam menores e apagadas. */
function filtroFontesRev() {
  var fs = fontesRev(); if (fs.length < 2) return '';
  var F = filtroRev(), on = fs.filter(function (f) { return F[f]; });
  return '<div class="filtro-fontes" role="group" aria-label="Fontes mostradas">' + fs.map(function (f) {
    return '<button class="ff' + (F[f] ? '' : ' off') + '" style="background:' + COR_FONTE[f][0] + ';color:' + COR_FONTE[f][1] + '" data-a="filtroFonte" data-v="' + f + '" aria-pressed="' + F[f] + '">' +
      (f === 'DEB' ? 'DÉB' : f) + ' <small>' + contagemFonte(f) + '</small></button>';
  }).join('') + (on.length < fs.length ? '<button class="ff-todos" data-a="filtroFonte" data-v="">Todos</button>' : '') +
    '<span class="ff-leg">' + (on.length === fs.length ? 'Mostrando todas as fontes · toque para escolher' : on.length ? 'Mostrando ' + on.map(function (f) { return NOME_FONTE[f]; }).join(' e ') : 'Nenhuma fonte escolhida') + '</span></div>';
}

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
  var h = topo(r.soLeitura ? 'Leitura' : 'Revisão', nomeMes(r), '<button class="chip" data-a="sairRevisao">‹ Voltar</button>');
  if (S.ocupado) return h + caixaCarga();
  if (S.resultado) return h + telaResultado();
  if (r.soLeitura) {   // "Ver leitura": só o que foi lido, como está no arquivo; mudar o que foi lançado é em Lançamentos
    var fs = Object.keys(r.filtro || {}).filter(function (k) { return r.filtro[k]; });
    return h + caixaErro() + filtroFontesRev() + resultadoLeitura() +
      '<div class="card" style="gap:8px"><span class="suave" style="font-size:13px;line-height:1.45">Aqui é só para conferir o arquivo. Para mudar categoria, nome ou de quem é de algo já lançado, use Lançamentos.</span>' +
      '<div class="chips"><button class="botao sec peq" data-a="mudarLancados" data-v="' + esc(fs[0] || 'XP') + '">Mudar lançamentos ›</button><button class="botao sec peq" data-a="revCompleta">Revisão completa</button></div></div>';
  }
  h += caixaErro() + seloRascunho() + filtroFontesRev() + resultadoLeitura();
  h += cartaoLancadosRev();
  var F = filtroRev(), xp = F.XP ? r.xp : null, th = (F.SAN || F.DEB) ? r.thuany : null, nuR = F.NU ? r.nu : null;
  var nSan = th ? th.itens.filter(function (i) { return i.origem === 'SAN' && i.situacao !== 'prevista'; }).length : 0,
    nDeb = th ? th.itens.filter(function (i) { return i.origem === 'DEB'; }).length : 0;
  var ignDeb = th ? th.ignorados.filter(function (i) { return !/anuidade|pagamento|tarifa/.test(i.motivo); }).length : 0;
  var tiles = [];   // só as fontes lidas neste mês
  if (xp) tiles.push('<div><b>' + xp.itens.length + '</b><small>XP · ' + xp.itens.filter(function (i) { return i.conhecido && !i.duplicado; }).length + ' prontos</small></div>');
  if (th && F.SAN && th.itens.some(function (i) { return i.origem === 'SAN'; })) tiles.push('<div><b>' + nSan + '</b><small>Santander · ' + th.itens.filter(function (i) { return i.origem === 'SAN' && i.grupo; }).length + ' grupo(s)</small></div>');
  if (th && F.DEB && th.itens.some(function (i) { return i.origem === 'DEB'; })) tiles.push('<div><b>' + nDeb + '</b><small>Débito/Pix · ' + ignDeb + ' ignorados</small></div>');
  if (nuR) tiles.push('<div><b>' + nuR.itens.length + '</b><small>Nubank · ' + nuR.itens.filter(function (i) { return i.categoria && !nuPendente(i); }).length + ' prontos</small></div>');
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
  if (xp && xp.faturaRepetida && !r.okRepetida) h += '<div class="alerta-parc grave"><b>Esta fatura parece já lançada em ' + esc(xp.faturaRepetida.mes) + '</b><span>' + xp.faturaRepetida.iguais + ' de ' + xp.faturaRepetida.total +
    ' compras estão iguais (data, loja, valor e parcela) às de ' + esc(xp.faturaRepetida.mes) + '. Confira se o arquivo é o da fatura que vence em ' + MESES[r.mes - 1].toLowerCase() + '.</span>' +
    '<button class="chip peq-chip" data-a="okRepetida">É a fatura certa, liberar o lançamento</button></div>';
  if (th && th.repetidosEntrePrints) h += '<div class="suave" style="font-size:12px">' + th.repetidosEntrePrints + (th.repetidosEntrePrints > 1 ? ' movimentos apareciam em dois prints e foram contados uma vez.' : ' movimento aparecia em dois prints e foi contado uma vez.') + '</div>';

  // duplicados (e "possível igual": mesmo valor, outro nome) — sempre dizendo com qual linha
  var dups = [];
  if (xp) xp.itens.forEach(function (i, k) { if (i.duplicado) dups.push(['xp', k, i, i.estabelecimento, i.duplicado, false]); });
  if (th) th.itens.forEach(function (i, k) { if (i.duplicado) dups.push(['th', k, i, i.nome || i.descricao, i.duplicado, false]); else if (i.parecido) dups.push(['th', k, i, i.nome || i.descricao, i.parecido, true]); });
  if (nuR) nuR.itens.forEach(function (i, k) { if (i.duplicado) dups.push(['nu', k, i, i.descricao, i.duplicado, false]); });
  if (dups.length) h += '<div class="card">' + cab('Possíveis duplicados', 'o app achou uma linha igual na planilha · você decide', true) + dups.map(function (d) {
    var i = d[2], parecido = d[5];
    return '<div class="rev-item dup"><div class="lin1">' + selo(d[0] === 'xp' ? 'XP' : d[0] === 'nu' ? 'NU' : i.origem) + '<div class="meio" style="flex:1;min-width:0"><b>' + esc(d[3]) + '</b><div class="info">' + esc(String(i.data || '').slice(0, 10)) + (i.parcela && i.parcela !== '-' ? ' · ' + esc(i.parcela) : '') +
      (parecido ? ' · <b>mesmo valor, nome diferente</b>' : '') + '</div></div><span class="valor">' + brl(i.valor) + '</span></div>' + textoIgual(d[4], d[0], r.mes) +
      '<div class="chips peq"><button class="chip ' + (i.decisao === 'remover' ? 'ativo' : '') + '" data-a="decisao" data-v="' + d[0] + ':' + d[1] + ':remover">' + (parecido ? 'Não lançar (é a mesma)' : 'Não lançar') + '</button>' +
      '<button class="chip ' + (i.decisao === 'lancar' ? 'ativo' : '') + '" data-a="decisao" data-v="' + d[0] + ':' + d[1] + ':lancar">' + (parecido ? 'Lançar (é outra compra)' : 'Lançar mesmo assim') + '</button></div></div>';
  }).join('') + '</div>';

  // XP
  if (xp) {
    var conferir = xp.itens.map(function (i, k) { return [i, k]; }).filter(function (x) { return x[0].alertaParcela || x[0].estorno; });
    if (conferir.length) h += '<div class="card">' + cab('Conferir antes de lançar · XP', 'parcelas fora da sequência e estornos', true) + conferir.map(function (x) {
      var i = x[0], k = x[1], ap = i.alertaParcela, grave = ap && ap.tipo === 'repetida';
      return '<div class="rev-item' + (xpPendente(i) ? ' pendente' : '') + '"><div class="lin1">' + selo('XP') + '<div class="meio" style="flex:1;min-width:0"><b>' + esc(i.nome || i.estabelecimento) + '</b><div class="info">' + esc(String(i.data).slice(0, 5)) +
        (i.parcela !== '-' ? ' · parcela ' + esc(i.parcela) : '') + '</div></div><span class="valor"' + (i.estorno ? ' style="color:#0F6E56"' : '') + '>' + brl(i.valor) + '</span></div>' +
        (ap ? '<div class="tag-alerta' + (grave ? ' grave' : '') + '">' + esc(ap.texto) + '</div>' : '') +
        (i.estorno ? '<div class="tag-alerta estorno">Estorno' + (i.estornoDe ? ' de ' + esc(nomeBonito(i.estornoDe.nome)) + ' (' + esc(i.estornoDe.mes) + ', ' + brl(i.estornoDe.valor) + ')' : '') + ': entra negativo e abate o gasto da categoria</div>' +
          '<select data-c="revXP" data-v="' + k + ':categoria" aria-label="Categoria">' + opcoesCategorias(i.categoria, 'Escolher categoria') + '</select>' : '') +
        campoItem('xp', k, i) +
        '<div class="chips peq"><button class="chip ' + (i.decisao === 'lancar' ? 'ativo' : '') + '" data-a="decisao" data-v="xp:' + k + ':lancar">' + (i.estorno ? 'Lançar o estorno' : grave ? 'Lançar mesmo assim' : 'Lançar') + '</button>' +
        '<button class="chip ' + (i.decisao === 'remover' ? 'ativo' : '') + '" data-a="decisao" data-v="xp:' + k + ':remover">Não lançar</button></div></div>';
    }).join('') + '</div>';
    var novos = xp.itens.map(function (i, k) { return [i, k]; }).filter(function (x) { return !x[0].estorno && !x[0].alertaParcela && (!x[0].conhecido || !x[0].categoria) && (!x[0].duplicado || x[0].decisao === 'lancar'); });
    var prontos = xp.itens.filter(function (i) { return !i.estorno && !i.alertaParcela && i.conhecido && i.categoria && (!i.duplicado || i.decisao === 'lancar'); });
    if (novos.length) h += '<div class="card">' + cab('Estabelecimentos novos · XP', novos.length + ' de ' + xp.itens.length + ' · confira a sugestão', true) + novos.map(function (x) {
      var i = x[0], k = x[1];
      return '<div class="rev-item' + (xpPendente(i) ? ' pendente' : '') + '"><div class="lin1">' + selo('XP') + '<div class="meio" style="flex:1;min-width:0"><b>' + esc(i.estabelecimento) + '</b><div class="info">' + esc(String(i.data).slice(0, 5)) +
        (i.grupo ? ' · ' + i.grupo.itens.length + ' compras agrupadas' : '') + (i.parcela !== '-' ? ' · parcela ' + esc(i.parcela) : '') + (i.sugestaoDe ? ' · ' + esc(i.sugestaoDe) : '') + '</div></div><span class="valor">' + brl(i.valor) + '</span></div>' +
        '<div class="duas"><input data-c="revXP" data-v="' + k + ':nome" value="' + esc(i.nome) + '" placeholder="' + esc(i.estabelecimento) + '" aria-label="Nome amigável (vazio = nome da fatura)">' +
        '<select data-c="revXP" data-v="' + k + ':categoria" aria-label="Categoria">' + opcoesCategorias(i.categoria, 'Escolher categoria') + '</select></div>' + campoItem('xp', k, i) + caixasEvento('xp', k, i) + '</div>';
    }).join('') + '</div>';
    h += '<div class="card" style="gap:0">' + '<button class="item clicavel" style="background:none;border:0;width:100%;text-align:left;padding:0" data-a="mostrarProntos"><div class="meio"><b>' + (r.mostrarProntos ? '▾ ' : '▸ ') + prontos.length + ' itens da XP já conhecidos</b><small>nome e categoria vêm do dicionário (Val_Unicos)</small></div><span class="valor">' + brl(soma(prontos)) + '</span></button>' +
      (r.mostrarProntos ? prontos.map(function (i) { return '<div class="item">' + selo('XP') + '<div class="meio"><b>' + esc(i.nome || i.estabelecimento) + '</b><small>' + esc(String(i.data).slice(0, 5)) + ' · ' + esc(rotuloCat(i.categoria)) + (i.parcela !== '-' ? ' · ' + esc(i.parcela) : '') + (i.grupo ? ' · ' + i.grupo.itens.length + ' compras' : '') + tagEvento(i) + '</small></div><span class="valor">' + brl(i.valor) + '</span>' +
        (((S.config && S.config.eventos) || []).length ? '<button class="chip peq-chip" data-a="eventoRev" data-v="xp:' + xp.itens.indexOf(i) + '">Evento</button>' : '') + '</div>' + (i.grupo ? '' : '<div class="item-pronto">' + campoItem('xp', xp.itens.indexOf(i), i) + '</div>'); }).join('') : '') + '</div>';
  }

  // Thuany
  if (th) {
    var comIndice = th.itens.map(function (i, k) { return [i, k]; });
    // 1. compras novas (à vista ou 1ª parcela) — as únicas que pedem decisão
    ['SAN', 'DEB'].filter(function (o) { return F[o]; }).forEach(function (o) {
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
    if (th.ignorados.length) h += '<div class="suave" style="font-size:12px;line-height:1.5"><b>Ignorados automaticamente:</b> ' + th.ignorados.map(function (i) { var d = String(i.descricao || ''), mo = String(i.motivo || ''); return esc(d) + ' ' + v(brl(Math.abs(i.valor))) + (d.toLowerCase().indexOf(mo.toLowerCase()) >= 0 ? '' : ' (' + esc(mo) + ')'); }).join(' · ') + '</div>';
  }
  // Nubank (Trindade)
  if (nuR) {
    var nuIdx = nuR.itens.map(function (i, k) { return [i, k]; }).filter(function (x) { return !x[0].duplicado || x[0].decisao === 'lancar'; });
    var conferir = nuIdx.filter(function (x) { var i = x[0]; return nuPendente(i) || !i.sugestaoDe || i.sugestaoDe === 'sugestão da IA' || i.pessoa !== 'Trindade' || x[0].mexido; });
    var reconhecidos = nuIdx.filter(function (x) { return conferir.indexOf(x) < 0; });
    if (conferir.length) h += '<div class="card">' + cab('Nubank · Trindade · para conferir', 'de quem é · categoria pessoal', true) + conferir.map(function (x) { return revNu(x[0], x[1]); }).join('') + '</div>';
    if (reconhecidos.length) h += '<div class="card" style="gap:0"><button class="item clicavel" style="background:none;border:0;width:100%;text-align:left;padding:0" data-a="mostrarNuProntos"><div class="meio"><b>' +
      (r.mostrarNuProntos ? '▾ ' : '▸ ') + reconhecidos.length + ' itens do Nubank já reconhecidos</b><small>pela última vez, palavra-chave ou taxa · toque para conferir</small></div><span class="valor">' + brl(soma(reconhecidos.map(function (x) { return x[0]; }))) + '</span></button>' +
      (r.mostrarNuProntos ? reconhecidos.map(function (x) { return revNu(x[0], x[1]); }).join('') : '') + '</div>';
    if (nuR.ignorados.length) h += '<div class="suave" style="font-size:12px">Nubank ignorados: ' + nuR.ignorados.map(function (i) { var d = String(i.descricao || ''), mo = String(i.motivo || ''); return esc(d) + ' ' + v(brl(Math.abs(i.valor))) + (d.toLowerCase().indexOf(mo.toLowerCase()) >= 0 ? '' : ' (' + esc(mo) + ')'); }).join(' · ') + '</div>';
  }
  if (xp && xp.ignorados.length) h += '<div class="suave" style="font-size:12px">XP ignorados: ' + xp.ignorados.map(function (i) { return esc(i.descricao) + ' ' + v(brl(i.valor)) + ' (' + esc(i.motivo) + ')'; }).join(' · ') + '</div>';

  var pend = pendenciasRev(), prontos = aLancar() - pend;
  var nSel = r.selLanc ? Object.keys(r.selLanc).length : 0;
  if (nSel) h += '<div class="barra-fixa dupla"><button class="botao" data-a="redefVarios">Redefinir ' + nSel + (nSel > 1 ? ' selecionados' : ' selecionado') + '</button><button class="botao sec" style="padding-left:18px;padding-right:18px" data-a="selLanc">Cancelar</button></div>';
  else h += '<div class="barra-fixa' + (prontos > 0 && pend ? ' dupla' : '') + '">' + (prontos > 0 ? '<button class="botao" data-a="lancarRev">Lançar ' + prontos + (prontos > 1 ? ' prontos' : ' pronto') + (pend ? '' : ' nas planilhas') + '</button>' : '') +
    (pend ? '<button class="botao pend" data-a="irPendente">' + (prontos > 0 ? 'Faltam ' + pend + ' ›' : 'Falta escolher ' + pend + (pend > 1 ? ' itens' : ' item') + ' · mostrar') + '</button>' : '') +
    (!prontos && !pend ? '<button class="botao" data-a="concluirRev">Concluir o mês</button>' : '') + '</div>' +
    '<div style="text-align:center;margin-top:8px"><a href="#" data-a="descartarRasc" style="font-size:12px;color:var(--alta,#C0392B)">Descartar rascunho e leituras deste mês</a></div>';
  return h;
}
var PESSOA_PLANILHA = { 'Trindade': 'Família', 'Meu': 'Thuany', 'Mãe': 'Mãe Thuany', 'Só Trindade': 'Trindade', 'Família': 'Família' };
/** Valor da coluna Pessoa da planilha da Thuany -> nome no app (depois da troca, "Trindade" lá é só dele). */
function pessoaDaPlanilha(v) { return v === 'Trindade' && S.config && S.config.pessoasThuanyNovas ? 'Trindade' : PESSOA_PLANILHA[v] || v; }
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
  var quem = lista === 'th' && j.pessoaPlanilha ? ' · ' + esc(pessoaDaPlanilha(j.pessoaPlanilha)) : (j.portador ? ' · ' + esc(j.portador) : '');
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
    campoItem('th', k, i) +
    '<div class="chips peq rolar">' + ['Família', 'Thuany', 'Mãe Thuany', 'Trindade'].map(function (p) { return '<button class="chip ' + (i.pessoa === p ? 'ativo' : '') + '" data-a="revPessoa" data-v="' + k + ':' + p + '">' + p + '</button>'; }).join('') + '</div>';
  if (i.pessoa === 'Família') h += '<select data-c="revTh" data-v="' + k + ':categoria" aria-label="Categoria">' + opcoesCategorias(i.categoria, 'Escolher categoria') + '</select>';
  else if (i.pessoa === 'Trindade') h += '<div class="info">Só do Trindade, pago pela Thuany: o Trindade devolve o valor inteiro (desconta do repasse). Aparece no pessoal do Trindade.</div>';
  else if (i.pessoa) h += '<div class="info">Informativo: não entra no rateio. Vai para a planilha da Thuany, no pessoal da Thuany.</div>';
  if (i.pessoa) h += caixasEvento('th', k, i);
  if (!i.grupo && i.pessoa && !(i.sugestaoDe && /^regra/.test(i.sugestaoDe) && !difereDaRegra(i)))
    h += '<label class="info" style="display:flex;gap:8px;align-items:center"><input type="checkbox" style="width:18px;min-height:18px" data-c="revLembrar" data-v="' + k + '"' + (i.lembrar ? ' checked' : '') + '> Lembrar esta escolha para ' + esc(nucleo(i.descricao)) + '</label>';
  return h + '</div>';
}
function revNu(i, k) {
  var orig = { ultima: 'como da última vez', taxa: 'taxa: entra no pessoal do Trindade', 'sugestão da IA': 'sugestão da IA' }[i.sugestaoDe] || i.sugestaoDe || '';
  var info = esc(String(i.data || '').slice(0, 5)) + (i.parcela && i.parcela !== '-' ? ' · parcela ' + esc(i.parcela) : '') + (orig ? ' · ' + esc(orig) : '');
  var h = '<div class="rev-item' + (nuPendente(i) ? ' pendente' : '') + '"><div class="lin1">' + selo('NU') + '<div class="meio" style="flex:1;min-width:0"><b>' + esc(i.descricao) + '</b><div class="info">' + info + '</div></div><span class="valor">' + brl(i.valor) + '</span></div>' +
    '<input class="nome-amigavel" data-c="revNuNome" data-v="' + k + '" value="' + esc(i.nome || '') + '" placeholder="Nome amigável (vazio = como veio na fatura)" aria-label="Nome amigável">' +
    campoItem('nu', k, i) +
    '<div class="chips peq">' + [['Trindade', 'Trindade'], ['Família', 'Família'], ['Thuany', 'Thuany']].map(function (p) { return '<button class="chip ' + (i.pessoa === p[0] ? 'ativo' : '') + '" data-a="revNuPessoa" data-v="' + k + ':' + p[0] + '">' + p[1] + '</button>'; }).join('') + '</div>';
  if (i.pessoa === 'Trindade') {
    h += '<select data-c="revNu" data-v="' + k + ':categoria" aria-label="Categoria pessoal">' + opcoesPessoais(i.categoria, 'Escolher categoria') + '</select>';
  } else if (i.pessoa === 'Família') {
    h += '<select data-c="revNu" data-v="' + k + ':categoria" aria-label="Categoria da família">' + opcoesCategorias(i.categoria, 'Escolher categoria da família') + '</select>' +
      '<div class="info">Vai para a ANO com o selo NU e entra no rateio.</div>';
  } else if (i.pessoa === 'Thuany') h += '<div class="info">Vai para a ANO como PESSOAL THUANY: a Thuany repassa o valor inteiro ao Trindade.</div>';
  if (i.pessoa) h += caixasEvento('nu', k, i);
  if (i.pessoa && !(i.sugestaoDe && /^regra/.test(i.sugestaoDe) && !difereDaRegra(i) && !i.nome))
    h += '<label class="info" style="display:flex;gap:8px;align-items:center"><input type="checkbox" style="width:18px;min-height:18px" data-c="revLembrarNu" data-v="' + k + '"' + (i.lembrar ? ' checked' : '') + '> Lembrar esta escolha para ' + esc(nucleo(i.descricao)) + '</label>';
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
  var corpo = '<div class="chips rolar" id="rd-pessoa">' + d.opcoes.map(function (p) { return '<button class="chip ' + (p === d.pessoa ? 'ativo' : '') + '" data-a="redefPessoa" data-v="' + p + '">' + p + '</button>'; }).join('') + '</div>';
  if (d.pessoa === 'Família') corpo += '<label class="campo">Categoria da família<select id="rd-cat">' + opcoesCategorias(catsFam(d.categoria), 'Escolher categoria') + '</select></label>';
  if (pessoalAba) corpo += '<label class="campo">Categoria pessoal<select id="rd-cat">' + opcoesPessoais(d.categoria, 'Escolher categoria') + '</select></label>';
  if (((S.config && S.config.eventos) || []).length) corpo += '<div class="duas"><label class="campo">Evento<select id="rd-ev">' + opcoesEventos(d.evento) + '</select></label>' +
    '<label class="campo">Categoria macro da viagem<select id="rd-ma">' + opcoesMacros(d.macro || macroSugerida(i.nome || i.estabelecimento || i.descricao, i.categoria)) + '</select></label></div>';
  var aviso = '';
  if ((d.alvo.destino === 'XP' || (!d.alvo.destino && origem === 'XP')) && !ORIGEM_MOVEIS(origem))
    aviso = 'Item da fatura XP: categoria e "de quem é" ficam no dicionário (Val_Unicos), então a mudança vale para todas as compras deste estabelecimento. Trindade = PESSOAL; Thuany = PESSOAL THUANY.';
  else if (pessoalAba && d.alvo.destino !== 'PESSOAL' && pessoaDoItem(i) !== 'Trindade') aviso = 'Sai da família (aba ANO) e vai para a aba Pessoal Trindade.';
  else if (!pessoalAba && (d.alvo.destino === 'PESSOAL' || (pessoaDoItem(i) === 'Trindade' && ORIGEM_MOVEIS(origem)))) aviso = 'Sai da aba Pessoal Trindade e vai para a família (aba ANO), com o selo ' + (origem === 'NU' ? 'NU' : origem === 'SANTRI' ? 'SAN·TRI' : 'MAN') + '.';
  else if (d.pessoa === 'Trindade') aviso = 'Só do Trindade, pago pela Thuany: desconta o valor inteiro do repasse.';
  var V = d.alvo.varios;
  if (V) aviso = (aviso ? aviso + ' ' : '') + 'Vale para os ' + V.length + ' selecionados.';
  folha('<h3>Redefinir · ' + (V ? V.length + ' itens' : esc(i.nome || i.estabelecimento || i.descricao)) + '</h3><span class="suave" style="font-size:13px">' + (V ? brl(soma(V)) + ' no total' : brl(i.valor)) + '</span>' + corpo +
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
  if (d.alvo.varios) {
    var lote = d.alvo.varios.map(function (it) { return { chave: it.chave, origem: it.origem || '' }; });
    delete dados.chave; delete dados.origem;
    return comCarga('Mudando ' + lote.length + ' itens…', api('redefinirVarios', Object.assign(dados, { itens: lote, revAno: d.alvo.revAno, revMes: d.alvo.revMes }))).then(function (r) {
      toast(r.feitos + (r.feitos === 1 ? ' item mudado' : ' itens mudados') + (r.faltaram ? ' · ' + r.faltaram + ' ficaram para depois (tempo esgotado): selecione de novo' : '') + (r.erros && r.erros.length ? ' · ' + r.erros.length + ' com erro' : '') + '.');
      S.lanc = null; S.redef = null; if (S.rev) { S.rev.selLanc = null; abrirRevisao(true); } else render();
    }, function () { });
  }
  comCarga('Mudando…', api('redefinir', dados)).then(function (r) {
    toast('Feito · ' + (r && r.alcance || ''));
    S.lanc = null; S.redef = null;
    if (d.alvo.chave && S.rev) abrirRevisao(true); else render();
  }, function () { });
}
function nucleo(desc) { return String(desc).replace(/^Pix\s*·\s*/i, '').replace(/\s*\(débito\)\s*$/i, '').trim(); }

/** De onde veio a categoria que vai ser gravada (aparece no "?" do lançamento). */
function origemCategoria(i) {
  if (!i.categoria) return '';
  if ((i.categoria || '') !== (i.sugestaoCat || '')) return 'escolha';
  return i.sugestaoDe || (i.conhecido ? 'dicionario' : 'escolha');
}
function campoItem(lista, k, i) {
  return i.grupo ? '' : '<input class="nome-amigavel" data-c="revItem" data-v="' + lista + ':' + k + '" value="' + esc(i.item || '') + '" placeholder="Item: o que foi comprado (opcional)" aria-label="Item">';
}
function lancarRev(soConcluir) {
  var r = S.rev, dados = { ano: r.ano, mes: r.mes, xp: [], thuany: [], lembrar: [] }, pend = pendenciasRev();
  if (!soConcluir && r.xp && r.xp.faturaRepetida && !r.okRepetida) { toast('A fatura XP parece já lançada em ' + r.xp.faturaRepetida.mes + '. Confira o aviso vermelho no topo.'); window.scrollTo(0, 0); return; }
  if (!soConcluir) {
    if (r.xp) r.xp.itens.forEach(function (i) {
      if (i.decisao !== 'lancar' || xpPendente(i)) return;
      dados.xp.push({ chave: i.chave, data: i.data, estabelecimento: i.estabelecimento, valor: i.valor, parcela: i.parcela, nome: String(i.nome || '').trim() || i.estabelecimento, categoria: i.categoria, grupo: i.grupo, item: i.grupo ? '' : String(i.item || '').trim(), origemCat: origemCategoria(i), forcar: !!i.duplicado,
        evento: i.evento || '', macro: i.evento ? i.macro || '' : '' });
    });
    if (r.thuany) r.thuany.itens.forEach(function (i) {
      if (i.decisao !== 'lancar' || thPendente(i)) return;
      var nomeAm = String(i.nome || '').trim();
      if (nomeAm && nomeAm !== i.descricao && !i.grupo) (dados.nomesThuany = dados.nomesThuany || []).push({ padrao: '*' + nucleo(i.descricao).toUpperCase() + '*', nome: nomeAm });
      dados.thuany.push({ item: i.grupo ? '' : String(i.item || '').trim(), origemCat: i.pessoa === 'Família' ? origemCategoria(i) : '', chave: i.chave, descricao: i.descricao, nome: nomeAm, pessoa: i.pessoa, categoria: i.pessoa === 'Família' ? i.categoria : '', valor: i.valor, parcela: i.parcela,
        origem: i.origem, data: i.data, original: i.original, grupo: i.grupo, forcar: !!i.duplicado, evento: i.evento || '', macro: i.evento ? i.macro || '' : '' });
      if (i.lembrar) dados.lembrar.push({ padrao: '*' + nucleo(i.descricao).toUpperCase() + '*', pessoa: i.pessoa, categoria: i.pessoa === 'Família' ? i.categoria : '', origem: i.origem === 'DEB' ? 'DEB' : 'SAN' });
    });
    if (r.nu) { dados.nu = []; r.nu.itens.forEach(function (i) {
      if (i.decisao !== 'lancar' || nuPendente(i)) return;
      dados.nu.push({ item: String(i.item || '').trim(), origemCat: i.pessoa === 'Thuany' ? '' : origemCategoria(i), chave: i.chave, data: i.data, descricao: i.descricao, nome: String(i.nome || '').trim(), original: i.original, valor: i.valor, parcela: i.parcela, pessoa: i.pessoa,
        categoria: i.pessoa === 'Thuany' ? '' : i.categoria, evento: i.evento || '', macro: i.evento ? i.macro || '' : '', forcar: !!i.duplicado });
      if (i.lembrar) dados.lembrar.push({ padrao: '*' + nucleo(i.descricao).toUpperCase() + '*', pessoa: i.pessoa, categoria: i.pessoa === 'Thuany' ? '' : i.categoria || '', origem: 'NU', nome: String(i.nome || '').trim(), soNome: String(i.nome || '').trim() ? true : undefined });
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
    (S.checandoEmail ? '<div class="roda peq"></div>' : '<button class="botao peq sec" style="white-space:nowrap;flex:none" data-a="checarEmail">Checar e-mail</button>') + '</div>';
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
  var h = '<div class="envio' + (luz ? ' lido fase-concluido' : '') + '" data-fonte="FIX" style="--cor:#0F6E56;--corTexto:#FFFFFF"><span class="ico">' + iconeArquivo('casa') + '<small>CASA</small>' + (luz ? '<i class="ok-ico">✓</i>' : '') + '</span>' +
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
  var f = S.fixos, faltam = f.fixos.filter(function (x) { return !x.lancado; }), faltaLuz = f.luz.pedir && f.luz.lancado == null;
  var subFix = faltam.length ? faltam.length + ' para lançar' + (faltaLuz ? ' · falta a luz' : '') : faltaLuz ? 'falta a luz' : 'todas lançadas';
  // cada linha: ✓ nome | valor | ✎ (o espaço do ✎ existe em todas, para os valores ficarem alinhados)
  var linhaFixo = function (x) {
    var ed = S.editFixo === x.nome;
    var h1 = '<div class="fx-lin' + (ed ? ' editando' : '') + '"><span class="fx-nome">' + (x.lancado ? '<span class="ok">✓</span>' : '<span class="fx-vazio"></span>') + '<span>' + esc(x.nome) +
      (x.lancado && x.padrao != null && x.valor !== x.padrao ? ' <small class="suave">padrão ' + brl(x.padrao) + '</small>' : '') + (ed ? ' <small class="suave">· só neste mês</small>' : '') + '</span></span>' +
      '<span class="fx-v">' + brl(x.valor) + '</span>' +
      (x.lancado && x.linha ? '<button class="lapis" data-a="editarFixo" data-v="' + (ed ? '' : esc(x.nome)) + '" aria-label="Mudar o valor só neste mês">' + (ed ? '×' : iconeLapis()) + '</button>' : '<span class="fx-vazio-btn"></span>') + '</div>';
    if (ed) h1 += '<div class="fx-edita"><input id="fixoValor" inputmode="decimal" value="' + num(x.valor, 2) + '" aria-label="Novo valor de ' + esc(x.nome) + '"><button class="botao peq" data-a="salvarFixo" data-v="' + esc(x.nome) + '">Salvar</button></div>';
    return h1;
  };
  h += '<div class="card">' + cab('Casa · contas fixas de ' + MESES[r.mes - 1].toLowerCase(), subFix, true) + '<div class="fx">' + f.fixos.map(linhaFixo).join('');
  if (f.luz.pedir && f.luz.lancado != null) h += linhaFixo({ nome: 'Luz', estab: f.luz.estab || 'LUZ', valor: f.luz.lancado, lancado: true, linha: f.luz.linha });
  h += '</div>';
  if (faltaLuz) h += '<label class="campo">Luz · falta o valor' + (f.luz.media12 ? ' (média 12m ' + brl(f.luz.media12) + ')' : '') + '<input id="luz" inputmode="decimal" placeholder="R$ 0,00"></label>';
  if (faltam.length || f.luz.lancado == null) h += '<button class="botao" data-a="lancarFixos">' + (faltam.length ? 'Lançar contas fixas' : 'Lançar luz') + '</button>';
  h += '<span class="suave" style="font-size:12px">As fixas entram sozinhas no 1º acesso do mês (menos a luz). O lápis muda o valor só neste mês; o padrão fica em Ajustes.</span></div>';

  var m = S.manual;
  var chips = function (campo, ops) { return '<div class="chips peq rolar">' + ops.map(function (o) { return '<button class="chip ' + (String(m[campo]) === String(o[0]) ? 'ativo' : '') + '" data-a="manual" data-v="' + campo + ':' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div>'; };
  var pessoas = m.quemPagou === 'Trindade' ? [['Família', 'Família'], ['Trindade', 'Trindade'], ['Thuany', 'Thuany']] : [['Família', 'Família'], ['Thuany', 'Thuany'], ['Mãe Thuany', 'Mãe Thuany'], ['Trindade', 'Trindade']];
  var formas = m.quemPagou === 'Trindade' ? [['Dinheiro', 'Dinheiro'], ['Pix', 'Pix'], ['Santander', 'Santander']] : [['Dinheiro', 'Dinheiro'], ['Pix', 'Pix'], ['Cartão', 'Cartão']];
  var pessoalMeu = m.quemPagou === 'Trindade' && m.pessoa === 'Trindade';
  var parc = '<select id="m-parc" data-c="manualParc" aria-label="Parcelas">' + [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(function (n) { return '<option value="' + n + '"' + (m.parcelas === n ? ' selected' : '') + '>' + (n === 1 ? '1x · à vista' : n + 'x') + '</option>'; }).join('') + '</select>';
  h += '<div class="card">' + cab('Lançamento manual', 'dinheiro, Pix ou cartão', true) +
    '<div class="duas"><label class="campo">Valor<input id="m-valor" inputmode="decimal" placeholder="R$ 0,00"></label><label class="campo">Data<input id="m-data" type="date" value="' + (m.data || dataPadraoManual()) + '" data-c="manualData"></label></div>' + avisoMesManual(m) +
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
        (ev ? '<label class="campo">Categoria macro da viagem<select id="m-macro">' + opcoesMacros(m.macro || macroSugerida('', m.categoria)) + '</select></label>' : '<span></span>') + '</div>';
    })() : '') +
    '<label class="campo">Parcelas' + parc + '</label>' +
    '<span class="suave" style="font-size:12px;line-height:1.45">' + explicaManual(m) + '</span>' +
    '<button class="botao" data-a="salvarManual">Salvar lançamento</button></div>';
  return h;
}
function explicaManual(m) {
  var parc = m.parcelas > 1 ? ' As ' + m.parcelas + ' parcelas entram uma em cada mês, a partir deste.' : '';
  var tri = m.forma === 'Santander' ? ' Aparece com o selo SAN·TRI (Santander do Trindade).' : '';
  if (m.quemPagou === 'Trindade') {
    if (m.pessoa === 'Família') return 'Vai para os gastos da família (aba ANO) e entra no rateio: a Thuany paga metade.' + tri + parc;
    if (m.pessoa === 'Trindade') return 'Vai para a aba Pessoal Trindade, na categoria escolhida. Não entra no repasse.' + tri + parc;
    return 'Vai para a família como gasto da Thuany (PESSOAL THUANY). A Thuany repassa o valor inteiro ao Trindade.' + tri + parc;
  }
  if (m.pessoa === 'Família') return 'Vai para a planilha da Thuany como gasto da família e entra no rateio: o Trindade paga metade.' + parc;
  if (m.pessoa === 'Trindade') return 'Vai para a planilha da Thuany como "' + (S.config.pessoasThuanyNovas ? 'Trindade' : 'Só Trindade') + '": o Trindade devolve o valor inteiro (desconta do repasse); aparece no pessoal do Trindade.' + parc;
  return 'Vai para a planilha da Thuany, só informativo: não entra no repasse.' + parc;
}
function dataCurta(iso) { var p = String(iso || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0].slice(2) : iso; }
function hojeISO() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function lerValor(s) { s = String(s || '').replace(/[R$\s]/g, ''); if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); var n = parseFloat(s); return isFinite(n) ? Math.round(n * 100) / 100 : NaN; }

/** Data inicial do lançamento manual: hoje, se o mês escolhido é o atual; senão, o dia 1 do mês escolhido. */
function dataPadraoManual() {
  var r = S.envioRef || S.ref, h = hojeISO();
  if (!r || h.slice(0, 7) === r.ano + '-' + String(r.mes).padStart(2, '0')) return h;
  return r.ano + '-' + String(r.mes).padStart(2, '0') + '-01';
}
/** Dinheiro e Pix entram no mês da data; cartão entra na fatura do mês escolhido. */
function mesDoManual(m) {
  var r = S.envioRef || S.ref, d = String(m.data || dataPadraoManual()).split('-');
  if ((m.forma === 'Dinheiro' || m.forma === 'Pix') && d.length === 3) return { ano: +d[0], mes: +d[1] };
  return { ano: r.ano, mes: r.mes };
}
function avisoMesManual(m) {
  var r = S.envioRef || S.ref, alvo = mesDoManual(m);
  if (igual(alvo, r)) return '';
  return '<div class="info" style="font-size:12.5px">Vai para ' + nomeMes(alvo) + ', o mês da data.</div>';
}

function salvarManual() {
  var m = S.manual; S.manual.data = document.getElementById('m-data').value || S.manual.data; var r = mesDoManual(S.manual);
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
function iconeLapis() { return '✎'; }
function salvarFixo(el) {
  var r = S.envioRef || S.ref, nome = el.getAttribute('data-v'), x = S.fixos.fixos.filter(function (f) { return f.nome === nome; })[0];
  if (!x && nome === 'Luz') x = { nome: 'Luz', estab: S.fixos.luz.estab || 'LUZ', linha: S.fixos.luz.linha };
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

/** Valor dos Ajustes: mostra o valor e um lápis; ao editar, campo + Salvar; depois mostra "salvando…" e "✓ salvo". */
function valorEd(id, texto, valorCampo, ph) {
  if (S.vedAberto === id) return '<span class="ved"><input id="ved-in" inputmode="' + (id === 'remetentes' ? 'email' : 'decimal') + '" value="' + esc(valorCampo) + '" placeholder="' + esc(ph || '') + '">' +
    '<button class="botao peq" style="width:auto;margin:0;padding:8px 14px" data-a="vedSalvar" data-v="' + esc(id) + '">Salvar</button><button class="x" data-a="vedCancelar" aria-label="Cancelar">×</button></span>';
  var st = S.vedEstado && S.vedEstado.id === id ? S.vedEstado.st : '';
  return '<span class="ved">' + (st === 'salvando' ? '<small class="salvando">salvando…</small>' : st === 'ok' ? '<small class="ok">✓ salvo</small>' : '') +
    '<b>' + esc(texto) + '</b><button class="lapis" data-a="vedEditar" data-v="' + esc(id) + '" aria-label="Alterar">✎</button></span>';
}

function telaAjustes() {
  if (S.ajLojas) return telaLojas();
  var c = S.config;
  var h = topo('Configurações', 'Ajustes');
  if (S.ocupado) return h + caixaCarga();
  h += caixaErro();
  var linha = function (tit, sub, dir) { return '<div class="ajuste"><div class="meio"><span>' + tit + '</span>' + (sub ? '<small>' + sub + '</small>' : '') + '</div>' + dir + '</div>'; };
  var campo = function (chave, val, extra) { return '<input inputmode="decimal" data-c="cfgNum" data-v="' + chave + '" value="' + esc(val) + '"' + (extra || '') + '>'; };
  h += '<!--S:apar-->';
  h += '<div class="card">' + cab('Aparência', 'vale só neste aparelho', true) + '<div class="chips">' + [['dia', 'Dia'], ['noite', 'Noite'], ['auto', 'Automático']].map(function (t) {
    return '<button class="chip ' + (S.tema === t[0] ? 'ativo' : '') + '" data-a="temaFixo" data-v="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div></div>';
  // leitura automática do Gmail
  if (!S.emailEstado && !S.falhou.email) carregarUmaVez('email', 'Conferindo a leitura do e-mail…', function () { return api('estadoEmail', {}); }, function (e) { S.emailEstado = e; });
  var ee = S.emailEstado;
  h += '<!--S:email-->';
  h += '<div class="card">' + cab('Leitura automática do e-mail', 'Gmail: Nubank, XP ("xp"), Santander, prints ("extrato") e luz', true) +
    linha('Leitura automática', ee ? (ee.ultima ? 'última ' + esc(quandoCurto(ee.ultima).replace(/^em /, '')) : 'ainda não rodou') + (ee.ligada && ee.proxima ? ' · próxima ' + esc(quandoProximo(ee.proxima)) : '') : '…',
      '<button class="chave ' + (ee && ee.ligada ? 'ligada' : '') + '" data-a="leituraAuto" role="switch" aria-checked="' + !!(ee && ee.ligada) + '"><i></i></button>') +
    (ee && ee.erro ? '<div class="aviso" style="font-size:12.5px;line-height:1.4"><b>Última tentativa falhou</b> (' + esc(quandoCurto(ee.erro.quando).replace(/^em /, '')) + '): ' + esc(ee.erro.erro) + '</div>' : '') +
    (ee && ee.resumo && (ee.resumo.achados || []).some(function (a) { return a.estado === 'erro'; }) ? '<div class="aviso" style="font-size:12.5px;line-height:1.4"><b>Na última leitura, não consegui ler:</b> ' +
      ee.resumo.achados.filter(function (a) { return a.estado === 'erro'; }).map(function (a) { return esc((a.assunto || a.fonte) + ' — ' + (a.detalhe || 'erro')); }).join('; ') + '</div>' : '') +
    linha('Outros remetentes', 'Além dos dois e-mails do app, quem pode mandar XP, extrato e Santander', valorEd('remetentes', (c.remetentesEmail || []).join(', ') || 'nenhum', (c.remetentesEmail || []).join(', '), 'e-mail, e-mail')) +
    '<span class="suave" style="font-size:12px">Do dia 23 ao fim do mês: a cada 3 horas. Nos outros dias: 1 vez, de manhã. O botão "Checar e-mail" na tela Lançar lê na hora. Nada é sobrescrito; e-mails lidos ganham o marcador "Orçamento/lido".</span></div>';
  // categorias pessoais da Thuany
  var chaveMes = S.ref.ano + '-' + String(S.ref.mes).padStart(2, '0');
  var invMes = (c.investimentos || {})[chaveMes];
  h += '<!--S:repasse-->';
  var pct = c.parteTrindadeInvest != null ? c.parteTrindadeInvest : 50, invUsado = invMes != null ? invMes : c.investimentoPadrao;
  h += '<div class="card">' + cab('Repasse e investimento', 'Thuany → Trindade', true) +
    linha('Investimento do casal', 'padrão de todo mês · soma no guardado', valorEd('investimentoPadrao', brl(c.investimentoPadrao || 0), num(c.investimentoPadrao || 0, 2))) +
    linha('Parte do Trindade', 'entra no repasse: ' + brl(invUsado * pct / 100) + ' em ' + mesCurto(S.ref) + ' · o resto sai da Thuany', valorEd('parteTrindadeInvest', num(pct, 0) + '%', num(pct, 0))) +
    linha('Investido em ' + mesCurto(S.ref), invMes != null ? 'valor só deste mês · apague para usar o padrão' : 'usando o padrão', valorEd('invMes', brl(invUsado || 0), invMes != null ? num(invMes, 2) : '', num(c.investimentoPadrao || 0, 2))) +
    linha('Guardado inicial', 'acumulado antes de ' + mesCurto({ ano: +String(c.guardadoDesde || '2026-12').slice(0, 4), mes: +String(c.guardadoDesde || '2026-12').slice(5) }) + '; daí em diante o painel soma o investido de cada mês', valorEd('guardadoInicial', brl(c.guardadoInicial || 0), num(c.guardadoInicial || 0, 2))) + '</div>';
  h += '<!--S:painel-->';
  h += '<div class="card">' + cab('Painel', 'como o app compara os meses', true) +
    linha('Alerta de variação', '“O que mudou” mostra a partir de', '<select data-c="cfgAlerta" style="width:110px">' + [0.05, 0.1, 0.15, 0.2].map(function (x) { return '<option value="' + x + '"' + (Math.abs(x - c.alertaVariacao) < 1e-9 ? ' selected' : '') + '>±' + Math.round(x * 100) + '%</option>'; }).join('') + '</select>') +
    linha('Média de referência', '', '<span class="suave">12 meses</span>') + '</div>';
  h += '<!--S:casa-->';
  h += '<div class="card">' + cab('Casa · contas fixas', 'entram sozinhas no 1º acesso do mês · a luz entra depois de conferida', true) + (c.fixosCasa || []).map(function (f, i) {
    return '<div class="ajuste"><div class="meio" style="flex:1"><span>' + esc(f.nome) + '</span><small>' + esc(rotuloCat(f.categoria)) + '</small></div>' + valorEd('fixo:' + i, brl(f.valor), num(f.valor, 2)) + '<button class="x" data-a="tirarFixo" data-v="' + i + '" aria-label="Remover">×</button></div>';
  }).join('') + linha('Luz', 'pedir o valor todo mês', '<input type="checkbox" class="sw" role="switch" data-c="cfgLuz"' + (c.luzPedirTodoMes !== false ? ' checked' : '') + '>') +
    '<button class="botao sec peq" data-a="novoFixo">+ Nova conta fixa</button></div>';
  h += '<!--S:agrup-->';
  h += '<div class="card">' + cab('Regras de agrupamento', 'juntam vários itens numa linha do mês (Santander)', true) + (c.regrasAgrupamento || []).map(function (g, i) {
    return '<div class="ajuste"><div class="meio"><span>' + esc(g.padrao) + '</span><small>' + esc(g.nome) + '</small></div><button class="x" data-a="tirarRegra" data-v="' + i + '" aria-label="Remover">×</button></div>';
  }).join('') + linha('Juntar na tela a mesma loja no mês', 'só na lista de Lançamentos · na planilha cada compra continua numa linha', '<input type="checkbox" class="sw" role="switch" data-c="cfgMesmo"' + (c.agruparMesmoEstabelecimento !== false ? ' checked' : '') + '>') +
    '<button class="botao sec peq" data-a="novaRegra">+ Nova regra</button></div>';
  h += '<!--S:comp-->';
  h += '<div class="card">' + cab('Compromissos', 'próximos meses no painel', true) +
    linha('Avisar gastos sazonais', 'o que só aparece naquele mês do ano (IPVA, matrícula…)', '<input type="checkbox" class="sw" role="switch" data-c="cfgSaz"' + (c.sazonais !== false ? ' checked' : '') + '>') + '</div>';
  var sanfona = function (id, titulo, sub, corpo) {   // seção que abre e fecha (começa fechada)
    S.sanfonas = S.sanfonas || {}; var ab = !!S.sanfonas[id];
    return '<div class="card" style="gap:' + (ab ? '10px' : '0') + '"><button class="item clicavel" style="background:none;border:0;width:100%;text-align:left;padding:0" data-a="sanfona" data-v="' + id + '" aria-expanded="' + ab + '">' +
      '<div class="meio"><b>' + (ab ? '▾ ' : '▸ ') + titulo + '</b><small>' + sub + '</small></div></button>' + (ab ? corpo : '') + '</div>';
  };
  h += '<!--S:palavras-->';
  h += sanfona('palavras', 'Palavras-chave das sugestões · família', plural((c.palavrasChave || []).length, 'palavra', 'palavras') + ' · estabelecimento novo da XP cujo nome contém a palavra', (c.palavrasChave || []).map(function (g, i) {
    return '<div class="ajuste"><div class="meio"><span>' + esc(g.palavra) + '</span><small>' + esc(rotuloCat(g.categoria)) + '</small></div><button class="x" data-a="tirarPalavra" data-v="' + i + '" aria-label="Remover">×</button></div>';
  }).join('') + '<button class="botao sec peq" data-a="novaPalavra">+ Nova palavra-chave</button>');
  // pessoal do Trindade
  // categorias pessoais dos dois no mesmo cartão, com a chave Trindade | Thuany; mesmo jeito de editar nas duas listas
  var quemCat = S.catPesQuem || 'Trindade', listaCat = (quemCat === 'Trindade' ? catsPessoais() : listaCatThu()).slice().sort(function (a, b) { return a.localeCompare(b, 'pt'); });
  var outra = quemCat === 'Trindade' ? listaCatThu() : catsPessoais(), nosDois = function (g) { return outra.some(function (o) { return o.toLowerCase() === g.toLowerCase(); }); };
  h += '<!--S:catPes--><div class="card">' + cab('Categorias pessoais', quemCat === 'Trindade' ? 'Nubank, dinheiro, Pix e Santander do Trindade · não se misturam com as da família' : 'gastos "Meu" da planilha da Thuany e os pessoais no XP · ficam no app, a planilha da Thuany não muda', true) +
    '<div class="seg-chave">' + ['Trindade', 'Thuany'].map(function (q) { return '<button class="' + (q === quemCat ? 'ativo' : '') + '" data-a="catPesQuem" data-v="' + q + '">' + q + '</button>'; }).join('') + '</div>' +
    listaCat.map(function (g, gi) {
      var fixa = g === 'Taxas', sufixo = quemCat === 'Trindade' ? 'CatPes' : 'CatThu', pai = g.split(' · ')[0], sub = g.indexOf(' · ') > 0 ? g.slice(g.indexOf(' · ') + 3) : '';
      var anterior = gi ? listaCat[gi - 1].split(' · ')[0] : null, cabPai = sub && pai !== anterior ? '<div class="cat-pai">' + esc(pai) + '</div>' : '';
      return cabPai + '<div class="ajuste cat-lin' + (sub ? ' cat-sub' : '') + '"><div class="meio"><span>' + esc(sub || g) + (nosDois(g) ? ' <small class="tag-dois">nos dois</small>' : '') + '</span>' + (fixa ? '<small>usada para IOF e tarifas · não pode tirar</small>' : '') + '</div>' +
        '<span class="chips peq" style="flex:none"><button class="chip" data-a="renomear' + sufixo + '" data-v="' + esc(g) + '">Renomear</button>' +
        (fixa ? '' : '<button class="chip" data-a="tirar' + sufixo + '" data-v="' + esc(g) + '">Tirar</button>') + '</span></div>';
    }).join('') + '<span class="suave" style="font-size:12px">"Família" não é categoria: é a opção que manda o gasto para a aba ANO (planilha da família), com as categorias da família.</span>' +
    '<button class="botao sec peq" data-a="' + (quemCat === 'Trindade' ? 'novaCatPes' : 'novaCatThu') + '">+ Nova categoria pessoal · ' + quemCat + '</button></div>';
  h += '<!--S:eventos-->';
  h += '<div class="card">' + cab('Eventos', 'viagens e períodos: os gastos nessas datas, de quem estiver marcado, já vêm com o evento', true) + ((c.eventos || []).length ? c.eventos.map(function (e, i) {
    var vp = valePara(e);
    return '<div class="ajuste"><div class="meio"><span>' + esc(e.nome) + '</span><small>' + esc(dataCurta(e.inicio)) + ' a ' + esc(dataCurta(e.fim)) + ' · vale para ' + esc(vp.join(', ')) + '</small></div>' +
      '<button class="lapis" data-a="editarEvento" data-v="' + i + '" aria-label="Editar">' + iconeLapis() + '</button><button class="x" data-a="tirarEvento" data-v="' + i + '" aria-label="Apagar">×</button></div>';
  }).join('') : '<span class="suave" style="font-size:13px">Nenhum evento.</span>') + '<button class="botao sec peq" data-a="novoEvento">+ Novo evento</button></div>';
  h += '<!--S:macros-->';
  h += sanfona('macros', 'Categorias macro da viagem', plural(macrosViagem().length, 'categoria', 'categorias') + ' · em que foi gasto o dinheiro de um evento', macrosViagem().map(function (g, i) {
    return '<div class="ajuste"><div class="meio"><span>' + esc(g) + '</span></div>' + (g === 'Outros' ? '' : '<button class="x" data-a="tirarMacro" data-v="' + i + '" aria-label="Remover">×</button>') + '</div>';
  }).join('') + '<button class="botao sec peq" data-a="novaMacro">+ Nova categoria macro</button>');
  h += '<!--S:palavrasPes-->';
  h += sanfona('palavrasPes', 'Palavras-chave das sugestões · pessoal', plural((c.palavrasPessoais || []).length, 'palavra', 'palavras') + ' · gasto do Nubank cujo nome contém a palavra', (c.palavrasPessoais || []).map(function (g, i) {
    return '<div class="ajuste"><div class="meio"><span>' + esc(g.palavra) + '</span><small>' + esc(g.categoria) + '</small></div><button class="x" data-a="tirarPalavraPes" data-v="' + i + '" aria-label="Remover">×</button></div>';
  }).join('') + '<button class="botao sec peq" data-a="novaPalavraPes">+ Nova palavra-chave</button>');
  h += '<!--S:aprendidas-->';
  h += '<div class="card">' + cab('Lojas da XP', 'a mesma loja com nomes ou categorias diferentes · juntar num nome só', true) +
    '<button class="botao sec peq" data-a="abrirLojas">Ver lojas ›</button></div>';
  h += '<div class="card">' + cab('Regras aprendidas', 'a categoria vale nos três cartões · criadas na revisão (Lembrar) ou aqui', true) + ((c.regrasAprendidas || []).length ? c.regrasAprendidas.map(function (g, i) {
    var gr = regraCli(g);
    return '<div class="ajuste"><div class="meio"><span>' + esc(g.padrao) + '</span><small>' + esc(g.pessoa) + (gr.categoria ? ' · ' + esc(rotuloCat(gr.categoria)) : '') + (gr.catPessoal ? ' · pessoal: ' + esc(gr.catPessoal) : '') + '</small></div><button class="chip peq-chip" data-a="editarAprendida" data-v="' + i + '">Editar</button><button class="x" data-a="tirarAprendida" data-v="' + i + '" aria-label="Remover">×</button></div>';
  }).join('') : '<span class="suave" style="font-size:13px">Nenhuma ainda. Marque “Lembrar” na revisão.</span>') + '<button class="botao sec peq" data-a="novaAprendida">+ Nova regra</button></div>';
  h += '<!--S:nomesTh-->';
  h += sanfona('nomesTh', 'Nomes amigáveis · planilha da Thuany', plural((c.nomesThuany || []).length, 'nome', 'nomes') + ' · o que vem na fatura → o que vai para a planilha', ((c.nomesThuany || []).length ? c.nomesThuany.map(function (g, i) {
    return '<div class="ajuste"><div class="meio"><span>' + esc(g.nome) + '</span><small>' + esc(g.padrao) + '</small></div><button class="chip peq-chip" data-a="editarNomeTh" data-v="' + i + '">Editar</button><button class="x" data-a="tirarNomeTh" data-v="' + i + '" aria-label="Remover">×</button></div>';
  }).join('') : '<span class="suave" style="font-size:13px">Nenhum ainda.</span>') + '<span class="suave" style="font-size:12px">O app lembra sozinho quando você digita um nome amigável na revisão.</span>');
  // categorias
  h += '<!--S:catFam-->';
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
  h += '<!--S:planilhas-->';
  h += '<div class="card">' + cab('Planilhas', 'manutenção (simula antes de aplicar)', true) +
    linha('Atualizar dados', 'mexeu direto na planilha? o app lê tudo de novo (painel, ano, lançamentos)', '<button class="botao sec peq" data-a="atualizarDados">Atualizar</button>') +
    linha('Conferir parcelas e faturas', 'parcela repetida ou faltando, compra que parou (cancelada?), fatura lançada duas vezes', '<button class="botao sec peq" data-a="conferirParcelas">Conferir</button>') +
    linha('Conferir o dicionário', 'Val_Unicos: nome/categoria de cada chave no lugar certo', '<button class="botao sec peq" data-a="conferirDic">Conferir</button>') +
    linha('Virada para ' + (new Date().getFullYear() + 1), 'cria ANO' + String(new Date().getFullYear() + 1).slice(2) + ' e Lançamentos' + String(new Date().getFullYear() + 1).slice(2) + ' com as parcelas que continuam', '<button class="botao sec peq" data-a="virada">Ver</button>') + '</div>';
  // desempenho
  h += '<!--S:desemp-->';
  h += '<div class="card">' + cab('Desempenho', 'tempo de cada abertura, em segundos', true) + ((S.tempos || []).length ? S.tempos.map(function (t) {
    var seg = function (ms) { return ms == null || ms === '' ? '—' : num(ms / 1000, 1); };
    return '<div class="ajuste"><div class="meio"><span>' + esc(t.o) + ' · ' + esc(t.quando) + '</span><small>' + (t.cache ? 'planilhas da memória' : 'leu as planilhas: XP ' + seg(t.lerXP) + ' s · Thuany ' + seg(t.lerThuany) + ' s · pessoal ' + seg(t.lerPessoal) + ' s') +
      ' · login ' + seg(t.login) + ' s' + (t.config != null ? ' · ajustes ' + seg(t.config) + ' s' : '') + ' · cálculo ' + seg(t.calcular) + ' s' + (t.calcMemoria ? ' (da memória)' : t.partes ? ' (família ' + seg(t.partes.familia) + ', pessoal do Trindade ' + seg(t.partes.pessoalTrindade) + ', pessoal da Thuany ' + seg(t.partes.pessoalThuany) + ', gráficos ' + seg(t.partes.graficos) + ')' : '') + (t.situacao != null ? ' · ícones ' + seg(t.situacao) + ' s' : '') +
      ' · servidor ' + seg(t.total) + ' s · internet e Apps Script acordar ' + seg(Math.max(0, (t.tela || 0) - (t.total || 0))) + ' s</small></div><b class="v">' + seg(t.tela) + ' s</b></div>';
  }).join('') + '<span class="suave" style="font-size:12px">O número da direita é o total visto por você: inclui a internet e o tempo do Apps Script acordar.</span>' : '<span class="suave" style="font-size:13px">Abra o painel para medir.</span>') + '</div>';
  h += '<!--S:conta-->';
  h += '<div class="card">' + cab('Conta', '', true) + linha(esc(S.usuario.nome), esc(S.usuario.email), '<button class="botao sec peq" data-a="sair">Sair</button>') +
    '<span class="suave" style="font-size:12px">' + (S.usuario.versao !== VERSAO_SITE ? '<b class="alta">Site ' + VERSAO_SITE + ' · Servidor ' + esc(S.usuario.versao) + ' — publique o servidor novo (Implantar → Nova versão)</b>' : 'Site ' + VERSAO_SITE + ' · Servidor ' + esc(S.usuario.versao)) + (MOCK ? ' · modo demonstração (dados fictícios)' : '') + '</span></div>';
  return agruparAjustes(h);
}
/** Ajustes em blocos com título, na ordem do uso: o que mexe no dinheiro primeiro, manutenção no fim. */
function agruparAjustes(h) {
  var partes = h.split(/<!--S:(\w+)-->/), topoH = partes[0], sec = {};
  for (var i = 1; i < partes.length; i += 2) sec[partes[i]] = partes[i + 1];
  var grupos = [['', ['apar']], ['Dinheiro do casal', ['repasse', 'painel', 'comp']], ['Casa', ['casa']],
    ['Categorias', ['catFam', 'catPes', 'palavras', 'palavrasPes']], ['Viagens e eventos', ['eventos', 'macros']],
    ['Leitura das faturas', ['email', 'agrup', 'aprendidas', 'nomesTh']], ['Manutenção', ['planilhas', 'desemp']], ['', ['conta']]];
  var usados = {}, out = topoH;
  grupos.forEach(function (g) {
    var corpo = g[1].map(function (k) { usados[k] = 1; return sec[k] || ''; }).join('');
    if (corpo) out += (g[0] ? '<div class="grupo-aj">' + g[0] + '</div>' : '') + corpo;
  });
  Object.keys(sec).forEach(function (k) { if (!usados[k]) out += sec[k]; });
  return out;
}
// ------------------------------------------------------------------ eventos: editar com prévia
function lerCamposEvento() {
  var d = S.evEd, n = document.getElementById('ev-n'), a = document.getElementById('ev-i'), b = document.getElementById('ev-f');
  if (n && !n.disabled) { d.nome = n.value.trim(); d.inicio = a.value; d.fim = b.value; }
}
function previaEvento(novo) {
  var d = S.evEd;
  comCarga(d.apagar ? 'Procurando os lançamentos com este evento…' : 'Procurando os lançamentos do período…', api('previaEvento', { antigo: d.antigo, novo: novo })).then(function (p) {
    render(); d.previa = p; d.marc = {}; d.macro = {};
    p.entram.forEach(function (x) { d.marc[x.ref] = 1; });   // entram: já marcados; saem: desmarcados (perdem o selo)
    p.ficam.forEach(function (x) { d.marc[x.ref] = 1; });    // continuam: marcados; desmarcar tira o selo
    [].concat(p.entram, p.saem, p.ficam).forEach(function (x) { d.macro[x.ref] = x.macro || macroSugerida(x.descricao, x.categoria); });
    desenharEvento();
  }, function () { render(); });
}
function linhaEv(x, marcado, extra) {
  var d = S.evEd, mac = (d.macro || {})[x.ref] || '';
  return '<div class="pr-ev"><label class="pr-lin"><input type="checkbox" data-c="evMarca" data-v="' + esc(x.ref) + '"' + (marcado ? ' checked' : '') + '><span>' + esc(x.data ? x.data.slice(0, 5) : '') + ' · ' + esc(x.descricao) +
    '<small style="display:block;white-space:normal">' + esc(x.pessoa) + (extra ? ' · ' + extra : '') + '</small></span><b>' + brl(x.valor) + '</b></label>' +
    (marcado && !d.apagar ? '<select class="pr-macro" data-c="evMacroEd" data-v="' + esc(x.ref) + '" aria-label="Categoria macro da viagem"><option value="">Sem categoria macro</option>' + opcoesMacros(mac) + '</select>' : '') + '</div>';
}
function desenharEvento(manterRolagem) {
  var d = S.evEd, p = d.previa, rol = manterRolagem && document.querySelector('.folha .previa-ren') ? document.querySelector('.folha .previa-ren').scrollTop : 0;
  var h = '<h3>' + (d.apagar ? 'Apagar ' + esc(d.antigo) : d.antigo ? 'Editar ' + esc(d.antigo) : 'Novo evento') + '</h3>';
  if (!d.apagar && p) h += '<div class="ajuste" style="border:0;padding:0;min-height:0"><div class="meio"><span><b>' + esc(d.nome) + '</b></span><small>' + esc(dataCurta(d.inicio)) + ' a ' + esc(dataCurta(d.fim)) + ' · vale para ' + esc(d.vp.join(', ')) + '</small></div><button class="chip" data-a="mudarEvento">Mudar</button></div>';
  if (!d.apagar && !p) {
    var trava = '';
    h += '<label class="campo">Nome<input id="ev-n" placeholder="Ex.: Férias em família" value="' + esc(d.nome) + '"' + trava + '></label><div class="duas"><label class="campo">Início<input id="ev-i" type="date" value="' + esc(d.inicio) + '"' + trava + '></label><label class="campo">Fim<input id="ev-f" type="date" value="' + esc(d.fim) + '"' + trava + '></label></div>' +
      '<label class="campo">Vale para</label><div class="chips peq">' + ['Trindade', 'Thuany', 'Família'].map(function (q) { return '<button class="chip ' + (d.vp.indexOf(q) >= 0 ? 'ativo' : '') + '"' + (p ? ' disabled' : ' data-a="evVp"') + ' data-v="' + q + '">' + q + '</button>'; }).join('') + '</div>';
  }
  if (!p) {
    h += '<span class="suave" style="font-size:12px;line-height:1.45">Gastos de quem estiver marcado, com data no período, ganham o evento. A categoria continua normal e o repasse não muda. Antes de salvar, mostro os lançamentos que entram e os que saem.</span>' +
      '<button class="botao" data-a="verPreviaEvento">Ver os lançamentos</button><button class="botao sec" data-a="fecharFolha">Cancelar</button>';
    return folha(h);
  }
  var renomeou = d.antigo && !d.apagar && d.nome !== d.antigo;
  if (d.apagar) h += '<span class="suave" style="font-size:13px;line-height:1.45">O evento sai da lista. Categoria, valor e repasse dos gastos não mudam; só o selo, nos que ficarem desmarcados.</span>';
  h += '<div class="previa-ren">';
  if (p.entram.length) h += '<b>Entram no evento (' + p.entram.length + ') · desmarque os que não fazem parte</b>' + p.entram.map(function (x) { return linhaEv(x, d.marc[x.ref], x.evento ? 'hoje em ' + esc(x.evento) : ''); }).join('');
  if (p.saem.length) h += '<b style="margin-top:8px">' + (d.apagar ? 'Têm este evento (' + p.saem.length + ') · marcados ficam com o selo' : 'Ficam fora do período (' + p.saem.length + ') · perdem o selo, a não ser que você marque') + '</b>' +
    p.saem.map(function (x) { return linhaEv(x, d.marc[x.ref], d.marc[x.ref] ? 'fica com o selo' : '<span style="color:#A32D2D">perde o selo</span>'); }).join('');
  if (p.ficam.length) h += '<b style="margin-top:8px">Continuam no evento (' + p.ficam.length + ')' + (renomeou ? ' · o selo muda para ' + esc(d.nome) : '') + ' · desmarque para tirar o selo</b>' +
    p.ficam.map(function (x) { return linhaEv(x, d.marc[x.ref], d.marc[x.ref] ? '' : '<span style="color:#A32D2D">perde o selo</span>'); }).join('');
  if (!p.entram.length && !p.saem.length && !p.ficam.length) h += '<span class="suave">Nenhum lançamento com data ' + (d.apagar ? 'tem este evento.' : 'neste período, de quem está marcado.') + '</span>';
  h += '</div>' + (p.incompleto ? '<div class="aviso" style="font-size:12px">A busca parou no limite de tempo: a lista pode estar incompleta.</div>' : '');
  var nm = Object.keys(d.marc).length;
  h += '<button class="botao" data-a="salvarEventoNovo">' + (d.apagar ? 'Apagar o evento' : d.antigo ? 'Salvar mudanças' : 'Criar evento') + '</button><button class="botao sec" data-a="fecharFolha">Cancelar</button>';
  folha(h);
  if (rol) { var el = document.querySelector('.folha .previa-ren'); if (el) el.scrollTop = rol; }
}
function aplicarEventoEd() {
  var d = S.evEd, p = d.previa, ref = function (x) { return { destino: x.destino, ano: x.ano, linha: x.linha }; };
  var renomeou = d.antigo && !d.apagar && d.nome !== d.antigo, mac = d.macro || {};
  ref = function (x) { return { destino: x.destino, ano: x.ano, linha: x.linha, macro: mac[x.ref] || '' }; };
  var mudouMacro = function (x) { return (mac[x.ref] || '') !== (x.macro || ''); };
  // grava o selo (com a macro) nos marcados que entram, nos que continuam se o nome ou a macro mudou, e nos que saem mas você quis manter
  var marcar = p.entram.filter(function (x) { return d.marc[x.ref]; }).map(ref)
    .concat(d.apagar ? [] : p.saem.filter(function (x) { return d.marc[x.ref] && (renomeou || mudouMacro(x)); }).map(ref))
    .concat(p.ficam.filter(function (x) { return d.marc[x.ref] && (renomeou || mudouMacro(x)); }).map(ref));
  var desmarcar = p.saem.filter(function (x) { return !d.marc[x.ref]; }).concat(p.ficam.filter(function (x) { return !d.marc[x.ref]; })).map(ref);
  var novo = d.apagar ? null : { nome: d.nome, inicio: d.inicio, fim: d.fim, valePara: d.vp };
  fecharFolha();
  comCarga(d.apagar ? 'Apagando…' : 'Salvando o evento…', api('aplicarEvento', { antigo: d.antigo, novo: novo, marcar: marcar, desmarcar: desmarcar })).then(function (r) {
    S.config.eventos = r.eventos; S.evEd = null; S.lanc = null; S.evDet = null; limparCachePainel();
    toast((d.apagar ? 'Evento apagado' : d.antigo ? 'Evento salvo' : 'Evento criado') + (r.feitos ? ' · ' + plural(r.feitos, 'lançamento atualizado', 'lançamentos atualizados') : '') + (r.faltaram ? ' · ' + r.faltaram + ' ficaram para depois (tempo esgotado): abra o evento de novo' : '') + '.');
    render();
  }, function () { render(); });
}
var salvarCfgTimer = null, cfgPendente = {};
/** Renomear categoria pessoal: 1) nome novo, 2) "ver o que muda" lista os gastos com caixinhas (desmarcados ficam com o nome antigo). */
function abrirRenomearPessoal(quem, de) { S.renPes = { quem: quem, de: de, para: '', linhas: null, marcadas: {} }; desenharRenomearPessoal(); }
function desenharRenomearPessoal() {
  var d = S.renPes, onde = d.quem === 'trindade' ? 'aba Pessoal Trindade' : 'gastos da Thuany guardados no app';
  var h = '<h3>Renomear ' + esc(d.de) + ' · ' + (d.quem === 'trindade' ? 'Trindade' : 'Thuany') + '</h3><label class="campo">Novo nome<input id="rp-n" value="' + esc(d.para || d.de) + '"' + (d.linhas ? ' disabled' : '') + '></label>' +
    '<span class="suave" style="font-size:12px">Para criar subcategoria, use " · " (ex.: "Alimentação fora · Lanche").</span>';
  if (!d.linhas) h += '<button class="botao" data-a="verPreviaRen">Ver o que muda</button>';
  else {
    var n = Object.keys(d.marcadas).length;
    h += '<div class="previa-ren"><b>' + (d.linhas.length ? plural(d.linhas.length, 'gasto usa', 'gastos usam') + ' "' + esc(d.de) + '" na ' + onde + '. Desmarque o que deve ficar com o nome antigo.' : 'Nenhum gasto usa esse nome ainda: só a lista muda.') + '</b>' +
      d.linhas.map(function (l) {
        return '<label class="pr-lin"><input type="checkbox" data-a="marcarRen" data-v="' + l.linha + '"' + (d.marcadas[l.linha] ? ' checked' : '') + '><span>' + (l.data ? esc(String(l.data).slice(0, 5)) + ' · ' : '') + esc(l.descricao) + '</span>' + (l.valor != null ? '<b>' + brl(l.valor) + '</b>' : '') + '</label>';
      }).join('') + '</div><button class="botao" data-a="aplicarRen">Renomear' + (d.linhas.length ? ' (' + plural(n, 'gasto', 'gastos') + ')' : '') + '</button>';
  }
  folha(h + '<button class="botao sec" data-a="fecharFolha">Cancelar</button>');
}
/** "Unificar categorias" (item 14): de → para de cada um, com quantos gastos mudam; desmarque o que não quiser. */
function desenharUnificar() {
  var u = S.unif, quem = { trindade: 'Trindade', thuany: 'Thuany' };
  var h = '<h3>Unificar categorias pessoais</h3><span class="suave" style="font-size:12.5px;line-height:1.4">Os mesmos nomes para os dois; o que separava vocês vira subcategoria. Desmarque o que não quiser trocar.</span>';
  ['trindade', 'thuany'].forEach(function (q) {
    var l = u.previa.filter(function (p) { return p.quem === q; }); if (!l.length) return;
    h += '<div class="previa-ren"><b>' + quem[q] + '</b>' + l.map(function (p) {
      var k = q + '|' + p.de;
      return '<label class="pr-lin"><input type="checkbox" data-a="marcarUnif" data-v="' + esc(k) + '"' + (u.pular[k] ? '' : ' checked') + '><span>' + esc(p.de) + ' → <b>' + esc(p.para) + '</b></span><small>' + plural(p.linhas, 'gasto', 'gastos') + '</small></label>';
    }).join('') + '</div>';
  });
  if (!u.previa.length) h += '<span class="suave">Nada para trocar: as categorias já estão unificadas.</span>';
  folha(h + (u.previa.length ? '<button class="botao" data-a="aplicarUnif">Unificar</button>' : '') + '<button class="botao sec" data-a="fecharFolha">Cancelar</button>');
}
/** Nova categoria pessoal: nome e, se quiser, dentro de qual categoria (vira subcategoria "Pai · Nome"). */
function camposNovaCat(lista) {
  var pais = []; lista.forEach(function (c) { var p = c.split(' · ')[0]; if (pais.indexOf(p) < 0) pais.push(p); });
  pais.sort(function (a, b) { return a.localeCompare(b, 'pt'); });
  return '<label class="campo">Nome<input id="nc-n" placeholder="Ex.: Viagens"></label><label class="campo">Dentro de (opcional)<select id="nc-pai"><option value="">— categoria principal —</option>' +
    pais.map(function (p) { return '<option>' + esc(p) + '</option>'; }).join('') + '</select></label><span class="suave" style="font-size:12px">Escolhendo "dentro de", ela vira subcategoria (ex.: Alimentação fora · Lanche).</span>';
}
function nomeNovaCat() { var n = document.getElementById('nc-n').value.trim(), p = document.getElementById('nc-pai').value; return n ? (p ? p + ' · ' + n : n) : ''; }
function listaCatThu() { return (S.config.categoriasThuany || (S.painel && S.painel.pessoalThuany && S.painel.pessoalThuany.categoriasLista) || []).slice(); }
var cfgAoSalvar = [];
/** Cópia dos Ajustes como vieram do servidor: ao salvar listas, o servidor aplica só a diferença (o outro aparelho pode ter mudado no meio). */
function baseCfg() { try { S.cfgBase = JSON.parse(JSON.stringify(S.config || {})); } catch (e) { S.cfgBase = null; } }
/** A escolha no item é diferente do que a regra sugeriu (então dá para lembrar a nova). */
/** Regra no formato atual (as antigas de pessoal guardavam a categoria pessoal em "categoria"). */
function regraCli(r) { var o = Object.assign({}, r || {}); if (o.pessoa && o.pessoa !== 'Família' && o.catPessoal == null) { o.catPessoal = o.categoria || ''; o.categoria = ''; } return o; }
function difereDaRegra(i) { var s = i.sug0 || {}; return (i.pessoa || '') !== s.pessoa || (i.categoria || '') !== s.categoria; }

function salvarCfg(parcial, aoTerminar) {
  Object.assign(cfgPendente, parcial); Object.assign(S.config, parcial);
  if (aoTerminar) cfgAoSalvar.push(aoTerminar);
  clearTimeout(salvarCfgTimer);
  salvarCfgTimer = setTimeout(function () {
    var d = cfgPendente, cbs = cfgAoSalvar; cfgPendente = {}; cfgAoSalvar = [];
    var MESC = ['regrasAprendidas', 'nomesThuany', 'palavrasThuany', 'palavrasPessoais', 'investimentos', 'investimentosPct'], ant = {};
    MESC.forEach(function (k) { if (k in d && S.cfgBase && k in S.cfgBase) ant[k] = S.cfgBase[k]; }); if (Object.keys(ant).length) d._antes = ant;
    api('salvarConfig', d).then(function (c) { var fam = S.config.categoriasFamilia; S.config = c; S.config.categoriasFamilia = fam; baseCfg(); if (cbs.length) cbs.forEach(function (f) { f(true); }); else toast('Ajustes salvos'); })
      .catch(function (e) { cbs.forEach(function (f) { f(false); }); toast('Não salvou: ' + e.message); });
  }, aoTerminar ? 0 : 700);
}

// ------------------------------------------------------------------ folha (janela)

function folha(html) { fecharFolha(); var f = document.createElement('div'); f.className = 'fundo'; f.id = 'fundo'; f.innerHTML = '<div class="folha" role="dialog">' + html + '</div>'; document.body.appendChild(f); }
function fecharFolha() { var f = document.getElementById('fundo'); if (f) f.remove(); }

// ------------------------------------------------------------------ eventos

var ACOES = {
  abrirSub: function (el) { var n = el.getAttribute('data-v'); S.abertosSub = S.abertosSub || {}; S.abertosSub[n] = !S.abertosSub[n]; render(); },
  classThu: function () { abrirClassificar('thuany'); },
  classTri: function () { abrirClassificar('trindade'); },
  fecharCl: function () { if (mudancasCl().n && !confirm('Sair sem salvar as mudanças?')) return; S.cl = null; render(); },
  clQuem: function (el) { var q = el.getAttribute('data-v'); if (q === S.cl.d.quem) return; if (mudancasCl().n && !confirm('Trocar de pessoa sem salvar as mudanças?')) return; S.cl = null; abrirClassificar(q); },
  clAbrir: function (el) { var l = el.getAttribute('data-v'), g = S.cl.d.grupos.filter(function (x) { return x.loja === l; })[0], ab = S.cl.abertos[l] != null ? S.cl.abertos[l] : g && g.itens.length <= 3; S.cl.abertos[l] = !ab; render(); },
  clAntigos: function () { abrirClassificar(S.cl.d.quem, true); },
  clSalvar: function () { salvarCl(false); },
  clConfirmar: function () { salvarCl(true); },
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
    folha('<h3>Nome amigável</h3><span class="suave" style="font-size:12.5px">Na fatura: ' + esc(l[k].padrao) + '</span>' +
      '<label class="campo">Nome na planilha da Thuany<input id="nt-nome" value="' + esc(l[k].nome) + '"></label>' +
      '<button class="botao" data-a="salvarNomeTh" data-v="' + k + '">Salvar</button><button class="botao sec" data-a="fecharFolha">Cancelar</button>');
  },
  salvarNomeTh: function (el) {
    var l = (S.config.nomesThuany || []).map(function (x) { return Object.assign({}, x); }), k = +el.getAttribute('data-v');
    var n = String((document.getElementById('nt-nome') || {}).value || '').trim(); if (!n) { toast('Escreva o nome.'); return; }
    l[k].nome = n; fecharFolha();
    salvarCfg({ nomesThuany: l }, function (ok) { if (ok) toast('✓ Nome salvo'); render(); }); render();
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
  verLanc: function (el) { S.aba = 'lancamentos'; S.lancFiltro = { origem: 'Todos', pessoa: 'Todas', grupo: el.getAttribute('data-v'), busca: '' }; render(); window.scrollTo(0, 0); },
  irEnviar: function () { S.envioRef = S.ref; S.aba = 'enviar'; S.fixos = null; S.rascSit = null; render(); window.scrollTo(0, 0); },
  desfazer: function () {
    comCarga('Conferindo o último lançamento…', api('desfazer', { simular: true })).then(function (u) {
      S.loteDesfazer = u.lote;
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
    comCarga('Desfazendo…', api('desfazer', { simular: false, lote: S.loteDesfazer })).then(function (u) {
      toast('Desfeito: ' + u.itens.length + ' linha(s) apagada(s)' + (u.voltaramAoRascunho ? ' · ' + u.voltaramAoRascunho + ' de volta à revisão' : '') + '.');
      S.lanc = null; S.rascSit = null; render();
    }, function () { });
  },
  filtroFonte: function (el) {
    var f = el.getAttribute('data-v'), r = S.rev;
    if (!f) r.filtro = null;
    else { var F = filtroRev(); r.filtro = r.filtro || F; r.filtro[f] = !r.filtro[f]; if (fontesRev().every(function (x) { return r.filtro[x]; })) r.filtro = null; }
    render();
  },
  selLanc: function () { var r = S.rev; r.selLanc = r.selLanc ? null : {}; render(); },
  selTodosLanc: function () {
    var r = S.rev; r.selLanc = r.selLanc || {};
    document.querySelectorAll('.item.lr:not([hidden]) .ck-lanc').forEach(function (c) { r.selLanc[c.getAttribute('data-v')] = 1; });
    render();
  },
  limparPeriodo: function () { S.rev.deLanc = S.rev.ateLanc = ''; render(); },
  redefVarios: function () {
    var r = S.rev, ks = Object.keys(r.selLanc || {}); if (!ks.length) return;
    var itens = ks.map(function (k) { return r.lancados[+k]; });
    var mistura = itens.some(function (i) { return /^(SAN|DEB)$/.test(fonteDaChave(i)); }) && itens.some(function (i) { return !/^(SAN|DEB)$/.test(fonteDaChave(i)); });
    if (mistura) { toast('Selecione só itens da Thuany (SAN/DÉB) ou só do Trindade (XP/NU): as opções são diferentes.'); return; }
    abrirRedefinir({ item: itens[0], chave: itens[0].chave, revAno: r.ano, revMes: r.mes, varios: itens });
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
      '<label class="campo">Categoria macro da viagem<select id="er-ma">' + opcoesMacros(i.macro || macroSugerida(i.nome || i.estabelecimento, i.categoria)) + '</select></label></div>' +
      '<button class="botao" data-a="salvarEventoRev">Salvar</button><button class="botao sec" data-a="fecharFolha">Cancelar</button>');
  },
  salvarEventoRev: function () {
    var i = S.evRev; i.evento = document.getElementById('er-ev').value; i.macro = i.evento ? document.getElementById('er-ma').value : '';
    i.eventoManual = true; i.macroManual = true; fecharFolha(); mudouItem(i); render();
  },
  eventoLanc: function () {
    var i = S.lanc.itens.filter(function (x) { return x.id === S.lancAberto; })[0]; if (!i) return; S.evLanc = i;
    folha('<h3>Evento · ' + esc(semParcelaUnica(i.descricao)) + '</h3><div class="duas"><label class="campo">Evento<select id="el-ev">' + opcoesEventos(i.evento) + '</select></label>' +
      '<label class="campo">Categoria macro da viagem<select id="el-ma">' + opcoesMacros(i.macro || macroSugerida(i.descricao, i.categoria)) + '</select></label></div>' +
      '<button class="botao" data-a="salvarEventoLanc">Salvar</button><button class="botao sec" data-a="fecharFolha">Cancelar</button>');
  },
  salvarEventoLanc: function () {
    var i = S.evLanc, ev = document.getElementById('el-ev').value, ma = ev ? document.getElementById('el-ma').value : ''; fecharFolha();
    comCarga('Salvando…', api('definirEvento', { destino: i.destino, ano: S.ref.ano, linha: i.linha, evento: ev, macro: ma })).then(function (r) { toast('Feito · ' + r.alcance); S.lanc = null; render(); }, function () { });
  },
  editarGrupoLanc: function (el) {
    var l = (S.gruposTela || {})[el.getAttribute('data-v')]; if (!l || !l.length) return;
    iniciarEditar(l[0], S.ref); S.ed.alcance = 'todas'; S.ed.grupo = l.length; desenharEditar();
  },
  abrirGrupoLanc: function (el) { var k = el.getAttribute('data-v'); S.lancGrAb = S.lancGrAb || {}; S.lancGrAb[k] = !S.lancGrAb[k]; render(); },
  editarTudo: function () { var i = S.lanc.itens.filter(function (x) { return x.id === S.lancAberto; })[0]; if (i) iniciarEditar(i, S.ref); },
  editarDe: function (el) { var p = el.getAttribute('data-v').split('|'); editarLancamentoEm(p[0], +p[1], +p[2], { ano: +p[3], mes: +p[4] }); },
  editarLancado: function (el) {
    var r = S.rev, x = r.lancados[+el.getAttribute('data-v')], ref = { ano: r.ano, mes: r.mes };
    comCarga('Abrindo o lançamento…', api('localizarLancamento', { chave: x.chave })).then(function (l) { editarLancamentoEm(l.destino, l.ano, l.linha, ref); }, function () { render(); });
  },
  novaAprendida: function () { S.raPessoa = null; S.raTexto = null; S.raIdx = null; formRegraAprendida(null); },
  editarAprendida: function (el) { S.raPessoa = null; S.raTexto = null; S.raIdx = +el.getAttribute('data-v'); formRegraAprendida(S.raIdx); },
  raPessoa: function (el) { var t = document.getElementById('ra-padrao'); S.raTexto = t ? t.value : null; S.raPessoa = el.getAttribute('data-v'); formRegraAprendida(S.raIdx); },
  salvarAprendida: function (el) {
    var txt = String((document.getElementById('ra-padrao') || {}).value || '').trim().replace(/^\*|\*$/g, ''), cEl = document.getElementById('ra-cat');
    var pes = S.raPessoa || (S.raIdx != null ? S.config.regrasAprendidas[S.raIdx].pessoa : 'Família');
    if (txt.length < 3) { toast('Escreva pelo menos 3 letras do nome.'); return; }
    var pEl = document.getElementById('ra-catp'), velha = S.raIdx != null ? S.config.regrasAprendidas[S.raIdx] : null;
    var nova = { padrao: '*' + txt.toUpperCase() + '*', pessoa: pes, categoria: cEl ? cEl.value : '', catPessoal: pEl ? pEl.value : '' };
    if (velha && velha.origem) nova.origem = velha.origem;
    if (velha && velha.nome && pes === velha.pessoa) nova.nome = velha.nome;
    if (pes === 'Família' && !nova.categoria) { toast('Escolha a categoria da família.'); return; }
    var l = (S.config.regrasAprendidas || []).slice(); if (S.raIdx != null) l[S.raIdx] = nova; else l.push(nova);
    fecharFolha(); S.raPessoa = null; S.raTexto = null; salvarCfg({ regrasAprendidas: l }); render();
  },
  edAlcance: function (el) { lerEditar(); S.ed.alcance = el.getAttribute('data-v'); desenharEditar(); },
  salvarPendentes: function () { salvarPendentes(); },
  descartarPendentes: function () { S.pendentes = []; guardarPendentes(); S.lanc = null; render(); },
  edPessoa: function (el) { lerEditar(); var p = el.getAttribute('data-v'); if (p !== S.ed.pessoa) { S.ed.pessoa = p; S.ed.cat = p === S.ed.pessoa0 ? S.ed.cat0 : ''; } desenharEditar(); },
  salvarTudo: salvarEditar,
  pessoaLanc: function (el) { S.edPessoa = el.getAttribute('data-v'); editarLanc('pessoa'); },
  tentarDeNovo: function (el) { delete S.falhou[el.getAttribute('data-v')]; S.erro = null; render(); },
  limparGrupo: function () { S.lancFiltro.grupo = null; render(); },
  abrirLojas: function () { S.ajLojas = true; S.lojas = null; delete S.falhou.lojas; render(); window.scrollTo(0, 0); },
  fecharLojas: function () { S.ajLojas = false; render(); window.scrollTo(0, 0); },
  filtroLojas: function (el) { S.lojasFiltro = el.getAttribute('data-v'); S.lojaOk = null; render(); },
  juntarLojas: function (el) {
    var id = +el.getAttribute('data-v'), g = S.lojas.grupos[id];
    var nome = String((document.getElementById('lj-nome-' + id) || {}).value || '').trim(), cat = (document.getElementById('lj-cat-' + id) || {}).value || '';
    if (!nome) { toast('Escreva o nome da loja.'); return; }
    var y = window.scrollY;
    comCarga('Juntando…', api('juntarLojas', { chaves: g.entradas.map(function (e) { return e.chave; }), nome: nome, categoria: cat })).then(function () {
      g.entradas.forEach(function (e) { e.nome = nome; e.categoria = cat; }); g.nome = nome; g.categoria = cat; g.conflito = false;
      S.lojaOk = g.id; S.lanc = null; render(); window.scrollTo(0, y);
    });
  },
  radarAbrir: function (el) { S.radarSalvo = null; var v = el.getAttribute('data-v'); S.radarDe = S.aba === 'radar' ? S.radarDe : S.aba; S.radarAno = v === 'todos' ? 'todos' : +v; S.aba = 'radar'; render(); window.scrollTo(0, 0); },
  radarVoltar: function () { S.radarSalvo = null; S.aba = S.radarDe || 'lancamentos'; render(); window.scrollTo(0, 0); },
  radarAnoSel: function (el) { var v = el.getAttribute('data-v'); S.radarAno = v === 'todos' ? 'todos' : +v; render(); },
  radarAbrirGrupo: function (el) { var id = el.getAttribute('data-v'); S.radarAbertos = S.radarAbertos || {}; S.radarAbertos[id] = !S.radarAbertos[id]; var y = window.scrollY; render(); window.scrollTo(0, y); },
  radarSalvarTudo: function () { radarSalvarTudo(); },
  radarTentar: function () { S.radarFalhou = 0; S.radarCarregando = false; buscarRadar(); render(); },
  radarLimpar: function () { S.radarEsc = {}; render(); },
  abrirRadar: function (el) {
    var p = el.getAttribute('data-v').split('|'), ref = { ano: +p[0], mes: +p[1] };
    editarLancamentoEm(p[2], +p[3], +p[4], ref);
  },
  filtroOrigem: function (el) { S.lancFiltro.origem = el.getAttribute('data-v'); render(); },
  filtroPessoa: function (el) { S.lancFiltro.pessoa = el.getAttribute('data-v'); render(); },
  abrirLanc: function (el, ev) { if (ev.target.closest('[data-a="editarLanc"]')) return; var id = el.getAttribute('data-v'); S.lancAberto = S.lancAberto === id ? null : id; render(); },
  editarLanc: function (el) { S.edPessoa = null; editarLanc(el.getAttribute('data-v')); },
  salvarEdicao: function (el) { salvarEdicao(el.getAttribute('data-v')); },
  escolherChip: function (el) { el.parentNode.querySelectorAll('.chip').forEach(function (c) { c.classList.remove('ativo'); }); el.classList.add('ativo'); },
  fecharFolha: fecharFolha,
  limparArq: function (el, ev) { ev.preventDefault(); var t = el.getAttribute('data-v'); if (t === 'prints' || t === 'maisPrints') S.envio[t] = []; else S.envio[t] = null; render(); },
  lerFontes: lerFontes,
  abrirRevisao: function () { abrirRevisao(false); },
  okRepetida: function () { S.rev.okRepetida = true; render(); },
  conferirParcelas: function () {
    var ano = (S.painel && S.painel.ref.ano) || S.ref.ano;
    comCarga('Conferindo parcelas e faturas…', api('conferirParcelas', { ano: ano })).then(function (r) {
      render();
      var ROT = { fatura: 'Fatura lançada duas vezes', repetida: 'Parcela repetida', duas: 'Duas compras iguais', faltando: 'Parcela faltando', ordem: 'Número fora de ordem', parou: 'Parou antes do fim' };
      var grupos = {}; r.alertas.forEach(function (a) { (grupos[a.tipo] = grupos[a.tipo] || []).push(a); });
      folha('<h3>Conferir parcelas e faturas</h3><span class="suave" style="font-size:13px;line-height:1.45">' + (Number(ano) - 1) + ' e ' + ano + ' na aba ANO (XP). ' + (r.alertas.length ? plural(r.alertas.length, 'ponto para conferir', 'pontos para conferir') + '.' : 'Tudo em ordem.') + '</span>' +
        '<div class="previa-ren">' + Object.keys(ROT).filter(function (t) { return grupos[t]; }).map(function (t) {
          return '<b style="margin-top:6px">' + ROT[t] + ' (' + grupos[t].length + ')</b>' + grupos[t].map(function (a) {
            return '<div class="pr-lin" style="grid-template-columns:minmax(0,1fr)"><span><b>' + esc(nomeBonito(a.nome || '')) + '</b><br><small style="white-space:normal">' + esc(a.texto) + '</small></span></div>'; }).join('');
        }).join('') + '</div><button class="botao sec" data-a="fecharFolha">Fechar</button>');
    }, function () { render(); });
  },
  verLeitura: function (el) {
    var f = el.getAttribute('data-v');
    abrirRevisao(false).then(function () { if (!S.rev) return; S.rev.filtro = {}; S.rev.filtro[f] = 1; S.rev.mostrarLeitura = true; S.rev.soLeitura = true; render(); window.scrollTo(0, 0); });
  },
  revCompleta: function () { S.rev.soLeitura = false; S.rev.filtro = null; render(); window.scrollTo(0, 0); },
  mudarLancados: function (el) {
    var f = el.getAttribute('data-v'), r = S.envioRef || S.ref;
    S.ref = { ano: r.ano, mes: r.mes }; S.lanc = null; S.aba = 'lancamentos';
    S.lancFiltro = { origem: { XP: 'XP', SAN: 'Santander', DEB: 'Débito', NU: 'Nubank' }[f] || 'Todos', pessoa: 'Todas', grupo: null };
    render(); window.scrollTo(0, 0);
  },
  sairRevisao: function () { if (S.rev) { S.rev.soLeitura = false; S.rev.filtro = null; } salvarRascunho(); S.aba = 'enviar'; S.rascSit = null; S.resultado = null; render(); window.scrollTo(0, 0); },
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
      '<div class="duas"><label class="campo">Valor<input id="rp-v" inputmode="decimal" value="' + num(f ? f.valor : Math.abs(r.final), 2) + '"></label><label class="campo">Data<input id="rp-d" type="date" value="' + (f && /^\d{2}\/\d{2}\/\d{4}$/.test(f.data || '') ? f.data.split('/').reverse().join('-') : hojeISO()) + '"></label></div>' +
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
  porque: function (el) { abrirPorque(el.getAttribute('data-v')); },
  revNuPessoa: function (el) { var p = el.getAttribute('data-v').split(':'), i = S.rev.nu.itens[+p[0]]; if (i.pessoa !== p[1]) { i.pessoa = p[1]; i.categoria = ''; i.mexido = true; } mudouItem(i); render(); },
  revPessoa: function (el) { var p = el.getAttribute('data-v').split(':'); var i = S.rev.thuany.itens[+p[0]]; i.pessoa = p[1]; mudouItem(i); render(); },
  lancarRev: function () { lancarRev(false); },   // (o clique passaria o botão como 1º argumento e viraria "só concluir")
  irPendente: function () {
    if (S.rev) S.rev.filtro = null;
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
    comCarga(lig ? 'Ligando a leitura automática…' : 'Desligando…', api('configurarLeituraAuto', { ligar: lig })).then(function (e) {
      S.emailEstado = e; S.rascSit = null;
      var ch = e.checagem, achou = ch && ch.achados ? ch.achados.filter(function (a) { return a.estado === 'lido' || a.estado === 'fila'; }).length : 0;
      toast(!lig ? 'Leitura automática desligada.' : ch && ch.erro ? 'Ligada, mas a primeira checagem falhou: veja o aviso.' : 'Leitura automática ligada. Já chequei agora: ' + (achou ? plural(achou, 'arquivo novo', 'arquivos novos') : 'nada novo') + '.');
      render(); }, function () { render(); });
  },
  catPesQuem: function (el) { S.catPesQuem = el.getAttribute('data-v'); render(); },
  novaCatThu: function () {
    folha('<h3>Nova categoria · Thuany</h3>' + camposNovaCat(listaCatThu()) + '<button class="botao" data-a="salvarCatThu">Criar</button><button class="botao sec" data-a="fecharFolha">Cancelar</button>');
  },
  salvarCatThu: function () {
    var n = nomeNovaCat(); if (!n) { toast('Dê um nome.'); return; }
    if (listaCatThu().some(function (c) { return c.toLowerCase() === n.toLowerCase(); })) { toast('Já existe.'); return; }
    fecharFolha(); salvarCfg({ categoriasThuany: listaCatThu().concat([n]) }); render();
  },
  tirarCatThu: function (el) {
    var n = el.getAttribute('data-v'), pt = S.painel && S.painel.pessoalThuany, c = pt ? (pt.categorias.filter(function (x) { return x.nome === n; })[0] || { itens: [] }).itens.length : 0;
    if (!confirm('Tirar "' + n + '" da lista da Thuany?' + (c ? ' ' + c + (c > 1 ? ' gastos deste mês ficam' : ' gasto deste mês fica') + ' sem categoria.' : ''))) return;
    salvarCfg({ categoriasThuany: listaCatThu().filter(function (x) { return x !== n; }) }); render();
  },
  catThuAdd: function () {
    var el = document.getElementById('novaCatThu'), n = el && el.value.trim(); if (!n) return;
    var l = listaCatThu(); if (l.some(function (c) { return c.toLowerCase() === n.toLowerCase(); })) { toast('Já existe.'); return; }
    salvarCfg({ categoriasThuany: l.concat([n]) }); render();
  },
  catThuDel: function (el) { var n = el.getAttribute('data-v'); salvarCfg({ categoriasThuany: listaCatThu().filter(function (c) { return c !== n; }) }); render(); },
  salvarFixo: salvarFixo,
  editarFixo: function (el) { S.editFixo = el.getAttribute('data-v') || null; render(); },
  vedEditar: function (el) {
    S.vedAberto = el.getAttribute('data-v'); S.vedEstado = null; render();
    var i = document.getElementById('ved-in'); if (i) { i.focus(); i.select(); }
  },
  vedCancelar: function () { S.vedAberto = null; render(); },
  vedSalvar: function (el) {
    var id = el.getAttribute('data-v'), inp = document.getElementById('ved-in'), txt = inp ? inp.value.trim() : '', c = S.config, o = {};
    var n = txt === '' ? null : lerValor(txt);
    if (id === 'remetentes') {
      var lst = txt.split(/[\s,;]+/).map(function (x) { return x.toLowerCase(); }).filter(String);
      if (lst.some(function (x) { return !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x); })) { toast('E-mail inválido'); return; }
      o.remetentesEmail = lst;
    } else if (id === 'invMes') {
      var k = S.ref.ano + '-' + String(S.ref.mes).padStart(2, '0'), inv = Object.assign({}, c.investimentos || {});
      if (n == null) delete inv[k]; else if (n >= 0) inv[k] = n; else { toast('Valor inválido'); return; }
      o.investimentos = inv;
    } else {
      if (!(n >= 0)) { toast('Valor inválido'); return; }
      if (id === 'parteTrindadeInvest') { if (n > 100) { toast('Use de 0 a 100%'); return; } o.parteTrindadeInvest = n; }
      else if (/^fixo:/.test(id)) { var l = c.fixosCasa.map(function (f) { return Object.assign({}, f); }); l[+id.split(':')[1]].valor = n; o.fixosCasa = l; }
      else o[id] = n;
    }
    S.vedAberto = null; S.vedEstado = { id: id, st: 'salvando' }; render();
    limparCachePainel();
    salvarCfg(o, function (ok) {
      if (ok && S.painel && S.painel.ref) { limparCachePainel(); S.painel = Object.assign({}, S.painel, { ref: { ano: 0, mes: 0 } }); }   // o painel recalcula ao abrir
      S.vedEstado = ok ? { id: id, st: 'ok' } : null; if (S.aba === 'ajustes') render();
      setTimeout(function () { if (S.vedEstado && S.vedEstado.id === id) { S.vedEstado = null; if (S.aba === 'ajustes') render(); } }, 3000);
    });
  },
  editarInvest: function () { S.aba = 'ajustes'; render(); window.scrollTo(0, 0); },
  editarLista: function (el) { var id = el.getAttribute('data-v'); S.listasEd = S.listasEd || {}; S.listasEd[id] = !S.listasEd[id]; render(); },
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
    fecharFolha(); comCarga('Vendo onde ' + rotuloCat(de) + ' aparece…', api('renomearCategoria', { de: de, para: para, simular: true })).then(function (p) {
      render(); S.renFam = { de: de, para: para };
      var tot = p.lojas.length + p.thuany.reduce(function (s, t) { return s + t.linhas; }, 0);
      folha('<h3>' + esc(rotuloCat(de)) + ' → ' + esc(rotuloCat(para)) + '</h3><span class="suave" style="font-size:13px;line-height:1.45">Categoria da família é um quadro só no Relatorio: o nome muda junto em todo lugar. Para tirar só alguns gastos desta categoria, use "Mudar categoria" no gasto (Lançamentos) ou crie outra categoria.</span>' +
        '<div class="previa-ren">' + (p.lojas.length ? '<div class="pr-lin" style="grid-template-columns:minmax(0,1fr) auto"><span><b>Dicionário (Val_Unicos)</b> · ' + esc(p.lojas.slice(0, 12).join(', ')) + (p.lojas.length > 12 ? ' e mais ' + (p.lojas.length - 12) : '') + '</span><b>' + plural(p.lojas.length, 'loja', 'lojas') + '</b></div>' : '') +
        p.thuany.map(function (t) { return '<div class="pr-lin" style="grid-template-columns:minmax(0,1fr) auto"><span>Planilha da Thuany · ' + esc(t.aba) + '</span><b>' + plural(t.linhas, 'linha', 'linhas') + '</b></div>'; }).join('') +
        (p.ajustes ? '<div class="pr-lin" style="grid-template-columns:minmax(0,1fr) auto"><span>Ajustes do app (contas fixas, palavras-chave, regras)</span><b>' + p.ajustes + '</b></div>' : '') +
        (!tot && !p.ajustes ? '<div class="pr-lin"><span class="suave">Nenhum gasto usa esta categoria ainda: só o nome da lista muda.</span></div>' : '') + '</div>' +
        '<button class="botao" data-a="confirmarRenomearCat">Renomear em todo lugar</button><button class="botao sec" data-a="fecharFolha">Cancelar</button>');
    }, function () { });
  },
  confirmarRenomearCat: function () {
    var de = S.renFam.de, para = S.renFam.para;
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
  repAba: function (el) { S.repAba = el.getAttribute('data-v') === 'detalhes' ? 'detalhes' : 'resumo'; render(); },
  eventosSep: function (el) { S.eventosSeparados = el.getAttribute('data-v') === '1'; render(); },
  abrirPes: function (el) { var n = el.getAttribute('data-v'); S.abertosPes = S.abertosPes || {}; S.abertosPes[n] = !S.abertosPes[n]; render(); },
  novaCatPes: function () {
    folha('<h3>Nova categoria · Trindade</h3>' + camposNovaCat(catsPessoais()) + '<button class="botao" data-a="salvarCatPes">Criar</button><button class="botao sec" data-a="fecharFolha">Cancelar</button>');
  },
  salvarCatPes: function () {
    var n = nomeNovaCat(); if (!n) { toast('Dê um nome.'); return; }
    if (catsPessoais().some(function (c) { return c.toLowerCase() === n.toLowerCase(); })) { toast('Já existe.'); return; }
    fecharFolha(); salvarCfg({ categoriasPessoais: catsPessoais().concat([n]) }); render();
  },
  tirarCatPes: function (el) {
    var n = el.getAttribute('data-v');
    if (!confirm('Tirar "' + n + '" da lista? Os gastos que já estão com ela continuam assim na aba Pessoal Trindade.')) return;
    salvarCfg({ categoriasPessoais: catsPessoais().filter(function (c) { return c !== n; }) }); render();
  },
  renomearCatPes: function (el) { abrirRenomearPessoal('trindade', el.getAttribute('data-v')); },
  renomearCatThu: function (el) { abrirRenomearPessoal('thuany', el.getAttribute('data-v')); },
  verPreviaRen: function () {
    var d = S.renPes, para = document.getElementById('rp-n').value.trim();
    if (!para || para === d.de) { toast('Digite o nome novo.'); return; }
    d.para = para;
    comCarga('Procurando onde "' + d.de + '" é usada…', api('renomearPessoalComPrevia', { quem: d.quem, de: d.de, para: para, simular: true })).then(function (r) {
      d.linhas = r.linhas; d.marcadas = {}; r.linhas.forEach(function (l) { d.marcadas[l.linha] = 1; }); desenharRenomearPessoal();
    }, function () { });
  },
  marcarRen: function (el) { var d = S.renPes, k = el.getAttribute('data-v'); if (d.marcadas[k]) delete d.marcadas[k]; else d.marcadas[k] = 1; desenharRenomearPessoal(); },
  aplicarRen: function () {
    var d = S.renPes, linhas = Object.keys(d.marcadas).map(Number); fecharFolha();
    comCarga('Renomeando…', api('renomearPessoalComPrevia', { quem: d.quem, de: d.de, para: d.para, linhas: linhas })).then(function (r) {
      var fam = S.config.categoriasFamilia; S.config = r.config; S.config.categoriasFamilia = fam; baseCfg();
      toast(plural(r.trocados, 'gasto atualizado', 'gastos atualizados') + '.'); limparCachePainel(); render();
    }, function () { render(); });
  },
  atualizarDados: function () {
    comCarga('Lendo as planilhas de novo…', api('atualizarDados', {})).then(function () {
      limparCachePainel(); S.lanc = null; S.evDet = null; S.fixos = null; S.rascSit = null; S.cats = null;
      var r = S.ref; return api('painel', { ano: r.ano, mes: r.mes, etapa: 'completo' }).then(function (p) { S.painel = p; guardarPainel(p); toast('Dados atualizados.'); render(); });
    }).then(null, function () { render(); });
  },
  pessoasThu: function () {
    comCarga('Procurando os nomes nas duas planilhas…', api('renomearPessoasThuany', { simular: true })).then(function (r) {
      render();
      if (r.jaFeito) { S.config.pessoasThuanyNovas = true; toast('Já estava feito.'); render(); return; }
      var tf = r.linhas.reduce(function (s, l) { return s + l.familia; }, 0), ts = r.linhas.reduce(function (s, l) { return s + l.soTrindade; }, 0);
      folha('<h3>Pessoa na planilha da Thuany</h3><span class="suave" style="font-size:13px;line-height:1.45">Na mesma passada: <b>Trindade → Família</b> (' + tf + ' linhas) e <b>Só Trindade → Trindade</b> (' + ts + ' linhas). Os valores não mudam; o rateio e o repasse continuam iguais.</span>' +
        '<div class="previa-ren">' + r.linhas.map(function (l) { return '<div class="pr-lin" style="grid-template-columns:minmax(0,1fr) auto"><span>' + esc(l.aba) + '</span><b>' + l.familia + ' família · ' + l.soTrindade + ' só do Trindade</b></div>'; }).join('') +
        r.formulas.map(function (f) { return '<div class="pr-lin" style="grid-template-columns:minmax(0,1fr)"><span><b>Fórmula ' + esc(f.planilha) + ' · ' + esc(f.aba) + '!' + esc(f.celula) + '</b><br><small style="white-space:normal;overflow-wrap:anywhere">' + esc(f.para.length > 160 ? f.para.slice(0, 160) + '…' : f.para) + '</small></span></div>'; }).join('') + '</div>' +
        (r.atencao.length ? '<div class="aviso" style="font-size:12px">Estas fórmulas citam "Trindade" mas não vou mexer (não filtram a coluna Pessoa da Thuany): ' + r.atencao.map(function (a) { return esc(a.planilha + ' · ' + a.aba + '!' + a.celula); }).join(', ') + '. Confira se alguma deveria mudar.</div>' : '') +
        '<button class="botao" data-a="aplicarPessoasThu">Trocar os nomes</button><button class="botao sec" data-a="fecharFolha">Cancelar</button>');
    }, function () { });
  },
  aplicarPessoasThu: function () {
    fecharFolha(); comCarga('Trocando os nomes…', api('renomearPessoasThuany', { simular: false })).then(function (r) {
      S.config.pessoasThuanyNovas = true; limparCachePainel();
      toast('Feito: ' + r.linhas.reduce(function (s, l) { return s + l.familia + l.soTrindade; }, 0) + ' linhas e ' + plural(r.formulas.length, 'fórmula', 'fórmulas') + '.'); render();
    }, function () { render(); });
  },
  unificarCats: function () {
    comCarga('Montando a prévia…', api('unificarCategorias', { simular: true })).then(function (r) { S.unif = { previa: r.previa, pular: {} }; desenharUnificar(); }, function () { });
  },
  marcarUnif: function (el) { var k = el.getAttribute('data-v'); if (S.unif.pular[k]) delete S.unif.pular[k]; else S.unif.pular[k] = 1; desenharUnificar(); },
  aplicarUnif: function () {
    var pular = Object.keys(S.unif.pular); fecharFolha();
    comCarga('Unificando as categorias…', api('unificarCategorias', { pular: pular })).then(function (r) {
      var fam = S.config.categoriasFamilia; S.config = r.config; S.config.categoriasFamilia = fam; baseCfg();
      toast('Pronto: ' + plural(r.trocadosTrindade, 'gasto do Trindade', 'gastos do Trindade') + ' e ' + plural(r.trocadosThuany, 'gasto da Thuany', 'gastos da Thuany') + ' com o nome novo.'); limparCachePainel(); render();
    }, function () { render(); });
  },
  novoEvento: function () { S.evEd = { antigo: '', nome: '', inicio: '', fim: '', vp: [], previa: null, marc: {} }; desenharEvento(); },
  editarEvento: function (el) { var e = S.config.eventos[+el.getAttribute('data-v')]; S.evEd = { antigo: e.nome, nome: e.nome, inicio: e.inicio, fim: e.fim, vp: valePara(e).slice(), previa: null, marc: {} }; desenharEvento(); },
  evVp: function (el) { var d = S.evEd, q = el.getAttribute('data-v'), k = d.vp.indexOf(q); lerCamposEvento(); if (k >= 0) d.vp.splice(k, 1); else d.vp.push(q); desenharEvento(); },
  verPreviaEvento: function () {
    var d = S.evEd; lerCamposEvento();
    if (!d.nome || !d.inicio || !d.fim || d.fim < d.inicio) { toast('Preencha nome, início e fim (fim depois do início).'); return; }
    if (!d.vp.length) { toast('Marque para quem o evento vale.'); return; }
    previaEvento({ nome: d.nome, inicio: d.inicio, fim: d.fim, valePara: d.vp });
  },
  mudarEvento: function () { S.evEd.previa = null; desenharEvento(); },
  salvarEventoNovo: function () { aplicarEventoEd(); },
  alternarChip: function (el) { el.classList.toggle('ativo'); },

  tirarMacro: function (el) { var l = macrosViagem().slice(); l.splice(+el.getAttribute('data-v'), 1); salvarCfg({ macrosViagem: l }); render(); },
  novaMacro: function () {
    folha('<h3>Nova categoria macro da viagem</h3><label class="campo">Nome<input id="nm-n" placeholder="Ex.: Aluguel de carro"></label><button class="botao" data-a="salvarMacro">Criar</button><button class="botao sec" data-a="fecharFolha">Cancelar</button>');
  },
  salvarMacro: function () {
    var n = document.getElementById('nm-n').value.trim(); if (!n) { toast('Dê um nome.'); return; }
    var l = macrosViagem().filter(function (x) { return x !== 'Outros'; }).concat([n, 'Outros']); fecharFolha(); salvarCfg({ macrosViagem: l }); render();
  },
  tirarEvento: function (el) { var e = S.config.eventos[+el.getAttribute('data-v')]; S.evEd = { antigo: e.nome, apagar: true, nome: e.nome, inicio: e.inicio, fim: e.fim, vp: valePara(e).slice(), previa: null, marc: {} }; previaEvento(null); },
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
function radarEscolher(chave, cat) {
  S.radarEsc = S.radarEsc || {}; if (cat) S.radarEsc[chave] = cat; else delete S.radarEsc[chave];
  var y = window.scrollY; render(); window.scrollTo(0, y);
}
var MUDANCAS = {
  radarCatItem: function (el) { radarEscolher(el.getAttribute('data-v'), el.value); },
  radarCat: function (el) { radarEscolher(el.getAttribute('data-v'), el.value); },
  evMacroEd: function (el) { S.evEd.macro[el.getAttribute('data-v')] = el.value; },
  evMarca: function (el) { var r = el.getAttribute('data-v'); if (el.checked) S.evEd.marc[r] = 1; else delete S.evEd.marc[r]; desenharEvento(true); },

  clNome: function (el) { S.cl.nomes[el.getAttribute('data-v')] = el.value.trim(); render(); },
  clItem: function (el) { var r = el.getAttribute('data-v'); S.cl.sel[r] = Object.assign({}, S.cl.sel[r], { item: el.value.trim() }); render(); },
  clCat: function (el) { var r = el.getAttribute('data-v'); S.cl.sel[r] = Object.assign({}, S.cl.sel[r], { cat: el.value }); render(); },
  clEv: function (el) { var r = el.getAttribute('data-v'), it = itemClPorRef(r); S.cl.sel[r] = Object.assign({}, S.cl.sel[r], { ev: el.value, ma: el.value ? ((S.cl.sel[r] || {}).ma || (it && it.macro) || macroSugerida(it ? it.descricao : '', it ? it.categoria : '')) : '' }); render(); },
  clMa: function (el) { var r = el.getAttribute('data-v'); S.cl.sel[r] = Object.assign({}, S.cl.sel[r], { ma: el.value }); render(); },
  clLoja: function (el) {
    var c = S.cl, loja = el.getAttribute('data-v'), g = c.d.grupos.filter(function (x) { return x.loja === loja; })[0];
    if (el.value === '__varias') return;
    // troca da loja: marca os gastos que mudariam (os que você escolheu um a um ficam de fora)
    var marc = {}; g.itens.forEach(function (it) { if (!(c.sel[it.ref] && c.sel[it.ref].cat != null) && (it.categoria || '') !== el.value) marc[it.ref] = 1; });
    if (g.itens.length === 1) { c.sel[g.itens[0].ref] = Object.assign({}, c.sel[g.itens[0].ref], { cat: el.value }); delete c.trocas[loja]; }
    else c.trocas[loja] = { cat: el.value, marcados: marc };
    render();
  },
  clMarca: function (el) { var p = el.getAttribute('data-v'), i = p.indexOf('|'), loja = p.slice(0, i), ref = p.slice(i + 1), t = S.cl.trocas[loja]; if (el.checked) t.marcados[ref] = 1; else delete t.marcados[ref]; render(); },
  marcarLanc: function (el) { var r = S.rev, k = el.getAttribute('data-v'); if (el.checked) r.selLanc[k] = 1; else delete r.selLanc[k]; render(); },
  deLanc: function (el) { S.rev.deLanc = el.value; render(); },
  ateLanc: function (el) { S.rev.ateLanc = el.value; render(); },

  mesPainel: function (el) { var p = el.value.split('-'); trocarMesPainel(+p[0], +p[1]); },
  mesLanc: function (el) { var p = el.value.split('-'); S.lanc = null; trocarMesPainel(+p[0], +p[1]); },
  mesEnvio: function (el) { var p = el.value.split('-'); definirMes({ ano: +p[0], mes: +p[1] }); render(); },
  arquivo: aoEscolherArquivo,
  revXP: function (el) { var p = el.getAttribute('data-v').split(':'), i = S.rev.xp.itens[+p[0]]; i[p[1]] = el.value; mudouItem(i); if (p[1] === 'categoria') render(); },
  revThNome: function (el) { var i = S.rev.thuany.itens[+el.getAttribute('data-v')]; i.nome = el.value.trim(); i.nomeSugerido = false; mudouItem(i); },
  revTh: function (el) { var p = el.getAttribute('data-v').split(':'), i = S.rev.thuany.itens[+p[0]]; i[p[1]] = el.value; mudouItem(i); render(); },
  revItem: function (el) { var p = el.getAttribute('data-v').split(':'), r = S.rev, i = (p[0] === 'xp' ? r.xp : p[0] === 'th' ? r.thuany : r.nu).itens[+p[1]]; i.item = el.value.trim(); mudouItem(i); },
  revNu: function (el) { var p = el.getAttribute('data-v').split(':'), i = S.rev.nu.itens[+p[0]]; i[p[1]] = el.value; i.mexido = true; if (p[1] === 'evento') i.eventoManual = true; mudouItem(i); render(); },
  revEv: function (el) {
    var p = el.getAttribute('data-v').split(':'), lista = { xp: S.rev.xp, th: S.rev.thuany, nu: S.rev.nu }[p[0]].itens, i = lista[+p[1]];
    i[p[2]] = el.value; i[p[2] + 'Manual'] = true;
    if (p[2] === 'evento') { i.macroManual = false; i.macro = el.value ? macroSugerida(i.nome || i.estabelecimento || i.descricao, i.categoria) : ''; }
    if (p[0] === 'nu') i.mexido = true;
    mudouItem(i); render();
  },
  revNuNome: function (el) { var i = S.rev.nu.itens[+el.getAttribute('data-v')]; i.nome = el.value.trim(); mudouItem(i); },
  revLembrarNu: function (el) { var i = S.rev.nu.itens[+el.getAttribute('data-v')]; i.lembrar = el.checked; mudouItem(i); },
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
var DIGITA = {
  lancBusca: function (el) {
    S.lancFiltro.busca = el.value; clearTimeout(S.tBusca);
    S.tBusca = setTimeout(function () {
      var pos = el.selectionStart; render();
      var n = document.getElementById('lanc-busca'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) { } }
    }, 180);
  },
  buscaLanc: function (el) {
    var q = norm(el.value); S.rev.buscaLanc = el.value;
    document.querySelectorAll('.item.lr').forEach(function (it) { it.hidden = !!q && it.getAttribute('data-busca').indexOf(q) < 0; });
    document.querySelectorAll('.dia-lanc').forEach(function (d) { var k = d.getAttribute('data-dia'); d.hidden = !document.querySelector('.item.lr[data-dia-de="' + k + '"]:not([hidden])'); });
  }
};
document.addEventListener('input', function (ev) { var el = ev.target.closest('[data-d]'); if (el && DIGITA[el.getAttribute('data-d')]) DIGITA[el.getAttribute('data-d')](el); });
document.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' && ev.target.id === 'ved-in') { var b = document.querySelector('[data-a=vedSalvar]'); if (b) b.click(); } if (ev.key === 'Escape' && ev.target.id === 'ved-in') ACOES.vedCancelar(); });
document.addEventListener('change', function (ev) { if (S.ed && /^ed-(nome|cat)$/.test(ev.target.id || '')) { lerEditar(); desenharEditar(); return; }
   var el = ev.target.closest('[data-c]'); if (el && MUDANCAS[el.getAttribute('data-c')]) MUDANCAS[el.getAttribute('data-c')](el); });
// cabeçalho compacto ao rolar
window.addEventListener('scroll', function () { var r = window.scrollY > 48; if (r !== document.body.classList.contains('rolou')) document.body.classList.toggle('rolou', r); }, { passive: true });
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
  if (!S.pendentes) lerPendentes();
  var app = document.getElementById('app');
  if (!S.usuario) {
    if (S.ocupado || S.erro) { app.className = ''; app.innerHTML = '<div class="tela">' + (S.ocupado ? caixaCarga() : '') + caixaErro() + (S.erro ? '<button class="botao" onclick="location.reload()">Tentar de novo</button>' : '') + '</div>'; }
    return;
  }
  var telas = { painel: telaPainel, lancamentos: telaLancamentos, radar: telaRadar, enviar: telaEnviar, revisao: telaRevisao, manual: telaManual, ajustes: telaAjustes };
  var estreita = S.aba !== 'painel', duas = S.aba === 'ajustes' || S.aba === 'manual';   // no computador, Ajustes e Manual em duas colunas
  app.className = 'com-nav';
  app.innerHTML = nav() + '<main class="tela' + (estreita ? ' estreita' : '') + (duas ? ' duas' : '') + ((S.pendentes || []).length ? ' com-pend' : '') + '">' + (telas[S.aba] || telaPainel)() + '</main>' + barraPendentes();
  if (S.aba === 'revisao') listrar(app);
  if (S.aba === 'ajustes') marcarListasRemoviveis(app);
  equilibrarGrade(app);
  rolarBarras(app);
  buscarRadar();
}
/** Painel da família no computador: os quadros seguem a ordem do celular e cada um vai para a coluna mais baixa no momento. */
function equilibrarGrade(raiz) {
  var g = (raiz || document).querySelector('.grade-o'); if (!g) return;
  var cols = g.querySelectorAll('.gcol'), larga = window.matchMedia('(min-width: 960px)').matches;
  var itens = Array.prototype.slice.call(g.querySelectorAll('.gi')).sort(function (a, b) { return a.getAttribute('data-ord') - b.getAttribute('data-ord'); });
  itens.forEach(function (n) { cols[0].appendChild(n); });   // a ordem do celular: tudo na primeira coluna
  if (!larga) return;
  itens.forEach(function (n) { n.parentNode.removeChild(n); });
  itens.forEach(function (n) {
    var alvo = cols[1].offsetHeight < cols[0].offsetHeight ? cols[1] : cols[0];
    alvo.appendChild(n);
  });
  rolarBarras(g);
}
try { window.matchMedia('(min-width: 960px)').addEventListener('change', function () { equilibrarGrade(document); }); } catch (e) { }
/** Listas dos Ajustes: o × de tirar só aparece depois de tocar em "Editar lista" (evita apagar com um toque perdido). */
function marcarListasRemoviveis(raiz) {
  S.listasEd = S.listasEd || {};
  Array.prototype.forEach.call(raiz.querySelectorAll('.card'), function (c, idx) {
    if (!c.querySelector('.ajuste .x[data-a^="tirar"]')) return;
    var id = 'L' + idx, ed = !!S.listasEd[id], cab = c.querySelector('.cab');
    c.classList.add('lista-rem'); if (ed) c.classList.add('editando');
    if (cab) cab.insertAdjacentHTML('beforeend', '<button class="chip peq-chip lista-ed" data-a="editarLista" data-v="' + id + '">' + (ed ? 'Pronto' : 'Editar lista') + '</button>');
  });
}

// ------------------------------------------------------------------ visão anual
/* Visão anual (chave Mês | Ano no topo do painel). As contas de cada quadro são feitas aqui,
   a partir das tabelas por ano/mês que o servidor manda (Anual.gs), para trocar comparações sem voltar ao servidor. */

/** Anos com dados (pelos meses que o app conhece) e o rótulo: "2026 (até nov)", "2024 (mai–dez)". */
function anosDisponiveis() {
  var por = {};
  (S.meses || []).forEach(function (m) { if (m.ano * 100 + m.mes <= (S.ultimo || S.ref).ano * 100 + (S.ultimo || S.ref).mes) (por[m.ano] = por[m.ano] || []).push(m.mes); });
  return Object.keys(por).map(Number).sort(function (a, b) { return b - a; }).map(function (a) {
    var ms = por[a].sort(function (x, y) { return x - y; }), ini = ms[0], fim = ms[ms.length - 1];
    return { ano: a, rotulo: a + (ini > 1 && fim < 12 ? ' (' + MES3[ini - 1] + '–' + MES3[fim - 1] + ')' : fim < 12 ? ' (até ' + MES3[fim - 1] + ')' : ini > 1 ? ' (' + MES3[ini - 1] + '–dez)' : '') };
  });
}
/** O botão único do topo: [Mês | Ano] + o mês (ou o ano) escolhido. */
function seletorMesAno(ref) {
  var ano = S.modoPainel === 'ano';
  var sel = ano ? '<span class="ma-txt">' + (S.anoSel || ref.ano) + '</span><select data-c="anoPainel" aria-label="Ano">' + anosDisponiveis().map(function (a) {
    return '<option value="' + a.ano + '"' + (a.ano === (S.anoSel || ref.ano) ? ' selected' : '') + '>' + esc(a.rotulo) + '</option>'; }).join('') + '</select>'
    : '<span class="ma-txt">' + MES3[ref.mes - 1] + (ref.ano !== new Date().getFullYear() ? '/' + String(ref.ano).slice(2) : '') + '</span>' + seletorMes('mesPainel', ref, [mesDeHoje()]).replace('class="seletor-mes"', 'class="ma-select"');
  return '<div class="mesano"><button class="ma-seg' + (ano ? '' : ' ativo') + '" data-a="modoPainel" data-v="mes">Mês</button><button class="ma-seg' + (ano ? ' ativo' : '') + '" data-a="modoPainel" data-v="ano">Ano</button>' +
    '<label class="ma-sel">' + sel + '<span class="ma-seta" aria-hidden="true">▾</span></label></div>';
}

// ------------------------------------------------------------------ contas
function anCfg() { return S.anCmp = S.anCmp || { modo: 'ano', periodo: 'mesmo', ipca: false }; }
function anIpcaRef(A) { var ks = Object.keys(A.ipca || {}).sort(); return ks[ks.length - 1]; }
/** Fator para trazer o valor do mês (a, m) a preços do último IPCA conhecido. */
function anFator(A, a, m) {
  if (!anCfg().ipca) return 1;
  var memo = A._fat = A._fat || {}, k = a * 100 + m; if (memo[k] != null) return memo[k];
  var ks = Object.keys(A.ipca || {}).sort(), f = 1, ch = a + '-' + String(m).padStart(2, '0');
  ks.forEach(function (x) { if (x > ch) f *= 1 + A.ipca[x] / 100; });
  return memo[k] = f;
}
/** Meses de cada ano que entram na conta: "mesmo período" = os meses do ano escolhido que o outro ano também tem. */
function anMeses(A, a) {
  var cob = A.cobertura[a] || [];
  if (anCfg().periodo === 'inteiro' || a === A.ano) return cob;
  var base = A.cobertura[A.ano] || [];
  return cob.filter(function (m) { return base.indexOf(m) >= 0; });
}
function anMesesY(A) {   // do ano escolhido: no "mesmo período" contra um ano, só os meses que o outro também tem
  var base = A.cobertura[A.ano] || [];
  if (anCfg().periodo === 'inteiro' || anCfg().modo === 'todos') return base;
  var o = A.cobertura[A.ano - 1] || [];
  return o.length ? base.filter(function (m) { return o.indexOf(m) >= 0; }) : base;
}
function anSomaMes(A, mat, a, m, filtro) {
  var o = ((mat || {})[a] || {})[m] || {}, t = 0;
  Object.keys(o).forEach(function (c) { if (!filtro || filtro(c)) t += o[c]; });
  return t * anFator(A, a, m);
}
function anTotal(A, mat, a, meses, filtro) { return meses.reduce(function (s, m) { return s + anSomaMes(A, mat, a, m, filtro); }, 0); }
function anQuem() { return S.visao === 'trindade' ? 'Trindade' : S.visao === 'thuany' ? 'Thuany' : 'Família'; }
function anDeQuem() { return { 'Família': 'da família', Trindade: 'pessoal do Trindade', Thuany: 'pessoal da Thuany' }[anQuem()]; }
/** Matriz [ano][mês][categoria] de quem está escolhido: família, pessoal do Trindade (aba pessoal + PESSOAL da XP) ou da Thuany. */
function anMat(A, quem) {
  quem = quem || anQuem();
  if (quem === 'Família') return A.fam;
  if (quem === 'Thuany') return A.pessoal.Thuany;
  if (!A._tri) { A._tri = {}; [A.pessoal.Trindade, A.trindadeXP].forEach(function (M) { Object.keys(M || {}).forEach(function (a) { Object.keys(M[a]).forEach(function (m) { Object.keys(M[a][m]).forEach(function (c) {
    var o = ((A._tri[a] = A._tri[a] || {})[m] = A._tri[a][m] || {}); o[c] = (o[c] || 0) + M[a][m][c]; }); }); }); }); }
  return A._tri;
}
/** Grupo e subcategoria (os mesmos do painel do mês): família pelo agrupamento do painel; pessoal pelo "Pai · Sub". */
function anGrupo(A, c, quem) {
  if ((quem || anQuem()) === 'Família') { var g = (A.grupos || {})[c]; return g ? g : { grupo: rotuloCat(c), sub: rotuloCat(c) }; }
  var i = String(c).indexOf(' · '); return i < 0 ? { grupo: c, sub: '' } : { grupo: c.slice(0, i), sub: c.slice(i + 3) };
}
function anMesmo(a, b) { return String(a || '').toLowerCase() === String(b || '').toLowerCase(); }
/** "Grupo · Sub", ou só o grupo quando a subcategoria tem o mesmo nome (iFood, Compras, Lazer). */
function anNomeCat(A, c, quem) { var g = anGrupo(A, c, quem); return g.sub && !anMesmo(g.sub, g.grupo) ? g.grupo + ' · ' + g.sub : g.grupo; }
function anPorCat(A, a, meses, mat) {
  mat = mat || anMat(A);
  var out = {}; meses.forEach(function (m) { var o = ((mat[a] || {})[m]) || {}; Object.keys(o).forEach(function (c) { out[c] = (out[c] || 0) + o[c] * anFator(A, a, m); }); }); return out;
}
function anRotMeses(ms) { if (!ms.length) return 'sem dados'; return ms.length === 12 ? 'ano inteiro' : ms.length === 1 ? MES3[ms[0] - 1] : MES3[ms[0] - 1] + '–' + MES3[ms[ms.length - 1] - 1]; }
function anPct(a, b) { return b ? (a - b) / b : null; }
function txtPct(p) { return p == null ? '—' : (p > 0 ? '+' : '') + num(p * 100, 0) + '%'; }
function corPct(p, inverso) { if (p == null || Math.abs(p) < 0.005) return 'var(--suave)'; return (p > 0) !== !!inverso ? 'var(--alta)' : 'var(--baixa)'; }

// ------------------------------------------------------------------ tela
function telaAnual(h) {
  var Y = S.anoSel;
  h += '<div class="chips">' + [['familia', 'Família'], ['trindade', 'Trindade'], ['thuany', 'Thuany']].map(function (c) {
    return '<button class="chip ' + (S.visao === c[0] ? 'ativo' : '') + '" data-a="visao" data-v="' + c[0] + '">' + c[1] + '</button>';
  }).join('') + '</div>';
  if (!S.anual || S.anual.ano !== Y) {
    if (S.falhou.anual) return h + telaFalhou('anual');
    if (!S.ocupado) carregarUmaVez('anual', 'Juntando o ano de ' + Y + '…', function () { return api('anual', { ano: Y }); }, function (x) { S.anual = x; });
    return h + '<div class="carregando"><div class="roda"></div>Juntando o ano de ' + Y + '…</div>';
  }
  var A = S.anual, fam = anQuem() === 'Família'; A._fat = null;
  return h + caixaErro() + (fam ? faixaRadarPainelAno(Y) : '') + '<div class="grade"><div>' + anComparar(A) + anResumo(A) + anLinhas(A) + anSubiuCaiu(A) + anCategorias(A) + anDentro(A) + anCalor(A) + (fam ? anLojas(A) + anNovas(A) : '') + '</div><div>' +
    (fam ? anPessoas(A) : '') + anLadoALado(A) + anEventos(A) + (fam ? anParcelas(A) + anFixos(A) + anInflacao(A) + anGuardado(A) : '') + '</div></div>';
}
function anComparar(A) {
  var c = anCfg(), ms = anMesesY(A), cob = A.anos.filter(function (a) { return (A.cobertura[a] || []).length; });
  var chip = function (grupo, v, t) { return '<button class="chip ' + (c[grupo] === v ? 'ativo' : '') + '" data-a="anCmp" data-v="' + grupo + ':' + v + '">' + t + '</button>'; };
  return '<div class="card" style="gap:8px">' + cab('Comparar com', 'vale para todos os quadros', true) +
    '<div class="chips peq">' + chip('modo', 'ano', 'Ano anterior (' + (A.ano - 1) + ')') + chip('modo', 'todos', 'Todos os anos') + '</div>' +
    '<div class="chips peq">' + chip('periodo', 'mesmo', 'Mesmo período (' + anRotMeses(ms) + ')') + chip('periodo', 'inteiro', 'Ano inteiro') + '</div>' +
    '<label class="ajuste" style="border:0;padding:2px 0;min-height:0"><div class="meio"><span>Corrigir pela inflação (IPCA)</span><small>' + (A.ipcaErro ? 'não consegui buscar o IPCA agora' : 'valores a preços de ' + esc((anIpcaRef(A) || '').split('-').reverse().join('/'))) + '</small></div>' +
    '<input type="checkbox" class="sw" data-c="anIpca"' + (c.ipca ? ' checked' : '') + (A.ipcaErro ? ' disabled' : '') + '></label>' +
    '<span class="suave" style="font-size:12px;line-height:1.4">Dados: ' + cob.map(function (a) { return a + ' ' + anRotMeses(A.cobertura[a]); }).join(' · ') + '. ' +
    { 'Família': 'Família = XP da família + família da Thuany, sem pagamento do cartão e sem pessoais. Categorias antigas entram no nome atual.',
      Trindade: 'Pessoal do Trindade = aba pessoal (a partir de 2026) + PESSOAL da XP + o que a Thuany pagou só para o Trindade.',
      Thuany: 'Pessoal da Thuany = "Meu" na planilha da Thuany + pessoais da Thuany no cartão XP.' }[anQuem()] + '</span></div>';
}
function anResumo(A) {
  var Y = A.ano, ms = anMesesY(A), M = anMat(A), tY = anTotal(A, M, Y, ms), c = anCfg();
  var linhas = [];
  ms.forEach(function (m) { linhas.push({ m: m, v: anSomaMes(A, M, Y, m) }); });
  var maior = linhas.slice().sort(function (a, b) { return b.v - a.v; })[0], menor = linhas.slice().sort(function (a, b) { return a.v - b.v; })[0];
  var h = '<div class="card">' + cab('Resumo do ano', anDeQuem() + ' · ' + anRotMeses(ms) + ' de ' + Y, true) +
    '<div class="kpi-an"><div><small>Gasto ' + anDeQuem() + '</small><b>' + brl0(tY) + '</b></div><div><small>Média por mês</small><b>' + brl0(ms.length ? tY / ms.length : 0) + '</b></div></div>';
  var outros = c.modo === 'todos' ? A.anos.filter(function (a) { return a !== Y; }).reverse() : [Y - 1];
  outros.forEach(function (a) {
    var mo = c.modo === 'todos' && c.periodo === 'inteiro' ? A.cobertura[a] || [] : anMeses(A, a);
    if (!mo.length) { if ((A.cobertura[a] || []).length) h += '<div class="linha-valor"><span>' + a + '</span><span class="suave">sem meses em comum (só ' + anRotMeses(A.cobertura[a]) + ')</span></div>'; return; }
    var t = anTotal(A, M, a, mo), p = anPct(tY / Math.max(ms.length, 1), t / mo.length);
    h += '<div class="linha-valor"><span>' + a + ' <small class="suave">' + anRotMeses(mo) + ' · ' + brl0(t) + '</small></span><span>média ' + brl0(t / mo.length) + ' <b style="color:' + corPct(p) + '">' + txtPct(p) + '</b></span></div>';
  });
  if (maior) h += '<div class="linha-valor"><span>Mês mais caro</span><span>' + MES3[maior.m - 1] + ' · ' + brl0(maior.v) + '</span></div><div class="linha-valor"><span>Mês mais barato</span><span>' + MES3[menor.m - 1] + ' · ' + brl0(menor.v) + '</span></div>';
  return h + '<span class="suave" style="font-size:12px">A diferença compara a média por mês (anos com meses diferentes ficam justos).</span></div>';
}
var COR_ANOS = ['var(--marca)', '#378ADD', '#D85A30'];
function anLinhas(A) {
  var anos = anCfg().modo === 'todos' ? A.anos.slice() : [A.ano - 1, A.ano];
  anos = anos.filter(function (a) { return (A.cobertura[a] || []).length; });
  var M = anMat(A), ser = anos.map(function (a) { return (A.cobertura[a] || []).map(function (m) { return { m: m, v: anSomaMes(A, M, a, m) }; }); });
  var vals = [].concat.apply([], ser.map(function (s) { return s.map(function (p) { return p.v; }); })), max = Math.max.apply(null, [1].concat(vals)), min = Math.min.apply(null, vals.length ? vals : [0]);
  var passo = max > 20000 ? 5000 : max > 6000 ? 2000 : 1000, lo = Math.max(0, Math.floor(min * 0.9 / passo) * passo), hi = Math.ceil(max * 1.04 / passo) * passo;
  var W = 320, H = 150, x = function (m) { return 14 + (m - 1) * (W - 28) / 11; }, y = function (v) { return H - 18 - (v - lo) / Math.max(hi - lo, 1) * (H - 30); };
  var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="an-linhas" role="img" aria-label="Gasto por mês, ano contra ano">';
  for (var gv = lo; gv <= hi + 1; gv += passo) svg += '<line x1="10" x2="' + (W - 6) + '" y1="' + y(gv) + '" y2="' + y(gv) + '" stroke="var(--linha)" stroke-dasharray="3 3"/><text x="' + (W - 6) + '" y="' + (y(gv) - 3) + '" text-anchor="end" font-size="9" fill="var(--suave)">' + num(gv / 1000, 0) + ' mil</text>';
  for (var m = 1; m <= 12; m++) svg += '<text x="' + x(m) + '" y="' + (H - 4) + '" text-anchor="middle" font-size="9" fill="var(--suave)">' + mesCap(MES3[m - 1]) + '</text>';
  ser.forEach(function (s, i) {
    var cor = COR_ANOS[Math.min(anos.length - 1 - i, 2)];
    svg += '<polyline fill="none" style="stroke:' + cor + '" stroke-width="' + (i === anos.length - 1 ? 2.5 : 1.8) + '" stroke-linejoin="round" points="' + s.map(function (p) { return x(p.m) + ',' + y(p.v); }).join(' ') + '"/>';
    s.forEach(function (p) { svg += '<circle cx="' + x(p.m) + '" cy="' + y(p.v) + '" r="2.4" style="fill:' + cor + '"><title>' + MES3[p.m - 1] + '/' + anos[i] + ': ' + brl0(p.v) + '</title></circle>'; });
  });
  svg += '</svg>';
  var leg = anos.map(function (a, i) { var cor = COR_ANOS[Math.min(anos.length - 1 - i, 2)]; return '<span><i style="background:' + cor + '"></i>' + a + '</span>'; }).join('');
  return '<div class="card">' + cab('Mês a mês, ano contra ano', 'gasto ' + anDeQuem() + (anCfg().ipca ? ' · corrigido pelo IPCA' : ''), true) + svg + '<div class="leg-an">' + leg + '</div></div>';
}
function anDeltas(A) {
  var Y = A.ano, ms = anMesesY(A), mo = anMeses(A, Y - 1), a = anPorCat(A, Y, ms), b = anPorCat(A, Y - 1, mo);
  var fy = ms.length ? 1 / ms.length : 0, fo = mo.length ? 1 / mo.length : 0;   // por mês, para comparar períodos diferentes
  return Object.keys(Object.assign({}, a, b)).map(function (c) { var va = (a[c] || 0), vb = (b[c] || 0); return { c: c, a: va, b: vb, d: va * fy - vb * fo, p: anPct(va * fy, vb * fo) }; });
}
function anSubiuCaiu(A) {
  if (!(A.cobertura[A.ano - 1] || []).length) return '';
  var Y = A.ano, ds = anDeltas(A).filter(function (x) { return Math.abs(x.d) >= 5; }), sub = ds.filter(function (x) { return x.d > 0; }).sort(function (a, b) { return b.d - a.d; }).slice(0, 5),
    cai = ds.filter(function (x) { return x.d < 0; }).sort(function (a, b) { return a.d - b.d; }).slice(0, 5);
  var nome = function (c) { return anNomeCat(A, c); };
  var lin = function (x) { return '<div class="cmp-an"><div class="linha-valor"><span>' + esc(nome(x.c)) + '</span><span><b style="color:' + corPct(x.p) + '">' + (x.d > 0 ? '+' : '−') + brl0(Math.abs(x.d)) + '/mês</b> <small class="suave">' + (x.p == null ? (x.b ? '' : 'nova') : txtPct(x.p)) + '</small></span></div>' +
    '<small class="suave">' + (Y - 1) + ': ' + (x.b ? brl0(x.b) : 'nada') + ' · ' + Y + ': ' + brl0(x.a) + '</small></div>'; };
  return '<div class="card">' + cab('O que mais subiu e caiu', anDeQuem() + ' · diferença da média por mês · ' + Y + ' × ' + (Y - 1), true) +
    '<b class="sub-an">Subiu</b>' + (sub.map(lin).join('') || '<span class="suave">nada subiu</span>') + '<b class="sub-an">Caiu</b>' + (cai.map(lin).join('') || '<span class="suave">nada caiu</span>') + '</div>';
}
/** Categorias ano × ano por grupo (os mesmos do painel do mês); tocar no grupo abre as subcategorias. Mostra sempre os dois anos. */
function anCategorias(A) {
  var Y = A.ano, temAnt = (A.cobertura[Y - 1] || []).length, ds = anDeltas(A).filter(function (x) { return x.a || x.b; });
  var ms = anMesesY(A), mo = anMeses(A, Y - 1), fy = ms.length ? 1 / ms.length : 0, fo = mo.length ? 1 / mo.length : 0;
  var G = {}; ds.forEach(function (x) { var g = anGrupo(A, x.c), o = G[g.grupo] = G[g.grupo] || { g: g.grupo, a: 0, b: 0, subs: [] }; o.a += x.a; o.b += x.b; o.subs.push({ nome: g.sub || g.grupo, a: x.a, b: x.b }); });
  var gs = Object.keys(G).map(function (k) { var o = G[k]; o.p = anPct(o.a * fy, o.b * fo); o.subs.sort(function (a, b) { return b.a - a.a; }); return o; }).sort(function (a, b) { return (a.g === 'Sem categoria') - (b.g === 'Sem categoria') || b.a - a.a || b.b - a.b; });
  var max = Math.max.apply(null, [1].concat(gs.map(function (x) { return Math.max(x.a, x.b); })));
  S.anCatsAbertas = S.anCatsAbertas || false; S.anGrAb = S.anGrAb || {};
  var lista = S.anCatsAbertas ? gs : gs.slice(0, 10);
  var vals = function (a, b, p) { return '<span class="dois-an"><b>' + brl0(a) + '</b>' + (temAnt ? (b ? '<small class="suave">' + (Y - 1) + ': ' + brl0(b) + '</small><b style="color:' + corPct(p) + '">' + txtPct(p) + '</b>' : '<small class="suave">nada em ' + (Y - 1) + '</small>') : '') + '</span>'; };
  return '<div class="card">' + cab('Categorias ano × ano', anDeQuem() + ' · ' + (temAnt ? anRotMeses(ms) + ' de ' + Y + ' × ' + (Y - 1) : anRotMeses(ms) + ' de ' + Y), true) +
    (temAnt ? '<div class="leg-an"><span><i style="background:var(--marca)"></i>' + Y + '</span><span><i style="background:var(--marca);opacity:.38"></i>' + (Y - 1) + '</span></div>' : '') +
    lista.map(function (x) {
      var abre = x.subs.length > 1 || (x.subs[0] && !anMesmo(x.subs[0].nome, x.g)), ab = abre && S.anGrAb[x.g];
      return '<div class="cat-an' + (abre ? ' abre' : '') + '"' + (abre ? ' data-a="anGrupo" data-v="' + esc(x.g) + '" role="button" aria-expanded="' + !!ab + '"' : '') + '>' +
        '<div class="linha-valor"><span>' + (abre ? '<span class="seta-an">' + (ab ? '▾' : '▸') + '</span>' : '') + esc(x.g) + '</span>' + vals(x.a, x.b, x.p) + '</div>' +
        '<span class="trilho"><i style="width:' + Math.round(x.a / max * 100) + '%"></i></span>' + (temAnt ? '<span class="trilho ant"><i style="width:' + Math.round(x.b / max * 100) + '%"></i></span>' : '') + '</div>' +
        (ab ? '<div class="subs-an">' + x.subs.map(function (u) { return '<div class="linha-valor"><span>' + esc(u.nome) + '</span>' + vals(u.a, u.b, anPct(u.a * fy, u.b * fo)) + '</div>'; }).join('') + '</div>' : '');
    }).join('') + (gs.length > 10 ? '<button class="chip" data-a="anCatsTodas">' + (S.anCatsAbertas ? 'Mostrar só as 10 maiores' : 'Ver as ' + gs.length + ' categorias') + '</button>' : '') +
    (temAnt ? '<span class="suave" style="font-size:12px">Valores do período; a porcentagem compara a média por mês. Toque numa categoria com ▸ para ver as subcategorias.</span>' : '') + '</div>';
}
function anDentro(A) {
  var Y = A.ano, ms = anMesesY(A), M = anMat(A), fam = anQuem() === 'Família', cats = Object.keys(anPorCat(A, Y, ms)).sort(function (a, b) { return rotuloCat(a).localeCompare(rotuloCat(b), 'pt'); });
  if (!cats.length) return '';
  var c = S.anCat && cats.indexOf(S.anCat) >= 0 ? S.anCat : cats[0];
  var f = function (x) { return x === c; }, max = 1, barras = [];
  for (var m = 1; m <= 12; m++) { var a = (A.cobertura[Y] || []).indexOf(m) >= 0 ? anSomaMes(A, M, Y, m, f) : null, b = (A.cobertura[Y - 1] || []).indexOf(m) >= 0 ? anSomaMes(A, M, Y - 1, m, f) : null; barras.push([a, b]); max = Math.max(max, a || 0, b || 0); }
  var lojas = !fam ? [] : Object.keys(A.lojas[Y] || {}).filter(function (l) { return A.lojas[Y][l].c === c; }).map(function (l) { var L = A.lojas[Y][l]; return { l: l, t: ms.reduce(function (s, m) { return s + (L.m[m] || 0) * anFator(A, Y, m); }, 0) }; })
    .filter(function (x) { return x.t > 0; }).sort(function (a, b) { return b.t - a.t; }).slice(0, 6);
  var tot = anTotal(A, M, Y, ms, f), mo = anMeses(A, Y - 1), totO = anTotal(A, M, Y - 1, mo, f);
  return '<div class="card">' + cab('Por dentro da categoria', anDeQuem() + ' · mês a mês · ' + Y + ' × ' + (Y - 1), true) +
    '<select data-c="anCat" class="seletor-largo">' + cats.map(function (x) { return '<option value="' + esc(x) + '"' + (x === c ? ' selected' : '') + '>' + esc(anNomeCat(A, x)) + '</option>'; }).join('') + '</select>' +
    '<div class="barras-an">' + barras.map(function (b, i) { return '<div>' + (b[1] != null ? '<span class="ba" style="height:' + Math.round(b[1] / max * 100) + '%" title="' + MES3[i] + '/' + (Y - 1) + ': ' + brl0(b[1]) + '"></span>' : '') + (b[0] != null ? '<span class="by" style="height:' + Math.round(b[0] / max * 100) + '%" title="' + MES3[i] + '/' + Y + ': ' + brl0(b[0]) + '"></span>' : '') + '<small>' + mesCap(MES3[i]) + '</small></div>'; }).join('') + '</div>' +
    '<div class="leg-an"><span><i style="background:var(--marca)"></i>' + Y + '</span><span><i style="background:var(--marca);opacity:.38"></i>' + (Y - 1) + '</span></div>' +
    '<div class="linha-valor"><span>' + anRotMeses(ms) + ' de ' + Y + '</span><b>' + brl0(tot) + ' · média ' + brl0(ms.length ? tot / ms.length : 0) + '</b></div>' +
    (mo.length ? '<div class="linha-valor"><span class="suave">' + anRotMeses(mo) + ' de ' + (Y - 1) + '</span><span class="suave">' + brl0(totO) + ' · média ' + brl0(totO / mo.length) + '</span></div>' : '') +
    (lojas.length ? '<b class="sub-an">Onde</b>' + lojas.map(function (x) { return '<div class="linha-valor"><span>' + esc(nomeBonito(x.l)) + '</span><span>' + brl0(x.t) + '</span></div>'; }).join('') : '') + '</div>';
}
function anCalor(A) {
  var Y = A.ano, cob = A.cobertura[Y] || [], tot = anPorCat(A, Y, cob), cats = Object.keys(tot).sort(function (a, b) { return tot[b] - tot[a]; }).slice(0, 10);
  if (!cats.length) return '';
  var h = '<div class="card">' + cab('Mapa de calor', anDeQuem() + ' · as 10 maiores categorias · cor mais forte = mês mais caro (dentro da categoria)', true) + '<div class="calor"><span></span>' +
    MES3.map(function (m) { return '<small>' + mesCap(m) + '</small>'; }).join('');
  cats.forEach(function (c) {
    var vs = []; for (var m = 1; m <= 12; m++) vs.push(cob.indexOf(m) >= 0 ? anSomaMes(A, anMat(A), Y, m, function (x) { return x === c; }) : null);
    var vv = vs.filter(function (v) { return v != null; }), mx = Math.max.apply(null, [1].concat(vv)), mn = Math.min.apply(null, vv.length ? vv : [0]);
    var gc = anGrupo(A, c); h += '<span class="calor-nome">' + esc(gc.sub && !anMesmo(gc.sub, gc.grupo) ? gc.sub : gc.grupo) + '</span>' + vs.map(function (v, i) {
      return v == null ? '<i class="vazio"></i>' : '<i style="background:var(--marca);opacity:' + (0.12 + 0.88 * (mx > mn ? (v - mn) / (mx - mn) : 1)).toFixed(2) + '" title="' + esc(rotuloCat(c)) + ' · ' + MES3[i] + ': ' + brl0(v) + '"></i>';
    }).join('');
  });
  return h + '</div></div>';
}
function anTotLoja(A, a, L, meses) { return meses.reduce(function (s, m) { return s + (L.m[m] || 0) * anFator(A, a, m); }, 0); }
function anLojas(A) {
  var Y = A.ano, ms = anMesesY(A), mo = anMeses(A, Y - 1), L = A.lojas[Y] || {}, Lo = A.lojas[Y - 1] || {};
  var top = Object.keys(L).map(function (l) { return { l: l, t: anTotLoja(A, Y, L[l], ms), c: L[l].c, o: Lo[l] ? anTotLoja(A, Y - 1, Lo[l], mo) : 0 }; }).filter(function (x) { return x.t > 0; }).sort(function (a, b) { return b.t - a.t; }).slice(0, 10);
  var max = Math.max.apply(null, [1].concat(top.map(function (x) { return x.t; })));
  return '<div class="card">' + cab('Onde mais gastou no ano', 'família · ' + anRotMeses(ms) + ' de ' + Y, true) + top.map(function (x, i) {
    return '<div class="cat-an"><div class="linha-valor"><span>' + (i + 1) + '. ' + esc(nomeBonito(x.l)) + ' <small class="suave">' + esc(rotuloCat(x.c)) + '</small></span><span>' + brl0(x.t) + '</span></div><span class="trilho"><i style="width:' + Math.round(x.t / max * 100) + '%"></i></span>' +
      (x.o ? '<small class="suave">' + (Y - 1) + ': ' + brl0(x.o) + '</small>' : '') + '</div>';
  }).join('') + '</div>';
}
function anNovas(A) {
  var Y = A.ano; if (!(A.cobertura[Y - 1] || []).length) return '';
  var L = A.lojas[Y] || {}, Lo = A.lojas[Y - 1] || {};
  var novas = Object.keys(L).filter(function (l) { return !Lo[l] && L[l].t >= 80; }).sort(function (a, b) { return L[b].t - L[a].t; }).slice(0, 8);
  var sairam = Object.keys(Lo).filter(function (l) { return !L[l] && Lo[l].t >= 150; }).sort(function (a, b) { return Lo[b].t - Lo[a].t; }).slice(0, 8);
  var lin = function (Lx) { return function (l) { return '<div class="linha-valor"><span>' + esc(nomeBonito(l)) + ' <small class="suave">' + esc(rotuloCat(Lx[l].c)) + '</small></span><span>' + brl0(Lx[l].t) + '</span></div>'; }; };
  return '<div class="card">' + cab('Lojas novas e abandonadas', Y + ' × ' + (Y - 1) + ' · pelo nome na planilha', true) +
    '<b class="sub-an">Novas em ' + Y + '</b>' + (novas.map(lin(L)).join('') || '<span class="suave">nenhuma</span>') +
    '<b class="sub-an">Sem compras em ' + Y + '</b>' + (sairam.map(lin(Lo)).join('') || '<span class="suave">nenhuma</span>') +
    '<span class="suave" style="font-size:12px">' + ((A.cobertura[Y - 1] || []).length < 12 ? (Y - 1) + ' tem só ' + anRotMeses(A.cobertura[Y - 1]) + ': algumas "novas" podem já existir antes. ' : '') + 'Mesma loja com nome diferente na planilha aparece como nova.</span></div>';
}
function anPessoas(A) {
  var Y = A.ano, ms = anMesesY(A), outros = anCfg().modo === 'todos' ? A.anos.filter(function (a) { return a !== Y && (A.cobertura[a] || []).length; }).reverse() : [Y - 1].filter(function (a) { return (A.cobertura[a] || []).length; });
  var col = function (a, meses) {
    var xp = meses.reduce(function (s, m) { return s + ((((A.fonte[a] || {})[m]) || {}).XP || 0) * anFator(A, a, m); }, 0), san = meses.reduce(function (s, m) { return s + ((((A.fonte[a] || {})[m]) || {}).SAN || 0) * anFator(A, a, m); }, 0);
    var tri = anTotal(A, A.pessoal.Trindade, a, meses) + anTotal(A, A.trindadeXP, a, meses), thu = anTotal(A, A.pessoal.Thuany, a, meses);
    var rep = meses.reduce(function (s, m) { var v = (((A.repasses[a] || {}).m) || {})[m]; return s + (v || 0); }, 0), nRep = meses.filter(function (m) { return (((A.repasses[a] || {}).m) || {})[m] != null; }).length;
    return { xp: xp, san: san, tri: tri, thu: thu, rep: rep, nRep: nRep, meses: meses };
  };
  var cY = col(Y, ms), cs = outros.map(function (a) { return [a, col(a, anMeses(A, a))]; });
  var lin = function (rot, k, dica) { return '<div class="linha-valor"><span>' + rot + (dica ? ' <small class="suave">' + dica + '</small>' : '') + '</span><span>' + brl0(cY[k]) + cs.map(function (x) { return ' <small class="suave">· ' + x[0] + ' ' + brl0(x[1][k]) + '</small>'; }).join('') + '</span></div>'; };
  return '<div class="card">' + cab('Por pessoa e repasse', anRotMeses(ms) + ' de ' + Y, true) +
    lin('Família no cartão XP', 'xp', 'pago pelo Trindade') + lin('Família no Santander', 'san', 'pago pela Thuany') +
    lin('Pessoal do Trindade', 'tri', Y >= 2026 ? 'aba pessoal + XP' : 'só o PESSOAL da XP') + lin('Pessoal da Thuany', 'thu', '"Meu" + pessoais no XP') +
    (cY.nRep ? '<div class="linha-valor"><span>Repasses registrados <small class="suave">' + plural(cY.nRep, 'mês', 'meses') + ' · ' + (cY.rep >= 0 ? 'Thuany → Trindade' : 'Trindade → Thuany') + ' no saldo</small></span><span>' + brl0(Math.abs(cY.rep)) + '</span></div>' : '<span class="suave" style="font-size:12px">Repasses: registre no painel do mês ("Repasse feito") para somar aqui.</span>') +
    '<span class="suave" style="font-size:12px">O pessoal do Trindade só tem a aba própria a partir de 2026; antes, só o total "PESSOAL" do XP.</span></div>';
}
/** Categorias pessoais com o mesmo nome para os dois; a coluna Família entra só onde há categoria correspondente. */
var LADO_FAMILIA = { 'Compras': 'Compras', 'Alimentação fora': 'Sair pra comer', 'Carro e transporte': 'Carro', 'Viagens': 'Viagens' };
function anLadoALado(A) {
  var Y = A.ano, ms = anMesesY(A);
  var porGrupo = function (quem) { var o = {}, c = anPorCat(A, Y, ms, anMat(A, quem)); Object.keys(c).forEach(function (k) { var g = anGrupo(A, k, quem), x = o[g.grupo] = o[g.grupo] || { t: 0, subs: {} }; x.t += c[k]; if (g.sub) x.subs[g.sub] = (x.subs[g.sub] || 0) + c[k]; }); return o; };
  var tri = porGrupo('Trindade'), thu = porGrupo('Thuany'), fam = porGrupo('Família');
  var nomes = Object.keys(Object.assign({}, tri, thu)).filter(function (k) { return ((tri[k] || {}).t || 0) + ((thu[k] || {}).t || 0) > 0.5; })
    .sort(function (a, b) { return (a === 'Sem categoria') - (b === 'Sem categoria') || ((tri[b] || {}).t || 0) + ((thu[b] || {}).t || 0) - ((tri[a] || {}).t || 0) - ((thu[a] || {}).t || 0); });   // "Sem categoria" sempre por último
  var soma = function (o) { return Object.keys(o).reduce(function (s, k) { return s + o[k].t; }, 0); };
  var sem = function (v) { return brl0(v).replace(/^R\$\s*/, ''); };   // a tabela diz "em R$" uma vez, no título
  var cel = function (v, forte) { return v ? '<td>' + (forte ? '<b>' + sem(v) + '</b>' : sem(v)) + '</td>' : '<td class="nada">—</td>'; };
  S.anLadoAb = S.anLadoAb || {};
  var linhas = nomes.map(function (k) {
    var subs = Object.keys(Object.assign({}, (tri[k] || {}).subs, (thu[k] || {}).subs)), ab = subs.length && S.anLadoAb[k], gf = LADO_FAMILIA[k];
    var h = '<tr' + (subs.length ? ' class="abre" data-a="anLado" data-v="' + esc(k) + '"' : '') + '><th>' + (subs.length ? '<span class="seta-an">' + (ab ? '▾' : '▸') + '</span>' : '') + esc(k) + '</th>' + cel((tri[k] || {}).t) + cel((thu[k] || {}).t) + cel(gf && fam[gf] ? fam[gf].t : 0) + '</tr>';
    if (ab) h += subs.map(function (u) { return '<tr class="sub"><th>' + esc(u) + '</th>' + cel(((tri[k] || {}).subs || {})[u]) + cel(((thu[k] || {}).subs || {})[u]) + '<td class="nada"></td></tr>'; }).join('');
    return h;
  }).join('');
  return '<div class="card">' + cab('Trindade × Thuany lado a lado', 'por categoria, em R$ · ' + anRotMeses(ms) + ' de ' + Y, true) +
    '<div class="tab-lado"><table><colgroup><col class="c-cat"><col><col><col></colgroup><thead><tr><th>Categoria</th><th>Trindade</th><th>Thuany</th><th>Família</th></tr></thead><tbody>' + (linhas || '<tr><td colspan="4" class="suave">Nenhum gasto pessoal no período.</td></tr>') + '</tbody>' +
    '<tfoot><tr><th>Total</th>' + cel(soma(tri), true) + cel(soma(thu), true) + cel(soma(fam), true) + '</tr></tfoot></table></div>' +
    '<span class="suave" style="font-size:12px;line-height:1.4">Trindade e Thuany: gastos pessoais de cada um. Família: o mesmo tipo de gasto no orçamento da família (Compras, Sair pra comer, Carro, Viagens); o total é o gasto da família inteiro.' + (Y < 2026 ? ' Antes de 2026 o Trindade só tem o total do XP.' : '') + '</span></div>';
}
function anEventos(A) {
  var Y = A.ano, E = A.eventos[Y] || {}, Eo = A.eventos[Y - 1] || {};
  var tot = function (o, a) { return Object.keys(o).reduce(function (s, m) { return s + o[m] * anFator(A, a, +m); }, 0); };
  var ks = Object.keys(E).sort(function (a, b) { return tot(E[b], Y) - tot(E[a], Y); }), ko = Object.keys(Eo);
  if (!ks.length && !ko.length) return '<div class="card">' + cab('Viagens e eventos', '', true) + '<span class="suave">Nenhum gasto com evento em ' + Y + '.</span></div>';
  var tY = ks.reduce(function (s, k) { return s + tot(E[k], Y); }, 0), tO = ko.reduce(function (s, k) { return s + tot(Eo[k], Y - 1); }, 0);
  return '<div class="card">' + cab('Viagens e eventos', 'tudo que tem selo de evento (família e pessoais)', true) +
    ks.map(function (k) { var ms = Object.keys(E[k]).map(Number).sort(function (a, b) { return a - b; }); return '<div class="linha-valor"><span>' + esc(k) + ' <small class="suave">' + ms.map(function (m) { return MES3[m - 1]; }).join(', ') + '</small></span><span>' + brl0(tot(E[k], Y)) + '</span></div>'; }).join('') +
    '<div class="linha-valor" style="border-top:1px solid var(--linha);padding-top:6px"><b>Total ' + Y + '</b><b>' + brl0(tY) + '</b></div>' + (ko.length ? '<div class="linha-valor"><span class="suave">' + (Y - 1) + ' (' + plural(ko.length, 'evento', 'eventos') + ')</span><span class="suave">' + brl0(tO) + '</span></div>' : '') + '</div>';
}
function anParcelas(A) {
  var P = A.proximo || {}, tot = 0, max = 1; for (var m = 1; m <= 12; m++) { tot += P[m] || 0; max = Math.max(max, P[m] || 0); }
  if (!tot) return '';
  var h = '<div class="card">' + cab('Parcelas e comprometido para ' + (A.ano + 1), 'o que já está parcelado e cai no ano que vem · família', true) +
    '<div class="kpi-an"><div><small>Já comprometido</small><b>' + brl0(tot) + '</b></div><div><small>Em janeiro</small><b>' + brl0(P[1] || 0) + '</b></div></div>' +
    '<div class="barras-an so">' + MES3.map(function (mm, i) { return '<div><span class="by" style="height:' + Math.round((P[i + 1] || 0) / max * 100) + '%" title="' + mm + ': ' + brl0(P[i + 1] || 0) + '"></span><small>' + mesCap(mm) + '</small></div>'; }).join('') + '</div>';
  h += (A.parcelas || []).slice(0, 6).map(function (x) { return '<div class="linha-valor"><span>' + esc(nomeBonito(x.nome)) + ' <small class="suave">' + brl0(x.valor) + ' × ' + x.meses + ' até ' + MES3[x.ate.mes - 1] + '/' + String(x.ate.ano).slice(2) + '</small></span><span>' + brl0(x.total) + '</span></div>'; }).join('');
  return h + '<span class="suave" style="font-size:12px">XP: pela última parcela vista de cada compra. Thuany: colunas de jan e fev do ano seguinte na planilha da Thuany.</span></div>';
}
function anFixos(A) {
  var Y = A.ano, F = A.fixos || {}, ks = Object.keys(F);
  if (!ks.length) return '';
  var med = function (o, a) { var ms = Object.keys(o || {}); return ms.length ? ms.reduce(function (s, m) { return s + o[m] * anFator(A, a, +m); }, 0) / ms.length : null; };
  return '<div class="card">' + cab('Contas fixas ano a ano', 'média por mês · ' + (Y - 1) + ' → ' + Y, true) + ks.map(function (k) {
    var a = med(F[k][Y], Y), b = med(F[k][Y - 1], Y - 1), p = a != null && b != null ? anPct(a, b) : null;
    return '<div class="linha-valor"><span>' + esc(k) + '</span><span>' + (b != null ? '<small class="suave">' + brl0(b) + ' → </small>' : '') + (a != null ? brl0(a) : '—') + ' <b style="color:' + corPct(p) + ';font-size:12px">' + txtPct(p) + '</b></span></div>';
  }).join('') + '</div>';
}
function anInflacao(A) {
  var Y = A.ano, ms = anMesesY(A), mo = anMeses(A, Y - 1);
  if (!(A.cobertura[Y - 1] || []).length || !Object.keys(A.ipca || {}).length) return '';
  var semIpca = function (fn) { var v = anCfg().ipca; anCfg().ipca = false; A._fat = null; var r = fn(); anCfg().ipca = v; A._fat = null; return r; };
  var tY = semIpca(function () { return anTotal(A, A.fam, Y, ms); }), tO = semIpca(function () { return anTotal(A, A.fam, Y - 1, mo); });
  var sua = anPct(tY / Math.max(ms.length, 1), tO / Math.max(mo.length, 1));
  // IPCA acumulado entre o meio de um período e o meio do outro (aproximação justa para médias mensais)
  var meio = function (a, l) { return l.length ? a * 100 + l[Math.floor(l.length / 2)] : 0; }, ini = meio(Y - 1, mo), fim = meio(Y, ms), f = 1;
  Object.keys(A.ipca).forEach(function (k) { var p = k.split('-'), kk = +p[0] * 100 + +p[1]; if (kk > ini && kk <= fim) f *= 1 + A.ipca[k] / 100; });
  var ip = f - 1, real = sua == null ? null : (1 + sua) / f - 1;
  return '<div class="card">' + cab('Inflação da família × IPCA', 'gasto médio por mês da família · ' + (Y - 1) + ' → ' + Y, true) +
    '<div class="kpi-an tres"><div><small>Gasto da família</small><b style="color:' + corPct(sua) + '">' + txtPct(sua) + '</b></div><div><small>IPCA no período</small><b>' + txtPct(ip) + '</b></div><div><small>Descontada a inflação</small><b style="color:' + corPct(real) + '">' + txtPct(real) + '</b></div></div>' +
    '<span class="suave" style="font-size:12px;line-height:1.4">"Gasto da família" compara a média por mês sem correção. "Descontada a inflação" tira o IPCA: negativo quer dizer que, descontada a inflação, a família gastou menos. IPCA do Banco Central (série 433), guardado na aba App_IPCA.</span></div>';
}
function anGuardado(A) {
  var Y = A.ano, G = ((A.guardado[Y] || {}).m) || {}, ms = (A.cobertura[Y] || []).filter(function (m) { return G[m] != null; });
  if (!ms.length) return '<div class="card">' + cab('Guardado × gasto', '', true) + '<span class="suave">O "guardado" conta a partir de ' + esc(String(S.config.guardadoDesde || '').split('-').reverse().join('/')) + ' (Ajustes > Repasse).</span></div>';
  var g = ms.reduce(function (s, m) { return s + G[m] * anFator(A, Y, m); }, 0), t = anTotal(A, A.fam, Y, ms), max = 1;
  ms.forEach(function (m) { max = Math.max(max, G[m], anSomaMes(A, A.fam, Y, m)); });
  return '<div class="card">' + cab('Guardado × gasto', anRotMeses(ms) + ' de ' + Y + ' · do que passou pelas mãos da família, quanto ficou guardado', true) +
    '<div class="kpi-an tres"><div><small>Guardado</small><b>' + brl0(g) + '</b></div><div><small>Gasto da família</small><b>' + brl0(t) + '</b></div><div><small>Guardado / (guardado + gasto)</small><b>' + txtPct(g / (g + t)).replace('+', '') + '</b></div></div>' +
    '<div class="barras-an">' + ms.map(function (m) { return '<div><span class="ba gu" style="height:' + Math.round(G[m] / max * 100) + '%" title="guardado ' + brl0(G[m]) + '"></span><span class="by" style="height:' + Math.round(anSomaMes(A, A.fam, Y, m) / max * 100) + '%"></span><small>' + mesCap(MES3[m - 1]) + '</small></div>'; }).join('') + '</div>' +
    '<div class="leg-an"><span><i style="background:#7F77DD"></i>guardado</span><span><i style="background:var(--marca)"></i>gasto da família</span></div></div>';
}


// ------------------------------------------------------------------ painel > Eventos
function nomeData(d) { var x = String(d || '').split(/[\/-]/); if (x.length < 3) return d || ''; if (x[0].length === 4) x = [x[2], x[1], x[0]]; return +x[0] + ' ' + MES3[+x[1] - 1]; }
function chaveData(d) { var x = String(d || '').split(/[\/-]/); if (x.length < 3) return 0; if (x[0].length === 4) return +x[0] * 10000 + +x[1] * 100 + +x[2]; return +x[2] * 10000 + +x[1] * 100 + +x[0]; }
/** Um evento destrinchado: total, por dia, por macro, por pessoa, por categoria e a lista (macro e selo editáveis). */
function painelEventos() {
  var evs = (S.config.eventos || []).slice().sort(function (a, b) { return chaveData(b.inicio) - chaveData(a.inicio); });
  if (!evs.length) return '<div class="card">' + cab('Eventos', 'viagens e períodos com selo', true) + '<span class="suave">Nenhum evento. Crie em Ajustes &gt; Eventos.</span><button class="botao sec peq" data-a="novoEvento">+ Novo evento</button></div>';
  var nome = S.evSel && evs.some(function (e) { return e.nome === S.evSel; }) ? S.evSel : evs[0].nome, ev = evs.filter(function (e) { return e.nome === nome; })[0];
  var h = '<div class="chips peq rolar">' + evs.map(function (e) { return '<button class="chip ' + (e.nome === nome ? 'ativo' : '') + '" data-a="evSel" data-v="' + esc(e.nome) + '">' + esc(e.nome) + '</button>'; }).join('') + '</div>';
  var D = S.evDet && S.evDet.nome === nome ? S.evDet.dados : null;
  if (!D) {
    if (S.falhou.evento) return h + telaFalhou('evento');
    if (!S.ocupado) carregarUmaVez('evento', 'Juntando ' + nome + '…', function () { return api('detalheEvento', { nome: nome }); }, function (x) { S.evDet = { nome: nome, dados: x }; });
    return h + '<div class="carregando"><div class="roda"></div>Juntando ' + esc(nome) + '…</div>';
  }
  var it = D.itens, tot = it.reduce(function (s, i) { return s + i.valor; }, 0);
  var dias = Math.max(1, Math.round((chaveData(ev.fim) && (new Date(String(ev.fim).slice(0, 10)) - new Date(String(ev.inicio).slice(0, 10))) / 864e5) || 0) + 1);
  var soma = function (f) { var o = {}; it.forEach(function (i) { var k = f(i); o[k] = (o[k] || 0) + i.valor; }); return Object.keys(o).map(function (k) { return { k: k, v: o[k] }; }).sort(function (a, b) { return b.v - a.v; }); };
  var barras = function (lista, rot) { var mx = Math.max.apply(null, [1].concat(lista.map(function (x) { return x.v; })));
    return lista.map(function (x) { return '<div class="lin-macro estatica"><span>' + esc(rot ? rot(x.k) : x.k) + '</span><span class="trilho"><i style="width:' + Math.round(x.v / mx * 100) + '%"></i></span><span class="v">' + brl(x.v) + '</span></div>'; }).join(''); };
  h += '<div class="grade"><div>';
  h += '<div class="card">' + cab(esc(nome), nomeData(ev.inicio) + ' a ' + nomeData(ev.fim) + ' · vale para ' + valePara(ev).join(', '), true) +
    '<div class="kpi-an tres"><div><small>Total</small><b>' + brl0(tot) + '</b></div><div><small>Por dia</small><b>' + brl0(tot / dias) + '</b></div><div><small>Lançamentos</small><b>' + it.length + '</b></div></div>' +
    (D.incompleto ? '<span class="suave" style="font-size:12px">O tempo acabou antes de ler todos os meses; toque em Atualizar dados em Ajustes e abra de novo.</span>' : '') + '</div>';
  if (!it.length) return h + '<div class="card"><span class="suave">Nenhum lançamento com este selo ainda. Em Ajustes &gt; Eventos, edite o evento para marcar os lançamentos do período.</span></div></div></div>';
  var porDia = soma(function (i) { return i.data || 'sem data'; }).sort(function (a, b) { return chaveData(a.k) - chaveData(b.k); });
  var mxd = Math.max.apply(null, porDia.map(function (x) { return x.v; }));
  h += '<div class="card">' + cab('Por dia', 'data da compra', true) + '<div class="barras-an so">' + porDia.map(function (x) {
    return '<div><span class="by" style="height:' + Math.round(x.v / mxd * 100) + '%" title="' + esc(nomeData(x.k)) + ': ' + brl0(x.v) + '"></span><small>' + (x.k === 'sem data' ? '?' : +String(x.k).split('/')[0]) + '</small></div>'; }).join('') + '</div>' +
    '<span class="suave" style="font-size:12px">Maior dia: ' + esc(nomeData(porDia.slice().sort(function (a, b) { return b.v - a.v; })[0].k)) + ' · ' + brl0(mxd) + '</span></div>';
  h += '<div class="card">' + cab('Por categoria macro da viagem', 'o tipo de gasto da viagem', true) + barras(soma(function (i) { return i.macro || 'Sem categoria macro'; })) + '</div>';
  h += '<div class="card">' + cab('Por pessoa', 'de quem é cada gasto', true) + barras(soma(function (i) { return i.pessoa || '—'; })) + '</div>';
  h += '<div class="card">' + cab('Por categoria', 'categoria do orçamento', true) + barras(soma(function (i) { return i.categoria || 'Sem categoria'; }), rotuloCat) + '</div>';
  h += '</div><div><div class="card">' + cab('Lançamentos do evento', 'toque em Editar para mudar qualquer coisa do lançamento', true) + it.map(function (i, n) {
    return '<div class="ev-lanc"><div class="linha-valor"><span><b>' + esc(i.descricao) + '</b><br><small class="suave">' + esc(i.data ? nomeData(i.data) : 'sem data') + ' · ' + esc(i.pessoa) + ' · ' + esc(rotuloCat(i.categoria) || 'sem categoria') + '</small></span><b>' + brl(i.valor) + '</b></div>' +
      '<div class="ev-acoes"><span class="suave" style="font-size:12.5px;flex:1">' + esc(i.macro ? 'Categoria macro: ' + i.macro : 'Sem categoria macro') + '</span>' + (pendenteDe(i) ? '<span class="tag-pend">alterado</span>' : '') + '<button class="botao sec peq" data-a="editarDe" data-v="' + esc(refEd(i)) + '">✎ Editar</button></div></div>';
  }).join('') + '<button class="botao sec peq" data-a="editarEvento" data-v="' + (S.config.eventos || []).map(function (e) { return e.nome; }).indexOf(nome) + '">Editar o evento (datas, quem, marcar lançamentos)</button></div></div></div>';
  return h;
}

// ------------------------------------------------------------------ ações
Object.assign(ACOES, {
  modoPainel: function (el) {
    var v = el.getAttribute('data-v'); if (v === S.modoPainel || (v === 'mes' && !S.modoPainel)) return;
    S.modoPainel = v === 'ano' ? 'ano' : null;
    if (S.modoPainel && !S.anoSel) S.anoSel = (S.painel && S.painel.ref.ano) || new Date().getFullYear();
    render(); window.scrollTo(0, 0);
  },
  anCmp: function (el) { var p = el.getAttribute('data-v').split(':'); anCfg()[p[0]] = p[1]; render(); },
  anCatsTodas: function () { S.anCatsAbertas = !S.anCatsAbertas; render(); },
  anGrupo: function (el) { var k = el.getAttribute('data-v'); S.anGrAb = S.anGrAb || {}; S.anGrAb[k] = !S.anGrAb[k]; render(); },
  evSel: function (el) { S.evSel = el.getAttribute('data-v'); S.falhou.evento = false; render(); },
  evTirar: function (el) {
    var i = S.evDet.dados.itens[+el.getAttribute('data-v')];
    comCarga('Tirando o selo…', api('definirEvento', { destino: i.destino, ano: i.ano, linha: i.linha, evento: '', macro: '' })).then(function () {
      S.evDet.dados.itens = S.evDet.dados.itens.filter(function (x) { return x !== i; }); toast(i.descricao + ' saiu do evento.'); render(); });
  },
  anLado: function (el) { var k = el.getAttribute('data-v'); S.anLadoAb = S.anLadoAb || {}; S.anLadoAb[k] = !S.anLadoAb[k]; render(); }
});
Object.assign(MUDANCAS, {
  anoPainel: function (el) { S.anoSel = +el.value; S.falhou.anual = false; render(); },
  anIpca: function (el) { anCfg().ipca = el.checked; render(); },
  anCat: function (el) { S.anCat = el.value; render(); },
  edEv: function (el) { lerEditar(); if (S.ed.ev && !S.ed.ma) S.ed.ma = macroSugerida(S.ed.i.descricao, S.ed.i.categoria); desenharEditar(); },
  evMacro: function (el) {
    var i = S.evDet.dados.itens[+el.getAttribute('data-v')], v = el.value;
    api('definirEvento', { destino: i.destino, ano: i.ano, linha: i.linha, evento: S.evDet.nome, macro: v }).then(function () { i.macro = v; render(); }, function (e) { S.erro = e.message || String(e); render(); });
  }
});

aplicarTema();
iniciarLogin();
if (MOCK) window.__teste = { S: S, salvarRascunho: salvarRascunho, render: function () { render(); } };   // só no modo demonstração (testes automáticos)
})();
