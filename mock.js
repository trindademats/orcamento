/* Modo demonstração: dados FICTÍCIOS, mesma conta do servidor (mock-engine.js = Util + Regras + Painel). */
(function () {
  var semente = 7; function rnd() { semente = (semente * 16807) % 2147483647; return (semente - 1) / 2147483646; }
  function r2(n) { return Math.round(n * 100) / 100; }
  var cfg = JSON.parse(JSON.stringify({
    investimentoPadrao: 2000, guardadoInicial: 34000, alertaVariacao: 0.10, mediaMeses: 12, compararAnoAnterior: true, luzPedirTodoMes: true,
    fixosCasa: [{ nome: 'Condomínio', valor: 850, categoria: 'DESPESAS CASA' }, { nome: 'Internet', valor: 110, categoria: 'DESPESAS CASA' },
      { nome: 'Gás', valor: 68, categoria: 'DESPESAS CASA' }, { nome: 'Netflix', valor: 20.90, categoria: 'DESPESAS CASA' },
      { nome: 'Educação Sophie', valor: 382, categoria: 'SOPHIE - Educação' }, { nome: 'Planos de saúde', valor: 266.07, categoria: 'SAÚDE - Planos' }],
    regrasAgrupamento: [{ padrao: '*SPOTIFY*', nome: 'SPOTIFY (Assinatura)' }, { padrao: '*APPLE*', nome: 'APPLE' }, { padrao: 'IFD*|IFOOD*', nome: 'IFOOD {MES}' }],
    agruparMesmoEstabelecimento: true, regrasAprendidas: [], investimentos: {}, guardadoDesde: '2026-11', grupos: {}
  }));
  var CATS = ['DESPESAS CASA', 'IFOOD', 'RESTAURANTE', 'COMER FORA', 'CAFÉ DA TARDE', 'MERCADO', 'AÇOUGUE', 'PADARIA', 'SOPHIE - Educação', 'SOPHIE - Parquinhos',
    'SOPHIE - Vestuário/Brinq.', 'COMPRAS', 'CARRO - Combustível', 'CARRO - Estac/Pedágio/Lavagem', 'CARRO - Manutenção', 'CARRO - IPVA/Seguro', 'SAÚDE - Planos',
    'SAÚDE - Farmácia', 'PETS - Banho', 'PETS - Veterinário', 'PETS - Ração/Brinq', 'LAZER', 'VIAGENS', 'PRESENTES/DOAÇÕES', 'PESSOAL', 'PESSOAL THUANY', 'PAGAMENTO CARTÃO'];
  var LOJAS = [['Mercado Exemplo', 'MERCADO', 1300], ['Açougue Modelo', 'AÇOUGUE', 260], ['Padaria da Esquina', 'PADARIA', 180], ['Restaurante Fictício', 'RESTAURANTE', 420],
    ['Lanchonete Demo', 'COMER FORA', 250], ['Café Teste', 'CAFÉ DA TARDE', 120], ['Posto Alfa', 'CARRO - Combustível', 560], ['Pedágio', 'CARRO - Estac/Pedágio/Lavagem', 90],
    ['Farmácia Beta', 'SAÚDE - Farmácia', 210], ['Parquinho Gama', 'SOPHIE - Parquinhos', 140], ['Loja Infantil', 'SOPHIE - Vestuário/Brinq.', 230], ['Pet Shop', 'PETS - Ração/Brinq', 190],
    ['Banho Pet', 'PETS - Banho', 120], ['Cinema Delta', 'LAZER', 160], ['Loja de Departamento', 'COMPRAS', 480], ['Assinatura Streaming', 'PESSOAL', 210], ['Seguro do carro dela', 'PESSOAL THUANY', 256.45]];
  var xp = [], thuany = [], hoje = { ano: 2026, mes: 11 };
  for (var i = 0; i < 24; i++) {
    var d = somarMeses_(hoje.ano, hoje.mes, -23 + i), k = d.ano * 100 + d.mes;
    LOJAS.forEach(function (l) { xp.push({ k: k, linha: xp.length + 2, data: '05/' + String(d.mes).padStart(2, '0') + '/' + d.ano, estab: l[0].toUpperCase(), nome: l[0], valor: r2(l[2] * (0.7 + rnd() * 0.6)), parcela: '-', categoria: l[1] }); });
    cfg.fixosCasa.forEach(function (f) { xp.push({ k: k, linha: xp.length + 2, data: '01/' + String(d.mes).padStart(2, '0') + '/' + d.ano, estab: f.nome, nome: f.nome, valor: f.valor, parcela: '-', categoria: f.categoria }); });
    xp.push({ k: k, linha: xp.length + 2, data: '01/' + String(d.mes).padStart(2, '0') + '/' + d.ano, estab: 'LUZ', nome: 'Luz', valor: r2(420 + rnd() * 250), parcela: '-', categoria: 'DESPESAS CASA' });
    var vi = {}; vi[k] = r2(800 + rnd() * 400); thuany.push({ linha: thuany.length + 3, descricao: 'IFOOD ' + MESES[d.mes - 1], pessoa: 'Trindade', categoria: 'IFOOD', valores: vi });
    var vm = {}; vm[k] = r2(500 + rnd() * 300); thuany.push({ linha: thuany.length + 3, descricao: 'Mercado do bairro', pessoa: 'Trindade', categoria: 'MERCADO', valores: vm });
    var vp = {}; vp[k] = r2(100 + rnd() * 200); thuany.push({ linha: thuany.length + 3, descricao: 'Loja de cosméticos', pessoa: 'Meu', categoria: '', valores: vp });
  }
  xp.push({ k: 202611, linha: xp.length + 2, data: '10/09/2026', estab: 'LOJA DE MÓVEIS', nome: 'Loja de Móveis', valor: 300, parcela: '3 de 10', categoria: 'COMPRAS' });
  thuany.push({ linha: thuany.length + 3, descricao: 'TÊNIS 3x(nov-jan27)', pessoa: 'Trindade', categoria: 'COMPRAS', valores: { 202611: 90, 202612: 90, 202701: 90 } });
  var detalhes = { 'IFOOD NOVEMBRO': [{ origem: 'SAN', data: '02/11/2026', descricao: 'IFD*RESTAURANTE A', valor: 80 }, { origem: 'SAN', data: '09/11/2026', descricao: 'IFD*PIZZARIA B', valor: 64.5 }] };

  function mesesDisp() { var m = {}; xp.forEach(function (x) { m[x.k] = 1; }); return Object.keys(m).map(Number).sort().map(function (k) { return { ano: Math.floor(k / 100), mes: k % 100 }; }); }
  function painel(a, m) {
    var c = JSON.parse(JSON.stringify(cfg)); c.categoriasFamilia = CATS.slice(0, 24);
    var p = calcularPainel_({ xp: xp, thuany: thuany }, c, a, m);
    p.situacao = a * 100 + m < 202611 ? { xp: true, san: true, deb: true, nu: null, antigo: true } : { xp: !/aberto/.test(location.search), san: true, deb: false, nu: null };
    if (/neg/.test(location.search)) { p.repasse.inicial = -893.37; p.repasse.final = -2893.37; }
    return p;
  }
  function demora(x, ms) { return new Promise(function (ok) { setTimeout(function () { ok(JSON.parse(JSON.stringify(x))); }, ms || 350); }); }
  var fam = {}; CATS.slice(0, 24).forEach(function (c) { fam[c] = 1; });

  window.MockAPI = function (acao, d) {
    if (acao === 'inicio') {
      var ms = mesesDisp(), ult = ms[ms.length - 1], ref = d.ano ? { ano: d.ano, mes: d.mes } : ult;
      return demora({ usuario: { email: 'demo@exemplo.com', nome: 'Demonstração', versao: '0.2.0' }, config: Object.assign({ categoriasFamilia: CATS.slice(0, 24) }, cfg),
        categorias: CATS, meses: ms, ultimoLancado: ult, proximoAEnviar: somarMeses_(ult.ano, ult.mes, 1), painel: painel(ref.ano, ref.mes) }, 500);
    }
    if (acao === 'painel') return demora(painel(d.ano, d.mes));
    if (acao === 'lancamentos') {
      var k = d.ano * 100 + d.mes, itens = [];
      xp.filter(function (x) { return x.k === k; }).forEach(function (x) {
        itens.push({ id: 'X' + x.linha, destino: 'XP', linha: x.linha, origem: /Condom|Internet|Gás|Netflix|Educação|Planos|Luz/.test(x.nome) ? 'FIX' : 'XP', data: x.data, descricao: x.nome, original: x.estab, chave: x.estab,
          valor: x.valor, parcela: x.parcela, categoria: x.categoria, pessoa: x.categoria === 'PESSOAL' ? 'Trindade' : x.categoria === 'PESSOAL THUANY' ? 'Thuany' : 'Família', subitens: null });
      });
      thuany.filter(function (t) { return t.valores[k] != null; }).forEach(function (t) {
        var sub = detalhes[t.descricao] || null;
        itens.push({ id: 'T' + t.linha, destino: 'THUANY', linha: t.linha, origem: 'SAN', data: '', descricao: t.descricao, original: t.descricao, valor: t.valores[k], parcela: '-',
          categoria: t.categoria, pessoa: { Trindade: 'Família', Meu: 'Thuany', 'Mãe': 'Mãe Thuany' }[t.pessoa], subitens: sub });
      });
      return demora({ ano: d.ano, mes: d.mes, itens: itens, total: r2(itens.reduce(function (s, i) { return s + i.valor; }, 0)) });
    }
    if (acao === 'editarLancamento') return demora({ ok: true, alcance: d.destino === 'XP' ? 'todas as compras de ' + d.chave : 'só esta linha' });
    if (acao === 'lerSantander') return demora({ vencimento: { ano: 2026, mes: 12 }, itens: [
      { origem: 'SAN', data: '03/11/2026', descricao: 'IFD*RESTAURANTE A', parcela: '-', valor: 74.77 }, { origem: 'SAN', data: '10/11/2026', descricao: 'IFD*PIZZARIA B', parcela: '-', valor: 57.73 },
      { origem: 'SAN', data: '12/11/2026', descricao: 'LOJA DE CAFE CAPSULAS', parcela: '01/02', valor: 113.95 }, { origem: 'SAN', data: '09/11/2026', descricao: 'JOALHERIA EXEMPLO', parcela: '01/02', valor: 160 }],
      ignorados: [{ descricao: 'PAGAMENTO DE FATURA', valor: -4000, motivo: 'pagamento/crédito' }, { descricao: 'ANUIDADE', valor: 13.75, motivo: 'anuidade' }],
      conferencia: { somaLida: 420.2, totalDaFatura: 420.2, ok: true } }, 1200);
    if (acao === 'lerExtrato') return demora({ mes: { ano: d.ano, mes: d.mes }, repetidosEntrePrints: 1, itens: [
      { origem: 'DEB', data: '10/11/2026', descricao: 'Pix · Loja de cosméticos', original: 'Pix enviado · Loja de cosméticos', valor: 117.82, parcela: '-' },
      { origem: 'DEB', data: '13/11/2026', descricao: 'Pix · Fulana de Tal', original: 'Pix enviado · Fulana de Tal', valor: 50, parcela: '-' }],
      ignorados: [{ descricao: 'Pix · transferência entre o casal', valor: 590, motivo: 'transferência entre o casal' }, { descricao: 'Transferência para poupança', valor: 3000, motivo: 'transferência para investimento' }] }, 900);
    if (acao === 'prepararRevisao') {
      var out = { ano: d.ano, mes: d.mes, mesNome: MESES[d.mes - 1], categorias: CATS.filter(function (c) { return c !== 'PAGAMENTO CARTÃO'; }), xp: null, thuany: null };
      if (d.csvXP) {
        var linhas = lerCSVXP_(d.csvXP), comp = [], ign = [];
        linhas.forEach(function (l) { if (l.valor > 0) comp.push({ origem: 'XP', data: l.data, descricao: l.estabelecimento, valor: l.valor, parcela: l.parcela }); else ign.push({ data: l.data, descricao: l.estabelecimento, valor: l.valor, motivo: 'pagamento/estorno' }); });
        var conhecidos = {}; xp.forEach(function (x) { conhecidos[x.estab] = x; });
        out.xp = { itens: agrupar_(comp, [], MESES[d.mes - 1], true).map(function (g, i) {
          var c = conhecidos[norm_(g.descricao)];
          return { id: 'x' + i, data: g.data, estabelecimento: g.descricao, valor: g.valor, parcela: parcelaANO_(g.parcela), conhecido: !!c, nome: c ? c.nome : '', categoria: c ? c.categoria : '', sugestaoDe: null, grupo: g.grupo || null, duplicado: i === 0 };
        }), ignorados: ign, jaExistemNoMes: 0 };
      }
      if (d.santander || d.extrato) {
        var its = [].concat(d.santander ? agrupar_(d.santander.itens, cfg.regrasAgrupamento, MESES[d.mes - 1], true) : [], d.extrato ? agrupar_(d.extrato.itens, [], MESES[d.mes - 1], true) : []);
        out.thuany = { itens: its.map(function (l, i) {
          var s = /^IFOOD/.test(l.descricao) ? { pessoa: 'Família', categoria: 'IFOOD', de: 'IFOOD NOVEMBRO' } : /cosm/i.test(l.descricao) ? { pessoa: 'Thuany', categoria: '', de: 'Loja de cosméticos' } : null;
          return { id: 't' + i, origem: l.origem, data: l.data, descricao: l.descricao, original: l.original || '', valor: l.valor, parcela: l.parcela || '-', grupo: l.grupo || null,
            pessoa: s ? s.pessoa : '', categoria: s ? s.categoria : '', sugestaoDe: s ? s.de : null, duplicado: false };
        }), ignorados: [].concat(d.santander ? d.santander.ignorados : [], d.extrato ? d.extrato.ignorados : []), conferencia: d.santander ? d.santander.conferencia : null,
          repetidosEntrePrints: d.extrato ? d.extrato.repetidosEntrePrints : 0 };
      }
      return demora(out, 700);
    }
    if (acao === 'lancarRevisao') {
      if (d.lembrar && d.lembrar.length) cfg.regrasAprendidas = cfg.regrasAprendidas.concat(d.lembrar);
      return demora({ xp: d.xp.length ? { aba: 'ANO26', aGravar: d.xp.length, duplicados: [], total: r2(d.xp.reduce(function (s, i) { return s + i.valor; }, 0)), dicionario: { pendentes: [] } } : null,
        thuany: d.thuany.length ? { aba: 'Lançamentos26', aGravar: d.thuany.length, duplicados: [], totalFamilia: r2(d.thuany.filter(function (l) { return l.pessoa === 'Família'; }).reduce(function (s, i) { return s + i.valor; }, 0)), previa: d.thuany.map(function (l) { return { ficamParaAVirada: 0 }; }) } : null }, 900);
    }
    if (acao === 'fixosDoMes') return demora({ fixos: cfg.fixosCasa.map(function (f, i) { return Object.assign({ lancado: i < 2 }, f); }), luz: { pedir: cfg.luzPedirTodoMes, lancado: null, media12: 545.3 } });
    if (acao === 'lancarFixos') return demora({ aGravar: cfg.fixosCasa.length - 2 + (d.luz ? 1 : 0), duplicados: [{}, {}] });
    if (acao === 'lancarManual') return demora({ aGravar: 1, duplicados: [] });
    if (acao === 'salvarConfig') { Object.keys(d).forEach(function (k) { cfg[k] = d[k]; }); return demora(cfg, 200); }
    return Promise.reject(new Error('Ação sem demonstração: ' + acao));
  };
})();
