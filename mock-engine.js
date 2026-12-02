/* gerado por build-mock.sh — não editar */
/**
 * Util.gs — funções puras (sem acesso a planilha). Testáveis fora do Apps Script.
 */

var MESES = ['JANEIRO', 'FEVEREIRO', 'MARÇO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO'];
var MESES_ABREV = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
var MESES_MIN = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** Mapeia a escolha do app para o que a planilha da Thuany usa na coluna Pessoa. */
var PESSOA_THUANY = { 'Família': 'Trindade', 'Thuany': 'Meu', 'Mãe Thuany': 'Mãe' };

/** Normaliza texto para comparação: espaços colapsados, sem espaço nas pontas, maiúsculas. */
function norm_(s) {
  return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().toUpperCase();
}

/** Número para texto do jeito que o Sheets concatena (pt-BR): 37.5 -> "37,5"; 279 -> "279"; 377.88 -> "377,88". */
function valorConcat_(v) {
  var n = Math.round(Number(v) * 100) / 100;
  return String(n).replace('.', ',');
}

/** Chave da coluna AUXILIAR MES (igual à fórmula da coluna B da ANO). */
function chaveAux_(estab, parcela, valor) {
  return (parcela === '-' || !parcela) ? String(estab) : String(estab) + ' ' + valorConcat_(valor);
}

/** "3 de 12" -> {atual:3,total:12}; "03/12" -> idem; "-" -> null */
function lerParcela_(p) {
  if (p == null) return null;
  var s = String(p).trim();
  var m = s.match(/^(\d{1,2})\s*(?:de|\/)\s*(\d{1,2})$/i);
  if (!m) return null;
  var a = parseInt(m[1], 10), t = parseInt(m[2], 10);
  if (!(a >= 1 && t >= a)) return null;
  return { atual: a, total: t };
}

/** Parcela no formato da ANO: "3 de 12" ou "-". */
function parcelaANO_(p) {
  var x = lerParcela_(p);
  return x && x.total > 1 ? (x.atual + ' de ' + x.total) : '-';   // "1 de 1" e "de 1" = à vista
}

/** Soma meses: (ano, mes 1..12) + n -> {ano, mes} */
function somarMeses_(ano, mes, n) {
  var idx = (ano * 12 + (mes - 1)) + n;
  return { ano: Math.floor(idx / 12), mes: (idx % 12) + 1 };
}

/**
 * Meses em que a parcela vai aparecer na planilha da Thuany, a partir do mês da fatura.
 * Ex.: fatura dez/2026, parcela 3 de 10 -> dez/26, jan/27 ... jul/27 (8 meses).
 */
function mesesRestantes_(ano, mes, parcela) {
  var out = [];
  var falta = parcela.total - parcela.atual;
  for (var i = 0; i <= falta; i++) out.push(somarMeses_(ano, mes, i));
  return out;
}

/**
 * Rótulo no padrão da planilha da Thuany: "AMAZON BR 10x(out-jul27)".
 * O início é o mês da 1ª parcela; o "yy" só aparece no fim quando passa do ano do início.
 */
function rotuloParcelado_(base, ano, mes, parcela) {
  var ini = somarMeses_(ano, mes, -(parcela.atual - 1));
  var fim = somarMeses_(ini.ano, ini.mes, parcela.total - 1);
  var sufixo = fim.ano !== ini.ano ? String(fim.ano).slice(-2) : '';
  return String(base).trim() + ' ' + parcela.total + 'x(' + MESES_MIN[ini.mes - 1] + '-' + MESES_MIN[fim.mes - 1] + sufixo + ')';
}

/** Remove o sufixo de parcelamento do rótulo: "AMAZON BR 10x(nov-ago)" -> "AMAZON BR" */
function baseDoRotulo_(rotulo) {
  return String(rotulo).replace(/\s*\d{1,2}\s*x\s*\([^)]*\)\s*$/i, '').trim();
}

/** Total de parcelas escrito no rótulo, ou null. */
function totalDoRotulo_(rotulo) {
  var m = String(rotulo).match(/(\d{1,2})\s*x\s*\([^)]*\)\s*$/i);
  return m ? parseInt(m[1], 10) : null;
}

/**
 * Coluna (1-based) da planilha Lançamentos{yy} para um mês, ou null se não couber.
 * A=Descrição, B=Pessoa, C=Categoria, D..O = JAN..DEZ do ano da aba, P,Q = JAN,FEV do ano seguinte.
 */
function colunaThuany_(anoAba, ano, mes) {
  if (ano === anoAba) return 3 + mes;
  if (ano === anoAba + 1 && mes <= 2) return 15 + mes;
  return null;
}

/** "dd/mm/yyyy" ou "yyyy-mm-dd" -> {ano, mes, dia} */
function lerData_(s) {
  var t = String(s).trim(), m;
  if ((m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) return { ano: +m[3], mes: +m[2], dia: +m[1] };
  if ((m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return { ano: +m[1], mes: +m[2], dia: +m[3] };
  return null;
}

function dataTexto_(d) {
  function p(n) { return (n < 10 ? '0' : '') + n; }
  return p(d.dia) + '/' + p(d.mes) + '/' + d.ano;
}

/** Chave de duplicado para a ANO (fatura XP). */
function chaveDupXP_(mesNome, dataTxt, estab, valor, parcela) {
  return [norm_(mesNome), dataTxt, norm_(estab), Number(valor).toFixed(2), parcelaANO_(parcela)].join('|');
}

/**
 * Conta duplicados respeitando quantidades: se a planilha já tem 1 "LAMSA 4,00" no dia e o lote tem 2,
 * só 1 é duplicado. Retorna array de booleanos alinhado ao lote.
 */
function marcarDuplicados_(chavesExistentes, chavesLote) {
  var cont = {};
  chavesExistentes.forEach(function (k) { cont[k] = (cont[k] || 0) + 1; });
  return chavesLote.map(function (k) {
    if (cont[k] > 0) { cont[k]--; return true; }
    return false;
  });
}

/** Valores "iguais" para fins de duplicado na planilha da Thuany (tolerância de centavos). */
function valoresProximos_(a, b, tol) {
  return Math.abs(Number(a) - Number(b)) <= (tol == null ? 0.01 : tol);
}

/**
 * Ajusta uma fórmula escrita na linha "de" para a linha "para", mudando só referências relativas a essa linha
 * (B971 -> B972; $B971 -> $B972). Mantém intacto: $H$3, nomes de tabela (Registros26[...]), textos entre aspas.
 */
function ajustarLinha_(formula, de, para) {
  var partes = String(formula).split('"');
  for (var i = 0; i < partes.length; i += 2) {           // só fora das aspas
    partes[i] = partes[i].replace(/(^|[^A-Za-z0-9_$'\]])(\$?)([A-Z]{1,3})(\d+)(?![\d(\[])/g,
      function (m, antes, dolarCol, col, lin) {
        return (Number(lin) === Number(de)) ? antes + dolarCol + col + para : m;
      });
  }
  return partes.join('"');
}

function erro_(codigo, mensagem) {
  var e = new Error(mensagem);
  e.codigo = codigo;
  return e;
}

if (typeof module !== 'undefined') {
  module.exports = { norm_: norm_, valorConcat_: valorConcat_, chaveAux_: chaveAux_, lerParcela_: lerParcela_, parcelaANO_: parcelaANO_,
    somarMeses_: somarMeses_, mesesRestantes_: mesesRestantes_, rotuloParcelado_: rotuloParcelado_, baseDoRotulo_: baseDoRotulo_,
    totalDoRotulo_: totalDoRotulo_, colunaThuany_: colunaThuany_, lerData_: lerData_, dataTexto_: dataTexto_,
    chaveDupXP_: chaveDupXP_, marcarDuplicados_: marcarDuplicados_, valoresProximos_: valoresProximos_, ajustarLinha_: ajustarLinha_ };
}
/**
 * Regras.gs — lógica pura de leitura/agrupamento (sem planilha, sem rede). Testável fora do Apps Script.
 */

/** Lê o CSV da XP: "Data;Estabelecimento;Portador;Valor;Parcela". Valor "R$ -7.883,40" -> -7883.4 */
function lerCSVXP_(texto) {
  var linhas = String(texto).replace(/^﻿/, '').split(/\r?\n/).filter(function (l) { return l.trim(); });
  if (!linhas.length) throw erro_('ARQUIVO', 'O CSV está vazio.');
  var cab = linhas[0].split(';').map(function (s) { return norm_(s); });
  var idx = { data: cab.indexOf('DATA'), estab: cab.indexOf('ESTABELECIMENTO'), portador: cab.indexOf('PORTADOR'),
    valor: cab.indexOf('VALOR'), parcela: cab.indexOf('PARCELA') };
  if (idx.data < 0 || idx.estab < 0 || idx.valor < 0) throw erro_('ARQUIVO', 'Não reconheci o CSV da XP (esperava Data;Estabelecimento;Portador;Valor;Parcela).');
  return linhas.slice(1).map(function (l, i) {
    var c = l.split(';');
    return { linhaArquivo: i + 2, data: String(c[idx.data] || '').trim(), estabelecimento: String(c[idx.estab] || '').trim(),
      portador: idx.portador >= 0 ? String(c[idx.portador] || '').trim() : '',
      valor: numeroBR_(c[idx.valor]), parcela: idx.parcela >= 0 ? String(c[idx.parcela] || '-').trim() : '-' };
  });
}

/** "R$ 1.152,00" / "-7.883,40" / "1152.5" -> número */
function numeroBR_(s) {
  if (typeof s === 'number') return s;
  var t = String(s == null ? '' : s).replace(/R\$/gi, '').replace(/\s/g, '');
  if (/,\d{1,2}$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  var n = parseFloat(t);
  return isFinite(n) ? n : NaN;
}

/** "Fatura2026-12-01.csv" -> {ano:2026, mes:12} (mês de vencimento) */
function vencimentoDoNome_(nome) {
  var m = String(nome || '').match(/(\d{4})[-_.](\d{2})[-_.]\d{2}/);
  return m ? { ano: +m[1], mes: +m[2] } : null;
}

/**
 * Data da compra a partir de "dd/mm" (sem ano) e do vencimento da fatura:
 * compras de meses DEPOIS do mês de vencimento são do ano anterior (ex.: fatura dez/26, compra 21/06 -> 2026; fatura jan/27, compra 20/12 -> 2026).
 */
function dataComAno_(ddmm, venc) {
  var m = String(ddmm).trim().match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
  if (!m) return null;
  var dia = +m[1], mes = +m[2];
  if (m[3]) return { ano: m[3].length === 2 ? 2000 + (+m[3]) : +m[3], mes: mes, dia: dia };
  var ano = mes > venc.mes ? venc.ano - 1 : venc.ano;
  return { ano: ano, mes: mes, dia: dia };
}

/** Padrão estilo rascunho: "*SPOTIFY*", "IFD*|IFOOD*". '*' = qualquer coisa; '|' = ou. Sem diferenciar maiúsculas. */
function casaPadrao_(padrao, texto) {
  var t = norm_(texto);
  return String(padrao).split('|').some(function (p) {
    var re = '^' + norm_(p).split('*').map(function (s) { return s.replace(/[.+?^${}()[\]\\]/g, '\\$&'); }).join('.*') + '$';
    return new RegExp(re).test(t);
  });
}

/**
 * Agrupa itens:
 *  1) pelas regras (ex.: IFD* -> "IFOOD DEZEMBRO"), só itens sem parcela;
 *  2) itens restantes sem parcela com o mesmo estabelecimento (se agruparMesmo = true).
 * Cada item precisa de: descricao, valor, parcela, data. Retorna lista com {descricao, valor, parcela, data, grupo:{regra, itens:[...]}}.
 */
function agrupar_(itens, regras, mesNome, agruparMesmo) {
  var saida = [], porChave = {};
  itens.forEach(function (it) {
    var parcelado = !!lerParcela_(it.parcela);
    var regra = null;
    if (!parcelado) for (var r = 0; r < (regras || []).length; r++) if (casaPadrao_(regras[r].padrao, it.descricao)) { regra = regras[r]; break; }
    var chave = regra ? 'R|' + regra.nome : (!parcelado && agruparMesmo ? 'E|' + norm_(it.descricao) : null);
    if (!chave) { saida.push(copia_(it)); return; }
    var g = porChave[chave];
    if (!g) {
      g = copia_(it);
      if (regra) g.descricao = String(regra.nome).replace('{MES}', mesNome);
      g.valor = 0; g.grupo = { regra: regra ? regra.padrao : 'mesmo estabelecimento', itens: [] };
      porChave[chave] = g; saida.push(g);
    }
    g.valor = Math.round((g.valor + it.valor) * 100) / 100;
    g.grupo.itens.push({ origem: it.origem || '', data: it.data, descricao: it.descricao, valor: it.valor });
  });
  // grupos de 1 item só voltam a ser item normal
  return saida.map(function (g) {
    if (g.grupo && g.grupo.itens.length === 1 && g.grupo.regra === 'mesmo estabelecimento') { delete g.grupo; }
    return g;
  });
}

function copia_(o) { return JSON.parse(JSON.stringify(o)); }

/**
 * Classifica movimentos do extrato (já lidos dos prints):
 * o que não é gasto vai para "ignorados" com o motivo; o resto vira item a revisar.
 * mov: {data:{ano,mes,dia}, tipo, descricao, valor (positivo), entrada:bool}
 */
function classificarExtrato_(movs, mesRef, cfg) {
  var itens = [], ignorados = [];
  var casal = (cfg && cfg.nomesDoCasal) || ['MARCO ANTONIO TRINDADE', 'THUANY DE SOUZA LEITE'];
  movs.forEach(function (m) {
    var d = norm_(m.descricao), t = norm_(m.tipo);
    var motivo = null;
    if (m.entrada) motivo = 'entrada de dinheiro';
    else if (/POUPANCA|POUPANÇA|APLICACAO|APLICAÇÃO|RESGATE/.test(d + ' ' + t)) motivo = 'transferência para investimento';
    else if (/\bIOF\b/.test(d + ' ' + t)) motivo = 'IOF';
    else if (casal.some(function (n) { return d.indexOf(norm_(n).slice(0, 18)) >= 0; })) motivo = 'transferência entre o casal';
    else if (!m.data || m.data.ano !== mesRef.ano || m.data.mes !== mesRef.mes) motivo = 'fora do mês de referência';
    if (motivo) ignorados.push({ data: m.data ? dataTexto_(m.data) : '', descricao: m.descricao, valor: m.valor, motivo: motivo });
    else itens.push(m);
  });
  return { itens: itens, ignorados: ignorados };
}

/** Sugestão por semelhança: maior número de palavras em comum (palavras com 3+ letras). */
function sugerirPorSemelhanca_(texto, candidatos) {
  function palavras(s) { return norm_(s).replace(/[^A-Z0-9À-Ú ]/g, ' ').split(/\s+/).filter(function (w) { return w.length >= 3 && !/^\d+$/.test(w); }); }
  var alvo = palavras(texto); if (!alvo.length) return null;
  var melhor = null, pontos = 0;
  candidatos.forEach(function (c) {
    var p = palavras(c.chave), n = 0;
    alvo.forEach(function (w) { if (p.indexOf(w) >= 0) n++; });
    if (n > pontos) { pontos = n; melhor = c; }
  });
  return pontos ? melhor : null;
}

if (typeof module !== 'undefined') {
  module.exports.lerCSVXP_ = lerCSVXP_; module.exports.numeroBR_ = numeroBR_; module.exports.vencimentoDoNome_ = vencimentoDoNome_;
  module.exports.dataComAno_ = dataComAno_; module.exports.casaPadrao_ = casaPadrao_; module.exports.agrupar_ = agrupar_;
  module.exports.classificarExtrato_ = classificarExtrato_; module.exports.sugerirPorSemelhanca_ = sugerirPorSemelhanca_;
}
/**
 * Painel.gs — números do painel. Leitura (coletar) separada do cálculo (calcularPainel_, puro e testável).
 *
 * Definições:
 *  - Gasto da família no mês = itens da XP em categorias da família + itens da Thuany marcados "Trindade" (família).
 *  - Repasse inicial = (família na XP − família na Thuany) ÷ 2 + PESSOAL THUANY na XP   (mesma conta do Relatorio)
 *  - Média 12m = média dos 12 meses anteriores ao mês escolhido (sem contar o próprio mês).
 *  - Alerta: variação ≥ alertaVariacao (10%) contra a média.
 */

var CATEGORIAS_FAMILIA_PADRAO = ['DESPESAS CASA', 'IFOOD', 'RESTAURANTE', 'COMER FORA', 'CAFÉ DA TARDE', 'MERCADO', 'AÇOUGUE', 'PADARIA',
  'SOPHIE - Educação', 'SOPHIE - Parquinhos', 'SOPHIE - Vestuário/Brinq.', 'COMPRAS', 'CARRO - Combustível', 'CARRO - Estac/Pedágio/Lavagem',
  'CARRO - Manutenção', 'CARRO - IPVA/Seguro', 'SAÚDE - Planos', 'SAÚDE - Farmácia', 'PETS - Banho', 'PETS - Veterinário', 'PETS - Ração/Brinq',
  'LAZER', 'VIAGENS', 'PRESENTES/DOAÇÕES'];

/** Grupos do painel. Categorias "X - Y" caem no grupo X automaticamente; estas são as exceções. */
var GRUPOS_PADRAO = {
  'MERCADO': 'Supermercado', 'AÇOUGUE': 'Supermercado', 'PADARIA': 'Supermercado',
  'RESTAURANTE': 'Sair pra comer', 'COMER FORA': 'Sair pra comer', 'CAFÉ DA TARDE': 'Sair pra comer',
  'DESPESAS CASA': 'Casa', 'IFOOD': 'iFood', 'COMPRAS': 'Compras', 'LAZER': 'Lazer', 'VIAGENS': 'Viagens', 'PRESENTES/DOAÇÕES': 'Presentes'
};

function grupoDe_(cat, gruposCfg) {
  var g = (gruposCfg && gruposCfg[cat]) || GRUPOS_PADRAO[cat];
  if (g) return { grupo: g, sub: tituloSub_(cat) };
  var m = String(cat).match(/^(.+?)\s+-\s+(.+)$/);
  if (m) return { grupo: titulo_(m[1]), sub: m[2] };
  return { grupo: titulo_(cat), sub: titulo_(cat) };
}
function titulo_(s) { s = String(s).trim().toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); }
function tituloSub_(cat) { var t = titulo_(cat); return t === 'Café da tarde' ? 'Café da tarde' : t; }

function chaveMes_(ano, mes) { return ano * 100 + mes; }
function deChave_(k) { return { ano: Math.floor(k / 100), mes: k % 100 }; }
function somarMesChave_(k, n) { var d = deChave_(k), s = somarMeses_(d.ano, d.mes, n); return chaveMes_(s.ano, s.mes); }
function r2_(n) { return Math.round(n * 100) / 100; }

/**
 * Cálculo puro.
 * reg.xp:     [{k, data, estab, nome, valor, parcela, categoria}]           (k = chaveMes da fatura)
 * reg.thuany: [{descricao, pessoa:'Trindade'|'Meu'|'Mãe', categoria, valores:{k: valor}}]
 * cfg: lerConfig_() + {categoriasFamilia, investimentos:{'2026-12':2000}}
 */
function calcularPainel_(reg, cfg, ano, mes, opcoes) {
  var etapa = (opcoes && opcoes.etapa) || 'completo';   // 'essencial' = só o que aparece ao abrir
  var K = chaveMes_(ano, mes);
  var fam = {}; (cfg.categoriasFamilia || CATEGORIAS_FAMILIA_PADRAO).forEach(function (c) { fam[norm_(c)] = c; });
  var alerta = cfg.alertaVariacao || 0.10;

  // ---- itens da família por mês (XP + Thuany "Trindade")
  var porMes = {};   // k -> [{fonte, desc, valor, categoria}]
  function add(k, it) { (porMes[k] = porMes[k] || []).push(it); }
  reg.xp.forEach(function (x) {
    var c = fam[norm_(x.categoria)];
    if (c) add(x.k, { fonte: 'XP', desc: x.nome || x.estab, valor: x.valor, categoria: c });
  });
  reg.thuany.forEach(function (t) {
    if (t.pessoa !== 'Trindade') return;
    var c = fam[norm_(t.categoria)] || (t.categoria ? null : 'COMPRAS');   // família sem categoria: conta em Compras (raro)
    if (!c) return;
    Object.keys(t.valores).forEach(function (k) { add(+k, { fonte: 'SAN', desc: t.descricao, valor: t.valores[k], categoria: c }); });
  });

  function totaisDoMes(k) {
    var g = {};
    (porMes[k] || []).forEach(function (it) {
      var gd = grupoDe_(it.categoria, cfg.grupos);
      var G = g[gd.grupo] = g[gd.grupo] || { total: 0, subs: {}, itens: {} };
      G.total += it.valor;
      G.subs[gd.sub] = (G.subs[gd.sub] || 0) + it.valor;
      G.itens[it.desc] = (G.itens[it.desc] || 0) + it.valor;
    });
    return g;
  }
  var mesesAnt = []; for (var i = 1; i <= 12; i++) mesesAnt.push(somarMesChave_(K, -i));
  var atual = totaisDoMes(K), hist = mesesAnt.map(totaisDoMes);
  var kAnoPassado = somarMesChave_(K, -12);

  // ---- grupos com subcategorias
  var nomes = {};
  [atual].concat(hist).forEach(function (m) { Object.keys(m).forEach(function (n) { nomes[n] = 1; }); });
  var grupos = Object.keys(nomes).map(function (n) {
    var v = atual[n] ? atual[n].total : 0;
    var media = hist.reduce(function (s, m) { return s + (m[n] ? m[n].total : 0); }, 0) / 12;
    var subsNomes = {};
    [atual].concat(hist).forEach(function (m) { if (m[n]) Object.keys(m[n].subs).forEach(function (s) { subsNomes[s] = 1; }); });
    var listaSubs = Object.keys(subsNomes);
    var usarItens = listaSubs.length <= 1; // grupo com uma só categoria: detalha pelos itens do mês (ex.: Casa -> Condomínio, Luz...)
    var subs;
    if (!usarItens) {
      subs = listaSubs.map(function (s) {
        var sv = atual[n] && atual[n].subs[s] || 0;
        var sm = hist.reduce(function (acc, m) { return acc + (m[n] && m[n].subs[s] || 0); }, 0) / 12;
        return { nome: s, valor: r2_(sv), media: r2_(sm), diferenca: r2_(sv - sm) };
      });
    } else {
      subs = Object.keys(atual[n] ? atual[n].itens : {}).map(function (d) {
        var sv = atual[n].itens[d];
        var sm = hist.reduce(function (acc, m) { return acc + (m[n] && m[n].itens[d] || 0); }, 0) / 12;
        return { nome: d, valor: r2_(sv), media: r2_(sm), diferenca: r2_(sv - sm) };
      });
    }
    subs.sort(function (a, b) { return b.valor - a.valor; });
    return { nome: n, valor: r2_(v), media: r2_(media), variacao: media ? (v - media) / media : null, subs: subs, porItem: usarItens };
  }).filter(function (g) { return g.valor > 0 || g.media > 0; });
  grupos.sort(function (a, b) { return b.valor - a.valor; });

  var total = r2_(grupos.reduce(function (s, g) { return s + g.valor; }, 0));
  var media12 = r2_(mesesAnt.reduce(function (s, k) { return s + (porMes[k] || []).reduce(function (a, it) { return a + it.valor; }, 0); }, 0) / 12);
  var totalAnoPassado = r2_((porMes[kAnoPassado] || []).reduce(function (a, it) { return a + it.valor; }, 0));

  // ---- o que mudou (≥ alerta), com a subcategoria que mais pesou
  var mudancas = grupos.filter(function (g) { return g.variacao != null && Math.abs(g.variacao) >= alerta; })
    .map(function (g) {
      var sobe = g.variacao > 0;
      var maior = g.porItem ? null : g.subs.slice().sort(function (a, b) { return sobe ? b.diferenca - a.diferenca : a.diferenca - b.diferenca; })[0];
      return { grupo: g.nome, valor: g.valor, media: g.media, variacao: g.variacao, diferenca: r2_(g.valor - g.media),
        destaque: maior && Math.abs(maior.diferenca) >= 1 ? { nome: maior.nome, diferenca: maior.diferenca,
          variacao: maior.media ? maior.diferenca / maior.media : null } : null };
    })
    .sort(function (a, b) { return Math.abs(b.diferenca) - Math.abs(a.diferenca); });

  // ---- repasse
  function somaXP(k, filtro) { return r2_(reg.xp.filter(function (x) { return x.k === k && filtro(x); }).reduce(function (s, x) { return s + x.valor; }, 0)); }
  var famXP = somaXP(K, function (x) { return !!fam[norm_(x.categoria)]; });
  var famSan = r2_(reg.thuany.filter(function (t) { return t.pessoa === 'Trindade' && t.valores[K] != null; })
    .reduce(function (s, t) { return s + t.valores[K]; }, 0));
  var pessoalThuXP = somaXP(K, function (x) { return norm_(x.categoria) === 'PESSOAL THUANY'; });
  var inicial = r2_((famXP - famSan) / 2 + pessoalThuXP);
  var chaveInv = ano + '-' + (mes < 10 ? '0' : '') + mes;
  var invs = cfg.investimentos || {};
  var investimento = invs[chaveInv] != null ? invs[chaveInv] : (cfg.investimentoPadrao || 0);
  // Guardado = valor inicial + o investido em cada mês desde "guardadoDesde" até o mês do painel (padrão quando o mês não foi ajustado)
  var guardado = cfg.guardadoInicial || 0;
  var desde = String(cfg.guardadoDesde || '2026-12').split('-'), kd = chaveMes_(+desde[0], +desde[1]);
  for (var kg = kd; kg <= K; kg = somarMesChave_(kg, 1)) {
    var dg = deChave_(kg), ch = dg.ano + '-' + (dg.mes < 10 ? '0' : '') + dg.mes;
    guardado += invs[ch] != null ? Number(invs[ch]) : (cfg.investimentoPadrao || 0);
  }
  guardado = r2_(guardado);

  // ---- série dos últimos 6 meses (gasto da família)
  var serie = [];
  for (var j = 5; j >= 0; j--) {
    var kk = somarMesChave_(K, -j);
    serie.push({ ano: deChave_(kk).ano, mes: deChave_(kk).mes,
      total: r2_((porMes[kk] || []).reduce(function (a, it) { return a + it.valor; }, 0)) });
  }

  // ---- compromissos dos próximos 4 meses
  // A barra mostra só o que já é certo (parcelas + fixos) e o sazonal conhecido; a linha da média de 12 meses
  // mostra a referência. Folga = média − comprometido: quanto sobra para o dia a dia mantendo a média.
  var compromissos = [];
  var fixos = (cfg.fixosCasa || []).map(function (f) { return { nome: f.nome, valor: f.valor, categoria: f.categoria || 'DESPESAS CASA', tipo: 'fixo' }; });
  var ehLuz = function (x) { return /^LUZ$/.test(norm_(x.nome || x.estab)); };
  var luzMedia = r2_(mesesAnt.reduce(function (s, k) {
    return s + reg.xp.filter(function (x) { return x.k === k && ehLuz(x); }).reduce(function (a, x) { return a + x.valor; }, 0);
  }, 0) / 12);
  if (luzMedia > 0) fixos.push({ nome: 'Luz (média 12m)', valor: luzMedia, categoria: 'DESPESAS CASA', tipo: 'estimado' });
  var totalFixos = r2_(fixos.reduce(function (s, f) { return s + f.valor; }, 0));
  var nomesFixos = {}; (cfg.fixosCasa || []).forEach(function (f) { nomesFixos[norm_(f.nome)] = 1; if (f.estab) nomesFixos[norm_(f.estab)] = 1; });
  nomesFixos['LUZ'] = 1;

  // Parcelas da XP: parte da última fatura XP lançada até o mês (o mês escolhido pode ainda não ter a fatura)
  var kBase = 0;
  reg.xp.forEach(function (x) { if (x.k <= K && x.k > kBase && lerParcela_(x.parcela)) kBase = x.k; });
  var distBase = 0; if (kBase) { for (var kk2 = kBase; kk2 < K; kk2 = somarMesChave_(kk2, 1)) distBase++; }

  // Sazonais: gastos da família de 100+ que, no mesmo mês do ano passado, apareceram e não se repetiram nos 11 meses seguintes,
  // e que também apareceram há 2 anos ou são de categoria tipicamente anual (IPVA/seguro, educação, presentes, viagens).
  var CAT_ANUAIS = { 'CARRO - IPVA/SEGURO': 1, 'SOPHIE - EDUCAÇÃO': 1, 'PRESENTES/DOAÇÕES': 1, 'VIAGENS': 1 };
  var chaveItem = function (d) {   // "IFOOD DEZEMBRO" e "IFOOD NOVEMBRO" são o mesmo gasto: tira o nome do mês
    var c = norm_(baseDoRotulo_(semParcelaNoNome_(d)));
    MESES.forEach(function (m) { c = c.replace(new RegExp('\\b(DE\\s+)?' + m + '\\b', 'g'), ''); });
    return c.replace(/\s+/g, ' ').trim();
  };
  function itensDoMes(k) {   // [{chave, nome, valor, categoria, parcelado}]
    var m = {};
    reg.xp.forEach(function (x) {
      if (x.k !== k || !fam[norm_(x.categoria)]) return;
      var c = chaveItem(x.nome || x.estab);
      m[c] = m[c] || { chave: c, nome: semParcelaNoNome_(x.nome || x.estab), valor: 0, categoria: fam[norm_(x.categoria)], parcelado: false };
      m[c].valor += x.valor; if (lerParcela_(x.parcela)) m[c].parcelado = true;
    });
    reg.thuany.forEach(function (t) {
      if (t.pessoa !== 'Trindade' || t.valores[k] == null) return;
      var c = chaveItem(t.descricao);
      m[c] = m[c] || { chave: c, nome: baseDoRotulo_(t.descricao), valor: 0, categoria: fam[norm_(t.categoria)] || 'COMPRAS', parcelado: false };
      m[c].valor += t.valores[k]; if (totalDoRotulo_(t.descricao)) m[c].parcelado = true;
    });
    return m;
  }
  function sazonaisDe(kf) {
    if (cfg.sazonais === false) return [];
    var kAno = somarMesChave_(kf, -12), base = itensDoMes(kAno), doisAnos = itensDoMes(somarMesChave_(kf, -24));
    var depois = {};
    for (var q = 1; q <= 11; q++) { var kq = somarMesChave_(kAno, q); if (kq > K) break; Object.keys(itensDoMes(kq)).forEach(function (c) { depois[c] = 1; }); }
    return Object.keys(base).map(function (c) { return base[c]; }).filter(function (it) {
      return it.valor >= 100 && !it.parcelado && !nomesFixos[it.chave] && !depois[it.chave] &&
        (doisAnos[it.chave] || CAT_ANUAIS[norm_(it.categoria)]);
    }).map(function (it) {
      var d = deChave_(kAno);
      return { nome: it.nome, valor: r2_(it.valor), categoria: it.categoria, quando: MESES_MIN[d.mes - 1] + '/' + String(d.ano).slice(2),
        repetiu: !!doisAnos[it.chave] };
    }).sort(function (x, y) { return y.valor - x.valor; });
  }

  // horizonte: até o último mês com parcela (mínimo 2, máximo 24)
  var horizonte = 2;
  reg.xp.forEach(function (x) {
    var p = lerParcela_(x.parcela);
    if (x.k === kBase && p && fam[norm_(x.categoria)]) horizonte = Math.max(horizonte, p.total - p.atual - distBase);
  });
  reg.thuany.forEach(function (t) {
    if (t.pessoa !== 'Trindade') return;
    Object.keys(t.valores).forEach(function (k) { k = +k; if (k > K) { var n = 0; for (var kk = K; kk < k; kk = somarMesChave_(kk, 1)) n++; horizonte = Math.max(horizonte, n); } });
  });
  horizonte = Math.min(horizonte, 24);
  if (etapa === 'essencial') horizonte = 0;
  for (var a = 1; a <= horizonte; a++) {
    var kf = somarMesChave_(K, a), parcelas = [];
    reg.xp.forEach(function (x) {     // parcelas da XP que ainda vão cair
      var p = lerParcela_(x.parcela), n = a + distBase;
      if (x.k === kBase && p && fam[norm_(x.categoria)] && p.atual + n <= p.total)
        parcelas.push({ nome: semParcelaNoNome_(x.nome || x.estab), parcela: (p.atual + n) + ' de ' + p.total, valor: x.valor,
          categoria: fam[norm_(x.categoria)], fonte: 'XP' });
    });
    reg.thuany.forEach(function (t) { // linhas da Thuany (família) já projetadas no mês
      var tot = totalDoRotulo_(t.descricao);
      if (t.pessoa === 'Trindade' && t.valores[kf] != null && tot) {
        var n = parcelaDoRotulo_(t.descricao, kf, t.ano || deChave_(kf).ano);
        parcelas.push({ nome: baseDoRotulo_(t.descricao), parcela: n ? n + ' de ' + tot : tot + 'x', valor: t.valores[kf],
          categoria: fam[norm_(t.categoria)] || 'COMPRAS', fonte: 'SAN' });
      }
    });
    parcelas.sort(function (x, y) { return y.valor - x.valor; });
    var saz = sazonaisDe(kf);
    var tp = r2_(parcelas.reduce(function (s, p) { return s + p.valor; }, 0));
    var ts = r2_(saz.reduce(function (s, p) { return s + p.valor; }, 0));
    var comprometido = r2_(tp + totalFixos + ts);
    compromissos.push({ ano: deChave_(kf).ano, mes: deChave_(kf).mes, parcelas: parcelas, fixos: fixos, sazonais: saz,
      totalParcelas: tp, totalFixos: totalFixos, totalSazonais: ts, comprometido: comprometido,
      media: media12, folga: r2_(media12 - comprometido) });
  }

  // ---- pessoais
  function lista(arr) { return arr.sort(function (x, y) { return y.valor - x.valor; }); }
  var pessoais = {
    trindade: lista(reg.xp.filter(function (x) { return x.k === K && norm_(x.categoria) === 'PESSOAL'; })
      .map(function (x) { return { nome: x.nome || x.estab, valor: x.valor, origem: 'XP' }; })),
    thuanyNoXP: lista(reg.xp.filter(function (x) { return x.k === K && norm_(x.categoria) === 'PESSOAL THUANY'; })
      .map(function (x) { return { nome: x.nome || x.estab, valor: x.valor, origem: 'XP' }; })),
    thuany: lista(reg.thuany.filter(function (t) { return t.pessoa === 'Meu' && t.valores[K] != null; })
      .map(function (t) { return { nome: t.descricao, valor: t.valores[K], origem: 'SAN' }; })),
    mae: lista(reg.thuany.filter(function (t) { return t.pessoa === 'Mãe' && t.valores[K] != null; })
      .map(function (t) { return { nome: t.descricao, valor: t.valores[K], origem: 'SAN' }; }))
  };

  if (etapa === 'essencial') {   // primeira resposta: sem compromissos, pessoais e subcategorias (vêm na segunda)
    grupos = grupos.map(function (g) { return { nome: g.nome, valor: g.valor, media: g.media, variacao: g.variacao, porItem: g.porItem, subs: null }; });
    pessoais = null; compromissos = null;
  }
  return {
    etapa: etapa,
    ref: { ano: ano, mes: mes, mesNome: MESES[mes - 1] },
    total: total, media12: media12, totalAnoPassado: totalAnoPassado,
    variacaoMedia: media12 ? (total - media12) / media12 : null,
    variacaoAnoPassado: totalAnoPassado ? (total - totalAnoPassado) / totalAnoPassado : null,
    grupos: grupos, mudancas: mudancas, serie: serie,
    repasse: { familiaXP: famXP, familiaSantander: famSan, pessoalThuanyXP: pessoalThuXP, inicial: inicial,
      investimento: investimento, final: r2_(inicial - investimento) },
    guardado: guardado, guardadoNoMes: K >= kd ? r2_(investimento) : 0, compromissos: compromissos, pessoais: pessoais
  };
}

// ---------------------------------------------------------------- leitura

/** dados = { ano, mes, etapa:'essencial'|'completo' } */
function painel_(dados) {
  var t0 = Date.now(), ano = Number(dados.ano), mes = Number(dados.mes);
  var cfg = lerConfig_();
  var r = obterRegistros_([ano - 2, ano - 1, ano]);   // 2 anos para trás: média de 12 meses e sazonais
  cfg.categoriasFamilia = r.familia;
  var t1 = Date.now();
  var p = calcularPainel_(r.reg, cfg, ano, mes, { etapa: dados.etapa || 'completo' });
  p.situacao = situacaoDoMes_(ano, mes, cfg);
  p.repasseFeito = (cfg.repasses || {})[ano + '-' + (mes < 10 ? '0' : '') + mes] || null;
  p.tempos = Object.assign({}, r.tempos, { calcular: Date.now() - t1, total: Date.now() - t0 });
  return p;
}

// ---------------------------------------------------------------- memória (cache) das planilhas
// As linhas lidas ficam guardadas 15 minutos no Apps Script. Toda gravação feita pelo app apaga a memória.
var CACHE_SEGUNDOS = 900, CACHE_PEDACO = 90000;

function obterRegistros_(anos) {
  var tempos = { cache: true }, t = Date.now();
  var chave = 'reg:' + anos.join(',') + ':' + versaoCache_();
  var guardado = lerCacheGrande_(chave);
  if (guardado) { tempos.lerMemoria = Date.now() - t; return { reg: guardado.reg, familia: guardado.familia, tempos: tempos }; }
  tempos.cache = false;
  var reg = { xp: lerRegistrosXP_(anos), thuany: null };
  tempos.lerXP = Date.now() - t; t = Date.now();
  reg.thuany = lerRegistrosThuany_(anos);
  tempos.lerThuany = Date.now() - t; t = Date.now();
  var familia = lerCategoriasFamilia_();
  gravarCacheGrande_(chave, { reg: reg, familia: familia });
  tempos.guardarMemoria = Date.now() - t;
  return { reg: reg, familia: familia, tempos: tempos };
}

/** Trocar a versão invalida toda a memória de uma vez (as chaves antigas expiram sozinhas). */
function versaoCache_() {
  var c = CacheService.getScriptCache(), v = c.get('reg:versao');
  if (!v) { v = String(Date.now()); c.put('reg:versao', v, 21600); }
  return v;
}
function invalidarCache_() { try { CacheService.getScriptCache().put('reg:versao', String(Date.now()), 21600); } catch (e) { } }

function gravarCacheGrande_(chave, obj) {
  try {
    var txt = JSON.stringify(obj), partes = {}, n = Math.ceil(txt.length / CACHE_PEDACO);
    for (var i = 0; i < n; i++) partes[chave + ':' + i] = txt.substr(i * CACHE_PEDACO, CACHE_PEDACO);
    partes[chave + ':n'] = String(n);
    CacheService.getScriptCache().putAll(partes, CACHE_SEGUNDOS);
  } catch (e) { /* sem memória: o app só fica mais lento, não errado */ }
}
function lerCacheGrande_(chave) {
  try {
    var c = CacheService.getScriptCache(), n = Number(c.get(chave + ':n') || 0);
    if (!n) return null;
    var ks = []; for (var i = 0; i < n; i++) ks.push(chave + ':' + i);
    var got = c.getAll(ks), txt = '';
    for (var j = 0; j < n; j++) { if (got[ks[j]] == null) return null; txt += got[ks[j]]; }
    return JSON.parse(txt);
  } catch (e) { return null; }
}

/**
 * Quais arquivos do mês já foram lançados pelo app (lê a App_Itens).
 * Meses antes de "inicioApp" foram lançados à mão: contam como completos.
 */
function situacaoDoMes_(ano, mes, cfg) {
  var ini = String(cfg.inicioApp || '2026-12').split('-');
  if (chaveMes_(ano, mes) < chaveMes_(+ini[0], +ini[1])) return { xp: true, san: true, deb: true, nu: null, antigo: true };
  var s = { xp: false, san: false, deb: false, nu: null };
  var det = detalhesDoMes_(ano, mes);
  Object.keys(det).forEach(function (k) {
    (det[k].itens || []).forEach(function (it) {
      if (it.origem === 'XP') s.xp = true;
      if (it.origem === 'SAN') s.san = true;
      if (it.origem === 'DEB') s.deb = true;
    });
  });
  return s;
}

/** Só a lista oficial (Val_Unicos E2:E…), sem ler o dicionário inteiro. */
function lerCategoriasOficiais_() {
  return planilhaOrcamento_().getSheetByName(ABA_DICIONARIO).getRange('E2:E60').getValues()
    .map(function (l) { return String(l[0]).trim(); }).filter(String);
}

function lerCategoriasFamilia_() {
  var sh = planilhaOrcamento_().getSheetByName('App_Calc');
  if (!sh) return CATEGORIAS_FAMILIA_PADRAO;
  var v = sh.getRange('F2:F50').getValues().map(function (l) { return String(l[0]).trim(); }).filter(String);
  return v.length ? v : CATEGORIAS_FAMILIA_PADRAO;
}

function lerRegistrosXP_(anos) {
  var ss = planilhaOrcamento_(), tabs = tabelas_(ss), out = [];
  anos.forEach(function (a) {
    var t = tabs[nomesDoAno_(a).tabelaANO]; if (!t) return;
    var L = linhasDeDados_(t); if (!L.qtd) return;
    var sh = ss.getSheetByName(t.aba);
    var v = sh.getRange(L.primeira, 3, L.qtd, 8).getValues();        // C..J
    var vis = sh.getRange(L.primeira, 9, L.qtd, 2).getDisplayValues(); // I, J como aparecem
    v.forEach(function (l, i) {
      var m = MESES.indexOf(norm_(l[0])); if (m < 0) return;
      var valor = numero_(l[4]); if (!isFinite(valor) || !valor) return;
      out.push({ k: chaveMes_(a, m + 1), data: dataDaCelula_(l[1]), estab: String(l[2]).trim(), valor: valor,
        parcela: String(l[5] || '-'), nome: String(vis[i][0] || '').trim(), categoria: String(vis[i][1] || '').trim() });
    });
  });
  return out;
}

function lerRegistrosThuany_(anos) {
  var ss = planilhaThuany_(), tabs = tabelas_(ss), out = [];
  anos.forEach(function (a) {
    var t = tabs[nomesDoAno_(a).tabelaThuany]; if (!t) return;
    var L = linhasDeDados_(t); if (!L.qtd) return;
    var sh = ss.getSheetByName(t.aba), larg = t.c1 - t.c0, proximaExiste = !!tabs[nomesDoAno_(a + 1).tabelaThuany];
    var cab = sh.getRange(t.r0 + 1, 1, 1, larg).getValues()[0];
    var colMes = {};   // índice da coluna -> chaveMes
    cab.forEach(function (h, c) {
      var m = String(h).trim().toUpperCase().match(/^([A-Z]{3})(\d{2})?$/);
      if (!m) return; var idx = MESES_ABREV.indexOf(m[1]); if (idx < 0) return;
      if (m[2] && proximaExiste) return;   // depois da virada, JAN/FEV do ano seguinte valem na aba nova (não contar duas vezes)
      colMes[c] = chaveMes_(m[2] ? 2000 + (+m[2]) : a, idx + 1);
    });
    sh.getRange(L.primeira, 1, L.qtd, larg).getValues().forEach(function (l) {
      if (!l[0]) return;
      var valores = {}, tem = false;
      Object.keys(colMes).forEach(function (c) {
        var n = l[c] === '' ? NaN : numero_(l[c]);
        if (isFinite(n) && n) { valores[colMes[c]] = (valores[colMes[c]] || 0) + n; tem = true; }
      });
      if (tem) out.push({ ano: a, descricao: String(l[0]).trim(), pessoa: String(l[1]).trim(), categoria: String(l[2]).trim(), valores: valores });
    });
  });
  return out;
}

/**
 * Primeira chamada do app: quem é, configuração, categorias e o painel do último mês lançado.
 * dados = { ano?, mes? } — sem mês, usa o último mês que tem fatura XP na ANO.
 */
function inicio_(dados, email) {
  var cfg = lerConfig_();
  var hoje = new Date(), anoHoje = hoje.getFullYear();
  var t0 = Date.now();
  var anos = [anoHoje - 2, anoHoje - 1, anoHoje];
  var lido = obterRegistros_(anos), reg = lido.reg;
  cfg.categoriasFamilia = lido.familia;
  var meses = {}; reg.xp.forEach(function (x) { meses[x.k] = 1; });
  var lista = Object.keys(meses).map(Number).sort(function (a, b) { return a - b; });
  var ultimo = lista.length ? lista[lista.length - 1] : chaveMes_(anoHoje, hoje.getMonth() + 1);
  // o seletor também mostra o mês atual e os 3 seguintes, mesmo ainda sem fatura
  var kHoje = chaveMes_(anoHoje, hoje.getMonth() + 1);
  for (var f = 0; f <= 3; f++) { var kx = somarMesChave_(kHoje, f); if (lista.indexOf(kx) < 0) lista.push(kx); }
  lista.sort(function (a, b) { return a - b; });
  var ref = dados && dados.ano ? chaveMes_(Number(dados.ano), Number(dados.mes)) : ultimo;
  var proximo = somarMesChave_(ultimo, 1);
  var t1 = Date.now();
  var painel = calcularPainel_(reg, cfg, deChave_(ref).ano, deChave_(ref).mes, { etapa: 'essencial' });
  painel.situacao = situacaoDoMes_(deChave_(ref).ano, deChave_(ref).mes, cfg);
  painel.repasseFeito = (cfg.repasses || {})[deChave_(ref).ano + '-' + (deChave_(ref).mes < 10 ? '0' : '') + deChave_(ref).mes] || null;
  painel.tempos = Object.assign({}, lido.tempos, { calcular: Date.now() - t1, total: Date.now() - t0 });
  return {
    usuario: { email: email, nome: nomeDoUsuario_(email), versao: VERSAO },
    config: cfg,
    categorias: lerCategoriasOficiais_(),
    meses: lista.map(deChave_),
    ultimoLancado: deChave_(ultimo),
    proximoAEnviar: deChave_(proximo),
    painel: painel
  };
}


/** "Ar Condicionado Split (9 de 12)" -> "Ar Condicionado Split"; também "(de 1)". */
function semParcelaNoNome_(nome) { return String(nome || '').replace(/\s*\((\d+\s*)?de\s*\d+\)\s*$/i, '').trim(); }

/**
 * Número da parcela de um rótulo da Lançamentos no mês kf. "NIKE 3x(nov-jan27)" em dez/26 -> 2.
 * O ano de início não está escrito: testa o ano da aba, o anterior e o seguinte e fica com o que põe kf dentro do parcelamento.
 */
function parcelaDoRotulo_(rotulo, kf, anoAba) {
  var tot = totalDoRotulo_(rotulo), m = String(rotulo).match(/\(\s*([a-zç]{3})\d{0,2}\s*-/i);
  if (!tot || !m) return null;
  var idx = MESES_MIN.indexOf(m[1].toLowerCase()); if (idx < 0) return null;
  var tentativas = [anoAba, anoAba - 1, anoAba + 1];
  for (var i = 0; i < tentativas.length; i++) {
    var ini = chaveMes_(tentativas[i], idx + 1), n = 1;
    for (var k = ini; k < kf && n <= tot + 1; k = somarMesChave_(k, 1)) n++;
    if (ini <= kf && n <= tot) return n;
  }
  return null;
}
