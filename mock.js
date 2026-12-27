/* Modo demonstração: dados FICTÍCIOS, mesma conta do servidor (mock-engine.js = Util + Regras + Painel). */
(function () {
  var semente = 7; function rnd() { semente = (semente * 16807) % 2147483647; return (semente - 1) / 2147483646; }
  function r2(n) { return Math.round(n * 100) / 100; }
  var cfg = JSON.parse(JSON.stringify({
    investimentoPadrao: 4000, parteTrindadeInvest: 50, guardadoInicial: 63000, alertaVariacao: 0.10, mediaMeses: 12, compararAnoAnterior: true, luzPedirTodoMes: true,
    fixosCasa: [{ nome: 'Condomínio', valor: 850, categoria: 'DESPESAS CASA' }, { nome: 'Internet', valor: 110, categoria: 'DESPESAS CASA' },
      { nome: 'Gás', valor: 68, categoria: 'DESPESAS CASA' }, { nome: 'Netflix', valor: 20.90, categoria: 'DESPESAS CASA' },
      { nome: 'Escola', valor: 382, categoria: 'SOPHIE - Educação' }, { nome: 'Planos de saúde', valor: 266.07, categoria: 'SAÚDE - Planos' }],
    regrasAgrupamento: [{ padrao: '*SPOTIFY*', nome: 'SPOTIFY (Assinatura)' }, { padrao: '*APPLE*', nome: 'APPLE' }, { padrao: 'IFD*|IFOOD*', nome: 'IFOOD {MES}' }],
    agruparMesmoEstabelecimento: true, regrasAprendidas: [], investimentos: {}, guardadoDesde: '2026-11', grupos: {},
    categoriasPessoais: ['Barbearia', 'Lanches', 'Assinaturas', 'Compras', 'Ifood', 'Uber', 'Presentes', 'Café/Lanche', 'Cursos/Livros', 'Academia', 'Taxas'],   // nomes antigos de propósito: a demonstração testa o 'Unificar'
    eventos: [{ nome: 'Viagem SJC', inicio: '2026-11-02', fim: '2026-11-07', valePara: ['Trindade'] }, { nome: 'Férias em família', inicio: '2026-11-04', fim: '2026-11-06', valePara: ['Trindade', 'Thuany', 'Família'] }],
    macrosViagem: ['Transporte', 'Hospedagem', 'Alimentação', 'Passeios', 'Compras', 'Presentes e lembranças', 'Taxas e seguros', 'Outros'], palavrasPessoais: [{ palavra: 'UBER', categoria: 'Uber' }, { palavra: 'PAOBOM', categoria: 'Lanches' }],
    palavrasChave: [{ palavra: 'SORVET', categoria: 'CAFÉ DA TARDE' }]
  }));
  window.MOCK_CFG = cfg;
  var CATS = ['DESPESAS CASA', 'IFOOD', 'RESTAURANTE', 'COMER FORA', 'CAFÉ DA TARDE', 'MERCADO', 'AÇOUGUE', 'PADARIA', 'SOPHIE - Educação', 'SOPHIE - Parquinhos',
    'SOPHIE - Vestuário/Brinq.', 'COMPRAS', 'CARRO - Combustível', 'CARRO - Estac/Pedágio/Lavagem', 'CARRO - Manutenção', 'CARRO - IPVA/Seguro', 'SAÚDE - Planos',
    'SAÚDE - Farmácia', 'PETS - Banho', 'PETS - Veterinário', 'PETS - Ração/Brinq', 'LAZER', 'VIAGENS', 'PRESENTES/DOAÇÕES', 'PESSOAL', 'PESSOAL THUANY', 'PAGAMENTO CARTÃO'];
  var LOJAS = [['Mercado Exemplo', 'MERCADO', 1300], ['Açougue Modelo', 'AÇOUGUE', 260], ['Padaria da Esquina', 'PADARIA', 180], ['Restaurante Fictício', 'RESTAURANTE', 420],
    ['Lanchonete Demo', 'COMER FORA', 250], ['Café Teste', 'CAFÉ DA TARDE', 120], ['Posto Alfa', 'CARRO - Combustível', 560], ['Pedágio', 'CARRO - Estac/Pedágio/Lavagem', 90],
    ['Farmácia Beta', 'SAÚDE - Farmácia', 210], ['Parquinho Gama', 'SOPHIE - Parquinhos', 140], ['Loja Infantil', 'SOPHIE - Vestuário/Brinq.', 230], ['Pet Shop', 'PETS - Ração/Brinq', 190],
    ['Banho Pet', 'PETS - Banho', 120], ['Cinema Delta', 'LAZER', 160], ['Loja de Departamento', 'COMPRAS', 480], ['Assinatura Streaming', 'PESSOAL', 210], ['Seguro do carro dela', 'PESSOAL THUANY', 256.45]];
  var rasc = { leituras: {}, decisoes: {}, lancados: {} }, repasses = {}, luzMock = null, luzEmailMock = null, emailMock = { ligada: true, ultima: '2026-12-04T10:00:00Z', proxima: new Date(Date.now() + 3600000).toISOString(), lendo: [], erro: { quando: '2026-12-04T13:00:00Z', erro: 'Falta autorização do Gmail: no editor do Apps Script, rode autorizarEmail uma vez.' } };
  window.__mockXP = xp;   // só para os testes da demonstração
  function regMock() { return { reg: { xp: xp, thuany: thuany.map(function (t) { return Object.assign({ ano: Math.floor(Object.keys(t.valores)[0] / 100) }, t); }), pessoal: pessoal, eventos: eventosTrilha }, familia: CATS.slice(0, 24) }; }
  function sitRasc() { var f = {}; ['XP', 'SAN', 'DEB', 'NU'].forEach(function (k) { var l = rasc.leituras[k]; f[k] = l ? { arquivo: l.arquivo, quando: l.quando, resumo: l.resumo, manual: !!(l.dados && l.dados.manual), aRevisar: { XP: 12, SAN: 6, DEB: 3, NU: 20 }[k], ignorados: k === 'DEB' ? 2 : k === 'SAN' ? 1 : 0 } : null; });
    return { fontes: f, decididos: Object.keys(rasc.decisoes).length, lancados: Object.keys(rasc.lancados).length, salvoEm: rasc.salvoEm,
      lancadosApp: Object.assign({}, lancApp(), { FIX: { n: 5, quando: '2026-12-01T10:00:00Z' }, LUZ: luzMock }), luzEmail: luzEmailMock, email: emailMock, progresso: rasc.progresso || null }; }
  function lancApp() { var o = { XP: false, SAN: rasc.leituras.SAN ? false : { n: 6, quando: '2026-11-08T14:20:00Z' }, DEB: false, NU: false };
    Object.keys(rasc.lancados).forEach(function (k) { var f = k.split('|')[0]; if (f in o) { o[f] = o[f] || { n: 0, quando: new Date().toISOString() }; o[f].n++; } }); return o; }
  var pendentes = {}, pessoal = [
    { k: 202611, linha: 2, data: '05/11/2026', desc: 'Dl *Uberrides', valor: 25.98, parcela: '-', categoria: 'Uber', meio: 'Nubank', evento: 'Viagem SJC', origem: 'NU' },
    { k: 202611, linha: 3, data: '05/11/2026', desc: 'Grupo Madero', valor: 112.86, parcela: '-', categoria: 'Lanches', meio: 'Nubank', evento: 'Viagem SJC', origem: 'NU' },
    { k: 202611, linha: 4, data: '17/11/2026', desc: 'Anthropic* Claude Sub', valor: 114.40, parcela: '-', categoria: 'Assinaturas', meio: 'Nubank', evento: '', origem: 'NU' },
    { k: 202611, linha: 5, data: '25/10/2026', desc: 'Finclass Spiti', valor: 250, parcela: '3 de 12', categoria: 'Cursos/Livros', meio: 'Nubank', evento: '', origem: 'NU' },
    { k: 202611, linha: 6, data: '20/11/2026', desc: 'Barbearia do Zé', valor: 45, parcela: '-', categoria: 'Barbearia', meio: 'Dinheiro', evento: '', origem: 'MAN' },
    { k: 202611, linha: 7, data: '21/11/2026', desc: 'Tênis corrida', valor: 150, parcela: '1 de 3', categoria: 'Compras', meio: 'Santander', evento: '', origem: 'SANTRI' },
    { k: 202612, linha: 8, data: '21/11/2026', desc: 'Tênis corrida', valor: 150, parcela: '2 de 3', categoria: 'Compras', meio: 'Santander', evento: '', origem: 'SANTRI' },
    { k: 202701, linha: 9, data: '21/11/2026', desc: 'Tênis corrida', valor: 150, parcela: '3 de 3', categoria: 'Compras', meio: 'Santander', evento: '', origem: 'SANTRI' }];
  var xp = [], thuany = [], hoje = { ano: 2026, mes: 11 };
  for (var i = 0; i < 24; i++) {
    var d = somarMeses_(hoje.ano, hoje.mes, -23 + i), k = d.ano * 100 + d.mes;
    LOJAS.forEach(function (l) { xp.push({ k: k, linha: xp.length + 2, data: '05/' + String(d.mes).padStart(2, '0') + '/' + d.ano, estab: l[0].toUpperCase(), nome: l[0], valor: r2(l[2] * (0.7 + rnd() * 0.6)), parcela: '-', categoria: l[1] }); });
    cfg.fixosCasa.forEach(function (f) { xp.push({ k: k, linha: xp.length + 2, data: '01/' + String(d.mes).padStart(2, '0') + '/' + d.ano, estab: f.nome, nome: f.nome, valor: f.valor, parcela: '-', categoria: f.categoria }); });
    xp.push({ k: k, linha: xp.length + 2, data: '01/' + String(d.mes).padStart(2, '0') + '/' + d.ano, estab: 'LUZ', nome: 'Luz', valor: r2(420 + rnd() * 250), parcela: '-', categoria: 'DESPESAS CASA' });
    var vi = {}; vi[k] = r2(800 + rnd() * 400); thuany.push({ linha: thuany.length + 3, descricao: 'IFOOD ' + MESES[d.mes - 1], pessoa: 'Trindade', categoria: 'IFOOD', valores: vi });
    var vm = {}; vm[k] = r2(500 + rnd() * 300); thuany.push({ linha: thuany.length + 3, descricao: 'Mercado do bairro', pessoa: 'Trindade', categoria: 'MERCADO', valores: vm });
    var vp = {}; vp[k] = r2(100 + rnd() * 200); thuany.push({ ano: d.ano, linha: thuany.length + 3, descricao: 'Loja de cosméticos', pessoa: 'Meu', categoria: '', valores: vp });
    var vr = {}; vr[k] = r2(80 + rnd() * 250); thuany.push({ ano: d.ano, linha: thuany.length + 3, descricao: i % 2 ? 'RENNER' : 'VIA MIA', pessoa: 'Meu', categoria: '', valores: vr });
    var vc = {}; vc[k] = r2(40 + rnd() * 60); thuany.push({ ano: d.ano, linha: thuany.length + 3, descricao: 'CHURCHILL RESTAURANTE', pessoa: 'Meu', categoria: '', valores: vc });
  }
  xp.push({ k: 202609, linha: xp.length + 2, data: '10/09/2026', estab: 'LOJA DE MÓVEIS', nome: 'Loja de Móveis', valor: 300, parcela: '1 de 10', categoria: 'COMPRAS' });
  xp.push({ k: 202610, linha: xp.length + 2, data: '10/09/2026', estab: 'LOJA DE MÓVEIS', nome: 'Loja de Móveis', valor: 300, parcela: '2 de 10', categoria: 'COMPRAS' });
  xp.push({ k: 202611, linha: xp.length + 2, data: '10/09/2026', estab: 'LOJA DE MÓVEIS', nome: 'Loja de Móveis', valor: 300, parcela: '3 de 10', categoria: 'COMPRAS' });
  // assinaturas da família (demonstração): uma subiu de preço em novembro e outra parou
  for (var ka = 0; ka < 13; ka++) { var kk = ka < 2 ? 202511 + ka : 202601 + ka - 2;
    xp.push({ k: kk, linha: xp.length + 2, data: '05/' + String(kk % 100).padStart(2, '0') + '/' + Math.floor(kk / 100), estab: 'SPOTIFY FAMILIA', nome: 'Spotify Família', valor: kk === 202611 ? 40.9 : 34.9, parcela: '-', categoria: 'LAZER' });
    if (kk !== 202611) xp.push({ k: kk, linha: xp.length + 2, data: '12/' + String(kk % 100).padStart(2, '0') + '/' + Math.floor(kk / 100), estab: 'GLOBOPLAY', nome: 'Globoplay', valor: 24.9, parcela: '-', categoria: 'LAZER' }); }
  // fora do radar (demonstração): sem categoria, categoria que não é da família e "de quem é" em branco
  xp.push({ k: 202610, linha: xp.length + 2, data: '14/10/2026', estab: 'POSTO VAGAO', nome: '', valor: 200, parcela: '-', categoria: '' });
  xp.push({ k: 202603, linha: xp.length + 2, data: '09/03/2026', estab: 'CESTA BASICA', nome: 'Cesta básica', valor: 150, parcela: '-', categoria: 'CESTAS' });
  thuany.push({ ano: 2026, linha: thuany.length + 3, descricao: 'Feirinha', pessoa: '', categoria: '', valores: { 202611: 46 } });
  // mesma loja duas vezes no mês: na planilha são duas linhas, na tela aparecem juntas
  xp.push({ k: 202611, linha: xp.length + 2, data: '08/11/2026', estab: "HABIB'S", nome: "Habib's", valor: 74.5, parcela: '-', categoria: 'LAZER' });
  xp.push({ k: 202611, linha: xp.length + 2, data: '22/11/2026', estab: "HABIB'S", nome: "Habib's", valor: 85.9, parcela: '-', categoria: 'LAZER' });
  // demonstração dos alertas: academia com a parcela 2 lançada em outubro e de novo em novembro
  xp.push({ k: 202610, linha: xp.length + 2, data: '10/09/2026', estab: 'ACADEMIA DA VILA', nome: 'Academia da Vila', valor: 89.9, parcela: '2 de 12', categoria: 'SOPHIE - Educação' });
  xp.push({ k: 202611, linha: xp.length + 2, data: '10/09/2026', estab: 'ACADEMIA DA VILA', nome: 'Academia da Vila', valor: 89.9, parcela: '2 de 12', categoria: 'SOPHIE - Educação' });
  thuany.push({ ano: 2026, linha: thuany.length + 3, descricao: 'KIPLING 6x(jul-dez)', pessoa: 'Meu', categoria: '', valores: { 202607: 216.5, 202608: 216.5, 202609: 216.5, 202610: 216.5, 202611: 216.5, 202612: 216.5 } });
  thuany.push({ ano: 2026, linha: thuany.length + 3, descricao: 'NIKE 3x(dez-fev27)', pessoa: 'Meu', categoria: '', valores: { 202612: 270.01, 202701: 270.01, 202702: 270.01 } });
  thuany.push({ ano: 2026, linha: thuany.length + 3, descricao: 'TÊNIS 3x(nov-jan27)', pessoa: 'Trindade', categoria: 'COMPRAS', valores: { 202611: 90, 202612: 90, 202701: 90 } });
  thuany.push({ linha: thuany.length + 3, ano: 2026, descricao: 'C&A 3x(nov-jan27)', pessoa: 'Trindade', categoria: 'COMPRAS', valores: { 202611: 57.88, 202612: 57.88 } });
  thuany.push({ linha: thuany.length + 3, descricao: 'Remédio do Trindade', pessoa: 'Só Trindade', categoria: '', valores: { 202611: 38.5 } });
  var detalhes = { 'IFOOD NOVEMBRO': [{ origem: 'SAN', data: '02/11/2026', descricao: 'IFD*RESTAURANTE A', valor: 80 }, { origem: 'SAN', data: '09/11/2026', descricao: 'IFD*PIZZARIA B', valor: 64.5 }] };

  var eventosTrilha = {};   // demonstração: algumas compras da família de novembro marcadas com "Férias em família"
  xp.forEach(function (x) { if (x.k === 202611 && /Restaurante|Posto|Cinema/.test(x.nome)) eventosTrilha['XP|2026|' + x.linha] = { evento: 'Férias em família', macro: '' }; });
  function mesesDisp() { var m = {}; xp.forEach(function (x) { m[x.k] = 1; }); return Object.keys(m).map(Number).sort().map(function (k) { return { ano: Math.floor(k / 100), mes: k % 100 }; }); }
  function painel(a, m, etapa) {
    var c = JSON.parse(JSON.stringify(cfg)); c.categoriasFamilia = CATS.slice(0, 24);
    var p = calcularPainel_({ xp: xp, thuany: thuany, pessoal: pessoal, eventos: eventosTrilha }, c, a, m, { etapa: etapa || 'completo' });
    p.tempos = { cache: Math.random() > .5, lerXP: 900, lerThuany: 600, calcular: 40, total: 1600 };
    p.repasseFeito = repasses[a + '-' + m] || null;
    p.situacao = a * 100 + m < 202611 ? { xp: true, san: true, deb: true, nu: true, antigo: true } : { xp: !/aberto/.test(location.search), san: true, deb: false, nu: false, fix: true, luz: luzMock,
      progresso: { SAN: { total: 30, lancados: 20 }, NU: { total: 52, lancados: 0 } }, lidos: { SAN: true, NU: true } };
    if (/neg/.test(location.search)) { p.repasse.inicial = -893.37; p.repasse.final = -2893.37; }
    return p;
  }
  function demora(x, ms) { return new Promise(function (ok) { setTimeout(function () { ok(JSON.parse(JSON.stringify(x))); }, ms || 350); }); }
  var fam = {}; CATS.slice(0, 24).forEach(function (c) { fam[c] = 1; });

  window.MockAPI = function (acao, d) {
    if (acao === 'inicio') {
      var ms = mesesDisp(), ult = ms[ms.length - 1], ref = d.ano ? { ano: d.ano, mes: d.mes } : ult;
      return demora({ avisoMes: /aviso/.test(location.search) ? 'Há envio para março/2027, e o esperado era dezembro/2026 ou janeiro/2027. Vale conferir o mês do arquivo.' : '', usuario: { email: 'demo@exemplo.com', nome: 'Demonstração', versao: /servidorVelho/.test(location.search) ? '0.6.3' : '0.8.0' }, config: Object.assign({ categoriasFamilia: CATS.slice(0, 24) }, cfg),
        categorias: CATS, meses: ms, ultimoLancado: ult, proximoAEnviar: somarMeses_(ult.ano, ult.mes, 1), painel: painel(ref.ano, ref.mes, 'essencial') }, 500);
    }
    if (acao === 'painel') return demora(painel(d.ano, d.mes, d.etapa), d.etapa === 'completo' ? 900 : 350);
    if (acao === 'atualizarDados') return demora({ ok: true }, 400);
    if (acao === 'aquecer') return demora({ ms: 10 }, 100);
    if (acao === 'separarCompraXP') { var lx = xp.filter(function (x) { return x.linha === d.linha; })[0]; return demora({ chave: lx ? lx.estab + ' · ' + String(lx.data).slice(0, 5) : 'X' }, 300); }
    if (acao === 'mudarValor') { if (d.destino === 'XP') xp.forEach(function (x) { if (x.linha === d.linha) x.valor = d.valor; }); if (d.destino === 'PESSOAL') pessoal.forEach(function (r) { if (r.linha === d.linha) r.valor = d.valor; }); return demora({ ok: true }, 300); }
    // ---- rascunho, desfazer, repasse, manutenção (modo demonstração)
    if (acao === 'situacaoRascunho') return demora(sitRasc());
    if (acao === 'redefinir') { if (d.chave) rasc.decisoes[d.chave] = Object.assign({}, rasc.decisoes[d.chave] || {}, { pessoa: d.pessoa, categoria: d.categoria, evento: d.evento });
      return demora({ ok: true, alcance: d.pessoa === 'Trindade' ? 'movido para a aba Pessoal Trindade' : 'movido para a ANO26' }, 500); }
    if (acao === 'classificar') {
      var th = d.quem === 'thuany', mk = function (loja, nome, base, n, cat, sug) { var it = []; for (var j = 0; j < n; j++) it.push({ ref: (th ? 'T|Lançamentos26|' : 'P|') + (base + j), linha: base + j, k: 202611 - j * 2, data: th ? '' : String(10 + j).padStart(2, '0') + '/' + String(11 - j * 2).padStart(2, '0') + '/2026',
        descricao: nome, original: loja, valor: Math.round((60 + j * 37.3) * 100) / 100, categoria: cat, sugerida: !!sug, item: j === 1 && loja === 'DL *UBERRIDES' ? 'Ida ao aeroporto' : '', chaveDet: 'X|' + loja + j }); return { loja: loja, nome: nome, total: it.reduce(function (s, x) { return s + x.valor; }, 0), itens: it }; };
      var gs = th ? [mk('RENNER', 'Renner', 40, 4, 'Compras'), mk('KIPLING', 'Kipling', 60, 1, 'Roupas e acessórios · Bolsas e joias', true), mk('CHURCHILL RESTAURANTE', 'Churchill', 70, 3, 'Alimentação fora · Restaurante', true)]
        : [mk('LOJA371', 'Loja371', 5, 2, 'Compras'), mk('VT LANCHES', 'Vt Lanches', 9, 3, 'Alimentação fora · Lanche'), mk('DL *UBERRIDES', 'Uber', 20, 2, 'Carro e transporte · Uber/99')];
      return demora({ quem: d.quem, grupos: gs, categorias: th ? (cfg.categoriasThuany || CATS_THUANY_PADRAO) : cfg.categoriasPessoais, categoriasFamilia: CATS.slice(0, 24), antigos: !!d.antigos, kIni: 202512, K: 202611 }, 500);
    }
    if (acao === 'salvarClassificacao') return demora({ categorias: d.itens.filter(function (i) { return i.categoria; }).length, itens: d.itens.filter(function (i) { return i.item != null; }).length, nomes: d.nomes.length, familia: d.itens.filter(function (i) { return i.familia; }).length }, 600);
    if (acao === 'unificarCategorias') {
      var lt = cfg.categoriasPessoais, lh = cfg.categoriasThuany || CATS_THUANY_PADRAO, prev = [];
      Object.keys(UNIF_TRINDADE).forEach(function (de) { if (lt.indexOf(de) >= 0) prev.push({ quem: 'trindade', de: de, para: UNIF_TRINDADE[de], linhas: 3 }); });
      Object.keys(UNIF_THUANY).forEach(function (de) { if (lh.indexOf(de) >= 0) prev.push({ quem: 'thuany', de: de, para: UNIF_THUANY[de], linhas: 2 }); });
      if (d.simular) return demora({ previa: prev }, 400);
      var pul = {}; (d.pular || []).forEach(function (k) { pul[k] = 1; });
      cfg.categoriasPessoais = LISTA_TRINDADE_UNIF.slice(); cfg.categoriasThuany = LISTA_THUANY_UNIF.slice(); cfg.categoriasUnificadas = new Date().toISOString();
      return demora({ trocadosTrindade: 12, trocadosThuany: 7, config: JSON.parse(JSON.stringify(cfg)) }, 700);
    }
    if (acao === 'renomearPessoalComPrevia') {
      if (d.simular) return demora({ linhas: [{ linha: 5, data: '03/11/2026', descricao: 'Vt Lanches', valor: 8 }, { linha: 9, data: '05/11/2026', descricao: 'Paobom', valor: 17 }] }, 400);
      var k = d.quem === 'thuany' ? 'categoriasThuany' : 'categoriasPessoais', L = (cfg[k] || CATS_THUANY_PADRAO).slice(), ix = L.indexOf(d.de); if (ix >= 0) L[ix] = d.para; cfg[k] = L;
      return demora({ trocados: (d.linhas || []).length, config: JSON.parse(JSON.stringify(cfg)) }, 500);
    }
    if (acao === 'redefinirVarios') { d.itens.forEach(function (it) { rasc.decisoes[it.chave] = Object.assign({}, rasc.decisoes[it.chave] || {}, { pessoa: d.pessoa, categoria: d.categoria, evento: d.evento }); });
      return demora({ feitos: d.itens.length, faltaram: 0, erros: [] }, 700); }
    if (acao === 'confirmarLeitura') { var pd = pendentes[d.id]; if (!d.cancelar && pd) rasc.leituras[pd.fonte] = pd.leitura; return demora(sitRasc()); }
    if (acao === 'renomearCategoriaPessoal') { cfg.categoriasPessoais = cfg.categoriasPessoais.map(function (c) { return c === d.de ? d.para : c; }); return demora({ trocados: 3, config: cfg }); }
    if (acao === 'lerFonte' && /mesErrado/.test(location.search) && d.modo !== 'adicionar') {
      var id = 'p' + Date.now(); pendentes[id] = { fonte: d.fonte, leitura: { arquivo: d.nome, quando: new Date().toISOString(), resumo: 'lido', dados: d } };
      return demora({ pendente: { id: id, fonte: d.fonte, arquivo: d.nome, ref: { ano: d.ano, mes: d.mes }, detectado: somarMeses_(d.ano, d.mes, -1), motivos: ['a data das compras indica ' + MESES[(d.mes + 10) % 12].toLowerCase() + '/' + d.ano] } }, 600);
    }
    if (acao === 'lerFonte' && d.manual) {   // coleta manual: mesma conferência do servidor (Manual.gs)
      var cm = coletaManual_(d.fonte, d, d.ano, d.mes);
      if (cm.problema) return demora({ manual: cm.problema }, 500);
      rasc.leituras[d.fonte] = { arquivo: 'coleta manual', quando: new Date().toISOString(), resumo: 'coleta manual · ' + (d.fonte === 'SAN' ? cm.leitura.tabela.length + ' linhas · ' + (cm.leitura.conferencia.ok ? '✓ soma confere' : '⚠ soma não confere') : cm.leitura.tabela.length + ' movimentos'), dados: d };
      return demora(sitRasc(), 600);
    }
    if (acao === 'lerFonte') {
      rasc.leituras[d.fonte] = { arquivo: d.nome, quando: new Date().toISOString(), resumo: d.fonte === 'XP' ? 'CSV lido' : d.fonte === 'SAN' ? '6 linhas · ✓ soma confere' : '4 movimentos', dados: d };
      return demora(sitRasc(), 800);
    }
    if (acao === 'abrirRevisao') {
      window.obterRegistros_ = regMock;
      var L = rasc.leituras;
      return Promise.all([L.SAN ? window.MockAPI('lerSantander', {}) : null, L.DEB ? window.MockAPI('lerExtrato', { ano: d.ano, mes: d.mes - 1 }) : null]).then(function (x) {
        return window.MockAPI('prepararRevisao', { ano: d.ano, mes: d.mes, csvXP: L.XP && L.XP.dados.csv, santander: x[0], extrato: x[1], csvNU: L.NU && L.NU.dados.csv }).then(function (rev) {
          var n = 0, fonteDe = function (it) { return rev.xp && rev.xp.itens.indexOf(it) >= 0 ? 'XP' : rev.nu && rev.nu.itens.indexOf(it) >= 0 ? 'NU' : (it.origem || 'SAN'); };
          [].concat(rev.xp ? rev.xp.itens : [], rev.thuany ? rev.thuany.itens : [], rev.nu ? rev.nu.itens : []).forEach(function (it) {
            it.chave = fonteDe(it) + '|k' + (n++); var dc = rasc.decisoes[it.chave]; if (dc) Object.keys(dc).forEach(function (k) { it[k] = dc[k]; }); if (rasc.lancados[it.chave]) it.lancado = 'L1'; });
          rev.leitura = { XP: L.XP ? { arquivo: L.XP.arquivo, quando: L.XP.quando, linhas: lerCSVXP_(L.XP.dados.csv).map(function (l) { return { data: l.data, estabelecimento: l.estabelecimento, valor: l.valor, parcela: l.parcela }; }) } : null,
            SAN: L.SAN ? { arquivo: L.SAN.arquivo, quando: L.SAN.quando, conferencia: x[0].conferencia, tabela: x[0].itens.map(function (i) { return { data: i.data.slice(0, 5), descricao: i.descricao, parcela: i.parcela === '-' ? '' : i.parcela, valor: i.valor, secao: 'DESPESAS' }; })
              .concat([{ data: '05/11', descricao: 'PAGAMENTO DE FATURA', parcela: '', valor: -4000, secao: 'PAGAMENTOS_E_CREDITOS' }]) } : null,
            DEB: L.DEB ? { arquivo: L.DEB.arquivo, quando: L.DEB.quando, tabela: [{ imagem: 1, data: '10/11', tipo: 'Pix enviado', descricao: 'Loja de cosméticos', valor: 117.82, entrada: false }, { imagem: 1, data: '11/11', tipo: 'Pix recebido', descricao: 'Fulano', valor: 590, entrada: true },
              { imagem: 2, data: '11/11', tipo: 'Pix recebido', descricao: 'Fulano', valor: 590, entrada: true, emenda: 1 }, { imagem: 2, data: '13/11', tipo: 'Pix enviado', descricao: 'Fulana de Tal', valor: 50, entrada: false }] } : null,
            NU: L.NU ? { arquivo: L.NU.arquivo, quando: L.NU.quando, linhas: lerCSVNubank_(L.NU.dados.csv) } : null };
          rev.categoriasPessoais = cfg.categoriasPessoais; rev.eventos = cfg.eventos;
          var prog = {};   // andamento por fonte, como o servidor (itemPendente_)
          [].concat(rev.xp ? rev.xp.itens : [], rev.thuany ? rev.thuany.itens : [], rev.nu ? rev.nu.itens : []).forEach(function (it) {
            var f = it.chave.split('|')[0], dc = it.decisao || ((it.duplicado || it.situacao === 'prevista') ? 'remover' : 'lancar');
            prog[f] = prog[f] || { total: 0, lancados: 0, pendentes: 0 };
            if (it.lancado) { prog[f].total++; prog[f].lancados++; }
            else if (dc !== 'remover') { prog[f].total++; if (f === 'XP' ? !it.categoria : f === 'NU' ? (!it.pessoa || (it.pessoa !== 'Thuany' && !it.categoria)) : (!it.pessoa || (it.pessoa === 'Família' && !it.categoria))) prog[f].pendentes++; }
          });
          rasc.progresso = prog;
          rev.salvoEm = rasc.salvoEm; return rev;
        });
      });
    }
    if (acao === 'salvarCatThuany') { window.MOCK_CAT_THU = window.MOCK_CAT_THU || {}; d.itens.forEach(function (it) { MOCK_CAT_THU[it.aba + '|' + it.linha] = { desc: it.descricao, categoria: it.categoria }; }); return demora({ ok: true, gravados: d.itens.length }, 400); }
    if (acao === 'salvarDecisoes') { Object.assign(rasc.decisoes, d.decisoes); if (d.progresso) rasc.progresso = d.progresso; rasc.salvoEm = new Date().toISOString(); return demora({ salvoEm: rasc.salvoEm }, 300); }
    if (acao === 'descartarRascunho') { rasc = { leituras: {}, decisoes: {}, lancados: {} }; return demora({ apagado: true }); }
    if (acao === 'desfazer') return demora({ lote: 'L1', quando: new Date().toISOString(), quem: 'demo@exemplo.com', problemas: 0, desfeito: !d.simular, voltaramAoRascunho: 2,
      itens: [{ destino: 'XP', linha: 972, descricao: 'LOJA NOVA LTDA', valor: 89.9, ok: true }, { destino: 'THUANY', linha: 251, descricao: 'JOALHERIA EXEMPLO 2x(dez-jan27)', valor: 160, ok: true }] });
    if (acao === 'registrarRepasse') { var k = d.ano + '-' + d.mes; if (d.valor === '') delete repasses[k]; else repasses[k] = { valor: d.valor, data: d.data }; return demora(repasses[k] || null); }
    if (acao === 'anual') {
      window.obterRegistros_ = function () { return { reg: { xp: xp, thuany: thuany.map(function (t) { return Object.assign({ ano: Math.floor(Object.keys(t.valores)[0] / 100) }, t); }), pessoal: pessoal, eventos: eventosTrilha }, familia: CATS.slice(0, 24) }; };
      window.ipcaGuardado_ = function () { var o = {}, v = [0.42, 0.83, 0.16, 0.38, 0.46, 0.21, 0.38, 0.44, 0.56, 0.56, 0.39, 0.52, 0.16, 1.31, 0.56, 0.43, 0.26, 0.24, 0.26, -0.11, 0.48, 0.09, 0.18, 0.33, 0.33, 0.7, 0.88, 0.67, 0.58, 0.16, 0.07, -0.32, 0.82, 0.14];
        v.forEach(function (x, i) { var a = 2024 + Math.floor(i / 12), m = i % 12 + 1; o[a + '-' + String(m).padStart(2, '0')] = x; }); return o; };
      return demora(calcularAnual_({ ano: d.ano }), 700);
    }
    if (acao === 'conferirParcelas') { window.obterRegistros_ = regMock; return demora(conferirParcelas_(d), 500); }
    if (acao === 'previaEvento') {
      var mk = function (r, dt, ds, v, p, ev) { return { ref: r, destino: 'XP', ano: 2026, linha: r.length, data: dt, descricao: ds, valor: v, pessoa: p, evento: ev || '' }; };
      if (!d.novo) return demora({ entram: [], saem: [mk('X|1', '12/07/2026', 'Hotel Fasano', 1890, 'Família', d.antigo), mk('X|2', '13/07/2026', 'Restaurante Satyricon', 420.5, 'Família', d.antigo)], ficam: [] }, 500);
      return demora({ entram: [mk('X|3', '04/11/2026', 'Posto Shell', 280, 'Família'), mk('P|4', '04/11/2026', 'Uber aeroporto', 64.9, 'Trindade')],
        saem: d.antigo ? [mk('X|1', '08/11/2026', 'Farmácia Venâncio', 38.7, 'Família', d.antigo)] : [], ficam: d.antigo ? [mk('X|2', '05/11/2026', 'Restaurante Fictício', 447.12, 'Família', d.antigo)] : [] }, 600);
    }
    if (acao === 'aplicarEvento') { var lst = (cfg.eventos || []).filter(function (e) { return e.nome !== d.antigo; }); if (d.novo) lst.push(d.novo); cfg.eventos = lst; return demora({ feitos: d.marcar.length + d.desmarcar.length, faltaram: 0, erros: [], eventos: lst }, 500); }
    if (acao === 'renomearPessoasThuany') { var rr = { simulacao: !!d.simular, linhas: [{ aba: 'Lançamentos24', familia: 210, soTrindade: 0 }, { aba: 'Lançamentos25', familia: 388, soTrindade: 0 }, { aba: 'Lançamentos26', familia: 341, soTrindade: 6 }],
      formulas: [{ planilha: 'Orçamento Familiar', aba: 'App_Calc', celula: 'B2', para: '=SUM(QUERY(IMPORTRANGE("1mDv…";"Lançamentos"&RIGHT(Relatorio!$F$1;2)&"!A3:O");"SELECT "&Relatorio!$D$2&" WHERE Col2 = \'Família\' AND …"))' },
        { planilha: 'Orçamento Familiar', aba: 'App_Calc', celula: 'B9', para: '=IFERROR(SUM(QUERY(IMPORTRANGE(…);"… WHERE Col2 = \'Trindade\' AND …"));0)' }], atencao: [] };
      if (!d.simular) cfg.pessoasThuanyNovas = true; return demora(rr, 500); }
    if (acao === 'renomearCategoria') { if (d.simular) return demora({ simulado: true, lojas: ['Supermercado Guanabara', 'Prezunic', 'Hortifruti', 'Zona Sul'], thuany: [{ aba: 'Lançamentos25', linhas: 12 }, { aba: 'Lançamentos26', linhas: 9 }], ajustes: 2 }, 400);
      var L = CATS.slice(0, 26).map(function (c, i) { return { nome: c === d.de ? d.para : c, familia: i < 24, original: true }; }).concat([{ vagas: 5 }]); return demora({ trocados: 27, lista: L }, 500); }
    if (acao === 'categorias') return demora(CATS.slice(0, 26).map(function (c, i) { return { nome: c, familia: i < 24, original: true, protegida: false }; }).concat([{ nome: 'EDUCAÇÃO - Cursos', familia: true, original: false }, { vagas: 5 }]));
    if (acao === 'conferirDicionario') return demora({ linhas: 767, desalinhadas: 0, exemplos: [] });
    if (acao === 'parteA') return demora({ simulacao: d.simular, mudancas: d.simular ? [{ celula: 'App_Calc!B1', de: '...{TRIM(Relatorio!$B$12:$B$34);TRIM(Relatorio!$B$38)}...', para: '...FILTER(TRIM($F$2:$F$60);$F$2:$F$60<>"")...' }] : [], conferencia: '✓ blocos conferem' });
    if (acao === 'virarAno') return demora({ simulacao: d.simular, ano: d.ano, passos: ['Criar ANO27 (tabela Registros27) a partir de ANO26, com 1 linha vazia.', 'Criar Lançamentos27 com 12 parcelas que continuam.'], avisos: [], continuacoes: [{ descricao: 'AMAZON BR 10x(out-jul27)', valores: 7, origem: 'rótulo' }] });
    if (acao === 'lancamentos') {
      var k = d.ano * 100 + d.mes, itens = [], famM = mapaCats_(CATS.slice(0, 24));
      xp.filter(function (x) { return x.k === k; }).forEach(function (x) {
        itens.push({ id: 'X' + x.linha, destino: 'XP', linha: x.linha, origem: /Condom|Internet|Gás|Netflix|Educação|Planos|Luz/.test(x.nome) ? 'FIX' : 'XP', data: x.data, descricao: x.nome, original: x.estab, chave: x.estab,
          valor: x.valor, parcela: x.parcela, categoria: x.categoria, pessoa: x.categoria === 'PESSOAL' ? 'Trindade' : x.categoria === 'PESSOAL THUANY' ? 'Thuany' : 'Família', subitens: null, selos: selosXP_(x.categoria, x.estab, famM) || [],
          evento: (eventosTrilha['XP|2026|' + x.linha] || {}).evento || '', macro: (eventosTrilha['XP|2026|' + x.linha] || {}).macro || '' });
      });
      thuany.filter(function (t) { return t.valores[k] != null; }).forEach(function (t) {
        var sub = detalhes[t.descricao] || null;
        itens.push({ id: 'T' + t.linha, destino: 'THUANY', linha: t.linha, origem: 'SAN', data: '', descricao: t.descricao, original: t.descricao, valor: t.valores[k], parcela: '-',
          categoria: t.categoria, pessoa: { Trindade: 'Família', Meu: 'Thuany', 'Mãe': 'Mãe Thuany', 'Só Trindade': 'Trindade' }[t.pessoa] || '', selos: selosThuany_(t.pessoa, t.categoria, famM), subitens: sub });
      });
      pessoal.filter(function (r) { return r.k === k; }).forEach(function (r) { itens.push({ id: 'P' + r.linha, destino: 'PESSOAL', linha: r.linha, origem: r.origem, data: r.data, descricao: r.desc, original: r.desc,
        valor: r.valor, parcela: r.parcela, categoria: r.categoria, pessoa: 'Trindade', evento: r.evento, subitens: null }); });
      window.MOCK_ITENS = window.MOCK_ITENS || {}; itens.forEach(function (i) { i.chaveDet = i.id + '|' + k; i.item = MOCK_ITENS[i.chaveDet] || ''; });
      return demora({ ano: d.ano, mes: d.mes, itens: itens, total: r2(itens.reduce(function (s, i) { return s + i.valor; }, 0)) });
    }
    if (acao === 'localizarLancamento') { var lx = xp.filter(function (x) { return x.k === 202611; })[0]; return demora({ destino: 'XP', ano: 2026, linha: lx ? lx.linha : 1 }, 300); }
    if (acao === 'detalheEvento') {
      var ev = (cfg.eventos || []).filter(function (e) { return e.nome === d.nome; })[0], its = [];
      xp.forEach(function (x) { var t = eventosTrilha['XP|2026|' + x.linha]; if (t && t.evento === d.nome) its.push({ ref: 'XP|2026|' + x.linha, destino: 'XP', ano: 2026, mes: x.k % 100, linha: x.linha, data: x.data, descricao: x.nome, valor: x.valor, pessoa: 'Família', categoria: x.categoria, macro: t.macro || '', origem: 'XP' }); });
      pessoal.forEach(function (r) { if (r.evento === d.nome) its.push({ ref: 'PESSOAL|2026|' + r.linha, destino: 'PESSOAL', ano: 2026, mes: r.k % 100, linha: r.linha, data: r.data, descricao: r.desc, valor: r.valor, pessoa: 'Trindade', categoria: r.categoria, macro: r.macro || '', origem: r.origem }); });
      var nd = function (x) { var p = String(x || '').split('/'); return +(p[2] || 0) * 10000 + +(p[1] || 0) * 100 + +(p[0] || 0); };
      its.sort(function (a, b) { return nd(a.data) - nd(b.data) || b.valor - a.valor; });
      return demora({ evento: ev, itens: its }, 500);
    }
    if (acao === 'definirEvento') {
      var ch = d.destino + '|' + d.ano + '|' + d.linha;
      if (d.destino === 'PESSOAL') pessoal.forEach(function (r) { if (r.linha === d.linha) { r.evento = d.evento; r.macro = d.macro; } });
      else if (d.evento) eventosTrilha[ch] = { evento: d.evento, macro: d.macro || '' }; else delete eventosTrilha[ch];
      return demora({ ok: true }, 300);
    }
    if (acao === 'porque') return demora({ origem: 'Veio do dicionário (Val_Unicos), que já tinha esta loja com essa categoria.', temDia: true,
      loja: [{ quando: '10/05/2025', nome: 'ILHA SHOPPING', valor: 11, categoria: 'LAZER', item: '' }, { quando: '04/02/2025', nome: 'ILHA SHOPPING', valor: 10.5, categoria: 'LAZER', item: 'Estacionamento' }],
      dia: [{ quando: '01/12/2026', nome: 'SHOP ILHA PLAZA', valor: 31, categoria: 'LAZER', item: '' }],
      pista: 'Valor bem acima do comum nesta loja: antes ficou entre R$ 10,50 e R$ 32,80.' }, 500);
    if (acao === 'salvarItem') { window.MOCK_ITENS = window.MOCK_ITENS || {}; if (d.item != null) MOCK_ITENS[d.chaveDet] = d.item; return demora({ ok: true }, 300); }
    if (acao === 'editarLoja') return demora({ ok: true, linhas: 3 }, 500);
    if (acao === 'foraDoRadar') {   // demonstração: duas linhas fora do radar inventadas, mais o que a conta achar
      var rg = regMock().reg;
      var lst = { familia: CATS.slice(0, 24), trindade: cfg.categoriasPessoais || [], thuany: (cfg.categoriasThuany && cfg.categoriasThuany.length) ? cfg.categoriasThuany : ['Beleza', 'Roupas', 'Saúde', 'Lazer', 'Outros'] };
      window.MOCK_RADAR_FEITOS = window.MOCK_RADAR_FEITOS || {};
      return demora({ itens: radarDe_(rg, lst.familia, lst.trindade, {}).filter(function (i) { return !MOCK_RADAR_FEITOS[i.id + '|' + i.ano + i.mes]; }), listas: lst, textos: [{ ano: 2026, mes: 9, aba: 'Lançamentos26', cel: 'L186', descricao: 'IFOOD de Setembro', valor: 1152 }] }, 400);
    }
    if (acao === 'categorizarRadar') {   // como o servidor de verdade: a mudança só vale quando a gravação do pacote termina
      return new Promise(function (ok) { setTimeout(function () {
        var rgx = regMock().reg, tudo = radarDe_(rgx, CATS.slice(0, 24), cfg.categoriasPessoais || [], {}), n = 0;
        window.MOCK_RADAR_FEITOS = window.MOCK_RADAR_FEITOS || {};
        (d.blocos || []).forEach(function (bl) { (bl.itens || []).forEach(function (x) { n++;
          tudo.forEach(function (i) { if (x.destino === i.destino && Number(x.linha) === Number(i.linha)) MOCK_RADAR_FEITOS[i.id + '|' + i.ano + i.mes] = 1; }); }); });
        ok({ ok: true, feitos: n, pulados: 0 });
      }, 900); });
    }
    if (acao === 'lojas') {
      var dicM = [{ chave: 'CONDOM', nome: 'Condomínio', categoria: 'DESPESAS CASA' }, { chave: 'CONDOMÍNIO', nome: 'Condomínio', categoria: 'DESPESAS CASA' },
        { chave: 'UBER *TRIP', nome: 'Uber', categoria: 'CARRO - Combustível' }, { chave: 'UBER *TRIP · 01/11', nome: 'Uber viagem', categoria: 'VIAGENS' },
        { chave: 'RESTAURANTE FICTICIO', nome: 'Restaurante Fictício', categoria: 'RESTAURANTE' }, { chave: 'RESTAURANTE FICTICIO 89,90', nome: 'Rest. Fictício', categoria: 'COMER FORA' },
        { chave: 'MERCADO EXEMPLO', nome: 'Mercado Exemplo', categoria: 'MERCADO' }, { chave: 'MERCADO EXEMPLO LTDA', nome: 'Mercado Exemplo', categoria: 'MERCADO' }];
      window.MOCK_DIC = window.MOCK_DIC || dicM;
      return demora({ grupos: lojasDe_(MOCK_DIC, xp.map(function (x) { return Object.assign({}, x, { estab: x.estab }); })), categorias: CATS.slice(0, 24) }, 400);
    }
    if (acao === 'juntarLojas') { (window.MOCK_DIC || []).forEach(function (e) { if (d.chaves.indexOf(e.chave) >= 0) { e.nome = d.nome; if (d.categoria) e.categoria = d.categoria; } }); return demora({ juntadas: d.chaves.length, nome: d.nome, categoria: d.categoria }, 500); }
    if (acao === 'editarLancamento') return demora({ ok: true, alcance: d.destino === 'XP' ? 'todas as compras de ' + d.chave : 'só esta linha' });
    if (acao === 'lerSantander') return demora({ vencimento: { ano: 2026, mes: 12 }, itens: [
      { origem: 'SAN', data: '03/11/2026', descricao: 'IFD*RESTAURANTE A', parcela: '-', valor: 74.77 }, { origem: 'SAN', data: '10/11/2026', descricao: 'IFD*PIZZARIA B', parcela: '-', valor: 57.73 },
      { origem: 'SAN', data: '12/11/2026', descricao: 'LOJA DE CAFE CAPSULAS', parcela: '01/02', valor: 113.95 }, { origem: 'SAN', data: '09/11/2026', descricao: 'JOALHERIA EXEMPLO', parcela: '01/02', valor: 160 },
      { origem: 'SAN', data: '20/10/2026', descricao: 'CEA', parcela: '02/03', valor: 57.90 }, { origem: 'SAN', data: '29/10/2026', descricao: 'SHOPEE *LOJA', parcela: '02/02', valor: 40 }],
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
        var est = [];
        linhas.forEach(function (l) { if (l.valor < 0 && !/pagamento/i.test(l.estabelecimento)) { est.push(l); return; } if (l.valor > 0) comp.push({ origem: 'XP', data: l.data, descricao: l.estabelecimento, valor: l.valor, parcela: l.parcela }); else ign.push({ data: l.data, descricao: l.estabelecimento, valor: l.valor, motivo: 'pagamento/estorno' }); });
        var conhecidos = {}; xp.forEach(function (x) { conhecidos[x.estab] = x; });
        out.xp = { itens: agrupar_(comp, [], MESES[d.mes - 1], false).map(function (g, i) {
          var c = conhecidos[norm_(g.descricao)];
          return { id: 'x' + i, data: g.data, estabelecimento: g.descricao, valor: g.valor, parcela: parcelaANO_(g.parcela), conhecido: !!c, nome: c ? c.nome : '', categoria: c ? c.categoria : '', sugestaoDe: null, grupo: g.grupo || null, duplicado: i === 0 };
        }), ignorados: ign, jaExistemNoMes: 0 };
        out.xp.itens.forEach(function (it) { it.duplicado = false; });
        var rx = regMock().reg.xp;
        marcarParcelasNaRevisao_(out.xp.itens, d.ano, d.mes, rx);
        est.forEach(function (e, i) { var c = conhecidos[norm_(e.estabelecimento)];
          out.xp.itens.push(ligarEstorno_({ id: 'e' + i, data: e.data, estabelecimento: e.estabelecimento, valor: e.valor, parcela: parcelaANO_(e.parcela), estorno: true, conhecido: !!c, nome: c ? c.nome : '', categoria: c ? c.categoria : '', grupo: null }, rx, null)); });
        out.xp.faturaRepetida = faturaRepetida_(out.xp.itens, d.ano, d.mes, rx);
      }
      if (d.santander || d.extrato) {
        var its = [].concat(d.santander ? agrupar_(d.santander.itens, cfg.regrasAgrupamento, MESES[d.mes - 1], false) : [], d.extrato ? agrupar_(d.extrato.itens, [], MESES[d.mes - 1], false) : []);
        out.thuany = { itens: its.map(function (l, i) {
          var s = /^IFOOD/.test(l.descricao) ? { pessoa: 'Família', categoria: 'IFOOD', de: 'IFOOD NOVEMBRO' } : /cosm/i.test(l.descricao) ? { pessoa: 'Thuany', categoria: '', de: 'Loja de cosméticos' } : null;
          return { id: 't' + i, origem: l.origem, data: l.data, descricao: l.descricao, original: l.original || '', valor: l.valor, parcela: l.parcela || '-', grupo: l.grupo || null,
            pessoa: s ? s.pessoa : '', categoria: s ? s.categoria : '', sugestaoDe: s ? (s.de === 'encargo' ? 'encargo' : 'ultima') : null, duplicado: false,
            situacao: l.descricao === 'CEA' ? 'prevista' : /SHOPEE/.test(l.descricao) ? 'semRegistro' : 'nova',
            linhaPlanilha: l.descricao === 'CEA' ? { aba: 'Lançamentos26', linhaPlanilha: 231, descricaoPlanilha: 'C&A 3x(nov-jan27)', valorPlanilha: 57.88 } : null,
            rotuloNovo: /SHOPEE/.test(l.descricao) ? 'SHOPEE *LOJA 2x(nov-dez)' : null };
        }), ignorados: [].concat(d.santander ? d.santander.ignorados : [], d.extrato ? d.extrato.ignorados : []), conferencia: d.santander ? d.santander.conferencia : null,
          repetidosEntrePrints: d.extrato ? d.extrato.repetidosEntrePrints : 0 };
      }
      if (out.thuany && d.santander) {   // exemplos da 0.5.6: duplicado com quem, possível igual, parcela impossível e nome amigável
        var urlT = 'https://docs.google.com/spreadsheets/d/DEMO/edit#gid=0&range=A';
        out.thuany.itens.push(
          { id: 'tx1', origem: 'SAN', data: '30/10/2026', descricao: 'EBN *SPOTIFY', valor: 40.9, parcela: '-', pessoa: 'Família', categoria: 'DESPESAS CASA', situacao: 'duplicado', nome: 'SPOTIFY (Assinatura)', nomeSugerido: true,
            duplicado: { aba: 'Lançamentos26', linhaPlanilha: 3, descricaoPlanilha: 'SPOTIFY (Assinatura)', valorPlanilha: 40.9, pessoaPlanilha: 'Trindade', categoriaPlanilha: 'DESPESAS CASA', fixa: true, outrosMeses: 11, url: urlT + 3, peloApp: false } },
          { id: 'tx2', origem: 'SAN', data: '15/11/2026', descricao: 'BATATA INGLESA LTDA', valor: 47.9, parcela: '-', pessoa: '', categoria: '', situacao: 'nova',
            parecido: { aba: 'Lançamentos26', linhaPlanilha: 288, descricaoPlanilha: 'Batata Inglesa (almoço)', valorPlanilha: 47.9, pessoaPlanilha: 'Trindade', categoriaPlanilha: 'COMER FORA', url: urlT + 288, peloApp: false } },
          { id: 'tx3', origem: 'SAN', data: '16/10/2026', descricao: 'AMAZON BR', valor: 168.91, parcela: '32/10', pessoa: '', categoria: '', situacao: 'nova',
            parcelaSuspeita: { lida: '32/10', sugerida: '02/10', prevista: { aba: 'Lançamentos26', linhaPlanilha: 271, descricaoPlanilha: 'AMAZON BR 10x(nov-ago)', valorPlanilha: 168.91, pessoaPlanilha: 'Trindade', categoriaPlanilha: 'COMPRAS', url: urlT + 271 } } });
      }
      if (out.xp && out.xp.itens[0]) out.xp.itens[0].duplicado = { aba: 'ANO26', linhaPlanilha: 1204, descricaoPlanilha: out.xp.itens[0].estabelecimento, valorPlanilha: out.xp.itens[0].valor, dataPlanilha: out.xp.itens[0].data, portador: 'MARCO', url: 'https://docs.google.com/spreadsheets/d/DEMO/edit#gid=0&range=C1204', peloApp: true, trilha: { quando: '2026-12-03T08:58:00Z', origem: 'XP' } };
      if (out.xp) out.xp.jaExistemNoMes = { total: 46, porOrigem: { XP: 45, Nubank: 1 }, aba: 'ANO26' };
      if (d.csvNU) {
        var ln = lerCSVNubank_(d.csvNU), its2 = [], ign2 = [];
        ln.forEach(function (l) {
          if (!(l.valor > 0)) { ign2.push({ descricao: l.descricao, valor: l.valor, motivo: 'pagamento/estorno' }); return; }
          var cat = /IOF/.test(l.descricao) ? 'Taxas' : /Uber/i.test(l.descricao) ? 'Uber' : /Paobom/i.test(l.descricao) ? 'Lanches' : /Anthropic|Audible|Capcut/i.test(l.descricao) ? 'Assinaturas' : '';
          var di = l.data.split('/'), iso = di[2] + '-' + di[1] + '-' + di[0];
          its2.push({ id: 'n' + its2.length, origem: 'NU', data: l.data, descricao: l.descricao, original: l.original, valor: l.valor, parcela: l.parcela, pessoa: 'Trindade', categoria: cat,
            evento: l.parcela === '-' && iso >= '2026-11-02' && iso <= '2026-11-07' ? 'Viagem SJC' : '', sugestaoDe: cat ? (/IOF/.test(l.descricao) ? 'taxa' : 'palavra-chave: x') : null });
        });
        out.nu = { itens: its2, ignorados: ign2, total: r2(its2.reduce(function (s, i) { return s + i.valor; }, 0)) };
      }
      return demora(out, 700);
    }
    if (acao === 'lancarRevisao') {
      if (d.lembrar && d.lembrar.length) cfg.regrasAprendidas = cfg.regrasAprendidas.concat(d.lembrar);
      var gravadas = d.xp.concat(d.thuany, d.nu || []).map(function (i) { return i.chave; }); gravadas.forEach(function (k) { rasc.lancados[k] = 'L1'; }); if (rasc.progresso) { Object.keys(rasc.progresso).forEach(function (f) { rasc.progresso[f].lancados = 0; }); Object.keys(rasc.lancados).forEach(function (k) { var f = k.split('|')[0]; if (rasc.progresso[f]) rasc.progresso[f].lancados++; }); }
      return demora({ xp: d.xp.length ? { aba: 'ANO26', aGravar: d.xp.length, duplicados: [], total: r2(d.xp.reduce(function (s, i) { return s + i.valor; }, 0)), dicionario: { pendentes: [] } } : null,
        gravadas: gravadas, thuany: d.thuany.length ? { aba: 'Lançamentos26', aGravar: d.thuany.length, duplicados: [], totalFamilia: r2(d.thuany.filter(function (l) { return l.pessoa === 'Família'; }).reduce(function (s, i) { return s + i.valor; }, 0)), previa: d.thuany.map(function (l) { return { ficamParaAVirada: 0 }; }) } : null }, 900);
    }
    if (acao === 'fixosDoMes') return demora({ fixos: cfg.fixosCasa.map(function (f, i) { return Object.assign({}, f, { lancado: true, linha: 900 + i, estab: f.estab || f.nome, padrao: f.valor, valor: i === 0 ? 870 : f.valor }); }), luz: { pedir: cfg.luzPedirTodoMes, lancado: null, media12: 545.3 } });
    if (acao === 'estadoEmail') return demora(emailMock, 300);
    if (acao === 'configurarLeituraAuto') { emailMock.ligada = !!d.ligar; emailMock.proxima = d.ligar ? new Date(Date.now() + 2.5 * 3600000).toISOString() : null; return demora(Object.assign({}, emailMock, { checagem: d.ligar ? { achados: [] } : null }), 500); }
    if (acao === 'checarEmail') { emailMock.ultima = new Date().toISOString(); emailMock.lendo = [{ fonte: 'SAN', assunto: 'Fatura Santander', tentativas: 0 }]; luzEmailMock = { valor: 612.4, vencimento: '15/12/2026' };
      return demora({ achados: [{ fonte: 'NU', estado: 'jaTinha', mes: { ano: 2026, mes: 12 } }, { fonte: 'SAN', estado: 'fila' }, { fonte: 'LUZ', estado: 'lido', mes: { ano: 2026, mes: 12 } }], fila: 1 }, 2500); }
    if (acao === 'editarFixoDoMes') return demora({ ok: true, valor: d.valor });
    if (acao === 'lancarFixos') { if (d.luz) luzMock = { n: 1, valor: d.luz }; }
    if (acao === 'lancarFixos') return demora({ aGravar: cfg.fixosCasa.length - 2 + (d.luz ? 1 : 0), duplicados: [{}, {}] });
    if (acao === 'lancarManual') return demora({ aGravar: 1, duplicados: [] });
    if (acao === 'salvarConfig') { Object.keys(d).forEach(function (k) { cfg[k] = d[k]; }); return demora(cfg, 200); }
    return Promise.reject(new Error('Ação sem demonstração: ' + acao));
  };
})();
