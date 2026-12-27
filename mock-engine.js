/* gerado por build-mock.sh — não editar */
/**
 * Util.gs — funções puras (sem acesso a planilha). Testáveis fora do Apps Script.
 */

var MESES = ['JANEIRO', 'FEVEREIRO', 'MARÇO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO'];
var MESES_ABREV = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
var MESES_MIN = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/**
 * Mapeia a escolha do app para o que a planilha da Thuany usa na coluna Pessoa.
 * Atenção: na planilha dela, "Trindade" quer dizer FAMÍLIA (dividido com ele). Gasto só dele, pago por ela, é "Só Trindade".
 */
var PESSOA_THUANY = { 'Família': 'Trindade', 'Thuany': 'Meu', 'Mãe Thuany': 'Mãe', 'Trindade': 'Só Trindade' };
var SO_TRINDADE = 'Só Trindade';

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

/**
 * Lê o cabeçalho de uma aba da Thuany (Lançamentos{yy}) e diz onde está cada mês.
 *  - cab = linha 2 (ao menos A..Q); a = ano da aba; proximaExiste = a aba do ano seguinte já existe
 *  - meses: { chaveMes: índice da coluna (0-based) }. O ano de cada coluna vem do cabeçalho: JAN26 vale 2026; sem número, vale o ano da aba
 *    e, quando a sequência volta (DEZ -> JAN), o ano seguinte. Colunas do ano seguinte não contam quando a aba nova já existe.
 *  - padrao: true quando a aba tem o formato de hoje (Descrição, Pessoa, Categoria, JAN..DEZ nas colunas D..O). Abas antigas
 *    (a de 2024 começa em JUL e não tem Categoria) não são lidas como categoria nem abertas no editor.
 */
function colunasThuany_(cab, a, proximaExiste) {
  var meses = {}, ant = -1, ano = a;
  var padrao = norm_(cab[0]) === 'DESCRIÇÃO' && norm_(cab[1]) === 'PESSOA' && norm_(cab[2]) === 'CATEGORIA';
  for (var c = 0; c < cab.length; c++) {
    var m = String(cab[c]).trim().toUpperCase().match(/^([A-Z]{3})(\d{2})?$/); if (!m) continue;
    var idx = MESES_ABREV.indexOf(m[1]); if (idx < 0) continue;
    var anoCol;
    if (m[2]) anoCol = 2000 + (+m[2]);
    else { if (ant >= 0 && idx < ant) ano++; anoCol = ano; ant = idx; }
    if (padrao && c < 3) continue;
    if (anoCol > a && proximaExiste) continue;   // depois da virada, JAN/FEV do ano seguinte valem na aba nova (não contar duas vezes)
    var kc = chaveMes_(anoCol, idx + 1);
    if (meses[kc] == null) meses[kc] = c;   // cabeçalho repetido (ex.: sobra de outra tabela à direita): vale o primeiro
  }
  for (var i = 0; i < 12 && padrao; i++) if (String(cab[3 + i] || '').trim().toUpperCase().slice(0, 3) !== MESES_ABREV[i]) padrao = false;
  return { meses: meses, padrao: padrao };
}

/** Layout de uma aba Lançamentos{yy} já aberta (lê só o cabeçalho). Veja colunasThuany_. */
function layoutThuanyAba_(sh, a, proximaExiste) {
  var cab = sh.getRange(LINHA_CAB_THUANY, 1, 1, 17).getValues()[0];
  return colunasThuany_(cab, a, !!proximaExiste);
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
    totalDoRotulo_: totalDoRotulo_, colunaThuany_: colunaThuany_, colunasThuany_: colunasThuany_, layoutThuanyAba_: layoutThuanyAba_, lerData_: lerData_, dataTexto_: dataTexto_,
    chaveDupXP_: chaveDupXP_, marcarDuplicados_: marcarDuplicados_, valoresProximos_: valoresProximos_, ajustarLinha_: ajustarLinha_ };
}

/** Chaves estáveis (a aba pessoal recebe linhas novas no topo, então lá a chave não usa o número da linha). */
function chaveDetPessoal_(data, original, valor, parcela) { return 'P|' + String(data) + '|' + norm_(original) + '|' + Number(valor).toFixed(2) + '|' + String(parcela || '-'); }
function chaveDetThuany_(aba, linha, desc) { return 'T|' + aba + '|' + linha + '|' + norm_(desc); }
function chaveDetANO_(ano, linha, estab, valor) { return 'A|' + ano + '|' + linha + '|' + norm_(estab) + '|' + Number(valor).toFixed(2); }

/**
 * Coluna Pessoa da planilha da Thuany. Nomes antigos: Trindade (= família), Só Trindade (= só dele).
 * Nomes novos (depois da manutenção "Pessoa na planilha da Thuany"): Família e Trindade (= só dele).
 * Dentro do app continuam os códigos antigos ('Trindade' = família, 'Só Trindade' = só dele); só a leitura e a gravação traduzem.
 */
function novasThu_() { try { return !!lerConfig_().pessoasThuanyNovas; } catch (e) { return false; } }
function pessoaDaPlanilhaThu_(v, novas) {
  v = String(v == null ? '' : v).trim(); if (novas == null) novas = novasThu_();
  if (v === 'Família') return 'Trindade';
  if (v === 'Trindade') return novas ? SO_TRINDADE : 'Trindade';
  return v;
}
function pessoaNaPlanilhaThu_(cod, novas) {
  if (novas == null) novas = novasThu_();
  if (!novas) return cod;
  return cod === 'Trindade' ? 'Família' : cod === SO_TRINDADE ? 'Trindade' : cod;
}

/** Texto vindo de fatura, arquivo ou do app: se começar com = + @, vai com apóstrofo para a planilha não tratar como fórmula. */
function textoSeguro_(t) {
  var s = String(t == null ? '' : t);
  return /^[=+@]/.test(s.trim()) ? "'" + s : s;
}

/** Loja sem os sufixos que o app acrescenta: " · 01/11", " · linha 7", " (2)", "4x(out-jan27)". */
function lojaBase_(t) {
  return baseDoRotulo_(String(t || '').replace(/\s*·\s*(\d{2}\/\d{2}|linha \d+)(\s*\(\d+\))?\s*$/i, '')).trim();
}

/** Chave de um item para comparar meses: "IFOOD DEZEMBRO" e "IFOOD NOVEMBRO" são o mesmo item; "LOJA · 01/11" é a LOJA. */
function chaveItem_(d) {
  return norm_(lojaBase_(d)).replace(/\b(JANEIRO|FEVEREIRO|MARCO|MARÇO|ABRIL|MAIO|JUNHO|JULHO|AGOSTO|SETEMBRO|OUTUBRO|NOVEMBRO|DEZEMBRO|JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ)\b\/?(\d{2,4})?/g, '').replace(/\s+/g, ' ').trim() || norm_(d);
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
  var casal = (cfg && cfg.nomesDoCasal) || (typeof nomesDoCasalPadrao_ === 'function' ? nomesDoCasalPadrao_() : []);   // nomes reais só no servidor (fora do site)
  movs.forEach(function (m) {
    var d = norm_(m.descricao), t = norm_(m.tipo);
    var motivo = null;
    if (m.entrada) motivo = 'entrada de dinheiro';
    else if (/POUPANCA|POUPANÇA|APLICACAO|APLICAÇÃO|RESGATE/.test(d + ' ' + t)) motivo = 'transferência para investimento';
    else if (/\bIOF\b/.test(d + ' ' + t)) motivo = 'IOF';
    else if (/PAGAMENTO (DE )?FATURA|PAG(TO)? FATURA|FATURA (DO )?CARTAO|PAGAMENTO CARTAO/.test(d + ' ' + t)) motivo = 'pagamento da fatura do cartão';
    else if (casal.some(function (n) { return d.indexOf(norm_(n).slice(0, 18)) >= 0; })) motivo = 'transferência entre o casal';
    else if (!m.data || m.data.ano !== mesRef.ano || m.data.mes !== mesRef.mes) motivo = 'fora do mês de referência';
    if (motivo) {
      m.motivoIgnorado = motivo;
      ignorados.push({ data: m.data ? dataTexto_(m.data) : '', descricao: m.descricao, original: m.original || '', valor: m.valor, motivo: motivo,
        depois: !!(motivo === 'fora do mês de referência' && m.data && (m.data.ano * 12 + m.data.mes > mesRef.ano * 12 + mesRef.mes)) });
    }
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

// ---------------------------------------------------------------- Nubank (CSV)

/**
 * CSV do Nubank: "date,title,amount" separado por VÍRGULA, com aspas em volta dos valores ("107,89", "- 2.417,02")
 * e aspas dobradas dentro do texto (IOF de ""Anthropic* Claude Sub""). A parcela vem no fim do título: " - Parcela 3/12".
 */
function lerCSVNubank_(texto) {
  var linhas = separarCSV_(String(texto).replace(/^﻿/, ''), ',').filter(function (c) { return c.join('').trim(); });
  if (!linhas.length) throw erro_('ARQUIVO', 'O CSV está vazio.');
  var cab = linhas[0].map(function (s) { return norm_(s); });
  var idx = { data: cab.indexOf('DATE'), titulo: cab.indexOf('TITLE'), valor: cab.indexOf('AMOUNT') };
  if (idx.data < 0) idx.data = cab.indexOf('DATA');
  if (idx.titulo < 0) idx.titulo = cab.indexOf('DESCRIÇÃO') >= 0 ? cab.indexOf('DESCRIÇÃO') : cab.indexOf('TITULO');
  if (idx.valor < 0) idx.valor = cab.indexOf('VALOR');
  if (idx.data < 0 || idx.titulo < 0 || idx.valor < 0) throw erro_('ARQUIVO', 'Não reconheci o CSV do Nubank (esperava date,title,amount).');
  return linhas.slice(1).map(function (c, i) {
    var titulo = String(c[idx.titulo] || '').trim(), parcela = '-';
    var m = titulo.match(/\s*-\s*Parcela\s+(\d{1,2})\s*\/\s*(\d{1,2})\s*$/i);
    if (m) { parcela = (+m[1]) + ' de ' + (+m[2]); titulo = titulo.slice(0, m.index).trim(); }
    var d = lerData_(c[idx.data]);
    return { linhaArquivo: i + 2, data: d ? dataTexto_(d) : String(c[idx.data] || '').trim(), descricao: titulo, original: String(c[idx.titulo] || '').trim(),
      valor: numeroBR_(String(c[idx.valor] || '').replace(/\s/g, '')), parcela: parcela };
  });
}

/** CSV com aspas (RFC 4180): devolve linhas de células. */
function separarCSV_(t, sep) {
  var out = [], linha = [], cel = '', aspas = false;
  for (var i = 0; i < t.length; i++) {
    var ch = t[i];
    if (aspas) {
      if (ch === '"') { if (t[i + 1] === '"') { cel += '"'; i++; } else aspas = false; }
      else cel += ch;
    } else if (ch === '"') aspas = true;
    else if (ch === sep) { linha.push(cel); cel = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; linha.push(cel); out.push(linha); linha = []; cel = ''; }
    else cel += ch;
  }
  if (cel !== '' || linha.length) { linha.push(cel); out.push(linha); }
  return out;
}

var ENCARGO_REGEX = /MULTA|JUROS|\bIOF\b|ENCARGO|REFINANCIAMENTO|TARIFA|ANUIDADE/i;

// ---------------------------------------------------------------- mês do arquivo

/**
 * Mês de vencimento que o CONTEÚDO de uma fatura indica: a compra mais recente (sem parcela) mais um mês.
 * Ex.: compras até 19/11 -> fatura de dezembro. datas = ['dd/mm/aaaa', ...]
 */
function mesPelasCompras_(datas) {
  var maior = 0;
  datas.forEach(function (s) { var d = lerData_(s); if (d) maior = Math.max(maior, d.ano * 10000 + d.mes * 100 + d.dia); });
  if (!maior) return null;
  var s = somarMeses_(Math.floor(maior / 10000), Math.floor(maior / 100) % 100, 1);
  return { ano: s.ano, mes: s.mes };
}

/** Mês mais frequente entre as datas (para os prints do extrato: débitos de novembro -> referência dezembro). */
function mesMaisFrequente_(datas) {
  var c = {};
  datas.forEach(function (d) { if (d) { var k = d.ano * 100 + d.mes; c[k] = (c[k] || 0) + 1; } });
  var ks = Object.keys(c); if (!ks.length) return null;
  ks.sort(function (a, b) { return c[b] - c[a]; });
  return { ano: Math.floor(+ks[0] / 100), mes: +ks[0] % 100 };
}

/**
 * Confere o mês escolhido com o que o arquivo diz (nome e conteúdo). Devolve null se bate,
 * ou { detectado:{ano,mes}, motivos:[...] } se o arquivo parece ser de outro mês.
 */
function conferirMes_(ref, pelaNome, peloConteudo, textoConteudo) {
  var mot = [], det = null;
  var igual = function (a, b) { return a && b && a.ano === b.ano && a.mes === b.mes; };
  var nomeMes = function (m) { return MESES[m.mes - 1].toLowerCase() + '/' + m.ano; };
  if (peloConteudo && !igual(peloConteudo, ref)) { det = peloConteudo; mot.push(textoConteudo + ' indica ' + nomeMes(peloConteudo)); }
  if (pelaNome && !igual(pelaNome, ref)) { det = det || pelaNome; mot.push('o nome do arquivo indica ' + nomeMes(pelaNome)); }
  if (!mot.length) return null;
  return { detectado: det, motivos: mot };
}

// ---------------------------------------------------------------- prints do extrato: emenda

/**
 * Prints tirados em sequência costumam repetir o fim do anterior no começo do seguinte.
 * Para cada print k+1, acha o maior trecho do COMEÇO dele que é igual ao FIM do print k (na mesma ordem) e marca
 * esses movimentos como "emenda": aparecem riscados no Resultado da Leitura e não entram duas vezes.
 * Movimentos iguais que NÃO estão na emenda (ex.: dois cafés de mesmo valor no mesmo dia, no meio de um print) continuam.
 * movs = [{imagem, data, tipo, descricao, valor, entrada}] na ordem lida. Devolve os mesmos objetos com .emenda = nº do print repetido.
 */
function marcarEmendas_(movs) {
  var chave = function (m) { return [String(m.data).toUpperCase(), norm_(m.tipo), norm_(m.descricao), Number(m.valor).toFixed(2), !!m.entrada].join('|'); };
  var porImg = {}, ordem = [];
  movs.forEach(function (m) { var k = Number(m.imagem); if (!porImg[k]) { porImg[k] = []; ordem.push(k); } porImg[k].push(m); });
  ordem.sort(function (a, b) { return a - b; });
  for (var i = 1; i < ordem.length; i++) {
    var ant = porImg[ordem[i - 1]].filter(function (m) { return !m.emenda; }), atu = porImg[ordem[i]];
    if (!ant.length) ant = porImg[ordem[i - 1]];
    var melhor = 0;
    for (var t = Math.min(ant.length, atu.length); t >= 1; t--) {
      var ok = true;
      for (var j = 0; j < t; j++) if (chave(ant[ant.length - t + j]) !== chave(atu[j])) { ok = false; break; }
      if (ok) { melhor = t; break; }
    }
    for (var q = 0; q < melhor; q++) atu[q].emenda = ordem[i - 1];
  }
  return movs;
}

if (typeof module !== 'undefined') {
  module.exports.lerCSVXP_ = lerCSVXP_; module.exports.numeroBR_ = numeroBR_; module.exports.vencimentoDoNome_ = vencimentoDoNome_;
  module.exports.dataComAno_ = dataComAno_; module.exports.casaPadrao_ = casaPadrao_; module.exports.agrupar_ = agrupar_;
  module.exports.classificarExtrato_ = classificarExtrato_; module.exports.sugerirPorSemelhanca_ = sugerirPorSemelhanca_;
  module.exports.lerCSVNubank_ = lerCSVNubank_; module.exports.separarCSV_ = separarCSV_; module.exports.mesPelasCompras_ = mesPelasCompras_;
  module.exports.mesMaisFrequente_ = mesMaisFrequente_; module.exports.conferirMes_ = conferirMes_; module.exports.marcarEmendas_ = marcarEmendas_;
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
 * reg.thuany: [{descricao, pessoa:'Trindade'|'Meu'|'Mãe'|'Só Trindade', categoria, valores:{k: valor}}]
 * reg.pessoal: [{k, data, desc, valor, parcela, categoria, meio, evento, origem}]   (aba Pessoal Trindade; pode faltar)
 * cfg: lerConfig_() + {categoriasFamilia, investimentos:{'2026-12':2000}}
 */
var TC_INICIO = 0;
function calcularPainel_(reg, cfg, ano, mes, opcoes) {
  TC_INICIO = Date.now();
  var etapa = (opcoes && opcoes.etapa) || 'completo';   // 'essencial' = só o que aparece ao abrir
  var K = chaveMes_(ano, mes);
  var fam = {}; (cfg.categoriasFamilia || CATEGORIAS_FAMILIA_PADRAO).forEach(function (c) { fam[norm_(c)] = c; });
  var alerta = cfg.alertaVariacao || 0.10;

  // ---- itens da família por mês (XP + Thuany "Trindade")
  var porMes = {};   // k -> [{fonte, desc, valor, categoria, evento, macro}]
  var EV = reg.eventos || {};   // 'XP|ano|linha' / 'THUANY|ano|linha' -> {evento, macro} (trilha do app)
  function add(k, it) { (porMes[k] = porMes[k] || []).push(it); }
  reg.xp.forEach(function (x) {
    var c = fam[norm_(x.categoria)], e = EV['XP|' + deChave_(x.k).ano + '|' + x.linha] || {};
    if (c) add(x.k, { fonte: origemXP_(x), desc: x.nome || x.estab, valor: x.valor, categoria: c, evento: e.evento || '', macro: e.macro || '', data: x.data, parc: lerParcela_(x.parcela) });
  });
  reg.thuany.forEach(function (t) {
    if (t.pessoa !== 'Trindade') return;
    var c = fam[norm_(t.categoria)] || (t.categoria ? null : 'COMPRAS');   // família sem categoria: conta em Compras (raro)
    if (!c) return;
    var e = EV['THUANY|' + t.ano + '|' + t.linha] || {};
    var totP = totalDoRotulo_(t.descricao);
    Object.keys(t.valores).forEach(function (k) {
      var at = totP ? parcelaDoRotulo_(t.descricao, +k, t.ano) : null;
      add(+k, { fonte: 'SAN', desc: t.descricao, valor: t.valores[k], categoria: c, evento: e.evento || '', macro: e.macro || '', parc: at ? { atual: at, total: totP } : null });
    });
  });

  function totaisDoMes(k, semEventos) {
    var g = {};
    (porMes[k] || []).forEach(function (it) {
      if (semEventos && it.evento) return;
      var gd = grupoDe_(it.categoria, cfg.grupos);
      var G = g[gd.grupo] = g[gd.grupo] || { total: 0, subs: {}, itens: {} };
      G.total += it.valor;
      G.subs[gd.sub] = (G.subs[gd.sub] || 0) + it.valor;
      var ki = chaveItem_(it.desc); G.rot = G.rot || {}; if (!G.rot[ki]) G.rot[ki] = it.desc;
      G.itens[ki] = (G.itens[ki] || 0) + it.valor;
    });
    return g;
  }
  var mesesAnt = []; for (var i = 1; i <= 12; i++) mesesAnt.push(somarMesChave_(K, -i));
  var hist = mesesAnt.map(function (k) { return totaisDoMes(k); });
  var kAnoPassado = somarMesChave_(K, -12);
  var media12 = r2_(mesesAnt.reduce(function (s, k) { return s + (porMes[k] || []).reduce(function (a, it) { return a + it.valor; }, 0); }, 0) / 12);

  // grupos, total e "o que mudou" do mês; a visão "sem eventos" tira do mês os gastos marcados com evento (a média não muda)
  function montarMes(atual) {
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
        var sub = { nome: (atual[n].rot || {})[d] || d, valor: r2_(sv), media: r2_(sm), diferenca: r2_(sv - sm) };
        // conta que muda de valor (ex.: Luz): série de 8 meses + o mês, para abrir e comparar; conta fixa não abre
        var serie = []; for (var j = 7; j >= 0; j--) serie.push(r2_(hist[j][n] && hist[j][n].itens[d] || 0)); serie.push(r2_(sv));
        var comValor = serie.filter(function (x) { return x > 0; });
        if (comValor.length >= 2 && Math.max.apply(null, comValor) - Math.min.apply(null, comValor) >= 1) { sub.serieItem = serie; }
        return sub;
      });
    }
    subs.sort(function (a, b) { return b.valor - a.valor; });
    return { nome: n, valor: r2_(v), media: r2_(media), variacao: media ? (v - media) / media : null, subs: subs, porItem: usarItens };
  }).filter(function (g) { return g.valor > 0 || g.media > 0; });
  grupos.sort(function (a, b) { return b.valor - a.valor; });

  var total = r2_(grupos.reduce(function (s, g) { return s + g.valor; }, 0));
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
  return { grupos: grupos, total: total, totalAnoPassado: totalAnoPassado, mudancas: mudancas };
  }
  var mm = montarMes(totaisDoMes(K)), grupos = mm.grupos, total = mm.total, totalAnoPassado = mm.totalAnoPassado, mudancas = mm.mudancas;
  var temEventoNoMes = (porMes[K] || []).some(function (it) { return it.evento; });
  var semEventos = null;
  if (temEventoNoMes) {
    var ms = montarMes(totaisDoMes(K, true));
    semEventos = { total: ms.total, grupos: ms.grupos, mudancas: ms.mudancas, variacaoMedia: media12 ? (ms.total - media12) / media12 : null,
      variacaoAnoPassado: ms.totalAnoPassado ? (ms.total - ms.totalAnoPassado) / ms.totalAnoPassado : null };
  }
  var eventosFamilia = etapa === 'essencial' ? null : resumirEventos_(porMes, K, cfg);

  // ---- repasse (de qualquer mês: o cartão do mês do painel e a série de 13 meses do quadro de cima)
  function somaXP(k, filtro) { return r2_(reg.xp.filter(function (x) { return x.k === k && filtro(x); }).reduce(function (s, x) { return s + x.valor; }, 0)); }
  var desde0 = String(cfg.guardadoDesde || '2026-12').split('-'), kd0 = chaveMes_(+desde0[0], +desde0[1]);
  function repasseDe(k) {
    var fx = somaXP(k, function (x) { return !!fam[norm_(x.categoria)]; });
    var fs = r2_(reg.thuany.filter(function (t) { return t.pessoa === 'Trindade' && t.valores[k] != null; }).reduce(function (s, t) { return s + t.valores[k]; }, 0));
    var pt = somaXP(k, function (x) { return norm_(x.categoria) === 'PESSOAL THUANY'; });
    // gasto só do Trindade que a Thuany pagou: ele devolve o valor inteiro (desconta do repasse)
    var st = r2_(reg.thuany.filter(function (t) { return t.pessoa === 'Só Trindade' && t.valores[k] != null; }).reduce(function (s, t) { return s + t.valores[k]; }, 0));
    var ini = r2_((fx - fs) / 2 + pt - st);
    var dk = deChave_(k), ch = dk.ano + '-' + (dk.mes < 10 ? '0' : '') + dk.mes, iv = cfg.investimentos || {};
    // investimento do casal no mês (soma no guardado); no repasse entra só a parte do Trindade
    var inv = iv[ch] != null ? Number(iv[ch]) : (cfg.investimentoPadrao || 0);
    var pm = (cfg.investimentosPct || {})[ch];
    var pct = pm != null ? Number(pm) : cfg.parteTrindadeInvest != null ? Number(cfg.parteTrindadeInvest) : CONFIG_PADRAO.parteTrindadeInvest;
    var parte = r2_(inv * pct / 100);
    return { famXP: fx, famSan: fs, pessoalThuXP: pt, soTri: st, inicial: ini, investimento: inv, pct: pct, parte: parte, final: r2_(ini - parte), chave: ch };
  }
  var rK = repasseDe(K);
  var famXP = rK.famXP, famSan = rK.famSan, pessoalThuXP = rK.pessoalThuXP, soTri = rK.soTri, inicial = rK.inicial;
  var chaveInv = rK.chave, invs = cfg.investimentos || {};
  var investimento = invs[chaveInv] != null ? invs[chaveInv] : (cfg.investimentoPadrao || 0);
  var pctTri = rK.pct, parteTri = r2_(investimento * pctTri / 100);
  var serieRepasse = [];
  for (var jr = 12; jr >= 0; jr--) {
    var kr = somarMesChave_(K, -jr), rr = jr ? repasseDe(kr) : { final: r2_(inicial - parteTri), chave: chaveInv }, feito = (cfg.repasses || {})[rr.chave];
    var temDado = jr === 0 || reg.xp.some(function (x) { return x.k === kr; });
    serieRepasse.push({ ano: deChave_(kr).ano, mes: deChave_(kr).mes, valor: temDado ? rr.final : null,
      feito: feito && feito.valor != null ? Number(feito.valor) * (/^\s*Trindade/i.test(feito.sentido || '') ? -1 : 1) : null });
  }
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

  // ---- 13 meses do gasto da família (o mesmo mês do ano passado até o mês do painel): quadro de cima
  var serieLonga = [];
  for (var jl = 12; jl >= 0; jl--) {
    var kl = somarMesChave_(K, -jl);
    serieLonga.push({ ano: deChave_(kl).ano, mes: deChave_(kl).mes, total: r2_((porMes[kl] || []).reduce(function (a, it) { return a + it.valor; }, 0)) });
  }

  // ---- onde se come: em casa (iFood + Supermercado) × na rua (Sair pra comer), 12 meses
  var ondeCome = (function () {
    var lado = function (cat) { var g = grupoDe_(cat, cfg.grupos); return { lado: g.grupo === 'iFood' || g.grupo === 'Supermercado' ? 'casa' : g.grupo === 'Sair pra comer' ? 'rua' : '', sub: g.grupo === 'iFood' ? 'iFood' : g.sub }; };
    var meses = [], subs = { casa: {}, rua: {} };
    for (var j = 11; j >= 0; j--) {
      var kk = somarMesChave_(K, -j), m = { ano: deChave_(kk).ano, mes: deChave_(kk).mes, casa: 0, rua: 0 };
      (porMes[kk] || []).forEach(function (it) {
        var l = lado(it.categoria); if (!l.lado) return;
        m[l.lado] += it.valor;
        subs[l.lado][l.sub] = subs[l.lado][l.sub] || 0; if (kk === K) subs[l.lado][l.sub] += it.valor;
      });
      m.casa = r2_(m.casa); m.rua = r2_(m.rua); meses.push(m);
    }
    var lista = function (o) { return Object.keys(o).map(function (n) { return { nome: n, valor: r2_(o[n]) }; }).sort(function (a, b) { return b.valor - a.valor; }); };
    var atual = meses[meses.length - 1];
    return { meses: meses, casa: { total: atual.casa, subs: lista(subs.casa) }, rua: { total: atual.rua, subs: lista(subs.rua) } };
  })();

  // ---- compromissos dos próximos 4 meses
  // A barra mostra só o que já é certo (parcelas + fixos) e o sazonal conhecido; a linha da média de 12 meses
  // mostra a referência. Folga = média − comprometido: quanto sobra para o dia a dia mantendo a média.
  var compromissos = [];
  var fixos = (cfg.fixosCasa || []).map(function (f) { return { nome: f.nome, valor: f.valor, categoria: f.categoria || 'DESPESAS CASA', tipo: 'fixo' }; });
  var ehLuz = function (x) { return /^LUZ$/.test(norm_(x.nome || x.estab)); };
  // média só dos meses que tiveram luz lançada (um mês sem a conta não puxa a média para baixo)
  var luzMeses = mesesAnt.map(function (k) { return reg.xp.filter(function (x) { return x.k === k && ehLuz(x); }).reduce(function (a, x) { return a + x.valor; }, 0); }).filter(function (v) { return v > 0; });
  var luzMedia = luzMeses.length ? r2_(luzMeses.reduce(function (a, v) { return a + v; }, 0) / luzMeses.length) : 0;
  if (luzMedia > 0) fixos.push({ nome: 'Luz (média 12m)', valor: luzMedia, categoria: 'DESPESAS CASA', tipo: 'estimado' });
  var totalFixos = r2_(fixos.reduce(function (s, f) { return s + f.valor; }, 0));
  var nomesFixos = {}; (cfg.fixosCasa || []).forEach(function (f) { nomesFixos[norm_(f.nome)] = 1; if (f.estab) nomesFixos[norm_(f.estab)] = 1; });
  nomesFixos['LUZ'] = 1;

  // Parcelas da XP: parte da última fatura XP lançada até o mês (o mês escolhido pode ainda não ter a fatura)
  var kBase = 0;
  // só a fatura da própria XP marca a base (parcela do Nubank ou do Santander lançada na ANO não conta)
  var daXP = function (x) { var pt = norm_(x.portador); return pt !== 'NUBANK' && pt.indexOf('SANTANDER') < 0; };
  reg.xp.forEach(function (x) { if (x.k <= K && x.k > kBase && lerParcela_(x.parcela) && daXP(x)) kBase = x.k; });
  var distBase = 0; if (kBase) { for (var kk2 = kBase; kk2 < K; kk2 = somarMesChave_(kk2, 1)) distBase++; }

  // Sazonais: gastos da família de 100+ que, no mesmo mês do ano passado, apareceram e não se repetiram nos 11 meses seguintes,
  // e que também apareceram há 2 anos ou são de categoria tipicamente anual (IPVA/seguro, educação, presentes, viagens).
  var CAT_ANUAIS = { 'CARRO - IPVA/SEGURO': 1, 'SOPHIE - EDUCAÇÃO': 1, 'PRESENTES/DOAÇÕES': 1, 'VIAGENS': 1 };
  var chaveItem = function (d) {   // "IFOOD DEZEMBRO" e "IFOOD NOVEMBRO" são o mesmo gasto: tira o nome do mês
    var c = norm_(baseDoRotulo_(semParcelaNoNome_(d)));
    MESES.forEach(function (m) { c = c.replace(new RegExp('\\b(DE\\s+)?' + m + '\\b', 'g'), ''); });
    return c.replace(/\s+/g, ' ').trim();
  };
  var memoItens = {};
  function itensDoMes(k) {   // [{chave, nome, valor, categoria, parcelado}] (guardado: cada mês é montado uma vez só)
    if (memoItens[k]) return memoItens[k];
    var m = memoItens[k] = {};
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

  // Parcelas da Thuany (família) pelo rótulo: muitas linhas param no último mês preenchido (ex.: "C&A 3x(nov-jan27)" só com NOV e DEZ).
  // A partir do último mês preenchido, as parcelas que faltam até o total do rótulo repetem o último valor (mesma lógica da virada).
  var projSan = {};   // kf -> [{nome, parcela, valor, categoria}]
  var naAbaSeguinte = {};   // depois da virada a mesma compra continua na aba nova: lá ela já está escrita, não projeta de novo
  reg.thuany.forEach(function (t) { naAbaSeguinte[t.ano + '|' + nomeChaveRotulo_(t.descricao)] = true; });
  reg.thuany.forEach(function (t) {
    if (t.pessoa !== 'Trindade') return;
    if (naAbaSeguinte[(t.ano + 1) + '|' + nomeChaveRotulo_(t.descricao)]) return;
    var tot = totalDoRotulo_(t.descricao); if (!tot) return;
    var ks = Object.keys(t.valores).map(Number).sort(function (a, b) { return a - b; }); if (!ks.length) return;
    var kU = ks[ks.length - 1], vU = t.valores[kU];
    var n = parcelaDoRotulo_(t.descricao, kU, t.ano || deChave_(kU).ano);
    if (!(n >= 1 && n <= tot)) n = ks.length <= tot ? ks.length : null;
    if (n == null) return;
    for (var q = 1; n + q <= tot; q++) {
      var kq = somarMesChave_(kU, q);
      if (kq <= K) continue;
      (projSan[kq] = projSan[kq] || []).push({ nome: baseDoRotulo_(t.descricao), parcela: (n + q) + ' de ' + tot, valor: vU,
        categoria: fam[norm_(t.categoria)] || 'COMPRAS', fonte: 'SAN', projetada: true });
    }
  });

  // horizonte: até o último mês com parcela (mínimo 2, máximo 6 — mais que isso os números se encavalam no gráfico)
  var horizonte = 2;
  Object.keys(projSan).forEach(function (k) { k = +k; var n = 0; for (var kk = K; kk < k; kk = somarMesChave_(kk, 1)) n++; horizonte = Math.max(horizonte, n); });
  reg.xp.forEach(function (x) {
    var p = lerParcela_(x.parcela);
    if (x.k === kBase && p && fam[norm_(x.categoria)]) horizonte = Math.max(horizonte, p.total - p.atual - distBase);
  });
  reg.thuany.forEach(function (t) {
    if (t.pessoa !== 'Trindade') return;
    Object.keys(t.valores).forEach(function (k) { k = +k; if (k > K) { var n = 0; for (var kk = K; kk < k; kk = somarMesChave_(kk, 1)) n++; horizonte = Math.max(horizonte, n); } });
  });
  horizonte = Math.min(horizonte, 6);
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
    (projSan[kf] || []).forEach(function (p) { parcelas.push(p); });
    parcelas.sort(function (x, y) { return y.valor - x.valor; });
    var saz = sazonaisDe(kf);
    var tp = r2_(parcelas.reduce(function (s, p) { return s + p.valor; }, 0));
    var ts = r2_(saz.reduce(function (s, p) { return s + p.valor; }, 0));
    var comprometido = r2_(tp + totalFixos + ts);
    compromissos.push({ ano: deChave_(kf).ano, mes: deChave_(kf).mes, parcelas: parcelas, fixos: fixos, sazonais: saz,
      totalParcelas: tp, totalFixos: totalFixos, totalSazonais: ts, comprometido: comprometido,
      media: media12, folga: r2_(media12 - comprometido) });
  }

  // ---- mês em aberto: lançado + o que já é certo e ainda não entrou + o ritmo de costume do que é variável
  var projecao = null;
  (function () {
    if (!(kBase < K)) return;   // em aberto = a fatura da XP do mês ainda não foi lançada
    var certo = [];
    if (kBase && kBase < K) reg.xp.forEach(function (x) {   // parcelas da XP que vão cair na fatura deste mês
      var p = lerParcela_(x.parcela);
      if (x.k === kBase && p && fam[norm_(x.categoria)] && p.atual + distBase <= p.total) certo.push({ nome: semParcelaNoNome_(x.nome || x.estab), valor: x.valor, tipo: 'parcela' });
    });
    var noMes = {}; reg.xp.forEach(function (x) { if (x.k === K) { noMes[norm_(lojaBase_(x.estab))] = 1; noMes[norm_(x.nome || '')] = 1; } });
    (cfg.fixosCasa || []).forEach(function (f) { if (!noMes[norm_(f.estab || f.nome)] && !noMes[norm_(f.nome)]) certo.push({ nome: f.nome, valor: f.valor, tipo: 'fixa' }); });
    if (!noMes['LUZ'] && luzMedia > 0) certo.push({ nome: 'Luz (média)', valor: luzMedia, tipo: 'luz' });
    var variavel = function (k) { var m = itensDoMes(k); return Object.keys(m).reduce(function (s, c) { return s + (m[c].parcelado || nomesFixos[c] ? 0 : m[c].valor); }, 0); };
    var mediaVar = mesesAnt.reduce(function (s, k) { return s + variavel(k); }, 0) / 12;
    var jaCerto = r2_(certo.reduce(function (s, c) { return s + c.valor; }, 0)), ritmo = r2_(Math.max(0, mediaVar - variavel(K)));
    projecao = { lancado: total, jaCerto: jaCerto, ritmo: ritmo, total: r2_(total + jaCerto + ritmo), itens: certo };
  })();

  // ---- pessoais
  function lista(arr) { return arr.sort(function (x, y) { return y.valor - x.valor; }); }
  var pessoais = {
    trindade: lista(reg.xp.filter(function (x) { return x.k === K && norm_(x.categoria) === 'PESSOAL'; })
      .map(function (x) { return { nome: x.nome || x.estab, valor: x.valor, origem: 'XP' }; })),
    thuanyNoXP: lista(reg.xp.filter(function (x) { return x.k === K && norm_(x.categoria) === 'PESSOAL THUANY'; })
      .map(function (x) { return { nome: x.nome || x.estab, valor: x.valor, origem: 'XP' }; })),
    thuany: lista(reg.thuany.filter(function (t) { return t.pessoa === 'Meu' && t.valores[K] != null; })
      .map(function (t) { return { nome: t.descricao, valor: t.valores[K], origem: 'SAN', evento: (EV['THUANY|' + t.ano + '|' + t.linha] || {}).evento || '' }; })),
    mae: lista(reg.thuany.filter(function (t) { return t.pessoa === 'Mãe' && t.valores[K] != null; })
      .map(function (t) { return { nome: t.descricao, valor: t.valores[K], origem: 'SAN' }; })),
    soTrindade: lista(reg.thuany.filter(function (t) { return t.pessoa === 'Só Trindade' && t.valores[K] != null; })
      .map(function (t) { return { nome: t.descricao, valor: t.valores[K], origem: 'SAN' }; }))
  };
  var tc0 = Date.now();
  var pessoalTri = etapa === 'essencial' ? null : calcularPessoalTrindade_(reg, cfg, K, mesesAnt);
  var tc1 = Date.now();
  var pessoalThu = etapa === 'essencial' ? null : calcularPessoalThuany_(reg, cfg, K, mesesAnt);
  var tc2 = Date.now();
  var analise = null;
  if (etapa !== 'essencial') {   // gráficos: categoria 8+1+1, comprometido × novo, terminam, ranking
    var gs = function (cat) { return grupoDe_(cat, cfg.grupos); };
    // próximo mês "já certo": parcelas + contas fixas + luz estimada (entram nas barras do próximo mês de cada categoria)
    var proxF = compromissos && compromissos[0] ? compromissos[0].parcelas.concat(compromissos[0].fixos).map(function (p) { var g = gs(p.categoria || 'DESPESAS CASA'); return { nome: p.nome, valor: p.valor, cat: g.grupo, sub: g.sub }; }) : [];
    var an = analisarItens_(function (k) { return (porMes[k] || []).map(function (it) { var g = gs(it.categoria); return { nome: it.desc, valor: it.valor, cat: g.grupo, sub: g.sub, parc: it.parc }; }); }, K, proxF);
    aplicarSeries_(grupos, an.series, true);
    analise = { mensal: an.mensal, terminam: an.terminam, liberaNoProximo: an.liberaNoProximo, ranking: an.ranking, rankingMes: an.rankingMes };
  }

  var tc3 = Date.now();
  if (etapa === 'essencial') {   // primeira resposta: sem compromissos, pessoais e subcategorias (vêm na segunda)
    grupos = grupos.map(function (g) { return { nome: g.nome, valor: g.valor, media: g.media, variacao: g.variacao, porItem: g.porItem, subs: null }; });
    pessoais = null; compromissos = null;
  }
  return {
    alertasParcelas: etapa === 'essencial' ? [] : (function () { try { return alertasParcelasDoMes_(reg.xp, K); } catch (e) { return []; } })(),
    etapa: etapa, temposCalc: { pessoalTrindade: tc1 - tc0, pessoalThuany: tc2 - tc1, graficos: tc3 - tc2, familia: tc0 - TC_INICIO },
    ref: { ano: ano, mes: mes, mesNome: MESES[mes - 1] },
    total: total, media12: media12, totalAnoPassado: totalAnoPassado,
    variacaoMedia: media12 ? (total - media12) / media12 : null,
    variacaoAnoPassado: totalAnoPassado ? (total - totalAnoPassado) / totalAnoPassado : null,
    grupos: grupos, mudancas: mudancas, serie: serie, serieLonga: serieLonga, serieRepasse: serieRepasse, projecao: projecao,
    assinaturas: etapa === 'essencial' ? null : (function () { try { var fn = {}; Object.keys(nomesFixos).forEach(function (n) { fn[chaveItem_(n)] = 1; }); return assinaturasDe_(porMes, K, fn, !(kBase < K)); } catch (e) { return null; } })(),
    proximoCerto: compromissos && compromissos[0] ? { ano: compromissos[0].ano, mes: compromissos[0].mes, valor: r2_(compromissos[0].totalParcelas + compromissos[0].totalFixos), parcelas: compromissos[0].totalParcelas, fixos: compromissos[0].totalFixos } : null,
    repasse: { familiaXP: famXP, familiaSantander: famSan, pessoalThuanyXP: pessoalThuXP, soTrindade: soTri, inicial: inicial,
      investimento: parteTri, investimentoCasal: investimento, parteTrindadePct: pctTri, final: r2_(inicial - parteTri) },
    ondeCome: ondeCome, guardado: guardado, guardadoNoMes: K >= kd ? r2_(investimento) : 0, compromissos: compromissos, pessoais: pessoais, pessoalTrindade: pessoalTri,
    pessoalThuany: pessoalThu, analise: analise,
    eventos: eventosFamilia, semEventos: etapa === 'essencial' ? null : semEventos
  };
}

/**
 * Tela pessoal do Trindade: aba Pessoal Trindade (Nubank, dinheiro, Pix, Santander dele) + o que ele tem nas outras planilhas,
 * lido de lá (nada é copiado): PESSOAL da ANO (taxas do XP vão para Taxas, o resto fica em "Cartão XP") e "Só Trindade" da Thuany.
 */
function calcularPessoalTrindade_(reg, cfg, K, mesesAnt) {
  var ENC = /MULTA|JUROS|\bIOF\b|ENCARGO|REFINANCIAMENTO|TARIFA|ANUIDADE/i;
  var EV = reg.eventos || {}, DET = detalhesSeguro_(), CT = {}; try { CT = lerCatThuany_() || {}; } catch (e) { }   // categoria escolhida para o "Só Trindade"
  function itensDe(k) {
    var out = [];
    (reg.pessoal || []).forEach(function (r) { if (r.k === k) out.push({ nome: r.desc, valor: r.valor, categoria: r.categoria || 'Sem categoria', evento: r.evento || '',
      macro: r.macro || '', origem: r.origem || 'MAN', parcela: r.parcela, data: r.data, linha: r.linha, destino: 'PESSOAL', ano: deChave_(k).ano,
      item: DET[chaveDetPessoal_(r.data, r.original || r.desc, r.valor, r.parcela)] || '' }); });
    reg.xp.forEach(function (x) { if (x.k === k && norm_(x.categoria) === 'PESSOAL') { var e = EV['XP|' + deChave_(x.k).ano + '|' + x.linha] || {};
      var gX = CT[nomesDoAno_(deChave_(x.k).ano).abaANO + '|' + x.linha], catX = gX && gX.categoria && norm_(gX.desc) === norm_(x.nome || x.estab) ? gX.categoria : '';   // categoria pessoal escolhida no app
      out.push({ nome: x.nome || x.estab, valor: x.valor, categoria: catX || (ENC.test(x.estab || x.nome) ? 'Taxas' : 'Cartão XP'), evento: e.evento || '', macro: e.macro || '',
        origem: origemXP_(x), parcela: x.parcela, data: x.data, destino: 'XP', ano: deChave_(x.k).ano, linha: x.linha }); } });
    reg.thuany.forEach(function (t) { if (t.pessoa === 'Só Trindade' && t.valores[k] != null) { var e = EV['THUANY|' + t.ano + '|' + t.linha] || {}, ct = CT[nomesDoAno_(t.ano).abaThuany + '|' + t.linha];
      out.push({ nome: t.descricao, valor: t.valores[k], categoria: ct && ct.categoria ? ct.categoria : 'Pago pela Thuany', evento: e.evento || '', macro: e.macro || '', origem: 'SAN', parcela: '-', data: '', destino: 'THUANY', ano: t.ano, linha: t.linha }); } });
    return out;
  }
  var atual = itensDe(K), hist = mesesAnt.map(itensDe);
  var comDados = hist.filter(function (h) { return h.length; }).length;   // a aba começou agora: média só dos meses com dados
  var porCat = {};
  atual.forEach(function (it) { var c = porCat[it.categoria] = porCat[it.categoria] || { nome: it.categoria, valor: 0, itens: [] }; c.valor += it.valor; c.itens.push(it); });
  hist.forEach(function (h) { h.forEach(function (it) { var c = porCat[it.categoria] = porCat[it.categoria] || { nome: it.categoria, valor: 0, itens: [] }; c.hist = (c.hist || 0) + it.valor; }); });
  var categorias = Object.keys(porCat).map(function (n) {
    var c = porCat[n]; c.valor = r2_(c.valor); c.media = comDados ? r2_((c.hist || 0) / comDados) : null; delete c.hist;
    c.itens.sort(function (a, b) { return b.valor - a.valor; }); return c;
  }).filter(function (c) { return c.valor > 0 || c.media; }).sort(function (a, b) { return b.valor - a.valor; });
  // eventos: os do mês, com o total de todos os meses (uma viagem pode cruzar dois meses)
  var porMesP = {}, ks = {};
  (reg.pessoal || []).forEach(function (r) { ks[r.k] = 1; }); reg.xp.forEach(function (x) { ks[x.k] = 1; });
  reg.thuany.forEach(function (t) { Object.keys(t.valores).forEach(function (k) { ks[k] = 1; }); });
  Object.keys(ks).forEach(function (k) { porMesP[k] = itensDe(+k); });
  var eventosLista = resumirEventos_(porMesP, K, cfg);
  var eventos = {};
  atual.forEach(function (it) { if (!it.evento) return; var e = eventos[it.evento] = eventos[it.evento] || { nome: it.evento, total: 0 }; e.total += it.valor; });
  // parcelas que ainda vão cair (próximos 6 meses): linhas já gravadas para meses futuros (manual parcelado) e,
  // para o Nubank, a projeção a partir da última fatura lançada (cada fatura traz só a parcela do mês)
  var futuras = [], kNu = 0;
  (reg.pessoal || []).forEach(function (r) { if (r.origem === 'NU' && r.k <= K && r.k > kNu) kNu = r.k; });
  for (var a = 1; a <= 6; a++) {
    var kf = somarMesChave_(K, a), lista = [];
    var reais = {};   // parcelas que já estão lançadas no mês kf: não entram de novo como previstas
    (reg.pessoal || []).forEach(function (r) { if (r.k === kf) { lista.push({ nome: r.desc, parcela: r.parcela, valor: r.valor, categoria: r.categoria, origem: r.origem }); reais[norm_(r.desc)] = true; } });
    (reg.pessoal || []).forEach(function (r) {
      var p = lerParcela_(r.parcela); if (r.origem !== 'NU' || r.k !== kNu || !p || reais[norm_(r.desc)]) return;
      var dist = 0; for (var kk = kNu; kk < kf; kk = somarMesChave_(kk, 1)) dist++;
      if (p.atual + dist <= p.total) lista.push({ nome: r.desc, parcela: (p.atual + dist) + ' de ' + p.total, valor: r.valor, categoria: r.categoria, origem: 'NU', projetada: true });
    });
    if (lista.length) futuras.push({ ano: deChave_(kf).ano, mes: deChave_(kf).mes, total: r2_(lista.reduce(function (s, x) { return s + x.valor; }, 0)), itens: lista });
  }
  var total = r2_(atual.reduce(function (s, it) { return s + it.valor; }, 0));
  var media = comDados ? r2_(hist.reduce(function (s, h) { return s + h.reduce(function (a, it) { return a + it.valor; }, 0); }, 0) / comDados) : null;
  var kp1 = somarMesChave_(K, 1), f1 = futuras.filter(function (f) { return chaveMes_(f.ano, f.mes) === kp1; })[0];
  var an = analisarItens_(function (k) { return (porMesP[k] || itensDe(k)).map(function (it) { return { nome: it.nome, valor: it.valor, cat: paiDe_(it.categoria), sub: subDe_(it.categoria), parc: lerParcela_(it.parcela) }; }); }, K,
    f1 ? f1.itens.map(function (x) { var c = x.categoria || 'Sem categoria'; return { nome: x.nome, valor: x.valor, cat: paiDe_(c), sub: subDe_(c) }; }) : []);
  categorias = agruparSubsPessoais_(categorias);
  aplicarSeries_(categorias, an.series, true);
  return { total: total, media: media, mesesNaMedia: comDados, categorias: categorias,
    eventos: eventosLista,
    totalEventos: r2_(Object.keys(eventos).reduce(function (s, k) { return s + eventos[k].total; }, 0)), futuras: futuras,
    analise: { mensal: an.mensal, terminam: an.terminam, liberaNoProximo: an.liberaNoProximo, ranking: an.ranking, rankingMes: an.rankingMes } };
}

// ---------------------------------------------------------------- leitura

/** dados = { ano, mes, etapa:'essencial'|'completo' } */
function painel_(dados) {
  var t0 = Date.now(), ano = Number(dados.ano), mes = Number(dados.mes);
  var cfg = lerConfig_(), tCfg = Date.now() - t0;
  var r = obterRegistros_([ano - 2, ano - 1, ano]);   // 2 anos para trás: média de 12 meses e sazonais
  cfg.categoriasFamilia = r.familia;
  var t1 = Date.now();
  var p = painelDaMemoria_(r.reg, cfg, ano, mes, dados.etapa || 'completo');
  var t2 = Date.now();
  p.situacao = situacaoDoMes_(ano, mes, cfg);
  p.repasseFeito = (cfg.repasses || {})[ano + '-' + (mes < 10 ? '0' : '') + mes] || null;
  p.tempos = Object.assign({}, r.tempos, { login: TEMPO_LOGIN, config: tCfg, calcular: t2 - t1, calcMemoria: !!p.calcMemoria, partes: p.calcMemoria ? null : p.temposCalc, situacao: Date.now() - t2, total: Date.now() - t0 });
  return p;
}

// ---------------------------------------------------------------- memória (cache) das planilhas
// As linhas lidas ficam guardadas 6 horas no Apps Script (o máximo do serviço). Toda gravação feita pelo app apaga a memória.
// A chave leva os IDs das planilhas: trocar das cópias para as originais nunca mostra número da cópia.
var CACHE_SEGUNDOS = 21600, CACHE_PEDACO = 90000;

function idsPlanilhas_() { return String(prop_('ORCAMENTO_ID') || '').slice(-8) + String(prop_('THUANY_ID') || '').slice(-8); }

function obterRegistros_(anos) {
  var tempos = { cache: true }, t = Date.now();
  var chave = 'reg:' + VERSAO + ':' + idsPlanilhas_() + ':' + anos.join(',') + ':' + versaoCache_();
  var guardado = lerCacheGrande_(chave);
  if (guardado) { tempos.lerMemoria = Date.now() - t; return { reg: guardado.reg, familia: guardado.familia, tempos: tempos }; }
  tempos.cache = false;
  // Anos que o app já não grava (antes do ano de 3 meses atrás) ficam numa memória própria, que só a gravação
  // naquele ano (ou "Atualizar dados") apaga. Numa abertura sem memória, só os anos vivos são lidos de novo.
  var fixos = anos.filter(anoFixo_), vivos = anos.filter(function (a) { return !anoFixo_(a); });
  var reg = { xp: [], thuany: [], pessoal: null }, lidos = [];
  fixos.forEach(function (a) {
    var k = 'regAno:' + VERSAO + ':' + idsPlanilhas_() + ':' + a + ':' + versaoFixa_(), g = lerCacheGrande_(k);
    if (!g) { g = { xp: lerRegistrosXP_([a]), thuany: lerRegistrosThuany_([a]) }; gravarCacheGrande_(k, g); lidos.push(a); }
    reg.xp = reg.xp.concat(g.xp); reg.thuany = reg.thuany.concat(g.thuany);
  });
  tempos.anosGuardados = fixos.filter(function (a) { return lidos.indexOf(a) < 0; });
  t = Date.now();
  reg.xp = reg.xp.concat(lerRegistrosXP_(vivos));
  tempos.lerXP = Date.now() - t; t = Date.now();
  reg.thuany = reg.thuany.concat(lerRegistrosThuany_(vivos));
  tempos.lerThuany = Date.now() - t; t = Date.now();
  reg.pessoal = lerRegistrosPessoal_();
  reg.eventos = lerEventosDaTrilha_();
  tempos.lerPessoal = Date.now() - t; t = Date.now();
  var familia = lerCategoriasFamilia_();
  categoriasDeAbaAntiga_(reg);
  gravarCacheGrande_(chave, { reg: reg, familia: familia });
  tempos.guardarMemoria = Date.now() - t;
  return { reg: reg, familia: familia, tempos: tempos };
}
/** Ano que o app já não grava: anterior ao ano de 3 meses atrás (em dez/2026, 2024 e 2025; em jan/2027, até 2025). */
function anoFixo_(a) { var d = new Date(); d.setMonth(d.getMonth() - 3); return a < d.getFullYear(); }
function versaoFixa_() {
  var c = CacheService.getScriptCache(), v = c.get('reg:versaoFixa');
  if (!v) { v = String(Date.now()); c.put('reg:versaoFixa', v, 21600); }
  return VERSAO + '|' + v;   // código novo publicado = memória nova (painel calculado pela versão anterior não é reaproveitado)
}
/** Deixa a memória pronta (depois de gravar, ou pela tarefa agendada), para a próxima abertura não ler as planilhas. */
function aquecerMemoria_(dados) {
  var hoje = new Date(), ano = Number((dados || {}).ano) || hoje.getFullYear();
  var t = Date.now(); obterRegistros_([ano - 2, ano - 1, ano]); return { ms: Date.now() - t };
}

/** Trocar a versão invalida toda a memória de uma vez (as chaves antigas expiram sozinhas). */
function versaoCache_() {
  var c = CacheService.getScriptCache(), v = c.get('reg:versao');
  if (!v) { v = String(Date.now()); c.put('reg:versao', v, 21600); }
  return VERSAO + '|' + v;
}
function invalidarCache_(ano) {
  try { var c = CacheService.getScriptCache(); c.put('reg:versao', String(Date.now()), 21600);
    if (ano === 'tudo' || (ano && anoFixo_(Number(ano)))) c.put('reg:versaoFixa', String(Date.now()), 21600); } catch (e) { }
}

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
 * Quais arquivos do mês já foram lançados pelo app (App_Itens) e o andamento da revisão (rascunho: "SAN 20/30").
 * Meses antes de "inicioApp" foram lançados à mão: contam como completos. Fica na memória até o rascunho ou a App_Itens mudar.
 */
function situacaoDoMes_(ano, mes, cfg) {
  var ini = String(cfg.inicioApp || '2026-12').split('-');
  if (chaveMes_(ano, mes) < chaveMes_(+ini[0], +ini[1])) return { xp: true, san: true, deb: true, nu: true, antigo: true };
  var chave = chaveSituacao_(ano, mes), c = null;
  try { c = CacheService.getScriptCache().get(chave); } catch (e) { }
  if (c) { try { return JSON.parse(c); } catch (e) { } }
  var l = lancadosNoApp_(ano, mes), s = { xp: l.XP, san: l.SAN, deb: l.DEB, nu: l.NU, fix: l.FIX, luz: l.LUZ, progresso: null, lidos: {} };
  var rasc = lerRascunho_(ano, mes);
  if (rasc) {
    s.progresso = rasc.progresso || null;
    Object.keys(rasc.leituras || {}).forEach(function (f) { s.lidos[f] = true; });
  }
  try { CacheService.getScriptCache().put(chave, JSON.stringify(s), CACHE_SEGUNDOS); } catch (e) { }
  return s;
}
function chaveSituacao_(ano, mes) { return 'sit:' + idsPlanilhas_() + ':' + ano + '-' + mes + ':' + versaoCache_(); }
function esquecerSituacao_(ano, mes) { try { CacheService.getScriptCache().remove(chaveSituacao_(ano, mes)); } catch (e) { } }

/** Evento e macro dos itens da ANO e da Thuany, guardados na trilha (App_Itens): 'XP|2026|972' -> {evento, macro}. */
function lerEventosDaTrilha_() {
  var out = {};
  try {
    lerItens_().linhas.forEach(function (l) {
      if (l.situacao === 'desfeito' || (l.destino !== 'XP' && l.destino !== 'THUANY')) return;
      var k = l.destino + '|' + l.ano + '|' + l.linha;
      if (l.evento) out[k] = { evento: l.evento, macro: l.macro || '' }; else if (out[k] && l.situacao !== 'evento') delete out[k];
    });
  } catch (e) { }
  return out;
}

/** Lista oficial com memória (invalidada a cada gravação, como os registros). */
function categoriasOficiaisCache_() {
  var k = 'cats:' + idsPlanilhas_() + ':' + versaoCache_(), c = null;
  try { c = CacheService.getScriptCache().get(k); } catch (e) { }
  if (c) { try { return JSON.parse(c); } catch (e) { } }
  var l = lerCategoriasOficiais_();
  try { CacheService.getScriptCache().put(k, JSON.stringify(l), CACHE_SEGUNDOS); } catch (e) { }
  return l;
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

/**
 * Leitura rápida, sem pedir a estrutura das tabelas ao Google (economiza ~1 s por planilha):
 * a ANO tem dados de C a J a partir da linha 3; a Lançamentos tem o cabeçalho na linha 2 e dados de A a Q a partir da linha 3.
 * Linhas fora da tabela (em branco, ou listas auxiliares à direita) não passam no filtro (mês/descrição/valor).
 */
var LINHA_DADOS = 3, LINHA_CAB_THUANY = 2;

function lerRegistrosXP_(anos) {
  var ss = planilhaOrcamento_(), out = [];
  anos.forEach(function (a) {
    var sh = ss.getSheetByName(nomesDoAno_(a).abaANO); if (!sh) return;
    var n = sh.getLastRow() - LINHA_DADOS + 1; if (n < 1) return;
    var v = sh.getRange(LINHA_DADOS, 3, n, 8).getValues();        // C..J numa leitura só (I e J são texto de PROCV)
    v.forEach(function (l, i) {
      var m = MESES.indexOf(norm_(l[0])); if (m < 0) return;
      var valor = numero_(l[4]); if (!isFinite(valor) || !valor) return;
      out.push({ k: chaveMes_(a, m + 1), linha: LINHA_DADOS + i, data: dataDaCelula_(l[1]), estab: String(l[2]).trim(), valor: valor,
        parcela: String(l[5] || '-'), nome: String(l[6] || '').trim(), categoria: catCanonica_(l[7]), portador: String(l[3] || '').trim() });
    });
  });
  return out;
}

/**
 * Aba da Thuany no formato antigo (Lançamentos24: sem coluna Categoria): a categoria da família escolhida no app fica guardada
 * à parte (App_CatThuany) e é posta aqui, depois da leitura das planilhas (a memória dos anos fechados não guarda isto).
 */
function categoriasDeAbaAntiga_(reg) {
  var ct = null;
  (reg.thuany || []).forEach(function (t) {
    if (!t.legado || t.pessoa !== 'Trindade') return;
    if (!ct) { try { ct = lerCatThuany_() || {}; } catch (e) { ct = {}; } }
    var s = ct[nomesDoAno_(t.ano).abaThuany + '|' + t.linha];
    if (s && s.categoria && norm_(s.desc) === norm_(t.descricao)) t.categoria = catCanonica_(s.categoria);
  });
}

function lerRegistrosThuany_(anos) {
  var ss = planilhaThuany_(), out = [], larg = 17;
  anos.forEach(function (a) {
    var sh = ss.getSheetByName(nomesDoAno_(a).abaThuany); if (!sh) return;
    var n = sh.getLastRow() - LINHA_DADOS + 1; if (n < 1) return;
    var proximaExiste = !!ss.getSheetByName(nomesDoAno_(a + 1).abaThuany);
    var lay = layoutThuanyAba_(sh, a, proximaExiste), colMes = {};   // índice da coluna -> chaveMes
    Object.keys(lay.meses).forEach(function (k) { colMes[lay.meses[k]] = +k; });
    var NV = novasThu_();
    sh.getRange(LINHA_DADOS, 1, n, larg).getValues().forEach(function (l, i) {
      if (!l[0]) return;
      var valores = {}, tem = false, textos = [];
      Object.keys(colMes).forEach(function (c) {
        var x = l[c] === '' ? NaN : numero_(l[c]);
        if (isFinite(x) && x) { valores[colMes[c]] = (valores[colMes[c]] || 0) + x; tem = true;
          if (typeof l[c] === 'string') textos.push({ k: colMes[c], cel: letraColuna_(+c + 1) + (LINHA_DADOS + i), valor: x }); }
      });
      if (tem) out.push({ ano: a, textos: textos.length ? textos : undefined, aba: sh.getName(), linha: LINHA_DADOS + i, descricao: String(l[0]).trim(), pessoa: pessoaDaPlanilhaThu_(l[1], NV), categoria: lay.padrao ? catCanonica_(l[2]) : '', legado: !lay.padrao, valores: valores });
    });
  });
  return out;
}

/**
 * Mês que o app abre: o mais adiantado que já recebeu fatura ou extrato (XP, Santander, débitos, Nubank; contas da casa não contam);
 * sem envio adiantado, o mês atual, ou o seguinte a partir do dia 25. Envio fora do mês atual/seguinte vira aviso.
 */
function mesDeTrabalho_(hoje) {
  var kHoje = chaveMes_(hoje.getFullYear(), hoje.getMonth() + 1), prox = somarMesChave_(kHoje, 1);
  var padrao = hoje.getDate() >= 25 ? prox : kHoje, adiante = 0, atrasado = null;
  try {
    var sh = abaRascunhos_(), n = sh.getLastRow() - 1;
    if (n > 0) sh.getRange(2, 1, n, 1).getDisplayValues().forEach(function (l) {
      var m = String(l[0]).match(/^(\d{4})-(\d{2})$/); if (!m) return;
      var k = chaveMes_(+m[1], +m[2]);
      if (k < somarMesChave_(kHoje, -2) || k === kHoje) return;   // meses antigos não mudam o mês que abre
      var r = lerRascunho_(+m[1], +m[2]), L = (r && r.leituras) || {};
      var quando = ['XP', 'SAN', 'DEB', 'NU'].reduce(function (q, f) { return L[f] ? Math.max(q, new Date(L[f].quando || 0).getTime() || 1) : q; }, 0);
      if (!quando) return;
      if (k > kHoje) adiante = Math.max(adiante, k);
      else if (hoje.getTime() - quando < 3 * 864e5 && (!atrasado || quando > atrasado.quando)) atrasado = { k: k, quando: quando };
    });
  } catch (e) { }
  var k = adiante || padrao, nome = function (x) { var d = deChave_(x); return MESES[d.mes - 1].toLowerCase() + '/' + d.ano; };
  var estranho = adiante > prox ? adiante : (atrasado ? atrasado.k : 0);
  return { k: k, aviso: estranho ? 'Há envio para ' + nome(estranho) + ', e o esperado era ' + nome(kHoje) + ' ou ' + nome(prox) + '. Vale conferir o mês do arquivo.' : '' };
}

/**
 * Primeira chamada do app: quem é, configuração, categorias e o painel do último mês lançado.
 * dados = { ano?, mes? } — sem mês, usa o último mês que tem fatura XP na ANO.
 */
function inicio_(dados, email) {
  var fixosAuto = fixosAutomaticos_(email);   // 1º acesso do mês: lança as contas fixas (menos a luz)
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
  var trabalho = dados && dados.ano ? null : mesDeTrabalho_(hoje);
  var ref = trabalho ? trabalho.k : chaveMes_(Number(dados.ano), Number(dados.mes));
  if (lista.indexOf(ref) < 0) { lista.push(ref); lista.sort(function (a, b) { return a - b; }); }
  var proximo = somarMesChave_(ultimo, 1);
  var t1 = Date.now();
  var painel = painelDaMemoria_(reg, cfg, deChave_(ref).ano, deChave_(ref).mes, 'essencial');
  painel.situacao = situacaoDoMes_(deChave_(ref).ano, deChave_(ref).mes, cfg);
  painel.repasseFeito = (cfg.repasses || {})[deChave_(ref).ano + '-' + (deChave_(ref).mes < 10 ? '0' : '') + deChave_(ref).mes] || null;
  painel.tempos = Object.assign({}, lido.tempos, { login: TEMPO_LOGIN, calcular: Date.now() - t1, calcMemoria: !!painel.calcMemoria, partes: painel.calcMemoria ? null : painel.temposCalc, total: Date.now() - t0 });
  return {
    avisoMes: trabalho ? trabalho.aviso : '',
    fixosAuto: fixosAuto,
    usuario: { email: email, nome: nomeDoUsuario_(email), versao: VERSAO },
    config: cfg,
    categorias: categoriasOficiaisCache_(),
    meses: lista.map(deChave_),
    ultimoLancado: deChave_(ultimo),
    proximoAEnviar: deChave_(proximo),
    painel: painel
  };
}


/** XP, Nubank, Santander do Trindade ou manual, pelo portador da linha da ANO. */
function origemXP_(x) {
  var p = norm_(x.portador || '');
  return p === 'NUBANK' ? 'NU' : p === 'SANTANDER TRINDADE' ? 'SANTRI' : (p === '' && x.portador !== undefined ? 'MAN' : 'XP');
}

var MACROS_PADRAO = ['Transporte', 'Hospedagem', 'Alimentação', 'Passeios', 'Compras', 'Presentes e lembranças', 'Taxas e seguros', 'Outros'];
/** Macro da viagem sugerida pelo nome e pela categoria do gasto (você pode trocar). */
function sugerirMacro_(nome, categoria, lista) {
  var n = norm_(nome).replace(/[^A-Z0-9 ]/g, ' '), c = norm_(categoria), m = null;
  if (/HOTEL|POUSADA|AIRBNB|BOOKING|HOSTEL|RESORT|CHALE/.test(n)) m = 'Hospedagem';
  else if (/LATAM|\bGOL\b|\bAZUL\b|RODOVIARIA|PASSAGE|UBER|99APP|99 TAXI|TAXI|LOCALIZA|MOVIDA|UNIDAS|PEDAGIO|POSTO|COMBUST|ESTACION/.test(n)) m = 'Transporte';
  else if (/\bIOF\b|SEGURO|CAMBIO|TARIFA|ANUIDADE/.test(n) || c === 'TAXAS') m = 'Taxas e seguros';
  else if (/COMER FORA|RESTAURANTE|IFOOD|CAFÉ|CAFE|PADARIA|MERCADO|AÇOUGUE|ACOUGUE|LANCHE/.test(c)) m = 'Alimentação';
  else if (/^CARRO|^UBER/.test(c)) m = 'Transporte';
  else if (/LAZER|PARQUINHO|PASSEIO|INGRESSO/.test(c) || /INGRESSO|PARQUE|MUSEU|CINEMA|TEATRO/.test(n)) m = 'Passeios';
  else if (/PRESENTE/.test(c)) m = 'Presentes e lembranças';
  else if (/VIAGE/.test(c)) m = 'Hospedagem';
  else if (/COMPRA|VESTU/.test(c)) m = 'Compras';
  lista = lista && lista.length ? lista : MACROS_PADRAO;
  return m && lista.indexOf(m) >= 0 ? m : (lista.indexOf('Outros') >= 0 ? 'Outros' : lista[lista.length - 1]);
}

/**
 * Eventos que aparecem no mês K, com o total do mês, o total de todos os meses e a divisão por macro da viagem.
 * porMes = { k: [{desc|nome, valor, categoria, evento, macro, fonte|origem}] }
 */
function resumirEventos_(porMes, K, cfg) {
  var ev = {};
  Object.keys(porMes).forEach(function (k) {
    (porMes[k] || []).forEach(function (it) {
      if (!it.evento) return;
      var e = ev[it.evento] = ev[it.evento] || { nome: it.evento, total: 0, totalMes: 0, meses: {}, macros: {} };
      var macro = it.macro || sugerirMacro_(it.desc || it.nome, it.categoria, cfg.macrosViagem);
      e.total += it.valor; if (+k === K) e.totalMes += it.valor;
      e.meses[k] = (e.meses[k] || 0) + it.valor;
      var M = e.macros[macro] = e.macros[macro] || { macro: macro, total: 0, itens: [] };
      M.total += it.valor;
      M.itens.push({ nome: it.desc || it.nome, valor: it.valor, categoria: it.categoria, origem: it.fonte || it.origem || '', mes: +k, data: it.data || '' });
    });
  });
  return Object.keys(ev).map(function (n) { return ev[n]; }).filter(function (e) { return e.meses[K]; }).map(function (e) {
    return { nome: e.nome, total: r2_(e.total), totalMes: r2_(e.totalMes),
      meses: Object.keys(e.meses).sort().map(function (k) { return { ano: deChave_(+k).ano, mes: deChave_(+k).mes, total: r2_(e.meses[k]) }; }),
      porMacro: Object.keys(e.macros).map(function (m) { var x = e.macros[m]; x.total = r2_(x.total); x.itens.sort(function (a, b) { return b.valor - a.valor; }); return x; })
        .sort(function (a, b) { return b.total - a.total; }) };
  }).sort(function (a, b) { return b.total - a.total; });
}

function nomeChaveRotulo_(d) { return String(d || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }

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

/**
 * O cálculo do painel guardado na memória (6 h), por mês e etapa. A chave leva a versão das planilhas
 * (toda gravação do app troca) e uma impressão digital dos Ajustes: mudou qualquer coisa, recalcula.
 * Reabrir um mês já visto (ou que o app buscou antes, em segundo plano) não refaz a conta.
 */
function painelDaMemoria_(reg, cfg, ano, mes, etapa) {
  var chave = null;
  try {
    var dig = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify(cfg));
    chave = 'pnl:' + idsPlanilhas_() + ':' + chaveMes_(ano, mes) + ':' + etapa + ':' + versaoCache_() + ':' + Utilities.base64EncodeWebSafe(dig).slice(0, 12);
    var g = lerCacheGrande_(chave);
    if (g) { g.calcMemoria = true; return g; }
  } catch (e) { chave = null; }
  var p = calcularPainel_(reg, cfg, ano, mes, { etapa: etapa });
  if (chave) gravarCacheGrande_(chave, p);
  return p;
}

function letraColuna_(n) { var s = ''; while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
/**
 * Leitores.gs — leitura do PDF do Santander e dos prints do extrato com o Gemini.
 * O Gemini só EXTRAI o que está escrito; quem decide o que entra, agrupa e confere é o código (Regras.gs).
 */

var GEMINI_MODELO_PADRAO = 'gemini-3.8-flash';    // principal (troque pela propriedade GEMINI_MODELO, sem publicar versão)
var GEMINI_RESERVA_PADRAO = 'gemini-3.6-flash';   // usado quando o principal está sobrecarregado ou indisponível (GEMINI_RESERVA)

/** Chama o principal; se ele estiver sobrecarregado, sem cota ou retirado, tenta o reserva antes de desistir. */
function gemini_(partes, esquema) {
  var chave = prop_('GEMINI_API_KEY');
  if (!chave) throw erro_('CONFIG', 'Falta a chave do leitor (propriedade GEMINI_API_KEY no Apps Script).');
  var modelos = [prop_('GEMINI_MODELO', GEMINI_MODELO_PADRAO), prop_('GEMINI_RESERVA', GEMINI_RESERVA_PADRAO)]
    .filter(function (m, i, a) { return m && a.indexOf(m) === i; });
  var ultimo = null;
  for (var i = 0; i < modelos.length; i++) {
    var r = chamarGemini_(modelos[i], chave, partes, esquema);
    if (r.ok) return r.dados;
    ultimo = r;
    if (!r.tentarOutro) break;    // erro do pedido (arquivo ilegível etc.): outro modelo não resolve
  }
  var dica = /^(LEITOR|LIMITE)$/.test(ultimo.codigo) ? ' Se continuar, use a "Coleta manual" (logo abaixo do cartão).' : '';
  throw erro_(ultimo.codigo, ultimo.mensagem + dica);
}

// Limite de tempo: o Apps Script derruba o pedido em 6 min e o navegador só vê "Failed to fetch". Por isso nenhuma
// tentativa nova começa depois de 2,5 min do início do pedido: a última termina por volta dos 4 min e a resposta chega clara.
var PRAZO_NOVA_TENTATIVA_MS = 150000;
var MSG_SOBRECARGA = 'O leitor do Google está sobrecarregado e não respondeu em 4 minutos. Toque em "Coleta manual" (logo abaixo do cartão) para ler com outra IA, ou tente de novo mais tarde.';
function passouDoPrazo_() { return typeof INICIO_PEDIDO === 'number' && INICIO_PEDIDO > 0 && Date.now() - INICIO_PEDIDO > PRAZO_NOVA_TENTATIVA_MS; }

function chamarGemini_(modelo, chave, partes, esquema) {
  var url = 'https://generativelanguage.googleapis.com/v1beta/models/' + modelo + ':generateContent';
  var corpo = { contents: [{ role: 'user', parts: partes }],
    generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema: esquema } };
  var resp, cod;
  for (var t = 0; t < 3; t++) {
    if (passouDoPrazo_()) return { ok: false, tentarOutro: false, codigo: 'SOBRECARGA', mensagem: MSG_SOBRECARGA };
    resp = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', headers: { 'x-goog-api-key': chave },
      payload: JSON.stringify(corpo), muteHttpExceptions: true });
    cod = resp.getResponseCode();
    if ((cod === 503 || cod === 500) && t < 2 && !passouDoPrazo_()) { Utilities.sleep(6000 * (t + 1)); continue; }
    break;
  }
  if (cod === 200) {
    var j = JSON.parse(resp.getContentText()), c = j.candidates && j.candidates[0];
    if (!c || !c.content) return { ok: false, tentarOutro: true, codigo: 'LEITOR', mensagem: 'O leitor não devolveu nada (' + ((c && c.finishReason) || 'sem motivo') + '). Tente de novo.' };
    try { return { ok: true, dados: JSON.parse(c.content.parts.map(function (p) { return p.text || ''; }).join('')) }; }
    catch (e) { return { ok: false, tentarOutro: true, codigo: 'LEITOR', mensagem: 'O leitor devolveu uma resposta incompleta. Tente de novo.' }; }
  }
  var msg = { 503: 'O leitor do Google está sobrecarregado agora. Tente de novo em alguns minutos.',
    500: 'O leitor do Google teve um erro interno. Tente de novo em alguns minutos.',
    429: 'O leitor atingiu o limite gratuito por agora. Tente de novo mais tarde (a cota diária zera de madrugada).',
    404: 'O modelo do leitor (' + modelo + ') não está disponível. Troque a propriedade GEMINI_MODELO no Apps Script.',
    403: 'A chave do leitor foi recusada. Confira a propriedade GEMINI_API_KEY no Apps Script.',
    400: 'O leitor não aceitou o arquivo. Confira se é o PDF ou os prints certos.' }[cod];
  return { ok: false, tentarOutro: cod === 503 || cod === 500 || cod === 429 || cod === 404, codigo: cod === 429 ? 'LIMITE' : 'LEITOR',
    mensagem: (msg || 'Não consegui ler o documento (erro ' + cod + ').') + (msg ? '' : ' ' + resp.getContentText().slice(0, 200)) };
}

// ---------------------------------------------------------------- Santander (PDF)

var ESQUEMA_SANTANDER = {
  type: 'OBJECT',
  properties: {
    vencimento: { type: 'STRING', description: 'Data de vencimento da fatura, dd/mm/aaaa' },
    totalAPagar: { type: 'NUMBER' },
    totalDespesasBrasil: { type: 'NUMBER', description: 'Linha "(+) Total Despesas/Débitos no Brasil" do Resumo da Fatura' },
    lancamentos: { type: 'ARRAY', items: { type: 'OBJECT', properties: {
      cartaoFinal: { type: 'STRING', description: '4 últimos dígitos do cartão do bloco' },
      secao: { type: 'STRING', enum: ['PAGAMENTOS_E_CREDITOS', 'PARCELAMENTOS', 'DESPESAS'] },
      data: { type: 'STRING', description: 'dd/mm como está na fatura' },
      descricao: { type: 'STRING', description: 'exatamente como escrito' },
      parcela: { type: 'STRING', description: 'ex.: 06/12; vazio se não houver' },
      valor: { type: 'NUMBER', description: 'em reais, positivo para compras, negativo para créditos/pagamentos' }
    }, required: ['secao', 'data', 'descricao', 'valor'] } }
  },
  required: ['vencimento', 'lancamentos']
};

var INSTRUCAO_SANTANDER =
  'Você vai extrair dados de uma fatura de cartão de crédito Santander (Brasil). ' +
  'Liste TODOS os lançamentos do "Detalhamento da Fatura", de todos os cartões e de todas as páginas, na ordem em que aparecem, ' +
  'sem pular nenhum e sem inventar. Para cada um informe o final do cartão do bloco, a seção (Pagamento e Demais Créditos, ' +
  'Parcelamentos ou Despesas), a data dd/mm, a descrição exatamente como escrita, a parcela (ex.: 03/10) quando houver e o valor em reais ' +
  '(use ponto como separador decimal no número). Ignore as linhas "VALOR TOTAL". Informe também o vencimento, o total a pagar ' +
  'e a linha "(+) Total Despesas/Débitos no Brasil" do Resumo da Fatura.';

/** dados = { base64, nome } -> leitura bruta + itens classificados + conferência */
function lerSantanderPDF_(dados) {
  if (!dados.base64) throw erro_('ARQUIVO', 'Envie o PDF da fatura.');
  var bruto = gemini_([{ text: INSTRUCAO_SANTANDER }, { inline_data: { mime_type: 'application/pdf', data: dados.base64 } }], ESQUEMA_SANTANDER);
  return montarSantander_(bruto);
}

/** Monta a leitura do Santander a partir do que foi extraído (pela API ou colado na Coleta manual). */
function montarSantander_(bruto) {
  var dv = lerData_(bruto.vencimento);
  if (!dv) throw erro_('LEITOR', 'Não achei o vencimento na fatura.');
  var venc = { ano: dv.ano, mes: dv.mes };
  var itens = [], ignorados = [], somaDespesas = 0;
  (bruto.lancamentos || []).forEach(function (l) {
    var valor = Math.round(Number(l.valor) * 100) / 100;
    var data = dataComAno_(l.data, venc);
    var base = { cartao: l.cartaoFinal || '', data: data ? dataTexto_(data) : l.data, descricao: String(l.descricao).trim(),
      parcela: l.parcela ? l.parcela : '-', valor: valor };
    if (l.secao !== 'PAGAMENTOS_E_CREDITOS') somaDespesas += valor;
    var credito = l.secao === 'PAGAMENTOS_E_CREDITOS' || valor < 0;
    // pagamento da fatura não é gasto; estorno de compra abate (entra negativo, como na XP)
    if (credito && /PAGAMENTO|PAGTO|PAG FATURA|DEB(ITO)? AUTOM|DEBITO EM CONTA/i.test(l.descricao)) ignorados.push(Object.assign(base, { motivo: 'pagamento' }));
    else if (credito) itens.push(Object.assign(base, { origem: 'SAN', estorno: true, valor: -Math.abs(valor) }));
    // anuidade, IOF, juros, multa e encargos: pessoais da Thuany (informativos, fora do rateio), como os do Trindade na XP
    else if (/ANUIDADE|\bIOF\b|JUROS|ENCARGO|MULTA|TARIFA/i.test(l.descricao)) itens.push(Object.assign(base, { origem: 'SAN', encargo: true }));
    else itens.push(Object.assign(base, { origem: 'SAN' }));
  });
  somaDespesas = Math.round(somaDespesas * 100) / 100;
  var conferencia = {
    somaLida: somaDespesas, totalDaFatura: bruto.totalDespesasBrasil == null ? null : Number(bruto.totalDespesasBrasil),
    ok: bruto.totalDespesasBrasil != null && Math.abs(somaDespesas - Number(bruto.totalDespesasBrasil)) < 0.02
  };
  var tabela = (bruto.lancamentos || []).map(function (l) {   // como está na fatura, na ordem, para conferir linha a linha
    return { cartao: l.cartaoFinal || '', secao: l.secao, data: l.data, descricao: String(l.descricao).trim(), parcela: l.parcela || '', valor: Math.round(Number(l.valor) * 100) / 100 };
  });
  return { vencimento: venc, totalAPagar: bruto.totalAPagar, itens: itens, ignorados: ignorados, conferencia: conferencia, tabela: tabela };
}

// ---------------------------------------------------------------- extrato (prints)

var ESQUEMA_EXTRATO = {
  type: 'OBJECT',
  properties: {
    movimentos: { type: 'ARRAY', items: { type: 'OBJECT', properties: {
      imagem: { type: 'INTEGER', description: 'número da imagem (1, 2, ...) onde o movimento aparece' },
      data: { type: 'STRING', description: 'data do grupo em que o movimento está, dd/mm; para "Hoje" escreva HOJE' },
      tipo: { type: 'STRING', description: 'título do movimento, ex.: Pix enviado, Debito visa electron brasil, Transferencia para conta poupanca, Iof ...' },
      descricao: { type: 'STRING', description: 'linha de baixo: favorecido, estabelecimento ou observação, exatamente como escrito' },
      valor: { type: 'NUMBER', description: 'valor absoluto em reais' },
      entrada: { type: 'BOOLEAN', description: 'true se o valor é positivo (entrada de dinheiro)' }
    }, required: ['imagem', 'data', 'tipo', 'valor', 'entrada'] } }
  },
  required: ['movimentos']
};

var INSTRUCAO_EXTRATO =
  'As imagens são prints do extrato da conta corrente de um banco brasileiro. Liste TODOS os movimentos de todas as imagens, ' +
  'na ordem, sem pular e sem inventar. Os movimentos aparecem agrupados sob cabeçalhos de data como "Terça, 10 de novembro" ' +
  'ou "Hoje": use a data do cabeçalho (dd/mm, ou HOJE). Para cada movimento informe o número da imagem, a data, o título (tipo), ' +
  'a linha de baixo (descrição), o valor absoluto e se é entrada (valor sem sinal de menos) ou saída (valor com "-"). ' +
  'Ignore o saldo que aparece no topo da tela.';

/**
 * dados = { imagens:[{base64, mime}], ano, mes, anteriores? }  (ano/mes = mês dos débitos, ex.: novembro para a fatura de dezembro)
 * anteriores = movimentos já lidos (botão "Adicionar mais fotos"): só as imagens novas vão para a IA; a numeração continua
 * e a emenda entre o último print antigo e o primeiro novo também é conferida.
 */
function lerExtrato_(dados) {
  var imgs = dados.imagens || [];
  if (!imgs.length) throw erro_('ARQUIVO', 'Envie pelo menos um print do extrato.');
  var anteriores = dados.anteriores || [];
  var desloc = anteriores.reduce(function (m, x) { return Math.max(m, Number(x.imagem) || 0); }, 0);
  var partes = [{ text: INSTRUCAO_EXTRATO }];
  imgs.forEach(function (im, i) {
    partes.push({ text: 'Imagem ' + (i + 1) + ':' });
    partes.push({ inline_data: { mime_type: im.mime || 'image/jpeg', data: im.base64 } });
  });
  var bruto = gemini_(partes, ESQUEMA_EXTRATO);
  return juntarExtrato_(bruto.movimentos, anteriores, desloc, imgs.length, dados);
}

/** Junta movimentos novos (da API ou da Coleta manual) aos anteriores e monta a leitura. */
function juntarExtrato_(movimentos, anteriores, desloc, qtdImagens, dados) {
  var bruto = { movimentos: movimentos };
  var novos = (bruto.movimentos || []).map(function (m) {
    return { imagem: (Number(m.imagem) || 1) + desloc, data: m.data, tipo: m.tipo, descricao: m.descricao || '', valor: Math.round(Number(m.valor) * 100) / 100, entrada: !!m.entrada };
  });
  var todos = anteriores.map(function (m) { var c = Object.assign({}, m); delete c.emenda; return c; }).concat(novos);
  var r = montarExtrato_(todos, { ano: Number(dados.ano), mes: Number(dados.mes) });
  r.imagens = desloc + qtdImagens;
  return r;
}

/** Monta a leitura do extrato a partir dos movimentos (puro: dá para refazer sem chamar a IA). */
function montarExtrato_(movimentos, mesRef) {
  var hoje = new Date();
  marcarEmendas_(movimentos);
  var movs = [], repetidos = 0, movDe = {};
  movimentos.forEach(function (m, idx) {
    if (m.emenda) { repetidos++; return; }
    movDe[idx] = movs.length;
    var data = String(m.data).toUpperCase() === 'HOJE'
      ? { ano: hoje.getFullYear(), mes: hoje.getMonth() + 1, dia: hoje.getDate() }
      : dataComAno_(m.data, { ano: mesRef.mes === 12 ? mesRef.ano + 1 : mesRef.ano, mes: (mesRef.mes % 12) + 1 });
    var debito = /DEBITO|DÉBITO/i.test(m.tipo);
    var desc = String(m.descricao || '').trim();
    if (debito) desc = desc.replace(/^\d{1,2}\/\d{1,2}\s+/, '');          // "15/11 somos sonho ltda" -> "somos sonho ltda"
    var rotulo = /PIX/i.test(m.tipo) ? 'Pix · ' + desc : (debito ? desc + ' (débito)' : (desc || m.tipo));
    movs.push({ data: data, tipo: m.tipo, descricao: rotulo, original: (m.tipo + ' · ' + desc), valor: m.valor, entrada: !!m.entrada });
  });
  var cls = classificarExtrato_(movs, mesRef, {});
  return {
    mes: mesRef, repetidosEntrePrints: repetidos, movimentos: movimentos,
    mesDetectado: mesMaisFrequente_(movs.filter(function (m) { return !m.entrada; }).map(function (m) { return m.data; })),
    tabela: movimentos.map(function (m, idx) {
      var mv = movDe[idx] != null ? movs[movDe[idx]] : null, mot = mv && mv.motivoIgnorado;
      if (mot === 'fora do mês de referência' && mv.data) {
        var alvo = somarMeses_(mv.data.ano, mv.data.mes, 1);
        mot = mv.data.ano * 12 + mv.data.mes > mesRef.ano * 12 + mesRef.mes ? 'fora do mês: vai para ' + MESES[alvo.mes - 1].toLowerCase() : 'fora do mês (anterior)';
      }
      return { imagem: m.imagem, data: m.data, tipo: m.tipo, descricao: m.descricao || '', valor: m.valor, entrada: !!m.entrada, emenda: m.emenda || null, motivo: mot || (m.emenda ? 'repetido entre prints' : null) };
    }),
    itens: cls.itens.map(function (m) { return { origem: 'DEB', data: dataTexto_(m.data), descricao: m.descricao, original: m.original, valor: m.valor, parcela: '-' }; }),
    ignorados: cls.ignorados
  };
}
/**
 * Manual.gs — Coleta manual: quando o leitor automático (Gemini pela API) está travado, a pessoa usa outra IA
 * (Gemini app, ChatGPT…), cola aqui a resposta e o app passa pelas MESMAS conferências da leitura automática.
 *
 * O que dá para consertar sem incomodar ninguém é consertado aqui (texto em volta, "R$ 1.234,56", datas com ano,
 * sinal trocado, nomes de seção). O que não dá vira um "problema" com a contra-resposta pronta para mandar à IA.
 *
 * dados.manual = [texto1, texto2, …]  (o 2º em diante só quando a resposta veio cortada e a IA mandou a continuação)
 * dados.aceitar = true                 (a pessoa viu o aviso e quer seguir assim mesmo; só vale para avisos que permitem)
 */

/** -> { leitura } ou { problema: { tipo, titulo, explicacao, correcao, podeSeguir, parcial, itensGuardados } } */
function coletaManual_(fonte, dados, ano, mes) {
  if (fonte !== 'SAN' && fonte !== 'DEB') throw erro_('DADOS', 'A coleta manual é só para a fatura do Santander e os prints do extrato.');
  var textos = [].concat(dados.manual || []).map(function (t) { return String(t || ''); }).filter(function (t) { return t.trim(); });
  if (!textos.length) throw erro_('DADOS', 'Cole a resposta da IA na caixa.');
  var chave = fonte === 'SAN' ? 'lancamentos' : 'movimentos';
  var cab = {}, lista = [], cortada = null;
  for (var k = 0; k < textos.length; k++) {
    var r = extrairJSONManual_(textos[k], chave);
    if (!r) {
      return { problema: k === 0 ? problemaManual_('NAO_JSON', 'A resposta não veio no formato pedido',
        'Não encontrei o bloco de dados (JSON) no que foi colado. Confira se copiou a resposta inteira, ou mande esta correção para a IA:',
        'Sua resposta não veio no formato pedido. Responda de novo SOMENTE com o bloco de código JSON, no formato que pedi, sem nenhum texto antes ou depois.')
        : problemaManual_('NAO_JSON', 'A continuação não veio no formato pedido',
          'A primeira parte está guardada, mas a continuação não tem o bloco de dados. Mande esta correção para a IA:',
          'A continuação não veio no formato pedido. Mande SOMENTE um bloco de código JSON {"' + chave + '":[…]} com os itens que faltaram, sem texto antes ou depois.', { parcial: true, itensGuardados: lista.length }) };
    }
    Object.keys(r.cabecalho).forEach(function (c) { if (cab[c] == null || cab[c] === '') cab[c] = r.cabecalho[c]; });
    var novos = r.itens;
    if (lista.length && novos.length && mesmoItemManual_(lista[lista.length - 1], novos[0])) novos = novos.slice(1);   // a IA repetiu o último
    lista = lista.concat(novos);
    cortada = r.cortada ? (lista[lista.length - 1] || null) : null;
    if (r.cortada && !lista.length) cortada = {};
  }
  if (cortada) {
    var ult = cortada.descricao ? '"' + cortada.descricao + '"' + (cortada.valor != null ? ' (R$ ' + cortada.valor + ')' : '') : 'o início';
    return { problema: problemaManual_('CORTADA', 'A resposta veio cortada',
      'A IA parou no meio (resposta longa demais). Guardei ' + (lista.length === 1 ? 'o 1 item que veio inteiro' : 'os ' + lista.length + ' itens que vieram inteiros') + '. Mande esta correção para a IA e cole aqui só a continuação:',
      'Sua resposta foi cortada depois do item ' + ult + '. Envie um novo bloco de código JSON {"' + chave + '":[…]}, no mesmo formato, só com os itens que vêm DEPOIS dele, sem repetir os anteriores e sem texto fora do bloco.',
      { parcial: true, itensGuardados: lista.length }) };
  }
  return fonte === 'SAN' ? manualSantander_(cab, lista, dados) : manualExtrato_(lista, dados, ano, mes);
}

function problemaManual_(tipo, titulo, explicacao, correcao, extra) {
  return Object.assign({ tipo: tipo, titulo: titulo, explicacao: explicacao, correcao: correcao, podeSeguir: false, parcial: false }, extra || {});
}

function manualSantander_(cab, lista, dados) {
  var itens = lista.map(function (l) {
    var secao = secaoManual_(l.secao), valor = numeroManual_(l.valor);
    if (secao === 'PAGAMENTOS_E_CREDITOS' && valor > 0) valor = -valor;
    return { cartaoFinal: String(l.cartaoFinal == null ? (l.cartao || '') : l.cartaoFinal).replace(/\D/g, '').slice(-4), secao: secao,
      data: dataManual_(l.data), descricao: String(l.descricao || '').trim(), parcela: parcelaManual_(l.parcela), valor: valor };
  });
  if (!itens.length) return { problema: problemaManual_('VAZIA', 'Nenhum lançamento', 'A resposta não trouxe nenhum lançamento. Mande esta correção para a IA:',
    'A lista "lancamentos" veio vazia. Liste TODOS os lançamentos do Detalhamento da Fatura, de todos os cartões e páginas, e mande o JSON completo de novo.') };
  var falhas = faltandoManual_(itens, { data: 'data', descricao: 'descrição', valor: 'valor', secao: 'seção' });
  if (falhas) return { problema: problemaManual_('INCOMPLETO', 'Itens incompletos', falhas.explicacao + ' Mande esta correção para a IA:',
    falhas.lista + ' Corrija esses itens (seção é PAGAMENTOS_E_CREDITOS, PARCELAMENTOS ou DESPESAS; data dd/mm; valor com ponto decimal) e mande o JSON completo de novo.') };
  var venc = dataManual_(cab.vencimento, true);
  if (!venc) return { problema: problemaManual_('FALTA_VENC', 'Faltou o vencimento', 'Sem o vencimento não sei de que mês é a fatura. Mande esta correção para a IA:',
    'Faltou o campo "vencimento" (dd/mm/aaaa). Pegue a data de vencimento no topo ou no Resumo da Fatura e mande o JSON completo de novo.') };
  var total = numeroManual_(cab.totalDespesasBrasil);
  if (total == null && !dados.aceitar) return { problema: problemaManual_('FALTA_TOTAL', 'Faltou o total da fatura',
    'Sem o total não consigo conferir se veio tudo. Mande esta correção para a IA (ou siga sem conferir):',
    'Faltou o campo "totalDespesasBrasil": é a linha "(+) Total Despesas/Débitos no Brasil" do Resumo da Fatura. Mande o JSON completo de novo com ele.', { podeSeguir: true }) };
  var leitura = montarSantander_({ vencimento: venc, totalAPagar: numeroManual_(cab.totalAPagar), totalDespesasBrasil: total, lancamentos: itens });
  var c = leitura.conferencia;
  if (total != null && !c.ok && !dados.aceitar) {
    var dif = Math.round((c.totalDaFatura - c.somaLida) * 100) / 100;
    return { problema: problemaManual_('SOMA', 'A soma não bate com a fatura',
      'Os lançamentos somam ' + reais_(c.somaLida) + ', mas o total da fatura é ' + reais_(c.totalDaFatura) + ' (' + (dif > 0 ? 'faltam ' : 'sobram ') + reais_(Math.abs(dif)) + '). Mande esta correção para a IA (ou siga assim e confira na revisão):',
      'A soma dos lançamentos de PARCELAMENTOS e DESPESAS deu R$ ' + c.somaLida.toFixed(2) + ', mas a linha "(+) Total Despesas/Débitos no Brasil" da fatura é R$ ' + c.totalDaFatura.toFixed(2) +
      ' (' + (dif > 0 ? 'faltam' : 'sobram') + ' R$ ' + Math.abs(dif).toFixed(2) + '). Confira página por página e cartão por cartão, inclusive os cartões adicionais: veja se algum lançamento ficou de fora, se algum foi repetido ou se algum valor foi lido errado. Mande o JSON completo de novo.',
      { podeSeguir: true }) };
  }
  return { leitura: leitura };
}

function manualExtrato_(lista, dados, ano, mes) {
  var deb = somarMeses_(ano, mes, -1);
  var movs = lista.map(function (m) {
    var valor = numeroManual_(m.valor), entrada = m.entrada;
    if (typeof entrada === 'string') entrada = /^(true|sim|s|entrada|1)$/i.test(entrada.trim());
    if (entrada == null && valor != null) entrada = valor < 0 ? false : null;
    return { imagem: Number(m.imagem) || null, data: dataManual_(m.data), tipo: String(m.tipo || '').trim(), descricao: String(m.descricao || '').trim(),
      valor: valor == null ? null : Math.abs(valor), entrada: entrada };
  });
  if (!movs.length) return { problema: problemaManual_('VAZIA', 'Nenhum movimento', 'A resposta não trouxe nenhum movimento. Mande esta correção para a IA:',
    'A lista "movimentos" veio vazia. Liste TODOS os movimentos de todas as imagens e mande o JSON completo de novo.') };
  var falhas = faltandoManual_(movs, { imagem: 'número da imagem', data: 'data', tipo: 'título', valor: 'valor', entrada: 'entrada (true/false)' });
  if (falhas) return { problema: problemaManual_('INCOMPLETO', 'Movimentos incompletos', falhas.explicacao + ' Mande esta correção para a IA:',
    falhas.lista + ' Corrija esses movimentos (imagem = número do print, data dd/mm do cabeçalho do grupo, entrada true só quando o valor não tem "-") e mande o JSON completo de novo.') };
  if (!dados.aceitar) {
    var fora = movs.filter(function (m) {
      if (m.entrada || m.data === 'HOJE') return false;
      var x = m.data.split('/'); return Number(x[1]) !== deb.mes;
    });
    if (fora.length) {
      var nomeMes = MESES[deb.mes - 1].toLowerCase();
      return { problema: problemaManual_('MES', 'Datas fora de ' + nomeMes,
        fora.length + (fora.length > 1 ? ' saídas estão' : ' saída está') + ' com data fora de ' + nomeMes + ' (os débitos deste envio). Pode ser erro da IA ou print de outro mês. Mande esta correção para a IA (ou siga assim):',
        'Os movimentos ' + fora.slice(0, 6).map(function (m) { return '"' + (m.descricao || m.tipo) + '" (' + m.data + ')'; }).join(', ') + (fora.length > 6 ? ' e outros' : '') +
        ' estão com data fora de ' + nomeMes + '. Confira a data do cabeçalho do grupo de cada um ("Terça, 10 de ' + nomeMes + '" vira 10/' + ('0' + deb.mes).slice(-2) + ') e mande o JSON completo de novo.',
        { podeSeguir: true }) };
    }
  }
  var qtd = movs.reduce(function (mx, m) { return Math.max(mx, m.imagem || 1); }, 1);
  return { leitura: juntarExtrato_(movs, [], 0, qtd, { ano: deb.ano, mes: deb.mes }) };
}

// ---------------------------------------------------------------- leitura tolerante do que foi colado

/** -> { cabecalho, itens, cortada } ou null. Aceita ```json …```, texto em volta, vírgula sobrando e resposta cortada. */
function extrairJSONManual_(texto, chave) {
  var t = String(texto).replace(/```(?:json|JSON)?/g, '').replace(/[“”]/g, '"').trim();
  var ini = t.indexOf('{'), iniLista = t.indexOf('[');
  if (ini < 0 && iniLista < 0) return null;
  var fim = t.lastIndexOf('}');
  var tentar = function (s) { try { return JSON.parse(s); } catch (e) { try { return JSON.parse(s.replace(/,\s*([\]}])/g, '$1')); } catch (e2) { return null; } } };
  var obj = null;
  if (iniLista >= 0 && (ini < 0 || iniLista < ini)) {            // veio só a lista [ {...}, {...} ]
    var lst = tentar(t.slice(iniLista, t.lastIndexOf(']') + 1));
    if (Array.isArray(lst)) { obj = {}; obj[chave] = lst; }
  } else if (fim > ini) obj = tentar(t.slice(ini, fim + 1));
  if (obj && typeof obj === 'object') {
    var arr = Array.isArray(obj[chave]) ? obj[chave] : (Array.isArray(obj.itens) ? obj.itens : null);
    if (!arr) { var k2 = Object.keys(obj).filter(function (k) { return Array.isArray(obj[k]); })[0]; arr = k2 ? obj[k2] : null; }
    if (arr) { var cab = {}; Object.keys(obj).forEach(function (k) { if (!Array.isArray(obj[k])) cab[k] = obj[k]; }); return { cabecalho: cab, itens: arr, cortada: false }; }
  }
  // resposta cortada: aproveita os objetos inteiros da lista e os campos soltos do cabeçalho
  var p = t.indexOf('"' + chave + '"'), abre = p >= 0 ? t.indexOf('[', p) : (iniLista >= 0 ? iniLista : -1);
  if (abre < 0) return null;
  var itens = [], prof = 0, comeco = -1, emTexto = false, escape = false, fechou = false;
  for (var i = abre + 1; i < t.length; i++) {
    var ch = t[i];
    if (emTexto) { if (escape) escape = false; else if (ch === '\\') escape = true; else if (ch === '"') emTexto = false; continue; }
    if (ch === '"') { emTexto = true; continue; }
    if (ch === '{') { if (prof === 0) comeco = i; prof++; }
    else if (ch === '}') { prof--; if (prof === 0 && comeco >= 0) { var o = tentar(t.slice(comeco, i + 1)); if (o) itens.push(o); comeco = -1; } }
    else if (ch === ']' && prof === 0) { fechou = true; break; }
  }
  if (fechou && !itens.length) return null;
  var cabecalho = {};
  var re = /"(vencimento|totalAPagar|totalDespesasBrasil)"\s*:\s*("([^"]*)"|-?\d+(?:[.,]\d+)*)/g, m;
  while ((m = re.exec(t))) cabecalho[m[1]] = m[3] != null ? m[3] : m[2];
  return { cabecalho: cabecalho, itens: itens, cortada: !fechou };
}

function numeroManual_(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return isFinite(v) ? Math.round(v * 100) / 100 : null;
  var s = String(v).replace(/R\$|\s/gi, ''), neg = /^-|-$|^\(.*\)$/.test(s);
  s = s.replace(/[-()+]/g, '');
  if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  var n = Number(s);
  return isFinite(n) && s !== '' ? Math.round((neg ? -n : n) * 100) / 100 : null;
}

var MESES_NOME_ = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
/** "10/11", "10/11/2026", "2026-11-10", "10 de novembro", "Hoje" -> "10/11" (ou "10/11/2026" com comAno) / "HOJE" */
function dataManual_(v, comAno) {
  if (v == null) return null;
  var s = String(v).trim(), m, d = null;
  if (/^hoje$/i.test(s)) return comAno ? null : 'HOJE';
  if ((m = s.match(/^(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{2,4}))?$/))) d = { dia: +m[1], mes: +m[2], ano: m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : null };
  else if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) d = { dia: +m[3], mes: +m[2], ano: +m[1] };
  else if ((m = norm_(s).match(/(\d{1,2})\s*(?:DE\s+)?([A-Z]{3})[A-Z]*(?:\s*(?:DE\s+)?(\d{4}))?/))) {
    var i = MESES_NOME_.indexOf(m[2].toLowerCase()); if (i >= 0) d = { dia: +m[1], mes: i + 1, ano: m[3] ? +m[3] : null };
  }
  if (!d || d.mes < 1 || d.mes > 12 || d.dia < 1 || d.dia > 31) return null;
  var p = function (n) { return ('0' + n).slice(-2); };
  if (comAno) return d.ano ? p(d.dia) + '/' + p(d.mes) + '/' + d.ano : null;
  return p(d.dia) + '/' + p(d.mes);
}

function secaoManual_(v) {
  var s = norm_(String(v || ''));
  if (/PAGAMENTO|CREDITO/.test(s)) return 'PAGAMENTOS_E_CREDITOS';
  if (/PARCEL/.test(s)) return 'PARCELAMENTOS';
  if (/DESPESA|COMPRA/.test(s)) return 'DESPESAS';
  return null;
}

function parcelaManual_(v) {
  var m = String(v == null ? '' : v).match(/(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})/i);
  return m ? ('0' + m[1]).slice(-2) + '/' + ('0' + m[2]).slice(-2) : '';
}

function mesmoItemManual_(a, b) {
  return String(a.descricao || '').trim() === String(b.descricao || '').trim() && numeroManual_(a.valor) === numeroManual_(b.valor) && String(a.data) === String(b.data);
}

function faltandoManual_(itens, campos) {
  var ruins = [];
  itens.forEach(function (it, i) {
    var falta = Object.keys(campos).filter(function (c) { return it[c] == null || it[c] === ''; });
    if (falta.length) ruins.push({ n: i + 1, it: it, falta: falta });
  });
  if (!ruins.length) return null;
  var desc = function (r) { return 'item ' + r.n + (r.it.descricao ? ' ("' + r.it.descricao + '")' : '') + ' sem ' + r.falta.map(function (c) { return campos[c]; }).join(', '); };
  return { explicacao: ruins.length + (ruins.length > 1 ? ' itens vieram' : ' item veio') + ' sem algum campo (ex.: ' + desc(ruins[0]) + ').',
    lista: 'Na sua resposta, ' + ruins.slice(0, 8).map(desc).join('; ') + (ruins.length > 8 ? '; e mais ' + (ruins.length - 8) : '') + '.' };
}

function reais_(n) { return 'R$ ' + Number(n).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }

if (typeof module !== 'undefined') module.exports = { coletaManual_: coletaManual_, extrairJSONManual_: extrairJSONManual_, numeroManual_: numeroManual_, dataManual_: dataManual_ };
/**
 * Analises.gs — o que os painéis (família, Trindade, Thuany) mostram além da tabela de categorias:
 *  - série de 8 meses + o mês, por categoria (e subcategoria), e o próximo mês só com as parcelas já comprometidas;
 *  - "comprometido × novo" de cada mês (parcelas de compras antigas × compras novas);
 *  - parcelas que terminam no mês (e as que costumam renovar);
 *  - ranking das lojas dos últimos 12 meses.
 *
 * itensDe(k) -> [{ nome, valor, cat, sub?, parc? {atual,total} }]  (k = chaveMes_)
 * proxItens   -> [{ nome, valor, cat, sub? }] do mês seguinte (só parcelas já comprometidas)
 */
var RENOVA_ = /SEGUR|ALLIANZ|PORTO SEGURO|ANUIDADE|IPVA|MATRIC|LICENCIAMENTO/i;

function analisarItens_(itensDe, K, proxItens) {
  var meses = []; for (var i = 8; i >= 1; i--) meses.push(somarMesChave_(K, -i)); meses.push(K);
  var porK = {}; meses.forEach(function (k) { porK[k] = itensDe(k) || []; });
  var series = {};
  function serieDe(chave) { return series[chave] = series[chave] || { serie: meses.map(function () { return 0; }), prox: 0 }; }
  meses.forEach(function (k, idx) {
    porK[k].forEach(function (it) {
      serieDe(it.cat).serie[idx] += it.valor;
      if (it.sub) serieDe(it.cat + '|' + it.sub).serie[idx] += it.valor;
    });
  });
  (proxItens || []).forEach(function (it) { serieDe(it.cat).prox += it.valor; if (it.sub) serieDe(it.cat + '|' + it.sub).prox += it.valor; });
  Object.keys(series).forEach(function (c) { series[c].serie = series[c].serie.map(r2_); series[c].prox = r2_(series[c].prox); });

  // comprometido × novo (parcela 2 em diante = compra de meses anteriores)
  var mensal = meses.map(function (k) {
    var tot = 0, par = 0;
    porK[k].forEach(function (it) { tot += it.valor; if (it.parc && it.parc.total > 1 && it.parc.atual >= 2) par += it.valor; });
    return { ano: deChave_(k).ano, mes: deChave_(k).mes, total: r2_(tot), parcelas: r2_(par) };
  });
  var kp = somarMesChave_(K, 1), totProx = r2_((proxItens || []).reduce(function (s, it) { return s + it.valor; }, 0));
  mensal.push({ ano: deChave_(kp).ano, mes: deChave_(kp).mes, total: totProx, parcelas: totProx, futuro: true });

  // terminam neste mês
  var terminam = porK[K].filter(function (it) { return it.parc && it.parc.total > 1 && it.parc.atual === it.parc.total; })
    .map(function (it) { return { nome: nomeLoja_(it.nome), valor: r2_(it.valor), cat: it.cat, parcela: it.parc.atual + ' de ' + it.parc.total, renova: RENOVA_.test(it.nome) }; })
    .sort(function (a, b) { return b.valor - a.valor; });

  // ranking das lojas (12 meses até o mês)
  // contas fixas (condomínio, luz, escola, plano de saúde) não são "lojas": ficam fora do ranking
  var fixos = {};
  try { (lerConfig_().fixosCasa || []).forEach(function (f) { fixos[norm_(f.nome)] = 1; if (f.estab) fixos[norm_(f.estab)] = 1; }); } catch (e) { }
  fixos[norm_('Luz')] = 1;
  // n meses até o mês K: 12 para o ranking dos últimos 12 meses, 1 para o ranking só do mês
  var rankear = function (nMeses) {
    var rk = {}, seriesParc = {};
    for (var j = 0; j < nMeses; j++) {
      var kk = somarMesChave_(K, -j), lista = porK[kk] || itensDe(kk) || [];
      lista.forEach(function (it) {
        var n = nomeLoja_(it.nome); if (!n || fixos[norm_(n)] || fixos[norm_(it.nome)]) return;
        var r = rk[n] = rk[n] || { nome: n, total: 0, vezes: 0 };
        r.total += it.valor;
        // compra parcelada conta 1 vez (mesmo quando a 1ª parcela caiu antes dos 12 meses)
        if (it.parc && it.parc.total > 1) { var cs = n + '|' + it.parc.total; if (!seriesParc[cs]) { seriesParc[cs] = 1; r.vezes++; } }
        else r.vezes++;
      });
    }
    return Object.keys(rk).map(function (n) { rk[n].total = r2_(rk[n].total); return rk[n]; })
      .filter(function (r) { return nMeses > 1 || r.total > 0; })
      .sort(function (a, b) { return b.total - a.total; }).slice(0, 10);
  };
  var ranking = rankear(12), rankingMes = rankear(1);

  return { series: series, mensal: mensal, terminam: terminam, liberaNoProximo: r2_(terminam.reduce(function (s, t) { return s + t.valor; }, 0)), ranking: ranking, rankingMes: rankingMes };
}

/** "AMAZON BR 10x(nov-ago)", "Kipling - Parcela 2/4", "Kipling (2 de 4)" -> nome da loja para agrupar. */
function nomeLoja_(nome) {
  var s = String(nome || '').replace(/\s*\d{1,2}\s*x\s*\([^)]*\)\s*$/i, '').replace(/\s*-\s*Parcela\s*\d+\/\d+\s*$/i, '')
    .replace(/\s*\(\s*\d+\s*de\s*\d+\s*\)\s*$/i, '').replace(/\s*\((déb|debito|débito|pix)\)\s*$/i, '').trim();
  return s.length > 40 ? s.slice(0, 40) : s;
}

/** Aplica as séries nas categorias (e subcategorias) de um painel. */
function aplicarSeries_(categorias, series, chaveSub) {
  (categorias || []).forEach(function (c) {
    var s = series[c.nome]; c.serie = s ? s.serie : null; c.prox = s ? s.prox : 0;
    if (chaveSub && c.subs) c.subs.forEach(function (sb) { var x = series[c.nome + '|' + sb.nome]; sb.serie = x ? x.serie : null; sb.prox = x ? x.prox : 0; });
  });
}

/**
 * Categorias pessoais com subcategoria: "Alimentação fora · iFood" vira a categoria "Alimentação fora" com a subcategoria "iFood".
 * Entra uma lista plana [{nome, valor, media, itens}] e sai agrupada pelo nome antes do " · ", com subs quando houver.
 */
var SEP_SUB = ' · ';
function paiDe_(nome) { var i = String(nome || '').indexOf(SEP_SUB); return i < 0 ? String(nome || '') : String(nome).slice(0, i); }
function subDe_(nome) { var i = String(nome || '').indexOf(SEP_SUB); return i < 0 ? '' : String(nome).slice(i + SEP_SUB.length); }
function agruparSubsPessoais_(lista) {
  var pais = {}, ordem = [];
  lista.forEach(function (c) {
    var pai = paiDe_(c.nome), sub = subDe_(c.nome);
    var g = pais[pai];
    if (!g) { g = pais[pai] = { nome: pai, valor: 0, media: null, itens: [], subsMap: {}, temSub: false }; ordem.push(pai); }
    g.valor += c.valor; if (c.media != null) g.media = (g.media || 0) + c.media;
    g.itens = g.itens.concat(c.itens || []);
    if (c.sugerida) g.sugerida = true;
    if (sub) g.temSub = true;
    var sk = sub || '(sem subcategoria)';
    var sb = g.subsMap[sk] = g.subsMap[sk] || { nome: sk, valor: 0, media: null, itens: [] };
    sb.valor += c.valor; if (c.media != null) sb.media = (sb.media || 0) + c.media; sb.itens = sb.itens.concat(c.itens || []);
  });
  return ordem.map(function (n) {
    var g = pais[n]; g.valor = r2_(g.valor); if (g.media != null) g.media = r2_(g.media);
    g.itens.sort(function (a, b) { return b.valor - a.valor; });
    if (g.temSub) g.subs = Object.keys(g.subsMap).map(function (k) { var sb = g.subsMap[k]; sb.valor = r2_(sb.valor); if (sb.media != null) sb.media = r2_(sb.media); sb.itens.sort(function (a, b) { return b.valor - a.valor; }); return sb; })
      .sort(function (a, b) { return b.valor - a.valor; });
    delete g.subsMap; delete g.temSub;
    return g;
  }).sort(function (a, b) { return b.valor - a.valor; });
}

// ---------------------------------------------------------------- Pessoal da Thuany
// As categorias pessoais dela ficam numa aba oculta do app (App_CatThuany), e não na coluna C da planilha dela:
// essa coluna é uma lista suspensa das categorias da FAMÍLIA, e as somas da planilha dela usam esse campo.

var ABA_CAT_THUANY = 'App_CatThuany';
var CATS_THUANY_PADRAO = ['Alimentação fora · iFood', 'Alimentação fora · Restaurante', 'Alimentação fora · Lanche', 'Assinaturas e telefone',
  'Assinaturas e telefone · Café Trabalho', 'Carro e transporte · Carro', 'Carro e transporte · Uber/99', 'Compras', 'Cuidados pessoais · Beleza',
  'Cursos/Livros', 'Eletrônicos e celular', 'Lazer', 'Outros', 'Presentes', 'Roupas e acessórios · Roupas e calçados', 'Roupas e acessórios · Bolsas e joias', 'Taxas'];
var PALAVRAS_THUANY_PADRAO = [
  ['MERCADOLIVRE|MERCADO LIVRE|MERC LIVRE|TIKTOK|AMAZON|SHOPEE|SHEIN|MAGALU|AMERICANAS', 'Compras'],
  ['IFOOD|IFD\\*', 'Alimentação fora · iFood'],
  ['UBER|99APP|99 TAXI|99\\*', 'Carro e transporte · Uber/99'],
  ['ALLIANZ|SEGURO|POSTO|GASOLINA|AUTOCENTER|KWID|ESTACION|PEDAGIO|OFICINA|PNEU', 'Carro e transporte · Carro'],
  ['VIA MIA|RENNER|C&A|CEA|FARM\\b|NIKE|USAFLEX|SANTA LOLLA|AREZZO|HOPE|LEGBOX|DAFITI|MENINASHOES|SOMOS FILHAS|ADIDAS|RIACHUEL|ZARA|SHOES|CALCAD|FARDA|MACACAO|BARRA SHOP|BAZAR', 'Roupas e acessórios · Roupas e calçados'],
  ['KIPLING|VICTOR HUGO|VIVARA|JOIA|JOI\\b|ZEREZES|OCULOS|RAYBAN|RAY BAN|GOCASE|CONSTANCE|ROMMANEL|PANDORA', 'Roupas e acessórios · Bolsas e joias'],
  ['SEPHORA|SALLVE|EPOCA|OLLIE|BOTICARIO|NATURA|COSMET|SALAO|BELEZA|UAU BOX|TAPEBOX|SEROTONINA|ESTETICA', 'Cuidados pessoais · Beleza'],
  ['HOTMART|KINDLE|BIBLIOTECA|CURSO|LIVRO|LIVRAR|PURPOSEPAPER|GREENN|EDITORA|UDEMY', 'Cursos/Livros'],
  ['CHURCHILL|TIANGUA|SANTOS DUMONT|BOSSA NOVA|RESTAUR|BAR LTDA', 'Alimentação fora · Restaurante'],
  ['LANCH|PADARIA|SNACK', 'Alimentação fora · Lanche'],
  ['CAFE|CHOCOLATE|ALINIE', 'Assinaturas e telefone · Café Trabalho'],
  ['IPHONE|SAMSUNG|ELETRON|FONE|CELULAR', 'Eletrônicos e celular'],
  ['CLARO|VIVO|TIM\\b|SPOTIFY|NETFLIX|ASSINATURA|MELIMAIS', 'Assinaturas e telefone'],
  ['ANUIDADE|IOF|JUROS|MULTA|TARIFA', 'Taxas']
];

function abaCatThuany_(criar) {
  var ss = planilhaOrcamento_(), sh = ss.getSheetByName(ABA_CAT_THUANY);
  if (!sh && criar) { sh = ss.insertSheet(ABA_CAT_THUANY); sh.getRange(1, 1, 1, 5).setValues([['Aba', 'Linha', 'Descrição', 'Categoria', 'Atualizado em']]); sh.setFrozenRows(1); sh.hideSheet(); }
  return sh;
}
/** 'aba|linha' -> { desc, categoria } */
function lerCatThuany_() {
  var chave = 'catthu:' + idsPlanilhas_() + ':' + versaoCache_(), g = lerCacheGrande_(chave);   // toda gravação do app troca a versão
  if (g) return g;
  var sh = abaCatThuany_(false), out = {};
  if (sh && sh.getLastRow() >= 2) sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues().forEach(function (l) { if (l[0] && l[3]) out[l[0] + '|' + l[1]] = { desc: String(l[2]), categoria: String(l[3]) }; });
  gravarCacheGrande_(chave, out);
  return out;
}
/** dados.itens = [{ aba, linha, descricao, categoria }] (categoria vazia = tirar a escolha) */
function salvarCatThuany_(dados, email) {
  var sh = abaCatThuany_(true), n = Math.max(sh.getLastRow() - 1, 0);
  var vals = n ? sh.getRange(2, 1, n, 5).getValues() : [], idx = {};
  vals.forEach(function (l, i) { idx[l[0] + '|' + l[1]] = i; });
  var novos = [];
  (dados.itens || []).forEach(function (it) {
    var k = it.aba + '|' + it.linha, linha = [it.aba, Number(it.linha), String(it.descricao || ''), String(it.categoria || ''), new Date()];
    if (idx[k] != null) vals[idx[k]] = linha; else { idx[k] = vals.length + novos.length; novos.push(linha); }
  });
  if (vals.length) sh.getRange(2, 1, vals.length, 5).setValues(vals);
  if (novos.length) sh.getRange(vals.length + 2, 1, novos.length, 5).setValues(novos);
  invalidarCache_();
  return { ok: true, gravados: (dados.itens || []).length };
}

var RE_PALAVRAS = {};   // expressões já montadas (a mesma palavra é testada em centenas de linhas)
/**
 * Palavra-chave casa no começo de uma palavra do nome (nunca no meio: FARM não pega "PHARMA", CEA não pega "OCEANO").
 * Palavra curta (até 3 letras) tem que ser a palavra inteira: CEA não pega "CEARA", TIM não pega "TIMES"; FARM\\b idem.
 */
function rePalavra_(p) {
  var alts = String(p || '').split('|').filter(String).map(function (a) {
    var letras = a.replace(/\\./g, 'x').replace(/[^A-Za-z0-9&]/g, '').length;
    return a + (letras <= 3 && /[A-Za-z0-9]$/.test(a) ? '(?![A-Z0-9])' : '');
  });
  try { return alts.length ? new RegExp('(?:^|[^A-Z0-9])(?:' + alts.join('|') + ')', 'i') : null; } catch (e) { return null; }
}
function sugerirCatThuany_(desc, palavras) {
  var d = String(desc || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  for (var i = 0; i < palavras.length; i++) {
    var re = RE_PALAVRAS[palavras[i][0]];
    if (re === undefined) { re = rePalavra_(palavras[i][0]); RE_PALAVRAS[palavras[i][0]] = re; }
    if (re && re.test(d)) return palavras[i][1];
  }
  return null;
}

function calcularPessoalThuany_(reg, cfg, K, mesesAnt) {
  var salvos = lerCatThuany_(), cats = cfg.categoriasThuany || CATS_THUANY_PADRAO;
  var palavras = (cfg.palavrasThuany || []).map(function (p) { return [p.palavra, p.categoria]; }).concat(PALAVRAS_THUANY_PADRAO);
  var EV = reg.eventos || {};
  function catDe(aba, linha, desc) {
    var s = salvos[aba + '|' + linha];
    if (s && norm_(s.desc) === norm_(desc)) return { cat: s.categoria, sugerida: false };
    var g = sugerirCatThuany_(desc, palavras);
    return { cat: g && cats.indexOf(g) >= 0 ? g : 'Sem categoria', sugerida: !!g };
  }
  var DET = detalhesSeguro_();
  function itensDe(k) {
    var out = [];
    reg.thuany.forEach(function (t) {
      if (t.pessoa !== 'Meu' || t.valores[k] == null) return;
      var aba = nomesDoAno_(t.ano).abaThuany, c = catDe(aba, t.linha, t.descricao), tot = totalDoRotulo_(t.descricao);
      var at = tot ? parcelaDoRotulo_(t.descricao, +k, t.ano) : null, e = EV['THUANY|' + t.ano + '|' + t.linha] || {};
      out.push({ nome: t.descricao, valor: t.valores[k], categoria: c.cat, sugerida: c.sugerida, origem: 'SAN', aba: aba, linha: t.linha, destino: 'THUANY', ano: t.ano, item: DET[chaveDetThuany_(aba, t.linha, t.descricao)] || '',
        parcela: at ? at + ' de ' + tot : '-', parc: at ? { atual: at, total: tot } : null, evento: e.evento || '' });
    });
    reg.xp.forEach(function (x) {
      if (x.k !== k || norm_(x.categoria) !== 'PESSOAL THUANY') return;
      var aba = nomesDoAno_(deChave_(x.k).ano).abaANO, nome = x.nome || x.estab, c = catDe(aba, x.linha, nome);
      out.push({ nome: nome, valor: x.valor, categoria: c.cat, sugerida: c.sugerida, origem: origemXP_(x), aba: aba, linha: x.linha, destino: 'XP', ano: deChave_(x.k).ano, item: DET[chaveDetANO_(deChave_(x.k).ano, x.linha, x.estab, x.valor)] || '',
        parcela: x.parcela, parc: lerParcela_(x.parcela), data: x.data, evento: '' });
    });
    return out;
  }
  var atual = itensDe(K), hist = mesesAnt.map(itensDe);
  var comDados = hist.filter(function (h) { return h.length; }).length;
  var porCat = {};
  atual.forEach(function (it) { var c = porCat[it.categoria] = porCat[it.categoria] || { nome: it.categoria, valor: 0, itens: [] }; c.valor += it.valor; c.itens.push(it); });
  hist.forEach(function (h) { h.forEach(function (it) { var c = porCat[it.categoria] = porCat[it.categoria] || { nome: it.categoria, valor: 0, itens: [] }; c.hist = (c.hist || 0) + it.valor; }); });
  var categorias = Object.keys(porCat).map(function (n) {
    var c = porCat[n]; c.valor = r2_(c.valor); c.media = comDados ? r2_((c.hist || 0) / comDados) : null; delete c.hist;
    c.itens.sort(function (a, b) { return b.valor - a.valor; }); return c;
  }).filter(function (c) { return c.valor > 0 || c.media; }).sort(function (a, b) { return b.valor - a.valor; });
  // parcelas que ainda vão cair: o que já está nas colunas dos meses seguintes
  var futuras = [];
  for (var a = 1; a <= 6; a++) {
    var kf = somarMesChave_(K, a), lista = itensDe(kf).map(function (it) { return { nome: it.nome, parcela: it.parcela, valor: it.valor, categoria: it.categoria, origem: it.origem }; });
    if (lista.length) futuras.push({ ano: deChave_(kf).ano, mes: deChave_(kf).mes, total: r2_(lista.reduce(function (s, x) { return s + x.valor; }, 0)), itens: lista });
  }
  var kp1 = somarMesChave_(K, 1);
  var an = analisarItens_(function (k) { return itensDe(k).map(function (it) { return { nome: it.nome, valor: it.valor, cat: paiDe_(it.categoria), sub: subDe_(it.categoria), parc: it.parc }; }); }, K,
    itensDe(kp1).map(function (it) { return { nome: it.nome, valor: it.valor, cat: paiDe_(it.categoria), sub: subDe_(it.categoria) }; }));
  categorias = agruparSubsPessoais_(categorias);
  aplicarSeries_(categorias, an.series, true);
  // linhas sem categoria escolhida nos últimos 12 meses (para a tela "Classificar")
  var vistos = {}, aClassificar = [], chaves = [K].concat(mesesAnt);
  [atual].concat(hist).forEach(function (h, ih) {
    var km = chaves[ih];
    h.forEach(function (it) {
      var k = it.aba + '|' + it.linha;
      if (vistos[k]) { vistos[k].total = r2_(vistos[k].total + it.valor); if (km < vistos[k].mes) vistos[k].mes = km; return; }
      var s = salvos[k]; if (s && norm_(s.desc) === norm_(it.nome)) return;
      vistos[k] = { aba: it.aba, linha: it.linha, descricao: it.nome, loja: nomeLoja_(it.nome), sugestao: it.categoria === 'Sem categoria' ? '' : it.categoria, total: r2_(it.valor), mes: km };
      aClassificar.push(vistos[k]);
    });
  });
  var total = r2_(atual.reduce(function (s, it) { return s + it.valor; }, 0));
  var media = comDados ? r2_(hist.reduce(function (s, h) { return s + h.reduce(function (x, it) { return x + it.valor; }, 0); }, 0) / comDados) : null;
  return { total: total, media: media, mesesNaMedia: comDados, categorias: categorias, futuras: futuras, categoriasLista: cats,
    aClassificar: aClassificar, analise: { mensal: an.mensal, terminam: an.terminam, liberaNoProximo: an.liberaNoProximo, ranking: an.ranking, rankingMes: an.rankingMes } };
}

/** Renomeia uma categoria pessoal da Thuany: na lista (Ajustes) e nos gastos dela já classificados (App_CatThuany). */
function renomearCatThuany_(dados, email) {
  var de = String(dados.de || '').trim(), para = String(dados.para || '').trim();
  if (!de || !para) throw erro_('DADOS', 'Faltou o nome.');
  var cfg = lerConfig_(), lista = (cfg.categoriasThuany || CATS_THUANY_PADRAO).map(function (c) { return c === de ? para : c; });
  salvarConfig_({ categoriasThuany: lista }, email);
  var sh = abaCatThuany_(false), trocados = 0;
  if (sh && sh.getLastRow() > 1) {
    var rg = sh.getRange(2, 4, sh.getLastRow() - 1, 1), v = rg.getValues();
    v.forEach(function (l) { if (String(l[0]) === de) { l[0] = para; trocados++; } });
    if (trocados) rg.setValues(v);
  }
  invalidarCache_();
  return { categorias: lista, trocados: trocados };
}

/** Os "Itens" (App_Detalhes); fora do Apps Script (testes, demonstração) volta vazio. */
function detalhesSeguro_() { try { return typeof lerDetalhes_ === 'function' ? lerDetalhes_() : {}; } catch (e) { return {}; } }
/**
 * Categorias.gs — categorias pessoais unificadas (Trindade e Thuany com os mesmos nomes) e renomear com prévia.
 *
 * Subcategoria pessoal = "Categoria · Sub" (ex.: "Alimentação fora · iFood"). O painel agrupa pelo nome antes do " · ".
 * Onde ficam os nomes:
 *  - Trindade: coluna F (Categoria) da aba Pessoal Trindade, lista categoriasPessoais e palavrasPessoais dos Ajustes;
 *  - Thuany: aba oculta App_CatThuany (coluna D), lista categoriasThuany e palavrasThuany.
 * A planilha da Thuany não muda com isso.
 */

// de → para (o que você aprovou no item 14)
var UNIF_TRINDADE = {
  'Assinaturas': 'Assinaturas e telefone',
  'Café/Lanche': 'Compras Café',
  'Lanches/Refeições': 'Alimentação fora · Lanche', 'Lanches': 'Alimentação fora · Lanche',
  'Ifood': 'Alimentação fora · iFood', 'iFood': 'Alimentação fora · iFood',
  'Barbearia': 'Cuidados pessoais · Barbearia', 'Academia': 'Cuidados pessoais · Academia',
  'Roupas': 'Roupas e acessórios · Roupas e calçados',
  'Eletrônicos/Celular': 'Eletrônicos e celular',
  'Carro': 'Carro e transporte · Carro', 'Uber': 'Carro e transporte · Uber/99'
};
var UNIF_THUANY = {
  'Roupas e calçados': 'Roupas e acessórios · Roupas e calçados',
  'Bolsas, joias e acessórios': 'Roupas e acessórios · Bolsas e joias',
  'Beleza e cuidados': 'Cuidados pessoais · Beleza',
  'Carro': 'Carro e transporte · Carro',
  'Eletrônicos': 'Eletrônicos e celular',
  'Café/Lanche': 'Assinaturas e telefone · Café Trabalho'
};
var LISTA_TRINDADE_UNIF = ['Alimentação fora · iFood', 'Alimentação fora · Restaurante', 'Alimentação fora · Lanche', 'Assinaturas e telefone',
  'Carro e transporte · Carro', 'Carro e transporte · Uber/99', 'Compras', 'Compras Café', 'Cuidados pessoais · Barbearia', 'Cuidados pessoais · Academia',
  'Cursos/Livros', 'Eletrônicos e celular', 'Lazer', 'Outros', 'Presentes', 'Roupas e acessórios · Roupas e calçados', 'Taxas'];
var LISTA_THUANY_UNIF = ['Alimentação fora · iFood', 'Alimentação fora · Restaurante', 'Alimentação fora · Lanche', 'Assinaturas e telefone',
  'Assinaturas e telefone · Café Trabalho', 'Carro e transporte · Carro', 'Carro e transporte · Uber/99', 'Compras', 'Cuidados pessoais · Beleza',
  'Cursos/Livros', 'Eletrônicos e celular', 'Lazer', 'Outros', 'Presentes', 'Roupas e acessórios · Roupas e calçados', 'Roupas e acessórios · Bolsas e joias', 'Taxas'];

/** Contagem de linhas por categoria: Trindade (aba pessoal, coluna F) e Thuany (App_CatThuany, coluna D). */
function contarCategoriasPessoais_() {
  var tri = {}, thu = {};
  var sh = abaPessoal_(false);
  if (sh && sh.getLastRow() > 1) sh.getRange(2, 6, sh.getLastRow() - 1, 1).getValues().forEach(function (l) { var c = String(l[0]).trim(); if (c) tri[c] = (tri[c] || 0) + 1; });
  var ct = abaCatThuany_(false);
  if (ct && ct.getLastRow() > 1) ct.getRange(2, 4, ct.getLastRow() - 1, 1).getValues().forEach(function (l) { var c = String(l[0]).trim(); if (c) thu[c] = (thu[c] || 0) + 1; });
  return { trindade: tri, thuany: thu };
}

/**
 * Unificar as categorias pessoais. dados = { simular: true } devolve a prévia (de → para, quantas linhas);
 * dados = { pular: ['trindade|Carro', ...] } aplica tudo menos o que você desmarcou.
 */
function unificarCategorias_(dados, email) {
  var cfg = lerConfig_(), cont = contarCategoriasPessoais_(), pular = {};
  (dados.pular || []).forEach(function (k) { pular[k] = 1; });
  var listaTri = categoriasPessoais_(cfg), listaThu = (cfg.categoriasThuany && cfg.categoriasThuany.length) ? cfg.categoriasThuany : CATS_THUANY_PADRAO;
  var previa = [];
  Object.keys(UNIF_TRINDADE).forEach(function (de) {
    if (listaTri.indexOf(de) < 0 && !cont.trindade[de]) return;
    previa.push({ quem: 'trindade', de: de, para: UNIF_TRINDADE[de], linhas: cont.trindade[de] || 0 });
  });
  Object.keys(UNIF_THUANY).forEach(function (de) {
    if (listaThu.indexOf(de) < 0 && !cont.thuany[de]) return;
    previa.push({ quem: 'thuany', de: de, para: UNIF_THUANY[de], linhas: cont.thuany[de] || 0 });
  });
  if (dados.simular) return { previa: previa, jaFeito: cfg.categoriasUnificadas || null };

  var mapaTri = {}, mapaThu = {};
  previa.forEach(function (p) { if (pular[p.quem + '|' + p.de]) return; (p.quem === 'trindade' ? mapaTri : mapaThu)[p.de] = p.para; });
  var nTri = trocarColuna_(abaPessoal_(false), 6, mapaTri), nThu = trocarColuna_(abaCatThuany_(false), 4, mapaThu);
  // listas: a lista nova + o que você criou e não está no mapa (fica como está) + o que você mandou pular
  var junta = function (antiga, nova, mapa) {
    var out = nova.slice();
    antiga.forEach(function (c) { var alvo = mapa[c] || c; if (out.indexOf(alvo) < 0 && !(c in mapa && out.indexOf(mapa[c]) >= 0)) out.push(alvo); });
    return out;
  };
  var novo = {
    categoriasPessoais: junta(listaTri, LISTA_TRINDADE_UNIF, mapaTri),
    categoriasThuany: junta(listaThu, LISTA_THUANY_UNIF, mapaThu),
    palavrasPessoais: (cfg.palavrasPessoais || []).map(function (p) { return mapaTri[p.categoria] ? { palavra: p.palavra, categoria: mapaTri[p.categoria] } : p; }),
    palavrasThuany: (cfg.palavrasThuany || []).map(function (p) { return Array.isArray(p) ? (mapaThu[p[1]] ? [p[0], mapaThu[p[1]]] : p) : (mapaThu[p.categoria] ? { palavra: p.palavra, categoria: mapaThu[p.categoria] } : p); }),
    categoriasUnificadas: new Date().toISOString()
  };
  var c = salvarConfig_(novo, email);
  invalidarCache_();
  return { trocadosTrindade: nTri, trocadosThuany: nThu, config: c };
}

/** Troca nomes numa coluna inteira de uma aba (só as células exatamente iguais a uma chave do mapa). */
function trocarColuna_(sh, col, mapa, linhas) {
  if (!sh || sh.getLastRow() < 2 || !Object.keys(mapa).length) return 0;
  var rg = sh.getRange(2, col, sh.getLastRow() - 1, 1), v = rg.getValues(), n = 0, so = null;
  if (linhas) { so = {}; linhas.forEach(function (l) { so[Number(l)] = 1; }); }
  v.forEach(function (l, i) { var c = String(l[0]).trim(); if (mapa[c] && (!so || so[i + 2])) { l[0] = mapa[c]; n++; } });
  if (n) rg.setValues(v);
  return n;
}

/**
 * Renomear uma categoria pessoal com prévia.
 * dados = { quem: 'trindade'|'thuany', de, para, simular } → simular devolve as linhas que usam "de";
 * para aplicar, dados.linhas = números das linhas marcadas (as desmarcadas ficam com o nome antigo).
 */
function renomearPessoalComPrevia_(dados, email) {
  var quem = dados.quem === 'thuany' ? 'thuany' : 'trindade', de = String(dados.de || '').trim(), para = String(dados.para || '').trim();
  if (!de || !para) throw erro_('DADOS', 'Informe o nome atual e o novo.');
  var cfg = lerConfig_(), sh = quem === 'trindade' ? abaPessoal_(false) : abaCatThuany_(false), col = quem === 'trindade' ? 6 : 4;
  var linhas = [];
  if (sh && sh.getLastRow() > 1) {
    var v = sh.getRange(2, 1, sh.getLastRow() - 1, Math.max(col, 4)).getValues();
    v.forEach(function (l, i) {
      if (String(l[col - 1]).trim() !== de) return;
      linhas.push(quem === 'trindade' ? { linha: i + 2, data: l[0] instanceof Date ? Utilities.formatDate(l[0], 'America/Sao_Paulo', 'dd/MM/yyyy') : String(l[0]), descricao: String(l[2]), valor: Number(l[3]) || 0 }
        : { linha: i + 2, data: '', descricao: String(l[2]), valor: null, aba: String(l[0]) });
    });
  }
  if (dados.simular) return { linhas: linhas };
  var mapa = {}; mapa[de] = para;
  var n = trocarColuna_(sh, col, mapa, dados.linhas || linhas.map(function (l) { return l.linha; }));
  var novo = {};
  if (quem === 'trindade') {
    var l1 = categoriasPessoais_(cfg).slice(), p1 = l1.indexOf(de);
    if (p1 >= 0) { if (l1.indexOf(para) >= 0) l1.splice(p1, 1); else l1[p1] = para; } else if (l1.indexOf(para) < 0) l1.push(para);
    novo.categoriasPessoais = l1;
    novo.palavrasPessoais = (cfg.palavrasPessoais || []).map(function (p) { return p.categoria === de ? { palavra: p.palavra, categoria: para } : p; });
  } else {
    var l2 = ((cfg.categoriasThuany && cfg.categoriasThuany.length) ? cfg.categoriasThuany : CATS_THUANY_PADRAO).slice(), p2 = l2.indexOf(de);
    if (p2 >= 0) { if (l2.indexOf(para) >= 0) l2.splice(p2, 1); else l2[p2] = para; } else if (l2.indexOf(para) < 0) l2.push(para);
    novo.categoriasThuany = l2;
  }
  // as que você desmarcou continuam com o nome antigo: ele volta para a lista para não ficar órfão
  if (dados.linhas && dados.linhas.length < linhas.length) {
    var k = quem === 'trindade' ? 'categoriasPessoais' : 'categoriasThuany';
    if (novo[k].indexOf(de) < 0) novo[k].push(de);
  }
  var c = salvarConfig_(novo, email);
  invalidarCache_();
  return { trocados: n, config: c };
}
/**
 * Anual.gs — visão do ano (chave Mês | Ano no topo do painel).
 *
 * O servidor monta as tabelas por ano e mês; o app faz as contas de cada quadro (comparar com um ano ou com todos,
 * mesmo período ou ano inteiro, corrigir pela inflação), sem precisar voltar ao servidor a cada troca.
 *
 * Família = ANO (XP) com categoria da família + linhas "família" da planilha da Thuany. Fora: PAGAMENTO CARTÃO,
 * PESSOAL e PESSOAL THUANY. Categoria antiga vira a atual (de→para), para os anos se compararem.
 * Pessoal do Trindade: aba Pessoal Trindade só existe a partir de 2026; antes, só o total "PESSOAL" da ANO.
 * IPCA (Banco Central, série 433): buscado uma vez e guardado na aba oculta App_IPCA; só busca os meses que faltam.
 */

var ABA_IPCA = 'App_IPCA';
/** nomes antigos -> atuais (os que não estão aqui e começam igual a uma categoria atual com "/" também são ligados) */
var DE_PARA_CATS = { 'SOPHIE - VESTUÁRIO': 'SOPHIE - VESTUÁRIO/BRINQ.', 'PRESENTES': 'PRESENTES/DOAÇÕES' };

/** Nome atual da categoria quando a planilha ainda traz o nome antigo (PRESENTES -> PRESENTES/DOAÇÕES); os outros voltam como vieram. */
function catCanonica_(c) {
  var t = String(c == null ? '' : c).trim(), n = norm_(t);
  return DE_PARA_CATS[n] || t;
}
function catAtualFamilia_(c, fam) {
  var n = norm_(c); if (!n) return null;
  if (fam[n]) return fam[n];
  if (DE_PARA_CATS[n] && fam[norm_(DE_PARA_CATS[n])]) return fam[norm_(DE_PARA_CATS[n])];
  var ks = Object.keys(fam);
  for (var i = 0; i < ks.length; i++) if (ks[i].indexOf(n + '/') === 0 || ks[i].indexOf(n + ' /') === 0) return fam[ks[i]];
  return null;
}
function lojaDe_(s) { return semParcelaNoNome_(String(s || '').replace(/\s*\d{1,2}\s*x\s*\([^)]*\)\s*$/i, '')).trim() || String(s || ''); }
function soma_(o, k, v) { o[k] = r2_((o[k] || 0) + v); }
function mat_(o, a, b) { o[a] = o[a] || {}; o[a][b] = o[a][b] || {}; return o[a][b]; }

/** dados = { ano }. Guardado na memória como o painel (toda gravação do app ou mudança nos Ajustes recalcula). */
function anual_(dados) {
  var chave = null, cfg0 = lerConfig_();
  try { chave = 'anual:' + idsPlanilhas_() + ':' + Number(dados.ano) + ':' + versaoCache_() + ':' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify(cfg0))).slice(0, 12);
    var g = lerCacheGrande_(chave); if (g) { g.daMemoria = true; return g; } } catch (e) { chave = null; }
  var out = calcularAnual_(dados);
  if (chave) gravarCacheGrande_(chave, out);
  return out;
}
function calcularAnual_(dados) {
  var t0 = Date.now(), Y = Number(dados.ano), anos = [Y - 2, Y - 1, Y];
  var cfg = lerConfig_(), r = obterRegistros_(anos), reg = r.reg;
  var fam = {}; (r.familia || []).forEach(function (c) { if (!/^PAGAMENTO CART|^PESSOAL/.test(norm_(c))) fam[norm_(c)] = c; });
  var EV = reg.eventos || {};
  var out = { ano: Y, anos: anos, categorias: Object.keys(fam).map(function (k) { return fam[k]; }),
    fam: {}, fonte: {}, lojas: {}, pessoal: { Trindade: {}, Thuany: {} }, trindadeXP: {}, eventos: {}, fixos: {}, guardado: {}, repasses: {}, cobertura: {}, proximo: {} };
  var tem = {};
  var addFam = function (k, cat, valor, loja, fonte) {
    var d = deChave_(k); if (anos.indexOf(d.ano) < 0) return;
    soma_(mat_(out.fam, d.ano, d.mes), cat, valor);
    soma_(mat_(out.fonte, d.ano, d.mes), fonte, valor);
    var L = out.lojas[d.ano] = out.lojas[d.ano] || {}, l = L[loja] = L[loja] || { t: 0, c: cat, m: {} };
    l.t = r2_(l.t + valor); soma_(l.m, d.mes, valor);
    // mês "com dados" = mês com fatura na ANO (a planilha da Thuany já traz parcelas futuras nas colunas seguintes)
    if (fonte === 'XP') { tem[d.ano] = tem[d.ano] || {}; tem[d.ano][d.mes] = 1; }
  };
  // ANO (XP, manuais, fixos)
  var fixos = (cfg.fixosCasa || []).map(function (f) { return f.nome; }).concat(['Luz']);
  var nFix = {}; fixos.forEach(function (n) { nFix[norm_(n)] = n; });
  var ctXP = {}; try { ctXP = lerCatThuany_() || {}; } catch (e) { }
  reg.xp.forEach(function (x) {
    var d = deChave_(x.k), cn = norm_(x.categoria);
    if (cn === 'PESSOAL' || cn === 'PESSOAL THUANY') {
      var gP = ctXP[nomesDoAno_(d.ano).abaANO + '|' + x.linha], catP = gP && gP.categoria && norm_(gP.desc) === norm_(x.nome || x.estab) ? gP.categoria : 'Sem categoria · Cartão XP';   // categoria pessoal escolhida no app
      soma_(mat_(cn === 'PESSOAL' ? out.trindadeXP : out.pessoal.Thuany, d.ano, d.mes), catP, x.valor); return;
    }
    var cat = catAtualFamilia_(x.categoria, fam); if (!cat || !x.valor) return;   // estorno (negativo) abate, como no painel do mês
    var nome = x.nome || x.estab, e = EV['XP|' + d.ano + '|' + x.linha];
    addFam(x.k, cat, x.valor, lojaDe_(nome), 'XP');
    var fx = nFix[norm_(nome)] || nFix[norm_(x.estab)];
    if (fx && anos.indexOf(d.ano) >= 0) soma_(mat_(out.fixos, fx, d.ano), d.mes, x.valor);
    if (e && e.evento && anos.indexOf(d.ano) >= 0) soma_(mat_(out.eventos, d.ano, e.evento), d.mes, x.valor);
  });
  // planilha da Thuany
  var salvos = lerCatThuany_(), catsThu = cfg.categoriasThuany || CATS_THUANY_PADRAO;
  var palavras = (cfg.palavrasThuany || []).map(function (p) { return [p.palavra, p.categoria]; }).concat(PALAVRAS_THUANY_PADRAO);
  reg.thuany.forEach(function (t) {
    Object.keys(t.valores).forEach(function (kk) {
      var k = +kk, v = t.valores[kk], d = deChave_(k); if (!v) return;
      if (t.pessoa === 'Trindade') {
        if (d.ano > Y) { if (d.ano === Y + 1 && t.ano === Y) soma_(out.proximo, d.mes, v); return; }   // Thuany: colunas JAN/FEV do ano seguinte na tabela deste ano
        var cat = catAtualFamilia_(t.categoria, fam) || 'SEM CATEGORIA';
        addFam(k, cat, v, lojaDe_(t.descricao), 'SAN');
        var e = EV['THUANY|' + t.ano + '|' + t.linha];
        if (e && e.evento && anos.indexOf(d.ano) >= 0) soma_(mat_(out.eventos, d.ano, e.evento), d.mes, v);
      } else if (t.pessoa === 'Meu' && anos.indexOf(d.ano) >= 0) {
        var aba = nomesDoAno_(t.ano).abaThuany, s = salvos[aba + '|' + t.linha], c;
        if (s && norm_(s.desc) === norm_(t.descricao)) c = s.categoria;
        else { var g = sugerirCatThuany_(t.descricao, palavras); c = g && catsThu.indexOf(g) >= 0 ? g : 'Sem categoria'; }
        soma_(mat_(out.pessoal.Thuany, d.ano, d.mes), c, v);   // categoria completa ("Pai · Sub"): o app abre as subcategorias
      } else if (t.pessoa === SO_TRINDADE && anos.indexOf(d.ano) >= 0) soma_(mat_(out.trindadeXP, d.ano, d.mes), 'Sem categoria · Pago pela Thuany', v);
    });
  });
  // pessoal do Trindade (aba Pessoal Trindade)
  (reg.pessoal || []).forEach(function (p) {
    var d = deChave_(p.k); if (anos.indexOf(d.ano) < 0) return;
    soma_(mat_(out.pessoal.Trindade, d.ano, d.mes), p.categoria || 'Sem categoria', p.valor);
    if (p.evento) soma_(mat_(out.eventos, d.ano, p.evento), d.mes, p.valor);
  });
  // parcelas que continuam no ano seguinte (XP: pela última parcela vista de cada compra)
  var series = {};
  reg.xp.forEach(function (x) {
    var pc = lerParcela_(x.parcela), cat = catAtualFamilia_(x.categoria, fam); if (!pc || !cat) return;
    // a mesma compra em meses diferentes: data da compra + loja + nº de parcelas (o nome explicativo traz "(3 de 12)" e o valor varia centavos)
    var ch = chaveCompraParcelada_(x);
    var s = series[ch]; if (!s || x.k > s.k || (x.k === s.k && pc.atual > s.atual)) series[ch] = { k: x.k, atual: pc.atual, total: pc.total, valor: x.valor, nome: String(x.nome || x.estab).replace(/\s*\(\d+ de \d+\)\s*$/, '') };
  });
  out.parcelas = [];
  Object.keys(series).forEach(function (ch) {
    var s = series[ch], resta = s.total - s.atual, noProx = 0;
    for (var i = 1; i <= resta; i++) { var k = somarMesChave_(s.k, i), d = deChave_(k); if (d.ano === Y + 1) { soma_(out.proximo, d.mes, s.valor); noProx++; } }
    if (noProx) out.parcelas.push({ nome: s.nome, valor: s.valor, meses: noProx, total: r2_(s.valor * noProx), ate: deChave_(somarMesChave_(s.k, resta)) });
  });
  out.parcelas.sort(function (a, b) { return b.total - a.total; });
  out.parcelas = out.parcelas.slice(0, 15);
  // guardado e repasses (Ajustes)
  var desde = String(cfg.guardadoDesde || '2026-12').split('-'), kd = chaveMes_(+desde[0], +desde[1]), invs = cfg.investimentos || {};
  anos.forEach(function (a) {
    for (var m = 1; m <= 12; m++) {
      var ch = a + '-' + (m < 10 ? '0' : '') + m, k = chaveMes_(a, m);
      if (k >= kd && tem[a] && tem[a][m]) mat_(out.guardado, a, 'm')[m] = invs[ch] != null ? Number(invs[ch]) : (cfg.investimentoPadrao || 0);
      var rp = (cfg.repasses || {})[ch]; if (rp && rp.valor != null) mat_(out.repasses, a, 'm')[m] = Number(rp.valor) * (/^\s*Trindade/i.test(rp.sentido || '') ? -1 : 1);   // + Thuany → Trindade; − Trindade → Thuany
    }
  });
  // cobertura: meses com dados de cada ano (2024 começa em maio)
  anos.forEach(function (a) { out.cobertura[a] = Object.keys(tem[a] || {}).map(Number).sort(function (x, y) { return x - y; }); });
  // lojas: só as 400 maiores de cada ano (o resto entra no total, mas não no "onde mais gastou")
  anos.forEach(function (a) {
    var L = out.lojas[a] || {}, ks = Object.keys(L).sort(function (x, y) { return L[y].t - L[x].t; });
    var curto = {}; ks.slice(0, 400).forEach(function (k) { curto[k] = L[k]; }); out.lojas[a] = curto;
  });
  try { out.ipca = ipcaGuardado_(anos[0]); } catch (e) { out.ipca = {}; out.ipcaErro = String(e.message || e); }
  // grupo de cada categoria da família (o mesmo do painel do mês: Supermercado, Sair pra comer, Sophie, Carro…)
  out.grupos = {}; Object.keys(fam).forEach(function (k) { var g = grupoDe_(fam[k], cfg.grupos); out.grupos[fam[k]] = { grupo: g.grupo, sub: g.sub }; });
  out.grupos['SEM CATEGORIA'] = { grupo: 'Sem categoria', sub: 'Sem categoria' };
  out.tempo = Date.now() - t0;
  return out;
}

/** {'2025-01': 0.16, ...}. Lê da aba App_IPCA; busca no Banco Central só os meses que faltam (no máximo uma vez por dia). */
function ipcaGuardado_(anoIni) {
  var ss = planilhaOrcamento_(), sh = ss.getSheetByName(ABA_IPCA), out = {};
  if (!sh) { sh = ss.insertSheet(ABA_IPCA); sh.getRange(1, 1, 1, 2).setValues([['Mês', 'IPCA % no mês (BCB série 433)']]); sh.setFrozenRows(1); sh.hideSheet(); }
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 2).getDisplayValues().forEach(function (l) { if (l[0]) out[String(l[0])] = Number(String(l[1]).replace(',', '.')); });
  var hoje = new Date(), ultimoEsperado = somarMesChave_(chaveMes_(hoje.getFullYear(), hoje.getMonth() + 1), -1);   // o IPCA de um mês sai no mês seguinte
  var chaveEsp = deChave_(ultimoEsperado), esp = chaveEsp.ano + '-' + (chaveEsp.mes < 10 ? '0' : '') + chaveEsp.mes;
  var c = CacheService.getScriptCache(), jaTentou = c.get('ipcaTentou');
  if (!out[esp] && !jaTentou) {
    c.put('ipcaTentou', '1', 21600);
    var ks = Object.keys(out).sort(), ini = ks.length ? ks[ks.length - 1].split('-') : [String(anoIni), '01'];
    var di = '01/' + ini[1] + '/' + ini[0];
    var url = 'https://api.bcb.gov.br/dados/serie/bcdata.sgs.433/dados?formato=json&dataInicial=' + di;
    var resp = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    if (resp.getResponseCode() === 200) {
      var novos = [];
      JSON.parse(resp.getContentText()).forEach(function (x) {
        var p = String(x.data).split('/'), ch = p[2] + '-' + p[1];
        if (out[ch] == null) { out[ch] = Number(x.valor); novos.push([ch, Number(x.valor)]); }
      });
      if (novos.length) { sh.getRange(sh.getLastRow() + 1, 1, novos.length, 2).setNumberFormat('@').setValues(novos.map(function (n) { return [n[0], String(n[1])]; })); }
    }
  }
  return out;
}
/**
 * Conferencias.gs — alertas de fatura repetida, de parcelas e de estornos (XP).
 *
 * Uma compra parcelada é reconhecida pela data da compra + loja + número total de parcelas (o valor varia centavos
 * entre a 1ª e as outras). Em cada mês de fatura deve aparecer a parcela seguinte: 1, 2, 3…
 *  - repetida: o mesmo número em dois meses (ex.: "3 de 12" em abril e em maio);
 *  - faltando: um mês sem a parcela esperada (ex.: pulou da 1 para a 3);
 *  - fora de ordem: o número não bate com o mês;
 *  - parou: sumiu antes da última, sem estorno lançado (compra cancelada? procure o estorno na fatura);
 *  - duas compras: mesma loja, valor e nº de parcelas, mas compradas em datas diferentes (pode ser certo; vale conferir).
 * Fatura repetida: a maioria das compras do arquivo já está lançada em OUTRO mês (foi o que aconteceu em abril/2026).
 */

function normEst_(s) { return norm_(s || '').replace(/\s+/g, ' '); }
function chaveCompraParcelada_(x) {
  var p = lerParcela_(x.parcela); if (!p) return null;
  // o Nubank muda a data a cada parcela: vale a loja, o total, o valor e o mês em que a compra começou
  if (norm_(x.portador) === 'NUBANK' && x.k) return 'NU|' + normEst_(x.estab || x.estabelecimento) + '|' + p.total + '|' + Math.round(x.valor) + '|' + somarMesChave_(x.k, 1 - p.atual);
  return String(x.data || '') + '|' + normEst_(x.estab || x.estabelecimento) + '|' + p.total;
}
function mesTxt_(k) { var d = deChave_(k); return MESES_ABREV[d.mes - 1].toLowerCase() + '/' + String(d.ano).slice(2); }

/** Séries de parcelas a partir das linhas da ANO (reg.xp). */
function seriesParceladas_(xp) {
  var s = {};
  xp.forEach(function (x) {
    var ch = chaveCompraParcelada_(x); if (!ch || !(x.valor > 0)) return;
    var p = lerParcela_(x.parcela);
    (s[ch] = s[ch] || { chave: ch, estab: x.estab, nome: String(x.nome || x.estab).replace(/\s*\(\d+ de \d+\)\s*$/, ''), total: p.total, valor: x.valor, data: x.data, itens: [] }).itens.push({ k: x.k, atual: p.atual, linha: x.linha, valor: x.valor });
  });
  Object.keys(s).forEach(function (ch) { s[ch].itens.sort(function (a, b) { return a.k - b.k || a.atual - b.atual; }); });
  return s;
}

/** Último mês com fatura de cartão na ANO: só linhas com portador (as contas fixas do mês seguinte não contam como fatura). */
function kMaxCartao_(xp) { return (xp || []).reduce(function (m, x) { return x.portador ? Math.max(m, x.k) : m; }, 0); }

/** Problemas de cada série. kMax = último mês com fatura na ANO (para saber se a série "parou"). */
function problemasDaSerie_(se, kMax) {
  var out = [], it = se.itens, base = it[0], vistos = {};
  it.forEach(function (e) {
    if (vistos[e.atual] != null) out.push({ tipo: 'repetida', k: e.k, texto: 'parcela ' + e.atual + ' de ' + se.total + ' em ' + mesTxt_(vistos[e.atual]) + ' e de novo em ' + mesTxt_(e.k) });
    else vistos[e.atual] = e.k;
  });
  var esperado = function (k) { return base.atual + mesesEntre_(base.k, k); };
  var temMes = {}; it.forEach(function (e) { temMes[e.k] = true; });
  for (var k = base.k; k <= it[it.length - 1].k; k = somarMesChave_(k, 1)) {
    var exp = esperado(k);
    if (!temMes[k] && exp <= se.total) out.push({ tipo: 'faltando', k: k, texto: 'falta a parcela ' + exp + ' de ' + se.total + ' em ' + mesTxt_(k) });
  }
  var temRepetida = out.some(function (o) { return o.tipo === 'repetida'; });
  it.forEach(function (e, i) {
    var exp = esperado(e.k);
    // duas parcelas na mesma fatura (o banco adiantou uma): não é erro
    var adiantada = it.some(function (o, j) { return j !== i && o.k === e.k && Math.abs(o.atual - e.atual) === 1; });
    if (e.atual !== exp && !temRepetida && !adiantada)
      out.push({ tipo: 'ordem', k: e.k, texto: 'em ' + mesTxt_(e.k) + ' veio ' + e.atual + ' de ' + se.total + ' (esperado ' + exp + ')' });
  });
  var ult = it[it.length - 1], prox = somarMesChave_(ult.k, 1);
  if (ult.atual < se.total && prox <= kMax) out.push({ tipo: 'parou', k: prox, texto: 'parou na ' + ult.atual + ' de ' + se.total + ' (' + mesTxt_(ult.k) + '): cancelada? procure o estorno na fatura' });
  return out;
}
function mesesEntre_(k1, k2) { var a = deChave_(k1), b = deChave_(k2); return (b.ano - a.ano) * 12 + (b.mes - a.mes); }

/** Ajustes > Manutenção > Conferir parcelas e faturas. dados = { ano } (olha o ano e o anterior). */
function conferirParcelas_(dados) {
  var ano = Number(dados.ano) || new Date().getFullYear(), r = obterRegistros_([ano - 2, ano - 1, ano]).reg;
  var xp = r.xp, kMax = kMaxCartao_(xp), kIni = chaveMes_(ano - 1, 1);
  var series = seriesParceladas_(xp), alertas = [];
  Object.keys(series).forEach(function (ch) {
    var se = series[ch]; if (se.itens[se.itens.length - 1].k < kIni) return;
    problemasDaSerie_(se, kMax).forEach(function (p) { alertas.push({ tipo: p.tipo, k: p.k, texto: p.texto, nome: se.nome, estab: se.estab, valor: se.valor, total: se.total, data: se.data }); });
  });
  // duas compras parceladas iguais (mesma loja, valor e nº de parcelas) em datas diferentes, com períodos que se cruzam
  var porLoja = {};
  Object.keys(series).forEach(function (ch) { var se = series[ch]; var g = norm_(se.estab) + '|' + se.total + '|' + Math.round(se.valor); (porLoja[g] = porLoja[g] || []).push(se); });
  Object.keys(porLoja).forEach(function (g) {
    var l = porLoja[g]; if (l.length < 2) return;
    for (var i = 1; i < l.length; i++) {
      var a = l[i - 1], b = l[i], fimA = a.itens[a.itens.length - 1].k, iniB = b.itens[0].k;
      if (b.itens[b.itens.length - 1].k < kIni) continue;
      if (iniB <= somarMesChave_(fimA, a.total)) alertas.push({ tipo: 'duas', k: iniB, nome: b.nome, estab: b.estab, valor: b.valor, total: b.total,
        texto: 'duas compras de ' + numeroBRL_(b.valor) + ' × ' + b.total + ' (' + a.data + ' e ' + b.data + '): é isso mesmo?' });
    }
  });
  // faturas repetidas já lançadas: meses cuja maioria das compras é igual à de outro mês
  var porMes = {};
  xp.forEach(function (x) { if (x.valor > 0 && x.data && x.portador) (porMes[x.k] = porMes[x.k] || []).push(x.data + '|' + normEst_(x.estab) + '|' + x.valor.toFixed(2) + '|' + parcelaANO_(x.parcela)); });
  var ks = Object.keys(porMes).map(Number).sort();
  ks.forEach(function (k1, i) {
    ks.slice(i + 1).forEach(function (k2) {
      var c = {}, iguais = 0; porMes[k2].forEach(function (s) { c[s] = (c[s] || 0) + 1; });
      porMes[k1].forEach(function (s) { if (c[s] > 0) { c[s]--; iguais++; } });
      if (k1 >= kIni || k2 >= kIni) if (iguais >= 5 && iguais >= 0.5 * Math.min(porMes[k1].length, porMes[k2].length))
        alertas.push({ tipo: 'fatura', k: k1, texto: iguais + ' compras iguais em ' + mesTxt_(k1) + ' e ' + mesTxt_(k2) + ': a mesma fatura foi lançada nos dois meses?', nome: 'Fatura XP' });
    });
  });
  var ordem = { fatura: 0, repetida: 1, duas: 2, faltando: 3, ordem: 4, parou: 5 };
  alertas.sort(function (a, b) { return ordem[a.tipo] - ordem[b.tipo] || b.k - a.k; });
  return { alertas: alertas, kMax: kMax };
}
function numeroBRL_(v) { return 'R$ ' + Number(v).toFixed(2).replace('.', ','); }

/** Fatura do arquivo: quantas compras já estão lançadas em OUTRO mês da ANO (a mesma fatura lançada duas vezes). */
function faturaRepetida_(itens, ano, mes, xp) {
  var K = chaveMes_(ano, mes), porMes = {};
  var ch = function (data, estab, valor, parcela) { return data + '|' + normEst_(estab) + '|' + Number(valor).toFixed(2) + '|' + parcelaANO_(parcela); };
  xp.forEach(function (x) {
    if (x.k === K || !(x.valor > 0) || !x.data) return;
    var m = porMes[x.k] = porMes[x.k] || {}, c = ch(x.data, x.estab, x.valor, x.parcela); m[c] = (m[c] || 0) + 1;
  });
  var compras = itens.filter(function (i) { return i.valor > 0; }), melhor = null;
  Object.keys(porMes).forEach(function (k) {
    var c = Object.assign({}, porMes[k]), n = 0;
    compras.forEach(function (i) { var s = ch(i.data, i.estabelecimento || i.descricao, i.valor, i.parcela); if (c[s] > 0) { c[s]--; n++; } });
    if (!melhor || n > melhor.iguais) melhor = { k: +k, iguais: n };
  });
  if (!melhor || melhor.iguais < 5 || melhor.iguais < 0.5 * compras.length) return null;
  return { mes: mesTxt_(melhor.k), iguais: melhor.iguais, total: compras.length };
}

/** Na revisão: parcela que já foi lançada, ou cuja anterior falta. */
function marcarParcelasNaRevisao_(itensXP, ano, mes, xp) {
  var K = chaveMes_(ano, mes), series = seriesParceladas_(xp.filter(function (x) { return x.k !== K; }));
  itensXP.forEach(function (it) {
    var p = lerParcela_(it.parcela); if (!p) return;
    var se = series[chaveCompraParcelada_({ data: it.data, estab: it.estabelecimento, parcela: it.parcela })];
    if (!se) { if (p.atual > 1) it.alertaParcela = { tipo: 'sem-anteriores', texto: 'é a ' + p.atual + 'ª parcela, mas as anteriores não estão na planilha' }; return; }
    var mesma = se.itens.filter(function (e) { return e.atual === p.atual; })[0];
    if (mesma) { it.alertaParcela = { tipo: 'repetida', texto: 'a parcela ' + p.atual + ' de ' + p.total + ' já foi lançada em ' + mesTxt_(mesma.k) }; return; }
    var ant = se.itens.filter(function (e) { return e.atual === p.atual - 1; })[0];
    if (p.atual > 1 && !ant) it.alertaParcela = { tipo: 'faltando', texto: 'a parcela ' + (p.atual - 1) + ' de ' + p.total + ' não está na planilha' };
  });
}

/** Estorno do arquivo: liga à compra original (mesma loja) e usa a categoria dela. */
function ligarEstorno_(it, xp, dic) {
  var n = normEst_(it.estabelecimento), cands = xp.filter(function (x) { return x.valor > 0 && normEst_(x.estab) === n; });
  var alvo = cands.filter(function (x) { return Math.abs(x.valor - Math.abs(it.valor)) < 0.05; })[0] || cands[cands.length - 1];
  if (alvo) { it.estornoDe = { mes: mesTxt_(alvo.k), valor: alvo.valor, parcela: alvo.parcela, nome: alvo.nome || alvo.estab }; if (!it.categoria && alvo.categoria) { it.categoria = alvo.categoria; it.nome = it.nome || alvo.nome; it.sugestaoDe = 'mesma categoria da compra'; } }
  return it;
}

/** Painel do mês: alertas de parcelas que tocam o mês K (repetida, faltando, fora de ordem ou que pararam neste mês). */
function alertasParcelasDoMes_(xp, K) {
  var kMax = kMaxCartao_(xp), series = seriesParceladas_(xp), out = [];
  Object.keys(series).forEach(function (ch) {
    var se = series[ch]; if (se.itens[0].k > K || somarMesChave_(se.itens[se.itens.length - 1].k, 1) < K) return;
    problemasDaSerie_(se, kMax).forEach(function (p) { if (p.k === K) out.push({ tipo: p.tipo, nome: se.nome, texto: p.texto, valor: se.valor }); });
  });
  return out;
}

/**
 * Fora do radar: lançamentos que o app não consegue contar direito, em todos os meses lançados.
 * Selos (um lançamento pode ter vários): sem categoria, sem pessoa, categoria fora da lista, fora do rateio, fora do total do painel.
 * reg = obterRegistros_().reg; familia = categorias da família; pessoais = categorias pessoais do Trindade.
 * Volta [{ ano, mes, id, destino, linha, anoAba, descricao, valor, selos:[...] }] do mais novo para o mais antigo.
 */
/** Selos de aviso de uma linha da XP (ANO). null = não é gasto (pagamento da fatura); [] = tudo certo. */
function selosXP_(categoria, estab, fam) {
  var c = norm_(categoria);
  if (c === 'PAGAMENTO CARTÃO' || c === 'PAGAMENTO CARTAO' || /^PAGAMENTO/.test(norm_(estab))) return null;
  if (c === 'PESSOAL' || c === 'PESSOAL THUANY') return [];
  if (!c) return ['sem categoria', 'fora do rateio', 'fora do total do painel'];
  if (!fam[c]) return ['categoria fora da lista', 'fora do rateio', 'fora do total do painel'];
  return [];
}
/** Selos de uma linha da planilha da Thuany. pessoa = o valor da coluna "pessoa" (Trindade = família). */
function selosThuany_(pessoa, categoria, fam) {
  var p = String(pessoa || '').trim(), c = norm_(categoria);
  if (!p) return ['sem pessoa', 'fora do rateio', 'fora do total do painel'];
  if (p === 'Trindade') {   // família na planilha da Thuany
    if (!c) return ['sem categoria'];
    if (!fam[c]) return ['categoria fora da lista'];
    return [];
  }
  if (['Meu', 'Mãe', 'Só Trindade'].indexOf(p) < 0) return ['pessoa fora da lista', 'fora do rateio', 'fora do total do painel'];
  return [];
}
/** Selos de uma linha da aba Pessoal Trindade. */
function selosPessoal_(categoria, pes, pessoais) {
  var c = norm_(categoria);
  if (!c) return ['sem categoria'];
  if (pessoais && pessoais.length && !pes[c]) return ['categoria fora da lista'];
  return [];
}
function mapaCats_(lista) { var m = {}; (lista || []).forEach(function (c) { m[norm_(c)] = 1; }); return m; }

/** Nome da loja sem o sufixo de parcela ("Via Mia 3x(set-nov)", "Loja (2 de 5)"), para juntar no radar as compras da mesma loja. */
function lojaDoRadar_(desc) {
  var t = String(desc || '').replace(/\s*\(\s*\d+\s*de\s*\d+\s*\)\s*$/i, '').replace(/\s*\d+\s*x\s*\([^)]*\)\s*$/i, '').replace(/\s+\d+\s*x\s*$/i, '');
  return norm_(t);
}
/** A categoria pessoal guardada (App_CatThuany) vale quando a linha ainda é a mesma compra (mesmo nome). */
function catPessoalGuardada_(ct, aba, linha, nome) {
  var s = ct && ct[aba + '|' + linha];
  return !!(s && s.categoria && norm_(s.desc) === norm_(nome));
}

/**
 * Fora do radar: toda compra precisa de categoria. Volta [{ ano, mes, id, destino, linha, anoAba, descricao, original, valor, categoria, pessoa,
 *   selos, gravidade, lista, grupo, parcela }] do mais novo para o mais antigo (mês da compra).
 *  - gravidade 'grave': deixa o repasse ou o total da família errado (família sem categoria / fora da lista, sem "de quem é").
 *  - gravidade 'estat': só a estatística fica furada (compra pessoal sem categoria).
 *  - lista: qual lista de categorias serve para escolher ('familia' | 'trindade' | 'thuany').
 * reg = obterRegistros_().reg; familia = categorias da família; pessoais = categorias pessoais do Trindade; ct = lerCatThuany_().
 */
function radarDe_(reg, familia, pessoais, ct) {
  ct = ct || {};
  var fam = mapaCats_(familia), pes = mapaCats_(pessoais);
  var out = [], de = function (k) { return { ano: Math.floor(k / 100), mes: k % 100 }; };
  var vistos = {};   // compra parcelada na XP: a categoria vale para todas as parcelas (mesma chave); aparece uma vez, no mês da compra
  var xps = (reg.xp || []).slice().sort(function (a, b) { return a.k - b.k; });
  xps.forEach(function (x) {
    var c = norm_(x.categoria), d = de(x.k), selos, grav = 'grave', lista = 'familia', pessoa = 'Família';
    var aba = nomesDoAno_(d.ano).abaANO;
    if (c === 'PESSOAL' || c === 'PESSOAL THUANY') {
      pessoa = c === 'PESSOAL' ? 'Trindade' : 'Thuany'; lista = pessoa === 'Trindade' ? 'trindade' : 'thuany'; grav = 'estat';
      if (catPessoalGuardada_(ct, aba, x.linha, x.nome || x.estab)) return;
      selos = ['sem categoria pessoal'];
    } else {
      selos = selosXP_(x.categoria, x.estab, fam); if (!selos || !selos.length) return;
    }
    var tot = (String(x.parcela || '').match(/(\d+)\s*de\s*(\d+)/) || [])[2];
    if (tot && +tot > 1) { var kk = norm_(x.estab) + '|' + Number(x.valor).toFixed(2) + '|' + tot + '|' + lista; if (vistos[kk]) return; vistos[kk] = 1; }
    out.push({ ano: d.ano, mes: d.mes, id: 'X' + x.linha, destino: 'XP', linha: x.linha, anoAba: d.ano, descricao: x.nome || x.estab, original: x.estab, valor: x.valor,
      categoria: pessoa === 'Família' ? x.categoria : '', pessoa: pessoa, selos: selos, gravidade: grav, lista: lista, parcela: x.parcela && x.parcela !== '-' ? x.parcela : '' });
  });
  (reg.thuany || []).forEach(function (t) {
    // só os meses do ano da própria aba: JAN/FEV do ano seguinte abrem na aba nova; antes dela existir, não há onde abrir
    var ks = Object.keys(t.valores || {}).map(Number).filter(function (k) { return Math.floor(k / 100) === t.ano; }).sort(function (a, b) { return a - b; }); if (!ks.length) return;
    var aba = nomesDoAno_(t.ano).abaThuany, selos = selosThuany_(t.pessoa, t.categoria, fam), grav = 'grave', lista = 'familia';
    if (!selos.length && ['Meu', 'Mãe', SO_TRINDADE].indexOf(String(t.pessoa)) >= 0) {
      lista = t.pessoa === SO_TRINDADE ? 'trindade' : 'thuany'; grav = 'estat';
      if (catPessoalGuardada_(ct, aba, t.linha, t.descricao)) return;
      selos = ['sem categoria pessoal'];
    }
    if (!selos.length) return;
    var k = ks[0], d = de(k);   // o mês da compra: o primeiro mês da linha (parcelada continua nos seguintes)
    out.push({ ano: d.ano, mes: d.mes, id: 'T' + t.linha, destino: 'THUANY', linha: t.linha, anoAba: t.ano, descricao: t.descricao, original: t.descricao, valor: t.valores[k],
      categoria: t.categoria, pessoa: String(t.pessoa || '').trim(), selos: selos, gravidade: grav, lista: lista, parcela: totalDoRotulo_(t.descricao) ? totalDoRotulo_(t.descricao) + 'x' : '' });
  });
  (reg.pessoal || []).forEach(function (r) {
    if (!r.k) return;
    var selos = selosPessoal_(r.categoria, pes, pessoais); if (!selos.length) return;
    var d = de(r.k);
    out.push({ ano: d.ano, mes: d.mes, id: 'P' + r.linha, destino: 'PESSOAL', linha: r.linha, anoAba: d.ano, descricao: r.desc, original: r.original || r.desc, valor: r.valor,
      categoria: r.categoria, pessoa: 'Trindade', selos: selos.map(function (x) { return x === 'sem categoria' ? 'sem categoria pessoal' : x; }), gravidade: 'estat', lista: 'trindade',
      parcela: r.parcela && r.parcela !== '-' ? r.parcela : '' });
  });
  out.forEach(function (i) {
    i.grupo = lojaDoRadar_(i.descricao) + '|' + i.lista + '|' + i.gravidade;
    // de quem é a compra (para as faixas de cada quadro do Painel): Família | Trindade | Thuany
    i.quem = i.destino === 'THUANY' ? ({ Meu: 'Thuany', 'Mãe': 'Thuany' }[i.pessoa] || (i.pessoa === SO_TRINDADE ? 'Trindade' : 'Família')) : i.pessoa;
  });
  out.sort(function (a, b) { return (b.ano * 100 + b.mes) - (a.ano * 100 + a.mes) || (a.gravidade === b.gravidade ? 0 : a.gravidade === 'grave' ? -1 : 1) || b.valor - a.valor; });
  return out;
}

/**
 * Lojas da XP (dicionário): junta as chaves que são a mesma loja (mesma loja sem valor/sufixo, ou o mesmo nome amigável).
 * itens = [{chave, nome, categoria}]; xp = registros da ANO (para saber a compra mais recente).
 * Volta [{ id, nome (o da compra mais recente), categoria, conflito, separadas, entradas:[{chave, nome, categoria, ultimo, qtd}] }].
 */
function lojasDe_(itens, xp) {
  var semValor = function (k) { return String(k).replace(/\s+-?\d+([.,]\d+)?$/, ''); };
  var base = function (k) { return norm_(lojaBase_(semValor(k))); };
  var ult = {}, qtd = {};
  (xp || []).forEach(function (x) { var b = norm_(x.estab); if (!ult[b] || x.k > ult[b]) ult[b] = x.k; qtd[b] = (qtd[b] || 0) + 1; });
  // grupos: união pela loja-base e pelo nome amigável
  var pai = {}, acha = function (a) { while (pai[a] !== a) { pai[a] = pai[pai[a]]; a = pai[a]; } return a; };
  var une = function (a, b) { a = acha(a); b = acha(b); if (a !== b) pai[b] = a; };
  var porBase = {}, porNome = {};
  itens.forEach(function (e, i) {
    pai[i] = i;
    var b = base(e.chave), n = norm_(e.nome);
    if (b in porBase) une(porBase[b], i); else porBase[b] = i;
    if (n && n.length >= 3) { if (n in porNome) une(porNome[n], i); else porNome[n] = i; }
  });
  var grupos = {};
  itens.forEach(function (e, i) {
    var g = acha(i), sv = norm_(semValor(e.chave));
    (grupos[g] = grupos[g] || []).push({ chave: e.chave, nome: e.nome, categoria: e.categoria, ultimo: ult[sv] || 0, qtd: qtd[sv] || 0 });
  });
  return Object.keys(grupos).map(function (g) {
    var en = grupos[g].sort(function (a, b) { return b.ultimo - a.ultimo; });
    if (en.length < 2) return null;
    var nomes = {}, cats = {}; en.forEach(function (e) { nomes[norm_(e.nome)] = 1; cats[norm_(e.categoria)] = 1; });
    var rec = en[0];
    return { id: base(rec.chave), nome: rec.nome || nomeAmigavel_(semValor(rec.chave)), categoria: rec.categoria,
      conflito: Object.keys(nomes).length > 1 || Object.keys(cats).length > 1,
      separadas: en.some(function (e) { return /·\s*(\d{2}\/\d{2}|linha \d+)/.test(e.chave); }),
      entradas: en.map(function (e) { return { chave: e.chave, nome: e.nome, categoria: e.categoria, ultimo: e.ultimo ? { ano: Math.floor(e.ultimo / 100), mes: e.ultimo % 100 } : null, qtd: e.qtd }; }) };
  }).filter(Boolean).sort(function (a, b) { return (b.conflito - a.conflito) || a.nome.localeCompare(b.nome); });
}

/**
 * Assinaturas da família: a mesma loja, sem parcela, cobrada quase todo mês com valor parecido (ou com nome de serviço
 * conhecido). Avisos: subiu de preço, várias cobranças no mês, parou? (sumiu num mês que já tem a fatura).
 * porMes = k -> [{desc, valor, parc}] (itens da família); K = mês do painel; fechado = o mês K já tem a fatura da XP.
 */
var NOMES_ASSINATURA = /NETFLIX|SPOTIFY|DISNEY|HBO|\bMAX\b|GLOBOPLAY|PRIME VIDEO|AMAZON PRIME|AMAZONPRIME|APPLE|ICLOUD|GOOGLE ONE|YOUTUBE|DEEZER|PARAMOUNT|STAR\+|CRUNCHYROLL|MELIMAIS|MELI\+|CHATGPT|OPENAI|CLAUDE|ADOBE|MICROSOFT|XBOX|PLAYSTATION|NINTENDO|KINDLE|AUDIBLE|UBER ONE|IFOOD CLUB|CLUBE/;
function assinaturasDe_(porMes, K, fixosNomes, fechado) {
  var ks = []; for (var i = 12; i >= 0; i--) { var t = Math.floor(K / 100) * 12 + (K % 100 - 1) - i; ks.push(Math.floor(t / 12) * 100 + t % 12 + 1); }
  var hist = {};   // chave -> { nome, meses: {k: [valores]} }
  ks.forEach(function (k) {
    (porMes[k] || []).forEach(function (it) {
      if (it.parc || !(it.valor > 0)) return;
      var c = chaveItem_(it.desc); if (!c || (fixosNomes || {})[c]) return;
      var h = hist[c] = hist[c] || { nome: it.desc, meses: {} };
      (h.meses[k] = h.meses[k] || []).push(it.valor); if (k === K || !h.meses[K]) h.nome = it.desc;
    });
  });
  var itens = [];
  Object.keys(hist).forEach(function (c) {
    var h = hist[c], mk = ks.filter(function (k) { return h.meses[k]; }), conhecida = NOMES_ASSINATURA.test(c);
    var ult6 = ks.slice(-7, -1).filter(function (k) { return h.meses[k]; }).length;   // nos 6 meses antes do atual
    if (mk.length < 3 || (conhecida ? ult6 < 2 : ult6 < 5)) return;
    var vals = mk.map(function (k) { return h.meses[k].reduce(function (s, v) { return s + v; }, 0); });
    var unit = mk.map(function (k) { return Math.max.apply(null, h.meses[k]); });
    var med = unit.slice().sort(function (a, b) { return a - b; })[Math.floor(unit.length / 2)];
    if (!conhecida && (med > 400 || unit.some(function (u) { return Math.abs(u - med) / med > 0.15; }))) return;   // gasto que varia não é assinatura
    var atual = h.meses[K] ? h.meses[K].reduce(function (s, v) { return s + v; }, 0) : null;
    var antes = null; for (var j = ks.length - 2; j >= 0; j--) if (h.meses[ks[j]]) { antes = Math.max.apply(null, h.meses[ks[j]]); break; }
    var avisos = [];
    if (h.meses[K] && antes && Math.max.apply(null, h.meses[K]) > antes * 1.03 + 0.5) avisos.push('subiu de preço');
    if (h.meses[K] && h.meses[K].length > 1) avisos.push('várias cobranças');
    if (!h.meses[K] && fechado && h.meses[ks[ks.length - 2]]) avisos.push('parou?');
    itens.push({ chave: c, nome: h.nome, valor: atual, anterior: antes, meses: mk.length, avisos: avisos,
      historico: ks.map(function (k) { return { ano: Math.floor(k / 100), mes: k % 100, valor: h.meses[k] ? Math.round(h.meses[k].reduce(function (s, v) { return s + v; }, 0) * 100) / 100 : null }; }) });
  });
  itens.sort(function (a, b) { return (b.avisos.length - a.avisos.length) || ((b.valor || 0) - (a.valor || 0)); });
  return { total: Math.round(itens.reduce(function (s, x) { return s + (x.valor || 0); }, 0) * 100) / 100, itens: itens };
}

/** Valores da planilha da Thuany gravados como texto: o app lê, mas as somas da planilha ignoram. */
function textosDe_(reg) {
  var out = [];
  (reg.thuany || []).forEach(function (t) {
    (t.textos || []).forEach(function (x) { out.push({ ano: Math.floor(x.k / 100), mes: x.k % 100, aba: t.aba, cel: x.cel, descricao: t.descricao, valor: x.valor }); });
  });
  return out.sort(function (a, b) { return (b.ano * 100 + b.mes) - (a.ano * 100 + a.mes); });
}
function nomesDoAno_(a) { return { abaANO: "ANO" + String(a).slice(2), abaThuany: "Lançamentos" + String(a).slice(2) }; }
function lerConfig_() { return window.MOCK_CFG || {}; }
function lerCatThuany_() { return (typeof MOCK_CAT_THU !== "undefined" && MOCK_CAT_THU) || {}; }
