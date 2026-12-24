const CHAVE_JUSTIFICATIVA = '__CHAVE_JUSTIFICATIVA__';

const VIEWS = ['resumo', 'tabelas', 'analise', 'indiretas', 'forecast', 'dre', 'drehist', 'fechamento', 'garantia', 'plano', 'onepage', 'dados'];
function mostrarView(view) {
    VIEWS.forEach(v => {
        document.getElementById('view-' + v).classList.toggle('ativo', v === view);
        document.getElementById('view-' + v).style.display = (v === view) ? 'block' : 'none';
        document.getElementById('btn-' + v).classList.toggle('active', v === view);
    });
    const seletor = document.getElementById('seletorSup');
    if (seletor) seletor.hidden = !(view === 'dre' || view === 'indiretas' || view === 'forecast');
    if (view === 'onepage' && typeof opDesenhar === 'function') opDesenhar();
    if (view === 'drehist') dhDesenhar();
}

// Filtros da DRE/Indiretas: superintendência, mês e referência (RF / SUP / ambos)
const ESTADO = { sup: 'TODAS', mes: null, ref: null };
function definirFiltros(parcial) {
    Object.assign(ESTADO, parcial || {});
    document.querySelectorAll('.sup-bloco').forEach(b => {
        b.style.display = (b.dataset.sup === ESTADO.sup && b.dataset.mes === ESTADO.mes) ? 'block' : 'none';
    });
    document.querySelectorAll('.prev-bloco, .sup-top-bloco').forEach(b => { b.style.display = (b.dataset.sup === ESTADO.sup) ? 'block' : 'none'; });
    // Destaques do mês: um quadro por SUP; em "Todas" aparecem todos
    document.querySelectorAll('.sup-dest').forEach(b => { b.style.display = (ESTADO.sup === 'TODAS' || b.dataset.sup === ESTADO.sup) ? '' : 'none'; });
    // Downloads (Excel) por superintendência: só o botão da SUP escolhida aparece
    document.querySelectorAll('.sup-dl').forEach(b => { b.style.display = (b.dataset.sup === ESTADO.sup) ? '' : 'none'; });
    // Aba Dados, memória do Forecast: acompanha a SUP do cabeçalho (o seletor próprio continua funcionando)
    document.querySelectorAll('.fc-seletor select').forEach(sel => {
        if (!Array.from(sel.options).some(o => o.value === ESTADO.sup)) return;
        sel.value = ESTADO.sup;
        sel.closest('.val-bloco').querySelectorAll('.fc-sup').forEach(b => { b.hidden = b.dataset.fcSup !== ESTADO.sup; });
    });
    aplicarSupNosGrupos();
    aplicarFontes();
    cortRecalcular(); cort3Recalcular();
    [['selSup', ESTADO.sup], ['selMes', ESTADO.mes], ['selRef', ESTADO.ref]].forEach(([id, v]) => {
        const el = document.getElementById(id); if (el && v) el.value = v;
    });
    desenharGraficosIndiretas();
    if (typeof garRedesenhar === 'function') garRedesenhar();
    if (typeof planoDesenhar === 'function') planoDesenhar();
    if (typeof orcGruposDesenhar === 'function') orcGruposDesenhar();
    if (typeof varCatDesenhar === 'function') varCatDesenhar();
    if (typeof conCatDesenhar === 'function') conCatDesenhar();
    if (typeof opDesenhar === 'function') opDesenhar();
    if (DH.dados) dhDesenhar();
}

// Superintendência nas abas por grupo (Resumo e Diretas): marca só os grupos da SUP escolhida (pela Localidade do cronograma)
let supGruposAplicada = null;
function aplicarSupNosGrupos() {
    if (ESTADO.sup === supGruposAplicada) return;           // só quando a SUP muda: não desfaz a escolha manual de grupos
    supGruposAplicada = ESTADO.sup;
    let mapa = {};
    try { mapa = JSON.parse(document.getElementById('info-filtros').textContent).grupoSup || {}; } catch (e) { /* sem mapa */ }
    const caixas = Array.from(document.querySelectorAll('.chk-grupo'));
    const daSup = (c) => ESTADO.sup === 'TODAS' || mapa[c.value] === ESTADO.sup;
    const algum = caixas.some(daSup);                       // SUP sem grupo conhecido: não esconde tudo
    let padrao = null;                                      // ainda no padrão: só os Liberados e Em Análise ficam marcados
    try { if (window.gruposAuto) padrao = gruposPadrao(); } catch (e) { padrao = null; }
    caixas.forEach(c => {
        const ok = !algum || daSup(c);
        c.checked = ok && (!padrao || padrao.has(normGrupo(c.value)));
        const rotulo = c.closest('label'); if (rotulo) rotulo.style.display = ok ? '' : 'none';
    });
    if (typeof filtrarPorGrupo === 'function' && document.getElementById('badgeFiltro')) filtrarPorGrupo();
}

// Referência = planilhas de orçado mostradas (ex.: "RF01T26|RF SUP" mostra as duas e a diferença entre elas)
function aplicarFontes() {
    const ref = ESTADO.ref || '';
    const soOrcados = ref.startsWith('cmp:');                 // compara RF com RF SUP, sem o realizado
    const chave = soOrcados ? ref.slice(4) : ref;
    const sel = chave.split('|').filter(Boolean);
    document.querySelectorAll('[data-src]').forEach(el => {
        const mostra = (!sel.length || sel.includes(el.dataset.src)) && !(soOrcados && el.dataset.tipo === 'dreal');
        el.style.display = mostra ? '' : 'none';
    });
    document.querySelectorAll('[data-real]').forEach(el => { el.style.display = soOrcados ? 'none' : ''; });
    document.querySelectorAll('[data-combo]').forEach(el => {
        el.style.display = (sel.length === 2 && el.dataset.combo.split('|').every(x => sel.includes(x))) ? '' : 'none';
    });
}

// Diretas: as tabelas de orçado por ciclo mostram só a planilha escolhida no seletor (Água e Esgoto)
function selecionarOrcadoCiclo(fonte) {
    document.querySelectorAll('.orc-ciclo-bloco').forEach(b => { b.hidden = b.dataset.orcCiclo !== fonte; });
    const sel = document.getElementById('selOrcCiclo'); if (sel && sel.value !== fonte) sel.value = fonte;
    configAlterada();
}

const CORES_CLASSES = ['#176b9c', '#16a5b8', '#1f8a70', '#d79b29', '#c94b4b', '#6b7a99'];
const fmtCompacto = v => v >= 1e6 ? (v / 1e6).toFixed(1).replace('.', ',') + ' mi' : v >= 1e3 ? (v / 1e3).toFixed(1).replace('.', ',').replace(',0', '') + ' mil' : Math.round(v).toLocaleString('pt-BR');

// Rótulos do gráfico de indiretas: valor dentro de cada faixa (se couber) e o total em cima da barra
const plugRotulosIndiretas = {
    id: 'rotulosIndiretas',
    afterDatasetsDraw(chart) {
        const { ctx } = chart; ctx.save(); ctx.textAlign = 'center';
        const n = chart.data.labels.length;
        for (let i = 0; i < n; i++) {
            let total = 0, topo = null, x = null;
            chart.data.datasets.forEach((ds, k) => {
                const barra = chart.getDatasetMeta(k).data[i], v = ds.data[i];
                total += v; x = barra.x;
                if (topo === null || barra.y < topo) topo = barra.y;
                if (v > 0 && Math.abs(barra.base - barra.y) >= 18) {
                    ctx.fillStyle = '#fff'; ctx.font = "600 11px 'Segoe UI', Arial, sans-serif"; ctx.textBaseline = 'middle';
                    ctx.fillText(fmtCompacto(v), barra.x, (barra.y + barra.base) / 2);
                }
            });
            ctx.fillStyle = '#102840'; ctx.font = "700 12px 'Segoe UI', Arial, sans-serif"; ctx.textBaseline = 'bottom';
            ctx.fillText('R$ ' + total.toLocaleString('pt-BR', { maximumFractionDigits: 0 }), x, topo - 6);
        }
        ctx.restore();
    }
};

function desenharGraficosIndiretas() {
    document.querySelectorAll('.sup-bloco').forEach(bloco => {
        if (bloco.style.display === 'none') return;
        bloco.querySelectorAll('canvas.canvas-indiretas').forEach(cv => {
            if (cv.dataset.pronto) return;
            if (typeof Chart === 'undefined') { cv.parentElement.style.display = 'none'; return; }
            const d = JSON.parse(cv.dataset.dados);
            cv.dataset.pronto = '1';
            new Chart(cv, {
                type: 'bar',
                plugins: [plugRotulosIndiretas],
                data: { labels: d.meses, datasets: d.series.map((s, i) => ({ label: s.classe, data: s.valores, backgroundColor: CORES_CLASSES[i % CORES_CLASSES.length], maxBarThickness: 110, borderWidth: 1, borderColor: '#fff' })) },
                options: { responsive: true, maintainAspectRatio: false, layout: { padding: { top: 26 } },
                    scales: { x: { stacked: true, grid: { display: false } },
                              y: { stacked: true, beginAtZero: true, grid: { color: '#e8eef3' }, ticks: { callback: v => fmtCompacto(v) } } },
                    plugins: { legend: { position: 'bottom', labels: { usePointStyle: true, pointStyle: 'rect', boxWidth: 10 } },
                               tooltip: { callbacks: { label: c => c.dataset.label + ': R$ ' + c.parsed.y.toLocaleString('pt-BR') } } } }
            });
        });
    });
}

// Tabelas longas (Top 100): mostra as primeiras linhas e um botão para ver todas
function recolherTabelasLongas() {
    document.querySelectorAll('table[class^="tabela-top100-"]').forEach(tabela => {
        const linhas = Array.from(tabela.querySelectorAll('tbody tr')), limite = 15;
        if (linhas.length <= limite || tabela.dataset.recolhido) return;
        tabela.dataset.recolhido = '1';
        const esconder = (sim) => linhas.forEach((tr, i) => { if (i >= limite) tr.style.display = sim ? 'none' : ''; });
        esconder(true);
        const botao = document.createElement('button');
        botao.type = 'button'; botao.className = 'btn-just btn-ver-todos'; botao.textContent = `Mostrar todos (${linhas.length})`;
        let aberto = false;
        botao.onclick = () => { aberto = !aberto; esconder(!aberto); botao.textContent = aberto ? `Mostrar só os ${limite} primeiros` : `Mostrar todos (${linhas.length})`; };
        (tabela.closest('.tabela-wrap') || tabela).insertAdjacentElement('afterend', botao);
    });
}

function toggleFiltro(event) {
    event.stopPropagation();
    document.getElementById('painelFiltro').classList.toggle('aberto');
}

document.addEventListener('click', function (e) {
    const painel = document.getElementById('painelFiltro');
    const botao = document.getElementById('btnFiltro');
    if (painel && !painel.contains(e.target) && (!botao || !botao.contains(e.target))) {
        painel.classList.remove('aberto');
    }
});

function marcarTodos(valor) {
    document.querySelectorAll('.chk-grupo').forEach(c => c.checked = valor);
    filtrarPorGrupo();
}

function envolverTabelasComScroll() {
    document.querySelectorAll('table').forEach(function (tabela) {
        if (tabela.id === 'tabela-dados-resumo') return;
        const pai = tabela.parentElement;
        if (pai && pai.classList.contains('tabela-wrap')) return;
        const wrap = document.createElement('div');
        wrap.className = 'tabela-wrap';
        pai.insertBefore(wrap, tabela);
        wrap.appendChild(tabela);
    });
}

function habilitarScrollTabelas() {
    document.querySelectorAll('.tabela-wrap').forEach(function (wrap) {
        if (wrap.dataset.scrollHabilitado) return;
        wrap.dataset.scrollHabilitado = "true";
        let isDown = false, startX, scrollLeft;
        wrap.addEventListener('mousedown', function (e) {
            isDown = true; wrap.classList.add('grabbing');
            startX = e.pageX - wrap.offsetLeft; scrollLeft = wrap.scrollLeft;
        });
        wrap.addEventListener('mouseleave', function () { isDown = false; wrap.classList.remove('grabbing'); });
        wrap.addEventListener('mouseup', function () { isDown = false; wrap.classList.remove('grabbing'); });
        wrap.addEventListener('mousemove', function (e) {
            if (!isDown) return;
            e.preventDefault();
            const x = e.pageX - wrap.offsetLeft;
            const walk = (x - startX) * 1.5;
            wrap.scrollLeft = scrollLeft - walk;
        });
        // sem tratamento de roda do mouse: a página continua rolando normalmente sobre a tabela (Shift+roda rola de lado)
    });
}

function filtrarPorGrupo() {
    const marcados = Array.from(document.querySelectorAll('.chk-grupo:checked')).map(c => c.value);
    document.getElementById('badgeFiltro').innerText = marcados.length;
    document.querySelectorAll('tr[data-grupo]').forEach(function (tr) {
        const grupo = tr.getAttribute('data-grupo');
        if (grupo === '') return;
        tr.style.display = marcados.includes(grupo) ? '' : 'none';
    });
    recalcularTotais();
    recalcularTotalAtivaCortada();
    recalcularMatrizGrupos();
    recalcularTabelaMinimo();
    recalcularKPIsResumo();
    refazTops();                                            // Top 100 refeito só com os grupos marcados
    sitlRecalcular();                                       // cards da Situação de lançamento
    cortRecalcular(); cort3Recalcular();                    // cortadas com consumo (mês e 3 meses)
    if (typeof garRedesenhar === 'function') garRedesenhar();   // aba Garantia (Top 1000, análise e resumo)
    if (typeof planoDesenhar === 'function') planoDesenhar();   // aba Plano de ação
    if (typeof orcGruposDesenhar === 'function') orcGruposDesenhar();   // aba Diretas: orçados por grupo
    if (typeof varCatDesenhar === 'function') varCatDesenhar();         // aba Análise: variação por categoria / cidade
    if (typeof conCatDesenhar === 'function') conCatDesenhar();         // aba Análise: consumo faturado por categoria, mês a mês
    if (typeof fechDesenhar === 'function') fechDesenhar();             // aba Fechamento (segue a SUP do cabeçalho)
    try { prevGruposAplicar(); prevRecalcularTodas(); } catch (e) { /* aba Forecast ainda não carregada */ }   // aba Forecast
    if (typeof opDesenhar === 'function') opDesenhar();         // aba One page
}

function recalcularTotais() {
    document.querySelectorAll('table.tabela-comparativo').forEach(function (tabela) {
        const marcados = Array.from(document.querySelectorAll('.chk-grupo:checked')).map(c => c.value);
        let fatAt=0, fatAnt=0, ecoAt=0, ecoAnt=0, volAt=0, volAnt=0, diasAtSoma=0, diasAntSoma=0, diasAtN=0, diasAntN=0;
        tabela.querySelectorAll('tbody tr[data-grupo]').forEach(function (tr) {
            const grupo = tr.getAttribute('data-grupo');
            if (grupo === '' || !marcados.includes(grupo)) return;
            fatAt += parseFloat(tr.getAttribute('data-fat-atual')) || 0;
            fatAnt += parseFloat(tr.getAttribute('data-fat-anterior')) || 0;
            ecoAt += parseFloat(tr.getAttribute('data-eco-atual')) || 0;
            ecoAnt += parseFloat(tr.getAttribute('data-eco-anterior')) || 0;
            volAt += parseFloat(tr.getAttribute('data-vol-atual')) || 0;
            volAnt += parseFloat(tr.getAttribute('data-vol-anterior')) || 0;
            // dias 0 = grupo sem leitura naquele mês: fica fora da média
            const dAt = parseFloat(tr.getAttribute('data-dias-atual')) || 0, dAnt = parseFloat(tr.getAttribute('data-dias-anterior')) || 0;
            if (dAt > 0) { diasAtSoma += dAt; diasAtN++; }
            if (dAnt > 0) { diasAntSoma += dAnt; diasAntN++; }
        });
        const linhaTotal = tabela.querySelector('tbody tr.linha-media');
        if (!linhaTotal) return;
        const vmAt = ecoAt ? volAt / ecoAt : 0;
        const vmAnt = ecoAnt ? volAnt / ecoAnt : 0;
        const tarAt = volAt ? fatAt / volAt : 0;
        const tarAnt = volAnt ? fatAnt / volAnt : 0;
        const ticAt = ecoAt ? fatAt / ecoAt : 0;
        const ticAnt = ecoAnt ? fatAnt / ecoAnt : 0;
        const diasAt = diasAtN ? diasAtSoma / diasAtN : 0;
        const diasAnt = diasAntN ? diasAntSoma / diasAntN : 0;

        function fmt(v, dec) {
            dec = dec || 0;
            return v.toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec });
        }
        function setCell(campo, valor, dec) {
            const el = linhaTotal.querySelector('[data-field="' + campo + '"]');
            if (el) el.innerText = fmt(valor, dec);
        }
        function setDelta(campo, valor, pct, dec) {
            const el = linhaTotal.querySelector('[data-field="' + campo + '"]');
            if (!el) return;
            const cor = valor < 0 ? '#C2560C' : '#05050D';
            el.style.color = cor;
            el.innerText = pct ? (valor * 100).toFixed(1).replace('.', ',') + '%' : fmt(valor, dec || 0);
        }

        setCell('dias-atual', diasAt, 1);
        setCell('dias-anterior', diasAnt, 1);
        setCell('fat-atual', fatAt);
        setCell('fat-anterior', fatAnt);
        setDelta('delta-fat', fatAt - fatAnt);
        setDelta('delta-pct-fat', fatAnt ? (fatAt - fatAnt) / fatAnt : 0, true);
        setCell('eco-atual', ecoAt);
        setCell('eco-anterior', ecoAnt);
        setDelta('delta-pct-eco', ecoAnt ? (ecoAt - ecoAnt) / ecoAnt : 0, true);
        setDelta('delta-eco', ecoAt - ecoAnt);
        setCell('vol-atual', volAt);
        setCell('vol-anterior', volAnt);
        setDelta('delta-pct-vol', volAnt ? (volAt - volAnt) / volAnt : 0, true);
        setDelta('delta-vol', volAt - volAnt);
        setCell('vm-atual', vmAt, 2);
        setCell('vm-anterior', vmAnt, 2);
        setDelta('delta-vm', vmAt - vmAnt, false, 2);
        setDelta('delta-pct-vm', vmAnt ? (vmAt - vmAnt) / vmAnt : 0, true);
        setCell('tar-atual', tarAt, 2);
        setCell('tar-anterior', tarAnt, 2);
        setDelta('delta-tar', tarAt - tarAnt, false, 2);
        setDelta('delta-pct-tar', tarAnt ? (tarAt - tarAnt) / tarAnt : 0, true);
        setCell('tic-atual', ticAt, 2);
        setCell('tic-anterior', ticAnt, 2);
        setDelta('delta-tic', ticAt - ticAnt, false, 2);
        setDelta('delta-pct-tic', ticAnt ? (ticAt - ticAnt) / ticAnt : 0, true);
    });
}

function recalcularTotalAtivaCortada() { document.querySelectorAll('table.tabela-ativa-cortada').forEach(recalcAtivaCortadaTabela); }   // versões "todas" e "só esgoto"
function recalcAtivaCortadaTabela(tabela) {
    const marcados = Array.from(document.querySelectorAll('.chk-grupo:checked')).map(c => c.value);
    let ativaAt=0, ativaAnt=0, cortAt=0, cortAnt=0;
    tabela.querySelectorAll('tr[data-grupo]').forEach(function (tr) {
        const grupo = tr.getAttribute('data-grupo');
        if (grupo === '' || !marcados.includes(grupo)) return;
        ativaAt += parseFloat(tr.getAttribute('data-ativa-atual')) || 0;
        ativaAnt += parseFloat(tr.getAttribute('data-ativa-anterior')) || 0;
        cortAt += parseFloat(tr.getAttribute('data-cortada-atual')) || 0;
        cortAnt += parseFloat(tr.getAttribute('data-cortada-anterior')) || 0;
    });
    function fmt(v) { return v.toLocaleString('pt-BR'); }
    const linhaTotal = tabela.querySelector('tr.linha-total');
    if (!linhaTotal) return;
    linhaTotal.querySelector('[data-field="ativa-atual"]').innerText = fmt(ativaAt);
    linhaTotal.querySelector('[data-field="ativa-anterior"]').innerText = fmt(ativaAnt);
    linhaTotal.querySelector('[data-field="cortada-atual"]').innerText = fmt(cortAt);
    linhaTotal.querySelector('[data-field="cortada-anterior"]').innerText = fmt(cortAnt);
    const deltaAtiva = ativaAt - ativaAnt;
    const deltaCort = cortAt - cortAnt;
    const elAtiva = linhaTotal.querySelector('[data-field="delta-ativa"]');
    const elCort = linhaTotal.querySelector('[data-field="delta-cortada"]');
    elAtiva.innerText = fmt(deltaAtiva);
    elAtiva.style.color = deltaAtiva < 0 ? '#C2560C' : '#05050D';
    elCort.innerText = fmt(deltaCort);
    elCort.style.color = deltaCort < 0 ? '#C2560C' : '#05050D';
}

function recalcularTabelaMinimo() { document.querySelectorAll('table.tabela-min-consumo').forEach(recalcMinimoTabela); }   // versões "todas" e "só esgoto"
function recalcMinimoTabela(tabela) {
    const marcados = Array.from(document.querySelectorAll('.chk-grupo:checked')).map(c => c.value);
    let acimaAt=0, acimaAnt=0, abaixoAt=0, abaixoAnt=0;
    tabela.querySelectorAll('tr[data-grupo]').forEach(function (tr) {
        const grupo = tr.getAttribute('data-grupo');
        if (grupo === '' || !marcados.includes(grupo)) return;
        acimaAt += parseFloat(tr.getAttribute('data-acima-atual')) || 0;
        acimaAnt += parseFloat(tr.getAttribute('data-acima-anterior')) || 0;
        abaixoAt += parseFloat(tr.getAttribute('data-abaixo-atual')) || 0;
        abaixoAnt += parseFloat(tr.getAttribute('data-abaixo-anterior')) || 0;
    });
    function fmt(v) { return v.toLocaleString('pt-BR'); }
    const linhaTotal = tabela.querySelector('tr.linha-total');
    if (!linhaTotal) return;
    linhaTotal.querySelector('[data-field="acima-atual"]').innerText = fmt(acimaAt);
    linhaTotal.querySelector('[data-field="acima-anterior"]').innerText = fmt(acimaAnt);
    linhaTotal.querySelector('[data-field="abaixo-atual"]').innerText = fmt(abaixoAt);
    linhaTotal.querySelector('[data-field="abaixo-anterior"]').innerText = fmt(abaixoAnt);
    const deltaAcima = acimaAt - acimaAnt;
    const deltaAbaixo = abaixoAt - abaixoAnt;
    const elAcima = linhaTotal.querySelector('[data-field="delta-acima"]');
    const elAbaixo = linhaTotal.querySelector('[data-field="delta-abaixo"]');
    elAcima.innerText = fmt(deltaAcima);
    elAcima.style.color = deltaAcima < 0 ? '#C2560C' : '#1A2740';
    elAbaixo.innerText = fmt(deltaAbaixo);
    elAbaixo.style.color = deltaAbaixo > 0 ? '#C2560C' : '#1A2740';
}

function recalcularMatrizGrupos() { document.querySelectorAll('table.tabela-matriz-grupo').forEach(recalcMatrizTabela); }   // versões "todas" e "só esgoto"
function recalcMatrizTabela(tabela) {
    const marcados = Array.from(document.querySelectorAll('.chk-grupo:checked')).map(c => c.value);
    let totalGeral = 0;
    const totalPorColuna = {};
    tabela.querySelectorAll('tbody tr[data-grupo]').forEach(function (tr) {
        const grupoOrigem = tr.getAttribute('data-grupo');
        const visivel = marcados.includes(grupoOrigem) || grupoOrigem === '';
        tr.style.display = visivel ? '' : 'none';
        let totalLinha = 0;
        tr.querySelectorAll('td[data-destino]').forEach(function (td) {
            const destino = td.getAttribute('data-destino');
            const valor = parseFloat(td.getAttribute('data-valor')) || 0;
            if (!marcados.includes(destino) && destino !== 'Sem Faturamento Atual') return;
            if (!visivel) return;
            totalLinha += valor;
            totalPorColuna[destino] = (totalPorColuna[destino] || 0) + valor;
            totalGeral += valor;
        });
        const elTotalLinha = tr.querySelector('[data-field="total-linha"]');
        if (elTotalLinha) elTotalLinha.innerText = totalLinha.toLocaleString('pt-BR');
    });
    tabela.querySelectorAll('[data-field="total-coluna"]').forEach(function (td) {
        const destino = td.getAttribute('data-destino');
        const valor = totalPorColuna[destino] || 0;
        td.innerText = valor.toLocaleString('pt-BR');
    });
    const elTotalGeral = tabela.querySelector('[data-field="total-geral"]');
    if (elTotalGeral) elTotalGeral.innerText = totalGeral.toLocaleString('pt-BR');
}

function recalcularKPIsResumo() {
    const marcados = Array.from(document.querySelectorAll('.chk-grupo:checked')).map(c => c.value);
    const tabelaResumo = document.getElementById('tabela-dados-resumo');
    if (!tabelaResumo) return;
    let fatAt=0, fatAnt=0, ecoAt=0, ecoAnt=0, volFatAt=0, volFatAnt=0, acimaAt=0, acimaAnt=0;
    let fatAguaAt=0, fatAguaAnt=0, fatEsgotoAt=0, fatEsgotoAnt=0, diasAt=0, diasAnt=0, diasAtN=0, diasAntN=0;
    tabelaResumo.querySelectorAll('tr[data-grupo]').forEach(function (tr) {
        const grupo = tr.getAttribute('data-grupo');
        if (!marcados.includes(grupo)) return;
        const dAt = parseFloat(tr.getAttribute('data-dias-atual')) || 0, dAnt = parseFloat(tr.getAttribute('data-dias-anterior')) || 0;
        if (dAt > 0) { diasAt += dAt; diasAtN++; }               // grupo sem leitura no mês não entra na média
        if (dAnt > 0) { diasAnt += dAnt; diasAntN++; }
        fatAt += parseFloat(tr.getAttribute('data-fat-atual')) || 0;
        fatAnt += parseFloat(tr.getAttribute('data-fat-anterior')) || 0;
        ecoAt += parseFloat(tr.getAttribute('data-eco-atual')) || 0;
        ecoAnt += parseFloat(tr.getAttribute('data-eco-anterior')) || 0;
        volFatAt += parseFloat(tr.getAttribute('data-volfat-atual')) || 0;
        volFatAnt += parseFloat(tr.getAttribute('data-volfat-anterior')) || 0;
        acimaAt += parseFloat(tr.getAttribute('data-acima-atual')) || 0;
        acimaAnt += parseFloat(tr.getAttribute('data-acima-anterior')) || 0;
        fatAguaAt += parseFloat(tr.getAttribute('data-fatagua-atual')) || 0;
        fatAguaAnt += parseFloat(tr.getAttribute('data-fatagua-anterior')) || 0;
        fatEsgotoAt += parseFloat(tr.getAttribute('data-fatesgoto-atual')) || 0;
        fatEsgotoAnt += parseFloat(tr.getAttribute('data-fatesgoto-anterior')) || 0;
    });
    // Card "Dias de leitura (média)": só os grupos marcados (segue o filtro de grupos e de Superintendência)
    const mDiasAt = diasAtN ? diasAt / diasAtN : 0, mDiasAnt = diasAntN ? diasAnt / diasAntN : 0;
    const fmtDias = v => v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const elDAt = document.querySelector('[data-field="dias-media-atual"]');
    if (elDAt) {
        elDAt.innerText = fmtDias(mDiasAt);
        document.querySelector('[data-field="dias-media-anterior"]').innerText = fmtDias(mDiasAnt);
        const elDelta = document.querySelector('[data-field="dias-media-delta"]');
        elDelta.innerText = 'Δ ' + fmtDias(mDiasAt - mDiasAnt) + ' dias';
        elDelta.style.color = (mDiasAt - mDiasAnt) < 0 ? '#C2560C' : '#1A2740';
    }
    const tarifaAt = volFatAt ? fatAt / volFatAt : 0;
    const tarifaAnt = volFatAnt ? fatAnt / volFatAnt : 0;
    const vmAt = ecoAt ? volFatAt / ecoAt : 0;
    const vmAnt = ecoAnt ? volFatAnt / ecoAnt : 0;
    const ticketAt = ecoAt ? fatAt / ecoAt : 0;
    const ticketAnt = ecoAnt ? fatAnt / ecoAnt : 0;

    function fmtNum(v, dec) {
        dec = dec || 0;
        return v.toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    }
    function fmtMoeda(v) { return 'R$ ' + fmtNum(v, 2); }

    function setKpi(field, valorAtual, valorAnterior, opcoes) {
        opcoes = opcoes || {};
        const dec = opcoes.dec || 0;
        const sufixo = opcoes.sufixo || '';
        const moeda = opcoes.moeda || false;
        const elValor = document.querySelector('[data-field="' + field + '-valor"]');
        const elDelta = document.querySelector('[data-field="' + field + '-delta"]');
        if (!elValor) return;
        elValor.innerText = (moeda ? fmtMoeda(valorAtual) : fmtNum(valorAtual, dec) + sufixo);
        if (elDelta) {
            const delta = valorAtual - valorAnterior;
            const pct = valorAnterior ? (delta / valorAnterior * 100) : 0;
            const cor = delta < 0 ? '#C2560C' : '#1A2740';
            const seta = delta < 0 ? '▼' : '▲';
            elDelta.innerText = seta + ' ' + Math.abs(pct).toFixed(1).replace('.', ',') + '% vs mês anterior';
            elDelta.style.color = cor;
            const card = elDelta.closest('.kpi-card');
            if (card) card.classList.toggle('negativo', delta < 0);
        }
    }

    setKpi('fattotal', fatAguaAt + fatEsgotoAt, fatAguaAnt + fatEsgotoAnt, { moeda: true });
    setKpi('fatagua', fatAguaAt, fatAguaAnt, { moeda: true });
    setKpi('fatesgoto', fatEsgotoAt, fatEsgotoAnt, { moeda: true });
    setKpi('eco', ecoAt, ecoAnt);
    setKpi('vol', volFatAt, volFatAnt, { sufixo: ' m³' });
    setKpi('volfat', volFatAt, volFatAnt, { sufixo: ' m³' });
    setKpi('tarifa', tarifaAt, tarifaAnt, { moeda: true });
    setKpi('vm', vmAt, vmAnt, { sufixo: ' m³', dec: 2 });
    setKpi('ticket', ticketAt, ticketAnt, { moeda: true });
    setKpi('acima', acimaAt, acimaAnt);

    if (window.graficoFaturamentoChart && window.dadosGraficoOriginal) {
        const chart = window.graficoFaturamentoChart;
        const original = window.dadosGraficoOriginal;
        const novosLabels = [], novosAtuais = [], novosAnteriores = [], novasCores = [];
        original.labels.forEach(function (label, idx) {
            if (marcados.includes(label)) {
                novosLabels.push(label);
                novosAtuais.push(original.atual[idx]);
                novosAnteriores.push(original.anterior[idx]);
                if (original.cores) novasCores.push(original.cores[idx]);
            }
        });
        chart.data.labels = novosLabels;
        chart.data.datasets[1].data = novosAtuais;
        chart.data.datasets[0].data = novosAnteriores;
        if (original.cores) chart.data.datasets[1].backgroundColor = novasCores;   // cor de alerta acompanha o grupo
        // poucos grupos: estreita o espaço de cada grupo para as barras não ficarem largas demais (o par fica junto)
        const espaco = Math.min(0.65, 0.12 + 0.1 * novosLabels.length);
        chart.data.datasets.forEach(ds => { ds.categoryPercentage = espaco; });
        // escala refeita só com os grupos filtrados (antes ficava presa ao maior valor de todos os grupos)
        const maximo = Math.max(0, ...novosAtuais, ...novosAnteriores);
        if (chart.options.scales && chart.options.scales.y) {
            chart.options.scales.y.suggestedMax = maximo * 1.2;
            delete chart.options.scales.y.max;
        }
        chart.update();
    }
}

function configurarTooltipGrafico() {
    if (!window.graficoFaturamentoChart) return;
    const chart = window.graficoFaturamentoChart;
    if (!chart.options.plugins) chart.options.plugins = {};
    chart.options.plugins.tooltip = {
        enabled: true, backgroundColor: '#05050D', titleColor: '#FFFFFF', bodyColor: '#FFFFFF',
        borderColor: '#394D73', borderWidth: 1, padding: 12, cornerRadius: 8,
        titleFont: { size: 13, weight: 'bold' }, bodyFont: { size: 12 }, displayColors: true,
        callbacks: {
            title: function(context) { return 'Grupo ' + context[0].label; },
            label: function(context) {
                return context.dataset.label + ': R$ ' + context.parsed.y.toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2});
            },
            afterBody: function(context) {
                if (context.length < 2) return [];
                const valorAnterior = context[0].parsed.y;
                const valorAtual = context[1].parsed.y;
                const diferenca = valorAtual - valorAnterior;
                const percentual = valorAnterior !== 0 ? (diferenca / valorAnterior) * 100 : 0;
                const sinal = diferenca >= 0 ? '+' : '';
                const seta = diferenca >= 0 ? '▲' : '▼';
                return ['', '───────────────',
                    seta + ' Diferença: ' + sinal + 'R$ ' + diferenca.toLocaleString('pt-BR', {minimumFractionDigits: 2}),
                    seta + ' Variação: ' + sinal + percentual.toFixed(1).replace('.', ',') + '%'];
            }
        }
    };
    chart.update();
}

// Justificativas: guardadas neste navegador e, quando o relatório é aberto pelo site com a pasta conectada, também no
// arquivo justificativas_relatorio.json da pasta (sincronizada com o SharePoint) — a cópia da pasta vale para todos.
function justCompartilhada() {
    try { const p = window.parent; if (p && p !== window && p.justificativasCompartilhadas && p.justificativasCompartilhadas.disponivel()) return p.justificativasCompartilhadas; }
    catch (e) { /* relatório aberto fora do site */ }
    const c = ajustesCopia();                              // cópia salva para o celular: lê os ajustes embutidos
    return c ? { disponivel: () => true, pasta: COPIA_LEITURA.pasta, ler: async () => c.justificativas || {},
                 gravar: async () => ({ ok: false, motivo: COPIA_MOTIVO }) } : null;
}
// Relatorio_Faturamento.html (cópia que o site grava na pasta para abrir no celular) traz os ajustes do momento em
// <script id="ajustes-copia">: sem a pasta, o relatório usa esses ajustes, só para leitura.
const COPIA_MOTIVO = 'relatório salvo, somente leitura — altere no computador com a pasta conectada';
function ajustesCopia() {
    if (ajustesCopia.v) return ajustesCopia.v;
    const el = document.getElementById('ajustes-copia');
    if (!el) return null;
    try { ajustesCopia.v = JSON.parse(el.textContent); ajustesCopia.salvo = el.dataset.salvo || ''; } catch (e) { return null; }
    return ajustesCopia.v;
}
const COPIA_LEITURA = {
    disponivel: () => true,
    pasta: () => 'relatório salvo' + (ajustesCopia.salvo ? ' em ' + new Date(ajustesCopia.salvo).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : ''),
    ler: async () => ajustesCopia(),
    atualizar: async () => ({ ok: false, motivo: COPIA_MOTIVO }),
};
function justStatus(texto, erro) {
    const el = document.getElementById('statusJust');
    if (!el) return;
    el.textContent = texto; el.classList.toggle('status-just-erro', !!erro);
}
const quandoJust = (iso) => { try { return new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }); } catch (e) { return ''; } };
let justAtualizado = null;
function limparHtmlJust(html) {           // sem os botões de remover (são recriados ao carregar)
    const d = document.createElement('div'); d.innerHTML = html;
    d.querySelectorAll('.btn-remover-item').forEach(b => b.remove());
    d.querySelectorAll('[contenteditable]').forEach(e => e.removeAttribute('contenteditable'));
    return d.innerHTML;
}
async function lerJustificativasDaPasta() {
    const comp = justCompartilhada();
    if (!comp) { justStatus('Salvas só neste navegador (abra o relatório pelo site com a pasta do SharePoint conectada para compartilhar).'); return; }
    const lista = document.getElementById('lista-justificativas');
    if (lista.classList.contains('modo-edicao')) return;                 // não atropela quem está editando
    const dados = await comp.ler();
    if (!dados) { justStatus('Não foi possível ler as justificativas da pasta; usando as deste navegador.', true); return; }
    const item = dados[CHAVE_JUSTIFICATIVA];
    if (item && item.atualizado !== justAtualizado) {
        if (justAtualizado !== null && typeof avisoNuvem === 'function') avisoNuvem('Justificativas: atualizadas com alterações salvas por outra pessoa');
        lista.innerHTML = item.html;
        localStorage.setItem(CHAVE_JUSTIFICATIVA, item.html);
        justAtualizado = item.atualizado;
        justPreparar();
    }
    justStatus(item ? `Compartilhadas na pasta "${comp.pasta()}" · atualizadas em ${quandoJust(item.atualizado)}`
                    : `Compartilhadas na pasta "${comp.pasta()}" · ainda não salvas por ninguém neste mês`);
}

function carregarJustificativas() {
    const salvo = localStorage.getItem(CHAVE_JUSTIFICATIVA);
    if (salvo) document.getElementById('lista-justificativas').innerHTML = salvo;
    justPreparar();
    lerJustificativasDaPasta();
    setInterval(lerJustificativasDaPasta, 60000);                         // vê o que os outros salvaram sem recarregar
}

async function salvarJustificativas() {
    justLimparVazios();
    const conteudo = limparHtmlJust(document.getElementById('lista-justificativas').innerHTML);
    localStorage.setItem(CHAVE_JUSTIFICATIVA, conteudo);
    const comp = justCompartilhada();
    if (!comp) return;
    justStatus('Salvando na pasta…');
    const r = await comp.gravar(CHAVE_JUSTIFICATIVA, conteudo);
    if (r.ok) { justAtualizado = r.atualizado; justStatus(`Salvas na pasta "${comp.pasta()}" em ${quandoJust(r.atualizado)} — todos que abrirem a pasta verão`); }
    else justStatus(`Salvas só neste navegador: ${r.motivo}`, true);
    marcaNuvem('Justificativas', r);
    return r.ok;
}

function toggleEdicaoJustificativa() {
    const lista = document.getElementById('lista-justificativas');
    const btn = document.getElementById('btnEditarJust');
    const emEdicao = lista.classList.contains('modo-edicao');
    if (emEdicao) {
        lista.classList.remove('modo-edicao');
        lista.querySelectorAll('.jg-txt, :scope > p').forEach(p => p.contentEditable = false);
        btn.innerText = 'Editar';
        salvarJustificativas();
    } else {
        lista.classList.add('modo-edicao');
        lista.querySelectorAll('.jg-txt, :scope > p').forEach(p => p.contentEditable = true);
        btn.innerText = 'Salvar';
    }
}

function adicionarJustificativa() {
    const lista = document.getElementById('lista-justificativas');
    const sug = justInfo().grupos.slice(0, 12).join(', ') + (justInfo().grupos.length > 12 ? '…' : '');
    let g = prompt(`Grupo da justificativa${sug ? ' (' + sug + ')' : ''}.\nDeixe em branco para uma observação geral.`, '');
    if (g === null) return;
    g = g.trim().replace(/^grupo\s*/i, '');
    const chave = g ? normGrupo(g) : '';
    g = justInfo().grupos.find((x) => normGrupo(x) === chave) || g;      // "5" → "05", como o grupo aparece no relatório
    let bloco = Array.from(lista.querySelectorAll('.jg')).find((b) => (b.dataset.grupo ? normGrupo(b.dataset.grupo) : '') === chave);
    if (!bloco) {
        bloco = justBloco(g, '', '');
        const depois = Array.from(lista.querySelectorAll('.jg')).find((b) => b.dataset.grupo && g && justOrdem(b.dataset.grupo) > justOrdem(g));
        lista.insertBefore(bloco, depois || null);
        justPreparar();
    }
    if (!lista.classList.contains('modo-edicao')) toggleEdicaoJustificativa();
    else bloco.querySelectorAll('.jg-txt').forEach((t) => { t.contentEditable = true; });
    const alvo = Array.from(bloco.querySelectorAll('.jg-txt')).find((t) => !t.textContent.trim()) || bloco.querySelector('.jg-txt');
    if (alvo) { alvo.focus(); bloco.scrollIntoView({ block: 'nearest' }); }
}

function limparJustificativas() {
    if (!confirm('Remover todas as justificativas? Esta ação não pode ser desfeita.')) return;
    document.getElementById('lista-justificativas').innerHTML = '';
    salvarJustificativas();
}

// Justificativas por grupo, com água e esgoto separados (esgoto só nos grupos que têm esgoto no mês).
// Cada grupo é um bloco .jg[data-grupo] com colunas .jg-col[data-serv="agua"|"esgoto"]; o HTML salvo na pasta é esse.
// Texto no formato antigo (parágrafos "<strong>Grupo 501:</strong> ...") vira a coluna de água do grupo.
let JUST_INFO = null;
function justInfo() {                                     // lida na primeira vez que precisa (o script roda antes do card)
    if (JUST_INFO) return JUST_INFO;
    try {
        const j = JSON.parse(document.getElementById('just-grupos').textContent);
        JUST_INFO = { grupos: j.grupos || [], esgoto: new Set((j.esgoto || []).map((g) => normGrupo(g))) };
    } catch (e) { return { grupos: [], esgoto: new Set() }; }
    return JUST_INFO;
}
const justOrdem = (g) => { const n = parseFloat(String(g).replace(',', '.')); return isNaN(n) ? Infinity : n; };
const JUST_SERV = { agua: ['r-agua', '💧 Água', 'água'], esgoto: ['r-esg', 'Esgoto', 'esgoto'] };
function justBloco(g, agua, esgoto) {
    const temEsg = !!g && (justInfo().esgoto.has(normGrupo(g)) || !!String(esgoto || '').trim());
    const col = (s, h) => `<div class="jg-col" data-serv="${s}">`
        + (g ? `<span class="jg-rot ${JUST_SERV[s][0]}">${JUST_SERV[s][1]}</span>` : '')
        + `<div class="jg-txt" data-vazio="${g ? `Sem justificativa de ${JUST_SERV[s][2]} para este grupo — clique em Editar para escrever.` : 'Clique em Editar para escrever.'}">${h || ''}</div></div>`;
    const b = document.createElement('div');
    b.className = 'jg'; b.dataset.grupo = g;
    b.innerHTML = `<div class="jg-tit"><span>${g ? 'Grupo ' + garEscJust(g) : 'Observações gerais'}</span><small>${g ? (temEsg ? 'água e esgoto' : 'somente água') : ''}</small></div>`
        + `<div class="jg-cols${temEsg ? '' : ' um'}">${col('agua', agua)}${temEsg ? col('esgoto', esgoto) : ''}</div>`;
    return b;
}
const garEscJust = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function justConverterAntigo(lista) {
    const blocos = new Map(), ordem = [];
    const pega = (g) => { if (!blocos.has(g)) { blocos.set(g, { agua: [], esgoto: [] }); ordem.push(g); } return blocos.get(g); };
    Array.from(lista.childNodes).forEach((n) => {
        if (n.nodeType === 3) { if (n.textContent.trim()) pega('').agua.push(garEscJust(n.textContent.trim())); return; }
        if (n.nodeType !== 1) return;
        n.querySelectorAll('.btn-remover-item').forEach((x) => x.remove());
        if (!n.textContent.trim()) return;
        const forte = n.querySelector('strong, b'), rot = forte ? forte.textContent : '';
        const m = rot.match(/grupo\s*([\w.\-]+)/i);
        if (!m) { pega('').agua.push(n.innerHTML.trim()); return; }
        forte.remove();
        const corpo = n.innerHTML.replace(/^\s*(:|-|–)?\s*/, '').trim();
        const soEsgoto = /esgoto/i.test(rot) && !/[áa]gua/i.test(rot);
        pega(m[1])[soEsgoto ? 'esgoto' : 'agua'].push(corpo);
    });
    lista.innerHTML = '';
    ordem.sort((a, b) => (a === '' ? 1 : b === '' ? -1 : justOrdem(a) - justOrdem(b)))
        .forEach((g) => { const x = blocos.get(g); lista.appendChild(justBloco(g, x.agua.join('<br>'), x.esgoto.join('<br>'))); });
}
function justPreparar() {
    const lista = document.getElementById('lista-justificativas'); if (!lista) return;
    if (!lista.querySelector('.jg') && lista.textContent.trim()) justConverterAntigo(lista);
    lista.querySelectorAll('.jg').forEach((b) => {           // grupo com esgoto que ainda não tem a coluna (ex.: salvo antes)
        const g = b.dataset.grupo;
        if (g && justInfo().esgoto.has(normGrupo(g)) && !b.querySelector('[data-serv="esgoto"]')) {
            const novo = justBloco(g, b.querySelector('[data-serv="agua"] .jg-txt')?.innerHTML || '', '');
            b.replaceWith(novo); b = novo;
        }
        const tit = b.querySelector('.jg-tit');
        if (tit && !tit.querySelector('.btn-remover-item')) {
            const r = document.createElement('button');
            r.type = 'button'; r.className = 'btn-remover-item'; r.title = 'Remover este grupo das justificativas';
            r.onclick = () => { if (confirm(`Remover as justificativas do ${tit.querySelector('span').textContent}?`)) { r.closest('.jg').remove(); salvarJustificativas(); } };
            tit.appendChild(r);
        }
        if (lista.classList.contains('modo-edicao')) b.querySelectorAll('.jg-txt').forEach((t) => { t.contentEditable = true; });
    });
}
function justLimparVazios() {                             // texto apagado no editor deixa <br> — volta a ficar vazio
    document.querySelectorAll('#lista-justificativas .jg-txt').forEach((t) => { if (!t.textContent.trim() && !t.querySelector('img')) t.innerHTML = ''; });
}
const aplicarBotoesRemover = justPreparar;

document.addEventListener('DOMContentLoaded', function () {
    mostrarView('resumo');
    try { const inf = JSON.parse(document.getElementById('info-filtros').textContent); ESTADO.mes = inf.mesAtual; ESTADO.ref = inf.refPadrao; } catch (e) { /* sem filtros */ }
    definirFiltros();
    envolverTabelasComScroll();
    habilitarScrollTabelas();
    recolherTabelasLongas();
    filtrarPorGrupo();
    configurarTooltipGrafico();
    carregarJustificativas();
});

// CSV (";", aspas no padrão do pandas) só com as linhas cuja coluna Superintendência é `sup`; null se não houver a coluna
function filtraCsvPorSup(texto, sup) { return filtraCsv(texto, { 'Superintendência': sup }); }

// CSV só com as linhas em que cada coluna de `filtros` ({coluna: valor}) tem o valor pedido; null se faltar alguma coluna
function filtraCsv(texto, filtros) {
    const bom = texto.charCodeAt(0) === 0xFEFF ? '\uFEFF' : '';
    if (bom) texto = texto.slice(1);
    const registros = [];                                   // quebra de linha dentro de aspas não separa registros
    let ini = 0, aspas = false;
    for (let i = 0; i < texto.length; i++) {
        const c = texto.charCodeAt(i);
        if (c === 34) aspas = !aspas;
        else if (c === 10 && !aspas) { registros.push(texto.slice(ini, i)); ini = i + 1; }
    }
    if (ini < texto.length) registros.push(texto.slice(ini));
    const campos = (r) => {                                 // campos do registro (sem as aspas)
        const out = []; let atual = '', q = false;
        for (let i = 0; i < r.length; i++) {
            const c = r[i];
            if (c === '"') { if (q && r[i + 1] === '"') { atual += '"'; i++; } else q = !q; }
            else if (c === ';' && !q) { out.push(atual); atual = ''; }
            else if (c !== '\r' || q) atual += c;
        }
        out.push(atual);
        return out;
    };
    if (!registros.length) return null;
    const cab = campos(registros[0]);
    const conds = Object.keys(filtros).map(nome => [cab.indexOf(nome), filtros[nome] instanceof Set ? filtros[nome] : String(filtros[nome])]);
    if (conds.some(([col]) => col < 0)) return null;
    const linhas = registros.slice(1).filter(r => {
        if (!r) return false;
        const f = campos(r);
        return conds.every(([col, v]) => v instanceof Set ? v.has(normGrupo(f[col] || '')) : (f[col] || '').trim() === v);
    });
    return bom + [registros[0]].concat(linhas).join('\n') + '\n';
}

// ===== Filtro de grupos nas tabelas e downloads de Top 100, Situação de lançamento e Sem faturamento =====
function normGrupo(v) {                                     // '514', '514.0', ' 05 ' → '514', '5' (como chave_grupo no Python)
    const t = String(v == null ? '' : v).trim();
    return /^\d+(\.0+)?$/.test(t) ? String(parseInt(t, 10)) : t;
}

// Set dos grupos marcados, ou null quando nenhum grupo visível (da SUP escolhida) está desmarcado
function gruposFiltro() {
    const caixas = Array.from(document.querySelectorAll('.chk-grupo'));
    if (!caixas.length) return null;
    const visiveis = caixas.filter(c => { const l = c.closest('label'); return !l || l.style.display !== 'none'; });
    if (!visiveis.some(c => !c.checked)) return null;
    return new Set(caixas.filter(c => c.checked).map(c => normGrupo(c.value)));
}

function lerJson(id) {
    if (!lerJson.cache) lerJson.cache = {};
    if (!(id in lerJson.cache)) {
        const el = document.getElementById(id);
        try { lerJson.cache[id] = el ? JSON.parse(el.textContent) : null; } catch (e) { lerJson.cache[id] = null; }
    }
    return lerJson.cache[id];
}

const fmtBR = (v, dec) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: dec || 0, maximumFractionDigits: dec || 0 });

function csvDe(colunas, linhas) {                           // CSV ";" com vírgula decimal (abre direto no Excel)
    const cel = v => {
        if (v === null || v === undefined) return '';
        if (typeof v === 'number') return String(v).replace('.', ',');
        const t = String(v);
        return /[;"\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
    };
    return '\uFEFF' + [colunas.map(cel).join(';')].concat(linhas.map(l => l.map(cel).join(';'))).join('\n') + '\n';
}

function baixarTexto(texto, nome) {
    const url = URL.createObjectURL(new Blob([texto], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// ===== Excel (.xlsx) gerado aqui no navegador, sem biblioteca: um ZIP com os XML da planilha (uma aba, cabeçalho em
// negrito e congelado, filtro). Números viram números de verdade (somam no Excel); códigos (matrícula, ligação, CPF…) e
// valores com zero à esquerda ficam como texto. O ZIP sai comprimido (CompressionStream) onde o navegador permite.
const XLSX_MAX_LINHAS = 1048575;                   // limite de linhas de uma aba do Excel (fora o cabeçalho)
const XLSX_COL_TEXTO = /liga[cç][aã]o|matr[ií]cula|^lig$|c[oó]d|cpf|cnpj|inscri|telefone|celular|^cep|documento|hidr[oô]metro|^rota$|o\.?\s?s\.?$|^n[º°.]?\s*(da\s+)?o\.?s/i;
const XLSX_CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function xlsxCrc(crc, b) { let c = crc ^ 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = XLSX_CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
const xlsxEsc = (t) => String(t).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function xlsxColuna(i) { let s = ''; i++; while (i > 0) { const r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26); } return s; }
// texto "1234,56" / "1.234,56" / "-12" (como nas bases e no analítico) → número; o resto continua texto
function xlsxNumero(v) {
    const t = String(v).trim();
    if (!/^-?(\d{1,15}|\d{1,3}(\.\d{3})+)(,\d+)?$/.test(t)) return null;
    if (/^-?0\d/.test(t)) return null;                                      // zero à esquerda (código): texto
    const n = parseFloat(t.replace(/\./g, '').replace(',', '.'));
    return isFinite(n) ? n : null;
}
async function xlsxZipEntrada(nome, partes) {
    const enc = new TextEncoder();
    let crc = 0, tam = 0, cs = null;
    try { cs = typeof CompressionStream !== 'undefined' ? new CompressionStream('deflate-raw') : null; } catch (e) { cs = null; }
    const cru = [], w = cs ? cs.writable.getWriter() : null, saida = cs ? new Response(cs.readable).arrayBuffer() : null;
    for (const p of partes) {
        const b = enc.encode(p); crc = xlsxCrc(crc, b); tam += b.length;
        if (w) await w.write(b); else cru.push(b);
    }
    let dados;
    if (w) { await w.close(); dados = new Uint8Array(await saida); }
    else { dados = new Uint8Array(tam); let o = 0; cru.forEach((b) => { dados.set(b, o); o += b.length; }); }
    return { nome: enc.encode(nome), crc, tam, dados, metodo: w ? 8 : 0 };
}
function xlsxZip(entradas) {
    const partes = [], central = []; let pos = 0;
    entradas.forEach((e) => {
        const h = new DataView(new ArrayBuffer(30));
        h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, e.metodo, true);
        h.setUint16(10, 0, true); h.setUint16(12, 0x21, true);           // hora/data fixas (01/01/1980)
        h.setUint32(14, e.crc, true); h.setUint32(18, e.dados.length, true); h.setUint32(22, e.tam, true);
        h.setUint16(26, e.nome.length, true); h.setUint16(28, 0, true);
        const c = new DataView(new ArrayBuffer(46));
        c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, e.metodo, true);
        c.setUint16(12, 0, true); c.setUint16(14, 0x21, true); c.setUint32(16, e.crc, true); c.setUint32(20, e.dados.length, true); c.setUint32(24, e.tam, true);
        c.setUint16(28, e.nome.length, true); c.setUint32(42, pos, true);
        partes.push(new Uint8Array(h.buffer), e.nome, e.dados); central.push(new Uint8Array(c.buffer), e.nome);
        pos += 30 + e.nome.length + e.dados.length;
    });
    const tamCentral = central.reduce((t, b) => t + b.length, 0), fim = new DataView(new ArrayBuffer(22));
    fim.setUint32(0, 0x06054b50, true); fim.setUint16(8, entradas.length, true); fim.setUint16(10, entradas.length, true);
    fim.setUint32(12, tamCentral, true); fim.setUint32(16, pos, true);
    return new Blob([...partes, ...central, new Uint8Array(fim.buffer)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
async function xlsxDe(colunas, linhas, aba) {
    const nc = colunas.length, letras = colunas.map((c, i) => xlsxColuna(i));
    const texto = colunas.map((c) => XLSX_COL_TEXTO.test(String(c).trim()));
    // largura de cada coluna: o maior entre o cabeçalho e as 300 primeiras linhas (limitada)
    const larg = colunas.map((c) => String(c).length + 2);
    linhas.slice(0, 300).forEach((l) => l.forEach((v, i) => { if (i < nc && v != null) larg[i] = Math.max(larg[i], String(v).length + 1); }));
    const cel = (v, ref, i) => {
        if (v === null || v === undefined || v === '') return '';
        let n = typeof v === 'number' ? v : (typeof v === 'boolean' || texto[i] ? null : xlsxNumero(v));
        if (n !== null && isFinite(n)) return `<c r="${ref}"${Number.isInteger(n) ? '' : ' s="2"'}><v>${n}</v></c>`;
        return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xlsxEsc(v)}</t></is></c>`;
    };
    const ultima = `${letras[nc - 1] || 'A'}${linhas.length + 1}`;
    function* folha() {
        yield '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            + '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
            + '<cols>' + larg.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.min(60, Math.max(6, w))}" customWidth="1"/>`).join('') + '</cols><sheetData>'
            + '<row r="1">' + colunas.map((c, i) => `<c r="${letras[i]}1" t="inlineStr" s="1"><is><t xml:space="preserve">${xlsxEsc(c)}</t></is></c>`).join('') + '</row>';
        for (let a = 0; a < linhas.length; a += 2000) {
            let bloco = '';
            for (let r = a; r < Math.min(a + 2000, linhas.length); r++) {
                const l = linhas[r], n = r + 2; let x = `<row r="${n}">`;
                for (let i = 0; i < nc; i++) x += cel(l[i], letras[i] + n, i);
                bloco += x + '</row>';
            }
            yield bloco;
        }
        yield `</sheetData><autoFilter ref="A1:${ultima}"/></worksheet>`;
    }
    const nomeAba = xlsxEsc(String(aba || 'Dados').replace(/[\\\/?*\[\]:]/g, ' ').slice(0, 31) || 'Dados');
    const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    const entradas = await Promise.all([
        xlsxZipEntrada('[Content_Types].xml', [xml + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
            + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
            + '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
            + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>']),
        xlsxZipEntrada('_rels/.rels', [xml + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>']),
        xlsxZipEntrada('xl/workbook.xml', [xml + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
            + `<sheets><sheet name="${nomeAba}" sheetId="1" r:id="rId1"/></sheets>`
            + `<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'${nomeAba.replace(/'/g, "''")}'!$A$1:$${letras[nc - 1] || 'A'}$${linhas.length + 1}</definedName></definedNames></workbook>`]),
        xlsxZipEntrada('xl/_rels/workbook.xml.rels', [xml + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
            + '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>']),
        xlsxZipEntrada('xl/styles.xml', [xml + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            + '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>'
            + '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
            + '<fill><patternFill patternType="solid"><fgColor rgb="FF1A2740"/><bgColor indexed="64"/></patternFill></fill></fills>'
            + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
            + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
            + '<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
            + '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>'
            + '<xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>'
            + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>']),
        xlsxZipEntrada('xl/worksheets/sheet1.xml', folha()),
    ]);
    return xlsxZip(entradas);
}
// Baixa a tabela em Excel (.xlsx); se não der (navegador antigo, mais linhas que o Excel aceita), baixa em CSV
async function baixarPlanilha(colunas, linhas, nome) {
    const base = nome.replace(/\.(csv|xlsx)$/i, '');
    try {
        if (linhas.length > XLSX_MAX_LINHAS) throw new Error('mais linhas que o Excel aceita');
        const blob = await xlsxDe(colunas, linhas, base.slice(0, 31));
        const url = URL.createObjectURL(blob), a = document.createElement('a');
        a.href = url; a.download = base + '.xlsx'; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (erro) {
        console.warn('Excel indisponível, baixando em CSV:', erro);
        baixarTexto(csvDe(colunas, linhas), base + '.csv');
    }
}
// CSV ";" (bases e analítico embutidos) → { cab, linhas }; quebra de linha dentro de aspas não separa registros
function lerCsvTexto(texto) {
    const registros = [];
    let ini = 0, aspas = false, t = texto.charCodeAt(0) === 0xFEFF ? texto.slice(1) : texto;
    for (let i = 0; i < t.length; i++) {
        const c = t.charCodeAt(i);
        if (c === 34) aspas = !aspas;
        else if (c === 10 && !aspas) { registros.push(t.slice(ini, i)); ini = i + 1; }
    }
    if (ini < t.length) registros.push(t.slice(ini));
    const campos = (r) => {
        const out = []; let atual = '', q = false;
        for (let i = 0; i < r.length; i++) {
            const c = r[i];
            if (c === '"') { if (q && r[i + 1] === '"') { atual += '"'; i++; } else q = !q; }
            else if (c === ';' && !q) { out.push(atual); atual = ''; }
            else if (c !== '\r' || q) atual += c;
        }
        out.push(atual);
        return out;
    };
    return { cab: registros.length ? campos(registros[0]) : [], linhas: registros.slice(1).filter(Boolean).map(campos) };
}

// Top 100: as linhas de uma lista para a SUP e os grupos marcados (a ordem já é a do ranking geral)
function topLinhas(chave, sup) {
    const d = lerJson('top100-dados');
    if (!d || !d[chave]) return null;
    const cols = d[chave].columns, iSup = cols.indexOf('Superintendência'), iG = cols.indexOf('Grupo'), grupos = gruposFiltro();
    const linhas = d[chave].data.filter(l => (sup === 'TODAS' || iSup < 0 || l[iSup] === sup) && (!grupos || grupos.has(normGrupo(l[iG]))))
        .slice(0, 100).map(l => l.slice());              // cópia: o Ranking é renumerado sem mexer nos dados embutidos
    const iR = cols.indexOf('Ranking');
    linhas.forEach((l, i) => { if (iR >= 0) l[iR] = i + 1; });
    return { colunas: cols.filter((c, i) => i !== iSup), linhas: linhas.map(l => l.filter((v, i) => i !== iSup)) };
}

function refazTops() {
    const d = lerJson('top100-dados');
    if (!d) return;
    const grupos = gruposFiltro();
    document.querySelectorAll('table[data-top]').forEach(tabela => {
        if (!grupos && !tabela.dataset.refeita) return;     // sem filtro de grupo: fica a tabela original
        const bloco = tabela.closest('[data-sup]'), sup = bloco ? bloco.dataset.sup : 'TODAS';
        const r = topLinhas(tabela.dataset.top, sup);
        if (!r) return;
        tabela.dataset.refeita = grupos ? '1' : '';
        const aumento = tabela.dataset.top.startsWith('aumento'), pre = aumento ? 'Aumento' : 'Queda', cor = aumento ? '#176b9c' : '#C2560C';
        const corpo = tabela.querySelector('tbody');
        corpo.innerHTML = '';
        r.linhas.forEach(l => {
            const tr = document.createElement('tr');
            r.colunas.forEach((c, i) => {
                const td = document.createElement('td'), v = l[i];
                let texto;
                if (c.startsWith('Valor R$') || c === pre + '_Valor_R$') texto = 'R$ ' + fmtBR(v, 2);
                else if (c === pre + '_%') texto = v === null ? '—' : fmtBR(v, 1) + '%';
                else if (c.startsWith('Consumo ') || c === pre + '_Consumo') texto = fmtBR(v, 2);
                else texto = v === null ? '' : String(v);
                td.textContent = texto;
                td.style.textAlign = (['Nome_Cliente', 'Grupo', 'Categoria'].includes(c) || c.startsWith('Situação Lançamento')) ? 'left' : 'center';
                if (c === pre + '_%' && typeof v === 'number' && v >= d.destaque) { td.style.color = cor; td.style.fontWeight = '700'; }
                tr.appendChild(td);
            });
            corpo.appendChild(tr);
        });
        // "Mostrar todos": refaz o botão com as linhas novas
        const ancora = tabela.closest('.tabela-wrap') || tabela, prox = ancora.nextElementSibling;
        if (prox && prox.classList.contains('btn-ver-todos')) prox.remove();
        delete tabela.dataset.recolhido;
    });
    recolherTabelasLongas();
}

// Situação de lançamento: refaz os números dos cards com os grupos marcados
function sitlSomas(sup) {
    const d = lerJson('sitl-agregados');
    if (!d) return null;
    const grupos = gruposFiltro(), soma = {};
    [['at', 0], ['ant', 1]].forEach(([k, m]) => d[k].forEach(([s, g, sit, n, eco, vol, val]) => {
        if ((sup !== 'TODAS' && s !== sup) || (grupos && !grupos.has(normGrupo(g)))) return;
        const x = soma[sit] || (soma[sit] = [[0, 0, 0, 0], [0, 0, 0, 0]]);
        x[m][0] += n; x[m][1] += eco; x[m][2] += vol; x[m][3] += val;
    }));
    const tot = [0, 1].map(m => Object.values(soma).reduce((a, x) => a + x[m][0], 0));
    // visão sintética: soma dos códigos de cada leitura da situação (grupo)
    const somaGrupo = {};
    Object.entries(soma).forEach(([sit, x]) => {
        const g = (d.grupo || {})[sit] || 'Outros', y = somaGrupo[g] || (somaGrupo[g] = [[0, 0, 0, 0], [0, 0, 0, 0]]);
        for (let m = 0; m < 2; m++) for (let k = 0; k < 4; k++) y[m][k] += x[m][k];
    });
    return { soma, somaGrupo, tot };
}

function sitlRecalcular() {
    if (!lerJson('sitl-agregados')) return;
    document.querySelectorAll('.sup-top-bloco').forEach(bloco => {
        const cards = bloco.querySelectorAll('.sitl-card');
        if (!cards.length) return;
        const r = sitlSomas(bloco.dataset.sup);
        cards.forEach(card => {
            const fonte = card.dataset.gsit !== undefined ? r.somaGrupo[card.dataset.gsit] : r.soma[card.dataset.sit];
            const [at, ant] = fonte || [[0, 0, 0, 0], [0, 0, 0, 0]];
            card.style.display = (at[0] || ant[0]) ? '' : 'none';
            const pct = r.tot[0] ? at[0] / r.tot[0] * 100 : 0, pctAnt = r.tot[1] ? ant[0] / r.tot[1] * 100 : 0;
            const pos = (f, txt) => { const el = card.querySelector('[data-f="' + f + '"]'); if (el) el.textContent = txt; };
            const varia = (f, v, dec, suf) => {
                const el = card.querySelector('[data-f="' + f + '"]'); if (!el) return;
                el.textContent = (v > 0 ? '+' : '') + fmtBR(v, dec) + (suf || '');
                el.style.color = v < 0 ? '#C2560C' : v > 0 ? '#176b9c' : '#49668C';
            };
            pos('lig', fmtBR(at[0])); pos('pct', fmtBR(pct, 1)); varia('pp', pct - pctAnt, 1, ' p.p.');
            varia('dlig', at[0] - ant[0], 0); pos('vol', fmtBR(at[2]));
            pos('vme', fmtBR(at[1] ? at[2] / at[1] : 0, 2)); pos('vmeant', fmtBR(ant[1] ? ant[2] / ant[1] : 0, 2));
            pos('val', 'R$ ' + fmtBR(at[3], 2)); varia('dval', at[3] - ant[3], 2);
            const seta = card.querySelector('.btn-detalhe'); if (seta) seta.style.display = at[0] ? '' : 'none';
        });
    });
}

// ===== Analítico por matrícula da aba Análise (seta ⬇≡ ao lado de cada tabela) =====
// O analítico vem embutido uma vez (script#analitico-dados, CSV em gzip): uma linha por ligação, mês anterior e atual
// lado a lado. Cada seta baixa as colunas e as linhas da sua tabela, com os filtros de Superintendência e Grupo.
let analiticoCache = null;
async function lerAnalitico() {
    if (analiticoCache) return analiticoCache;
    const el = document.getElementById('analitico-dados');
    if (!el) return null;
    const { cab, linhas } = lerCsvTexto(new TextDecoder('utf-8').decode(await bytesEmbutidos(el)));
    analiticoCache = { cab, linhas, ra: el.dataset.refAtual, rn: el.dataset.refAnterior, mes: el.dataset.mes };
    return analiticoCache;
}

const numBR = (v) => (v === '' || v == null ? null : parseFloat(String(v).replace(',', '.')));

// colunas e linhas de cada tabela; "top-…": ranking completo calculado aqui (todas as ligações com queda/aumento)
function definicaoAnalitico(tipo, ra, rn) {
    const base = ['N. Ligação', 'Nome Cliente', 'Categoria', 'Superintendência', 'Grupo'];
    const par = (nome) => [`${nome} ${rn}`, `${nome} ${ra}`];
    const algum = (...cols) => (v) => cols.some((c) => v(c) !== '');
    switch (tipo) {
        case 'ativas': return { nome: 'Ativas_x_Cortadas', esgMes: (ref) => [`Ativa/Cortada ${ref}`], cols: base.concat(par('Grupo'), par('Situação Ligação'), par('Ativa/Cortada'),
            par('Economias'), par('Consumo água')), filtro: algum(...par('Ativa/Cortada')) };
        case 'matriz': return { nome: 'Migracao_de_Grupos', esgLinha: true, cols: base.concat(par('Grupo'), ['Migração de grupo'], par('Economias'), par('Consumo água')),
            filtro: (v) => v('Migração de grupo') !== 'Sem consumo nos dois meses' };
        case 'minimo': return { nome: 'Consumo_Minimo', esgMes: (ref) => [`Acima/Abaixo do mínimo ${ref}`], cols: base.concat(par('Economias'), par('Consumo água'), par('Mínimo da matrícula'),
            [`Conta do mínimo ${ra}`], par('Acima/Abaixo do mínimo'), ['Mudança de classe']), filtro: algum(...par('Acima/Abaixo do mínimo')),
            extra: { 'Mudança de classe': (v) => { const a = v(`Acima/Abaixo do mínimo ${rn}`), b = v(`Acima/Abaixo do mínimo ${ra}`);
                return a && b ? (a === b ? 'Manteve' : `${a} → ${b}`) : ''; } } };
        // cortadas com consumo: Situação Ligação cortada no mês atual e Consumo Medido > 0 (o faturado é só informação)
        case 'cortadas': {
            const [mAnt, mAt] = par('Consumo medido água'), cortada = (t) => /CORT/i.test(t);
            return { nome: 'Cortadas_com_consumo', exige: mAt,
                semColuna: 'A base de consumo deste relatório não tem a coluna Consumo Medido (ou o relatório é de uma versão anterior): atualize a análise.',
                vazio: 'Nenhuma ligação cortada com consumo medido no mês (com os filtros da tela).',
                cols: base.concat(['Localidade', 'Zona'], par('Grupo'), par('Situação Ligação'), par('Situação Lançamento'), par('Economias'), [mAnt, mAt],
                    par('Consumo água'), par('Valor água'), par('Valor esgoto'), par('Acima/Abaixo do mínimo'), ['Cortada e medindo há 2 meses']),
                filtro: (v) => cortada(v(`Situação Ligação ${ra}`)) && numBR(v(mAt)) > 0,
                extra: { [mAt]: (v) => numBR(v(mAt)),
                    'Cortada e medindo há 2 meses': (v) => (cortada(v(`Situação Ligação ${rn}`)) && numBR(v(mAnt)) > 0 ? 'Sim' : 'Não') },
                ordem: mAt };
        }
        case 'situacao': return { nome: 'Situacao_Lancamento', cols: base.concat(par('Situação Lançamento'), par('Leitura da situação'),
            par('Situação Ligação'), par('Economias'), par('Consumo água'), par('Valor total'), ['Δ valor total']),
            filtro: algum(...par('Situação Lançamento')) };
    }
    const d = /^diretas-(agua|esgoto)$/.exec(tipo);
    if (d) {
        // Diretas: de quais matrículas vieram as variações de economias, volume e faturamento (maiores quedas primeiro)
        const serv = d[1] === 'agua' ? 'água' : 'esgoto';
        const [eAnt, eAt] = par(`Economias faturadas ${serv}`), [cAnt, cAt] = par(`Consumo ${serv}`), [vAnt, vAt] = par(`Valor ${serv}`);
        const n = (v, c) => numBR(v(c)) || 0, dif = (a, b) => (v) => Math.round((n(v, b) - n(v, a)) * 100) / 100;
        // com grupos filtrados, cada mês só conta se a matrícula estava num grupo marcado NAQUELE mês (como o painel):
        // quem mudou de grupo aparece na lista, mas os números do outro mês ficam em branco
        // análise de ciclo (coluna Situação): só com UM grupo filtrado — ele é a referência
        const marcados = gruposFiltro(), grupoRef = marcados && marcados.size === 1 ? Array.from(marcados)[0] : null;
        // "A-ATIVA" / "C - Cortada" → "Ativa" / "Cortada"
        const sitTexto = (t) => { t = String(t || '').trim().replace(/^[A-Za-z0-9]{1,3}\s*-\s*/, '').toLowerCase(); return t ? t[0].toUpperCase() + t.slice(1) : ''; };
        return { nome: `Diretas_${d[1] === 'agua' ? 'Agua' : 'Esgoto'}`, grupos: par('Grupo'),
            porMes: [[`Grupo ${rn}`, [eAnt, cAnt, vAnt]], [`Grupo ${ra}`, [eAt, cAt, vAt]]],
            cols: base.concat(par('Grupo'), ['Migração de grupo'], par('Situação Ligação'), par('Situação Lançamento'),
                [eAnt, eAt, 'Δ economias', cAnt, cAt, 'Δ consumo', vAnt, vAt, 'Δ valor', 'Δ % valor', 'O que aconteceu'], grupoRef ? ['Situação'] : []),
            filtro: (v) => n(v, vAnt) !== 0 || n(v, vAt) !== 0 || n(v, eAnt) !== 0 || n(v, eAt) !== 0,
            extra: {
                'Δ economias': dif(eAnt, eAt), 'Δ consumo': dif(cAnt, cAt), 'Δ valor': dif(vAnt, vAt),
                'Δ % valor': (v) => { const a = n(v, vAnt); return a ? Math.round((n(v, vAt) - a) / a * 1000) / 10 : null; },
                'O que aconteceu': (v) => {
                    const a = n(v, vAnt), b = n(v, vAt), ga = v(`Grupo ${rn}`), gb = v(`Grupo ${ra}`);
                    if (ga && gb && normGrupo(ga) !== normGrupo(gb)) return `Mudou do grupo ${ga} para o ${gb}`;
                    if (a && !b) return 'Deixou de faturar no mês atual';
                    if (!a && b) return 'Passou a faturar no mês atual';
                    if (n(v, eAt) < n(v, eAnt)) return b < a ? 'Caiu: perdeu economias' : 'Perdeu economias';
                    if (n(v, eAt) > n(v, eAnt)) return b > a ? 'Subiu: ganhou economias' : 'Ganhou economias';
                    return b < a ? 'Caiu: menor consumo/valor' : b > a ? 'Subiu: maior consumo/valor' : 'Igual';
                },
                // Situação (análise de ciclo, só com um grupo filtrado): 1º mudança de grupo, vista do grupo filtrado; 2º sem mudança:
                // o mês sem economias faturadas traz a situação da ligação naquele mês; 3º economias nos dois meses.
                // O resto fica em branco (análise manual).
                'Situação': (v) => {
                    const ga = v(`Grupo ${rn}`), gb = v(`Grupo ${ra}`);
                    if (ga && gb && normGrupo(ga) !== normGrupo(gb)) {
                        if (normGrupo(ga) === grupoRef) return `Passou para o Grupo ${gb}`;
                        if (normGrupo(gb) === grupoRef) return `Estava no Grupo ${ga}`;
                        return '';
                    }
                    const ea = n(v, eAnt), eb = n(v, eAt);
                    if (ea > 0 && eb > 0) return 'Faturou os dois meses';
                    if (eb > 0) return sitTexto(v(`Situação Ligação ${rn}`));
                    if (ea > 0) return sitTexto(v(`Situação Ligação ${ra}`));
                    return '';
                },
            },
            ordem: 'Δ valor', crescente: true };
    }
    const m = /^top-(queda|aumento)-(agua|esgoto)$/.exec(tipo);
    if (!m) return null;
    const serv = m[2] === 'agua' ? 'água' : 'esgoto', queda = m[1] === 'queda', P = queda ? 'Queda' : 'Aumento';
    const cAnt = `Consumo ${serv} ${rn}`, cAt = `Consumo ${serv} ${ra}`;
    return { nome: `Ranking_${P}_${m[2] === 'agua' ? 'Agua' : 'Esgoto'}`, ranking: true,
        cols: ['Ranking'].concat(base, [`Grupo ${ra}`], par('Situação Lançamento'), [`Situação Ligação ${ra}`], par('Economias'),
            [cAnt, cAt, `${P} de consumo`, `${P} %`], par(`Valor ${serv}`), [`${P} de valor`], par('Acima/Abaixo do mínimo')),
        filtro: (v) => v(cAnt) !== '' && v(cAt) !== '' && (queda ? numBR(v(cAnt)) - numBR(v(cAt)) : numBR(v(cAt)) - numBR(v(cAnt))) > 0,
        extra: {
            [`${P} de consumo`]: (v) => Math.round((queda ? numBR(v(cAnt)) - numBR(v(cAt)) : numBR(v(cAt)) - numBR(v(cAnt))) * 100) / 100,
            [`${P} %`]: (v) => { const a = numBR(v(cAnt)); if (!a) return null; return Math.round(Math.abs(numBR(v(cAt)) - a) / a * 1000) / 10; },
            [`${P} de valor`]: (v) => { const a = numBR(v(`Valor ${serv} ${rn}`)) || 0, b = numBR(v(`Valor ${serv} ${ra}`)) || 0;
                return Math.round((queda ? a - b : b - a) * 100) / 100; },
        },
        ordem: `${P} de consumo` };
}

document.addEventListener('click', function (e) {
    const b = e.target.closest && e.target.closest('.btn-detalhe');
    if (b) baixaDetalhe(b);
});
// Validação do escalonamento do esgoto (botão do Comparativo Esgoto): quem gera é o Python da análise carregada no site
document.addEventListener('click', async (e) => {
    const b = e.target.closest && e.target.closest('.btn-escalonamento'); if (!b || b.disabled) return;
    let site = null; try { site = window.parent && window.parent !== window ? window.parent.baixarEscalonamentoSite : null; } catch (er) { site = null; }
    if (!site) { alert('A validação do escalonamento é gerada pelo site do painel com a pasta conectada (não no relatório aberto como arquivo).'); return; }
    const g = gruposFiltro(), texto = b.innerHTML;
    b.disabled = true; b.textContent = '⏳ Gerando…';
    try {
        const r = await site({ sup: ESTADO.sup || 'TODAS', grupos: g ? Array.from(g) : null });
        if (r.erro) alert(r.erro);
        else if (!r.info.linhas) alert('Nenhuma matrícula com esgoto com os filtros escolhidos.');
        else avisoNuvem(`Validação do escalonamento: ${r.info.matriculas.toLocaleString('pt-BR')} matrícula(s) com esgoto, ${r.info.meses.length} mês(es).`);
    } catch (er) { alert('Não foi possível gerar a validação do escalonamento: ' + er.message); }
    finally { b.disabled = false; b.innerHTML = texto; }
});
// botão "Cortadas com consumo" do site (barra de cima): mesmo analítico, sem seta na tela
window.baixarCortadasConsumo = () => baixaDetalhe({ dataset: { detalhe: 'cortadas' }, closest: () => null });

// ===== Analítico do serviço avulso (seta ⬇≡ dos quadros de Indiretas): os lançamentos daquele mês e SUP =====
document.addEventListener('click', async (e) => {
    const b = e.target.closest && e.target.closest('.btn-avulso-dl');
    if (!b) return;
    const el = document.getElementById('avulso-dl');
    if (!el) { alert('Este relatório não tem o analítico do serviço avulso: atualize a análise.'); return; }
    try {
        const { cab, linhas } = lerCsvTexto(new TextDecoder('utf-8').decode(await bytesEmbutidos(el)));
        const iRef = cab.indexOf('Referência'), iSup = cab.indexOf('Superintendência'), ref = b.dataset.ref, sup = b.dataset.sup || 'TODAS';
        const sel = linhas.filter((l) => l[iRef] === ref && (sup === 'TODAS' || l[iSup] === sup));
        await baixarPlanilha(cab, sel, `Servico_avulso_${sup.replace(/[^A-Za-z0-9]/g, '')}_${ref.replace('/', '-')}.xlsx`);
    } catch (erro) {
        alert('Não foi possível baixar o analítico do serviço avulso (' + erro.message + ').');
    }
});

// ===== Bases analíticas (botão "Bases analíticas ▾" da aba Dados, no site) =====
// "completa-atual" / "completa-anterior": uma linha por matrícula no mês, com os dados da matrícula, consumo medido de água,
// consumo faturado de água e de esgoto (quem fatura esgoto tem o mesmo consumo da água) e faturamento água, esgoto e total.
// Vem do analítico embutido (os dois meses lado a lado) + base da Garantia (rota, economias por tipo, situação da conta).
// Segue os filtros da tela: Superintendência e grupos (o grupo da matrícula naquele mês).
async function baixarBaseAnalitica(tipo) {
    try {
        const a = await lerAnalitico();
        if (!a) { alert('Este relatório não tem o analítico por matrícula.'); return; }
        const atual = tipo !== 'completa-anterior', ref = atual ? a.ra : a.rn;
        if (document.getElementById('garantia-dados')) await garCarregar();
        const idx = Object.fromEntries(a.cab.map((c, i) => [c, i]));
        const sup = ESTADO.sup || 'TODAS', grupos = gruposFiltro();
        const lig = (v) => String(v == null ? '' : v).trim().replace(/\.0+$/, '');
        const cad = atual ? '' : ' (cadastro atual)';
        const cols = ['Matrícula', 'Cliente', 'Categoria', 'Superintendência', 'Localidade', 'Zona', 'Grupo', 'Rota' + cad,
            'Situação ligação', 'Situação lançamento'].concat(atual ? ['Situação conta'] : [], [
            'Econ. residencial' + cad, 'Econ. comercial' + cad, 'Econ. industrial' + cad, 'Econ. pública' + cad, 'Economias',
            'Economias faturadas água', 'Economias faturadas esgoto', 'Tipo de faturamento',
            'Consumo medido água (m³)', 'Consumo faturado água (m³)', 'Consumo faturado esgoto (m³)',
            'Faturamento água (R$)', 'Faturamento esgoto (R$)', 'Faturamento total (R$)']);
        // situação da ligação sem o código antes do hífen, em maiúsculas e sem acento ("A-Ativa" → "ATIVA")
        const sitLig = (t) => String(t || '').trim().replace(/^[A-Za-z0-9]{1,3}\s*-\s*/, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
        const linhas = [];
        a.linhas.forEach((l) => {
            const v = (c) => (idx[c] === undefined ? '' : (l[idx[c]] || '')), n = (c) => numBR(v(c));
            const grupo = v(`Grupo ${ref}`), vA = n(`Valor água ${ref}`), vE = n(`Valor esgoto ${ref}`);
            const cA = n(`Consumo água ${ref}`), med = n(`Consumo medido água ${ref}`), eA = n(`Economias faturadas água ${ref}`), eE = n(`Economias faturadas esgoto ${ref}`);
            if (!grupo && vA == null && vE == null && cA == null && med == null) return;          // a matrícula não está neste mês
            if (sup !== 'TODAS' && v('Superintendência') !== sup) return;
            if (grupos && !(grupo && grupos.has(normGrupo(grupo)))) return;
            const fatEsg = !!(vE || eE);
            let cE = n(`Consumo esgoto ${ref}`);
            if (fatEsg && !cE && cA) cE = cA;                                // quem fatura esgoto tem o consumo da água
            const g = GAR.porLig && GAR.porLig.get(lig(v('N. Ligação')));
            const r2 = (x) => (x == null || isNaN(x) ? null : Math.round(x * 100) / 100);
            linhas.push([v('N. Ligação'), v('Nome Cliente'), v('Categoria'), v('Superintendência'), v('Localidade'), v('Zona'), grupo,
                g ? g.rota : '', sitLig(v(`Situação Ligação ${ref}`)), v(`Situação Lançamento ${ref}`)].concat(atual ? [g ? (g.sit || '') : ''] : [], [
                g ? g.res : null, g ? g.com : null, g ? g.ind : null, g ? g.pub : null, n(`Economias ${ref}`), eA, eE,
                fatEsg ? (vA == null && cA == null && !eA ? 'ESGOTO' : 'AGUA E ESGOTO') : 'AGUA',
                r2(med), r2(cA), fatEsg ? r2(cE) : null, r2(vA), r2(vE), (vA == null && vE == null) ? null : r2((vA || 0) + (vE || 0))]));
        });
        linhas.sort((x, y) => (parseInt(normGrupo(x[6]), 10) || 0) - (parseInt(normGrupo(y[6]), 10) || 0) || String(x[0]).localeCompare(String(y[0])));
        const mes = ref.replace('/', '-');
        await baixarPlanilha(cols, linhas, `Base_completa_matriculas_${mes}${sup !== 'TODAS' ? '_' + sup.replace(/[^A-Za-z0-9]/g, '') : ''}${grupos ? '_grupos_filtrados' : ''}.xlsx`);
    } catch (erro) {
        alert('Não foi possível montar a base neste navegador (' + erro.message + ').');
    }
}
window.baixarBaseAnalitica = baixarBaseAnalitica;
async function baixaDetalhe(b) {
    try {
        const a = await lerAnalitico();
        if (!a) { alert('Este relatório não tem o analítico por matrícula: atualize a análise.'); return; }
        const def = definicaoAnalitico(b.dataset.detalhe, a.ra, a.rn);
        if (!def) return;
        if (def.exige && !a.cab.includes(def.exige)) { alert(def.semColuna); return; }
        const idx = Object.fromEntries(a.cab.map((c, i) => [c, i]));
        const bloco = b.closest('.sup-top-bloco');
        const sup = bloco ? bloco.dataset.sup : (ESTADO.sup || 'TODAS'), grupos = gruposFiltro();
        const soEsg = analiseVista === 'esgoto' && (def.esgMes || def.esgLinha);
        const leitor = (l) => {
            const bruto0 = (c) => (idx[c] === undefined ? '' : (l[idx[c]] || ''));
            let bruto = bruto0;
            if (soEsg) {                             // vista "só esgoto": o mês só conta se a ligação faturou esgoto nele
                const semEsg = (ref) => !(numBR(bruto0(`Consumo esgoto ${ref}`)) > 0);
                if (def.esgLinha) { if (semEsg(a.rn) && semEsg(a.ra)) bruto = () => ''; }
                else {
                    const fora = new Set();
                    [a.rn, a.ra].forEach((ref) => { if (semEsg(ref)) def.esgMes(ref).forEach((c) => fora.add(c)); });
                    if (fora.size) bruto = (c) => (fora.has(c) ? '' : bruto0(c));
                }
            }
            if (!def.porMes || !grupos) return bruto;
            const fora = new Set();
            def.porMes.forEach(([gc, cols]) => { const g = bruto(gc); if (!g || !grupos.has(normGrupo(g))) cols.forEach((c) => fora.add(c)); });
            return fora.size ? (c) => (fora.has(c) ? '' : bruto(c)) : bruto;
        };
        let linhas = a.linhas.filter((l) => {
            const v = leitor(l);
            const sit = b.dataset.sit !== undefined ? v(`Situação Lançamento ${a.ra}`) === b.dataset.sit
                : b.dataset.gsit !== undefined ? v(`Leitura da situação ${a.ra}`) === b.dataset.gsit : true;
            return (sup === 'TODAS' || v('Superintendência') === sup) && sit && def.filtro(v)
                && (!grupos || (def.grupos || ['Grupo']).some((c) => v(c) !== '' && grupos.has(normGrupo(v(c)))));
        }).map((l) => {
            const v = leitor(l);
            return def.cols.map((c) => (def.extra && def.extra[c] ? def.extra[c](v) : c === 'Ranking' ? 0 : v(c)));
        });
        if (def.ordem) {
            const io = def.cols.indexOf(def.ordem);
            linhas.sort((x, y) => (def.crescente ? (x[io] || 0) - (y[io] || 0) : (y[io] || 0) - (x[io] || 0)));
            if (def.ranking) linhas.forEach((l, i) => { l[0] = i + 1; });
        }
        const sitNome = (b.dataset.sit || b.dataset.gsit || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
            .replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '');
        const nome = `${def.nome}${soEsg ? '_so_esgoto' : ''}${sitNome ? '_' + sitNome : ''}_${a.mes}${sup !== 'TODAS' ? '_' + sup.replace(/[^A-Za-z0-9]/g, '') : ''}${grupos ? '_grupos_filtrados' : ''}.csv`;
        if (!linhas.length && def.vazio) { alert(def.vazio); return; }
        await baixarPlanilha(def.cols, linhas, nome);
    } catch (erro) {
        alert('Não foi possível baixar o analítico neste navegador (' + erro.message + ').');
    }
}

// Situação de lançamento: botão Analítica / Sintética (vale para os quadros de todas as SUPs; lembra a última escolha)
function sitlVisao(visao) {
    document.querySelectorAll('.sitl-grid[data-visao]').forEach(g => { g.hidden = g.dataset.visao !== visao; });
    document.querySelectorAll('.sitl-visao button').forEach(b => {
        const ativo = b.dataset.visao === visao; b.classList.toggle('ativo', ativo); b.setAttribute('aria-pressed', ativo ? 'true' : 'false');
    });
    try { localStorage.setItem('faturamento_sitl_visao', visao); } catch (e) { /* sem armazenamento */ }
}
document.addEventListener('click', function (e) {
    const b = e.target.closest && e.target.closest('.sitl-visao button');
    if (b) { sitlVisao(b.dataset.visao); configAlterada(); }
});
document.addEventListener('DOMContentLoaded', function () {
    let v = null; try { v = localStorage.getItem('faturamento_sitl_visao'); } catch (e) { /* sem armazenamento */ }
    if (v === 'sintetica') sitlVisao(v);
});

// base64 (e gzip, com data-gz="1") embutido num <script> → bytes do arquivo
async function bytesEmbutidos(el) {
    const bin = atob(el.textContent.trim()), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    if (el.dataset.gz !== '1') return bytes;
    const fluxo = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Uint8Array(await new Response(fluxo).arrayBuffer());
}

// Botões "Base: ... (Excel)": a base vem embutida uma vez (script#base-dl-<chave>, comprimida) e vários botões a usam
document.addEventListener('click', async function (e) {
    const b = e.target.closest && e.target.closest('.btn-baixar-base');
    if (!b) return;
    const el = document.getElementById('base-dl-' + b.dataset.ref);
    if (!el) return;
    let bytes;
    try { bytes = await bytesEmbutidos(el); }
    catch (erro) { alert('Não foi possível abrir a base neste navegador (' + erro.message + ').'); return; }
    let conteudo = bytes, nome = el.dataset.arquivo;
    const sup = (typeof ESTADO !== 'undefined' && ESTADO.sup) || 'TODAS';
    const grupos = gruposFiltro();
    if (sup !== 'TODAS' || grupos) {                        // filtros Superintendência e Grupo: só as linhas escolhidas
        let texto = new TextDecoder('utf-8').decode(bytes);
        if (sup !== 'TODAS') {
            const f = filtraCsvPorSup(texto, sup);
            if (f !== null) { texto = f; nome = nome.replace(/\.csv$/i, '_' + sup.replace(/[^A-Za-z0-9]/g, '') + '.csv'); }
        }
        if (grupos) {                                       // base sem coluna Grupo (orçado) vem sem esse filtro
            const f = filtraCsv(texto, { 'Grupo': grupos });
            if (f !== null) { texto = f; nome = nome.replace(/\.csv$/i, '_grupos_filtrados.csv'); }
        }
        conteudo = texto;
    }
    // em Excel (.xlsx): números como números; base maior que o limite do Excel continua em CSV
    const texto = typeof conteudo === 'string' ? conteudo : new TextDecoder('utf-8').decode(conteudo);
    const { cab, linhas } = lerCsvTexto(texto);
    if (cab.length && linhas.length <= XLSX_MAX_LINHAS) { await baixarPlanilha(cab, linhas, nome); return; }
    const url = URL.createObjectURL(new Blob([conteudo], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
});

// Botões "Baixar (Excel)": o arquivo vem embutido no relatório em base64
document.addEventListener('click', function (e) {
    const b = e.target.closest && e.target.closest('.btn-baixar');
    if (!b) return;
    const bin = atob(b.dataset.b64), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const a = document.createElement('a');
    a.href = url; a.download = b.dataset.arquivo; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
});

// ===== Previsão de fechamento (aba DRE): células editáveis, totais refeitos aqui no navegador =====
const PREV_BASICAS = ['dA', 'dE', 'iE', 'ri_CORTE', 'ri_RELIGAÇÃO', 'ri_LNA', 'ri_SANÇÃO', 'ri_OUTROS', 'ecoA', 'ecoE', 'volA', 'volE', 'canc'];
const PREV_CLASSES_RI = ['ri_CORTE', 'ri_RELIGAÇÃO', 'ri_LNA', 'ri_SANÇÃO', 'ri_OUTROS'];
const PREV_EV_RI = PREV_CLASSES_RI.map(k => 'ev_' + k);          // aba Indiretas: eventos faturados
// Aba Forecast: só o realizado e o orçado do faturamento direto (diretas, economias e volume) seguem o filtro de Grupo.
// Indiretas e cancelamento ficam com os números da SUP inteira (como na aba Indiretas). Forecast e metas editam sempre.
const PREV_SEM_RATEIO = PREV_CLASSES_RI.concat(['iE', 'canc']);
PREV_BASICAS.push(...PREV_EV_RI, 'ev_iE');
const PREV_CHAVE_LS = 'faturamento_previsao_v2';
let prevEdicoes = {}, prevOculta = false, prevOcultaInd = false;     // "Ocultar forecast": um para a aba Forecast, outro para a Indiretas
try { const salvo = JSON.parse(localStorage.getItem(PREV_CHAVE_LS) || '{}'); prevEdicoes = salvo.edicoes || {};
    // a SUP LAGOS passou a se chamar INTERIOR: as edições guardadas com o nome antigo continuam valendo
    Object.keys(prevEdicoes).filter(c => c.includes('|LAGOS|')).forEach(c => { const n = c.replace('|LAGOS|', '|INTERIOR|'); if (!(n in prevEdicoes)) prevEdicoes[n] = prevEdicoes[c]; delete prevEdicoes[c]; }); prevOculta = !!salvo.oculta; prevOcultaInd = !!salvo.ocultaInd; } catch (e) { /* sem armazenamento: vale só nesta abertura */ }
function prevSalvar() {
    try { localStorage.setItem(PREV_CHAVE_LS, JSON.stringify({ edicoes: prevEdicoes, oculta: prevOculta, ocultaInd: prevOcultaInd })); } catch (e) { /* ignora */ }
    if (typeof syncForecast !== 'undefined') syncForecast.agendar();
}

const prevN = (v, d) => v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
function prevFmt(v, formato) {
    if (v === null || v === undefined || !isFinite(v)) return '-';
    if (formato === 'dec') return prevN(v, 2);
    if (formato === 'num') return prevN(v, 0);
    const t = prevN(Math.abs(v), 0);
    return v < 0 ? `R$ (${t})` : `R$ ${t}`;
}
function prevLer(txt) {                       // "1.234,56", "R$ (1.234)", "1234.5" -> número
    let t = String(txt).replace(/R\$|\s/g, ''), neg = false;
    if (/^\(.*\)$/.test(t)) { neg = true; t = t.slice(1, -1); }
    if (t.startsWith('-')) { neg = !neg; t = t.slice(1); }
    if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
    const v = parseFloat(t);
    return isNaN(v) ? null : (neg ? -v : v);
}
const prevAttr = (el, a) => { const v = el.getAttribute(a); return v === null || v === '' ? null : parseFloat(v); };
const prevChave = (tab, k) => `${tab.dataset.mes}|${tab.dataset.prev}|${k}`;
// Meta 🎯: digitada em "Realizado + Forecast". Fica guardada a meta (não o forecast): a cada leitura nova o forecast vira
// meta − realizado do dia, e o fechamento continua no valor do plano de ação. Mesma chave da linha + "|meta".
const prevChaveMeta = (tab, k) => prevChave(tab, k) + '|meta';
const prevEditavel = (tab) => !!tab.closest('#view-forecast, #view-indiretas');     // não nos clones (Executivo, prints)

function prevRecalcular(tab) {
    const linha = k => tab.querySelector(`tr[data-k="${k}"]`);
    const FC = {}, C = {};                       // FC: forecast (editável) · C: realizado + forecast
    PREV_BASICAS.forEach(k => {
        const tr = linha(k); if (!tr) return;
        const ed = prevEdicoes[prevChave(tab, k)], meta = prevEdicoes[prevChaveMeta(tab, k)], real = prevAttr(tr, 'data-real');
        FC[k] = meta !== undefined ? meta - (real || 0) : ed !== undefined ? ed : prevAttr(tr, 'data-auto');
        C[k] = (real == null && FC[k] == null) ? null : (real || 0) + (FC[k] || 0);
    });
    const soma = (o, ks) => ks.some(k => o[k] != null) ? ks.reduce((a, k) => a + (o[k] || 0), 0) : null;
    const div = (a, b) => (a != null && b) ? a / b : null;
    C.dTot = soma(C, ['dA', 'dE']); C.iA = soma(C, PREV_CLASSES_RI); C.bruto = soma(C, ['dTot', 'iA', 'iE']);
    FC.dTot = soma(FC, ['dA', 'dE']); FC.iA = soma(FC, PREV_CLASSES_RI); FC.bruto = soma(FC, ['dTot', 'iA', 'iE']);
    C.tot = soma(C, ['iA', 'iE']); FC.tot = soma(FC, ['iA', 'iE']);            // Total indiretas (aba Indiretas)
    C.ev_iA = soma(C, PREV_EV_RI); FC.ev_iA = soma(FC, PREV_EV_RI);
    C.ev_tot = soma(C, ['ev_iA', 'ev_iE']); FC.ev_tot = soma(FC, ['ev_iA', 'ev_iE']);
    C.vmA = div(C.volA, C.ecoA); C.vmE = div(C.volE, C.ecoE);
    C.tarA = div(C.dA, C.volA); C.tarE = div(C.dE, C.volE);
    C.tickA = div(C.dA, C.ecoA); C.tickE = div(C.dE, C.ecoE);
    tab.querySelectorAll('tbody tr[data-k]').forEach(tr => {
        const k = tr.dataset.k, formato = tr.dataset.fmt, v = C[k] === undefined ? null : C[k];
        const cel = tr.querySelector('.p-prev');
        if (cel && document.activeElement !== cel) cel.textContent = prevFmt(FC[k] === undefined ? null : FC[k], formato);
        const temMeta = prevEdicoes[prevChaveMeta(tab, k)] !== undefined, mexida = temMeta || prevEdicoes[prevChave(tab, k)] !== undefined;
        if (cel) cel.classList.toggle('editado', mexida);
        const fech = tr.querySelector('.p-fech');
        if (fech && document.activeElement !== fech) fech.textContent = prevFmt(v, formato);
        if (fech && cel && cel.classList.contains('prev-edit') && prevEditavel(tab)) {
            if (!fech.classList.contains('prev-meta-edit')) {
                fech.classList.add('prev-meta-edit'); fech.dataset.k = k;
                fech.setAttribute('contenteditable', 'true'); fech.setAttribute('spellcheck', 'false');
            }
            fech.classList.toggle('com-meta', temMeta);
            fech.title = temMeta ? `Meta 🎯 ${prevFmt(prevEdicoes[prevChaveMeta(tab, k)], formato)}: o forecast acompanha o realizado para fechar nela. Apague o valor para soltar a meta.`
                                 : 'Digite o valor que quer fechar (meta 🎯): o forecast é calculado sozinho (meta − realizado)';
            const rot = tr.querySelector('.dre-rotulo');
            let b = rot && rot.querySelector('.btn-prev-linha');
            if (mexida && rot && !b) {
                b = document.createElement('button'); b.type = 'button'; b.className = 'btn-prev-linha'; b.textContent = '↺';
                b.title = 'Restaurar o forecast automático só desta linha'; b.setAttribute('aria-label', b.title); rot.appendChild(b);
            } else if (!mexida && b) b.remove();
        }
        const neg = (x) => x !== null && x < -0.0005 && tr.dataset.canc !== '1';
        tr.querySelectorAll('.p-dorc').forEach(el => {
            const base = prevAttr(el, 'data-orc'), pct = (v != null && base) ? v / base - 1 : null;
            el.textContent = pct === null ? '-' : prevN(pct * 100, 1) + '%';
            el.classList.toggle('neg', neg(pct));
        });
        tr.querySelectorAll('.p-dorcv').forEach(el => {
            const base = prevAttr(el, 'data-orc'), d = (v != null && base != null) ? v - base : null;
            el.textContent = d === null ? '-' : prevFmt(d, formato);
            el.classList.toggle('neg', neg(d === null || !base ? null : d / base));
        });
    });
}

function prevRecalcularTodas() {
    document.querySelectorAll('table.tabela-previsao').forEach(prevRecalcular);
    document.dispatchEvent(new Event('forecast-recalculado'));       // o One page refaz a tendência com o forecast novo
}

// valores da linha agora: forecast (com meta, meta − realizado) e fechamento (realizado + forecast)
function prevLinhaAgora(tab, tr, k) {
    const ed = prevEdicoes[prevChave(tab, k)], meta = prevEdicoes[prevChaveMeta(tab, k)], real = prevAttr(tr, 'data-real');
    const fc = meta !== undefined ? meta - (real || 0) : ed !== undefined ? ed : prevAttr(tr, 'data-auto');
    return { real, fc, meta, fech: meta !== undefined ? meta : (real == null && fc == null) ? null : (real || 0) + (fc || 0) };
}
document.addEventListener('focusin', e => {
    const cel = e.target.closest && e.target.closest('.prev-edit, .prev-meta-edit'); if (!cel) return;
    const tab = cel.closest('table'), k = cel.dataset.k, tr = cel.closest('tr'), agora = prevLinhaAgora(tab, tr, k);
    const atual = cel.classList.contains('prev-meta-edit') ? agora.fech : agora.fc;
    cel.textContent = atual == null ? '' : String(Math.round(atual * 100) / 100).replace('.', ',');
    cel.dataset.inicial = cel.textContent;
    const r = document.createRange(); r.selectNodeContents(cel); const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
});
document.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.closest && e.target.closest('.prev-edit, .prev-meta-edit')) { e.preventDefault(); e.target.blur(); }
    if (e.key === 'Escape' && e.target.closest && e.target.closest('.prev-edit, .prev-meta-edit')) { e.target.dataset.cancelar = '1'; e.target.blur(); }
});
document.addEventListener('focusout', e => {
    const cel = e.target.closest && e.target.closest('.prev-edit, .prev-meta-edit'); if (!cel) return;
    const tab = cel.closest('table'), k = cel.dataset.k, tr = cel.closest('tr'), chave = prevChave(tab, k), chaveMeta = prevChaveMeta(tab, k);
    const inicial = cel.dataset.inicial; delete cel.dataset.inicial;
    if (cel.dataset.cancelar || cel.textContent.trim() === (inicial || '').trim()) { delete cel.dataset.cancelar; }   // só passou pela célula
    else if (cel.classList.contains('prev-meta-edit')) {         // meta 🎯: guarda a meta; vazio solta a meta
        const txt = cel.textContent.trim(), v = txt === '' ? null : prevLer(txt);
        if (v === null) delete prevEdicoes[chaveMeta];
        else { prevEdicoes[chaveMeta] = v; delete prevEdicoes[chave]; }
        prevSalvar();
    }
    else {
        delete prevEdicoes[chaveMeta];                           // forecast digitado à mão: a meta da linha sai
        const txt = cel.textContent.trim(), v = txt === '' ? null : prevLer(txt), auto = prevAttr(tr, 'data-auto');
        if (v === null) delete prevEdicoes[chave];
        else if (auto !== null && Math.abs(v - auto) < 0.005) delete prevEdicoes[chave];
        else prevEdicoes[chave] = v;
        prevSalvar();
    }
    prevRecalcularTodas();                       // a mesma linha aparece no Forecast e nas Indiretas
});

// ↺ de cada linha: volta só aquela linha ao forecast automático (tira o valor digitado e a meta)
document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('.btn-prev-linha'); if (!b) return;
    const tab = b.closest('table'), k = b.closest('tr').dataset.k;
    delete prevEdicoes[prevChave(tab, k)]; delete prevEdicoes[prevChaveMeta(tab, k)];
    prevSalvar(); prevRecalcularTodas();
});
function previsaoRestaurar(botao) {
    const tab = botao.closest('.prev-card').querySelector('table.tabela-previsao');
    Object.keys(prevEdicoes).filter(c => c.startsWith(`${tab.dataset.mes}|${tab.dataset.prev}|`)).forEach(c => delete prevEdicoes[c]);
    prevSalvar(); prevRecalcularTodas();
}
function previsaoAplicarVisibilidade() {
    // cada aba tem o seu botão: o da aba Forecast não esconde a coluna nas Indiretas, e vice-versa
    [['#view-forecast', prevOculta], ['#view-indiretas', prevOcultaInd]].forEach(([vista, oculta]) => {
        document.querySelectorAll(`${vista} table.tabela-previsao`).forEach(t => t.classList.toggle('prev-sem-forecast', oculta));
        document.querySelectorAll(`${vista} .btn-prev-toggle`).forEach(b => { b.textContent = oculta ? 'Mostrar forecast' : 'Ocultar forecast'; });
        document.querySelectorAll(`${vista} .btn-prev-restaurar`).forEach(b => { b.style.display = oculta ? 'none' : ''; });
    });
}
function previsaoAlternar(botao) {
    if (botao && botao.closest && botao.closest('#view-indiretas')) prevOcultaInd = !prevOcultaInd;
    else prevOculta = !prevOculta;
    prevSalvar(); previsaoAplicarVisibilidade();
    configAlterada();
}
// ===== Aba Forecast × filtro de Grupo: soma só os grupos marcados =====
// Cada tabela traz, por grupo (script.prev-grupos): r = realizado, f = forecast automático, o = participação no orçado.
// O orçado não muda com o filtro: é sempre o do RF / orçado SUP.
// Com o filtro, o forecast digitado e as metas 🎯 ficam guardados mas não valem (são da SUP inteira).
function prevGruposAplicar() {
    const sel = gruposFiltro();
    document.querySelectorAll('#view-forecast .prev-card').forEach(card => {
        const el = card.querySelector('script.prev-grupos'), tab = card.querySelector('table.tabela-previsao');
        if (!el || !tab) return;
        let G = el._dados;
        if (!G) { try { G = el._dados = JSON.parse(el.textContent); } catch (e) { return; } }
        const todos = Array.from(new Set([].concat(Object.keys(G.r || {}), Object.keys(G.f || {}), Object.keys(G.o || {}))));
        const marcados = sel ? todos.filter(g => sel.has(normGrupo(g))) : todos;
        const ativo = !!sel && marcados.length < todos.length;
        const linhas = Array.from(tab.querySelectorAll('tbody tr[data-k]'));
        linhas.forEach(tr => {                                   // guarda o original uma vez
            if (tr.dataset.real0 !== undefined) return;
            tr.dataset.real0 = tr.getAttribute('data-real') || ''; tr.dataset.auto0 = tr.getAttribute('data-auto') || '';
            const pr = tr.querySelector('.p-real'); if (pr) tr.dataset.realTxt0 = pr.textContent;
            tr.querySelectorAll('td[data-tipo="orc"]').forEach(td => { td.dataset.txt0 = td.textContent; });
            tr.querySelectorAll('.p-dorc, .p-dorcv').forEach(td => { td.dataset.orc0 = td.getAttribute('data-orc') || ''; });
        });
        const nota = card.querySelector('.prev-nota-grupos');
        if (!ativo) {
            if (tab.dataset.filtroGrupo !== '1') return;
            delete tab.dataset.filtroGrupo;
            linhas.forEach(tr => {
                tr.setAttribute('data-real', tr.dataset.real0); tr.setAttribute('data-auto', tr.dataset.auto0);
                const pr = tr.querySelector('.p-real'); if (pr) pr.textContent = tr.dataset.realTxt0;
                tr.querySelectorAll('td[data-tipo="orc"]').forEach(td => { td.textContent = td.dataset.txt0; });
                tr.querySelectorAll('.p-dorc, .p-dorcv').forEach(td => td.setAttribute('data-orc', td.dataset.orc0));
            });
            if (nota) nota.hidden = true;
            return;
        }
        tab.dataset.filtroGrupo = '1';
        const soma = (obj, k, lista) => (lista || marcados).reduce((t, g) => t + (((obj || {})[g] || {})[k] || 0), 0);
        // diretas: o fechamento = realizado dos grupos marcados + projeção dos grupos que ainda vão faturar (forecast da SUP);
        // grupos que ainda vão faturar (só para a nota acima da tabela)
        const faltam = todos.filter(g => ((G.f || {})[g] || {}).dA || ((G.f || {})[g] || {}).dE);
        const ks = (o, lista) => lista.some(k => o[k] != null) ? lista.reduce((t, k) => t + (o[k] || 0), 0) : null;
        const div = (a, b) => (a != null && b) ? a / b : null;
        const deriva = (o) => {
            o.dTot = ks(o, ['dA', 'dE']); o.iA = ks(o, PREV_CLASSES_RI); o.bruto = ks(o, ['dTot', 'iA', 'iE']);
            ['A', 'E'].forEach(s => { o['vm' + s] = div(o['vol' + s], o['eco' + s]); o['tar' + s] = div(o['d' + s], o['vol' + s]); o['tick' + s] = div(o['d' + s], o['eco' + s]); });
            return o;
        };
        const basicas = PREV_BASICAS.filter(k => !/^ev_/.test(k));
        const porK = {}; linhas.forEach(tr => { porK[tr.dataset.k] = tr; });
        const R = {}; basicas.forEach(k => { R[k] = PREV_SEM_RATEIO.includes(k) ? (porK[k] && porK[k].dataset.real0 !== '' ? parseFloat(porK[k].dataset.real0) : null) : soma(G.r, k); }); deriva(R);
        // orçado: sempre o do RF / SUP inteiro (as células e o Δ % ficam como vieram), com ou sem filtro de grupo
        linhas.forEach(tr => {
            const k = tr.dataset.k, fmt = tr.dataset.fmt;
            if (PREV_SEM_RATEIO.includes(k)) {           // indiretas: valores da SUP
                tr.setAttribute('data-real', tr.dataset.real0); tr.setAttribute('data-auto', tr.dataset.auto0);
            } else if (basicas.includes(k)) {
                tr.setAttribute('data-real', String(R[k]));
                tr.setAttribute('data-auto', tr.dataset.auto0);     // projeção dos grupos que faltam (a mesma sem filtro)
            }
            const pr = tr.querySelector('.p-real');
            if (pr) pr.textContent = R[k] === undefined ? tr.dataset.realTxt0 : prevFmt(R[k], fmt);
        });
        if (nota) {
            nota.hidden = false;
            nota.innerHTML = `<b>Filtro de grupo: ${marcados.length} de ${todos.length} grupos${faltam.length ? ` (+ ${faltam.length} ainda sem faturar)` : ''}.</b> `
                + 'Diretas, economias e volume: realizado só dos grupos marcados; forecast = projeção dos grupos que ainda vão faturar (editável); '
                + 'orçado = o do RF, sem rateio por grupo. '
                + 'Indiretas, margem e cancelamento são independentes dos grupos: números da SUP inteira, iguais aos da aba Indiretas. '
                + 'O forecast digitado e as metas 🎯 valem com ou sem filtro.';
        }
    });
}
try { prevGruposAplicar(); } catch (e) { /* sem filtro de grupo nesta página */ }
prevRecalcularTodas(); previsaoAplicarVisibilidade();


// Diretas: por padrão só as colunas principais; o botão mostra as demais (dias de leitura, Δ absolutos, volume médio)
function alternarColunas() {
    configAlterada();
    const v = document.getElementById('view-tabelas'), compacto = v.classList.toggle('compacto');
    document.getElementById('btn-colunas').textContent = compacto ? 'Mostrar todas as colunas' : 'Mostrar só as principais';
    v.querySelectorAll('th[data-full]').forEach(th => { th.colSpan = parseInt(compacto ? th.dataset.comp : th.dataset.full, 10); });
    v.querySelectorAll('th[data-full]').forEach(th => { if (compacto) th.colSpan = parseInt(th.dataset.comp, 10); });
}
document.querySelectorAll('#view-tabelas th[data-full]').forEach(th => { th.colSpan = parseInt(th.dataset.comp, 10); });


// ===== Relatório executivo (PDF): copia o que está na tela agora — filtros, orçado escolhido e botões de ocultar valem =====
// modo 'celular' (padrão): folha em pé na largura do celular, letra grande e tabelas só com as colunas principais;
// modo 'a4': folhas A4 deitadas, com todas as colunas (para imprimir)
function gerarExecutivo(libs, modo, arquivo) {
    if (modo === 'resumo') return execResumoParaJuntar();               // arquivo para juntar no painel da outra superintendência
    if (modo === 'juntar') return execJuntar(libs, arquivo);            // Interior + Leste num PDF só
    const { cont, sup, nomeMes } = montaExecutivo(modo !== 'a4');
    const celular = modo !== 'a4';
    // PDF gerado direto (arquivo .pdf baixado, sem a janela de impressão); sem as bibliotecas, cai na impressão
    obterLibsPdf(libs).then(l => (l ? gerarPdfDireto(cont, l, `Executivo_${sup}_${nomeMes}` + (celular ? '_celular' : '')) : Promise.reject(new Error('sem bibliotecas'))))
        .catch(erro => { console.warn('PDF direto indisponível, usando a impressão:', erro); imprimirDocumentoLeve(cont); });
}

// Monta as seções do Executivo (cópias dos quadros da tela, com os filtros). parte = { sup, cls } no PDF Interior + Leste:
// cada seção leva a etiqueta da superintendência, o Resumo ganha título e os filtros vão logo abaixo dele.
function montaExecutivo(celular, parte) {
    const antigo = document.getElementById('view-executivo'); if (antigo) antigo.remove();
    const cont = document.createElement('div'); cont.id = 'view-executivo';
    if (document.getElementById('view-tabelas').classList.contains('compacto')) cont.classList.add('compacto');
    if (celular) cont.classList.add('exec-celular');
    // gráfico: vira imagem do que está desenhado; no celular é redesenhado estreito (letras do mesmo tamanho da tela)
    const fotoGrafico = (cv) => {
        const ch = window.Chart && Chart.getChart ? Chart.getChart(cv) : null;
        if (!ch) return cv.toDataURL('image/png');
        const dpr = ch.options.devicePixelRatio;
        // redesenhado em alta resolução (3×): no celular, estreito; no A4, no tamanho da tela (o gráfico do resumo saía borrado)
        // (no A4, com o tamanho do último desenho: a aba do gráfico pode estar escondida e ter tamanho zero agora)
        const w0 = ch.width, h0 = ch.height;
        if (!celular && !(w0 && h0)) return cv.toDataURL('image/png');
        try { ch.options.devicePixelRatio = 3; if (celular) ch.resize(EXEC_CEL_W - 40, 340); else ch.resize(w0, h0); return ch.toBase64Image('image/png'); }
        finally { ch.options.devicePixelRatio = dpr; if (celular) ch.resize(); else ch.resize(w0, h0); }
    };
    const clona = (el) => {
        if (!el) return null;
        const c = el.cloneNode(true), origs = el.querySelectorAll('canvas'), copias = c.querySelectorAll('canvas');
        origs.forEach((cv, i) => {
            try { const img = new Image(); img.src = fotoGrafico(cv); img.className = 'exec-grafico'; copias[i].replaceWith(img); }
            catch (e) { copias[i].remove(); }
        });
        c.querySelectorAll('script').forEach(x => x.remove());          // só o conteúdo: nada roda no documento do PDF
        c.querySelectorAll('.dias-uteis').forEach(x => x.remove());     // no PDF vai só a tabela do forecast (sem o painel de dias úteis)
        // no PDF a coluna Forecast sai sempre (DRE - Forecast e Indiretas): fica Realizado + Forecast, como no "Ocultar forecast"
        c.querySelectorAll('table.tabela-previsao').forEach(t => t.classList.add('prev-sem-forecast'));
        c.querySelectorAll('[contenteditable]').forEach(x => x.removeAttribute('contenteditable'));
        c.querySelectorAll('.jg-col').forEach((col) => { const t = col.querySelector('.jg-txt'); if (t && !t.textContent.trim()) col.remove(); });
        c.querySelectorAll('.jg').forEach((b) => { const n = b.querySelectorAll('.jg-col').length; if (!n) b.remove(); else if (n === 1) b.querySelector('.jg-cols').classList.add('um'); });
        c.querySelectorAll('.btn-remover-item, .btn-prev-linha').forEach(x => x.remove());
        c.querySelectorAll('.prev-meta-edit').forEach(x => x.classList.remove('prev-meta-edit', 'com-meta'));
        if (el.id === 'plano-card') c.classList.add('exec-plano');      // no A4 é fotografado à parte, numa largura própria
        // gráfico do Resumo: no pé do quadro, a média dos dias de leitura (mês atual × anterior e Δ), como na faixa da tela
        if (el.querySelector && el.querySelector('#graficoFaturamento')) {
            const dias = document.querySelector('#view-resumo .card-faixa .obs-dias');
            if (dias) {
                const f = document.createElement('div'); f.className = 'exec-dias-leitura';
                f.innerHTML = '<b class="exec-dias-tit">Dias de leitura (média)</b>';
                const v = dias.cloneNode(true); v.className = 'exec-dias-val'; f.appendChild(v);
                c.appendChild(f);
            }
        }
        c.querySelectorAll('[id]').forEach(x => x.removeAttribute('id'));
        c.removeAttribute('id');
        if (celular) c.querySelectorAll('table').forEach(enxugaTabelaCelular);
        return c;
    };
    const q = (sel) => document.querySelector(sel), qa = (sel) => Array.from(document.querySelectorAll(sel));
    const sup = ESTADO.sup, mes = ESTADO.mes;
    const nomeSup = (q('#selSup option[value="' + sup + '"]') || {}).textContent || sup;
    const nomeMes = (q('#selMes option[value="' + mes + '"]') || {}).textContent || mes;
    const marcados = qa('.chk-grupo:checked').length, grupos = qa('.chk-grupo').length;
    const refs = (ESTADO.ref || '').replace(/^cmp:/, '').split('|').filter(Boolean).join(' e ') || 'todas';
    const titulo = (q('.header-exec h1') || {}).textContent || '';
    const cab = document.createElement('div'); cab.className = 'exec-cabecalho';
    cab.innerHTML = `<div class="exec-marca">Águas do Rio · Relatório Executivo</div><h1></h1><p></p>`;
    cab.querySelector('h1').textContent = titulo;
    cab.querySelector('p').textContent = `Superintendência: ${nomeSup} · Mês: ${nomeMes} · Orçado comparado: ${refs} · Grupos: ` +
        (marcados === grupos ? `todos (${grupos})` : `${marcados} de ${grupos}`) + ` · Gerado em ${new Date().toLocaleString('pt-BR')}`;
    if (!parte) cont.appendChild(cab);
    const card = (sel) => (q(sel) || { closest: () => null }).closest('.card');
    // seções do PDF: título (começa página nova) + os quadros daquela seção; seção sem quadro não entra
    const secoes = [
        [null, [q('#view-resumo .kpis-grid'), card('#graficoFaturamento')]],
        ['DRE - Forecast', [q(`#view-forecast .prev-bloco[data-sup="${sup}"] .prev-card`)]],
        ['Orçado x Realizado', qa('#view-tabelas .orc-ciclo-bloco:not([hidden]) > .card')],
        ['Faturamento Mês a Mês', [card('#tabela-agua'), card('#tabela-esgoto')]],
        ['Indiretas', qa(`#view-indiretas .sup-bloco[data-sup="${sup}"][data-mes="${mes}"] .prev-card`)],
        ['Plano de Ação', [q('#plano-card.tem-dados')]],
        // título só no PDF, em cima das justificativas; sem nenhuma justificativa escrita a seção não entra (não sobra página em branco)
        ['Análise de Ciclo', qa('#card-justificativa .jg-txt, #lista-justificativas > p').some((t) => t.textContent.trim() || t.querySelector('img')) ? [q('#card-justificativa')] : []],
    ];
    // justificativas: cada grupo vira um bloco próprio no PDF — a quebra de página cai entre grupos, sem cortar o texto
    const separaGrupos = (c) => {
        const blocos = c.querySelectorAll ? Array.from(c.querySelectorAll('.jg')) : [];
        if (!blocos.length) return [c];
        blocos.forEach((b) => b.remove());
        return [c].concat(blocos.map((b) => { const w = document.createElement('div'); w.className = 'exec-just-bloco'; w.appendChild(b); return w; }));
    };
    let primeiraSecao = true;
    secoes.forEach(([nome, els]) => {
        const copias = els.map(clona).filter(Boolean).flatMap(separaGrupos);
        if (!copias.length) return;
        // Interior + Leste: o Resumo vai para a página inicial (um bloco por superintendência), não entre as páginas da parte
        if (parte && !nome) { cont.appendChild(execCapaParte(parte, cab.querySelector('p').textContent)); return; }
        if (nome) {
            const t = document.createElement('div'); t.className = 'exec-secao';
            if (parte) {
                t.classList.add(parte.cls);
                const tag = document.createElement('span'); tag.className = 'exec-tag'; tag.textContent = parte.sup; t.appendChild(tag);
                if (primeiraSecao) t.dataset.parte = parte.sup;             // começo da parte: destino do link da página inicial
            }
            const h = document.createElement('h2'); h.textContent = nome; t.appendChild(h);
            if (parte && primeiraSecao) { const f = document.createElement('p'); f.className = 'exec-parte-filtros'; f.textContent = cab.querySelector('p').textContent; t.appendChild(f); }
            cont.appendChild(t);
            primeiraSecao = false;
        }
        copias.forEach(c => { c.classList.add('exec-item'); if (parte) c.classList.add(parte.cls); cont.appendChild(c); });
    });
    return { cont, sup, mes, nomeSup, nomeMes, filtros: cab.querySelector('p').textContent };
}

// ===== Executivo Interior + Leste num PDF só =====
// O painel da Leste baixa o "Resumo para juntar" (JSON): as seções do Executivo em HTML (texto e tabelas, não imagem) e os
// números da página inicial. No painel do Interior, o arquivo é lido e desenhado de novo junto com as seções do Interior,
// na mesma qualidade: página inicial com as duas lado a lado (nomes com link), depois as páginas do Interior e as da Leste.
const EXEC_RESUMO_TIPO = 'faturamento-executivo-resumo';
function supDoPainel() {
    let e = ''; try { e = String((window.parent && window.parent.ESCOPO_ARMAZENAMENTO) || window.ESCOPO_ARMAZENAMENTO || ''); } catch (x) { e = ''; }
    return /leste/i.test(e) ? 'LESTE' : 'INTERIOR';
}
const execParte = (sup) => ({ sup, cls: sup === 'LESTE' ? 'exec-parte-leste' : 'exec-parte-interior' });
function execBaixaTexto(texto, nome, tipo) {
    const url = URL.createObjectURL(new Blob([texto], { type: tipo }));
    const a = document.createElement('a'); a.href = url;
    a.download = String(nome).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9_.-]+/g, '_');
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
}
function execResumoParaJuntar() {
    const sup = supDoPainel(), r = montaExecutivo(false, execParte(sup));
    const dados = { tipo: EXEC_RESUMO_TIPO, versao: 2, sup, mes: ESTADO.mes, nomeMes: r.nomeMes, filtros: r.filtros, gerado: new Date().toISOString(),
                    html: Array.from(r.cont.children).map((c) => c.outerHTML).join('') };
    execBaixaTexto(JSON.stringify(dados), `Resumo_para_juntar_${sup === 'LESTE' ? 'Leste' : 'Interior'}_${r.nomeMes}.json`, 'application/json');
    if (typeof printAviso === 'function') printAviso(`Resumo para juntar baixado. No painel ${sup === 'LESTE' ? 'do Interior' : 'da Leste'}, use Executivo (PDF) ▾ › Interior + Leste e escolha este arquivo.`, 9000);
    return dados;
}
const execEsc = (v) => String(v == null ? '' : v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// gráfico do Resumo para a página inicial: mais baixo (cabem dois numa folha) e, na Leste, as barras do mês atual em ciano
function execGraficoCapa(leste) {
    const cv = document.getElementById('graficoFaturamento'), ch = cv && window.Chart && Chart.getChart ? Chart.getChart(cv) : null;
    if (!ch) return null;
    const ds = ch.data.datasets[1], orig = ds ? ds.backgroundColor : null, dpr = ch.options.devicePixelRatio, w0 = ch.width, h0 = ch.height;
    const pad = ch.options.layout && ch.options.layout.padding, padOrig = pad && typeof pad === 'object' ? { ...pad } : pad;
    const troca = (c) => (/^#1a2740$/i.test(String(c)) ? '#16a5b8' : c);
    const lab = ch.options.plugins && ch.options.plugins.legend && ch.options.plugins.legend.labels, gen = lab && lab.generateLabels;
    try {
        if (leste && ds) ds.backgroundColor = Array.isArray(orig) ? orig.map(troca) : troca(orig);
        if (leste && gen) lab.generateLabels = (c) => gen.call(lab, c).map((x) => ({ ...x, fillStyle: troca(x.fillStyle), strokeStyle: troca(x.strokeStyle) }));
        if (pad && typeof pad === 'object') ch.options.layout.padding = { ...pad, top: 16 };
        ch.options.devicePixelRatio = 3; ch.resize(1000, 210); ch.update('none');
        return ch.toBase64Image('image/png');
    } catch (e) { return null; } finally {
        if (ds) ds.backgroundColor = orig;
        if (gen) lab.generateLabels = gen;
        if (pad && typeof pad === 'object') ch.options.layout.padding = padOrig;
        ch.options.devicePixelRatio = dpr;
        if (w0 && h0) ch.resize(w0, h0); else ch.resize();
        ch.update('none');
    }
}
// bloco do Resumo de uma superintendência na página inicial: faixa com o nome (link para as páginas dela), os 8 cartões,
// o gráfico por grupo e os dias de leitura
function execCapaParte(parte, filtros) {
    const leste = parte.sup === 'LESTE', d = document.createElement('div');
    d.className = 'exec-capa-parte ' + (leste ? 'cap-leste' : 'cap-interior');
    d.innerHTML = `<div class="cap-cab"><span class="cap-tag" data-link-parte="${execEsc(parte.sup)}">${execEsc(parte.sup)}</span><b>Resumo</b>`
        + `<span class="cap-dica">clique no nome para ir às páginas ${leste ? 'da Leste' : 'do Interior'}</span>`
        + `<small>${execEsc(String(filtros || '').replace(/ · Gerado em .*$/, ''))}</small></div>`;
    const kp = document.querySelector('#view-resumo .kpis-grid');
    if (kp) d.appendChild(kp.cloneNode(true));
    const card = document.createElement('div'); card.className = 'cap-grafico';
    const url = execGraficoCapa(leste);
    if (url) { const img = new Image(); img.src = url; img.className = 'exec-grafico'; card.appendChild(img); }
    const dias = document.querySelector('#view-resumo .card-faixa .obs-dias');
    if (dias) { const f = document.createElement('div'); f.className = 'exec-dias-leitura'; f.innerHTML = '<b class="exec-dias-tit">Dias de leitura (média)</b>';
        const v = dias.cloneNode(true); v.className = 'exec-dias-val'; f.appendChild(v); card.appendChild(f); }
    d.appendChild(card);
    d.querySelectorAll('[id]').forEach((x) => x.removeAttribute('id'));
    return d;
}
function execCapaHtml(blocos, nomeMes) {
    const d = document.createElement('div'); d.className = 'exec-capa';
    d.innerHTML = `<div class="cap-tit">Faturamento Água e Esgoto — Executivo Interior e Leste · ${execEsc(nomeMes)}</div>`;
    blocos.forEach((b) => d.appendChild(b));
    return d;
}
function execLeResumo(texto) {
    let j; try { j = typeof texto === 'string' ? JSON.parse(texto) : texto; } catch (e) { throw new Error('o arquivo não é um Resumo para juntar (JSON inválido)'); }
    if (!j || j.tipo !== EXEC_RESUMO_TIPO || typeof j.html !== 'string') throw new Error('o arquivo não é um Resumo para juntar do painel de faturamento');
    if (!(j.versao >= 2)) throw new Error('o Resumo para juntar foi gerado por uma versão anterior do painel: atualize a análise no outro painel e baixe o resumo de novo');
    const t = document.createElement('template'); t.innerHTML = j.html;
    t.content.querySelectorAll('script, iframe, object, embed').forEach((x) => x.remove());          // só conteúdo
    t.content.querySelectorAll('*').forEach((el) => Array.from(el.attributes).forEach((a) => { if (/^on/i.test(a.name) || /^\s*javascript:/i.test(a.value)) el.removeAttribute(a.name); }));
    return { ...j, elementos: Array.from(t.content.children) };
}
function execJuntar(libs, texto) {
    let outro;
    try { outro = execLeResumo(texto); } catch (e) { alert('Não foi possível juntar: ' + e.message + '.'); return null; }
    const meu = supDoPainel();
    if (outro.sup === meu) { alert(`Este arquivo é ${meu === 'LESTE' ? 'da Leste' : 'do Interior'}, o mesmo deste painel: escolha o Resumo para juntar do outro painel.`); return null; }
    if (outro.mes !== ESTADO.mes && !confirm(`O resumo ${outro.sup === 'LESTE' ? 'da Leste' : 'do Interior'} é de ${outro.nomeMes || outro.mes} e este painel está em outro mês. Juntar mesmo assim?`)) return null;
    const r = montaExecutivo(false, execParte(meu));
    const proprio = { sup: meu, elementos: Array.from(r.cont.children) };
    const partes = [proprio, outro].sort((a, b) => (a.sup === 'INTERIOR' ? 0 : 1) - (b.sup === 'INTERIOR' ? 0 : 1));
    // o Resumo de cada parte (exec-capa-parte) sobe para a página inicial; o resto segue nas páginas de cada uma
    const blocos = partes.map((p) => p.elementos.find((el) => el.classList.contains('exec-capa-parte'))).filter(Boolean);
    const cont = r.cont; cont.innerHTML = '';
    cont.classList.add('exec-juntos');
    cont.appendChild(execCapaHtml(blocos, r.nomeMes));
    partes.forEach((p) => p.elementos.forEach((el) => { if (!el.classList.contains('exec-capa-parte')) cont.appendChild(el); }));
    const nome = `Executivo_Interior_e_Leste_${r.nomeMes}`;
    return obterLibsPdf(libs).then((l) => (l ? gerarPdfDireto(cont, l, nome) : Promise.reject(new Error('sem bibliotecas'))))
        .catch((erro) => { console.warn('PDF direto indisponível, usando a impressão:', erro); imprimirDocumentoLeve(cont); });
}

const EXEC_CEL_W = 430;      // largura (px) da folha do Executivo para celular: as letras ficam do tamanho da tela do telefone

// Executivo no celular: as tabelas largas ficam só com as colunas principais.
// Comparativos (mês a mês e orçado por ciclo): Grupo, Faturamento (atual/realizado e anterior/orçado) e Δ Fat. (Abs e %).
// Forecast e indiretas: sai a coluna de diferença em valor (Δ R$ / Δ eventos); fica o Δ %.
function enxugaTabelaCelular(t) {
    // grade da tabela: cada célula com a coluna em que começa e quantas ocupa (considera colspan e rowspan)
    const celulas = [], ocupadas = [];
    Array.from(t.rows).forEach((tr, r) => {
        let col = 0;
        Array.from(tr.cells).forEach((td) => {
            while (ocupadas[r] && ocupadas[r][col]) col++;
            const span = td.colSpan || 1, rs = td.rowSpan || 1;
            for (let i = 0; i < rs; i++) for (let j = 0; j < span; j++) (ocupadas[r + i] = ocupadas[r + i] || [])[col + j] = true;
            celulas.push({ td, col, span, cab: td.tagName === 'TH' && !!td.closest('thead') });
            col += span;
        });
    });
    const nCols = Math.max(0, ...ocupadas.map(l => (l || []).length));
    // rótulo de cada coluna: os títulos do cabeçalho que a cobrem (ex.: "Δ Fat. %")
    const rotulos = Array.from({ length: nCols }, () => []);
    celulas.filter(c => c.cab).forEach(c => { for (let j = 0; j < c.span; j++) rotulos[c.col + j].push(c.td.textContent.replace(/\s+/g, ' ').trim()); });
    const rot = rotulos.map(l => l.join(' '));
    let manter;
    if (t.classList.contains('tabela-comparativo')) manter = (r) => /^(Grupo|Faturamento |Δ Fat\.)/.test(r);
    else if (t.querySelector('th[data-tipo="dreal"]')) manter = (r) => !/^Δ (R\$|eventos)/.test(r);
    else return;
    const fica = rot.map(manter);
    if (!fica.some(Boolean) || fica.every(Boolean)) return;
    celulas.forEach(({ td, col, span }) => {
        let n = 0; for (let j = 0; j < span; j++) if (fica[col + j]) n++;
        if (!n) td.remove(); else if (n < span) td.colSpan = n;
    });
    t.classList.add('exec-enxuta');
}

// jsPDF + html2canvas: o código das bibliotecas vem do site (pasta lib/, passado pelo botão do site como texto);
// no relatório salvo como arquivo, vêm do CDN. Elas rodam DENTRO do documento do PDF (o html2canvas só desenha bem
// elementos do próprio documento). Devolve [{codigo} ou {src}] ou null.
function obterLibsPdf(libs) {
    if (libs && libs.codigo && libs.codigo.length === 2) return Promise.resolve(libs.codigo.map(c => ({ codigo: c })));
    const base = 'https://cdnjs.cloudflare.com/ajax/libs/';
    return Promise.resolve([{ src: base + 'jspdf/2.5.2/jspdf.umd.min.js' }, { src: base + 'html2canvas/1.4.1/html2canvas.min.js' }]);
}

function injetaLibs(doc, libs) {
    return Promise.all(libs.map(l => new Promise((ok, erro) => {
        const sc = doc.createElement('script');
        if (l.codigo) { sc.textContent = l.codigo; doc.head.appendChild(sc); ok(); return; }
        sc.src = l.src; sc.onload = ok; sc.onerror = () => erro(new Error('não carregou ' + l.src));
        doc.head.appendChild(sc);
    })));
}

// Gera o PDF do Executivo e baixa o arquivo: cada quadro vira imagem (html2canvas) e é paginado em A4 paisagem (jsPDF).
// Cada título de seção começa uma página; quadro maior que a página é dividido em partes.
async function gerarPdfDireto(cont, libs, nome) {
    const aviso = document.createElement('div');
    aviso.textContent = 'Gerando o PDF executivo…';
    aviso.style.cssText = 'position:fixed; right:16px; bottom:16px; z-index:99999; background:#1A2740; color:#fff; padding:10px 16px; border-radius:8px; font:600 13px sans-serif; box-shadow:0 6px 20px rgba(0,0,0,.25);';
    document.body.appendChild(aviso);
    const fr = document.createElement('iframe');
    fr.setAttribute('aria-hidden', 'true'); fr.title = 'Executivo';
    // largura de uma folha A4 paisagem (281 mm úteis a 96 dpi): as letras saem do mesmo tamanho da impressão
    // dentro da tela (transparente e atrás de tudo): fora dela o html2canvas desenha a página em branco
    // no celular, a largura da tela de um telefone (EXEC_CEL_W)
    const celular = cont.classList.contains('exec-celular'), larguraBase = celular ? EXEC_CEL_W : 1062;
    fr.style.cssText = `position:fixed; left:0; top:0; width:${larguraBase}px; height:800px; border:0; opacity:0; pointer-events:none; z-index:-1;`;
    document.body.appendChild(fr);
    try {
        const doc = fr.contentDocument;
        doc.open(); doc.write(montaDocumentoExecutivo(cont, true)); doc.close();
        const imgs = Array.from(doc.images);
        await Promise.race([Promise.all([...imgs.map(i => i.complete ? null : new Promise(r => { i.onload = i.onerror = r; })),
            doc.fonts && doc.fonts.ready ? doc.fonts.ready.catch(() => null) : null]), new Promise(r => setTimeout(r, 4000))]);
        // tabela mais larga que a folha (ex.: orçado por ciclo com Abs e %): alarga o documento para caber inteira;
        // a imagem depois é reduzida para a largura da página
        // no celular, a tabela que ainda não cabe diminui a letra (até 9px) antes de alargar a folha
        if (celular) doc.querySelectorAll('#view-executivo table').forEach(t => {
            const cabe = () => t.scrollWidth <= t.parentElement.clientWidth + 1;
            for (let px = 11; px >= 9 && !cabe(); px--) t.style.fontSize = px + 'px';
        });
        let largura = larguraBase;
        doc.querySelectorAll('#view-executivo table').forEach(t => { largura = Math.max(largura, Math.ceil(t.scrollWidth) + (celular ? 24 : 48)); });
        if (largura > larguraBase) { fr.style.width = largura + 'px'; await new Promise(r => setTimeout(r, 50)); }
        await Promise.race([injetaLibs(doc, libs), new Promise((_, r) => setTimeout(() => r(new Error('bibliotecas do PDF demoraram')), 15000))]);
        const w = fr.contentWindow;
        if (!w.jspdf || !w.html2canvas) throw new Error('bibliotecas do PDF indisponíveis');
        const raiz = doc.getElementById('view-executivo') || doc.body.firstElementChild;
        // uma única "foto" do Executivo inteiro (rápido); depois cada quadro é recortado dela pela posição.
        // As posições são medidas na CÓPIA que o html2canvas desenha (onclone), não no documento original: em alguns
        // computadores (barra de rolagem, escala do Windows, fontes) a cópia quebra o texto diferente, os quadros ficam
        // com outra altura e o recorte "escorregava" — o título da seção seguinte ia parar no fim da página anterior.
        // celular: imagem mais fina (a tela do telefone tem mais pontos), sem passar do limite de altura de um canvas (~32 mil px)
        // A4: um pouco mais de definição (até 2,5×) enquanto a altura do documento permitir; com muitas análises, volta a 2×
        const ESC = celular ? Math.max(1, Math.min(3, Math.floor(300000 / Math.max(1, raiz.scrollHeight + 100)) / 10))
            : Math.max(2, Math.min(2.5, Math.floor(300000 / Math.max(1, raiz.scrollHeight + 100)) / 10));
        let medidas = null;
        const foto = await w.html2canvas(raiz, { scale: ESC, backgroundColor: '#FFFFFF', logging: false, imageTimeout: 3000,
            windowWidth: largura, windowHeight: Math.max(800, Math.ceil(raiz.scrollHeight) + 100),
            onclone: (d) => {
                d.documentElement.style.overflow = 'hidden'; d.body.style.overflow = 'hidden';     // sem barra de rolagem na cópia
                const rc = d.getElementById('view-executivo') || d.body.firstElementChild, b0 = rc.getBoundingClientRect();
                medidas = { altura: b0.height, itens: Array.from(rc.children).map(el => {
                    const r = el.getBoundingClientRect(); return { topo: r.top - b0.top, alt: r.height }; }) };
            } });
        const r0 = raiz.getBoundingClientRect();
        const filhos = Array.from(raiz.children);
        // Interior + Leste: a página inicial (exec-capa) e a posição de cada nome (fração do quadro), para os links
        const capaEl = filhos[0] && filhos[0].classList.contains('exec-capa') ? filhos[0] : null;
        const capaLinks = capaEl ? (() => { const cb = capaEl.getBoundingClientRect();
            return Array.from(capaEl.querySelectorAll('[data-link-parte]')).map((t) => { const r = t.getBoundingClientRect();
                return { parte: t.dataset.linkParte, x: (r.left - cb.left) / cb.width, y: (r.top - cb.top) / cb.height, w: r.width / cb.width, h: r.height / cb.height }; }); })() : [];
        const paginasParte = {};
        let capaPos = null;
        // px da cópia → px da foto (a foto tem a altura da cópia × escala)
        const kFoto = medidas && medidas.altura ? foto.height / medidas.altura : ESC;
        const posicao = (el, i) => {
            const m = medidas && medidas.itens.length === filhos.length ? medidas.itens[i] : null;
            if (m) return { topo: m.topo * kFoto, altPx: m.alt * kFoto };
            const r = el.getBoundingClientRect();
            return { topo: (r.top - r0.top) * ESC, altPx: r.height * ESC };
        };
        const recorte = (topoPx, altPx) => {
            const c = document.createElement('canvas'); c.width = foto.width; c.height = Math.max(1, Math.round(altPx));
            c.getContext('2d').drawImage(foto, 0, Math.round(topoPx), foto.width, c.height, 0, 0, foto.width, c.height);
            return c.toDataURL('image/jpeg', 0.92);
        };
        const pdf = celular ? paginaCelular(w, foto, filhos, posicao, recorte) : null;
        if (pdf) { baixaPdf(pdf, nome); return; }
        const pdf4 = new w.jspdf.jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
        const W = 297, H = 210, M = 8, LW = W - 2 * M, LH = H - 2 * M - 6;       // 6 mm do rodapé
        let y = M, primeira = true;
        const novaPagina = () => { pdf4.addPage(); y = M; };
        const mmPorPx = LW / foto.width;
        // Plano de ação: fotografado à parte, numa largura escolhida para encaixar no espaço da página (LW × altura livre):
        // as colunas de texto alargam, as linhas ficam mais baixas e a letra sai maior do que na largura padrão do Executivo
        const fotoPlano = async (el, livreMm) => {
            const f2 = document.createElement('iframe');
            f2.setAttribute('aria-hidden', 'true');
            f2.style.cssText = `position:fixed; left:0; top:0; width:${larguraBase}px; height:800px; border:0; opacity:0; pointer-events:none; z-index:-1;`;
            document.body.appendChild(f2);
            try {
                const d2 = f2.contentDocument;
                d2.open();
                d2.write('<!DOCTYPE html><html lang="pt-BR"><head>' + doc.head.innerHTML + '<style>html, body { margin:0; padding:0; background:#FFFFFF; overflow:hidden !important; }'
                    + ' #view-executivo { padding:0 !important; margin:0 !important; } #view-executivo .exec-plano { margin:0 !important; }'
                    + ' #view-executivo table.tabela-plano td { max-width:none; }</style></head><body><div id="view-executivo" class="' + raiz.className + '">'
                    + el.outerHTML + '</div></body></html>');
                d2.close();
                await Promise.race([d2.fonts && d2.fonts.ready ? d2.fonts.ready.catch(() => null) : null, new Promise((r) => setTimeout(r, 2000))]);
                await injetaLibs(d2, libs);
                const w2 = f2.contentWindow, item = d2.getElementById('view-executivo').firstElementChild, razao = LW / livreMm;
                let melhor = null;
                for (let L = larguraBase; L <= 2600; L += 100) {
                    f2.style.width = L + 'px'; await new Promise((r) => requestAnimationFrame(() => r()));
                    const hh = item.getBoundingClientRect().height, nota = Math.min(1 / L, 1 / (razao * hh));
                    if (!melhor || nota > melhor.nota) melhor = { L, nota };
                }
                f2.style.width = melhor.L + 'px'; await new Promise((r) => setTimeout(r, 50));
                const ret = item.getBoundingClientRect(), altJanela = Math.ceil(ret.height + 20);
                f2.style.height = altJanela + 'px'; await new Promise((r) => setTimeout(r, 30));
                const cv = await w2.html2canvas(item, { scale: 2, backgroundColor: '#FFFFFF', logging: false, imageTimeout: 3000, windowWidth: melhor.L, windowHeight: altJanela });
                return { url: cv.toDataURL('image/jpeg', 0.92), larg: ret.width, alt: ret.height };
            } finally {
                f2.remove();
            }
        };
        // Seções com várias tabelas (Orçado x Realizado e Faturamento Mês a Mês: água + esgoto): se não cabem juntas numa
        // página, mas cabem reduzindo até 60%, vão juntas — a redução se ajusta ao tamanho das tabelas a cada ciclo lido;
        // abaixo de 60% a letra ficaria pequena demais e a seção segue o formato normal (uma tabela por página)
        const juntas = new Map(), pular = new Set();
        filhos.forEach((el, i) => {
            if (!el.classList.contains('exec-secao')) return;
            const itens = [];
            for (let j = i + 1; j < filhos.length && !filhos[j].classList.contains('exec-secao'); j++) itens.push(j);
            if (itens.length < 2 || itens.some((j) => /exec-plano|exec-just-bloco|card-justificativa/.test(filhos[j].className))) return;
            const alturas = itens.map((j) => posicao(filhos[j], j).altPx * mmPorPx);
            if (alturas.some((h) => !h)) return;
            const soma = alturas.reduce((t, h) => t + h, 0) + 3 * (itens.length - 1), livre = LH - posicao(el, i).altPx * mmPorPx - 3;
            if (soma > livre && livre / soma >= 0.6) juntas.set(i, { itens, f: livre / soma });
        });
        for (const [i, el] of filhos.entries()) {
            if (pular.has(i)) continue;
            const { topo, altPx } = posicao(el, i);
            if (!altPx) continue;
            const alt = altPx * mmPorPx;
            if (el === capaEl) {                                      // página inicial: inteira numa página, centralizada
                const k = Math.min(1, LH / alt), ww = LW * k, hh = alt * k, x0 = M + (LW - ww) / 2;
                pdf4.addImage(recorte(topo, altPx), 'JPEG', x0, y, ww, hh);
                capaPos = { x0, y0: y, ww, hh }; y += hh + 3; primeira = false;
                continue;
            }
            if (el.classList.contains('exec-secao') && !primeira && y > M) novaPagina();
            if (el.dataset && el.dataset.parte && !paginasParte[el.dataset.parte]) paginasParte[el.dataset.parte] = pdf4.getNumberOfPages();
            if (juntas.has(i)) {
                pdf4.addImage(recorte(topo, altPx), 'JPEG', M, y, LW, alt);
                y += alt + 3;
                const { itens, f } = juntas.get(i), ww = LW * f;
                itens.forEach((j) => {
                    const p = posicao(filhos[j], j), hh = p.altPx * mmPorPx * f;
                    pdf4.addImage(recorte(p.topo, p.altPx), 'JPEG', M + (LW - ww) / 2, y, ww, hh);
                    y += hh + 3 * f; pular.add(j);
                });
                primeira = false;
                continue;
            }
            if (el.classList.contains('exec-plano')) {
                let livre = M + LH - y;
                if (livre < LH * 0.5) { novaPagina(); livre = LH; }
                try {
                    const fp = await fotoPlano(el, livre), esc = Math.min(LW / fp.larg, livre / fp.alt);     // mm por px
                    if (esc >= (LW / largura) * 0.6) {                    // letra de pelo menos 60% da do resto do Executivo
                        const ww = fp.larg * esc, hh = fp.alt * esc;
                        pdf4.addImage(fp.url, 'JPEG', M + (LW - ww) / 2, y, ww, hh);
                        y += hh + 3; primeira = false;
                        continue;
                    }
                } catch (e) { console.warn('Plano de ação à parte indisponível; segue no formato padrão', e); }
            }
            // quadro mais alto que o espaço (ex.: o plano de ação): reduz para caber inteiro numa página, em vez de cortar em
            // duas — até 60% do tamanho (maior que isso segue em fatias: a letra ficaria pequena demais). Se na página só
            // está o título da seção, o quadro fica com ele (nunca deixa o título sozinho numa página em branco).
            const livre = M + LH - y, REDUZ = 0.6;
            const soTitulo = i > 0 && filhos[i - 1].classList.contains('exec-secao') && y < M + 25;
            const cabeAqui = alt > livre && alt * REDUZ <= livre && (soTitulo || (alt > LH && livre >= LH * 0.5));
            if (cabeAqui || (alt > LH && alt * REDUZ <= LH && !soTitulo)) {
                if (!cabeAqui) novaPagina();
                const hh = M + LH - y, ww = LW * hh / alt;
                pdf4.addImage(recorte(topo, altPx), 'JPEG', M + (LW - ww) / 2, y, ww, hh);
                y += hh + 3;
            } else if (alt <= LH) {
                if (y + alt > M + LH) novaPagina();
                pdf4.addImage(recorte(topo, altPx), 'JPEG', M, y, LW, alt);
                y += alt + 3;
            } else {                                                  // quadro mais alto que a página: fatias de uma página
                // começa logo abaixo do que já está na página (ex.: o título da seção) — antes pulava para a página
                // seguinte e deixava o título sozinho numa página em branco
                if (M + LH - y < LH * 0.3) novaPagina();
                let d = 0;
                while (d < altPx) {
                    const h = Math.min(Math.floor((M + LH - y) / mmPorPx), altPx - d);
                    if (h < 20) { novaPagina(); continue; }               // sem espaço nesta página: segue na próxima
                    pdf4.addImage(recorte(topo + d, h), 'JPEG', M, y, LW, h * mmPorPx);
                    y += h * mmPorPx + 3; d += h;
                    if (d < altPx) novaPagina();
                }
            }
            primeira = false;
        }
        const total = pdf4.getNumberOfPages();
        for (let i = 1; i <= total; i++) {                            // rodapé: página X de N
            pdf4.setPage(i); pdf4.setFontSize(8); pdf4.setTextColor(73, 102, 140);
            pdf4.text(`Águas do Rio · Relatório Executivo · página ${i} de ${total}`, W - M, H - 5, { align: 'right' });
            if (capaPos && i > 1) pdf4.textWithLink('« Página inicial (Interior e Leste)', M, H - 5, { pageNumber: 1 });
        }
        if (capaPos) {                                                // nomes da página inicial levam ao começo de cada parte
            pdf4.setPage(1);
            capaLinks.forEach((l) => { const pg = paginasParte[l.parte]; if (!pg) return;
                pdf4.link(capaPos.x0 + l.x * capaPos.ww, capaPos.y0 + l.y * capaPos.hh, l.w * capaPos.ww, l.h * capaPos.hh, { pageNumber: pg }); });
            try {
                pdf4.outline.add(null, 'Página inicial — Interior e Leste', { pageNumber: 1 });
                Object.entries(paginasParte).forEach(([p, pg]) => pdf4.outline.add(null, p === 'LESTE' ? 'Leste' : 'Interior', { pageNumber: pg }));
            } catch (e) { /* leitor sem marcadores */ }
        }
        baixaPdf(pdf4, nome);
    } finally {
        fr.remove(); aviso.remove();
    }
}

// baixa pelo documento do relatório (o iframe do PDF é removido logo depois; um clique dentro dele cancelaria o download)
function baixaPdf(pdf, nome) {
    const url = URL.createObjectURL(new Blob([pdf.output('blob')], { type: 'application/pdf' }));
    const a = document.createElement('a');
    a.href = url; a.download = String(nome).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9_-]+/g, '_') + '.pdf';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// Executivo no celular: folhas em pé, na largura do telefone, sem espaço em branco. Cada seção é uma folha com a altura
// do seu conteúdo (o leitor de PDF do celular mostra a folha na largura da tela e a pessoa só rola para baixo).
// Seção muito comprida é dividida entre quadros; quadro sozinho mais alto que o limite é fatiado.
function paginaCelular(w, foto, filhos, posicao, recorte) {
    const PW = 120, M = 4, RODAPE = 7, LW = PW - 2 * M, mmPorPx = LW / foto.width;
    const MAX = 1400;                                              // altura máxima de uma folha (mm); o PDF aceita até ~5000
    // grupos: o cabeçalho com os indicadores, depois um por título de seção
    const grupos = [];
    filhos.forEach((el, i) => {
        const p = posicao(el, i); if (!p.altPx) return;
        if (!grupos.length || el.classList.contains('exec-secao')) grupos.push([]);
        grupos[grupos.length - 1].push(p);
    });
    // folhas: [{ partes: [{topo, altPx}] }]; cada parte é um recorte contínuo da foto
    const folhas = [];
    const maxPx = (MAX - 2 * M - RODAPE) / mmPorPx;
    grupos.forEach((g) => {
        let atual = null;
        g.forEach((p) => {
            const fim = p.topo + p.altPx;
            if (atual && fim - atual.topo <= maxPx) { atual.fim = fim; return; }
            if (atual) folhas.push(atual);
            if (p.altPx <= maxPx) { atual = { topo: p.topo, fim }; return; }
            for (let d = 0; d < p.altPx; d += maxPx) folhas.push({ topo: p.topo + d, fim: Math.min(fim, p.topo + d + maxPx) });
            atual = null;
        });
        if (atual) folhas.push(atual);
    });
    if (!folhas.length) return null;
    const alturaMm = (f) => (f.fim - f.topo) * mmPorPx + 2 * M + RODAPE;
    // orientação pela forma da folha: folha mais baixa que larga (seção curta) com "portrait" fazia o jsPDF trocar
    // largura e altura — a folha ficava estreita e cortava a tabela e o rodapé à direita
    const orient = (ph) => (ph >= PW ? 'portrait' : 'landscape');
    const pdf = new w.jspdf.jsPDF({ orientation: orient(alturaMm(folhas[0])), unit: 'mm', format: [PW, alturaMm(folhas[0])], compress: true });
    folhas.forEach((f, i) => {
        const PH = alturaMm(f);
        if (i) pdf.addPage([PW, PH], orient(PH));
        pdf.addImage(recorte(f.topo, f.fim - f.topo), 'JPEG', M, M, LW, (f.fim - f.topo) * mmPorPx);
        pdf.setFontSize(7); pdf.setTextColor(73, 102, 140);
        pdf.text(`Águas do Rio · Relatório Executivo · ${i + 1} de ${folhas.length}`, PW - M, PH - 3.5, { align: 'right' });
    });
    return pdf;
}

// Imprime só o conteúdo do Executivo num documento à parte (iframe escondido), com os estilos do relatório.
// Imprimir o relatório inteiro (vários MB com as bases embutidas) fazia a visualização de impressão falhar e o PDF
// salvo sair corrompido ("Não é possível abrir este arquivo").
function montaDocumentoExecutivo(cont, telaComoImpressao) {
    let estilos = Array.from(document.querySelectorAll('style')).map(s => s.textContent).join('\n');
    // PDF direto: o documento é desenhado na tela, então as regras de impressão do Executivo passam a valer na tela também
    if (telaComoImpressao) estilos = estilos.replace(/@media\s+print/g, '@media all') +
        '\n#view-executivo .card, #view-executivo .tabela-wrap { overflow: visible !important; }' +   // nada cortado na foto
        '\nhtml, body { overflow: hidden !important; }';            // sem barra de rolagem: a largura não muda entre documento e foto
    const fontes = telaComoImpressao ? '' : Array.from(document.querySelectorAll('link[rel="stylesheet"], link[rel="preconnect"]')).map(l => l.outerHTML).join('');
    return '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>' +
        (document.title || 'Relatório Executivo').replace(/</g, '&lt;') + ' — Executivo</title>' + fontes +
        '<style>' + estilos + '\n#view-executivo{display:block !important}</style></head>' +
        // PDF direto: sem a classe modo-executivo — a regra dela esconde todo filho do <body>, inclusive o quadro de
        // trabalho que o html2canvas coloca ali (a página saía em branco)
        (telaComoImpressao ? '<body>' : '<body class="modo-executivo">') +
        cont.outerHTML + '</body></html>';
}

function imprimirDocumentoLeve(cont) {
    const antigo = document.getElementById('frame-executivo'); if (antigo) antigo.remove();
    const fr = document.createElement('iframe');
    fr.id = 'frame-executivo'; fr.setAttribute('aria-hidden', 'true'); fr.title = 'Executivo';
    fr.style.cssText = 'position:fixed; right:0; bottom:0; width:1px; height:1px; border:0; opacity:0; pointer-events:none;';
    document.body.appendChild(fr);
    const doc = fr.contentDocument;
    doc.open(); doc.write(montaDocumentoExecutivo(cont)); doc.close();
    const imgs = Array.from(doc.images);
    const prontas = Promise.all(imgs.map(i => i.complete ? null : new Promise(r => { i.onload = i.onerror = r; })));
    const fontes = doc.fonts && doc.fonts.ready ? doc.fonts.ready.catch(() => null) : null;
    Promise.race([Promise.all([prontas, fontes]), new Promise(r => setTimeout(r, 3000))]).then(() => {
        const w = fr.contentWindow;
        const tira = () => setTimeout(() => fr.remove(), 1000);
        w.addEventListener('afterprint', tira);
        w.focus();
        w.print();
        setTimeout(() => { if (document.body.contains(fr)) fr.remove(); }, 120000);   // garantia, se afterprint não vier
    });
}

// ===== Situação do grupo (aba Diretas): o selo é editável — a escolha manual vale para o grupo em todas as tabelas =====
// Guardada no navegador por mês (como as edições do forecast); "Automático" volta à regra (LIS / Aguardando / Em Análise / Liberado).
const SIT_LS = 'faturamento_situacao_grupo';
const SIT_OPCOES = ['Liberado', 'Em Análise', 'LIS', 'Aguardando'];
const SIT_CLASSE = { 'Liberado': 'sit-liberado', 'Em Análise': 'sit-analise', 'LIS': 'sit-lis', 'Aguardando': 'sit-aguardando' };
let sitManuais = {};
try { sitManuais = JSON.parse(localStorage.getItem(SIT_LS) || '{}') || {}; } catch (e) { /* sem armazenamento: vale só nesta abertura */ }
function sitSalvar() {
    try { localStorage.setItem(SIT_LS, JSON.stringify(sitManuais)); } catch (e) { /* ignora */ }
    // "Somente grupos liberados" e o "em análise (retida)" (só em grupo não liberado) acompanham a situação escolhida
    if (typeof garRedesenhar === 'function') setTimeout(garRedesenhar, 0);
    if (typeof syncSituacao !== 'undefined') syncSituacao.agendar();
}
function sitAplicar(el) {
    const auto = el.dataset.sitAuto, man = (sitManuais[el.dataset.sitRef] || {})[el.dataset.sitGrupo];
    const v = man || auto;
    el.className = 'sit-grupo ' + (SIT_CLASSE[v] || '') + (man ? ' sit-manual' : '');
    el.textContent = v;
    if (man) { const l = document.createElement('span'); l.className = 'sit-lapis'; l.textContent = ' ✎'; el.appendChild(l); }
    el.title = man ? `Alterada manualmente (automática: ${auto}) — clique para mudar` : 'Situação automática — clique para alterar';
}
function sitAplicarGrupo(ref, grupo) {
    document.querySelectorAll('.sit-grupo[data-sit-grupo]').forEach(el => {
        if (el.dataset.sitRef === ref && el.dataset.sitGrupo === grupo) sitAplicar(el);
    });
}
document.querySelectorAll('.sit-grupo[data-sit-grupo]').forEach(sitAplicar);
// Grupos que abrem marcados: os Liberados e os Em Análise (situação manual, se houver, senão a automática). Vale até a
// pessoa mexer no filtro de grupos nesta abertura (gruposAuto = false).
window.gruposAuto = true;
function gruposPadrao() {
    const ok = new Set(), vistos = new Set();
    document.querySelectorAll('.sit-grupo[data-sit-grupo]').forEach((el) => {
        const g = el.dataset.sitGrupo, man = (sitManuais[el.dataset.sitRef] || {})[g], v = man || el.dataset.sitAuto;
        vistos.add(g); if (v === 'Liberado' || v === 'Em Análise') ok.add(g);
    });
    return vistos.size && ok.size ? ok : null;                     // sem situação nos dados: todos marcados
}
// grupos com situação Liberado (manual, se houver, senão a automática) — chave "Somente grupos liberados" do Resumo de Ganhos
function gruposLiberados() {
    const ok = new Set();
    document.querySelectorAll('.sit-grupo[data-sit-grupo]').forEach((el) => {
        const g = el.dataset.sitGrupo, man = (sitManuais[el.dataset.sitRef] || {})[g];
        if ((man || el.dataset.sitAuto) === 'Liberado') ok.add(g);
    });
    return ok;
}
window.aplicarGruposPadrao = function () {
    const ok = gruposPadrao();
    document.querySelectorAll('.chk-grupo').forEach((c) => { c.checked = !ok || ok.has(normGrupo(c.value)); });
    if (typeof filtrarPorGrupo === 'function') filtrarPorGrupo();
    try { const p = window.parent; if (p && p !== window && p.sincronizaGruposTopo) p.sincronizaGruposTopo(); } catch (e) {}
};
function sitEditar(el) {
    if (el.nextElementSibling && el.nextElementSibling.classList.contains('sit-escolha')) return;
    const ref = el.dataset.sitRef, grupo = el.dataset.sitGrupo, man = (sitManuais[ref] || {})[grupo] || '';
    const sel = document.createElement('select');
    sel.className = 'sit-escolha';
    sel.setAttribute('aria-label', 'Situação do grupo ' + grupo);
    [['', `Automático (${el.dataset.sitAuto})`]].concat(SIT_OPCOES.map(o => [o, o])).forEach(([v, t]) => {
        const op = document.createElement('option'); op.value = v; op.textContent = t; if (v === man) op.selected = true; sel.appendChild(op);
    });
    let fechada = false;
    const fecha = () => { if (fechada) return; fechada = true; sel.remove(); el.style.display = ''; };
    sel.addEventListener('change', () => {
        const m = sitManuais[ref] = sitManuais[ref] || {};
        if (sel.value) m[grupo] = sel.value; else delete m[grupo];
        if (!Object.keys(m).length) delete sitManuais[ref];
        sitSalvar(); sitAplicarGrupo(ref, grupo); fecha();
    });
    sel.addEventListener('blur', fecha);
    sel.addEventListener('keydown', ev => { if (ev.key === 'Escape') fecha(); });
    el.style.display = 'none';
    el.after(sel);
    sel.focus();
}
document.addEventListener('click', e => {
    const el = e.target.closest && e.target.closest('.sit-grupo[data-sit-grupo]');
    if (el) sitEditar(el);
});
document.addEventListener('keydown', e => {
    const el = e.target.closest && e.target.closest('.sit-grupo[data-sit-grupo]');
    if (el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); sitEditar(el); }
});


// ===== Ajustes compartilhados na pasta do SharePoint (forecast editado e Situação dos grupos) =====
// Com o relatório aberto pelo site e a pasta conectada, cada alteração vai para ajustes_relatorio.json na pasta (o OneDrive
// sincroniza): quem abrir a mesma pasta vê os mesmos valores. Ao gravar, só as chaves alteradas aqui entram no arquivo
// (o que outra pessoa mudou em outras linhas é mantido). A cada minuto o relatório relê o arquivo.
function compartilhado() {
    try { const p = window.parent; if (p && p !== window && p.arquivoCompartilhado && p.arquivoCompartilhado.disponivel()) return p.arquivoCompartilhado; }
    catch (e) { /* relatório aberto fora do site */ }
    return ajustesCopia() ? COPIA_LEITURA : null;
}
// Nuvem ao lado da versão (no site): ✓ quando tudo foi salvo na pasta, ✕ quando alguma alteração ficou só aqui.
const pendentesNuvem = new Set();
function marcaNuvem(nome, r) {
    const comp = compartilhado();
    if (r.ok) pendentesNuvem.delete(nome); else pendentesNuvem.add(nome);
    // salvo: texto curto ao lado da nuvem do cabeçalho do site (não cobre a tabela); erro: aviso grande, que precisa ser visto
    let noCabecalho = false;
    if (r.ok) { try { const p = window.parent; noCabecalho = !!(p && p !== window && p.salvoNuvem && p.salvoNuvem(`Salvo: ${nome}`)); } catch (e) { noCabecalho = false; } }
    if (!noCabecalho) avisoNuvem(r.ok ? `${nome}: alteração salva na pasta "${comp ? comp.pasta() : ''}" — vale para todos` : `${nome}: salvo só neste navegador (${r.motivo})`, !r.ok);
    try {
        const p = window.parent;
        if (p && p !== window && p.estadoNuvem) p.estadoNuvem(!pendentesNuvem.size,
            pendentesNuvem.size ? `Não salvo na pasta: ${Array.from(pendentesNuvem).join(', ')}` : `Tudo salvo na pasta "${comp ? comp.pasta() : ''}"`);
    } catch (e) { /* relatório aberto fora do site */ }
}
// clique na nuvem: grava tudo o que está na tela e relê a pasta; devolve true se tudo foi salvo
window.sincronizarTudo = async function () {
    if (!compartilhado()) return false;
    const r = [await syncForecast.empurrar(), await syncSituacao.empurrar(), await syncGarantia.empurrar(), await syncGarLiberadas.empurrar(), await syncFechamento.empurrar(), await syncPlano.empurrar(), await syncOnePage.empurrar(), (typeof syncProjCiclos !== 'undefined' ? await syncProjCiclos.empurrar() : true), await salvarJustificativas()];
    puxarAjustesCompartilhados(); lerJustificativasDaPasta();
    return r.every(Boolean);
};
function avisoNuvem(texto, erro) {
    let el = document.getElementById('avisoNuvem');
    if (!el) { el = document.createElement('div'); el.id = 'avisoNuvem'; document.body.appendChild(el); }
    el.textContent = texto; el.className = erro ? 'erro' : ''; el.style.display = 'block';
    clearTimeout(avisoNuvem.t); avisoNuvem.t = setTimeout(() => { el.style.display = 'none'; }, erro ? 9000 : 5000);
}
const igualJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const copiaJson = (o) => JSON.parse(JSON.stringify(o || {}));
// Campo em edição (texto, número, lista, editor): nada que venha da pasta substitui a tela enquanto a pessoa digita — antes,
// o retorno da gravação ou a atualização a cada 2 s redesenhava a tabela e tirava o cursor da caixa no meio da frase.
function editandoAlgo() {
    const a = document.activeElement;
    return !!(a && a !== document.body && ((a.matches && a.matches('input:not([type=checkbox]):not([type=radio]):not([type=button]), textarea, select')) || a.isContentEditable));
}
function criaSync(secao, nome, obter, definir, redesenhar, ocupado) {
    let base = null, timer = null, adiado = false;
    const espera = () => editandoAlgo() || (ocupado && ocupado());
    async function puxar() {
        const comp = compartilhado();
        if (!comp || timer || pendentesNuvem.has(nome)) return;   // não atropela o que ainda vai ser salvo
        if (espera()) { adiado = true; return; }                 // relê quando a pessoa sair do campo
        const d = await comp.ler();
        if (!d) return;
        if (!d[secao]) { if (base === null) base = {}; return; }   // nunca salvo na pasta: fica o que há neste navegador
        if (espera() || timer) { adiado = true; return; }        // começou a digitar durante a leitura
        const remoto = d[secao].mapa || {};
        if (!igualJson(remoto, obter())) {
            definir(copiaJson(remoto)); redesenhar();
            if (base !== null) avisoNuvem(`${nome}: atualizado com alterações salvas por outra pessoa`);
        }
        base = copiaJson(remoto);
    }
    async function empurrar() {
        const comp = compartilhado();
        if (!comp) return false;
        const atual = copiaJson(obter()), antes = base || {};
        const r = await comp.atualizar((d) => {
            const sec = d[secao] = d[secao] || { mapa: {} }, m = sec.mapa = sec.mapa || {};
            new Set([...Object.keys(atual), ...Object.keys(antes)]).forEach(k => {
                if (!(k in atual)) delete m[k];
                else if (!igualJson(atual[k], antes[k])) m[k] = atual[k];
            });
            sec.atualizado = new Date().toISOString();
        });
        if (r.ok) {
            base = copiaJson(r.dados[secao].mapa);
            // o que foi digitado enquanto gravava fica (e vai na próxima gravação); de fora, entra só o que outra pessoa mudou
            const agora = obter(), junto = copiaJson(base);
            let digitouDepois = false;
            new Set([...Object.keys(atual), ...Object.keys(agora)]).forEach(k => {
                if (igualJson(atual[k], agora[k])) return;
                digitouDepois = true;
                if (k in agora) junto[k] = copiaJson(agora[k]); else delete junto[k];
            });
            if (!igualJson(junto, agora)) {
                if (espera()) adiado = true;                     // redesenha quando sair do campo
                else { definir(junto); redesenhar(); }
            }
            if (digitouDepois) agendar();
        }
        marcaNuvem(nome, r);
        return r.ok;
    }
    function agendar() { clearTimeout(timer); timer = setTimeout(() => { timer = null; empurrar(); }, 700); }
    // saiu do campo: aplica o que ficou esperando (outra pessoa salvou enquanto digitava)
    document.addEventListener('focusout', () => setTimeout(() => { if (adiado && !espera()) { adiado = false; puxar(); } }, 400));
    return { puxar, empurrar, agendar };
}
var syncForecast = criaSync('forecast', 'Forecast', () => prevEdicoes,
    (m) => { prevEdicoes = m; try { localStorage.setItem(PREV_CHAVE_LS, JSON.stringify({ edicoes: prevEdicoes, oculta: prevOculta, ocultaInd: prevOcultaInd })); } catch (e) {} },
    () => prevRecalcularTodas(),
    () => document.activeElement && document.activeElement.classList && (document.activeElement.classList.contains('p-prev') || document.activeElement.classList.contains('p-fech')));
var syncSituacao = criaSync('situacao', 'Situação do grupo',
    () => { const plano = {}; Object.entries(sitManuais).forEach(([ref, gs]) => Object.entries(gs).forEach(([g, v]) => { plano[ref + '|' + g] = v; })); return plano; },
    (plano) => { sitManuais = {}; Object.entries(plano).forEach(([k, v]) => { const i = k.lastIndexOf('|'); (sitManuais[k.slice(0, i)] = sitManuais[k.slice(0, i)] || {})[k.slice(i + 1)] = v; });
                 try { localStorage.setItem(SIT_LS, JSON.stringify(sitManuais)); } catch (e) {} },
    () => { document.querySelectorAll('.sit-grupo[data-sit-grupo]').forEach(sitAplicar);
            if (window.gruposAuto) window.aplicarGruposPadrao(); },        // situação manual chegou da pasta: refaz os grupos padrão
    () => !!document.querySelector('select.sit-escolha'));
function puxarAjustesCompartilhados() {
    syncForecast.puxar(); syncSituacao.puxar();
    if (typeof syncGarantia !== 'undefined') syncGarantia.puxar();
    if (typeof syncGarLiberadas !== 'undefined') syncGarLiberadas.puxar();
    if (typeof syncFechamento !== 'undefined') syncFechamento.puxar();
    if (typeof syncPlano !== 'undefined') syncPlano.puxar();
    if (typeof syncOnePage !== 'undefined') syncOnePage.puxar();
    if (typeof syncProjCiclos !== 'undefined') syncProjCiclos.puxar();
}
// chamado pelo site quando o arquivo da pasta mudou (outra pessoa salvou) ou ao voltar para a aba
window.puxarTudoDaPasta = function () { puxarAjustesCompartilhados(); lerJustificativasDaPasta(); };
puxarAjustesCompartilhados();
setInterval(puxarAjustesCompartilhados, 60000);


// ===== Preferências de visualização (de cada pessoa, neste navegador) =====
// Ocultar forecast (Forecast e Indiretas), Orçado por ciclo, visão Analítica/Sintética e Mostrar todas as colunas ficam
// salvos só aqui, na última escolha de cada um — mudar não altera a tela de mais ninguém. Superintendência, Comparar, Mês e
// Grupos são guardados pelo site (index.html), também por pessoa. O que é DADO (forecast editado, situação dos grupos,
// justificativas, garantia, plano de ação) continua no ajustes_relatorio.json da pasta, para todos.
const CONFIG_LS = 'faturamento_config_local';
let aplicandoConfig = false;
function lerConfig() {
    const sel = document.getElementById('selOrcCiclo'), vt = document.getElementById('view-tabelas');
    const sint = document.querySelector('.sitl-visao button[data-visao="sintetica"].ativo');
    return {
        ocultaForecast: !!prevOculta, ocultaIndiretas: !!prevOcultaInd,
        orcadoCiclo: sel ? sel.value : '',
        visaoSituacao: sint ? 'sintetica' : 'analitica',
        todasColunas: vt ? !vt.classList.contains('compacto') : false,
    };
}
function configAlterada() {
    if (aplicandoConfig) return;
    try { localStorage.setItem(CONFIG_LS, JSON.stringify(lerConfig())); } catch (e) { /* sem armazenamento */ }
}
function aplicarConfig(c) {
    aplicandoConfig = true;
    try {
        if ('ocultaForecast' in c || 'ocultaIndiretas' in c) {
            prevOculta = !!c.ocultaForecast; prevOcultaInd = !!c.ocultaIndiretas;
            try { localStorage.setItem(PREV_CHAVE_LS, JSON.stringify({ edicoes: prevEdicoes, oculta: prevOculta, ocultaInd: prevOcultaInd })); } catch (e) {}
            previsaoAplicarVisibilidade();
        }
        const sel = document.getElementById('selOrcCiclo');
        if (c.orcadoCiclo && sel && Array.from(sel.options).some(o => o.value === c.orcadoCiclo) && sel.value !== c.orcadoCiclo) selecionarOrcadoCiclo(c.orcadoCiclo);
        if (c.visaoSituacao) sitlVisao(c.visaoSituacao);
        const vt = document.getElementById('view-tabelas');
        if ('todasColunas' in c && vt && vt.classList.contains('compacto') === !!c.todasColunas) alternarColunas();
    } finally { aplicandoConfig = false; }
}
document.addEventListener('DOMContentLoaded', () => {
    let c = null; try { c = JSON.parse(localStorage.getItem(CONFIG_LS) || 'null'); } catch (e) { c = null; }
    if (c) aplicarConfig(c);
});

// ===== Aba Garantia: Top 1000 · Análise de Garantia · Resumo de Ganhos =====
// Dados (script#garantia-dados, JSON em gzip): uma linha por matrícula, já no ranking da média do faturado (R$) dos
// meses fechados. A análise manual (média do sistema, motivo, retorno, foto do faturado) fica em garItens e vai para a
// seção "garantia" do ajustes_relatorio.json — a mesma análise para todos.
const GAR = { dados: null, porLig: new Map(), ref: '', top: 1000, refs: [], tarifa: null, soAnalise: false, busca: [],
              ordem: { campo: 'rank', desc: false }, carregando: null };
const GAR_LS = 'faturamento_garantia';
let garItens = {};
try { garItens = JSON.parse(localStorage.getItem(GAR_LS) || '{}') || {}; } catch (e) { /* sem armazenamento */ }
const garEsc = (v) => String(v == null ? '' : v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const garR = (v) => (v == null || isNaN(v) ? '–' : 'R$ ' + fmtBR(v, 2));
const garN = (v, d) => (v == null || isNaN(v) ? '–' : fmtBR(v, d || 0));
// Em análise = Situação Conta EM ANALISE ou (teste) Situação Lançamento com "RETIDA" no nome num grupo ainda não liberado:
// muitas contas aparecem como liberadas na Situação Conta e ainda estão retidas no lançamento.
const garNormSit = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim();
// RETIDA só vale nos grupos que ainda NÃO estão liberados (Situação do grupo da aba Diretas: automática, pela mesma regra da
// etapa 2 — nenhuma conta EM ANALISE no grupo = Liberado —, ou a escolhida à mão). Grupo liberado: vale só a Situação Conta.
let garLibCache = null;
const garGruposLib = () => { if (!garLibCache) { garLibCache = gruposLiberados(); setTimeout(() => { garLibCache = null; }, 0); } return garLibCache; };
const garRetida = (d) => !!d && /RETID/.test(garNormSit(d.lanc)) && !garGruposLib().has(normGrupo(d.grupo));
// Liberada à mão: o botão ao lado da situação (Top 1000 e Aumentos e quedas) marca a matrícula como já liberada no mês, por cima
// da Situação Conta / lançamento. Fica na seção "garantiaLiberadas" do ajustes_relatorio.json (vale para todos).
const GAR_LIB_LS = 'faturamento_gar_liberadas';
let garLibManual = {};
try { garLibManual = JSON.parse(localStorage.getItem(GAR_LIB_LS) || '{}') || {}; } catch (e) { garLibManual = {}; }
const garLiberadaManual = (d) => !!d && !!garLibManual[`${GAR.ref}|${d.lig}`];
const garEmAnaliseAuto = (d) => !!d && (garNormSit(d.sit) === 'EM ANALISE' || garRetida(d));
const garEmAnalise = (d) => garEmAnaliseAuto(d) && !garLiberadaManual(d);
const garRotSit = (d) => (garLiberadaManual(d) ? 'Liberada (manual)' : garNormSit(d.sit) === 'EM ANALISE' ? 'Em análise' : garRetida(d) ? 'Em análise (retida)' : (d.sit || ''));
// célula da situação: selo + botão (✓ Liberar quando em análise; ↺ para desfazer a marcação manual)
function garSitCelula(d, vazio) {
    if (!d.sit && !garLiberadaManual(d)) return vazio;
    const an = garEmAnalise(d), man = garLiberadaManual(d), lig = garEsc(String(d.lig));
    const selo = `<span class="gar-sit ${an ? 'gar-sit-analise' : 'gar-sit-lib'}"${man ? ` title="Marcada como liberada em ${garEsc(new Date(garLibManual[`${GAR.ref}|${d.lig}`]).toLocaleDateString('pt-BR'))}"` : ''}>${garEsc(an || man ? garRotSit(d) : d.sit)}</span>`;
    const btn = man ? `<button type="button" class="gar-lib-btn gar-lib-desfaz" data-lib-lig="${lig}" title="Desfazer: voltar à situação da fatura">↺</button>`
        : an ? `<button type="button" class="gar-lib-btn" data-lib-lig="${lig}" title="Marcar esta matrícula como já liberada">✓ Liberar</button>` : '';
    return `<span class="gar-sit-cel">${selo}${btn}</span>`;
}
const garVar = (atual, media) => (atual == null || !media ? null : (atual - media) / media);

function garCarregar() {
    if (GAR.carregando) return GAR.carregando;
    GAR.carregando = (async () => {
        const el = document.getElementById('garantia-dados');
        if (!el) return null;
        const j = JSON.parse(new TextDecoder('utf-8').decode(await bytesEmbutidos(el)));
        GAR.ref = j.refAtual; GAR.top = j.top || 1000; GAR.refs = j.refs || [];
        GAR.dados = j.linhas.map((l) => Object.fromEntries(j.colunas.map((c, i) => [c, l[i]])));
        GAR.porLig = new Map(GAR.dados.map((d) => [String(d.lig), d]));
        GAR.lista = GAR.dados.filter((d) => d.rank && d.rank <= GAR.top);      // o Top 1000 (separado uma vez só)
        try { GAR.tarifa = JSON.parse(document.getElementById('tarifa-dados').textContent); } catch (e) { GAR.tarifa = null; }
        return GAR.dados;
    })();
    return GAR.carregando;
}
// filtro de grupos lido da tela uma vez por redesenho (ler para cada matrícula deixava a aba lenta)
let garGrupos = null;
function garVisivel(d) {
    if (!d) return true;                                         // matrícula digitada que não está na base do mês
    if (ESTADO.sup !== 'TODAS' && d.sup !== ESTADO.sup) return false;
    return !garGrupos || garGrupos.has(normGrupo(d.grupo));
}
const garEco = (d) => ({ res: d.res || 0, com: d.com || 0, ind: d.ind || 0, pub: d.pub || 0 });
// dica dos valores pela tarifa: quantos dias da leitura do grupo ficaram na tarifa antiga e na nova
function garDicaTarifa(d) {
    const t = d && GAR.tarifa && window.Tarifa && Tarifa.dicaPeriodo ? Tarifa.dicaPeriodo(GAR.tarifa, d.grupo) : '';
    return t ? ` title="${garEsc(t)}"` : '';
}
function garCalculado(d, media) {
    if (!d || media == null || media === '' || !GAR.tarifa || !window.Tarifa) return null;
    return Tarifa.valorNoPeriodo(GAR.tarifa, +media, d.cat, garEco(d), d.esg, d.grupo);
}

// --- Top 1000 ---
const GAR_COLS_TOP = [
    ['rank', '#', 'n'], ['lig', 'Matrícula', 't'], ['nome', 'Cliente', 't'], ['cat', 'Categoria', 't'], ['loc', 'Localidade', 't'],
    ['grupo', 'Grupo', 't'], ['sup', 'SUP', 't'], ['eco', 'Econ.', 'n'], ['mMed', 'Média cons. medido (m³)', 'n'],
    ['mCons', 'Média cons. faturado (m³)', 'n'], ['cons', 'Cons. faturado atual (m³)', 'n'], ['dCons', 'Δ% cons.', 'n'],
    ['mVal', 'Média faturado (R$)', 'n'], ['val', 'Faturado atual (R$)', 'n'], ['dValR', 'Δ R$', 'n'], ['dVal', 'Δ% R$', 'n'], ['sit', 'Situação conta', 't'],
];
function garValorCol(d, c) {
    if (c === 'eco') return (d.res || 0) + (d.com || 0) + (d.ind || 0) + (d.pub || 0);
    if (c === 'dCons') return garVar(d.cons, d.mCons);
    if (c === 'dVal') return garVar(d.val, d.mVal);
    if (c === 'dValR') return d.val != null && d.mVal != null ? d.val - d.mVal : null;     // faturado atual − média faturada
    return d[c];
}
function garLinhasTop() {
    const busca = GAR.busca;                             // filtro por matrícula (parte do número; várias separadas por espaço)
    let ls = GAR.lista.filter((d) => garVisivel(d) && (!GAR.soAnalise || garEmAnalise(d)) && !garOcultaAnalisada(d) && (!GAR_CAT_TOP.cats || GAR_CAT_TOP.cats.has(garCat(d)))
        && (!busca.length || busca.some((t) => String(d.lig).includes(t))));
    const { campo, desc } = GAR.ordem;
    const num = GAR_COLS_TOP.find((c) => c[0] === campo)?.[2] !== 't';
    ls.sort((a, b) => {
        let x = garValorCol(a, campo), y = garValorCol(b, campo);
        if (num) { x = x == null ? -Infinity : x; y = y == null ? -Infinity : y; return desc ? y - x : x - y; }
        return desc ? String(y || '').localeCompare(String(x || '')) : String(x || '').localeCompare(String(y || ''));
    });
    return ls;
}
// filtro de categoria (lista com caixas, como o filtro de grupos do cabeçalho): uma instância por sub-aba; cats null = todas
const garCat = (d) => String((d && d.cat) || '').trim() || '(sem categoria)';
function garFiltroCategoria(p, fonte, aoMudar) {
    // p: prefixo dos ids (p+'DD', p+'Btn', p+'Lista', p+'Todas'); fonte(): matrículas para contar; aoMudar(): redesenha
    const f = { cats: null }, el = (s) => document.getElementById(p + s), chk = p + '-chk';
    f.montar = () => {
        const lista = el('Lista'); if (!lista || lista.dataset.pronta) return;
        const n = {}; (fonte() || []).forEach((d) => { const c = garCat(d); n[c] = (n[c] || 0) + 1; });
        const cats = Object.keys(n).sort((a, b) => a.localeCompare(b, 'pt-BR'));
        lista.innerHTML = `<label><input type="checkbox" id="${p}Todas" checked> <b>Selecionar todas</b></label><hr>`
            + cats.map((c) => `<label><input type="checkbox" class="${chk}" value="${garEsc(c)}" checked> ${garEsc(c)} <small>(${n[c]})</small></label>`).join('');
        lista.dataset.pronta = '1';
    };
    const ler = () => {
        const caixas = Array.from(document.querySelectorAll(`#${p}Lista .${chk}`)), marc = caixas.filter((c) => c.checked);
        f.cats = marc.length === caixas.length ? null : new Set(marc.map((c) => c.value));
        const todas = el('Todas');
        if (todas) { todas.checked = marc.length === caixas.length; todas.indeterminate = marc.length > 0 && marc.length < caixas.length; }
        const b = el('Btn');
        if (b) { b.textContent = (!f.cats ? 'Todas' : marc.length === 1 ? marc[0].value : `${marc.length} de ${caixas.length}`) + ' ▾'; b.classList.toggle('ativo', !!f.cats); }
        aoMudar();
    };
    document.addEventListener('change', (e) => {
        if (e.target.id === p + 'Todas') { document.querySelectorAll(`#${p}Lista .${chk}`).forEach((c) => { c.checked = e.target.checked; }); ler(); }
        else if (e.target.classList && e.target.classList.contains(chk)) ler();
    });
    document.addEventListener('click', (e) => {
        const dd = el('DD'); if (!dd) return;
        if (e.target.id === p + 'Btn') { const ab = dd.classList.toggle('aberto'); e.target.setAttribute('aria-expanded', ab ? 'true' : 'false'); return; }
        if (!dd.contains(e.target)) { dd.classList.remove('aberto'); el('Btn').setAttribute('aria-expanded', 'false'); }
    });
    document.addEventListener('keydown', (e) => {
        const dd = el('DD');
        if (e.key === 'Escape' && dd && dd.classList.contains('aberto')) { dd.classList.remove('aberto'); el('Btn').focus(); }
    });
    return f;
}
const GAR_CAT_TOP = garFiltroCategoria('garCat', () => GAR.lista, () => garDesenharTop());
function garDesenharTop() {
    const tab = document.getElementById('garTabelaTop'); if (!tab || !GAR.dados) return;
    GAR_CAT_TOP.montar();
    garGrupos = gruposFiltro();
    const { campo, desc } = GAR.ordem;
    tab.tHead.innerHTML = '<tr>' + GAR_COLS_TOP.map(([c, t, tipo]) => `<th class="gar-ord ${tipo === 'n' ? 'num' : ''}" data-ord="${c}" tabindex="0" title="Ordenar">${t}${c === campo ? (desc ? ' ▼' : ' ▲') : ''}</th>`).join('') + '<th></th></tr>';
    const ls = garLinhasTop();
    const naAnalise = new Set(Object.keys(garItens).filter((k) => k.startsWith(GAR.ref + '|')).map((k) => k.slice(GAR.ref.length + 1)));
    const difCel = (v, p) => (v == null ? '<td class="num">–</td>'          // Δ R$ com a mesma cor do Δ% (forte acima de 30%)
        : `<td class="num ${p != null && Math.abs(p) > 0.3 ? 'gar-forte ' + (v < 0 ? 'gar-queda' : 'gar-aumento') : ''}">${garR(v)}</td>`);
    const pctCel = (p) => {
        if (p == null) return '<td class="num">–</td>';
        const forte = Math.abs(p) > 0.3, cls = p < 0 ? 'gar-queda' : 'gar-aumento';
        return `<td class="num ${forte ? 'gar-forte ' + cls : ''}">${(p > 0 ? '+' : '') + fmtBR(p * 100, 1)}%</td>`;
    };
    tab.tBodies[0].innerHTML = ls.map((d) => {
        const dc = garVar(d.cons, d.mCons), dv = garVar(d.val, d.mVal);
        const forte = (dc != null && Math.abs(dc) > 0.3) || (dv != null && Math.abs(dv) > 0.3);
        const sit = garSitCelula(d, '<span class="gar-sit">sem fatura no mês</span>');
        const lig = String(d.lig);
        return `<tr class="${forte ? 'gar-linha-forte' : ''}${garAnalisada(lig) ? ' gar-tr-analisada' : ''}"><td class="num">${d.rank}</td><td class="${forte ? 'gar-forte' : ''}">${garEsc(lig)}</td>`
            + `<td class="gar-cli" title="${garEsc(d.nome)}">${garEsc(d.nome)}</td><td>${garEsc(d.cat)}</td><td>${garEsc(d.loc)}</td><td>${garEsc(d.grupo)}</td><td>${garEsc(d.sup)}</td>`
            + `<td class="num">${garN(garValorCol(d, 'eco'))}</td><td class="num">${garN(d.mMed, 1)}</td><td class="num">${garN(d.mCons, 1)}</td><td class="num">${garN(d.cons, 1)}</td>${pctCel(dc)}`
            + `<td class="num">${garR(d.mVal)}</td><td class="num">${garR(d.val)}</td>${difCel(garValorCol(d, 'dValR'), dv)}${pctCel(dv)}<td>${sit}</td>`
            + `<td>${garAcoes(lig, naAnalise)}</td></tr>`;
    }).join('') || `<tr><td colspan="${GAR_COLS_TOP.length + 1}" class="gar-vazio">${GAR.busca.length && !GAR.busca.some((t) => GAR.lista.some((d) => String(d.lig).includes(t)))
        ? 'Matrícula fora do Top ' + GAR.top + ': para analisá-la, use a sub-aba Análise de Garantia.' : 'Nenhuma matrícula com os filtros escolhidos.'}</td></tr>`;
    const emAnalise = GAR.lista.filter((d) => garVisivel(d) && garEmAnalise(d)).length;
    document.getElementById('garTopContagem').textContent = `${ls.length} matrícula(s) na tela · ${emAnalise} em análise · ${GAR.lista.filter((d) => garVisivel(d) && garAnalisada(d.lig)).length} analisada(s)`;
    const b = document.getElementById('garSoAnalise');
    b.classList.toggle('ativo', GAR.soAnalise); b.setAttribute('aria-pressed', GAR.soAnalise ? 'true' : 'false');
    b.textContent = GAR.soAnalise ? `Mostrando só em análise (${emAnalise}) — ver todas` : `Somente em análise (${emAnalise})`;
}

// --- Aumentos e quedas: Top 100 pela variação do faturado (água + esgoto) contra o mês anterior ---
// Só matrículas que faturaram nos dois meses (grupo ainda não lido no mês não vira "queda"). O ranking é refeito com os
// filtros (SUP, Grupo, Categoria, Somente em análise); a busca por matrícula só procura dentro do Top 100.
const GAR_VAR = { soAnalise: false, busca: [], base: null };
const GAR_CAT_VAR = garFiltroCategoria('garVcat', () => garVarBase(), () => garDesenharVar());
function garVarBase() {
    if (!GAR.var_base) GAR.var_base = (GAR.dados || []).filter((d) => d.val != null && d.vAnt != null);
    return GAR.var_base;
}
const garDifVal = (d) => d.val - d.vAnt;
function garVarLista(tipo) {
    const s = tipo === 'aumento' ? 1 : -1;
    return garVarBase().filter((d) => garVisivel(d) && (!GAR_VAR.soAnalise || garEmAnalise(d)) && !garOcultaAnalisada(d)
            && (!GAR_CAT_VAR.cats || GAR_CAT_VAR.cats.has(garCat(d))) && s * garDifVal(d) > 0)
        .sort((a, b) => s * (garDifVal(b) - garDifVal(a)));
}
// [campo, título, tipo]: clique no título ordena a tabela (as 100 do ranking): número começa do maior, texto de A a Z;
// o terceiro clique volta à ordem do ranking (#). Cada tabela (aumentos / quedas) tem a sua ordem.
const GAR_COLS_VAR = [['rank', '#', 'n'], ['lig', 'Matrícula', 't'], ['nome', 'Cliente', 't'], ['cat', 'Categoria', 't'], ['loc', 'Localidade', 't'],
    ['grupo', 'Grupo', 't'], ['sup', 'SUP', 't'], ['eco', 'Econ.', 'n'], ['mdAnt', 'Cons. med. anterior (m³)', 'n'], ['med', 'Cons. med. atual (m³)', 'n'],
    ['cAnt', 'Cons. fat. anterior (m³)', 'n'], ['cons', 'Cons. fat. atual (m³)', 'n'],
    ['dc', 'Δ cons. (m³)', 'n'], ['vAnt', 'Faturado anterior (R$)', 'n'], ['val', 'Faturado atual (R$)', 'n'], ['dv', 'Δ R$', 'n'], ['pv', 'Δ %', 'n'],
    ['sit', 'Situação conta', 't']];
GAR_VAR.ordem = { aumento: { campo: null, desc: false }, queda: { campo: null, desc: false } };
function garVarValor(d, r, c) {
    if (c === 'rank') return r;
    if (c === 'eco') return garValorCol(d, 'eco');
    if (c === 'dc') return d.cons != null && d.cAnt != null ? d.cons - d.cAnt : null;
    if (c === 'dv') return garDifVal(d);
    if (c === 'pv') return d.vAnt ? garDifVal(d) / d.vAnt : null;
    if (c === 'sit') return garEmAnalise(d) ? garRotSit(d) : d.sit;
    if (c === 'grupo') return parseInt(normGrupo(d.grupo), 10) || 0;
    return d[c];
}
function garDesenharVar() {
    if (!GAR.dados || !document.getElementById('garTabelaAumento')) return;
    garGrupos = gruposFiltro();
    GAR_CAT_VAR.montar();
    const naAnalise = new Set(Object.keys(garItens).filter((k) => k.startsWith(GAR.ref + '|')).map((k) => k.slice(GAR.ref.length + 1)));
    const busca = GAR_VAR.busca, conta = {};
    ['aumento', 'queda'].forEach((tipo) => {
        const tab = document.getElementById(tipo === 'aumento' ? 'garTabelaAumento' : 'garTabelaQueda');
        const lista = garVarLista(tipo), top = lista.slice(0, 100);
        const vis = top.map((d, i) => [d, i + 1]).filter(([d]) => !busca.length || busca.some((t) => String(d.lig).includes(t)));
        conta[tipo] = [vis.length, lista.length];
        const { campo, desc } = GAR_VAR.ordem[tipo];
        if (campo) {
            const num = GAR_COLS_VAR.find((c) => c[0] === campo)[2] === 'n' || campo === 'grupo';
            vis.sort(([a, ra], [b, rb]) => {
                let x = garVarValor(a, ra, campo), y = garVarValor(b, rb, campo);
                if (num) { x = x == null ? -Infinity : x; y = y == null ? -Infinity : y; return desc ? y - x : x - y; }
                return desc ? String(y || '').localeCompare(String(x || '')) : String(x || '').localeCompare(String(y || ''));
            });
        }
        tab.tHead.innerHTML = '<tr>' + GAR_COLS_VAR.map(([c, t, tipoC]) => `<th class="gar-ord ${tipoC === 'n' ? 'num' : ''}" data-ord-var="${c}" tabindex="0" `
            + `title="Clique para ordenar">${t}${c === campo ? (desc ? ' ▼' : ' ▲') : ''}</th>`).join('') + '<th></th></tr>';
        tab.tBodies[0].innerHTML = vis.map(([d, r]) => {
            const dc = (d.cons != null && d.cAnt != null) ? d.cons - d.cAnt : null, dv = garDifVal(d), pv = d.vAnt ? dv / d.vAnt : null;
            const sit = garSitCelula(d, '');
            const lig = String(d.lig), cls = dv < 0 ? 'gar-queda' : 'gar-aumento';
            return `<tr${garAnalisada(lig) ? ' class="gar-tr-analisada"' : ''}><td class="num">${r}</td><td>${garEsc(lig)}</td><td class="gar-cli" title="${garEsc(d.nome)}">${garEsc(d.nome)}</td><td>${garEsc(d.cat)}</td>`
                + `<td>${garEsc(d.loc)}</td><td>${garEsc(d.grupo)}</td><td>${garEsc(d.sup)}</td><td class="num">${garN(garValorCol(d, 'eco'))}</td>`
                + `<td class="num">${garN(d.mdAnt, 1)}</td><td class="num">${garN(d.med, 1)}</td>`
                + `<td class="num">${garN(d.cAnt, 1)}</td><td class="num">${garN(d.cons, 1)}</td><td class="num ${dc < 0 ? 'gar-neg' : ''}">${garN(dc, 1)}</td>`
                + `<td class="num">${garR(d.vAnt)}</td><td class="num">${garR(d.val)}</td><td class="num gar-forte ${cls}">${garR(dv)}</td>`
                + `<td class="num ${cls}">${pv == null ? '–' : (pv > 0 ? '+' : '') + fmtBR(pv * 100, 1) + '%'}</td><td>${sit}</td>`
                + `<td>${garAcoes(lig, naAnalise)}</td></tr>`;
        }).join('') || `<tr><td colspan="${GAR_COLS_VAR.length + 1}" class="gar-vazio">${busca.length ? 'Matrícula fora deste Top 100 (com os filtros escolhidos).' : 'Nenhuma matrícula com os filtros escolhidos.'}</td></tr>`;
    });
    const emAnalise = garVarBase().filter((d) => garVisivel(d) && garEmAnalise(d)).length;
    document.getElementById('garVarContagem').textContent = `Aumentos: ${conta.aumento[0]} de ${conta.aumento[1]} · Quedas: ${conta.queda[0]} de ${conta.queda[1]}`;
    const b = document.getElementById('garVarSoAnalise');
    b.classList.toggle('ativo', GAR_VAR.soAnalise); b.setAttribute('aria-pressed', GAR_VAR.soAnalise ? 'true' : 'false');
    b.textContent = GAR_VAR.soAnalise ? `Mostrando só em análise (${emAnalise}) — ver todas` : `Somente em análise (${emAnalise})`;
}
function garBaixarVar(tipo) {
    const lista = garVarLista(tipo), P = tipo === 'aumento' ? 'Aumento' : 'Queda';
    const cols = ['Ranking', 'Matrícula', 'Cliente', 'Categoria', 'Localidade', 'Grupo', 'Rota', 'SUP', 'Econ. residencial', 'Econ. comercial',
        'Econ. industrial', 'Econ. pública', 'Econ. total', 'Tem esgoto', 'Situação conta', 'Situação lançamento',
        'Cons. medido mês anterior (m³)', 'Cons. medido atual (m³)',
        'Cons. faturado mês anterior (m³)', 'Cons. faturado atual (m³)', 'Δ consumo (m³)', 'Δ % consumo',
        'Faturado mês anterior (R$)', 'Faturado atual (R$)', `${P} (R$)`, 'Δ % faturado', 'Média faturado meses fechados (R$)', 'Posição no Top 1000'];
    const pct = (a, b) => (b ? Math.round((a - b) / b * 1000) / 10 : null), r2 = (v) => (v == null ? null : Math.round(v * 100) / 100);
    const linhas = lista.map((d, i) => [i + 1, d.lig, d.nome, d.cat, d.loc, d.grupo, d.rota, d.sup, d.res, d.com, d.ind, d.pub, garValorCol(d, 'eco'),
        d.esg ? 'Sim' : 'Não', d.sit || '', d.lanc || '', d.mdAnt, d.med, d.cAnt, d.cons, r2(d.cons != null && d.cAnt != null ? d.cons - d.cAnt : null), pct(d.cons, d.cAnt),
        d.vAnt, d.val, r2(garDifVal(d)), pct(d.val, d.vAnt), d.mVal, d.rank && d.rank <= GAR.top ? d.rank : '']);
    baixarPlanilha(cols, linhas, `Garantia_${P}s_${GAR.ref.replace('/', '-')}${GAR_VAR.soAnalise ? '_em_analise' : ''}${GAR_CAT_VAR.cats ? '_categorias_filtradas' : ''}.csv`);
}
function garVarOrdenar(th) {
    const tipo = th.closest('#garTabelaAumento') ? 'aumento' : 'queda', c = th.dataset.ordVar, o = GAR_VAR.ordem[tipo];
    const texto = GAR_COLS_VAR.find((x) => x[0] === c)[2] === 't' && c !== 'grupo', primeiro = !texto;      // número: maior primeiro
    GAR_VAR.ordem[tipo] = o.campo !== c ? { campo: c, desc: primeiro } : o.desc === primeiro ? { campo: c, desc: !primeiro } : { campo: null, desc: false };
    garDesenharVar();
}
document.addEventListener('keydown', (e) => {
    const th = (e.key === 'Enter' || e.key === ' ') && e.target.closest && e.target.closest('th[data-ord-var]');
    if (th) { e.preventDefault(); garVarOrdenar(th); }
});
document.addEventListener('click', (e) => {
    const th = e.target.closest && e.target.closest('th[data-ord-var]');
    if (th) { garVarOrdenar(th); return; }
    if (e.target.id === 'garVarSoAnalise') { GAR_VAR.soAnalise = !GAR_VAR.soAnalise; garDesenharVar(); return; }
    if (e.target.id === 'garVarLimpar') { const i = document.getElementById('garVarBusca'); i.value = ''; GAR_VAR.busca = []; garDesenharVar(); i.focus(); return; }
    const b = e.target.closest && e.target.closest('[data-var-baixar]');
    if (b) garBaixarVar(b.dataset.varBaixar);
});
document.addEventListener('input', (e) => {
    if (e.target.id !== 'garVarBusca') return;
    GAR_VAR.busca = e.target.value.match(/\d+/g) || [];
    clearTimeout(GAR_VAR.t); GAR_VAR.t = setTimeout(garDesenharVar, 150);
});

// --- Analisada: matrícula já olhada que não precisou ir para a garantia ---
// Botão nas tabelas da aba (Top 1000, Aumentos e quedas, Situação de lançamento): a marca vale para o mês e aparece em todas
// as tabelas em que a matrícula estiver. Fica na seção "garantiaAnalisadas" do ajustes_relatorio.json (vale para todos).
const GAR_AN_LS = 'faturamento_gar_analisadas';
let garAnalisadas = {};
try { garAnalisadas = JSON.parse(localStorage.getItem(GAR_AN_LS) || '{}') || {}; } catch (e) { garAnalisadas = {}; }
const garAnalisada = (lig) => !!garAnalisadas[`${GAR.ref}|${lig}`];
const garOcultaAnalisada = (d) => GAR.ocultaAnalisadas && garAnalisada(d.lig);
function garAcoes(lig, naAnalise) {
    const l = garEsc(lig);
    if (naAnalise.has(lig)) return '<button type="button" class="btn-just gar-add" disabled title="Já está na Análise de Garantia">✓</button>';
    const add = `<button type="button" class="btn-just gar-add" data-lig="${l}" title="Levar para a Análise de Garantia">+ Análise</button>`;
    const quando = garAnalisadas[`${GAR.ref}|${lig}`];
    const an = quando
        ? `<span class="gar-an-selo" title="Marcada como analisada em ${garEsc(new Date(quando).toLocaleDateString('pt-BR'))}">✓ Analisada</span>`
          + `<button type="button" class="gar-an-btn gar-lib-desfaz" data-an-lig="${l}" title="Desfazer: tirar a marca de analisada">↺</button>`
        : `<button type="button" class="gar-an-btn" data-an-lig="${l}" title="Já analisei e não precisa ir para a garantia: marca em todas as tabelas">Analisada</button>`;
    return `<span class="gar-acoes">${add}${an}</span>`;
}
var syncGarAnalisadas = criaSync('garantiaAnalisadas', 'Matrículas analisadas', () => garAnalisadas,
    (m) => { garAnalisadas = m; try { localStorage.setItem(GAR_AN_LS, JSON.stringify(garAnalisadas)); } catch (e) {} },
    () => garRedesenhar());
document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('.gar-an-btn');
    if (b) {
        const k = `${GAR.ref}|${b.dataset.anLig}`;
        if (garAnalisadas[k]) delete garAnalisadas[k]; else garAnalisadas[k] = new Date().toISOString();
        try { localStorage.setItem(GAR_AN_LS, JSON.stringify(garAnalisadas)); } catch (er) { /* sem armazenamento */ }
        syncGarAnalisadas.agendar();
        garRedesenhar(); return;
    }
    const o = e.target.closest && e.target.closest('.gar-oculta-an');
    if (o) { GAR.ocultaAnalisadas = !GAR.ocultaAnalisadas; garRedesenhar(); }
});
function garBotoesOcultar() {
    const n = Object.keys(garAnalisadas).filter((k) => k.startsWith(GAR.ref + '|')).length;
    document.querySelectorAll('.gar-oculta-an').forEach((b) => {
        b.classList.toggle('ativo', !!GAR.ocultaAnalisadas); b.setAttribute('aria-pressed', GAR.ocultaAnalisadas ? 'true' : 'false');
        b.textContent = GAR.ocultaAnalisadas ? `Analisadas ocultas (${n}) — mostrar` : `Ocultar analisadas (${n})`;
    });
}

// --- Situação de lançamento: as listas da visão sintética (aba Análise) por leitura da situação, sem baixar ---
const GAR_SITL = { grupo: null, soAnalise: false, busca: [], ordem: { campo: null, desc: false }, limite: 200 };
const GAR_SITL_ORDEM = ['Aumento de Consumo', 'Queda de Consumo', 'Retida', 'Público', 'Não Entregue', 'Entregue', 'Outros'];
let garSitlMapa = null;
function garSitlGrupo(d) {
    if (!garSitlMapa) { try { garSitlMapa = JSON.parse(document.getElementById('sitl-agregados').textContent).grupo || {}; } catch (e) { garSitlMapa = {}; } }
    const c = String(d.lanc || '').trim();
    return c ? (garSitlMapa[c] || 'Outros') : null;
}
const GAR_CAT_SITL = garFiltroCategoria('garScat', () => garSitlBase(), () => { GAR_SITL.limite = 200; garDesenharSitl(); });
function garSitlBase() {
    if (!GAR.sitl_base) GAR.sitl_base = (GAR.dados || []).filter((d) => garSitlGrupo(d));
    return GAR.sitl_base;
}
const GAR_COLS_SITL = [['lig', 'Matrícula', 't'], ['nome', 'Cliente', 't'], ['cat', 'Categoria', 't'], ['loc', 'Localidade', 't'],
    ['grupo', 'Grupo', 't'], ['eco', 'Econ.', 'n'], ['lanc', 'Situação lançamento', 't'], ['mCons', 'Média fat. (m³)', 'n'],
    ['med', 'Medido atual (m³)', 'n'], ['cons', 'Fat. atual (m³)', 'n'], ['dCons', 'Δ% cons.', 'n'],
    ['mVal', 'Média fat. (R$)', 'n'], ['val', 'Fat. atual (R$)', 'n'], ['dValR', 'Δ R$', 'n'], ['dVal', 'Δ% R$', 'n'], ['sit', 'Situação conta', 't']];
function garSitlLista() {
    const base = garSitlBase().filter((d) => garVisivel(d) && (!GAR_CAT_SITL.cats || GAR_CAT_SITL.cats.has(garCat(d))));
    const conta = {};
    base.forEach((d) => { const g = garSitlGrupo(d); conta[g] = (conta[g] || 0) + 1; });
    const grupos = GAR_SITL_ORDEM.filter((g) => conta[g]).concat(Object.keys(conta).filter((g) => !GAR_SITL_ORDEM.includes(g)).sort());
    if (!conta[GAR_SITL.grupo]) GAR_SITL.grupo = grupos[0] || null;      // começa (ou volta) no primeiro grupo com matrículas
    const busca = GAR_SITL.busca;
    const ls = base.filter((d) => garSitlGrupo(d) === GAR_SITL.grupo && (!GAR_SITL.soAnalise || garEmAnalise(d)) && !garOcultaAnalisada(d)
        && (!busca.length || busca.some((t) => String(d.lig).includes(t))));
    const { campo, desc } = GAR_SITL.ordem;
    if (!campo) ls.sort((a, b) => Math.abs(garValorCol(b, 'dValR') || 0) - Math.abs(garValorCol(a, 'dValR') || 0) || (b.val || 0) - (a.val || 0));
    else {
        const num = GAR_COLS_SITL.find((c) => c[0] === campo)[2] === 'n';
        ls.sort((a, b) => {
            let x = garValorCol(a, campo), y = garValorCol(b, campo);
            if (num) { x = x == null ? -Infinity : x; y = y == null ? -Infinity : y; return desc ? y - x : x - y; }
            return desc ? String(y || '').localeCompare(String(x || '')) : String(x || '').localeCompare(String(y || ''));
        });
    }
    return { ls, conta, grupos, base };
}
function garDesenharSitl() {
    const tab = document.getElementById('garTabelaSitl'); if (!tab || !GAR.dados) return;
    garGrupos = gruposFiltro();
    GAR_CAT_SITL.montar();
    const { ls, conta, grupos, base } = garSitlLista();
    const an = (g) => base.filter((d) => garSitlGrupo(d) === g && garAnalisada(d.lig)).length;
    document.getElementById('garSitlGrupos').innerHTML = grupos.map((g) => `<button type="button" class="gar-sitl-chip${g === GAR_SITL.grupo ? ' ativo' : ''}" data-sitl-grupo="${garEsc(g)}" aria-pressed="${g === GAR_SITL.grupo}">`
        + `${garEsc(g)} <b>${fmtBR(conta[g], 0)}</b>${an(g) ? `<small>${fmtBR(an(g), 0)} analisada(s)</small>` : ''}</button>`).join('')
        || '<span class="gar-vazio">A fatura do mês não tem Situação Lançamento para os filtros escolhidos.</span>';
    const { campo, desc } = GAR_SITL.ordem;
    tab.tHead.innerHTML = '<tr><th class="num">#</th>' + GAR_COLS_SITL.map(([c, t, tipo]) => `<th class="gar-ord ${tipo === 'n' ? 'num' : ''}" data-ord-sitl="${c}" tabindex="0" title="Clique para ordenar">${t}${c === campo ? (desc ? ' ▼' : ' ▲') : ''}</th>`).join('') + '<th></th></tr>';
    const naAnalise = new Set(Object.keys(garItens).filter((k) => k.startsWith(GAR.ref + '|')).map((k) => k.slice(GAR.ref.length + 1)));
    const pctCel = (p) => (p == null ? '<td class="num">–</td>'
        : `<td class="num ${Math.abs(p) > 0.3 ? 'gar-forte ' + (p < 0 ? 'gar-queda' : 'gar-aumento') : ''}">${(p > 0 ? '+' : '') + fmtBR(p * 100, 1)}%</td>`);
    tab.tBodies[0].innerHTML = ls.slice(0, GAR_SITL.limite).map((d, i) => {
        const lig = String(d.lig), dc = garVar(d.cons, d.mCons), dv = garVar(d.val, d.mVal), dr = garValorCol(d, 'dValR');
        return `<tr${garAnalisada(lig) ? ' class="gar-tr-analisada"' : ''}><td class="num">${i + 1}</td><td>${garEsc(lig)}</td><td class="gar-cli" title="${garEsc(d.nome)}">${garEsc(d.nome)}</td>`
            + `<td class="gar-quebra">${garEsc(d.cat)}</td><td class="gar-quebra">${garEsc(d.loc)}</td><td>${garEsc(d.grupo)}</td><td class="num">${garN(garValorCol(d, 'eco'))}</td>`
            + `<td class="gar-lanc">${garEsc(d.lanc)}</td><td class="num">${garN(d.mCons, 1)}</td><td class="num">${garN(d.med, 1)}</td><td class="num">${garN(d.cons, 1)}</td>${pctCel(dc)}`
            + `<td class="num">${garR(d.mVal)}</td><td class="num">${garR(d.val)}</td>`
            + `<td class="num ${dv != null && Math.abs(dv) > 0.3 ? 'gar-forte ' + (dr < 0 ? 'gar-queda' : 'gar-aumento') : ''}">${garR(dr)}</td>${pctCel(dv)}`
            + `<td>${garSitCelula(d, '')}</td><td>${garAcoes(lig, naAnalise)}</td></tr>`;
    }).join('') || `<tr><td colspan="${GAR_COLS_SITL.length + 2}" class="gar-vazio">Nenhuma matrícula com os filtros escolhidos.</td></tr>`;
    const resto = ls.length - Math.min(ls.length, GAR_SITL.limite);
    document.getElementById('garSitlMais').innerHTML = resto > 0
        ? `<button type="button" class="btn-just" id="garSitlMaisBtn">Mostrar mais ${fmtBR(Math.min(resto, 200), 0)} (faltam ${fmtBR(resto, 0)})</button>` : '';
    const emAnalise = ls.filter((d) => garEmAnalise(d)).length;
    document.getElementById('garSitlContagem').textContent = `${GAR_SITL.grupo || '–'}: ${fmtBR(ls.length, 0)} matrícula(s) na tela · ${emAnalise} em análise`;
    const b = document.getElementById('garSitlSoAnalise');
    b.classList.toggle('ativo', GAR_SITL.soAnalise); b.setAttribute('aria-pressed', GAR_SITL.soAnalise ? 'true' : 'false');
    b.textContent = GAR_SITL.soAnalise ? 'Mostrando só em análise — ver todas' : 'Somente em análise';
    garBotoesOcultar();
}
function garBaixarSitl() {
    const { ls } = garSitlLista();
    const cols = ['Matrícula', 'Cliente', 'Categoria', 'Localidade', 'Grupo', 'Rota', 'SUP', 'Econ. total', 'Tem esgoto', 'Leitura da situação',
        'Situação lançamento', 'Situação conta', 'Média cons. medido (m³)', 'Média cons. faturado (m³)', 'Cons. medido atual (m³)', 'Cons. faturado atual (m³)',
        'Média faturado (R$)', 'Faturado atual (R$)', 'Δ R$', 'Analisada', 'Posição no Top 1000'];
    const r2 = (v) => (v == null ? null : Math.round(v * 100) / 100);
    const linhas = ls.map((d) => [d.lig, d.nome, d.cat, d.loc, d.grupo, d.rota, d.sup, garValorCol(d, 'eco'), d.esg ? 'Sim' : 'Não', garSitlGrupo(d),
        d.lanc || '', d.sit || '', d.mMed, d.mCons, d.med, d.cons, d.mVal, d.val, r2(garValorCol(d, 'dValR')), garAnalisada(d.lig) ? 'Sim' : '',
        d.rank && d.rank <= GAR.top ? d.rank : '']);
    baixarPlanilha(cols, linhas, `Garantia_Situacao_${String(GAR_SITL.grupo || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '_')}_${GAR.ref.replace('/', '-')}.csv`);
}
function garSitlOrdenar(th) {
    const c = th.dataset.ordSitl, o = GAR_SITL.ordem, primeiro = GAR_COLS_SITL.find((x) => x[0] === c)[2] === 'n';
    GAR_SITL.ordem = o.campo !== c ? { campo: c, desc: primeiro } : o.desc === primeiro ? { campo: c, desc: !primeiro } : { campo: null, desc: false };
    garDesenharSitl();
}
document.addEventListener('click', (e) => {
    const t = e.target.closest && e.target;
    if (!t) return;
    const chip = t.closest('[data-sitl-grupo]');
    if (chip) { GAR_SITL.grupo = chip.dataset.sitlGrupo; GAR_SITL.limite = 200; garDesenharSitl(); return; }
    const th = t.closest('th[data-ord-sitl]'); if (th) { garSitlOrdenar(th); return; }
    if (t.id === 'garSitlMaisBtn') { GAR_SITL.limite += 200; garDesenharSitl(); return; }
    if (t.id === 'garSitlSoAnalise') { GAR_SITL.soAnalise = !GAR_SITL.soAnalise; GAR_SITL.limite = 200; garDesenharSitl(); return; }
    if (t.id === 'garSitlBaixar') { garBaixarSitl(); return; }
    if (t.id === 'garSitlLimpar') { const i = document.getElementById('garSitlBusca'); i.value = ''; GAR_SITL.busca = []; garDesenharSitl(); i.focus(); }
});
document.addEventListener('keydown', (e) => {
    const th = (e.key === 'Enter' || e.key === ' ') && e.target.closest && e.target.closest('th[data-ord-sitl]');
    if (th) { e.preventDefault(); garSitlOrdenar(th); }
});
document.addEventListener('input', (e) => {
    if (e.target.id !== 'garSitlBusca') return;
    GAR_SITL.busca = e.target.value.match(/\d+/g) || [];
    clearTimeout(GAR_SITL.t); GAR_SITL.t = setTimeout(garDesenharSitl, 150);
});

// --- Análise de Garantia ---
const garChave = (lig) => `${GAR.ref}|${lig}`;
function garItensDoMes() {
    return Object.entries(garItens).filter(([k]) => k.startsWith(GAR.ref + '|'))
        .map(([k, v]) => ({ lig: k.slice(GAR.ref.length + 1), ...v })).sort((a, b) => (a.ordem || 0) - (b.ordem || 0));
}
function garSalvar() {
    try { localStorage.setItem(GAR_LS, JSON.stringify(garItens)); } catch (e) { /* ignora */ }
    if (typeof syncGarantia !== 'undefined') syncGarantia.agendar();
}
function garAdicionar(ligs) {
    let novos = 0, fora = [];
    const base = Date.now();
    ligs.forEach((lig, i) => {
        lig = String(lig).trim(); if (!lig) return;
        const k = garChave(lig);
        if (garItens[k]) return;
        const d = GAR.porLig.get(lig);
        if (!d) fora.push(lig);
        garItens[k] = { media: null, motivo: '', retorno: '', obs: '', anterior: d && d.val != null ? d.val : null,
                        foto: d && d.val != null ? new Date().toISOString() : null, ordem: base + i };
        novos++;
    });
    if (novos) garSalvar();
    const msg = document.getElementById('garMsg');
    if (msg) msg.textContent = (novos ? `${novos} matrícula(s) adicionada(s).` : 'Nenhuma matrícula nova.')
        + (fora.length ? ` Sem dados no mês atual: ${fora.slice(0, 5).join(', ')}${fora.length > 5 ? '…' : ''}` : '');
    garRedesenhar();
}
// Pedido (R$) = tarifa do volume pedido no retorno ("MANTER 119 m³" → 119 m³); sem número no retorno, a média digitada
function garCalcItem(it) {
    const d = GAR.porLig.get(it.lig);
    const vol = garPedidoVolume(it);
    const calc = garCalculado(d, vol != null ? vol : it.media);
    const vmed = garCalculado(d, it.media);                    // Valor da média (R$): tarifa da Média volume fat. (m³)
    const atual = d ? d.val : null;
    const g = garGanhoItem(it, d, atual, vmed, calc);
    return { d, calc, vmed, atual, dif: g.gar, ganho: g };
}
// Garantia: QUEDA = Fat. ajustado − Fat. anterior; AUMENTO = Fat. ajustado − Valor da média (o que se perderia se o faturamento
// recalculasse pela média); |diferença| até R$ 1,00 = R$ 0,00. Entram no resultado só as
// conformes e as de retorno sem volume (?); divergentes, ⏳ (em análise / sem fatura) e sem retorno ficam fora (garantia 0 nas
// somas), mas aparecem na tabela e no popup com o valor que dariam, em cinza.
const GAR_ZERA_ATE = 1;
const GAR_FORA_ROT = { vaz: '💧 Vazamento corrigido — mantido o medido (não conta)', vist: '🔎 Aumento em vistoria — faturada a média (não conta)', ant: 'Fat. anterior a conferir (vazio ou igual ao ajustado numa queda conforme)', div: 'Divergentes — não seguiram o solicitado · perda', esp: 'Aguardando (conta em análise ou sem fatura)', vazio: 'Sem retorno da superintendência' };
function garGanhoItem(it, d, atual, vmed, calc) {
    if (d === undefined) d = GAR.porLig.get(it.lig);
    if (atual === undefined) atual = d ? d.val : null;
    if (vmed === undefined) vmed = garCalculado(d, it.media);
    if (calc === undefined) { const vol = garPedidoVolume(it); calc = garCalculado(d, vol != null ? vol : it.media); }
    const cf = garConferencia(it);
    // referência: valor da média (aumento) ou foto (queda). Divergente: a conta é a PERDA por não seguir o pedido —
    // queda = Fat. ajustado − valor da média (sem média digitada: o pedido do retorno, R$); aumento = Fat. ajustado − Fat. anterior
    const base = cf.st === 'div'
        ? (it.motivo === 'AUMENTO' ? it.anterior : (vmed != null ? vmed : calc))
        : (it.motivo === 'AUMENTO' ? vmed : it.anterior);
    const bruto = atual != null && base != null ? atual - base : null;
    const valor = bruto == null ? null : (Math.abs(bruto) <= GAR_ZERA_ATE + 1e-9 ? 0 : Math.round(bruto * 100) / 100);
    // queda conforme com o Fat. anterior vazio ou igual ao ajustado: a foto foi tirada depois do refaturamento (ou não existe) —
    // fica fora até alguém conferir/corrigir o Fat. anterior (digitar no campo marca "à mão" e tira o alerta)
    if (cf.st === 'vaz' || cf.st === 'vist') return { cf, base, bruto, valor: null, entra: false, antSusp: false, fk: cf.st, gar: 0 };   // neutros: não contam
    const antSusp = garAnteriorSuspeito(it, cf, atual);
    const entra = (cf.st === 'ok' || cf.st === 'sem') && !antSusp;
    return { cf, base, bruto, valor, entra, antSusp, fk: antSusp ? 'ant' : cf.st, gar: entra ? (valor || 0) : 0 };
}
function garAnteriorSuspeito(it, cf, atual) {
    if (it.motivo !== 'QUEDA' || it.anterior_manual || !(cf.st === 'ok' || cf.st === 'sem')) return false;
    if (it.anterior == null) return true;
    return atual != null && Math.abs(atual - it.anterior) <= GAR_ZERA_ATE + 1e-9;
}
// origem do Fat. anterior (embaixo do valor): foto dd/mm, planilha, à mão dd/mm
function garOrigemAnterior(it) {
    const dm = (iso) => { const m = String(iso || '').match(/^\d{4}-(\d{2})-(\d{2})/); return m ? `${m[2]}/${m[1]}` : ''; };
    if (it.anterior_medido != null) {
        const d = GAR.porLig.get(it.lig), min = d && GAR.tarifa && window.Tarifa ? Tarifa.minimo(GAR.tarifa, d.cat, garEco(d)) : 0;
        return `pelo medido ${fmtBR(it.anterior_medido, 0)} m³${min && it.anterior_medido <= min ? ` → mínimo ${fmtBR(min, 0)} m³` : ''} · ${dm(it.anterior_manual)}`;
    }
    if (it.anterior_manual) return `à mão ${dm(it.anterior_manual)}`;
    if (it.anterior == null) return it.sem_foto ? 'preencha o Fat. anterior' : '';
    if (it.historico && !it.foto) return 'planilha';
    return it.foto ? `foto ${dm(it.foto)}` : '';
}
// colunas da Análise de Garantia (todas ordenáveis pelo cabeçalho): [campo, título, n = número / t = texto, dica]
const GAR_COLS_ANALISE = [
    ['lig', 'Matrícula', 't'], ['nome', 'Cliente', 't'], ['cat', 'Categoria', 't'], ['loc', 'Localidade', 't'],
    ['tot', 'Econ.', 'n', 'Economias da matrícula (passe o mouse no número para ver por tipo)'],
    ['grupo', 'Grupo', 't'], ['rota', 'Rota', 't'], ['sit', 'Situação conta', 't'],
    ['media', 'Média volume fat. (m³)', 'n', 'Média faturada do sistema (m³) — preenchida manualmente'],
    ['vmed', 'Valor da média (R$)', 'n', 'Tarifa da Média volume fat. (m³): no aumento, a garantia é Fat. ajustado − este valor'],
    ['calc', 'Pedido (R$)', 'n', 'Tarifa do volume pedido no retorno (sem número no retorno: a média digitada)'],
    ['anterior', 'Fat. anterior (R$)', 'n', 'Foto do faturado quando a matrícula entrou na análise; para corrigir, digite o consumo medido original (m³) e o valor sai pela estrutura tarifária'],
    ['atual', 'Fat. ajustado (R$)', 'n', 'Faturado real atual (muda quando a fatura é liberada)'],
    ['dif', 'Garantia (R$)', 'n', 'Queda: Fat. ajustado − Fat. anterior; aumento: Fat. ajustado − Valor da média (até R$ 1,00 = 0); divergente, em análise/sem fatura e sem retorno não entram no resultado'],
    ['motivo', 'Motivo', 't'], ['retorno', 'Retorno superintendência', 't'],
    ['conf', 'Faturado × pedido', 't', 'Consumo faturado no mês × volume pedido no retorno (m³)'],
    ['obs', 'O.S.', 't', 'Abrir O.S.: a matrícula entra no controle de prazo (D+10) do Resumo de Ganhos'],
];
GAR.ordemAnalise = { campo: null, desc: false };              // null = ordem em que as matrículas entraram
function garValorAnalise(it, c) {
    const { d, calc, atual, dif } = garCalcItem(it);
    switch (c) {
        case 'lig': return it.lig;
        case 'tot': return d ? (d.res || 0) + (d.com || 0) + (d.ind || 0) + (d.pub || 0) : null;
        case 'sit': return d ? (garEmAnalise(d) ? garRotSit(d) : (d.sit || '')) : '';
        case 'media': return it.media; case 'vmed': return garCalcItem(it).vmed; case 'calc': return calc; case 'anterior': return it.anterior;
        case 'atual': return atual; case 'dif': return dif;   // garantia que entra (0 quando fica fora)
        case 'motivo': return garRotMotivo(it.motivo);
        case 'retorno': return it.retorno || '';
        case 'obs': return (it.obs || '') + (it.os_num ? ' ' + it.os_num : '');
        case 'conf': { const c = garConferencia(it); return GAR_CONF_ORDEM[c.st] * 1e7 + (c.dif == null ? 0 : -Math.abs(c.dif)); }
        default: return d ? d[c] : null;
    }
}
// Conferência do faturamento: o volume pedido no retorno ("FATURAR MÉDIA 691 m³", "Manter 401 m³"; sem número = a média
// preenchida) contra o consumo faturado do mês. ok = conforme · div = divergente · esp = conta ainda em análise / sem fatura ·
// sem = retorno sem volume (ex.: contrato de demanda) · vazio = sem retorno.
const GAR_CONF_TOL = (pedido) => Math.max(1, Math.abs(pedido) * 0.01);       // 1 m³ ou 1% do pedido
function garPedidoVolume(it) {
    const r = String(it.retorno || '');
    const m = r.match(/(\d[\d.,]*)\s*(m³|m3|m\b)/i) || (/M[ÉE]DIA|MANTER|FATURAR/i.test(r) ? r.match(/(\d[\d.,]*)/) : null);
    if (m) return garLerNumero(m[1]);
    if (/M[ÉE]DIA/i.test(r) && it.media != null) return +it.media;
    return null;
}
// Motivo "Vazamento corrigido (manter medido)": a média subiu por um vazamento que a O.S. achou e corrigiu, então o certo é
// manter o medido. Não entra no resultado nem conta como perda (fica numa linha neutra do resumo, só com a quantidade).
const GAR_MOTIVOS = { QUEDA: 'Queda de consumo', AUMENTO: 'Aumento de consumo', VAZAMENTO: 'Vazamento corrigido (manter medido)',
    VISTORIA: 'Aumento em vistoria (faturar média)' };
// Motivo "Aumento em vistoria (faturar média)": aumento de consumo com vistoria aberta e pedido de faturar a média (mais baixa que
// o medido) até a vistoria sair. Mesmo tratamento do vazamento: fora do resultado e das perdas, linha neutra só com a quantidade.
const garTextoAnalise = (it) => [it.retorno, it.os_obs, it.obs_texto].filter(Boolean).join(' . ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
function garSugereVistoria(it) {
    if (it.motivo !== 'AUMENTO') return false;
    return garTextoAnalise(it).split(/[.;\n]+/).some((f) => (/VISTORIA/.test(f) || /FATUR\w*(\W+\w+){0,2}\W+MEDIA/.test(f))
        && !/\b(NAO|NENHUM\w*|SEM|CANCEL\w*)\b(\W+\w+){0,3}\W+(VISTORIA|FATUR\w*)/.test(f)
        && !/VISTORIA\w*(\W+\w+){0,2}\W+(CANCEL\w*|NAO|NEGAD\w*|INDEFERID\w*)/.test(f));
}
const garRotMotivo = (m, vazio) => GAR_MOTIVOS[m] || (vazio == null ? '' : vazio);
// sugestão (só sugestão: alguém confirma): o retorno ou a Obs. da O.S. falam de vazamento achado/corrigido, sem negação
// ("não foi encontrado nenhum vazamento", "sem vazamento", "vazamento não constatado" não sugerem)
function garSugereVazamento(it) {
    if (it.motivo === 'VAZAMENTO') return false;
    const t = [it.retorno, it.os_obs, it.obs_texto].filter(Boolean).join(' . ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
    if (!/VAZAMENT/.test(t)) return false;
    return t.split(/[.;\n]+/).some((f) => /VAZAMENT/.test(f)
        && /(DETECT|IDENTIFIC|ENCONTRAD|CONSTAT|LOCALIZ|CORRIGID|SANAD|REPARAD|CONSERTAD|ELIMINAD|SOLUCIONAD|RESOLVID)/.test(f)
        && !/\b(NAO|NENHUM\w*|SEM|INEXIST\w*|AUSENCIA|NEGATIV\w*)\b(\W+\w+){0,5}\W+VAZAMENT/.test(f)
        && !/VAZAMENT\w*(\W+\w+){0,3}\W+(NAO|INEXIST\w*|NEGATIV\w*)\b/.test(f));
}
function garConferencia(it) {
    if (it.motivo === 'VISTORIA') return { pedido: null, fat: null, dif: null, st: 'vist', rot: '🔎 Aumento em vistoria', dica: 'Aumento em vistoria: faturada a média até a vistoria. Não entra no resultado nem conta como perda.' };
    if (it.motivo === 'VAZAMENTO') return { pedido: null, fat: null, dif: null, st: 'vaz', rot: '💧 Vazamento corrigido', dica: 'Vazamento corrigido: mantido o medido. Não entra no resultado nem conta como perda.' };
    const d = GAR.porLig.get(it.lig), pedido = garPedidoVolume(it);
    const fat = d && d.cons != null ? +d.cons : null;
    const base = { pedido, fat, dif: pedido != null && fat != null ? fat - pedido : null };
    if (!String(it.retorno || '').trim()) return { ...base, st: 'vazio', rot: 'Sem retorno', dica: 'Sem retorno da superintendência: não entra no resultado' };
    if (pedido == null) return { ...base, st: 'sem', rot: '? Sem volume', dica: 'O retorno não traz volume em m³ para conferir' };
    if (!d || fat == null) return { ...base, st: 'esp', rot: '⏳ Sem fatura', dica: 'Matrícula sem fatura no mês: não entra no resultado até ser conferida' };
    if (garEmAnalise(d)) return { ...base, st: 'esp', rot: '⏳ Em análise', dica: `Conta ainda em análise (faturado hoje ${fmtBR(fat, 0)} m³, pedido ${fmtBR(pedido, 0)} m³): não entra no resultado até ser liberada` };
    if (Math.abs(fat - pedido) <= GAR_CONF_TOL(pedido)) return { ...base, st: 'ok', rot: '✓ Conforme', dica: `Faturado ${fmtBR(fat, 0)} m³ = pedido ${fmtBR(pedido, 0)} m³` };
    return { ...base, st: 'div', rot: '⚠ Divergente — não seguiu o solicitado', det: `${fmtBR(fat, 0)} × ${fmtBR(pedido, 0)} m³`,
        dica: `Faturado ${fmtBR(fat, 0)} m³, pedido ${fmtBR(pedido, 0)} m³ (diferença ${fat - pedido > 0 ? '+' : ''}${fmtBR(fat - pedido, 0)} m³): não entra no resultado` };
}
// Fat. anterior: campo para corrigir à mão (o original do sistema), com a origem do valor e o alerta de foto suspeita
// O Fat. anterior (R$) pode ser refeito pelo consumo MEDIDO original (m³): o valor sai pela estrutura tarifária da matrícula
// (categoria, economias e esgoto), com o mínimo da categoria quando o medido fica abaixo dele.
const garCelAnterior = (it, g) => `<td class="num gar-ant-td${g.antSusp ? ' gar-ant-susp' : ''}" data-f="anterior">`
    + `<b class="gar-ant-valor">${garR(it.anterior)}</b>`
    + `<input class="gar-in gar-anterior" data-campo="anterior_medido" inputmode="decimal" placeholder="medido m³" value="${it.anterior_medido == null ? '' : fmtBR(it.anterior_medido, it.anterior_medido % 1 ? 2 : 0)}" `
    + `aria-label="Consumo medido original (m³) da matrícula ${garEsc(it.lig)}" title="Consumo MEDIDO original (m³), antes do refaturamento: o Fat. anterior é calculado pela estrutura tarifária (abaixo do mínimo da categoria, vale o mínimo).">`
    + `<small>${garEsc(garOrigemAnterior(it))}</small>${g.antSusp ? `<small class="gar-ant-alerta" title="Queda conforme com o Fat. anterior ${it.anterior == null ? 'vazio' : 'igual ao ajustado'}: a foto pode ter sido tirada depois do refaturamento. Confira o valor original e digite (ou redigite) no campo.">⚠ conferir</small>` : ''}</td>`;
const GAR_CONF_ORDEM = { div: 0, esp: 1, sem: 2, ok: 3, vaz: 4, vist: 5, vazio: 6 };
const garSeloConf = (cf) => `<span class="gar-conf gar-conf-${cf.st}" title="${garEsc(cf.dica)}">${garEsc(cf.rot)}${cf.det ? `<small>${garEsc(cf.det)}</small>` : ''}</span>`;
// célula da garantia: fora do resultado em cinza, com a observação
const garCelGarantia = (g) => (g.entra
    ? `<td class="num ${g.valor < 0 ? 'gar-neg' : ''}" data-f="dif"><b>${garR(g.valor)}</b></td>`
    : `<td class="num gar-fora" data-f="dif" title="${g.antSusp ? 'Fat. anterior a conferir: vazio ou igual ao ajustado numa queda conforme. ' : ''}${g.cf.st === 'div' ? 'Perda por não seguir o solicitado (queda: Fat. ajustado − valor da média; aumento: Fat. ajustado − Fat. anterior). ' : ''}Não entra no resultado (${garEsc(g.cf.rot)})">${garR(g.valor)}<small>${g.cf.st === 'div' ? 'perda · ' : ''}não entra no resultado</small></td>`);
function garOrdenarAnalise(itens) {
    const { campo, desc } = GAR.ordemAnalise;
    if (!campo) return itens;
    const num = (GAR_COLS_ANALISE.find((c) => c[0] === campo) || [])[2] === 'n' || campo === 'conf';
    const vazio = (v) => v == null || v === '' || (typeof v === 'number' && isNaN(v));
    return itens.slice().sort((a, b) => {
        const x = garValorAnalise(a, campo), y = garValorAnalise(b, campo);
        if (vazio(x) || vazio(y)) return vazio(x) && vazio(y) ? 0 : vazio(x) ? 1 : -1;       // vazios sempre no fim
        const r = num ? x - y : String(x).localeCompare(String(y), 'pt-BR', { numeric: true });
        return desc ? -r : r;
    });
}
document.addEventListener('click', (e) => {
    const th = e.target.closest && e.target.closest('#garTabelaAnalise th[data-ord-an]'); if (!th) return;
    const c = th.dataset.ordAn, o = GAR.ordemAnalise;
    GAR.ordemAnalise = o.campo === c ? (o.desc ? { campo: null, desc: false } : { campo: c, desc: true }) : { campo: c, desc: false };
    garDesenharAnalise();
});
document.addEventListener('keydown', (e) => {
    const th = e.target.closest && e.target.closest('#garTabelaAnalise th[data-ord-an]');
    if (th && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); th.click(); }
});
function garDesenharAnalise() {
    const tab = document.getElementById('garTabelaAnalise'); if (!tab || !GAR.dados) return;
    const { campo, desc } = GAR.ordemAnalise;
    tab.tHead.innerHTML = '<tr>' + GAR_COLS_ANALISE.map(([c, t, tipo, dica]) => `<th class="gar-ord ${tipo === 'n' ? 'num' : ''}" data-ord-an="${c}" tabindex="0" title="${garEsc((dica ? dica + ' — ' : '') + 'clique para ordenar')}">${t}${c === campo ? (desc ? ' ▼' : ' ▲') : ''}</th>`).join('') + '<th></th></tr>';
    let mudouFoto = false;
    const todos = garItensDoMes().filter((it) => garVisivel(GAR.porLig.get(it.lig)));
    garDesenharConferencia(garContaConferencia());
    const itens = garOrdenarAnalise(GAR.soDivergentes ? todos.filter((it) => garConferencia(it).st === 'div')
        : GAR.soAntSusp ? todos.filter((it) => garGanhoItem(it).antSusp) : todos);
    tab.tBodies[0].innerHTML = itens.map((it) => {
        const { d, calc, atual, dif } = garCalcItem(it);
        const cf = garConferencia(it);
        if (it.anterior == null && atual != null && !it.sem_foto && !it.anterior_manual) { garItens[garChave(it.lig)].anterior = atual; garItens[garChave(it.lig)].foto = new Date().toISOString(); it.anterior = atual; mudouFoto = true; }
        const tot = d ? (d.res || 0) + (d.com || 0) + (d.ind || 0) + (d.pub || 0) : null;
        const sit = !d ? '<span class="gar-sit">não encontrada</span>' : d.sit ? `<span class="gar-sit ${garEmAnalise(d) ? 'gar-sit-analise' : 'gar-sit-lib'}">${garEsc(garEmAnalise(d) ? garRotSit(d) : d.sit)}</span>` : '<span class="gar-sit">sem fatura no mês</span>';
        const opt = (v, t) => `<option value="${v}" ${it.motivo === v ? 'selected' : ''}>${t}</option>`;
        const optOS = (v, t) => `<option value="${garEsc(v)}" ${(it.obs || '') === v ? 'selected' : ''}>${garEsc(t)}</option>`;
        const hist = it.historico ? ` <span class="gar-hist" title="Trazida da planilha (análise feita antes do painel): Fat. anterior informado na planilha">Histórico</span>` : '';
        return `<tr data-lig="${garEsc(it.lig)}"${cf.st === 'div' ? ' class="gar-conf-div-lin"' : ''} ${it.obs_texto ? `title="Observação da planilha: ${garEsc(it.obs_texto)}"` : ''}><td>${garEsc(it.lig)}${hist}</td><td class="gar-cli" title="${garEsc(d && d.nome)}">${garEsc(d && d.nome)}</td>`
            + `<td>${garEsc(d && d.cat)}</td><td>${garEsc(d && d.loc)}</td>`
            + `<td class="num" title="${d ? `Residencial ${garN(d.res)} · Comercial ${garN(d.com)} · Industrial ${garN(d.ind)} · Pública ${garN(d.pub)}` : ''}">${garN(tot)}</td><td>${garEsc(d && d.grupo)}</td>`
            + `<td>${garEsc(d && d.rota)}</td><td>${sit}</td>`
            + `<td class="num"><input class="gar-in gar-media" data-campo="media" inputmode="decimal" value="${it.media == null ? '' : fmtBR(it.media, it.media % 1 ? 2 : 0)}"></td>`
            + `<td class="num" data-f="vmed"${garDicaTarifa(d)}>${garR(garCalcItem(it).vmed)}</td>`
            + `<td class="num" data-f="calc"${garDicaTarifa(d)}>${garR(calc)}</td>${garCelAnterior(it, garCalcItem(it).ganho)}<td class="num" data-f="atual">${garR(atual)}</td>`
            + garCelGarantia(garCalcItem(it).ganho)
            + `<td><select class="gar-in" data-campo="motivo">${opt('', '—')}${opt('QUEDA', 'Queda de consumo')}${opt('AUMENTO', 'Aumento de consumo')}${opt('VAZAMENTO', '💧 Vazamento corrigido (manter medido)')}${opt('VISTORIA', '🔎 Aumento em vistoria (faturar média)')}</select>`
            + (garSugereVazamento(it) ? `<button type="button" class="btn-just gar-vaz-sug" data-lig="${garEsc(it.lig)}" title="O retorno ou a Obs. da O.S. falam de vazamento achado/corrigido. Clique para marcar como Vazamento corrigido (manter medido): sai do resultado e não conta como perda.">💧 marcar vazamento</button>` : '')
            + (garSugereVistoria(it) ? `<button type="button" class="btn-just gar-vaz-sug gar-vist-sug" data-lig="${garEsc(it.lig)}" title="Aumento com vistoria / pedido de faturar a média no retorno ou na Obs. da O.S. Clique para marcar como Aumento em vistoria (faturar média): sai do resultado e não conta como perda.">🔎 marcar vistoria</button>` : '') + '</td>'
            + `<td><input class="gar-in gar-texto" data-campo="retorno" value="${garEsc(it.retorno)}" placeholder="ex.: FATURAR MÉDIA 311 m³"></td>`
            + `<td data-f="conf">${garSeloConf(cf)}</td>`
            + `<td><select class="gar-in" data-campo="obs">${optOS('', '—')}${optOS(OS_ABRIR, OS_ABRIR)}${optOS(OS_NAO, OS_NAO)}${it.obs && it.obs !== OS_ABRIR && it.obs !== OS_NAO ? optOS(it.obs, it.obs) : ''}</select>`
            + (it.obs === OS_ABRIR ? `<input class="gar-in gar-os-num" data-campo="os_num" inputmode="numeric" value="${garEsc(it.os_num || '')}" placeholder="Nº da O.S." title="Número da O.S. aberta" aria-label="Número da O.S. da matrícula ${garEsc(it.lig)}">` : '') + '</td>'
            + `<td><button type="button" class="btn-just gar-remover" title="Tirar da análise" aria-label="Tirar a matrícula ${garEsc(it.lig)} da análise">✕</button></td></tr>`;
    }).join('') || (GAR.soDivergentes ? '<tr><td colspan="19" class="gar-vazio">Nenhuma matrícula com faturamento diferente do pedido.</td></tr>' : '') || '<tr><td colspan="19" class="gar-vazio">Nenhuma matrícula na análise deste mês. Digite ou cole matrículas acima, ou use “+ Análise” no Top 1000.</td></tr>';
    if (mudouFoto) garSalvar();
}
// barra acima da tabela: contagem da conferência, filtro "Somente divergentes" e download
function garContaConferencia() {
    const conta = { ok: 0, div: 0, esp: 0, sem: 0, vazio: 0, vaz: 0, vist: 0, ant: 0, sug: 0, sugv: 0 };
    garItensDoMes().filter((x) => garVisivel(GAR.porLig.get(x.lig))).forEach((x) => { const g = garGanhoItem(x); conta[g.cf.st]++; if (g.antSusp) conta.ant++; if (garSugereVazamento(x)) conta.sug++; if (garSugereVistoria(x)) conta.sugv++; });
    return conta;
}
function garDesenharConferencia(conta) {
    const el = document.getElementById('garConferencia'); if (!el) return;
    const n = conta.ok + conta.div + conta.esp + conta.sem + conta.vazio + conta.vaz + conta.vist;
    if (!n) { el.hidden = true; return; }
    el.hidden = false;
    const chip = (st, rot) => `<span class="gar-conf gar-conf-${st}">${rot}: <b>${conta[st]}</b></span>`;
    el.innerHTML = '<span class="gar-conf-tit">Faturado × pedido:</span>' + chip('div', '⚠ Divergente') + chip('ok', '✓ Conforme')
        + chip('esp', '⏳ Aguardando') + chip('sem', '? Sem volume no retorno') + (conta.vazio ? chip('vazio', 'Sem retorno') : '') + (conta.vaz ? chip('vaz', '💧 Vazamento corrigido') : '') + (conta.vist ? chip('vist', '🔎 Aumento em vistoria') : '')
        + (conta.sugv ? `<span class="gar-conf gar-conf-sug" title="Aumentos com vistoria / faturar a média no retorno ou na Obs. da O.S.: confirme na linha (🔎 marcar)">🔎 Vistoria a confirmar: <b>${conta.sugv}</b></span>` : '')
        + (conta.sug ? `<span class="gar-conf gar-conf-sug" title="O retorno ou a Obs. da O.S. falam de vazamento achado/corrigido: confirme na linha (💧 marcar)">💧 Vazamento a confirmar: <b>${conta.sug}</b></span>` : '')
        + `<span class="gar-espaco"></span><button type="button" class="btn-just gar-filtro${GAR.soDivergentes ? ' ativo' : ''}" id="garSoDivergentes" aria-pressed="${!!GAR.soDivergentes}">`
        + (GAR.soDivergentes ? `Mostrando só divergentes (${conta.div}) — ver todas` : `Somente divergentes (${conta.div})`) + '</button>'
        + (conta.ant || GAR.soAntSusp ? `<button type="button" class="btn-just gar-filtro gar-ant-filtro${GAR.soAntSusp ? ' ativo' : ''}" id="garSoAntSusp" aria-pressed="${!!GAR.soAntSusp}" `
            + 'title="Quedas conformes com o Fat. anterior vazio ou igual ao ajustado: a foto pode ter sido tirada depois do refaturamento">'
            + (GAR.soAntSusp ? `Mostrando Fat. anterior a conferir (${conta.ant}) — ver todas` : `⚠ Fat. anterior a conferir (${conta.ant})`) + '</button>' : '')
        + '<button type="button" class="btn-just" id="garBaixarConf" title="Excel com todas as matrículas da análise: volume pedido, consumo faturado, diferença e situação">⬇ Baixar conferência</button>';
}
function garBaixarConferencia() {
    const cols = ['Matrícula', 'Cliente', 'Categoria', 'Localidade', 'Grupo', 'Rota', 'SUP', 'Situação conta', 'Motivo', 'Retorno superintendência',
        'Média volume fat. (m³)', 'Volume pedido (m³)', 'Consumo faturado no mês (m³)', 'Diferença (m³)', 'Conferência', 'Valor da média (R$)', 'Pedido (R$)', 'Fat. anterior (R$)', 'Medido informado (m³)', 'Origem do Fat. anterior', 'Fat. anterior a conferir', 'Fat. ajustado (R$)',
        'Garantia (R$)', 'Entra no resultado', 'O.S.', 'Nº O.S.'];
    const rotSt = { ok: 'Conforme', div: 'Divergente — não seguiu o solicitado', esp: 'Aguardando (conta em análise ou sem fatura)', sem: 'Sem volume no retorno', vazio: 'Sem retorno', vaz: 'Vazamento corrigido — mantido o medido (não conta)', vist: 'Aumento em vistoria — faturada a média (não conta)' };
    const r2 = (v) => (v == null ? null : Math.round(v * 100) / 100);
    const itens = garItensDoMes().filter((it) => garVisivel(GAR.porLig.get(it.lig)))
        .sort((a, b) => GAR_CONF_ORDEM[garConferencia(a).st] - GAR_CONF_ORDEM[garConferencia(b).st]);
    const linhas = itens.map((it) => { const { d, calc, vmed, atual, ganho } = garCalcItem(it), c = ganho.cf, x = d || {};
        return [it.lig, x.nome || '', x.cat || '', x.loc || '', x.grupo || '', x.rota || '', x.sup || '', d ? (garEmAnalise(d) ? garRotSit(d) : (d.sit || '')) : 'não encontrada',
            garRotMotivo(it.motivo), it.retorno || '', it.media, c.pedido, c.fat, r2(c.dif), rotSt[c.st],
            r2(vmed), r2(calc), r2(it.anterior), it.anterior_medido == null ? null : it.anterior_medido, garOrigemAnterior(it), ganho.antSusp ? 'Sim' : 'Não', r2(atual), ganho.valor, ganho.entra ? 'Sim' : 'Não', it.obs || '', it.os_num || '']; });
    baixarPlanilha(cols, linhas, `Garantia_conferencia_faturamento_${GAR.ref.replace('/', '-')}.xlsx`);
}
document.addEventListener('click', (e) => {
    if (e.target.id === 'garSoDivergentes') { GAR.soDivergentes = !GAR.soDivergentes; GAR.soAntSusp = false; garDesenharAnalise(); return; }
    if (e.target.id === 'garSoAntSusp') { GAR.soAntSusp = !GAR.soAntSusp; GAR.soDivergentes = false; garDesenharAnalise(); return; }
    if (e.target.id === 'garBaixarConf') garBaixarConferencia();
});
document.addEventListener('click', (e) => {               // confirma a sugestão de vazamento corrigido
    const b = e.target.closest && e.target.closest('.gar-vaz-sug'); if (!b) return;
    if (b.classList.contains('gar-vist-sug')) { const iv = garItens[garChave(b.dataset.lig)]; if (iv) { iv.motivo = 'VISTORIA'; garSalvar(); garRedesenhar(); } return; }
    const it = garItens[garChave(b.dataset.lig)]; if (!it) return;
    it.motivo = 'VAZAMENTO'; garSalvar(); garRedesenhar();
});
function garLerNumero(t) {
    t = String(t || '').trim().replace(/\s/g, '').replace(/m³|m3|R\$/gi, '');
    if (!t) return null;
    if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
    const n = parseFloat(t);
    return isNaN(n) ? null : n;
}
document.addEventListener('input', (e) => {
    const inp = e.target.closest && e.target.closest('#garTabelaAnalise .gar-in'); if (!inp) return;
    const tr = inp.closest('tr'), it = garItens[garChave(tr.dataset.lig)]; if (!it) return;
    const campo = inp.dataset.campo;
    it[campo] = campo === 'media' || campo === 'anterior_medido' ? garLerNumero(inp.value) : inp.value;
    if (campo === 'anterior_medido') {             // Fat. anterior pelo medido informado (tarifa, com o mínimo da categoria)
        if (it.anterior_medido == null) { delete it.anterior_medido; delete it.anterior_manual; it.anterior = null; it.sem_foto = true; }
        else { it.anterior = garCalculado(GAR.porLig.get(tr.dataset.lig), it.anterior_medido); it.anterior_manual = new Date().toISOString(); delete it.sem_foto; }
    }
    if (campo === 'obs') {
        if (inp.value === OS_ABRIR) { if (!it.os_data) it.os_data = garHoje(); delete it.os_status; }
        else { delete it.os_data; delete it.os_status; delete it.os_realizada; delete it.os_num; delete it.os_exoc; delete it.os_retram; delete it.os_retram_n; delete it.os_obs; }
    }
    if (campo === 'os_num') it.os_num = inp.value.trim();
    if (campo === 'media') {
        const c = garCalcItem({ lig: tr.dataset.lig, ...it });
        tr.querySelector('[data-f="calc"]').textContent = garR(c.calc);
    }
    if (campo === 'media' || campo === 'retorno' || campo === 'anterior_medido') {   // pedido, conferência e garantia da linha e contagem acima (sem redesenhar a tabela)
        const c = garCalcItem({ lig: tr.dataset.lig, ...it }), cf = c.ganho.cf, td = tr.querySelector('[data-f="conf"]');
        tr.querySelector('[data-f="calc"]').textContent = garR(c.calc);
        tr.querySelector('[data-f="vmed"]').textContent = garR(c.vmed);
        if (td) td.innerHTML = garSeloConf(cf);
        const tg = tr.querySelector('[data-f="dif"]'); if (tg) tg.outerHTML = garCelGarantia(c.ganho);
        const ta = tr.querySelector('[data-f="anterior"]');
        if (ta) { ta.classList.toggle('gar-ant-susp', !!c.ganho.antSusp); ta.querySelectorAll('small').forEach((x) => x.remove());
            const vb = ta.querySelector('.gar-ant-valor'); if (vb) vb.textContent = garR(it.anterior);
            ta.insertAdjacentHTML('beforeend', `<small>${garEsc(garOrigemAnterior({ lig: tr.dataset.lig, ...it }))}</small>${c.ganho.antSusp ? '<small class="gar-ant-alerta">⚠ conferir</small>' : ''}`); }
        tr.classList.toggle('gar-conf-div-lin', cf.st === 'div');
        garDesenharConferencia(garContaConferencia());
    }
    garSalvar(); garDesenharResumo();
    if (campo === 'motivo') garDesenharAnalise();   // selo, garantia e sugestão de vazamento da linha
    if (campo === 'obs') {                   // mostra/esconde o campo do nº da O.S. na linha
        garDesenharAnalise(); garDesenharOS();
        const n = inp.value === OS_ABRIR && document.querySelector(`#garTabelaAnalise tr[data-lig="${CSS.escape(tr.dataset.lig)}"] .gar-os-num`);
        if (n) n.focus();
    }
    if (campo === 'os_num') garDesenharOS();
});
document.addEventListener('click', (e) => {
    const add = e.target.closest && e.target.closest('.gar-add');
    if (add) { garAdicionar([add.dataset.lig]); return; }
    const rem = e.target.closest && e.target.closest('#garTabelaAnalise .gar-remover');
    if (rem) {
        const lig = rem.closest('tr').dataset.lig;
        if (!confirm(`Tirar a matrícula ${lig} da análise de garantia?`)) return;
        delete garItens[garChave(lig)]; garSalvar(); garRedesenhar(); return;
    }
    const aba = e.target.closest && e.target.closest('[data-gar-aba]');
    if (aba) {
        document.querySelectorAll('[data-gar-aba]').forEach((b) => { const ok = b === aba; b.classList.toggle('ativo', ok); b.setAttribute('aria-pressed', ok ? 'true' : 'false'); });
        document.querySelectorAll('.gar-painel').forEach((p) => { p.hidden = p.dataset.gar !== aba.dataset.garAba; });
        document.querySelectorAll('#garAvisoOS .gar-os-obs').forEach((t) => { if (t.offsetParent) garOSObsAltura(t); });   // Obs. com a altura do texto
        return;
    }
    const ord = e.target.closest && e.target.closest('#garTabelaTop th.gar-ord');
    if (ord) {
        const c = ord.dataset.ord;
        GAR.ordem = { campo: c, desc: GAR.ordem.campo === c ? !GAR.ordem.desc : c !== 'rank' };
        garDesenharTop(); return;
    }
    if (e.target.id === 'garLimparBusca') { const i = document.getElementById('garBuscaLig'); i.value = ''; GAR.busca = []; garDesenharTop(); i.focus(); return; }
    if (e.target.id === 'garSoAnalise') { GAR.soAnalise = !GAR.soAnalise; garDesenharTop(); return; }
    if (e.target.id === 'garAdicionar') {
        const t = document.getElementById('garEntrada');
        if (!(t.value.includes('\t') && garImportarExcel(t.value))) garAdicionar((t.value.match(/\d{4,}/g) || []));
        t.value = ''; return;
    }
    if (e.target.id === 'garBaixarTop') { garBaixarTop(); return; }
    if (e.target.id === 'garEmail') { garExportarEmail(); return; }
});
document.addEventListener('input', (e) => {
    if (e.target.id !== 'garBuscaLig') return;
    GAR.busca = e.target.value.match(/\d+/g) || [];
    clearTimeout(GAR.tBusca); GAR.tBusca = setTimeout(garDesenharTop, 150);
});
document.addEventListener('keydown', (e) => {
    if (e.target.id === 'garEntrada' && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); document.getElementById('garAdicionar').click(); }
    const ord = e.target.closest && e.target.closest('#garTabelaTop th.gar-ord');
    if (ord && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); ord.click(); }
});
document.addEventListener('paste', (e) => {               // colar várias matrículas direto no campo já adiciona
    if (e.target.id !== 'garEntrada') return;
    const t = (e.clipboardData || window.clipboardData).getData('text');
    if (t.includes('\t') && garImportarExcel(t)) { e.preventDefault(); return; }
    const ligs = t.match(/\d{4,}/g) || [];
    if (ligs.length > 1) { e.preventDefault(); garAdicionar(ligs); }
});
// --- Importar do Excel o que já foi analisado antes do painel ---
// Cola as linhas da planilha de garantia (com o cabeçalho): Nº da Ligação, Média Volume Fat., Fat. Anterior, Motivo,
// Retorno Superintendência e a observação de O.S. (coluna sem título depois do Retorno, ou "O.S."/"Observação").
// O Fat. anterior vem da planilha (a foto de antes do ajuste); o Fat. ajustado continua sendo o valor de hoje na base.
function garLerTSV(texto) {
    const linhas = []; let lin = [], cel = '', aspas = false;
    texto = texto.replace(/\r\n?/g, '\n');
    for (let i = 0; i < texto.length; i++) {
        const c = texto[i];
        if (aspas) {
            if (c === '"' && texto[i + 1] === '"') { cel += '"'; i++; }
            else if (c === '"') aspas = false;
            else cel += c;
        } else if (c === '"' && cel === '') aspas = true;
        else if (c === '\t') { lin.push(cel); cel = ''; }
        else if (c === '\n') { lin.push(cel); linhas.push(lin); lin = []; cel = ''; }
        else cel += c;
    }
    if (cel !== '' || lin.length) { lin.push(cel); linhas.push(lin); }
    return linhas;
}
function garImportarExcel(texto) {
    const tab = garLerTSV(texto);
    const norm = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const iCab = tab.findIndex((l) => l.some((c) => norm(c).includes('LIGACAO')) && l.some((c) => norm(c).includes('ANTERIOR')));
    if (iCab < 0) return false;
    const cab = tab[iCab].map(norm), col = (f) => cab.findIndex(f);
    const cLig = col((c) => c.includes('LIGACAO')), cMed = col((c) => c.includes('MEDIA')), cAnt = col((c) => c.includes('ANTERIOR'));
    const cNum = col((c) => /^(NUMERO|N|NO)(DA)?OS$|^OSN(UMERO)?$/.test(c));
    const cMot = col((c) => c.includes('MOTIVO')), cRet = col((c) => c.includes('RETORNO')), cData = col((c) => c.startsWith('DATA'));
    const cOS = cab.map((c, i) => i).filter((i) => ['OS', 'OBS'].includes(cab[i]) || cab[i].startsWith('OBSERVAC') || (cRet >= 0 && i > cRet && !cab[i]));
    const dataISO = (v) => { const m = String(v || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/); if (!m) return null;
        const a = m[3].length === 2 ? '20' + m[3] : m[3]; return `${a}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; };
    const vistos = new Set(), regs = [];
    tab.slice(iCab + 1).forEach((l) => {
        const lig = (String(l[cLig] || '').match(/\d{4,}/) || [])[0];
        if (!lig || vistos.has(lig)) return;
        vistos.add(lig);
        const mot = norm(l[cMot]), osTxt = cOS.map((i) => String(l[i] || '').trim()).filter(Boolean).join(' · ');
        const nOS = norm(osTxt);
        regs.push({ lig, media: cMed >= 0 ? garLerNumero(l[cMed]) : null, anterior: garLerNumero(l[cAnt]),
                    motivo: mot.includes('QUEDA') ? 'QUEDA' : mot.includes('AUMENTO') ? 'AUMENTO' : '',
                    retorno: cRet >= 0 ? String(l[cRet] || '').replace(/\s+/g, ' ').trim() : '',
                    obs: /NAOABRIR/.test(nOS) ? OS_NAO : /ABRIROS/.test(nOS) ? OS_ABRIR : '', obs_texto: osTxt,
                    data: cData >= 0 ? dataISO(l[cData]) : null,
                    os_num: cNum >= 0 ? (String(l[cNum] || '').match(/\d{4,}/) || [])[0]
                        : ((osTxt + ' ' + (l[cRet] || '')).match(/O\.?\s*S\.?\s*(?:N[º°o.]*\s*)?(\d{5,})/i) || [])[1] });
    });
    if (!regs.length) { avisoNuvem('Nenhuma matrícula reconhecida nas linhas coladas.', true); return true; }
    const ja = regs.filter((r) => garItens[garChave(r.lig)]).length;
    if (!confirm(`Importar ${regs.length} matrícula(s) da planilha para a Análise de Garantia de ${GAR.ref}?\n\n`
        + `${regs.length - ja} nova(s)` + (ja ? ` · ${ja} já na análise (recebem o Fat. anterior e os campos preenchidos na planilha)` : '')
        + `\n\nO Fat. anterior vem da planilha; o Fat. ajustado é o valor de hoje na base.`)) return true;
    const base = Date.now(), fora = [];
    regs.forEach((r, i) => {
        const k = garChave(r.lig), it = garItens[k] || (garItens[k] = { media: null, motivo: '', retorno: '', obs: '', anterior: null, foto: null, ordem: base + i });
        if (!GAR.porLig.get(r.lig)) fora.push(r.lig);
        it.historico = true;
        if (r.anterior != null) { it.anterior = r.anterior; it.foto = null; delete it.sem_foto; }
        else if (it.anterior == null) it.sem_foto = true;          // planilha sem Fat. anterior: não pega a fatura de hoje como foto
        if (r.media != null) it.media = r.media;
        if (r.motivo) it.motivo = r.motivo;
        if (r.retorno) it.retorno = r.retorno;
        if (r.obs_texto) it.obs_texto = r.obs_texto;
        if (r.obs && !it.obs) { it.obs = r.obs; if (r.obs === OS_ABRIR) it.os_data = r.data || it.os_data || garHoje(); }
        if (it.obs === OS_ABRIR && r.os_num && !it.os_num) it.os_num = r.os_num;
    });
    garSalvar(); garRedesenhar();
    const msg = document.getElementById('garMsg');
    if (msg) msg.textContent = `${regs.length} matrícula(s) importada(s) da planilha.` + (fora.length ? ` Sem dados no mês atual: ${fora.slice(0, 5).join(', ')}${fora.length > 5 ? '…' : ''}` : '');
    avisoNuvem(`${regs.length} matrícula(s) da planilha importadas para a Análise de Garantia.`);
    return true;
}
function garBaixarTop() {
    const cols = ['Ranking', 'Matrícula', 'Cliente', 'Categoria', 'Localidade', 'Grupo', 'SUP', 'Economias', 'Média cons. medido (m³)',
        'Média cons. faturado (m³)', 'Cons. faturado atual (m³)', 'Δ% cons.', 'Média faturado (R$)', 'Faturado atual (R$)', 'Δ R$', 'Δ% R$', 'Situação conta'];
    const pct = (p) => (p == null ? null : Math.round(p * 1000) / 10);
    const linhas = garLinhasTop().map((d) => [d.rank, d.lig, d.nome, d.cat, d.loc, d.grupo, d.sup, garValorCol(d, 'eco'), d.mMed, d.mCons, d.cons,
        pct(garVar(d.cons, d.mCons)), d.mVal, d.val, garValorCol(d, 'dValR') == null ? null : Math.round(garValorCol(d, 'dValR') * 100) / 100,
        pct(garVar(d.val, d.mVal)), garEmAnalise(d) ? garRotSit(d) : (d.sit || '')]);
    baixarPlanilha(cols, linhas, `Garantia_Top${GAR.top}_${GAR.ref.replace('/', '-')}${GAR.soAnalise ? '_em_analise' : ''}${GAR_CAT_TOP.cats ? '_categorias_filtradas' : ''}.csv`);
}
function garExportarEmail() {
    const itens = garItensDoMes().filter((it) => garVisivel(GAR.porLig.get(it.lig)) && (it.motivo || it.retorno));
    if (!itens.length) { avisoNuvem('Nenhuma matrícula com motivo ou retorno preenchido para exportar.', true); return; }
    // layout do e-mail: Grupo · Nº da Ligação · Superintendência · Motivo · Retorno Superintendência (como na planilha)
    const cols = ['Grupo', 'Nº da Ligação', 'Superintendência', 'Motivo', 'Retorno Superintendência'];
    const nomeSup = (s) => String(s || '').toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
    const linhas = itens.map((it) => { const d = GAR.porLig.get(it.lig) || {};
        return [d.grupo || '', it.lig, nomeSup(d.sup), garRotMotivo(it.motivo).toUpperCase(), it.retorno || '']; });
    // formatação pedida: sem linhas de grade, Calibri 14, títulos em negrito com fundo cinza-azulado (Texto 2, mais
    // escuro 25% = #333F4F) e fonte branca; demais linhas fonte preta sem preenchimento. Estilo em cada célula (o Outlook
    // ignora CSS de <th>/<style>), com bgcolor para o Outlook desktop.
    const AZUL = '#333F4F', FONTE = "font-family:Calibri,'Calibri',sans-serif;font-size:14pt;";
    const tit = (conteudo, extra) => `<td bgcolor="${AZUL}" ${extra || ''} style="${FONTE}background:${AZUL};color:#FFFFFF;font-weight:bold;border:none;padding:2px 14px;text-align:center;white-space:nowrap">${conteudo}</td>`;
    const cel = (v) => `<td style="${FONTE}color:#000000;border:none;padding:2px 14px;text-align:center;white-space:nowrap">${garEsc(v)}</td>`;
    const html = `<table border="0" cellspacing="0" cellpadding="0" style="border-collapse:collapse;border:none;${FONTE}">`
        + '<tr>' + cols.map((c) => tit(garEsc(c))).join('') + '</tr>'
        + linhas.map((l) => '<tr>' + l.map(cel).join('') + '</tr>').join('') + '</table>';
    const texto = cols.join('\t') + '\n' + linhas.map((l) => l.map((v) => (v == null ? '' : v)).join('\t')).join('\n');
    const copiar = async () => {
        try {
            await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([texto], { type: 'text/plain' }) })]);
            return true;
        } catch (e) {                        // reserva: copia a tabela renderizada (mantém a formatação)
            const div = document.createElement('div'); div.innerHTML = html; div.style.cssText = 'position:fixed;left:-9999px;top:0';
            document.body.appendChild(div);
            const r = document.createRange(); r.selectNodeContents(div); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
            let ok = false; try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
            s.removeAllRanges(); div.remove(); return ok;
        }
    };
    copiar().then((ok) => avisoNuvem((ok ? `${itens.length} matrícula(s) copiadas com a formatação: cole no e-mail (Ctrl+V). ` : 'Não foi possível copiar. ')
        + 'Também foi baixado um rascunho de e-mail (.eml): abra-o para enviar pelo Outlook.', !ok));
    garBaixarEml(html, `Análise de garantia — ${GAR.ref}`, `Garantia_email_${GAR.ref.replace('/', '-')}.eml`);
}
// rascunho de e-mail (.eml) com a tabela formatada: o Outlook abre como mensagem nova, pronta para enviar
function garBaixarEml(html, assunto, nome) {
    const b64 = (t) => btoa(unescape(encodeURIComponent(t)));
    const corpo = `<html><head><meta charset="utf-8"></head><body style="font-family:Calibri,sans-serif;font-size:14pt">${html}</body></html>`;
    const eml = ['X-Unsent: 1', `Subject: =?UTF-8?B?${b64(assunto)}?=`, 'MIME-Version: 1.0', 'Content-Type: text/html; charset=UTF-8',
        'Content-Transfer-Encoding: base64', '', b64(corpo).replace(/.{76}/g, '$&\r\n')].join('\r\n');
    const url = URL.createObjectURL(new Blob([eml], { type: 'message/rfc822' }));
    const a = document.createElement('a'); a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// --- Controle de O.S. (Abrir O.S. → verificar em D+10 a partir do dia da análise) ---
const OS_ABRIR = 'Abrir O.S.', OS_NAO = 'Não abrir O.S.', OS_PRAZO_DIAS = 10;
const garHoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const garDataBR = (iso) => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : '–');
function garPrazo(iso, dias) { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + (dias == null ? OS_PRAZO_DIAS : dias)); return d; }
// todas as O.S. abertas (de qualquer mês) que ainda não foram marcadas como realizadas
// Situações da O.S. no aviso: Realizada e EXOC encerram (vão para o histórico); Retramitada/Solicitada prioridade reinicia a
// contagem e a O.S. volta ao aviso depois de OS_RETRAM_DIAS dias (pode ser retramitada de novo). Obs.: texto livre (os_obs).
const OS_RETRAM = 'Retramitada', OS_RETRAM_DIAS = 5, OS_FECHADAS = ['Realizada', 'EXOC'];
const OS_ROTULO = { Realizada: 'Realizada', EXOC: 'EXOC', Retramitada: 'Retramitada/Solicitada prioridade' };
// As O.S. ficam no garItens com o mês da análise na chave e continuam no aviso nos meses seguintes. O aviso segue só a
// Superintendência do cabeçalho (o filtro de grupos do mês novo escondia as O.S. de grupos ainda não liberados). Nome, grupo e
// SUP vêm da base do mês; quando a matrícula não está no mês aberto, usa a cópia guardada na O.S. (garOSInfo).
function garOSInfo(k, v, lig) {
    const d = GAR.porLig.get(lig);
    if (d) {
        if (k.startsWith(GAR.ref + '|') && (v.os_nome !== d.nome || v.os_grupo !== d.grupo || v.os_sup !== d.sup || v.os_cat !== d.cat)) {
            v.os_nome = d.nome; v.os_grupo = d.grupo; v.os_sup = d.sup; v.os_cat = d.cat; garOSInfo.mudou = true;     // cópia para os meses seguintes
        }
        return d;
    }
    return v.os_nome || v.os_grupo || v.os_sup ? { nome: v.os_nome, grupo: v.os_grupo, sup: v.os_sup, cat: v.os_cat } : null;
}
const garOSVisivel = (info) => !info || ESTADO.sup === 'TODAS' || !info.sup || info.sup === ESTADO.sup;
function garOS() {
    const hoje = new Date(garHoje() + 'T12:00:00');
    return Object.entries(garItens).filter(([, v]) => v.obs === OS_ABRIR && !OS_FECHADAS.includes(v.os_status)).map(([k, v]) => {
        const i = k.lastIndexOf('|'), ref = k.slice(0, i), lig = k.slice(i + 1);
        const data = v.os_data || (v.foto ? v.foto.slice(0, 10) : garHoje());
        const retram = v.os_status === OS_RETRAM && v.os_retram ? v.os_retram : null;
        const prazo = garPrazo(retram || data, retram ? OS_RETRAM_DIAS : OS_PRAZO_DIAS), dias = Math.round((hoje - prazo) / 86400000);
        return { k, ref, lig, v, data, retram, prazo, dias, vencida: dias >= 0, d: garOSInfo(k, v, lig) };
    }).filter((o) => garOSVisivel(o.d)).sort((a, b) => b.dias - a.dias);
}
// O.S. já encerradas (Realizada ou EXOC): marcar não apaga nada (só grava o status e a data), então elas continuam na
// análise e podem voltar para o aviso ("↺ Voltar para o aviso") — sem guardar nada a mais
const garOSDataFim = (v) => v.os_realizada || v.os_exoc || '';
function garOSRealizadas() {
    return Object.entries(garItens).filter(([, v]) => v.obs === OS_ABRIR && OS_FECHADAS.includes(v.os_status)).map(([k, v]) => {
        const i = k.lastIndexOf('|'), lig = k.slice(i + 1);
        return { k, lig, v, data: v.os_data || (v.foto ? v.foto.slice(0, 10) : ''), d: garOSInfo(k, v, lig) };
    }).filter((o) => garOSVisivel(o.d)).sort((a, b) => String(garOSDataFim(b.v)).localeCompare(String(garOSDataFim(a.v))));
}
// Obs.: caixa de texto que quebra a linha e cresce com o texto (todo o texto visível, sem rolagem lateral)
const garOSObs = (o) => `<td class="gar-os-obs-td"><textarea class="gar-in gar-os-obs" rows="1" data-k="${garEsc(o.k)}" placeholder="Obs.:" aria-label="Observação da O.S. da matrícula ${garEsc(o.lig)}">${garEsc(o.v.os_obs || '')}</textarea></td>`;
const garOSObsAltura = (t) => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; };
function garDesenharOS() {
    const el = document.getElementById('garAvisoOS'); if (!el || !GAR.dados) return;
    garOSInfo.mudou = false;
    const os = garOS(), vencidas = os.filter((o) => o.vencida), noPrazo = os.length - vencidas.length, feitas = garOSRealizadas();
    if (garOSInfo.mudou) setTimeout(garSalvar, 0);              // guardou nome/grupo/SUP nas O.S. do mês (uma vez)
    const aba = document.querySelector('[data-gar-aba="resumo"]');
    if (aba) aba.innerHTML = 'Resumo de Ganhos' + (vencidas.length ? ` <span class="gar-badge" title="O.S. com prazo vencido">${vencidas.length}</span>` : '');
    if (!os.length && !feitas.length) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    const motivo = (m) => garRotMotivo(m, '–');
    const historico = feitas.length ? `<details class="gar-os-hist"${GAR.osHistAberto ? ' open' : ''}><summary>O.S. já marcadas como realizadas / EXOC (${feitas.length})</summary>`
        + '<p class="nota-secao">Marcou por engano? Clique em <b>↺ Voltar para o aviso</b>: a O.S. volta para a lista acima (se o prazo já venceu) com os mesmos dados.</p>'
        + '<div class="tabela-wrap"><table class="tabela-garantia"><thead><tr><th>Matrícula</th><th>Cliente</th><th>Categoria</th><th>Grupo</th><th>SUP</th><th>Motivo</th>'
        + '<th>Nº O.S.</th><th>Análise</th><th>Situação</th><th>Marcada em</th><th></th><th>Obs.:</th></tr></thead><tbody>'
        + feitas.map((o) => `<tr><td><b>${garEsc(o.lig)}</b></td><td class="gar-cli" title="${garEsc(o.d && o.d.nome)}">${garEsc(o.d && o.d.nome)}</td>`
            + `<td>${garEsc(o.d && o.d.cat)}</td><td>${garEsc(o.d && o.d.grupo)}</td><td>${garEsc(o.d && o.d.sup)}</td><td>${motivo(o.v.motivo)}</td>`
            + `<td>${o.v.os_num ? garEsc(o.v.os_num) : '–'}</td><td>${garDataBR(o.data)}</td><td>${garEsc(OS_ROTULO[o.v.os_status] || o.v.os_status)}</td><td>${garDataBR(garOSDataFim(o.v))}</td>`
            + `<td><button type="button" class="btn-just gar-os-voltar" data-k="${garEsc(o.k)}" title="Desfazer: a O.S. volta a ser acompanhada no aviso">↺ Voltar para o aviso</button></td>${garOSObs(o)}</tr>`).join('')
        + '</tbody></table></div></details>' : '';
    const nRetram = os.filter((o) => o.retram && !o.vencida).length, naLista = vencidas.filter((o) => o.v.os_lista);
    // O.S. com prioridade já solicitada (retramitadas), esperando os dias para voltar ao aviso: à vista para copiar de novo
    const aguardando = garOSAguardando(os);
    const aguardandoHtml = aguardando.length ? `<details class="gar-os-hist gar-os-aguard"${GAR.osAguardFechado ? '' : ' open'}><summary>↻ Prioridade já solicitada — aguardando ${OS_RETRAM_DIAS} dias (${aguardando.length})</summary>`
        + `<p class="nota-secao">O.S. retramitadas/com prioridade solicitada que ainda não voltaram ao aviso. Copiar ou baixar daqui não muda nada nas O.S.`
        + ` <button type="button" class="btn-just" id="garOSAguardCopiar">📋 Copiar lista</button> <button type="button" class="btn-just" id="garOSAguardBaixar">⬇ Baixar Excel</button></p>`
        + '<div class="tabela-wrap"><table class="tabela-garantia"><thead><tr><th>Matrícula</th><th>Cliente</th><th>Categoria</th><th>Grupo</th><th>SUP</th><th>Motivo</th>'
        + '<th>Retorno superintendência</th><th>Nº O.S.</th><th>Análise</th><th>Prioridade solicitada em</th><th>Volta ao aviso em</th><th>Obs.:</th></tr></thead><tbody>'
        + aguardando.map((o) => `<tr><td><b>${garEsc(o.lig)}</b></td><td class="gar-cli" title="${garEsc(o.d && o.d.nome)}">${garEsc(o.d && o.d.nome)}</td>`
            + `<td>${garEsc(o.d && o.d.cat)}</td><td>${garEsc(o.d && o.d.grupo)}</td><td>${garEsc(o.d && o.d.sup)}</td><td>${garOSMotivo(o.v.motivo)}</td><td>${garEsc(o.v.retorno)}</td>`
            + `<td>${o.v.os_num ? garEsc(o.v.os_num) : '–'}</td><td>${garDataBR(o.data)}</td><td>${garDataBR(o.retram)}${o.v.os_retram_n > 1 ? ` (${o.v.os_retram_n}ª vez)` : ''}</td>`
            + `<td>${o.prazo.toLocaleDateString('pt-BR')}</td>${garOSObs(o)}</tr>`).join('')
        + '</tbody></table></div></details>' : '';
    const listaHtml = naLista.length ? `<div class="gar-os-lista" role="region" aria-label="Lista para solicitar prioridade">`
        + `<div><b>↻ Lista para solicitar prioridade: ${naLista.length} O.S.</b><span>Marque todas as que vão no pedido de prioridade; depois copie ou baixe a lista.`
        + ` Só então elas saem do aviso e voltam em ${OS_RETRAM_DIAS} dias (retramitadas hoje).</span></div>`
        + `<button type="button" class="btn-just" id="garOSListaCopiar" title="Copia a lista (cole no e-mail, Teams ou Excel)">📋 Copiar lista</button>`
        + `<button type="button" class="btn-just" id="garOSListaBaixar" title="Baixa a lista em Excel">⬇ Baixar Excel</button></div>` : '';
    el.innerHTML = `<h2>⚠ O.S. abertas — prazo de ${OS_PRAZO_DIAS} dias</h2>`
        + `<p class="nota-secao">${vencidas.length ? `<b>${vencidas.length}</b> matrícula(s) com O.S. com prazo vencido: verifique se foram realizadas ou estão em atraso.` : 'Nenhuma O.S. com prazo vencido.'}`
        + (noPrazo ? ` ${noPrazo} ainda dentro do prazo${nRetram ? ` (${nRetram} retramitada(s), voltam ${OS_RETRAM_DIAS} dias depois)` : ''}.` : '')
        + ` Depois de conferir, escolha a situação: <b>Realizada</b> ou <b>EXOC</b> encerram a O.S.; <b>Retramitada/Solicitada prioridade</b> põe a O.S. na lista de prioridade (abaixo da tabela); depois de copiar ou baixar a lista, ela sai do aviso e volta em ${OS_RETRAM_DIAS} dias.</p>`
        + (vencidas.length ? '<div class="tabela-wrap"><table class="tabela-garantia"><thead><tr><th>Matrícula</th><th>Cliente</th><th>Categoria</th><th>Grupo</th><th>SUP</th><th>Motivo</th>'
            + `<th>Retorno superintendência</th><th>Nº O.S.</th><th>Análise</th><th title="D+${OS_PRAZO_DIAS} da análise; retramitada: D+${OS_RETRAM_DIAS} da retramitação">Prazo</th><th class="num">Dias após o prazo</th><th>Situação</th><th>Obs.:</th></tr></thead><tbody>`
            + vencidas.map((o) => `<tr${o.v.os_lista ? ' class="gar-os-na-lista"' : ''}><td><b>${garEsc(o.lig)}</b></td><td class="gar-cli" title="${garEsc(o.d && o.d.nome)}">${garEsc(o.d && o.d.nome)}</td>`
                + `<td>${garEsc(o.d && o.d.cat)}</td><td>${garEsc(o.d && o.d.grupo)}</td><td>${garEsc(o.d && o.d.sup)}</td><td>${motivo(o.v.motivo)}</td><td>${garEsc(o.v.retorno)}</td>`
                + `<td>${o.v.os_num ? '<b>' + garEsc(o.v.os_num) + '</b>' : '<span class="gar-sit">não informado</span>'}</td>`
                + `<td>${garDataBR(o.data)}${o.retram ? `<small class="gar-os-retram">retramitada em ${garDataBR(o.retram)}${o.v.os_retram_n > 1 ? ` (${o.v.os_retram_n}ª vez)` : ''}</small>` : ''}</td>`
                + `<td>${o.prazo.toLocaleDateString('pt-BR')}</td><td class="num gar-neg"><b>${o.dias}</b></td>`
                + `<td><select class="gar-in gar-os-sit" data-k="${garEsc(o.k)}" aria-label="Situação da O.S. da matrícula ${garEsc(o.lig)}">`
                + (o.v.os_lista ? '<option value="">↻ Na lista de prioridade</option>' : '<option value="">Marcar como…</option>')
                + `<option value="Realizada">✓ Realizada</option><option value="EXOC">EXOC</option>`
                + (o.v.os_lista ? '<option value="tirar">✕ Tirar da lista</option>' : `<option value="${OS_RETRAM}">↻ Retramitada/Solicitada prioridade</option>`)
                + `</select></td>${garOSObs(o)}</tr>`).join('')
            + '</tbody></table></div>' + listaHtml : '') + aguardandoHtml + historico;
    requestAnimationFrame(() => el.querySelectorAll('.gar-os-obs').forEach((t) => { if (t.offsetParent) garOSObsAltura(t); }));
}
document.addEventListener('change', (e) => {
    const sel = e.target.closest && e.target.closest('.gar-os-sit'); if (!sel || !sel.value) return;
    const it = garItens[sel.dataset.k]; if (!it) return;
    if (sel.value === 'Realizada') { it.os_status = 'Realizada'; it.os_realizada = garHoje(); delete it.os_lista; }
    else if (sel.value === 'EXOC') { it.os_status = 'EXOC'; it.os_exoc = garHoje(); delete it.os_lista; }
    else if (sel.value === OS_RETRAM) it.os_lista = garHoje();      // vai para a lista; só é retramitada quando a lista sai
    else if (sel.value === 'tirar') delete it.os_lista;
    garSalvar(); garDesenharOS();
});
// Lista para solicitar prioridade: as O.S. marcadas ficam no aviso (destacadas) até a lista ser copiada ou baixada; aí são
// retramitadas (hoje) e voltam ao aviso depois de OS_RETRAM_DIAS dias.
const garOSMotivo = (m) => garRotMotivo(m);
const garOSAguardando = (os) => (os || garOS()).filter((o) => o.retram && !o.vencida).sort((a, b) => String(b.retram).localeCompare(String(a.retram)));
function garOSListaAguardando() {
    const itens = garOSAguardando();
    const cols = ['Matrícula', 'Cliente', 'Categoria', 'Grupo', 'SUP', 'Motivo', 'Retorno superintendência', 'Nº O.S.', 'Análise', 'Prioridade solicitada em', 'Volta ao aviso em', 'Obs.'];
    const linhas = itens.map((o) => [o.lig, (o.d && o.d.nome) || '', (o.d && o.d.cat) || '', (o.d && o.d.grupo) || '', (o.d && o.d.sup) || '',
        garOSMotivo(o.v.motivo), o.v.retorno || '', o.v.os_num || '', garDataBR(o.data), garDataBR(o.retram), o.prazo.toLocaleDateString('pt-BR'), o.v.os_obs || '']);
    return { itens, cols, linhas };
}
function garOSLista() {
    const itens = garOS().filter((o) => o.vencida && o.v.os_lista);
    const cols = ['Matrícula', 'Cliente', 'Categoria', 'Grupo', 'SUP', 'Motivo', 'Retorno superintendência', 'Nº O.S.', 'Análise', 'Prazo', 'Dias após o prazo', 'Obs.'];
    const motivo = (m) => garRotMotivo(m);
    const linhas = itens.map((o) => [o.lig, (o.d && o.d.nome) || '', (o.d && o.d.cat) || '', (o.d && o.d.grupo) || '', (o.d && o.d.sup) || '',
        motivo(o.v.motivo), o.v.retorno || '', o.v.os_num || '', garDataBR(o.data), o.prazo.toLocaleDateString('pt-BR'), o.dias, o.v.os_obs || '']);
    return { itens, cols, linhas };
}
function garOSRetramitarLista(itens) {
    const hoje = garHoje();
    itens.forEach((o) => { const it = garItens[o.k]; if (!it) return;
        it.os_status = OS_RETRAM; it.os_retram = hoje; it.os_retram_n = (it.os_retram_n || 0) + 1; delete it.os_lista; });
    garSalvar(); garDesenharOS();
    avisoNuvem(`${itens.length} O.S. retramitada(s)/com prioridade solicitada hoje: voltam ao aviso em ${OS_RETRAM_DIAS} dias.`);
}
async function garOSCopiar(cols, linhas) {
    const cel = (v, th) => `<${th ? 'th' : 'td'} style="border:1px solid #CBD5E1;padding:2px 8px;${th ? 'background:#333F4F;color:#fff;' : ''}">${garEsc(v == null ? '' : v)}</${th ? 'th' : 'td'}>`;
    const html = '<table style="border-collapse:collapse;font-family:Calibri,sans-serif;font-size:11pt">'
        + '<tr>' + cols.map((c) => cel(c, true)).join('') + '</tr>' + linhas.map((l) => '<tr>' + l.map((v) => cel(v)).join('') + '</tr>').join('') + '</table>';
    const texto = cols.join('\t') + '\n' + linhas.map((l) => l.map((v) => String(v == null ? '' : v).replace(/[\t\n]+/g, ' ')).join('\t')).join('\n');
    try {
        await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([texto], { type: 'text/plain' }) })]);
        return true;
    } catch (e) {
        try { await navigator.clipboard.writeText(texto); return true; } catch (e2) { /* sem permissão: tenta pela seleção */ }
        const ta = document.createElement('textarea'); ta.value = texto; ta.style.cssText = 'position:fixed;left:-9999px;top:0';
        document.body.appendChild(ta); ta.select();
        let ok = false; try { ok = document.execCommand('copy'); } catch (e3) { ok = false; }
        ta.remove(); return ok;
    }
}
document.addEventListener('click', async (e) => {
    const ag = e.target.closest && e.target.closest('#garOSAguardCopiar, #garOSAguardBaixar');
    if (ag) {                                                   // já retramitadas: só copia/baixa, sem mudar nada
        const { itens, cols, linhas } = garOSListaAguardando(); if (!itens.length) return;
        if (ag.id === 'garOSAguardCopiar') avisoNuvem((await garOSCopiar(cols, linhas)) ? `${itens.length} O.S. copiadas: cole no e-mail, Teams ou Excel (Ctrl+V).` : 'Não foi possível copiar: use ⬇ Baixar Excel.', false);
        else await baixarPlanilha(cols, linhas, `OS_prioridade_solicitada_${garHoje()}.xlsx`);
        return;
    }
    const t = e.target.closest && e.target.closest('#garOSListaCopiar, #garOSListaBaixar'); if (!t) return;
    const { itens, cols, linhas } = garOSLista(); if (!itens.length) return;
    if (t.id === 'garOSListaCopiar') {
        if (!(await garOSCopiar(cols, linhas))) { avisoNuvem('Não foi possível copiar a lista: use ⬇ Baixar Excel. As O.S. continuam na lista.', true); return; }
    } else await baixarPlanilha(cols, linhas, `OS_prioridade_${garHoje()}.xlsx`);
    garOSRetramitarLista(itens);
});
document.addEventListener('input', (e) => {                    // Obs.: salva enquanto digita (sem redesenhar, para não perder o foco)
    const inp = e.target.closest && e.target.closest('.gar-os-obs'); if (!inp) return;
    garOSObsAltura(inp);
    const it = garItens[inp.dataset.k]; if (!it) return;
    it.os_obs = inp.value.replace(/\n+/g, ' ');
    clearTimeout(GAR.tObsOS); GAR.tObsOS = setTimeout(garSalvar, 400);
});
document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('.gar-os-voltar'); if (!b) return;
    const it = garItens[b.dataset.k]; if (!it) return;
    delete it.os_status; delete it.os_realizada; delete it.os_exoc;
    garSalvar(); garDesenharOS();
});
document.addEventListener('toggle', (e) => {
    if (!e.target.classList || !e.target.classList.contains('gar-os-hist')) return;
    if (e.target.classList.contains('gar-os-aguard')) GAR.osAguardFechado = !e.target.open;
    else GAR.osHistAberto = e.target.open;
    if (e.target.open) e.target.querySelectorAll('.gar-os-obs').forEach(garOSObsAltura);      // altura certa ao abrir o histórico
}, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.classList && e.target.classList.contains('gar-os-obs')) e.preventDefault(); });

// --- Resumo de Ganhos ---
// Resumo: só as matrículas que entram no resultado (garGanhoItem); as de fora são contadas à parte, com o valor que dariam
function garItensResumo() {
    const lib = GAR.soLiberados ? gruposLiberados() : null;
    return garItensDoMes().filter((it) => {
        if (!GAR_MOTIVOS[it.motivo]) return false;
        const d = GAR.porLig.get(it.lig);
        return garVisivel(d) && !(lib && !(d && lib.has(normGrupo(d.grupo))));   // só grupos com situação Liberado
    });
}
const garForaVazio = () => ({ vaz: { n: 0, v: 0 }, vist: { n: 0, v: 0 }, ant: { n: 0, v: 0 }, div: { n: 0, v: 0 }, esp: { n: 0, v: 0 }, vazio: { n: 0, v: 0 } });
function garTotais() {
    const t = { AUMENTO: { n: 0, lib: 0, orig: 0, ajust: 0, gar: 0 }, QUEDA: { n: 0, lib: 0, orig: 0, ajust: 0, gar: 0 } }, porGrupo = {}, fora = garForaVazio();
    garItensResumo().forEach((it) => {
        const { d, atual, ganho } = garCalcItem(it);
        const g = (d && d.grupo) || '—', pg = porGrupo[g] = porGrupo[g] || { n: 0, QUEDA: 0, AUMENTO: 0, fora: 0 };
        if (!ganho.entra) { fora[ganho.fk].n++; fora[ganho.fk].v += ganho.valor || 0; pg.fora++; return; }
        const x = t[it.motivo];
        x.n++; if (d && !garEmAnalise(d)) x.lib++;
        x.orig += ganho.base || 0; x.ajust += atual || 0; x.gar += ganho.gar;
        pg.n++; pg[it.motivo] += ganho.gar;
    });
    return { t, porGrupo, fora };
}
// linhas "fora do resultado" (resumo e popup): N matrículas e o valor que dariam
function garLinhasFora(fora) {                      // tabela do resumo: Resumo | Ligações | Liberadas | Fat. anterior | Fat. ajustado | Garantia
    return Object.keys(GAR_FORA_ROT).filter((k) => fora[k].n).map((k) => `<tr class="gar-fora-lin" data-fora="${k}"><td>${GAR_FORA_ROT[k]} (fora do resultado)</td>`
        + `<td class="num">${fora[k].n}</td><td></td><td></td><td></td><td class="num gar-fora"${k === 'vaz' || k === 'vist' ? '>' : ` title="O que daria se entrasse">${garR(fora[k].v)}`}</td></tr>`).join('');
}
function garDesenharResumo() {
    const el = document.getElementById('garResumo'); if (!el || !GAR.dados) return;
    const { t, porGrupo, fora } = garTotais();
    const nFora = fora.vaz.n + fora.vist.n + fora.ant.n + fora.div.n + fora.esp.n + fora.vazio.n;
    const tot = ['n', 'lib', 'orig', 'ajust', 'gar'].reduce((o, k) => (o[k] = t.AUMENTO[k] + t.QUEDA[k], o), {});
    const lin = (nome, x, cls) => `<tr class="${cls || ''}"><td>${nome}</td><td class="num">${x.n}</td><td class="num">${x.lib}</td><td class="num">${garR(x.orig)}</td>`
        + `<td class="num">${garR(x.ajust)}</td><td class="num ${x.gar < 0 ? 'gar-neg' : 'gar-ganho'}"><b>${garR(x.gar)}</b></td></tr>`;
    const grupos = Object.keys(porGrupo).sort((a, b) => (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0));
    const b = document.getElementById('garSoLiberados');
    if (b) {
        const ng = GAR.soLiberados ? gruposLiberados().size : 0;
        b.classList.toggle('ativo', !!GAR.soLiberados); b.setAttribute('aria-pressed', GAR.soLiberados ? 'true' : 'false');
        b.textContent = GAR.soLiberados ? `Só grupos liberados (${ng}) — ver todos` : 'Somente grupos liberados';
    }
    el.innerHTML = '<div class="gar-kpis">'
        + `<div class="gar-kpi"><span>Garantia total${GAR.soLiberados ? ' — grupos liberados' : ''}</span><b>${garR(tot.gar)}</b><small>${tot.n} matrícula(s) · ${tot.lib} liberada(s)${nFora ? ` · ${nFora} fora do resultado` : ''}</small></div>`
        + `<div class="gar-kpi"><span>Queda de consumo</span><b>${garR(t.QUEDA.gar)}</b><small>${t.QUEDA.n} matrícula(s)</small></div>`
        + `<div class="gar-kpi"><span>Aumento de consumo</span><b>${garR(t.AUMENTO.gar)}</b><small>${t.AUMENTO.n} matrícula(s)</small></div>` + '</div>'
        + '<div class="tabela-wrap"><table class="tabela-garantia gar-resumo"><thead><tr><th>Resumo</th><th class="num">Ligações</th><th class="num">Liberadas</th>'
        + '<th class="num" title="Queda: Fat. anterior (foto). Aumento: valor da média pela tarifa">Referência (queda: Fat. anterior · aumento: valor da média)</th><th class="num">Fat. ajustado</th><th class="num">Garantia</th></tr></thead><tbody>'
        + lin('Aumento de consumo', t.AUMENTO) + lin('Queda de consumo', t.QUEDA) + lin('<b>Total</b>', tot, 'linha-media') + garLinhasFora(fora) + '</tbody></table></div>'
        + (grupos.length ? '<h3 class="gar-h3">Por grupo</h3><div class="tabela-wrap"><table class="tabela-garantia gar-resumo"><thead><tr><th>Grupo</th><th class="num">Ligações</th>'
            + '<th class="num">Garantia queda</th><th class="num">Garantia aumento</th><th class="num">Total</th><th class="num gar-col-fora">Fora do resultado</th></tr></thead><tbody>'
            + grupos.map((g) => { const p = porGrupo[g]; return `<tr class="gar-grupo-lin" data-gar-grupo="${garEsc(g)}" tabindex="0" title="Clique para ver as matrículas da análise de garantia do grupo ${garEsc(g)}"><td>${garEsc(g)}</td><td class="num">${p.n}</td><td class="num">${garR(p.QUEDA)}</td><td class="num">${garR(p.AUMENTO)}</td><td class="num"><b>${garR(p.QUEDA + p.AUMENTO)}</b></td><td class="num gar-fora gar-col-fora">${p.fora || ''}</td></tr>`; }).join('')
            + '</tbody></table></div>' : '<p class="nota-secao">Nenhuma matrícula com motivo preenchido na Análise de Garantia.</p>');
}
// Resumo › Por grupo: o clique na linha abre as matrículas da análise de garantia do grupo (os mesmos filtros e a mesma conta do resumo)
function garAbrirGrupo(g) {
    const itens = garItensResumo().filter((it) => { const d = GAR.porLig.get(it.lig); return ((d && d.grupo) || '—') === g; });
    let dlg = document.getElementById('garGrupoDlg');
    if (!dlg) {
        dlg = document.createElement('dialog'); dlg.id = 'garGrupoDlg'; dlg.className = 'gar-dlg';
        dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.closest('.gar-dlg-fechar')) dlg.close(); });
        document.body.appendChild(dlg);
    }
    const tot = { QUEDA: 0, AUMENTO: 0, n: 0 }, fora = garForaVazio();
    const linhas = itens.map((it) => {
        const x = garCalcItem(it), gn = x.ganho, d = x.d || {};
        if (gn.entra) { tot[it.motivo] += gn.gar; tot.n++; } else { fora[gn.fk].n++; fora[gn.fk].v += gn.valor || 0; }
        const sit = x.d ? (garEmAnalise(x.d) ? garRotSit(x.d) : (x.d.sit || '')) : 'não encontrada';
        return `<tr${gn.entra ? '' : ' class="gar-fora-item"'}><td><b>${garEsc(it.lig)}</b></td><td class="gar-cli">${garEsc(d.nome)}</td><td>${garEsc(d.cat)}</td><td>${garEsc(sit)}</td>`
            + `<td>${({ QUEDA: 'Queda', AUMENTO: 'Aumento', VAZAMENTO: '💧 Vazamento', VISTORIA: '🔎 Vistoria' })[it.motivo] || ''}</td><td>${garEsc(it.retorno || '')}</td>`
            + `<td>${garSeloConf(gn.cf)}</td><td class="num">${it.media == null ? '–' : fmtBR(it.media, 0)}</td><td class="num">${garR(x.vmed)}</td><td class="num">${garR(x.calc)}</td><td class="num">${garR(it.anterior)}<small class="gar-ant-orig">${garEsc(garOrigemAnterior(it))}</small>${gn.antSusp ? '<small class="gar-ant-alerta">⚠ conferir</small>' : ''}</td><td class="num">${garR(x.atual)}</td>`
            + garCelGarantia(gn) + `<td>${garEsc(it.obs || '')}${it.os_num ? ' ' + garEsc(it.os_num) : ''}</td></tr>`;
    }).join('');
    const totLin = `<tr class="linha-media"><td colspan="12"><b>Total no resultado</b> (${tot.n} ${tot.n === 1 ? 'matrícula' : 'matrículas'})</td>`
        + `<td class="num"><b>${garR(tot.QUEDA + tot.AUMENTO)}</b></td><td></td></tr>`
        + Object.keys(GAR_FORA_ROT).filter((k) => fora[k].n).map((k) => `<tr class="gar-fora-lin"><td colspan="12">${GAR_FORA_ROT[k]} (fora do resultado): `
            + `${fora[k].n === 1 ? '1 matrícula' : fora[k].n + ' matrículas'}</td><td class="num gar-fora">${k === 'vaz' || k === 'vist' ? '' : garR(fora[k].v)}</td><td></td></tr>`).join('');
    dlg.innerHTML = `<div class="gar-dlg-corpo"><div class="gar-topo"><h2>Grupo ${garEsc(g)} — análise de garantia · ${itens.length} ${itens.length === 1 ? 'matrícula' : 'matrículas'}</h2><span class="gar-espaco"></span>`
        + '<button type="button" class="btn-just gar-dlg-fechar" aria-label="Fechar">✕ Fechar</button></div>'
        + `<p class="nota-secao">Garantia queda <b>${garR(tot.QUEDA)}</b> · garantia aumento <b>${garR(tot.AUMENTO)}</b> · total <b>${garR(tot.QUEDA + tot.AUMENTO)}</b>`
        + `${GAR.soLiberados ? ' · só grupos liberados' : ''}. Queda: garantia = Fat. ajustado − Fat. anterior; aumento: Fat. ajustado − valor da média (até R$ 1,00 = R$ 0,00). Divergentes, em análise/sem fatura e sem retorno`
        + ' aparecem para conhecimento, mas não entram no resultado.</p>'
        + '<div class="tabela-wrap"><table class="tabela-garantia"><thead><tr><th>Matrícula</th><th>Cliente</th><th>Categoria</th><th>Situação conta</th><th>Motivo</th>'
        + '<th>Retorno superintendência</th><th>Faturado × pedido</th><th class="num">Média (m³)</th><th class="num">Valor da média</th><th class="num">Pedido (R$)</th><th class="num">Fat. anterior</th><th class="num">Fat. ajustado</th>'
        + `<th class="num">Garantia</th><th>O.S.</th></tr></thead><tbody>${linhas || '<tr><td colspan="14" class="gar-vazio">Nenhuma matrícula.</td></tr>'}${linhas ? totLin : ''}</tbody></table></div></div>`;
    dlg.showModal();
}
document.addEventListener('click', (e) => {
    const tr = e.target.closest && e.target.closest('tr[data-gar-grupo]'); if (tr) garAbrirGrupo(tr.dataset.garGrupo);
});
document.addEventListener('keydown', (e) => {
    const tr = (e.key === 'Enter' || e.key === ' ') && e.target.closest && e.target.closest('tr[data-gar-grupo]');
    if (tr) { e.preventDefault(); garAbrirGrupo(tr.dataset.garGrupo); }
});
function garRedesenhar() {
    if (!GAR.dados) return;
    garGrupos = gruposFiltro();
    garDesenharTop(); garDesenharVar(); garDesenharSitl(); garDesenharAnalise(); garDesenharResumo(); garDesenharOS(); garBotoesOcultar();
}
var syncGarLiberadas = criaSync('garantiaLiberadas', 'Matrículas liberadas (manual)', () => garLibManual,
    (m) => { garLibManual = m; try { localStorage.setItem(GAR_LIB_LS, JSON.stringify(garLibManual)); } catch (e) {} },
    () => garRedesenhar());
document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('.gar-lib-btn'); if (!b) return;
    const k = `${GAR.ref}|${b.dataset.libLig}`;
    if (garLibManual[k]) delete garLibManual[k]; else garLibManual[k] = new Date().toISOString();
    try { localStorage.setItem(GAR_LIB_LS, JSON.stringify(garLibManual)); } catch (er) { /* sem armazenamento */ }
    syncGarLiberadas.agendar();
    garRedesenhar();
});
var syncGarantia = criaSync('garantia', 'Análise de garantia', () => garItens,
    (m) => { garItens = m; try { localStorage.setItem(GAR_LS, JSON.stringify(garItens)); } catch (e) {} },
    () => garRedesenhar(),
    () => !!(document.activeElement && document.activeElement.closest && document.activeElement.closest('#garTabelaAnalise, #garAvisoOS')));
garCarregar().then(() => { garRedesenhar(); syncGarantia.puxar(); syncGarLiberadas.puxar(); syncGarAnalisadas.puxar(); }).catch((e) => console.warn('Garantia: dados não carregaram', e));

// ===== Aba Plano de ação: tabela colada da planilha =====
// Cada referência (mês) tem um plano { colunas, linhas, atualizado } na seção "plano" do ajustes_relatorio.json — o
// mesmo para todos e incluído no PDF executivo. Sem plano no mês, aparece o último colado (com aviso).
const PLANO_LS = 'faturamento_plano';
let planoMapa = {};
try { planoMapa = JSON.parse(localStorage.getItem(PLANO_LS) || '{}') || {}; } catch (e) { /* sem armazenamento */ }
const planoNorm = (v) => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim();
const planoRefChave = (r) => { const m = /^(\d{2})\/(\d{4})$/.exec(r || ''); return m ? m[2] + m[1] : String(r || ''); };
function planoInfo() {
    const el = document.getElementById('planoEntrada');
    return el ? { ref: el.dataset.ref, mes: el.dataset.mes } : null;
}
function planoAtual() {                          // [ref, plano] do mês; sem plano no mês, o último colado antes dele
    const inf = planoInfo(); if (!inf) return [null, null];
    if (planoMapa[inf.ref] && planoMapa[inf.ref].vazio) return [null, null];   // "Limpar": o mês fica sem plano (não mostra o anterior)
    if (planoMapa[inf.ref] && planoMapa[inf.ref].linhas && planoMapa[inf.ref].linhas.length) return [inf.ref, planoMapa[inf.ref]];
    // o mês anterior mais recente com plano ou limpo: se foi limpo, os meses seguintes também ficam sem plano
    const antes = Object.keys(planoMapa).filter((r) => planoMapa[r] && ((planoMapa[r].linhas || []).length || planoMapa[r].vazio) && planoRefChave(r) < planoRefChave(inf.ref))
        .sort((a, b) => (planoRefChave(a) < planoRefChave(b) ? 1 : -1));
    return antes.length && !planoMapa[antes[0]].vazio ? [antes[0], planoMapa[antes[0]]] : [null, null];
}
function planoSalvar() {
    try { localStorage.setItem(PLANO_LS, JSON.stringify(planoMapa)); } catch (e) { /* ignora */ }
    if (typeof syncPlano !== 'undefined') syncPlano.agendar();
}
function planoDataDe(t) {                        // "dd/mm/aaaa" (ou dd/mm/aa) → Date
    const m = /(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(String(t || '')); if (!m) return null;
    const d = new Date(+(m[3].length === 2 ? '20' + m[3] : m[3]), +m[2] - 1, +m[1]); return isNaN(d) ? null : d;
}
function planoClasseStatus(v) {
    const n = planoNorm(v);
    if (!n) return '';
    if (/CONCLU|FINALIZ|REALIZAD|ENTREGUE|^OK$/.test(n)) return 'pl-ok';
    if (/ATRAS|VENCID|CRITIC/.test(n)) return 'pl-atraso';
    if (/ANDAMENTO|EXECU|INICIAD/.test(n) && !/NAO INICIAD/.test(n)) return 'pl-andamento';
    if (/PENDENTE|NAO INICIAD|A FAZER|AGUARD|PLANEJ/.test(n)) return 'pl-pendente';
    if (/CANCEL|SUSPEN/.test(n)) return 'pl-cancel';
    return 'pl-outro';
}
// Planos colados antes da v178 guardaram as quebras do código do Excel como se fossem Enter ("Realizar o pós / cortes em…").
// Na exibição, junta a linha com a seguinte quando a anterior não termina frase (. : ; ! ?) e a seguinte não começa item de
// lista (-, •, *, 1. 2) …); colar o plano de novo grava sem essas quebras.
function planoJuntaQuebras(v) {
    const ls = String(v).split('\n'), out = [];
    ls.forEach((l) => {
        const ant = out[out.length - 1];
        if (ant != null && !/[.:;!?]$/.test(ant) && !/^([-•*–]|\d+[.)-]\s)/.test(l)) out[out.length - 1] = ant + ' ' + l;
        else out.push(l);
    });
    return out.join('\n');
}
function planoDesenhar() {
    const tab = document.getElementById('planoTabela'); if (!tab) return;
    const card = document.getElementById('plano-card'), info = document.getElementById('planoInfo'), inf = planoInfo();
    const [ref, plano] = planoAtual();
    if (!plano) {
        card.classList.remove('tem-dados');
        tab.tHead.innerHTML = ''; tab.tBodies[0].innerHTML = '<tr><td class="gar-vazio">Nenhum plano de ação colado ainda. Copie as linhas da planilha (com o cabeçalho) e cole no campo acima.</td></tr>';
        info.textContent = ''; return;
    }
    const cols = plano.colunas, cab = cols.map(planoNorm);
    const iStatus = cab.findIndex((c) => /^STATUS|SITUACAO|ANDAMENTO/.test(c));
    const iPrazo = cab.findIndex((c) => /PRAZO|DATA LIMITE|DATA FIM|TERMINO|CONCLUSAO PREVISTA/.test(c));
    const iSup = cab.findIndex((c) => /^SUP\b|SUPERINTEND/.test(c)), iGrupo = cab.findIndex((c) => /^GRUPO/.test(c));
    const grupos = typeof gruposFiltro === 'function' ? gruposFiltro() : null;
    const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
    const linhas = plano.linhas.filter((l) => {
        if (iSup >= 0 && ESTADO.sup !== 'TODAS' && l[iSup] && !planoNorm(l[iSup]).includes(planoNorm(ESTADO.sup))
            && !planoNorm(ESTADO.sup).includes(planoNorm(l[iSup]))) return false;
        if (iGrupo >= 0 && grupos && l[iGrupo]) {
            const gs = String(l[iGrupo]).split(/[^0-9.]+/).filter((t) => /\d/.test(t)).map(normGrupo);   // "Todos"/"Geral" = sempre aparece
            if (gs.length && !gs.some((g) => grupos.has(g))) return false;
        }
        return true;
    });
    tab.tHead.innerHTML = '<tr>' + cols.map((c) => `<th>${garEsc(c)}</th>`).join('') + '</tr>';
    planoVisiveis = linhas;
    const span = planoSpans(plano, linhas);              // células mescladas na planilha (só entre as linhas que aparecem)
    // cor alternada por bloco: as linhas ligadas por uma célula mesclada (rowspan) ficam todas com a mesma cor
    const fimBloco = linhas.map((_, r) => r);
    span.forEach((lin, r) => lin.forEach((sp) => { if (sp && sp.rs > 1) fimBloco[r] = Math.max(fimBloco[r], r + sp.rs - 1); }));
    const zebra = []; let cor = 0, ate = -1;
    linhas.forEach((_, r) => { if (r > ate) { cor = 1 - cor; } ate = Math.max(ate, fimBloco[r]); zebra[r] = cor ? 'pl-z1' : 'pl-z2'; });
    tab.tBodies[0].innerHTML = linhas.map((l, r) => {
        const st = iStatus >= 0 ? planoClasseStatus(l[iStatus]) : '';
        const prazo = iPrazo >= 0 ? planoDataDe(l[iPrazo]) : null, vencido = prazo && prazo < hoje && st !== 'pl-ok' && st !== 'pl-cancel';
        return `<tr class="${zebra[r]}">` + cols.map((c, i) => {
            const sp = span[r][i];
            if (sp === 0) return '';                     // coberta por uma célula mesclada
            const at = (sp && sp.rs > 1 ? ` rowspan="${sp.rs}"` : '') + (sp && sp.cs > 1 ? ` colspan="${sp.cs}"` : '')
                + (sp && (sp.rs > 1 || sp.cs > 1) ? ' class="pl-mescla"' : '');
            const v = l[i] == null ? '' : String(l[i]);
            if (i === iStatus && v) return `<td${at}><span class="pl-status ${st}">${garEsc(v)}</span></td>`;
            if (i === iPrazo && vencido) return `<td${at.replace(' class="pl-mescla"', '')} class="pl-vencido${at.includes('pl-mescla') ? ' pl-mescla' : ''}" title="Prazo vencido">${garEsc(v)}</td>`;
            return `<td${at}>${garEsc(plano.quebras === 2 ? v : planoJuntaQuebras(v)).replace(/\n/g, '<br>')}</td>`;
        }).join('') + '</tr>';
    }).join('') || `<tr><td colspan="${cols.length}" class="gar-vazio">Nenhuma ação para os filtros escolhidos.</td></tr>`;
    const quando = plano.atualizado ? new Date(plano.atualizado).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '';
    const outro = ref !== inf.ref;
    const resumo = iStatus >= 0 ? (() => {
        const c = {}; linhas.forEach((l) => { const k = planoClasseStatus(l[iStatus]); if (k) c[k] = (c[k] || 0) + 1; });
        const nomes = { 'pl-ok': 'concluídas', 'pl-andamento': 'em andamento', 'pl-pendente': 'pendentes', 'pl-atraso': 'atrasadas', 'pl-cancel': 'canceladas', 'pl-outro': 'outras' };
        return Object.keys(nomes).filter((k) => c[k]).map((k) => `${c[k]} ${nomes[k]}`).join(' · ');
    })() : '';
    const vencidas = iPrazo >= 0 ? linhas.filter((l) => { const d = planoDataDe(l[iPrazo]), st = iStatus >= 0 ? planoClasseStatus(l[iStatus]) : '';
        return d && d < hoje && st !== 'pl-ok' && st !== 'pl-cancel'; }).length : 0;
    info.innerHTML = `${linhas.length} ação(ões)` + (resumo ? ` · ${resumo}` : '') + (vencidas ? ` · <b class="pl-vencido-txt">${vencidas} com prazo vencido</b>` : '')
        + (quando ? ` · colado em ${quando}` : '') + (outro ? ` · <b>plano de ${garEsc(ref)}</b> (o mês atual ainda não tem plano colado)` : '');
    card.classList.toggle('tem-dados', linhas.length > 0);
}
// Células mescladas: o Excel copia junto uma versão HTML da seleção, com rowspan/colspan. Dela sai a grade com o valor da
// célula mesclada repetido em todas as linhas que ela cobre (filtros e PDF continuam certos) e a lista das mesclas
// [linha, coluna, linhas, colunas], refeita na tela (planoSpans). Sem HTML (outro programa), vale o texto (TSV).
function planoLerHtml(html) {
    const doc = new DOMParser().parseFromString(html, 'text/html'), t = doc.querySelector('table');
    if (!t) return null;
    // O HTML que o Excel põe na área de transferência vem com o código quebrado em linhas de largura fixa, inclusive no meio
    // do texto da célula: essas quebras são só do código (viram espaço). Quebra de verdade (Alt+Enter na célula) vem como <br>.
    const grade = [], mesclas = [], texto = (td) => {
        const c = td.cloneNode(true); c.querySelectorAll('br').forEach((b) => b.replaceWith('\u2029'));
        return c.textContent.replace(/\u00a0/g, ' ').replace(/[\r\n]+/g, ' ').split('\u2029')
            .map((x) => x.replace(/[ \t]+/g, ' ').trim()).filter(Boolean).join('\n');
    };
    const visivel = (el) => !/display\s*:\s*none/i.test(el.getAttribute('style') || '');
    Array.from(t.rows).filter(visivel).forEach((tr, r) => {
        grade[r] = grade[r] || [];
        let c = 0;
        Array.from(tr.cells).filter(visivel).forEach((td) => {
            while (grade[r][c] !== undefined) c++;
            const rs = Math.max(1, +td.rowSpan || 1), cs = Math.max(1, +td.colSpan || 1), v = texto(td);
            for (let i = 0; i < rs; i++) for (let j = 0; j < cs; j++) (grade[r + i] = grade[r + i] || [])[c + j] = v;
            if (rs > 1 || cs > 1) mesclas.push([r, c, rs, cs]);
            c += cs;
        });
    });
    const n = Math.max(0, ...grade.map((l) => l.length));
    return { grade: grade.map((l) => Array.from({ length: n }, (_, i) => (l[i] == null ? '' : l[i]))), mesclas };
}
// spans para desenhar: {rs, cs} na célula que começa a mescla, 0 nas cobertas, null nas normais — só entre as linhas visíveis
function planoSpans(plano, linhas) {
    const pos = new Map(linhas.map((l, r) => [l, r])), sp = linhas.map((l) => l.map(() => null));
    (plano.mesclas || []).forEach(([r0, c0, rs, cs]) => {
        const vis = []; for (let r = r0; r < r0 + rs; r++) { const l = plano.linhas[r]; if (l && pos.has(l)) vis.push(pos.get(l)); }
        if (!vis.length || (vis.length < 2 && cs < 2)) return;
        vis.forEach((r, k) => { for (let j = 0; j < cs; j++) if (c0 + j < sp[r].length) sp[r][c0 + j] = 0; });
        sp[vis[0]][c0] = { rs: vis.length, cs: Math.min(cs, sp[vis[0]].length - c0) };
    });
    return sp;
}
let planoVisiveis = [];
function planoImportar(texto, html) {
    const lido = html ? planoLerHtml(html) : null;
    const tab = (lido ? lido.grade : garLerTSV(texto)).map((l) => l.map((c) => String(c == null ? '' : c).trim()));
    const idxLinhas = tab.map((l, i) => (l.some((c) => c !== '') ? i : -1)).filter((i) => i >= 0);
    const linhas = idxLinhas.map((i) => tab[i]);
    if (linhas.length < 2) { avisoNuvem('Cole as linhas da planilha com o cabeçalho (pelo menos o cabeçalho e uma linha).', true); return; }
    let cab = linhas[0];
    const usadas = cab.map((c, i) => c !== '' || linhas.slice(1).some((l) => (l[i] || '') !== ''));   // tira colunas vazias
    const pega = (l) => cab.map((_, i) => l[i] || '').filter((_, i) => usadas[i]);
    const colunas = pega(cab).map((c, i) => c || `Coluna ${i + 1}`), corpo = linhas.slice(1).map(pega);
    // mesclas no corpo, com linhas e colunas renumeradas (sem o cabeçalho, as linhas vazias e as colunas vazias)
    const novaLinha = new Map(idxLinhas.slice(1).map((i, k) => [i, k])), novaCol = [];
    usadas.forEach((u, i) => { novaCol[i] = u ? novaCol.filter((x) => x >= 0).length : -1; });
    const mesclas = [];
    (lido ? lido.mesclas : []).forEach(([r, c, rs, cs]) => {
        const rsN = Array.from({ length: rs }, (_, k) => novaLinha.get(r + k)).filter((x) => x !== undefined);
        const csN = Array.from({ length: cs }, (_, k) => novaCol[c + k]).filter((x) => x !== undefined && x >= 0);
        if (rsN.length && csN.length && (rsN.length > 1 || csN.length > 1)) mesclas.push([rsN[0], csN[0], rsN.length, csN.length]);
    });
    const inf = planoInfo();
    const ja = planoMapa[inf.ref] && (planoMapa[inf.ref].linhas || []).length;
    if (!confirm(`${ja ? 'Substituir' : 'Salvar'} o plano de ação de ${inf.mes} por ${corpo.length} linha(s) e ${colunas.length} coluna(s)?`
        + (mesclas.length ? `\n${mesclas.length} célula(s) mesclada(s) reconhecida(s).` : '') + `\n\nColunas: ${colunas.join(' · ')}`)) return;
    planoMapa[inf.ref] = { colunas, linhas: corpo, atualizado: new Date().toISOString(), quebras: 2 };   // 2 = colado já sem as quebras do código do Excel
    if (mesclas.length) planoMapa[inf.ref].mesclas = mesclas;
    planoSalvar(); planoDesenhar();
    const msg = document.getElementById('planoMsg'); if (msg) msg.textContent = `${corpo.length} linha(s) coladas.`;
}
document.addEventListener('paste', (e) => {
    if (e.target.id !== 'planoColar') return;
    e.preventDefault();
    const cb = e.clipboardData || window.clipboardData;
    planoImportar(cb.getData('text'), cb.getData && /<table/i.test(cb.getData('text/html') || '') ? cb.getData('text/html') : null);
    e.target.value = '';
});
document.addEventListener('click', (e) => {
    if (e.target.id === 'planoLimpar') {
        // o mês fica sem plano: apaga o colado nele e deixa de mostrar o último plano de um mês anterior
        const inf = planoInfo(), [ref, plano] = planoAtual();
        if (!plano) { avisoNuvem(`O mês ${inf.mes} já está sem plano de ação.`, true); return; }
        const doMes = ref === inf.ref;
        if (!confirm(doMes ? `Apagar o plano de ação de ${inf.mes}?`
            : `${inf.mes} ainda não tem plano colado e está mostrando o plano de ${ref}.\n\nDeixar ${inf.mes} sem plano de ação? (o plano de ${ref} continua salvo no mês dele)`)) return;
        planoMapa[inf.ref] = { colunas: [], linhas: [], vazio: true, atualizado: new Date().toISOString() };
        planoSalvar(); planoDesenhar(); return;
    }
    if (e.target.id === 'planoBaixar') {
        const [ref, plano] = planoAtual(); if (!plano) return;
        // as linhas na tela, com o valor da célula mesclada em cada linha que ela cobre
        baixarPlanilha(plano.colunas, planoVisiveis.map((l) => plano.colunas.map((_, i) => (l[i] == null ? '' : String(l[i])))), `Plano_de_acao_${String(ref).replace('/', '-')}.csv`);
    }
});
var syncPlano = criaSync('plano', 'Plano de ação', () => planoMapa,
    (m) => { planoMapa = m; try { localStorage.setItem(PLANO_LS, JSON.stringify(planoMapa)); } catch (e) {} },
    () => planoDesenhar(), () => false);
document.addEventListener('DOMContentLoaded', () => { planoDesenhar(); syncPlano.puxar(); });

// ===== Aba Análise: ver as tabelas com todas as economias ou só com as que faturam esgoto =====
// Ativas × cortadas, matriz de migração e acima × abaixo do mínimo vêm nas duas versões (.vista-serv); a escolha é de
// cada pessoa e fica lembrada neste navegador. Os downloads ⬇≡ dessas tabelas seguem a versão escolhida.
let analiseVista = 'todas';
function analiseAplicarVista(v) {
    analiseVista = v === 'esgoto' ? 'esgoto' : 'todas';
    document.querySelectorAll('.vista-serv').forEach((el) => { el.hidden = el.dataset.vista !== analiseVista; });
    document.querySelectorAll('[data-vista-btn]').forEach((b) => { const ok = b.dataset.vistaBtn === analiseVista; b.classList.toggle('ativo', ok); b.setAttribute('aria-pressed', ok ? 'true' : 'false'); });
    try { localStorage.setItem('faturamento_analise_vista', analiseVista); } catch (e) { /* sem armazenamento */ }
}
document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-vista-btn]'); if (b) analiseAplicarVista(b.dataset.vistaBtn); });
document.addEventListener('DOMContentLoaded', () => { let v = null; try { v = localStorage.getItem('faturamento_analise_vista'); } catch (e) {} analiseAplicarVista(v); });


// ===== Aba One page: acompanhamento do faturamento numa folha vertical (lê bem no celular; PDF de uma página) =====
// Responde: quanto faturamos, se estamos atingindo o orçamento, o que impactou o resultado e quais ações estão em curso.
// Números: DRE da superintendência (realizado e orçado de cada mês — o primeiro orçado escolhido em Comparar) e Resumo
// (grupos marcados). Faturamento total = direto + indireto; água/esgoto é outra visão do mesmo total (sem dupla contagem).
// Tarifa média = faturamento direto ÷ volume faturado de água; ticket médio = faturamento direto ÷ economias de água
// faturadas (as mesmas definições dos KPIs do Resumo). Tendência e forecast vêm das tabelas de forecast (abas Forecast e
// Indiretas) e são refeitos a cada edição do forecast. A folha não tem nada editável.
const OP_W = 900;                                       // largura da folha no PDF (no celular ela se ajusta à tela)
const OP_RELEVANTE = 0.03;                              // variação a partir da qual o desvio ganha cor
const OP_MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
let opGraficos = [];
const opAtiva = () => { const v = document.getElementById('view-onepage'); return !!v && v.classList.contains('ativo'); };
const opEditor = () => document.getElementById('opEditor');
// "R$ 119.432" · "R$ (3.240)" · "22,64" · "-27,0%" → número (null quando vazio ou "-")
function opNum(t) {
    t = String(t == null ? '' : t).trim();
    if (!t || /^[-–—]$/.test(t)) return null;
    const n = parseFloat(t.replace(/[^\d,]/g, '').replace(',', '.'));
    return isNaN(n) ? null : (/[(\-−]/.test(t) ? -n : n);
}
const opChaveMes = (m) => { const x = /^(\d{2})\/(\d{4})$/.exec(m || ''); return x ? +x[2] * 12 + (+x[1] - 1) : null; };
const opMesDeChave = (k) => String(k % 12 + 1).padStart(2, '0') + '/' + Math.floor(k / 12);
const opMesCurto = (m) => { const k = opChaveMes(m); return k == null ? m : OP_MESES[k % 12] + '/' + String(Math.floor(k / 12)).slice(2); };
function opMoeda(v, dec) {
    if (v == null || isNaN(v)) return '–';
    const a = Math.abs(v), s = v < 0 ? '-' : '';
    if (a >= 1e6) return `${s}R$ ${fmtBR(a / 1e6, dec == null ? 2 : dec)} mi`;
    if (a >= 1e3) return `${s}R$ ${fmtBR(a / 1e3, dec == null ? 1 : dec)} mil`;
    return `${s}R$ ${fmtBR(a, 0)}`;
}
const opPct = (v, sinal) => (v == null || !isFinite(v) ? '–' : (sinal && v > 0 ? '+' : '') + fmtBR(v * 100, 1) + '%');
const opVar = (a, b) => (a == null || b == null || !b ? null : (a - b) / Math.abs(b));
function opSeta(v, rot) {                       // ▲ 3,5% vs Ago/26 — cor só quando o desvio é relevante
    if (v == null || !isFinite(v)) return `<span class="op-var">– ${garEsc(rot)}</span>`;
    const cls = Math.abs(v) < OP_RELEVANTE ? '' : v > 0 ? ' op-pos' : ' op-neg';
    return `<span class="op-var${cls}">${v > 0 ? '▲' : v < 0 ? '▼' : '■'} ${opPct(Math.abs(v))} ${garEsc(rot)}</span>`;
}

// Uma DRE (superintendência + mês) em números: realizado (r) e orçado (o) das linhas usadas no One page
const OP_LINHAS = [['bruto', /^FATURAMENTO BRUTO/], ['diretas', /^DIRETAS TOTAIS/], ['dAgua', /^DIRETAS AGUA/], ['dEsg', /^DIRETAS ESGOTO/],
    ['iEsg', /^FAT\.? DE ESGOTO\s*-\s*INDIRETO/], ['iAgua', /^FAT\.? DE AGUA\s*-\s*INDIRETO/],
    ['eco', /^ECONOMIAS DE AGUA/], ['vol', /^VOLUME DE AGUA\s*-\s*FATURADO/]];
function opRefOrcado() {
    const sel = (ESTADO.ref || '').replace(/^cmp:/, '').split('|').filter(Boolean);
    if (sel.length) return sel[0];
    const th = document.querySelector('#view-dre th[data-tipo="orc"]');
    return th ? th.dataset.src : null;
}
function opDre(sup, mes, ref) {
    const t = document.querySelector(`#view-dre .sup-bloco[data-sup="${sup}"][data-mes="${mes}"] table.tabela-dre`);
    if (!t) return null;
    const d = {};
    t.querySelectorAll('tbody tr').forEach((tr) => {
        const rot = tr.querySelector('td.dre-rotulo'); if (!rot) return;
        const n = planoNorm(rot.textContent).replace(/\s+/g, ' ');
        const l = OP_LINHAS.find(([, re]) => re.test(n)); if (!l || d[l[0]]) return;
        const orc = ref ? tr.querySelector(`td[data-tipo="orc"][data-src="${ref}"]`) : null;
        d[l[0]] = { r: opNum((tr.querySelector('td.col-real') || {}).textContent), o: orc ? opNum(orc.textContent) : null };
    });
    if (!d.bruto) return null;
    const soma = (a, b, k) => (d[a] && d[a][k] != null) || (d[b] && d[b][k] != null) ? ((d[a] || {})[k] || 0) + ((d[b] || {})[k] || 0) : null;
    const div = (a, b) => (a == null || !b ? null : a / b);
    d.ind = { r: soma('iAgua', 'iEsg', 'r'), o: soma('iAgua', 'iEsg', 'o') };
    d.agua = { r: soma('dAgua', 'iAgua', 'r'), o: soma('dAgua', 'iAgua', 'o') };
    d.esg = { r: soma('dEsg', 'iEsg', 'r'), o: soma('dEsg', 'iEsg', 'o') };
    const dir = d.diretas || {}, vol = d.vol || {}, eco = d.eco || {};
    d.tarifa = { r: div(dir.r, vol.r), o: div(dir.o, vol.o) };
    d.ticket = { r: div(dir.r, eco.r), o: div(dir.o, eco.o) };
    return d;
}
// Resumo (grupos marcados, só o mês vigente): somas das linhas visíveis da tabela consolidada por grupo
function opResumo() {
    const linhas = Array.from(document.querySelectorAll('#tabela-dados-resumo tbody tr[data-grupo]')).filter((tr) => tr.style.display !== 'none');
    if (!linhas.length) return null;
    const s = (campo) => linhas.reduce((t, tr) => t + (parseFloat(tr.dataset[campo]) || 0), 0);
    const par = (c) => ({ r: s(c + 'Atual'), a: s(c + 'Anterior') });
    const r = { fat: par('fat'), agua: par('fatagua'), esg: par('fatesgoto'), eco: par('eco'), vol: par('volfat'), acima: par('acima') };
    r.tarifa = { r: r.vol.r ? r.fat.r / r.vol.r : null, a: r.vol.a ? r.fat.a / r.vol.a : null };
    r.ticket = { r: r.eco.r ? r.fat.r / r.eco.r : null, a: r.eco.a ? r.fat.a / r.eco.a : null };
    r.temAcima = linhas.some((tr) => tr.dataset.acimaAtual != null);
    return r;
}
// Faturamento bruto previsto (Realizado + Forecast) do mês vigente, quando o Forecast tem valor
function opProjecao(sup) {
    const tr = document.querySelector(`#view-forecast .prev-bloco[data-sup="${sup}"] tr[data-k="bruto"]`);
    return tr ? opNum((tr.querySelector('.p-fech') || {}).textContent) : null;
}

function opDados() {
    const sup = ESTADO.sup, ed = opEditor();
    const fontes = Array.from(new Set(Array.from(document.querySelectorAll('#view-dre th[data-tipo="orc"]')).map((th) => th.dataset.src)));
    const mes = ESTADO.mes || (ed ? ed.dataset.ref : ''), ref = fontes.find((f) => /SUP/i.test(f)) || opRefOrcado(), k = opChaveMes(mes);
    const meses = Array.from(new Set(Array.from(document.querySelectorAll(`#view-dre .sup-bloco[data-sup="${sup}"]`)).map((b) => b.dataset.mes)))
        .filter((m) => opChaveMes(m) != null && opChaveMes(m) <= k).sort((a, b) => opChaveMes(a) - opChaveMes(b)).slice(-12);
    const serie = meses.map((m) => ({ mes: m, d: opDre(sup, m, ref) })).filter((x) => x.d);
    const atual = opDre(sup, mes, ref), ant = k != null ? opDre(sup, opMesDeChave(k - 1), ref) : null;
    const anoAnt = k != null ? opDre(sup, opMesDeChave(k - 12), ref) : null;
    const vigente = !!ed && mes === ed.dataset.ref;
    return { sup, mes, ref, serie, atual, ant, anoAnt, vigente, resumo: vigente ? opResumo() : null,
             projecao: vigente ? opProjecao(sup) : null, rotAnt: k != null ? opMesCurto(opMesDeChave(k - 1)) : 'mês anterior' };
}

// ---- Destaque: realizado do mês contra o orçado e a tendência de fechamento ----
const opBarra = (rot, dir, frac, cls) => `<div class="op-barra-lin"><span>${rot}</span><span>${dir}</span></div>`
    + `<div class="op-barra${cls ? ' ' + cls : ''}"><i style="width:${Math.max(0, Math.min(1, frac || 0)) * 100}%"></i></div>`;
function opBlocoDestaque(D) {
    const A = D.atual, P = D.ant, ed = opEditor();
    if (!A) return '<p class="op-vazio">Sem DRE para o mês e a superintendência escolhidos.</p>';
    const corte = D.ultimo ? D.ultimo.data : ed ? ed.dataset.corte.slice(0, 5) : '';
    const rot = D.vigente ? `Realizado até ${corte}` + (D.ultimo ? ` · último grupo lido: ${D.ultimo.grupo}` : '') : `Realizado em ${opMesCurto(D.mes)}`;
    const dv = opVar(A.bruto.r, A.bruto.o);
    const cls = dv == null || Math.abs(dv) < OP_RELEVANTE ? '' : dv > 0 ? ' op-pos' : ' op-neg';
    const ant = P ? `${garEsc(opMesCurto(opMesDeChave(opChaveMes(D.mes) - 1)))}: ${opMoeda(P.bruto.r, 2)}`
        + (P.bruto.o ? ` (${opPct(opVar(P.bruto.r, P.bruto.o), true)} vs ${garEsc(D.ref)})` : '') : '';
    let h = `<div class="op-hero"><div class="op-hero-esq"><span class="op-rot">${garEsc(rot)}</span><b class="op-hero-val">${opMoeda(A.bruto.r, 2)}</b></div>`
        + `<div class="op-hero-dir"><b class="op-hero-pct${cls}">${dv == null ? '–' : (dv > 0 ? '▲ ' : dv < 0 ? '▼ ' : '') + opPct(Math.abs(dv))}</b>`
        + `<span>${A.bruto.o != null ? `vs ${garEsc(D.ref)} no mês: ${opMoeda(A.bruto.r - A.bruto.o, 2)} (orçado ${opMoeda(A.bruto.o, 2)})` : 'mês sem orçado'}</span></div></div>`;
    if (A.bruto.o) h += opBarra(`Realizado × orçado do mês (${garEsc(D.ref)})`, `${opMoeda(A.bruto.r, 2)} de ${opMoeda(A.bruto.o, 2)} · ${opPct(A.bruto.r / A.bruto.o)}`, A.bruto.r / A.bruto.o);
    if (D.projecao != null && A.bruto.o) h += opBarra('Tendência de fechamento (realizado + forecast)', `${opMoeda(D.projecao, 2)} de ${opMoeda(A.bruto.o, 2)} · ${opPct(D.projecao / A.bruto.o)}`, D.projecao / A.bruto.o, 'op-barra-clara');
    return { html: h, ant };
}
// Quatro quadros: cada orçado do mês (realizado contra ele) e a tendência de fechamento
function opBlocoCards(D) {
    const A = D.atual; if (!A) return '';
    const base = D.projecao != null ? D.projecao : A.bruto.r;
    // RFs em ordem cronológica (ex.: RF3T25, RF1T26, RF2T26 — os 3 mais recentes), depois a tendência
    const chaveRf = (r) => { const m = /RF\s*0?(\d)\s*T\s*(\d{2})/i.exec(r); return m ? +m[2] * 10 + +m[1] : null; };
    const rfs = D.refs.filter((r) => chaveRf(r) != null).sort((a, b) => chaveRf(a) - chaveRf(b)).slice(-3);
    const refsCards = rfs.concat(D.refs.filter((r) => chaveRf(r) == null)).slice(0, 3);
    const quadros = refsCards.map((ref) => {
        const d = ref === D.ref ? A : opDre(D.sup, D.mes, ref), o = d && d.bruto.o;
        return `<div class="op-card"><span class="op-rot">${garEsc(ref)} — ${garEsc(opMesCurto(D.mes))}</span><b>${opMoeda(o, 2)}</b>`
            + (o ? opSeta(opVar(A.bruto.r, o), 'realizado vs orçado') : '<span class="op-var">sem orçado</span>') + '</div>';
    });
    if (D.projecao != null) quadros.push(`<div class="op-card op-card-tend"><span class="op-rot">Tendência — ${garEsc(opMesCurto(D.mes))}</span><b>${opMoeda(D.projecao, 2)}</b>`
        + (A.bruto.o ? opSeta(opVar(D.projecao, A.bruto.o), 'vs ' + D.ref) : '') + '</div>');
    else if (D.ant) quadros.push(`<div class="op-card op-card-tend"><span class="op-rot">Mês anterior — ${garEsc(D.rotAnt)}</span><b>${opMoeda(D.ant.bruto.r, 2)}</b>`
        + opSeta(opVar(A.bruto.r, D.ant.bruto.r), 'realizado vs ' + D.rotAnt) + '</div>');
    void base;
    return `<div class="op-cards">${quadros.join('')}</div>`;
}

// ---- Faturamento aberto: números da aba Forecast (mês vigente), já com as edições do forecast ----
// {chave: {r: realizado, o: orçado (D.ref), f: forecast, t: realizado + forecast}}. O forecast é um só (editar na aba
// Forecast ou na Indiretas muda os dois); mês fechado ou sem a aba Forecast: tabela da aba Indiretas, sem forecast.
function opLinhasPrev(D) {
    const fc = D.vigente ? document.querySelector(`#view-forecast .prev-bloco[data-sup="${D.sup}"] table.tabela-previsao`) : null;
    const t = fc || document.querySelector(`#view-indiretas .sup-bloco[data-sup="${D.sup}"][data-mes="${D.mes}"] table.tabela-previsao`);
    const comFc = D.vigente && !!t;
    const L = {};
    if (t) t.querySelectorAll('tbody tr[data-k]').forEach((tr) => {
        const k = tr.dataset.k; if (L[k] || /^ev_/.test(k)) return;
        const txt = (sel) => (tr.querySelector(sel) || {}).textContent;
        const orc = tr.querySelector(`td[data-tipo="orc"][data-src="${D.ref}"]`);
        L[k] = { r: opNum(txt('.p-real')), o: orc ? opNum(orc.textContent) : null, f: comFc ? opNum(txt('.p-prev')) : null,
                 t: comFc ? opNum(txt('.p-fech')) : null };
    });
    if (fc || (!L.tot && (L.iA || L.iE))) {             // aba Forecast: total indiretas = água + esgoto indireto dela
        const s = (c) => [L.iA, L.iE].some((x) => x && x[c] != null) ? [L.iA, L.iE].reduce((t, x) => t + ((x && x[c]) || 0), 0) : null;
        L.tot = { r: s('r'), o: s('o'), f: s('f'), t: s('t') };
    }
    return L;
}
const OP_ABERTO_FAT = [['dA', 'Diretas água'], ['dE', 'Diretas esgoto'], ['tot', 'Indiretas (água + esgoto)']];
const OP_ABERTO_IND = [['ri_CORTE', 'Cortes / recorte'], ['ri_RELIGAÇÃO', 'Religações'], ['ri_LNA', 'Ligações de água'],
    ['ri_SANÇÃO', 'Fiscalização'], ['ri_OUTROS', 'Demanda Cliente'], ['iA', 'Indiretas água', 'op-sub'], ['iE', 'Esgoto indireto (LNE)', 'op-sub']];
// tabela: realizado, forecast, tendência (realizado + forecast) e orçado; no celular ficam realizado, tendência e o desvio
function opTabAberta(D, L, linhas, total, rotTotal) {
    const comFc = D.vigente && Object.values(L).some((x) => x.t != null);
    const v = (x) => opMoeda(x, 2);
    const cols = (x) => {
        const base = comFc && x.t != null ? x.t : x.r;
        return `<td class="num op-forte">${v(x.r)}</td>`
            + (comFc ? `<td class="num op-col-val op-apagado">${v(x.f)}</td><td class="num">${v(x.t)}</td>` : '')
            + `<td class="num op-col-val op-apagado">${x.o != null ? v(x.o) : '–'}</td><td class="num">${x.o ? opSeta(opVar(base, x.o), '') : '–'}</td>`;
    };
    const corpo = linhas.filter(([k]) => L[k]).map(([k, rot, cls]) => `<tr${cls ? ` class="${cls}"` : ''}><td>${garEsc(rot)}</td>${cols(L[k])}</tr>`).join('');
    if (!corpo) return '<p class="op-vazio">Sem dados para o mês e a superintendência escolhidos.</p>';
    return `<table class="op-tab op-tab-aberta"><thead><tr><th></th><th class="num">Realizado</th>`
        + (comFc ? '<th class="num op-col-val">Forecast</th><th class="num">Tendência</th>' : '')
        + `<th class="num op-col-val">${garEsc('Orçado ' + (D.ref || ''))}</th><th class="num">${comFc ? 'Tendência' : 'Realizado'} × orçado</th></tr></thead>`
        + `<tbody>${corpo}</tbody>` + (total && L[total] ? `<tfoot><tr class="op-tot"><td>${garEsc(rotTotal)}</td>${cols(L[total])}</tr></tfoot>` : '') + '</table>';
}
// Mês fechado ou sem a tabela de forecast: as linhas da composição saem da DRE do mês
function opAbertoFat(D, L) {
    if (L.dA && L.dE && L.bruto) return L;
    const A = D.atual; if (!A) return L;
    const x = (o) => ({ r: o ? o.r : null, o: o ? o.o : null, f: null, t: null });
    return Object.assign({ dA: x(A.dAgua), dE: x(A.dEsg), bruto: x(A.bruto) }, L, L.tot ? {} : { tot: x(A.ind) });
}

// ---- Acompanhamento por semana: grupos lidos em cada semana do mês, contra o orçado SUP e o mês anterior ----
// Semana = semana do calendário (domingo a sábado) da primeira data de leitura do grupo no cronograma do mês vigente.
let opSemanasAbertas = null;                    // semanas abertas na tela (null = abre só a última com grupos)
function opGrupos(D) {
    const blocos = Array.from(document.querySelectorAll('#view-tabelas .orc-ciclo-bloco'));
    const bloco = blocos.find((b) => b.dataset.orcCiclo === D.ref) || blocos.find((b) => /SUP/i.test(b.dataset.orcCiclo)) || null;
    const mapa = new Map();
    const pega = (g) => { const k = normGrupo(g); if (!mapa.has(k)) mapa.set(k, { grupo: g, r: 0, a: 0, o: null, sit: '' }); return mapa.get(k); };
    ['tabela-agua', 'tabela-esgoto'].map((id) => document.getElementById(id)).filter(Boolean).forEach((t) => t.querySelectorAll('tbody tr[data-grupo]').forEach((tr) => {
        if (tr.style.display === 'none' || !tr.dataset.grupo) return;
        const g = pega(tr.dataset.grupo);
        // grupo ainda não lido (linha-pendente): o mês anterior aparece na tabela das Diretas, mas aqui segue sem valores
        if (!tr.classList.contains('linha-pendente')) { g.r += parseFloat(tr.dataset.fatAtual) || 0; g.a += parseFloat(tr.dataset.fatAnterior) || 0; }
        const s = tr.querySelector('.sit-grupo'); if (s && !g.sit) g.sit = s.textContent.trim();
    }));
    if (bloco) bloco.querySelectorAll('table.tabela-comparativo tbody tr[data-grupo]').forEach((tr) => {
        const g = mapa.get(normGrupo(tr.dataset.grupo)); if (!g) return;      // só os grupos marcados
        g.o = (g.o || 0) + (parseFloat(tr.dataset.fatAnterior) || 0);
    });
    let datas = {}; try { datas = JSON.parse((document.getElementById('opDatasLeitura') || {}).textContent || '{}') || {}; } catch (e) { datas = {}; }
    const semanaDe = (iso) => {                 // {n, ini, fim} da semana (domingo a sábado) dentro do mês
        const d = new Date(iso + 'T12:00:00'), p = new Date(d.getFullYear(), d.getMonth(), 1, 12);
        const desl = p.getDay();                // semana de domingo a sábado: dias do dia 1 até o domingo anterior
        const n = Math.floor((d.getDate() + desl - 1) / 7) + 1;
        const ult = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
        const ini = Math.max(1, (n - 1) * 7 - desl + 1), fim = Math.min(ult, n * 7 - desl);
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        return { n, rot: `${String(ini).padStart(2, '0')} a ${String(fim).padStart(2, '0')}/${mm}` };
    };
    const semanas = new Map();
    Array.from(mapa.values()).forEach((g) => {
        const iso = datas[normGrupo(g.grupo)];
        const s = iso ? semanaDe(iso) : { n: 99, rot: 'sem data no cronograma' };
        g.iso = iso || ''; g.data = iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : '';
        if (!semanas.has(s.n)) semanas.set(s.n, { n: s.n, rot: s.rot, grupos: [] });
        semanas.get(s.n).grupos.push(g);
    });
    const lista = Array.from(semanas.values()).sort((a, b) => a.n - b.n);
    lista.forEach((s) => {
        s.grupos.sort((x, y) => (x.data || '99').localeCompare(y.data || '99') || x.grupo.localeCompare(y.grupo, 'pt-BR', { numeric: true }));
        s.r = s.grupos.reduce((t, g) => t + g.r, 0); s.a = s.grupos.reduce((t, g) => t + g.a, 0);
        s.o = s.grupos.some((g) => g.o != null) ? s.grupos.reduce((t, g) => t + (g.o || 0), 0) : null;
    });
    return { fonte: bloco ? bloco.dataset.orcCiclo : '', semanas: lista, grupos: lista.flatMap((s) => s.grupos) };
}
function opBlocoGrupos(D, G) {
    if (!G.grupos.length) return '<p class="op-vazio">Nenhum grupo marcado.</p>';
    // ao abrir: as duas últimas semanas já vêm abertas (o clique na semana abre/fecha as outras)
    if (opSemanasAbertas === null) opSemanasAbertas = new Set(G.semanas.filter((s) => s.n !== 99).slice(-2).map((s) => s.n));
    const v = (x) => opMoeda(x, 2);
    const cols = (o) => `<td class="num op-forte">${v(o.r)}</td>`
        + `<td class="num op-col-val op-apagado">${o.o != null ? v(o.o) : '–'}</td><td class="num">${o.o != null ? opSeta(opVar(o.r, o.o), '') : '–'}</td>`
        + `<td class="num op-col-val op-apagado">${v(o.a)}</td><td class="num">${opSeta(opVar(o.r, o.a), '')}</td>`;
    const corpo = G.semanas.map((s) => {
        const aberta = opSemanasAbertas.has(s.n);
        const nome = s.n === 99 ? 'Sem semana' : `Semana ${s.n}`;
        return `<tr class="op-sem${aberta ? ' op-aberta' : ''}" data-semana="${s.n}" title="Clique para ${aberta ? 'fechar' : 'abrir'} os grupos desta semana">`
            + `<td><span class="op-seta-sem">${aberta ? '▾' : '▸'}</span> ${nome} <small>${garEsc(s.rot)} · ${s.grupos.length} grupo(s)</small></td>${cols(s)}</tr>`
            + (aberta ? s.grupos.map((g) => `<tr class="op-grp"><td>Grupo ${garEsc(g.grupo)} <small>${g.data ? 'leitura ' + garEsc(g.data) : ''}${g.sit ? ' · ' + garEsc(g.sit) : ''}</small></td>${cols(g)}</tr>`).join('') : '');
    }).join('');
    const tot = { r: G.grupos.reduce((t, g) => t + g.r, 0), a: G.grupos.reduce((t, g) => t + g.a, 0),
                  o: G.grupos.some((g) => g.o != null) ? G.grupos.reduce((t, g) => t + (g.o || 0), 0) : null };
    return `<table class="op-tab op-tab-grupos"><thead><tr><th>Semana / grupo</th><th class="num">Realizado</th>`
        + `<th class="num op-col-val">${garEsc(G.fonte ? 'Orçado ' + G.fonte : 'Orçado')}</th><th class="num">Δ orçado</th>`
        + `<th class="num op-col-val">${garEsc(D.rotAnt)}</th><th class="num">Δ ${garEsc(D.rotAnt)}</th></tr></thead>`
        + `<tbody>${corpo}</tbody><tfoot><tr class="op-tot"><td>Total (diretas)</td>${cols(tot)}</tr></tfoot></table>`;
}
function opGraficoGrupos(D, G, alvo) {
    if (!G.grupos.length || typeof Chart === 'undefined') return;
    const area = document.createElement('div'); area.className = 'op-grafico'; const cv = document.createElement('canvas'); area.appendChild(cv); alvo.appendChild(area);
    const gs = G.grupos, temOrc = gs.some((g) => g.o != null);
    const base = (g) => (temOrc ? g.o : g.a), rotBase = temOrc ? 'Orçado ' + G.fonte : D.rotAnt;
    const mil = (v) => fmtBR(v / 1e3, Math.abs(v) >= 1e5 ? 0 : 1);
    opGraficos.push(new Chart(cv, {
        data: { labels: gs.map((g) => g.grupo), datasets: [
            { type: 'line', label: 'Realizado', data: gs.map((g) => g.r), borderColor: '#1A2740', backgroundColor: '#1A2740', borderWidth: 2.5, pointRadius: 3.5, tension: 0.15, order: 0 },
            { type: 'bar', label: rotBase, data: gs.map(base), backgroundColor: '#C9D6E3', borderRadius: 2, maxBarThickness: 46, order: 1 }] },
        options: { animation: false, responsive: true, maintainAspectRatio: false, devicePixelRatio: 2,
            layout: { padding: { top: 34 } },
            plugins: { legend: { position: 'bottom', labels: { boxWidth: 18, boxHeight: 6, font: { size: 11 }, sort: (x, y) => y.datasetIndex - x.datasetIndex } }, tooltip: { enabled: false } },   // legenda: orçado antes do realizado
            scales: { x: { grid: { display: false }, ticks: { font: { size: 10 } } }, y: { display: false, beginAtZero: true } } },
        plugins: [{ id: 'opRotulos', afterDatasetsDraw(c) {
            const g = c.ctx, linha = c.getDatasetMeta(0).data, barras = c.getDatasetMeta(1).data, topo = c.chartArea.top - 26;
            g.save(); g.textAlign = 'center';
            gs.forEach((x, i) => {
                const b = base(x), d = x.r - (b || 0);
                if (b) {
                    g.font = "600 9.5px 'IBM Plex Sans', 'Segoe UI', Arial, sans-serif"; g.textBaseline = 'top';
                    g.fillStyle = Math.abs(opVar(x.r, b) || 0) < OP_RELEVANTE ? '#64748b' : d > 0 ? '#1f8a70' : '#C2560C';
                    g.fillText((d > 0 ? '+' : '') + mil(d), linha[i].x, topo);
                }
                g.fillStyle = '#1A2740'; g.font = "600 11px 'IBM Plex Sans', 'Segoe UI', Arial, sans-serif"; g.textBaseline = 'bottom';
                g.fillText(mil(x.r), linha[i].x, linha[i].y - 6);
                if (b && barras[i]) { g.fillStyle = '#475569'; g.font = "400 9px 'IBM Plex Sans', 'Segoe UI', Arial, sans-serif"; g.fillText(mil(b), barras[i].x, c.chartArea.bottom - 3); }
            });
            g.restore(); } }],
    }));
    const p = document.createElement('p'); p.className = 'op-nota';
    p.textContent = `Diretas (água + esgoto) por grupo, na ordem da leitura. Valores em R$ mil; no alto, a diferença realizado − ${temOrc ? 'orçado' : 'mês anterior'}.`;
    alvo.appendChild(p);
}

// ---- KPIs do mês contra o anterior: os mesmos quadros do Resumo (seguem os grupos marcados) ----
function opBlocoVolumes(D) {
    const cards = Array.from(document.querySelectorAll('#view-resumo .kpis-grid .kpi-card'));
    if (!cards.length) return '<p class="op-vazio">Sem indicadores.</p>';
    return '<div class="op-vols">' + cards.map((c) => {
        const tit = (c.querySelector('h3') || {}).textContent || '', val = (c.querySelector('.kpi-valor') || {}).textContent || '–';
        const dEl = c.querySelector('.kpi-delta'), dTxt = dEl ? dEl.textContent.replace(/vs mês anterior/i, 'vs ' + D.rotAnt) : '';
        const m = /([▲▼])\s*(-?[\d.,]+)%/.exec(dTxt), pct = m ? parseFloat(m[2].replace(',', '.')) / 100 * (m[1] === '▼' ? -1 : 1) : null;
        return `<div class="op-vol"><span class="op-rot">${garEsc(tit)}</span><b>${garEsc(val)}</b>${pct != null ? opSeta(pct, 'vs ' + D.rotAnt) : `<small>${garEsc(dTxt)}</small>`}</div>`;
    }).join('') + '</div>';
}

// ---- Top 5: maiores quedas e aumentos de faturamento (água) entre os clientes do Top 100 ----
// chave pessoal (navegador): só matrículas liberadas = fora de "em análise" (Situação Conta EM ANALISE ou lançamento RETIDA, garEmAnalise)
let opSoLiberadas = false;
try { opSoLiberadas = localStorage.getItem('faturamento_op_top_liberadas') === '1'; } catch (e) { opSoLiberadas = false; }
const opLig = (v) => String(v == null ? '' : v).trim().replace(/\.0+$/, '');
function opTop5(D, tipo) {
    const chave = `${tipo}-agua`, d = lerJson('top100-dados');
    const tirar5 = (itens) => itens.sort((a, b) => b.v - a.v).slice(0, 5);
    const pctFat = (at, ant) => (ant > 0 && at != null && isFinite(at) ? at / ant - 1 : null);   // faturamento do mês contra o anterior
    if (d && d[chave]) {
        // as mesmas linhas da tabela Top 100 da aba Análise (SUP e grupos marcados); com a chave, as em análise saem antes do corte de 100
        const cols = d[chave].columns, ix = (n) => cols.indexOf(n), iSup = ix('Superintendência'), iG = ix('Grupo'), iL = ix('N. Ligação'),
            iN = ix('Nome_Cliente'), iV = ix((tipo === 'aumento' ? 'Aumento' : 'Queda') + '_Valor_R$'), grupos = gruposFiltro();
        const iVals = cols.map((c, i) => (/^Valor R\$ /.test(c) ? i : -1)).filter((i) => i >= 0), [iAt, iAnt] = iVals;   // atual, anterior
        const liberada = (l) => !opSoLiberadas || !garEmAnalise(GAR.porLig.get(opLig(l[iL])));
        const linhas = d[chave].data.filter((l) => (D.sup === 'TODAS' || iSup < 0 || l[iSup] === D.sup) && (!grupos || grupos.has(normGrupo(l[iG]))) && liberada(l))
            .slice(0, 100);
        const iCat = ix('Categoria'), iCons = cols.map((c, i) => (/^Consumo \d/.test(c) ? i : -1)).filter((i) => i >= 0),
            iSit = cols.findIndex((c) => /^Situação Lançamento/.test(c));
        return tirar5(linhas.map((l) => ({ nome: String(l[iN] == null ? '' : l[iN]).trim(), grupo: iG >= 0 ? normGrupo(l[iG]) : '', v: Math.abs(+l[iV] || 0),
            pct: iAnt === undefined ? null : pctFat(+l[iAt], +l[iAnt]), lig: iL >= 0 ? opLig(l[iL]) : '',
            cat: iCat >= 0 ? l[iCat] : '', lanc: iSit >= 0 ? l[iSit] : '',
            vAt: iAt === undefined ? null : +l[iAt], vAnt: iAnt === undefined ? null : +l[iAnt],
            cAt: iCons.length ? +l[iCons[0]] : null, cAnt: iCons.length > 1 ? +l[iCons[1]] : null })));
    }
    const t = document.querySelector(`#view-analise .sup-top-bloco[data-sup="${D.sup}"] table[data-top="${chave}"]`)
        || document.querySelector(`.sup-top-bloco[data-sup="${D.sup}"] table[data-top="${chave}"]`)
        || document.querySelector(`table[data-top="${chave}"]`);
    if (!t) return [];
    const cab = Array.from(t.tHead.rows[0].cells).map((c) => planoNorm(c.textContent));
    const iNome = cab.findIndex((c) => /NOME/.test(c)), iGrupo = cab.findIndex((c) => /^GRUPO/.test(c)), iVal = cab.length - 1,
        iLig = cab.findIndex((c) => /LIGA/.test(c));
    const iVals = cab.map((c, i) => (/^VALOR R\$ /.test(c) ? i : -1)).filter((i) => i >= 0), [iAt, iAnt] = iVals;
    return tirar5(Array.from(t.tBodies[0].rows).filter((tr) => tr.style.display !== 'none' && tr.cells.length === cab.length)
        .filter((tr) => !opSoLiberadas || iLig < 0 || !garEmAnalise(GAR.porLig.get(opLig(tr.cells[iLig].textContent))))
        .map((tr) => ({ nome: tr.cells[iNome].textContent.trim(), grupo: iGrupo >= 0 ? tr.cells[iGrupo].textContent.trim() : '', v: Math.abs(opNum(tr.cells[iVal].textContent) || 0),
            pct: iAnt === undefined ? null : pctFat(opNum(tr.cells[iAt].textContent), opNum(tr.cells[iAnt].textContent)),
            lig: iLig >= 0 ? opLig(tr.cells[iLig].textContent) : '',
            vAt: iAt === undefined ? null : opNum(tr.cells[iAt].textContent), vAnt: iAnt === undefined ? null : opNum(tr.cells[iAnt].textContent) })));
}
// % do faturamento do cliente contra o mês anterior, ao lado do valor (sem faturamento no mês anterior: "novo")
function opTopPct(p) {
    if (p == null) return '<span class="op-top-pct op-top-novo" title="Sem faturamento no mês anterior">novo</span>';
    const t = (p > 0 ? '+' : '') + (p * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
    return `<span class="op-top-pct ${p < 0 ? 'neg' : 'pos'}" title="Faturamento do cliente contra o mês anterior">${t}</span>`;
}
// Clique no nome do cliente: ficha da matrícula logo abaixo da linha (só na tela; o PDF sai sem ela)
const opTopAbertos = new Set();
function opTopFicha(x) {
    const g = (x.lig && GAR.porLig && GAR.porLig.get(x.lig)) || {};
    const num = (v, dec) => (v == null || !isFinite(v) ? '–' : fmtBR(v, dec));
    const eco = [['res', 'Res.'], ['com', 'Com.'], ['ind', 'Ind.'], ['pub', 'Púb.']].filter(([k]) => +g[k] > 0).map(([k, r]) => `${r} ${fmtBR(+g[k])}`).join(' · ');
    const sit = g.lig ? garRotSit(g) : '';
    const it = (rot, val) => (val == null || val === '' ? '' : `<div><span>${rot}</span><b>${val}</b></div>`);
    return `<div class="op-top-ficha op-so-tela">`
        + it('Matrícula', garEsc(x.lig || '–'))
        + it('Categoria', garEsc(x.cat || g.cat || ''))
        + it('Localidade', garEsc(g.loc || ''))
        + it('Grupo / rota', garEsc([x.grupo || g.grupo, g.rota].filter((v) => v != null && v !== '').join(' / ')))
        + it('Economias', eco)
        + it('Esgoto', g.lig ? (g.esg ? 'Sim' : 'Não') : '')
        + it('Situação da conta', garEsc(sit))
        + it('Lançamento', garEsc(x.lanc || g.lanc || ''))
        + it('Fat. água (mês / ant.)', x.vAt != null || x.vAnt != null ? `${garR(x.vAt)} / ${garR(x.vAnt)}` : '')
        + it('Consumo (mês / ant.)', x.cAt != null || x.cAnt != null ? `${num(x.cAt, 0)} / ${num(x.cAnt, 0)} m³` : '')
        + it('Média faturada', g.mVal != null ? garR(g.mVal) : '')
        + '</div>';
}
function opBlocoTop(D) {
    // o nome comprido quebra linha; o grupo e o valor ficam sempre inteiros, em colunas fixas
    const lista = (tit, cls, itens) => `<div class="op-top ${cls}"><div class="op-top-tit">${tit}</div>`
        + (itens.length ? itens.map((x, i) => {
            const chave = `${cls}|${x.lig || x.nome}`, aberto = opTopAbertos.has(chave);
            return `<div class="op-top-lin${aberto ? ' aberto' : ''}"><span class="op-top-nome op-top-abre" role="button" tabindex="0" data-chave="${garEsc(chave)}" aria-expanded="${aberto}"`
            + ` title="${garEsc(x.nome)} — clique para ver a matrícula e outros detalhes">${i + 1}. ${garEsc(x.nome)}</span>`
            + `<span class="op-top-grupo">${x.grupo ? `Grupo ${garEsc(x.grupo)}` : ''}</span><b>${opMoeda(x.v, 2)}</b>${opTopPct(x.pct)}`
            + (aberto ? opTopFicha(x) : '') + '</div>';
        }).join('')
            : `<p class="op-vazio">${opSoLiberadas && !GAR.dados ? 'Carregando as matrículas…' : 'Sem clientes.'}</p>`) + '</div>';
    const m = opMesCurto((opEditor() || { dataset: {} }).dataset.ref || '');
    return `<div class="op-tops">${lista('Maiores aumentos de faturamento — ' + garEsc(m), 'op-top-pos', opTop5(D, 'aumento'))}`
        + `${lista('Maiores quedas de faturamento — ' + garEsc(m), 'op-top-neg', opTop5(D, 'queda'))}</div>`;
}
function opCabTop() {
    const tem = !!document.getElementById('garantia-dados');
    return (opSoLiberadas ? '<small class="op-h-dir">somente matrículas liberadas (fora de "Em análise")</small>' : '')
        + (tem ? `<button type="button" class="btn-just gar-filtro op-so-tela op-top-chave${opSoLiberadas ? ' ativo' : ''}" id="opTopLiberadas" aria-pressed="${opSoLiberadas}"`
            + ` title="Mostra no Top 5 só as matrículas cuja conta do mês não está em análise">Somente liberadas</button>` : '');
}

function opSecao(titulo, extra) {
    const s = document.createElement('section'); s.className = 'op-secao';
    if (titulo) s.innerHTML = `<h3>${titulo}${extra || ''}</h3>`;
    return s;
}
function opDesenhar() {
    const folha = document.getElementById('opFolha'); if (!folha) return;
    if (!opAtiva()) return;
    opGraficos.forEach((g) => { try { g.destroy(); } catch (e) { /* já destruído */ } }); opGraficos = [];
    const D = opDados(), ed = opEditor(), corte = ed ? ed.dataset.corte : '';
    D.refs = Array.from(new Set(Array.from(document.querySelectorAll('#view-dre th[data-tipo="orc"]')).map((th) => th.dataset.src)));
    const nomeSup = D.sup === 'TODAS' ? 'Todas as superintendências' : D.sup;
    // data da folha: leitura do último grupo lido (o de data mais recente no cronograma entre os que já têm faturamento)
    const G = opGrupos(D);
    const lido = G.grupos.filter((g) => g.iso && g.r > 0).sort((a, b) => a.iso.localeCompare(b.iso)).pop();
    D.ultimo = D.vigente && lido ? { grupo: lido.grupo, data: lido.data, dataAno: lido.data + '/' + lido.iso.slice(2, 4), completa: lido.data + '/' + lido.iso.slice(0, 4) } : null;
    folha.innerHTML = '';
    const cab = document.createElement('header'); cab.className = 'op-cab';
    cab.innerHTML = `<span class="op-cab-sub">Águas do Rio · One page</span><h2>${garEsc(nomeSup)}: Acompanhamento do Faturamento — ${garEsc(D.ultimo ? D.ultimo.dataAno : corte.slice(0, 6) + corte.slice(8))}</h2>`;
    folha.appendChild(cab);
    const dest = opBlocoDestaque(D);
    const s1 = opSecao('➤ Faturamento', typeof dest === 'object' && dest.ant ? `<small class="op-h-dir">${dest.ant}</small>` : '');
    s1.insertAdjacentHTML('beforeend', `<div class="op-painel">${typeof dest === 'object' ? dest.html : dest}</div>${opBlocoCards(D)}`);
    folha.appendChild(s1);
    const L = opLinhasPrev(D), dica = D.vigente ? 'tendência = realizado + forecast da aba Forecast' : 'mês fechado';
    const sA = opSecao('Faturamento aberto', `<small class="op-h-dir">${garEsc(opMesCurto(D.mes))} · ${dica}</small>`);
    sA.insertAdjacentHTML('beforeend', opTabAberta(D, opAbertoFat(D, L), OP_ABERTO_FAT, 'bruto', 'Faturamento bruto'));
    folha.appendChild(sA);
    const s2 = opSecao(`Acompanhamento semanal por grupo — realizado × ${G.fonte ? garEsc('orçado ' + G.fonte) : 'orçado'} e ${garEsc(D.rotAnt)}`,
        `<small class="op-h-dir">${garEsc(opMesCurto(ed ? ed.dataset.ref : ''))} · diretas (água + esgoto) · clique na semana para abrir</small>`);
    s2.insertAdjacentHTML('beforeend', opBlocoGrupos(D, G)); folha.appendChild(s2); opGraficoGrupos(D, G, s2);
    const s3 = opSecao(''); s3.classList.add('op-secao-faixa');
    s3.insertAdjacentHTML('beforeend', `<div class="op-faixa">Indicadores do mês — ${garEsc(opMesCurto(ed ? ed.dataset.ref : ''))} vs ${garEsc(D.rotAnt)}</div>${opBlocoVolumes(D)}`);
    folha.appendChild(s3);
    if (opSoLiberadas && !GAR.dados && document.getElementById('garantia-dados')) garCarregar().then(() => { if (opAtiva()) opDesenhar(); });
    const s4 = opSecao('Top 5 clientes', opCabTop()); s4.classList.add('op-secao-top'); s4.insertAdjacentHTML('beforeend', opBlocoTop(D)); folha.appendChild(s4);
    // indiretas sempre depois de tudo das diretas (abertura semanal, indicadores e Top 5)
    const sI = opSecao('Indiretas por classe', `<small class="op-h-dir">${garEsc(opMesCurto(D.mes))} · serviços avulsos faturados</small>`);
    sI.insertAdjacentHTML('beforeend', opTabAberta(D, L, OP_ABERTO_IND, 'tot', 'Total indiretas'));
    folha.appendChild(sI);
    const rod = document.createElement('footer'); rod.className = 'op-rodape';
    rod.innerHTML = `<span>Fonte: painel de faturamento · ${garEsc(nomeSup)} · competência ${garEsc(opMesCurto(D.mes))} · orçado ${garEsc(D.ref || '—')}`
        + (D.ultimo ? ` · último grupo lido: ${garEsc(D.ultimo.grupo)} (leitura ${garEsc(D.ultimo.completa)})` : ` · dados até ${garEsc(corte)} (D-1)`) + ` · gerado em ${new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span><b class="op-marca">Águas do Rio</b>`;
    folha.appendChild(rod);
}
// tendência e forecast acompanham as edições do forecast (aba Forecast ou Indiretas, ou vindas da pasta)
document.addEventListener('forecast-recalculado', () => opDesenhar());
document.addEventListener('click', (e) => {
    const t = e.target;
    if (t.id === 'opPdf') { gerarOnePage(); return; }
    if (t.id === 'opTopLiberadas') {
        opSoLiberadas = !opSoLiberadas;
        try { localStorage.setItem('faturamento_op_top_liberadas', opSoLiberadas ? '1' : '0'); } catch (er) { /* sem armazenamento */ }
        opDesenhar(); return;
    }
    const nome = t.closest && t.closest('#opFolha .op-top-abre');
    if (nome) {
        const k = nome.dataset.chave;
        if (opTopAbertos.has(k)) opTopAbertos.delete(k); else opTopAbertos.add(k);
        opDesenhar(); return;
    }
    const sem = t.closest && t.closest('#opFolha tr.op-sem');
    if (sem) {
        const n = +sem.dataset.semana; if (!opSemanasAbertas) opSemanasAbertas = new Set();
        if (opSemanasAbertas.has(n)) opSemanasAbertas.delete(n); else opSemanasAbertas.add(n);
        opDesenhar();
    }
});

document.addEventListener('keydown', (e) => {
    const nome = (e.key === 'Enter' || e.key === ' ') && e.target.closest && e.target.closest('#opFolha .op-top-abre');
    if (nome) { e.preventDefault(); nome.click(); }
});

// PDF de uma página só (da altura da folha): a folha é copiada (gráfico como imagem, sem botões e dicas de edição) para um documento à
// parte, fotografada (html2canvas) e posta numa página do tamanho de um slide (jsPDF). Sem as bibliotecas, imprime.
async function gerarOnePage(libs) {
    if (opSoLiberadas && document.getElementById('garantia-dados')) await garCarregar();      // o Top 5 precisa da situação das contas
    if (!opAtiva()) mostrarView('onepage'); else opDesenhar();
    const folha = document.getElementById('opFolha');
    const copia = folha.cloneNode(true);
    const origs = folha.querySelectorAll('canvas'), copias = copia.querySelectorAll('canvas');
    origs.forEach((cv, i) => { try { const img = new Image(); img.src = cv.toDataURL('image/png'); img.className = 'op-grafico-img'; copias[i].replaceWith(img); } catch (e) { copias[i].remove(); } });
    copia.querySelectorAll('[contenteditable]').forEach((x) => x.removeAttribute('contenteditable'));
    copia.querySelectorAll('.op-so-tela').forEach((x) => x.remove());
    copia.removeAttribute('id'); copia.style.transform = ''; copia.classList.add('op-pdf');
    const nomeMes = opMesCurto(ESTADO.mes || '');
    const nome = `OnePage_${ESTADO.sup}_${nomeMes}`;
    if (!libs) { try { const p = window.parent; if (p && p !== window && p.libsPdfSite) libs = await p.libsPdfSite(); } catch (e) { libs = null; } }
    const l = await obterLibsPdf(libs);
    const aviso = document.createElement('div');
    aviso.textContent = 'Gerando o PDF do One page…';
    aviso.style.cssText = 'position:fixed; right:16px; bottom:16px; z-index:99999; background:#1A2740; color:#fff; padding:10px 16px; border-radius:8px; font:600 13px sans-serif; box-shadow:0 6px 20px rgba(0,0,0,.25);';
    document.body.appendChild(aviso);
    const fr = document.createElement('iframe');
    fr.setAttribute('aria-hidden', 'true'); fr.title = 'One page';
    fr.style.cssText = `position:fixed; left:0; top:0; width:${OP_W}px; height:800px; border:0; opacity:0; pointer-events:none; z-index:-1;`;
    document.body.appendChild(fr);
    try {
        const estilos = Array.from(document.querySelectorAll('style')).map((s) => s.textContent).join('\n');
        const doc = fr.contentDocument;
        doc.open();
        doc.write('<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><style>' + estilos
            + '\nhtml, body { margin:0; padding:0; background:#FFFFFF; overflow:hidden !important; }</style></head><body>' + copia.outerHTML + '</body></html>');
        doc.close();
        const imgs = Array.from(doc.images);
        await Promise.race([Promise.all([...imgs.map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; }))),
            doc.fonts && doc.fonts.ready ? doc.fonts.ready.catch(() => null) : null]), new Promise((r) => setTimeout(r, 4000))]);
        await Promise.race([injetaLibs(doc, l), new Promise((_, r) => setTimeout(() => r(new Error('bibliotecas do PDF demoraram')), 15000))]);
        const w = fr.contentWindow;
        if (!w.jspdf || !w.html2canvas) throw new Error('bibliotecas do PDF indisponíveis');
        const raiz = doc.body.firstElementChild, alt = Math.ceil(raiz.scrollHeight);
        fr.style.height = alt + 'px'; await new Promise((r) => setTimeout(r, 50));
        const foto = await w.html2canvas(raiz, { scale: 2, backgroundColor: '#FFFFFF', logging: false, imageTimeout: 3000,
            windowWidth: OP_W, windowHeight: alt, width: OP_W, height: alt });
        const PW = 210, PH = PW * alt / OP_W;                          // largura de uma A4; a altura acompanha a folha
        const pdf = new w.jspdf.jsPDF({ orientation: 'portrait', unit: 'mm', format: [PW, PH], compress: true });
        pdf.addImage(foto.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, PW, PH);
        const url = URL.createObjectURL(new Blob([pdf.output('blob')], { type: 'application/pdf' }));
        const a = document.createElement('a');
        a.href = url; a.download = nome.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9_-]+/g, '_') + '.pdf';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (erro) {
        console.warn('PDF do One page indisponível, usando a impressão:', erro);
        const cont = document.createElement('div'); cont.id = 'view-executivo'; cont.appendChild(copia);
        imprimirDocumentoLeve(cont);
    } finally {
        fr.remove(); aviso.remove();
    }
}
document.addEventListener('DOMContentLoaded', () => opDesenhar());

// ===== Prints para a apresentação semanal: imagem (PNG) em alta resolução de um quadro do painel =====
// 'dre' = tabela do Forecast (Realizado + Forecast, sem a coluna Forecast); 'garantia' = quadros do Resumo de Ganhos;
// 'indiretas' = indiretas (R$) e, logo abaixo, o plano de ação do mês (se houver). Segue os filtros da tela.
// A folha é montada à parte numa largura fixa (letra do tamanho da tela) e fotografada em escala 3: colada no slide, fica nítida.
const PRINT_SLIDE = 2.05;      // área livre de um slide 16:9 abaixo do título (largura ÷ altura)
const PRINT_TIPOS = { dre: ['DRE', 1000], garantia: ['Analise_Garantia', 1300], 'garantia-sem-div': ['Analise_Garantia_sem_divergentes', 1300], indiretas: ['Indiretas_Plano', 1300],
    'ind-ritmo': ['Indiretas_Andamento_valores', 1300], 'ind-ritmo-ev': ['Indiretas_Andamento_eventos', 1300] };
function printAviso(texto, ms) {
    let a = document.getElementById('printAviso');
    if (!a) {
        a = document.createElement('div'); a.id = 'printAviso';
        a.style.cssText = 'position:fixed; right:16px; bottom:16px; z-index:99999; background:#1A2740; color:#fff; padding:10px 16px; border-radius:8px; font:600 13px sans-serif; box-shadow:0 6px 20px rgba(0,0,0,.25); max-width:360px;';
        document.body.appendChild(a);
    }
    a.textContent = texto; clearTimeout(a._t);
    if (ms) a._t = setTimeout(() => a.remove(), ms);
}
async function printItens(tipo) {
    const q = (sel) => document.querySelector(sel), sup = ESTADO.sup, mes = ESTADO.mes;
    const limpa = (el, cls) => {
        if (!el) return null;
        const c = el.cloneNode(true);
        c.querySelectorAll('[contenteditable]').forEach((x) => x.removeAttribute('contenteditable'));
        c.querySelectorAll('.btn-prev-linha').forEach((x) => x.remove());
        c.querySelectorAll('.prev-meta-edit').forEach((x) => x.classList.remove('prev-meta-edit', 'com-meta'));
        c.querySelectorAll('[id]').forEach((x) => x.removeAttribute('id')); c.removeAttribute('id');
        c.querySelectorAll('[title]').forEach((x) => x.removeAttribute('title'));
        if (cls) c.classList.add(...cls.split(' '));
        return c;
    };
    if (tipo === 'dre') return [limpa(q(`#view-forecast .prev-bloco[data-sup="${sup}"] table.tabela-previsao`), 'prev-sem-forecast')];
    if (tipo === 'garantia' || tipo === 'garantia-sem-div') {
        await garCarregar(); garGrupos = gruposFiltro(); garDesenharResumo();
        const c = limpa(q('#garResumo'));
        // sem divergentes: tira a linha "Divergentes — não seguiram o solicitado · perda" (o resto do quadro fica igual)
        if (c && tipo === 'garantia-sem-div') c.querySelectorAll('tr[data-fora="div"]').forEach((x) => x.remove());
        // só na tela (não vão para a apresentação): vazamento, vistoria, sem retorno e a coluna "Fora do resultado" do quadro por grupo
        if (c) c.querySelectorAll('tr[data-fora="vaz"], tr[data-fora="vist"], tr[data-fora="vazio"], .gar-col-fora').forEach((x) => x.remove());
        return [c];
    }
    if (tipo === 'ind-ritmo' || tipo === 'ind-ritmo-ev') {
        // andamento do mês: título, resumo do dia útil e só a tabela pedida (valores ou eventos), sem os seletores
        const c = limpa(q(`#view-indiretas .sup-bloco[data-sup="${sup}"][data-mes="${mes}"] .ritmo-card`));
        if (!c) return [null];
        c.querySelectorAll('.ritmo-filtros, .nota-secao').forEach((x) => x.remove());
        c.querySelectorAll(tipo === 'ind-ritmo' ? '.ritmo-ev, .ritmo-sub' : '.ritmo-fin').forEach((x) => x.remove());
        if (tipo === 'ind-ritmo-ev') { const h = c.querySelector('h2'); if (h) h.textContent = h.textContent.replace('Andamento do mês', 'Andamento do mês — eventos faturados'); c.querySelector('.ritmo-sub')?.remove(); }
        c.removeAttribute('data-ritmo');
        return [c];
    }
    const ind = limpa(q(`#view-indiretas .sup-bloco[data-sup="${sup}"][data-mes="${mes}"] table.tabela-previsao`), 'prev-sem-forecast');
    const plano = limpa(q('#plano-card.tem-dados #planoTabela'));
    return [ind, plano];
}
async function gerarPrint(tipo, libs) {
    const [rotulo, W] = PRINT_TIPOS[tipo] || PRINT_TIPOS.dre;
    const itens = (await printItens(tipo)).filter(Boolean);
    if (!itens.length) { printAviso('Nada para fotografar: o quadro não existe para os filtros da tela.', 5000); throw new Error('sem quadro'); }
    if (!libs) { try { const p = window.parent; if (p && p !== window && p.libsPdfSite) libs = await p.libsPdfSite(); } catch (e) { libs = null; } }
    const l = await obterLibsPdf(libs);
    printAviso('Gerando o print…');
    const folha = document.createElement('div'); folha.className = 'print-folha print-' + tipo;
    itens.forEach((el) => { const b = document.createElement('div'); b.className = 'print-bloco'; b.appendChild(el); folha.appendChild(b); });
    const fr = document.createElement('iframe');
    fr.setAttribute('aria-hidden', 'true'); fr.title = 'Print';
    fr.style.cssText = `position:fixed; left:0; top:0; width:${W}px; height:800px; border:0; opacity:0; pointer-events:none; z-index:-1;`;
    document.body.appendChild(fr);
    try {
        const estilos = Array.from(document.querySelectorAll('style')).map((x) => x.textContent).join('\n');
        const doc = fr.contentDocument;
        doc.open();
        doc.write('<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><style>' + estilos
            + '\nhtml, body { margin:0; padding:0; background:#FFFFFF; overflow:hidden !important; }</style></head><body>' + folha.outerHTML + '</body></html>');
        doc.close();
        await Promise.race([doc.fonts && doc.fonts.ready ? doc.fonts.ready.catch(() => null) : null, new Promise((r) => setTimeout(r, 3000))]);
        await Promise.race([injetaLibs(doc, l), new Promise((_, r) => setTimeout(() => r(new Error('bibliotecas demoraram')), 15000))]);
        const w = fr.contentWindow;
        if (!w.html2canvas) throw new Error('html2canvas indisponível');
        const raiz = doc.body.firstElementChild;
        // tabela mais larga que a folha: a folha alarga para caber inteira (com a margem dos dois lados)
        let largura = W;
        raiz.querySelectorAll('table').forEach((t) => { largura = Math.max(largura, Math.ceil(t.scrollWidth) + 34); });
        fr.style.width = largura + 'px'; await new Promise((r) => setTimeout(r, 50));
        if (tipo === 'indiretas') {
            // indiretas + plano vão sozinhos num slide: testa larguras e fica com a que, encaixada na área do slide
            // (PRINT_SLIDE, largura ÷ altura), deixa a letra maior — textos longos do plano quebram menos e a imagem fica baixa e larga
            let melhor = null;
            for (let L = largura; L <= 3400; L += 100) {
                fr.style.width = L + 'px'; await new Promise((r) => requestAnimationFrame(() => r()));
                const H = Math.ceil(raiz.scrollHeight), nota = Math.min(1 / L, 1 / (PRINT_SLIDE * H));
                if (!melhor || nota > melhor.nota) melhor = { L, nota };
            }
            largura = melhor.L; fr.style.width = largura + 'px'; await new Promise((r) => setTimeout(r, 50));
        }
        const alt = Math.ceil(raiz.scrollHeight);
        fr.style.width = largura + 'px'; fr.style.height = alt + 'px'; await new Promise((r) => setTimeout(r, 50));
        const foto = await w.html2canvas(raiz, { scale: Math.min(3, 6600 / largura), backgroundColor: '#FFFFFF', logging: false,
            windowWidth: largura, windowHeight: alt, width: largura, height: alt });
        const blob = await new Promise((ok) => foto.toBlob(ok, 'image/png'));
        const url = URL.createObjectURL(blob), a = document.createElement('a');
        a.href = url; a.download = `Print_${rotulo}_${ESTADO.sup}_${opMesCurto(ESTADO.mes || '')}`.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9_-]+/g, '_') + '.png';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
        printAviso('Print baixado (PNG).', 5000);
        return blob;
    } catch (erro) {
        printAviso('Não foi possível gerar o print: ' + erro.message, 6000);
        throw erro;
    } finally {
        fr.remove();
    }
}

// chave "Somente grupos liberados" do Resumo de Ganhos: preferência de cada pessoa (lembrada neste navegador)
try { GAR.soLiberados = localStorage.getItem('faturamento_gar_so_liberados') === '1'; } catch (e) { GAR.soLiberados = false; }
document.addEventListener('click', (e) => {
    if (e.target.id !== 'garSoLiberados') return;
    GAR.soLiberados = !GAR.soLiberados;
    try { localStorage.setItem('faturamento_gar_so_liberados', GAR.soLiberados ? '1' : '0'); } catch (er) { /* sem armazenamento */ }
    garDesenharResumo();
});

// Análise > Cortadas com consumo: linhas pelos grupos marcados e pela SUP do cabeçalho, totais refeitos
function cortRecalcular() {
    const t = document.getElementById('tabela-cortadas-consumo');
    if (!t) return;
    const marcados = new Set(Array.from(document.querySelectorAll('.chk-grupo:checked')).map(c => c.value));
    const todos = !document.querySelector('.chk-grupo');
    let qtd = 0, med = 0, val = 0, reinc = 0;
    t.querySelectorAll('tbody tr').forEach(tr => {
        const ok = (todos || marcados.has(tr.dataset.grupo)) && (ESTADO.sup === 'TODAS' || tr.dataset.sup === ESTADO.sup);
        tr.style.display = ok ? '' : 'none';
        if (!ok) return;
        qtd++; med += parseFloat(tr.dataset.med) || 0; val += parseFloat(tr.dataset.val) || 0; reinc += tr.dataset.reinc === '1' ? 1 : 0;
    });
    const f = (v, d) => v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
    const p = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
    p('cort-qtd', f(qtd, 0)); p('cort-med', f(med, 1)); p('cort-val', 'R$ ' + f(val, 2)); p('cort-reinc', f(reinc, 0));
}
document.addEventListener('DOMContentLoaded', cortRecalcular);

// Análise > Cortadas com consumo nos 3 últimos meses: resumo por combinação refeito com grupos e SUP; o clique numa
// combinação mostra só as ligações dela (clique de novo para ver todas)
let C3_COMBO = '';
function cort3Recalcular() {
    const t = document.getElementById('tabela-cortadas-3meses');
    const res = document.getElementById('tabela-cortadas-3meses-resumo');
    if (!t || !res) return;
    const marcados = new Set(Array.from(document.querySelectorAll('.chk-grupo:checked')).map(c => c.value));
    const todos = !document.querySelector('.chk-grupo');
    const soma = {}, tot = { n: 0, cort: 0, ativ: 0, sf: 0, med: 0 };
    t.querySelectorAll('tbody tr').forEach(tr => {
        const ok = (todos || marcados.has(tr.dataset.grupo)) && (ESTADO.sup === 'TODAS' || tr.dataset.sup === ESTADO.sup);
        tr.style.display = ok && (!C3_COMBO || tr.dataset.c3 === C3_COMBO) ? '' : 'none';
        if (!ok) return;
        const s = soma[tr.dataset.c3] || (soma[tr.dataset.c3] = { n: 0, cort: 0, ativ: 0, sf: 0, med: 0 });
        const sit = tr.dataset.sitat === 'cortada' ? 'cort' : tr.dataset.sitat === 'ativa' ? 'ativ' : 'sf';
        for (const x of [s, tot]) { x.n++; x[sit]++; x.med += parseFloat(tr.dataset.med) || 0; }
    });
    const f = (v, d) => v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
    const escreve = (linha, s) => {
        s = s || { n: 0, cort: 0, ativ: 0, sf: 0, med: 0 };
        for (const k of ['n', 'cort', 'ativ', 'sf']) { const td = linha.querySelector('.c3-' + k); if (td) td.textContent = f(s[k], 0); }
        const td = linha.querySelector('.c3-med'); if (td) td.textContent = f(s.med, 1);
    };
    res.querySelectorAll('tbody tr.c3-combo').forEach(tr => {
        escreve(tr, soma[tr.dataset.c3]);
        tr.classList.toggle('c3-ativa', tr.dataset.c3 === C3_COMBO);
        tr.classList.toggle('c3-vazia', !(soma[tr.dataset.c3] || {}).n);
    });
    const pe = res.querySelector('tfoot tr'); if (pe) escreve(pe, tot);
    const info = document.getElementById('c3-filtro-info');
    if (info) {
        const sel = res.querySelector('tr.c3-combo.c3-ativa td:nth-child(4)');
        info.textContent = C3_COMBO && sel ? 'Mostrando só: ' + sel.textContent + ' (clique de novo na combinação para ver todas).'
            : 'Mostrando todas as combinações.';
    }
}
document.addEventListener('DOMContentLoaded', cort3Recalcular);
document.addEventListener('click', function (e) {
    const tr = e.target.closest && e.target.closest('#tabela-cortadas-3meses-resumo tr.c3-combo');
    if (!tr) return;
    C3_COMBO = C3_COMBO === tr.dataset.c3 ? '' : tr.dataset.c3;
    cort3Recalcular();
});
document.addEventListener('click', async function (e) {
    const b = e.target.closest && e.target.closest('.btn-cortadas3');
    const t = document.getElementById('tabela-cortadas-3meses');
    if (!b || !t) return;
    const cols = Array.from(t.querySelectorAll('thead th')).map(th => th.textContent.trim());
    const nums = cols.map((c, i) => /^Medido/.test(c) ? i : -1).filter(i => i >= 0);
    const num = (s) => { const x = parseFloat(s.replace(/\./g, '').replace(',', '.')); return isNaN(x) ? s : x; };
    const linhas = Array.from(t.querySelectorAll('tbody tr')).filter(tr => tr.style.display !== 'none')
        .map(tr => Array.from(tr.children).map((td, i) => { const s = td.textContent.trim(); return nums.includes(i) ? num(s) : s; }));
    const sup = ESTADO.sup !== 'TODAS' ? '_' + ESTADO.sup.replace(/[^A-Za-z0-9]/g, '') : '';
    await baixarPlanilha(cols, linhas, `Cortadas_3_meses_${b.dataset.mes}${sup}.xlsx`);
});
// seta da lista: baixa as linhas visíveis (grupos e SUP filtrados); números voltam a ser números
document.addEventListener('click', async function (e) {
    const b = e.target.closest && e.target.closest('.btn-cortadas');
    const t = document.getElementById('tabela-cortadas-consumo');
    if (!b || !t) return;
    const cols = Array.from(t.querySelectorAll('thead th')).map(th => th.textContent.trim());
    const num = (s) => { const x = parseFloat(s.replace('R$', '').replace(/\./g, '').replace(',', '.')); return isNaN(x) ? s : x; };
    const linhas = Array.from(t.querySelectorAll('tbody tr')).filter(tr => tr.style.display !== 'none')
        .map(tr => Array.from(tr.children).map((td, i) => { const s = td.textContent.trim(); return [6, 7, 9, 10, 11].includes(i) ? num(s) : s; }));   // Economias, medidos, faturado e valor
    const sup = ESTADO.sup !== 'TODAS' ? '_' + ESTADO.sup.replace(/[^A-Za-z0-9]/g, '') : '';
    await baixarPlanilha(cols, linhas, `Cortadas_com_consumo_${b.dataset.mes}${sup}.xlsx`);
});


// ===== Aba Diretas: orçados por grupo — todos os arquivos de orçado × peso dos grupos (dados de orcado_ciclo.py) =====
// Mês da análise e os seguintes que estiverem nas planilhas; serviço, métrica, mês e grupos escolhidos aqui (o filtro de grupos
// do cabeçalho não vale nesta tabela); a Superintendência do cabeçalho escolhe quais grupos aparecem na lista.
let orcGruposLinhas = null, orcGruposFora = new Set();             // grupos desmarcados no filtro próprio (os novos vêm marcados)
try { orcGruposFora = new Set(JSON.parse(localStorage.getItem('faturamento_orc_grupos_fora') || '[]')); } catch (e) { orcGruposFora = new Set(); }
const orcGruposGuarda = () => { try { localStorage.setItem('faturamento_orc_grupos_fora', JSON.stringify([...orcGruposFora])); } catch (e) { /* sem armazenamento */ } };
function orcGruposDesenhar() {
    const d = lerJson('orc-grupos-dados'), tab = document.getElementById('orcGruposTabela');
    if (!d || !tab) return;
    const selMes = document.getElementById('orcGruposMes');
    if (!selMes.options.length) {
        const nome = (r) => { const [m, a] = String(r).split('/'); return ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'][+m - 1] + '/' + a; };
        selMes.innerHTML = d.meses.map((r) => `<option value="${garEsc(r)}">${garEsc(nome(r))}${r === d.mesAtual ? ' (mês da análise)' : ''}</option>`).join('');
        selMes.value = d.meses.includes(d.mesAtual) ? d.mesAtual : d.meses[0];
    }
    const ref = selMes.value, serv = document.getElementById('orcGruposServ').value, met = document.getElementById('orcGruposMetrica').value;
    const chave = { valor: 'd', volume: 'vol', economias: 'eco' }[met], servs = serv === 'AE' ? ['A', 'E'] : [serv];
    let mapaSup = {};
    try { mapaSup = JSON.parse(document.getElementById('info-filtros').textContent).grupoSup || {}; } catch (e) { mapaSup = {}; }
    const supDe = {}; Object.entries(mapaSup).forEach(([g, sp]) => { supDe[normGrupo(g)] = sp; });
    const todos = Array.from(new Set(servs.flatMap((sv) => Object.keys((d.pesos[sv] || {})[met] || {})).map(normGrupo)))
        .sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
    const daSup = todos.filter((g) => ESTADO.sup === 'TODAS' || supDe[g] === ESTADO.sup);
    const visiveis = daSup.filter((g) => !orcGruposFora.has(g));
    const lista = document.getElementById('orcGruposLista'), btn = document.getElementById('orcGruposBtnGrupos');
    if (lista && btn) {
        lista.innerHTML = `<label><input type="checkbox" data-orc-g="*" ${visiveis.length === daSup.length ? 'checked' : ''}> <b>Selecionar todos</b></label><hr>`
            + daSup.map((g) => `<label><input type="checkbox" data-orc-g="${garEsc(g)}" ${orcGruposFora.has(g) ? '' : 'checked'}> Grupo ${garEsc(g)}</label>`).join('');
        btn.textContent = `Grupos: ${visiveis.length === daSup.length ? 'todos' : `${visiveis.length} de ${daSup.length}`} ▾`;
    }
    const peso = (sv, g) => { const p = (d.pesos[sv] || {})[met] || {}; let t = 0; Object.entries(p).forEach(([k, v]) => { if (normGrupo(k) === g) t += v; }); return t; };
    const valor = (f, sv, g) => { const o = (d.orc[f] || {})[ref]; const v = o ? o[chave + sv] : null; return v == null ? null : v * peso(sv, g); };
    const fontes = d.fontes.filter((f) => (d.orc[f] || {})[ref]);
    const dec = met === 'valor' ? 2 : 0, fmt = (v) => (v == null ? '–' : (met === 'valor' ? 'R$ ' : '') + v.toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec }));
    const pct = (v) => (v * 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%';
    const colPeso = servs.map((sv) => `<th class="num">Peso ${sv === 'A' ? 'água' : 'esgoto'}</th>`).join('');
    tab.tHead.innerHTML = `<tr><th>Grupo</th><th>SUP</th>${colPeso}${fontes.map((f) => `<th class="num">Orçado<br>${garEsc(f)}</th>`).join('')}</tr>`;
    const linhas = visiveis.map((g) => {
        const vals = fontes.map((f) => { const xs = servs.map((sv) => valor(f, sv, g)); return xs.every((x) => x == null) ? null : xs.reduce((a, x) => a + (x || 0), 0); });
        return { g, sup: supDe[g] || '', pesos: servs.map((sv) => peso(sv, g)), vals };
    });
    const tot = fontes.map((_, i) => linhas.reduce((a, l) => a + (l.vals[i] || 0), 0));
    const totPeso = servs.map((_, j) => linhas.reduce((a, l) => a + l.pesos[j], 0));
    tab.tBodies[0].innerHTML = linhas.map((l) => `<tr><td>Grupo ${garEsc(l.g)}</td><td>${garEsc(l.sup)}</td>${l.pesos.map((p) => `<td class="num">${pct(p)}</td>`).join('')}`
        + l.vals.map((v) => `<td class="num">${fmt(v)}</td>`).join('') + '</tr>').join('')
        + (linhas.length ? `<tr class="dre-forte"><td>Total${visiveis.length < daSup.length ? ` (${visiveis.length} de ${daSup.length} grupos)` : ''}</td><td></td>${totPeso.map((p) => `<td class="num">${pct(p)}</td>`).join('')}`
            + tot.map((v) => `<td class="num">${fmt(v)}</td>`).join('') + '</tr>' : `<tr><td colspan="${2 + servs.length + fontes.length}">Nenhum grupo marcado no filtro Grupos.</td></tr>`);
    const rotServ = { A: 'Água', E: 'Esgoto', AE: 'Água + esgoto' }[serv], rotMet = { valor: 'Faturamento (R$)', volume: 'Volume (m³)', economias: 'Economias' }[met];
    orcGruposLinhas = { ref, rotServ, rotMet, cab: ['Grupo', 'SUP'].concat(servs.map((sv) => `Peso ${sv === 'A' ? 'água' : 'esgoto'}`), fontes.map((f) => `Orçado ${f}`)),
        linhas: linhas.map((l) => [l.g, l.sup].concat(l.pesos.map((p) => Math.round(p * 1e6) / 1e6), l.vals.map((v) => (v == null ? '' : Math.round(v * 100) / 100)))) };
}
document.addEventListener('change', (e) => {
    if (!e.target.closest || !e.target.closest('.orc-grupos-filtros')) return;
    const g = e.target.dataset && e.target.dataset.orcG;
    if (g === '*') {                                     // Selecionar todos: marca/desmarca os grupos da lista (da SUP escolhida)
        document.querySelectorAll('#orcGruposLista input[data-orc-g]').forEach((c) => { if (c.dataset.orcG !== '*') { if (e.target.checked) orcGruposFora.delete(c.dataset.orcG); else orcGruposFora.add(c.dataset.orcG); } });
        orcGruposGuarda();
    } else if (g) { if (e.target.checked) orcGruposFora.delete(g); else orcGruposFora.add(g); orcGruposGuarda(); }
    orcGruposDesenhar();
});
document.addEventListener('click', (e) => {
    const lista = document.getElementById('orcGruposLista'); if (!lista || !e.target.closest) return;
    if (e.target.closest('#orcGruposBtnGrupos')) { lista.hidden = !lista.hidden; document.getElementById('orcGruposBtnGrupos').setAttribute('aria-expanded', String(!lista.hidden)); return; }
    if (!lista.hidden && !e.target.closest('.orc-grupos-dd')) { lista.hidden = true; document.getElementById('orcGruposBtnGrupos').setAttribute('aria-expanded', 'false'); }
});
document.addEventListener('click', (e) => {
    if (!e.target.closest || !e.target.closest('#orcGruposBaixar') || !orcGruposLinhas) return;
    const o = orcGruposLinhas;
    baixarPlanilha(o.cab, o.linhas, `Orcados_por_grupo_${o.rotServ}_${o.rotMet}_${o.ref}`.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9_-]+/g, '_') + '.xlsx');
});


// ===== Aba Análise: variação do faturamento direto por categoria ou cidade (dados de analises.py) =====
// Visão (categoria/cidade) e serviço (total, água, esgoto) escolhidos aqui; Superintendência e Grupo seguem o cabeçalho.
let varCatOrdem = { col: 'fat_at', desc: true }, varCatLinhas = null;
function varCatDesenhar() {
    const d = lerJson('var-cat-dados'), tab = document.getElementById('varCatTabela');
    if (!d || !tab) return;
    const visao = document.getElementById('varCatVisao').value, serv = document.getElementById('varCatServ').value;
    const iDim = visao === 'cat' ? 3 : 4, nomes = d.dims[visao], grupos = gruposFiltro(), sup = ESTADO.sup;
    const okG = d.dims.g.map((g) => !grupos || grupos.has(normGrupo(g))), okS = d.dims.sup.map((x) => sup === 'TODAS' || x === sup);
    // soma por nome × mês × serviço: [valor, economias, volume, acima do mínimo]
    const soma = new Map(), novo = () => [[[0, 0, 0, 0], [0, 0, 0, 0]], [[0, 0, 0, 0], [0, 0, 0, 0]]];
    d.linhas.forEach((l) => {
        const [m, g, sp] = l; if (!okG[g] || !okS[sp]) return;
        const nome = nomes[l[iDim]]; if (!soma.has(nome)) soma.set(nome, novo());
        const c = soma.get(nome)[m][l[5]]; c[0] += l[6]; c[1] += l[7] || 0; c[2] += l[8] || 0; c[3] += l[9] || 0;
    });
    // métricas de um mês pelo serviço escolhido (Total como no Resumo: economias = maior entre água e esgoto, volume = da água)
    const met = (mes) => {
        const [a, e] = mes;
        const fat = serv === 'A' ? a[0] : serv === 'E' ? e[0] : a[0] + e[0];
        const eco = serv === 'A' ? a[1] : serv === 'E' ? e[1] : Math.max(a[1], e[1]);
        const vol = serv === 'E' ? e[2] : a[2];
        return { fat, eco, vol, tar: vol ? fat / vol : null, aci: a[3] };
    };
    const K = ['fat', 'eco', 'vol', 'tar', 'aci'];
    const monta = (nome, x) => {
        const an = met(x[0]), at = met(x[1]), o = { nome };
        K.forEach((k) => { o[k + '_an'] = an[k]; o[k + '_at'] = at[k]; o[k + '_pct'] = an[k] ? (at[k] == null ? null : at[k] / an[k] - 1) : null; });
        o.fat_dif = at.fat - an.fat;
        return o;
    };
    const linhas = Array.from(soma.entries()).map(([n, x]) => monta(n, x)).filter((o) => Math.abs(o.fat_an) > 0.004 || Math.abs(o.fat_at) > 0.004 || o.eco_an || o.eco_at);
    const totX = novo();
    soma.forEach((x) => [0, 1].forEach((m) => [0, 1].forEach((sv) => [0, 1, 2, 3].forEach((k) => { totX[m][sv][k] += x[m][sv][k]; }))));
    const tot = monta('Total', totX);
    linhas.forEach((o) => { o.part = tot.fat_at ? o.fat_at / tot.fat_at : null; });
    const { col, desc } = varCatOrdem;
    linhas.sort((x, y) => { const a = x[col], b = y[col];
        if (col === 'nome') return desc ? String(b).localeCompare(String(a), 'pt-BR') : String(a).localeCompare(String(b), 'pt-BR');
        return ((a == null ? -Infinity : a) - (b == null ? -Infinity : b)) * (desc ? -1 : 1); });
    const n = (v, dc) => (v == null ? '–' : v.toLocaleString('pt-BR', { minimumFractionDigits: dc, maximumFractionDigits: dc }));
    const pc = (v) => (v == null ? '–' : (v > 0 ? '+' : '') + (v * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%');
    const cls = (v) => (v != null && v < -0.0005 ? ' var-neg' : '');
    const A = d.anterior, T = d.atual;
    // [chave, rótulo, formato, grupo do cabeçalho]
    const cols = [['fat_an', A, (v) => n(v, 0), 'Faturamento (R$)'], ['fat_at', T, (v) => n(v, 0), 'Faturamento (R$)'], ['fat_dif', 'Δ R$', (v) => n(v, 0), 'Faturamento (R$)'], ['fat_pct', 'Δ %', pc, 'Faturamento (R$)'],
        ['eco_an', A, (v) => n(v, 0), 'Economias'], ['eco_at', T, (v) => n(v, 0), 'Economias'], ['eco_pct', 'Δ %', pc, 'Economias'],
        ['vol_an', A, (v) => n(v, 0), 'Volume faturado (m³)'], ['vol_at', T, (v) => n(v, 0), 'Volume faturado (m³)'], ['vol_pct', 'Δ %', pc, 'Volume faturado (m³)'],
        ['tar_an', A, (v) => n(v, 2), 'Tarifa média (R$/m³)'], ['tar_at', T, (v) => n(v, 2), 'Tarifa média (R$/m³)'], ['tar_pct', 'Δ %', pc, 'Tarifa média (R$/m³)'],
        ['aci_an', A, (v) => n(v, 0), 'Econ. acima do mínimo'], ['aci_at', T, (v) => n(v, 0), 'Econ. acima do mínimo'], ['aci_pct', 'Δ %', pc, 'Econ. acima do mínimo'],
        ['part', `Part. ${T}`, (v) => (v == null ? '–' : pc(v).replace('+', '')), '']];
    const delta = (k) => /_(dif|pct)$/.test(k);
    const seta = (k) => (k === col ? (desc ? ' ▼' : ' ▲') : '');
    const grupos1 = []; cols.forEach(([, , , g]) => { const u = grupos1[grupos1.length - 1]; if (u && u.g === g) u.n++; else grupos1.push({ g, n: 1 }); });
    const rotNome = visao === 'cat' ? 'Categoria' : 'Cidade';
    tab.tHead.innerHTML = `<tr><th rowspan="2" class="ordenavel" data-var-ord="nome" title="Ordenar">${rotNome}${seta('nome')}</th>`
        + grupos1.map((x) => (x.g ? `<th colspan="${x.n}" class="var-grupo">${garEsc(x.g)}</th>` : `<th rowspan="2" class="ordenavel num" data-var-ord="part" title="Ordenar">${garEsc(cols[cols.length - 1][1])}${seta('part')}</th>`)).join('') + '</tr>'
        + '<tr>' + cols.filter(([, , , g]) => g).map(([k, t]) => `<th class="ordenavel num${delta(k) ? ' var-delta' : ''}" data-var-ord="${k}" title="Ordenar">${garEsc(t)}${seta(k)}</th>`).join('') + '</tr>';
    const linha = (o, forte) => `<tr${forte ? ' class="dre-forte"' : ''}><td>${garEsc(o.nome)}</td>`
        + cols.map(([k, , f]) => `<td class="num${delta(k) ? ' var-delta' + cls(o[k]) : ''}">${k === 'part' && forte ? '100,0%' : f(o[k])}</td>`).join('') + '</tr>';
    tab.tBodies[0].innerHTML = linhas.map((o) => linha(o)).join('')
        + (linhas.length ? linha(tot, true) : `<tr><td colspan="${cols.length + 1}">Sem faturamento para os filtros escolhidos.</td></tr>`);
    const rot = { T: 'Total', A: 'Agua', E: 'Esgoto' }[serv];
    varCatLinhas = { nome: `Variacao_faturamento_${visao === 'cat' ? 'categoria' : 'cidade'}_${rot}_${d.atual}`,
        cab: [rotNome].concat(cols.map(([k, t, , g]) => (g ? `${g} ${t}` : t))),
        linhas: linhas.concat([tot]).map((o) => [o.nome].concat(cols.map(([k]) => {
            const v = k === 'part' && o === tot ? 1 : o[k];
            return v == null ? '' : Math.round(v * (/pct|part/.test(k) ? 10000 : 100)) / (/pct|part/.test(k) ? 10000 : 100); }))) };
}
document.addEventListener('change', (e) => { if (e.target.id === 'varCatVisao' || e.target.id === 'varCatServ') varCatDesenhar(); });
document.addEventListener('click', (e) => {
    if (!e.target.closest) return;
    const th = e.target.closest('#varCatTabela th[data-var-ord]');
    if (th) { const k = th.dataset.varOrd; varCatOrdem = { col: k, desc: varCatOrdem.col === k ? !varCatOrdem.desc : k !== 'nome' }; varCatDesenhar(); return; }
    if (e.target.closest('#varCatBaixar') && varCatLinhas) baixarPlanilha(varCatLinhas.cab, varCatLinhas.linhas, varCatLinhas.nome.replace(/[^A-Za-z0-9_-]+/g, '_') + '.xlsx');
});

// ===== Aba Análise: consumo faturado (m³) por categoria / grupo, mês a mês (dados de analises.py) =====
// Visão (categoria, grupo ou grupo e categoria) e serviço (água / esgoto) escolhidos aqui; Superintendência e Grupo seguem o cabeçalho.
let conCatOrdem = { col: 'nome', desc: false }, conCatLinhas = null;
function conCatDesenhar() {
    const d = lerJson('con-cat-dados'), tab = document.getElementById('conCatTabela');
    if (!d || !tab) return;
    const visao = document.getElementById('conCatVisao').value, serv = +document.getElementById('conCatServ').value;
    const grupos = gruposFiltro(), sup = ESTADO.sup, nM = d.meses.length;
    const okG = d.dims.g.map((g) => !grupos || grupos.has(normGrupo(g))), okS = d.dims.sup.map((x) => sup === 'TODAS' || x === sup);
    // soma por chave (categoria, grupo ou grupo|categoria) × mês
    const soma = new Map(), vet = () => new Array(nM).fill(0);
    const rotG = (g) => (/^\d$/.test(g) ? '0' + g : g);                 // grupo como no resto do painel (01, 02…)
    const add = (k, m, v) => { if (!soma.has(k)) soma.set(k, vet()); soma.get(k)[m] += v; };
    d.linhas.forEach(([m, g, sp, ct, s, v]) => {
        if (s !== serv || !okG[g] || !okS[sp]) return;
        if (visao === 'cat') add(d.dims.cat[ct], m, v);
        else if (visao === 'g') add(rotG(d.dims.g[g]), m, v);
        else { add(rotG(d.dims.g[g]) + '\u0000', m, v); add(rotG(d.dims.g[g]) + '\u0000' + d.dims.cat[ct], m, v); }    // subtotal do grupo + categorias
    });
    const pct = (x) => (nM > 1 && x[nM - 2] ? x[nM - 1] / x[nM - 2] - 1 : null);
    const valor = (o, col) => (col === 'nome' ? o.nome : col === 'pct' ? o.pct : o.vals[+col]);
    const ordena = (lista) => { const { col, desc } = conCatOrdem;
        return lista.sort((x, y) => { const a = valor(x, col), b = valor(y, col);
            if (col === 'nome') { const r = String(a).localeCompare(String(b), 'pt-BR', { numeric: true }); return desc ? -r : r; }
            return ((a == null ? -Infinity : a) - (b == null ? -Infinity : b)) * (desc ? -1 : 1); }); };
    const mk = (nome, vals, tipo) => ({ nome, vals, pct: pct(vals), tipo });
    let linhas;
    if (visao === 'gc') {
        const gs = ordena(Array.from(soma.entries()).filter(([k]) => k.endsWith('\u0000')).map(([k, v]) => mk(k.slice(0, -1), v, 'grupo')));
        linhas = [];
        gs.forEach((g) => {
            linhas.push(g);
            linhas.push(...ordena(Array.from(soma.entries()).filter(([k]) => k.startsWith(g.nome + '\u0000') && !k.endsWith('\u0000'))
                .map(([k, v]) => mk(k.split('\u0000')[1], v, 'cat'))));
        });
    } else linhas = ordena(Array.from(soma.entries()).map(([k, v]) => mk(k, v, '')));
    const totV = vet();
    soma.forEach((v, k) => { if (visao !== 'gc' || k.endsWith('\u0000')) v.forEach((x, i) => { totV[i] += x; }); });
    const tot = mk('Total', totV, 'total');
    const n = (v) => (v == null ? '–' : v ? v.toLocaleString('pt-BR', { maximumFractionDigits: 0 }) : '–');
    const pc = (v) => (v == null ? '–' : (v > 0 ? '+' : '') + (v * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%');
    const seta = (k) => (k === conCatOrdem.col ? (conCatOrdem.desc ? ' ▼' : ' ▲') : '');
    const rotNome = visao === 'cat' ? 'Categoria' : visao === 'g' ? 'Grupo' : 'Grupo / categoria';
    const rotPct = nM > 1 ? `Δ %<br>${garEsc(d.rotulos[nM - 1])} × ${garEsc(d.rotulos[nM - 2])}` : 'Δ %';
    tab.tHead.innerHTML = `<tr><th class="ordenavel" data-con-ord="nome" title="Ordenar">${rotNome}${seta('nome')}</th>`
        + d.rotulos.map((r, i) => `<th class="ordenavel num" data-con-ord="${i}" title="Ordenar">${garEsc(r)}${seta(String(i))}</th>`).join('')
        + `<th class="ordenavel num var-delta" data-con-ord="pct" title="Ordenar">${rotPct}${seta('pct')}</th></tr>`;
    const linha = (o) => `<tr class="${o.tipo === 'total' || o.tipo === 'grupo' ? 'dre-forte' : o.tipo === 'cat' ? 'dre-abertura' : ''}">`
        + `<td class="dre-rotulo">${o.tipo === 'grupo' ? 'Grupo ' : ''}${garEsc(o.nome)}</td>` + o.vals.map((v) => `<td class="num">${n(v)}</td>`).join('')
        + `<td class="num var-delta${o.pct != null && o.pct < -0.0005 ? ' var-neg' : ''}">${pc(o.pct)}</td></tr>`;
    tab.tBodies[0].innerHTML = linhas.length ? linhas.map(linha).join('') + linha(tot)
        : `<tr><td colspan="${nM + 2}">Sem consumo faturado para os filtros escolhidos.</td></tr>`;
    conCatLinhas = { nome: `Consumo_faturado_${visao === 'cat' ? 'categoria' : visao === 'g' ? 'grupo' : 'grupo_categoria'}_${serv ? 'Esgoto' : 'Agua'}`,
        cab: (visao === 'gc' ? ['Grupo', 'Categoria'] : [rotNome]).concat(d.rotulos.map((r) => `${r} (m³)`), [nM > 1 ? `Δ % ${d.rotulos[nM - 1]} × ${d.rotulos[nM - 2]}` : 'Δ %']),
        linhas: (() => { let g = ''; return linhas.concat([tot]).map((o) => {
            if (o.tipo === 'grupo') g = o.nome;
            const nomes = visao === 'gc' ? (o.tipo === 'total' ? ['Total', ''] : o.tipo === 'grupo' ? [o.nome, 'Total do grupo'] : [g, o.nome]) : [o.nome];
            return nomes.concat(o.vals.map((v) => Math.round(v * 100) / 100), [o.pct == null ? '' : Math.round(o.pct * 10000) / 10000]); }); })() };
}
document.addEventListener('change', (e) => { if (e.target.id === 'conCatVisao' || e.target.id === 'conCatServ') conCatDesenhar(); });
document.addEventListener('click', (e) => {
    if (!e.target.closest) return;
    const th = e.target.closest('#conCatTabela th[data-con-ord]');
    if (th) { const k = th.dataset.conOrd; conCatOrdem = { col: k, desc: conCatOrdem.col === k ? !conCatOrdem.desc : k !== 'nome' }; conCatDesenhar(); return; }
    if (e.target.closest('#conCatBaixar') && conCatLinhas) baixarPlanilha(conCatLinhas.cab, conCatLinhas.linhas, conCatLinhas.nome.replace(/[^A-Za-z0-9_-]+/g, '_') + '.xlsx');
});

// ===== Aba Fechamento: números do BI (print colado e lido por OCR, conferido antes de salvar) =====
// Fica na seção "fechamento" do ajustes_relatorio.json, por mês × superintendência (a do cabeçalho). As tabelas comparam com o
// orçado escolhido na própria aba (dados de fechamento.py: todas as planilhas e meses da pasta). Sem forecast e sem plano de ação.
const FECH_LS = 'faturamento_fechamento';
let fechMapa = {};
try { fechMapa = JSON.parse(localStorage.getItem(FECH_LS) || '{}') || {}; } catch (e) { fechMapa = {}; }
const FECH_CLASSES = [['CORTE', 'CORTE DE ÁGUA'], ['RELIGAÇÃO', 'RELIGAÇÕES'], ['LNA', 'LIGAÇÕES DE ÁGUA'], ['SANÇÃO', 'SANÇÕES'], ['OUTROS', 'DEMANDA CLIENTE']];
// campos do fechamento: [chave, rótulo, casas decimais]
const FECH_CAMPOS = {
    'Diretas (linha do BI)': [['dA', 'Fat. bruto direta água', 2], ['dE', 'Fat. bruto direta esgoto', 2], ['dTot', 'Fat. diretas total', 2],
        ['ecoA', 'Qtd eco fat água', 0], ['ecoE', 'Qtd eco fat esgoto', 0], ['volA', 'Vol. faturado água direto (m³)', 0], ['volE', 'Vol. faturado esgoto direto (m³)', 0],
        ['bruto', 'Faturamento total bruto', 2], ['canc', 'R$ Cancelamento total', 2], ['liq', 'R$ Faturamento total líquido', 2]],
    'Indiretas (R$)': FECH_CLASSES.map(([c, r]) => ['ri_' + c, r, 2]).concat([['iE', 'LIGAÇÕES DE ESGOTO', 2]]),
    'Indiretas (eventos faturados)': FECH_CLASSES.map(([c, r]) => ['ev_' + c, r, 0]).concat([['ev_LNE', 'LIGAÇÕES DE ESGOTO', 0]]),
};
const fechDados = () => lerJson('fechamento-dados');
const fechChave = (mes) => `${mes}|${ESTADO.sup}`;
function fechSalvar() {
    try { localStorage.setItem(FECH_LS, JSON.stringify(fechMapa)); } catch (e) { /* sem armazenamento */ }
    if (typeof syncFechamento !== 'undefined') syncFechamento.agendar();
}
// número do print: "459.916,60" / "1.345.390" / "-5.650.900,52"; o OCR troca às vezes . e , — duas casas no fim = centavos
function fechNum(t) {
    let s = String(t || '').trim().replace(/\s/g, '').replace(/^\((.*)\)$/, '-$1');
    const neg = /^[-–]/.test(s); s = s.replace(/^[-–]/, '');
    if (!/^\d[\d.,]*$/.test(s)) return null;
    let v;
    if (/[.,]\d{1,2}$/.test(s)) { const i = Math.max(s.lastIndexOf('.'), s.lastIndexOf(',')); v = parseFloat(s.slice(0, i).replace(/[.,]/g, '') + '.' + s.slice(i + 1)); }
    else v = parseFloat(s.replace(/[.,]/g, ''));
    return isNaN(v) ? null : (neg ? -v : v);
}
// lê o texto do OCR: {valores, ref}
function fechInterpretar(texto) {
    const v = {}, linhas = String(texto || '').split(/\n+/).map((l) => l.trim()).filter(Boolean);
    const norm = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
    const contaRef = {};                          // mês: a data que se repete nas linhas das tabelas (não a lista do filtro do BI)
    let diretasDoTotal = false;
    linhas.forEach((l, i) => {
        const datas = l.match(/\b\d{2}\/\d{2}\/\d{4}\b/g) || [];
        const semData = l.replace(/\b\d{2}\/\d{2}\/\d{4}\b/g, ' ');
        const nums = (semData.match(/[-–]?\d[\d.,]*\d|[-–]?\d/g) || []).map((x) => ({ txt: x, v: fechNum(x), dec: /[.,]\d{1,2}$/.test(x) })).filter((x) => x.v != null);
        const rot = norm(semData.replace(/[-–]?\d[\d.,]*/g, ' ')).replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim();
        const DIRETAS = ['dA', 'dE', 'dTot', 'ecoA', 'ecoE', 'volA', 'volE', 'bruto', 'canc', 'liq'];
        // linha Total das diretas: costuma vir com os separadores certos (a linha com a data às vezes perde os pontos e vírgulas)
        if (/^TOTAL/.test(rot)) {
            if (nums.length >= 8) { DIRETAS.forEach((k, j) => { if (nums[j]) v[k] = nums[j].v; }); diretasDoTotal = true; }
            return;
        }
        if (datas.length) contaRef[datas[0].slice(3)] = (contaRef[datas[0].slice(3)] || 0) + 1;
        // linha das diretas: a data e muitos números (se o OCR quebrar a linha, junta com a seguinte)
        if (datas.length && nums.length >= 6 && v.dA == null && !diretasDoTotal) {
            let todos = nums.map((x) => x.v);
            if (todos.length < 10 && linhas[i + 1]) todos = todos.concat((linhas[i + 1].match(/[-–]?\d[\d.,]*\d/g) || []).map(fechNum).filter((x) => x != null));
            DIRETAS.forEach((k, j) => { if (todos[j] != null) v[k] = todos[j]; });
            return;
        }
        if (!nums.length) return;
        let cl = null;
        if (/RELIGA/.test(rot)) cl = 'RELIGAÇÃO';
        else if (/CORTE/.test(rot)) cl = 'CORTE';
        else if (/LIGA/.test(rot) && /ESGOTO/.test(rot)) cl = 'LNE';
        else if (/LIGA/.test(rot)) cl = 'LNA';
        else if (/SANC|FISCALIZ/.test(rot)) cl = 'SANÇÃO';
        else if (/OUTROS|DEMANDA/.test(rot)) cl = 'OUTROS';
        if (!cl) return;
        const n = nums[0];
        if (n.dec) { const k = cl === 'LNE' ? 'iE' : 'ri_' + cl; if (v[k] == null) v[k] = n.v; }        // R$ (com centavos)
        else { const k = 'ev_' + cl; if (v[k] == null) v[k] = n.v; }                                  // quantidade (Faturadas)
    });
    const ref = Object.keys(contaRef).sort((a, b) => contaRef[b] - contaRef[a])[0] || '';
    return { valores: v, ref };
}
let fechImagemUrl = null, fechTesseract = null;
async function fechOCR(blob) {
    const msg = document.getElementById('fechMsg');
    if (!window.Tesseract) {
        msg.textContent = 'Carregando o leitor de imagem (primeira vez pode levar alguns segundos)…';
        await new Promise((ok, erro) => { const sc = document.createElement('script'); sc.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js'; sc.onload = ok; sc.onerror = () => erro(new Error('não foi possível carregar o leitor de imagem (internet)')); document.head.appendChild(sc); });
    }
    msg.textContent = 'Lendo os números da imagem…';
    // tudo do jsdelivr (o mesmo CDN do gráfico): leitor, núcleo e o dicionário de português
    if (!fechTesseract) fechTesseract = await Tesseract.createWorker('por', 1, {
        workerPath: 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js',
        corePath: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1',
        langPath: 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/por@1.0.0/4.0.0_best_int' });
    const r = await fechTesseract.recognize(blob);
    return r.data.text;
}
async function fechReceberImagem(blob) {
    const msg = document.getElementById('fechMsg');
    if (fechImagemUrl) URL.revokeObjectURL(fechImagemUrl);
    fechImagemUrl = URL.createObjectURL(blob);
    try {
        const texto = await fechOCR(blob);
        const { valores, ref } = fechInterpretar(texto);
        const n = Object.keys(valores).length;
        msg.textContent = n ? `${n} número(s) lidos da imagem. Confira e corrija abaixo antes de salvar.` : 'Não encontrei os números na imagem: preencha abaixo ou tente um print mais nítido.';
        fechConferir(valores, ref, texto);
    } catch (e) {
        msg.textContent = 'Não foi possível ler a imagem (' + (e.message || e) + '). Preencha os números abaixo.';
        fechConferir({}, '', '');
    }
}
// formulário de conferência: todos os campos editáveis, com as somas checadas
function fechConferir(valores, ref, texto) {
    const d = fechDados(), box = document.getElementById('fechConferir'); if (!d || !box) return;
    const selMes = document.getElementById('fechMes');
    if (ref && d.meses.includes(ref)) selMes.value = ref;
    const fmt = (x, dc) => (x == null ? '' : x.toLocaleString('pt-BR', { minimumFractionDigits: dc, maximumFractionDigits: dc }));
    box.innerHTML = `<div class="fech-conf"><div class="fech-conf-campos"><h3>Conferir os números — ${garEsc(d.rotulos[selMes.value] || selMes.value)} · ${garEsc(ESTADO.sup === 'TODAS' ? 'Todas' : ESTADO.sup)}</h3>`
        + Object.entries(FECH_CAMPOS).map(([grupo, campos]) => `<fieldset><legend>${garEsc(grupo)}</legend>`
            + campos.map(([k, rot, dc]) => `<label><span>${garEsc(rot)}</span><input class="fech-in" data-k="${k}" data-dc="${dc}" inputmode="decimal" value="${fmt(valores[k], dc)}"></label>`).join('') + '</fieldset>').join('')
        + '<div id="fechChecks" class="fech-checks"></div>'
        + '<div class="fech-acoes"><button type="button" class="btn-just fech-salvar" id="fechSalvarBtn">💾 Salvar fechamento</button><button type="button" class="btn-just" id="fechCancelar">Cancelar</button></div></div>'
        + (fechImagemUrl ? `<div class="fech-conf-img"><img src="${fechImagemUrl}" alt="Print colado"><details><summary>Texto lido da imagem</summary><pre>${garEsc(texto || '')}</pre></details></div>` : '') + '</div>';
    box.hidden = false;
    fechChecar();
}
function fechLerForm() {
    const v = {};
    document.querySelectorAll('#fechConferir .fech-in').forEach((i) => { const x = fechNum(i.value); if (x != null) v[i.dataset.k] = x; });
    return v;
}
function fechChecar() {
    const el = document.getElementById('fechChecks'); if (!el) return;
    const v = fechLerForm(), n = (x) => (x || 0), ok = (a, b, tol) => Math.abs(a - b) <= (tol || 1);
    const iA = FECH_CLASSES.reduce((t, [c]) => t + n(v['ri_' + c]), 0);
    const fmt = (x) => x.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const linhas = [];
    if (v.dTot != null) linhas.push([ok(n(v.dA) + n(v.dE), v.dTot), `Diretas: água + esgoto = ${fmt(n(v.dA) + n(v.dE))} · total do BI ${fmt(v.dTot)}`]);
    if (v.liq != null && v.bruto != null) linhas.push([ok(v.bruto + n(v.canc), v.liq), `Líquido: bruto + cancelamento = ${fmt(v.bruto + n(v.canc))} · líquido do BI ${fmt(v.liq)}`]);
    if (v.bruto != null) { const s = n(v.dA) + n(v.dE) + iA + n(v.iE); linhas.push([Math.abs(s - v.bruto) <= Math.max(1, v.bruto * 0.001), `Bruto: diretas + indiretas = ${fmt(s)} · bruto do BI ${fmt(v.bruto)} (diferença ${fmt(v.bruto - s)})`]); }
    el.innerHTML = linhas.map(([b, t]) => `<div class="${b ? 'fech-ok' : 'fech-erro'}">${b ? '✓' : '⚠'} ${garEsc(t)}</div>`).join('')
        || '<div class="fech-erro">Preencha os números das diretas para checar as somas.</div>';
}
document.addEventListener('input', (e) => { if (e.target.classList && e.target.classList.contains('fech-in')) fechChecar(); });
document.addEventListener('paste', (e) => {
    if (!e.target.closest || !e.target.closest('#fechColar')) return;
    const item = Array.from((e.clipboardData || {}).items || []).find((i) => i.type && i.type.startsWith('image/'));
    if (!item) { document.getElementById('fechMsg').textContent = 'A área de transferência não tem imagem: no Power BI use "Copiar visual" ou tire um print (Win + Shift + S).'; return; }
    e.preventDefault(); fechReceberImagem(item.getAsFile());
});
document.addEventListener('change', (e) => {
    if (e.target.id === 'fechArquivo' && e.target.files[0]) { fechReceberImagem(e.target.files[0]); e.target.value = ''; }
    if (e.target.id === 'fechMes' || e.target.id === 'fechOrcado') {
        if (e.target.id === 'fechOrcado') { try { localStorage.setItem('faturamento_fech_orcado', e.target.value); } catch (er) {} }
        fechDesenhar();
    }
});
document.addEventListener('click', (e) => {
    const id = e.target.id;
    if (id === 'fechSalvarBtn') {
        const mes = document.getElementById('fechMes').value, v = fechLerForm();
        if (!Object.keys(v).length) { document.getElementById('fechMsg').textContent = 'Nada para salvar.'; return; }
        fechMapa[fechChave(mes)] = { v, atualizado: new Date().toISOString() };
        fechSalvar();
        document.getElementById('fechConferir').hidden = true;
        document.getElementById('fechMsg').textContent = `Fechamento de ${fechDados().rotulos[mes] || mes} salvo na pasta.`;
        fechDesenhar();
    } else if (id === 'fechCancelar') document.getElementById('fechConferir').hidden = true;
    else if (id === 'fechEditar') { const s = fechMapa[fechChave(document.getElementById('fechMes').value)]; fechImagemUrl = null; fechConferir(s ? s.v : {}, '', ''); }
    else if (id === 'fechLimpar') {
        const mes = document.getElementById('fechMes').value, k = fechChave(mes);
        if (!fechMapa[k]) return;
        if (!confirm(`Apagar o fechamento de ${fechDados().rotulos[mes] || mes} (${ESTADO.sup})?`)) return;
        delete fechMapa[k]; fechSalvar(); fechDesenhar();
    } else if (e.target.closest && e.target.closest('#fechColar') && e.target.tagName !== 'INPUT') {
        document.getElementById('fechMsg').textContent = 'Agora cole o print (Ctrl+V).';
    }
});
function fechDesenhar() {
    const d = fechDados(), alvo = document.getElementById('fechTabelas'); if (!d || !alvo) return;
    const selMes = document.getElementById('fechMes'), selOrc = document.getElementById('fechOrcado');
    if (!selMes.options.length) {
        selMes.innerHTML = d.meses.slice().reverse().map((m) => `<option value="${garEsc(m)}">${garEsc(d.rotulos[m] || m)}</option>`).join('');
        const salvos = Object.keys(fechMapa).filter((k) => k.endsWith('|' + ESTADO.sup)).map((k) => k.split('|')[0]).filter((m) => d.meses.includes(m));
        const i = d.meses.indexOf(d.mesAtual);
        selMes.value = salvos.length ? salvos.sort((a, b) => planoRefChave(a) < planoRefChave(b) ? 1 : -1)[0] : (i > 0 ? d.meses[i - 1] : d.mesAtual);
        let salvoOrc = ''; try { salvoOrc = localStorage.getItem('faturamento_fech_orcado') || ''; } catch (e) {}
        selOrc.innerHTML = d.fontes.map((f) => `<option value="${garEsc(f)}">${garEsc(f)}</option>`).join('') || '<option value="">Sem orçado</option>';
        selOrc.value = d.fontes.includes(salvoOrc) ? salvoOrc : (d.fontes.includes(d.padrao) ? d.padrao : (d.fontes[0] || ''));
    }
    const mes = selMes.value, fonte = selOrc.value, sup = ESTADO.sup, salvo = fechMapa[fechChave(mes)];
    const rotMes = d.rotulos[mes] || mes, nomeSup = sup === 'TODAS' ? 'Todas' : sup;
    if (!salvo) { alvo.innerHTML = `<div class="card"><p class="gar-vazio">Nenhum fechamento salvo para ${garEsc(rotMes)} — ${garEsc(nomeSup)}. Cole o print do BI acima.</p></div>`; return; }
    const r = salvo.v, o = ((d.orc[fonte] || {})[mes] || {})[sup] || {}, ev = ((d.ev[mes] || {})[sup]) || {};
    const n = (x) => (x == null ? null : x), soma = (ks, obj) => (ks.some((k) => obj[k] != null) ? ks.reduce((t, k) => t + (obj[k] || 0), 0) : null);
    const ris = FECH_CLASSES.map(([c]) => 'ri_' + c);
    const calc = (x, ehReal) => {
        const c = Object.assign({}, x);
        c.dTot = ehReal && x.dTot != null ? x.dTot : soma(['dA', 'dE'], x);
        c.iA = soma(ris, x); c.iTot = soma(['iA', 'iE'], c);
        c.brutoDre = soma(['dTot', 'iTot'], c);
        c.liqDre = ehReal && x.liq != null ? x.liq : (c.brutoDre != null ? c.brutoDre + (x.canc || 0) : null);
        c.vmA = x.volA && x.ecoA ? x.volA / x.ecoA : null; c.vmE = x.volE && x.ecoE ? x.volE / x.ecoE : null;
        c.tarA = x.dA && x.volA ? x.dA / x.volA : null; c.tarE = x.dE && x.volE ? x.dE / x.volE : null;
        return c;
    };
    const R = calc(r, true), O = calc(o, false);
    const fmt = (x, dc) => (x == null ? '–' : x.toLocaleString('pt-BR', { minimumFractionDigits: dc, maximumFractionDigits: dc }));
    const pct = (x) => (x == null ? '–' : x.toLocaleString('pt-BR', { style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2 }));
    // [chave, rótulo, classe da linha, casas]
    const LIN = [['brutoDre', 'FATURAMENTO BRUTO', 'f-forte', 0], ['dTot', 'DIRETAS TOTAIS', 'f-forte', 0], ['dA', 'DIRETAS ÁGUA', 'f-sub', 0], ['dE', 'DIRETAS ESGOTO', 'f-sub', 0],
        ['iTot', 'INDIRETAS TOTAIS', 'f-forte', 0], ['iA', 'INDIRETA ÁGUA', 'f-forte f-it', 0]].concat(FECH_CLASSES.map(([c, rot]) => ['ri_' + c, rot, 'f-sub', 0]),
        [['iE', 'INDIRETA ESGOTO', 'f-forte f-it', 0], ['iE', 'LIGAÇÕES DE ESGOTO', 'f-sub', 0], ['ecoA', 'FAT ECONOMIAS ÁGUA', '', 0], ['ecoE', 'FAT ECONOMIAS ESGOTO', '', 0],
        ['volA', 'VOL. FAT. ÁGUA', '', 0], ['volE', 'VOL. FAT. ESGOTO', '', 0], [null], ['vmA', 'VOLUME MÉDIO DE ÁGUA', '', 2], ['vmE', 'VOLUME MÉDIO DE ESGOTO', '', 2],
        ['tarA', 'TARIFA MÉDIA DE ÁGUA', '', 2], ['tarE', 'TARIFA MÉDIA DE ESGOTO', '', 2], ['canc', 'CANCELAMENTO', 'f-forte', 0], ['liqDre', 'FATURAMENTO LÍQUIDO C/ REAJUSTE', 'f-forte', 0]]);
    const linhaDre = ([k, rot, cls, dc]) => {
        if (!k) return '<tr class="f-vazia"><td colspan="5"></td></tr>';
        const a = n(O[k]), b = n(R[k]), dif = a != null && b != null ? b - a : null, p = dif != null && a ? dif / Math.abs(a) : null;
        const ruim = dif != null && dif < -0.0001;                   // abaixo do orçado (no cancelamento: cancelou mais que o orçado)
        return `<tr class="${cls}"><td>${garEsc(rot)}</td><td class="num">${fmt(a, dc)}</td><td class="num">${fmt(b, dc)}</td>`
            + `<td class="num${ruim ? ' f-ruim' : ''}">${fmt(dif, dc)}</td><td class="num${ruim ? ' f-ruim' : ''}">${pct(p)}</td></tr>`;
    };
    const quando = salvo.atualizado ? new Date(salvo.atualizado).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '';
    const dre = `<div class="card fech-card"><h2>DRE — fechamento ${garEsc(rotMes)} — ${garEsc(nomeSup)}</h2>`
        + `<p class="nota-secao">Números do BI salvos em ${garEsc(quando)} · orçado: <b>${garEsc(fonte || '—')}</b>. Faturamento bruto = diretas + indiretas; líquido = o do BI.</p>`
        + `<div class="tabela-wrap"><table class="tabela-fech"><thead><tr><th>DRE</th><th class="num">Orçado</th><th class="num">${garEsc(rotMes)}</th><th class="num">Dif</th><th class="num">%</th></tr></thead><tbody>`
        + LIN.map(linhaDre).join('') + '</tbody></table></div></div>';
    // indiretas: R$ e eventos (com ticket médio realizado)
    const linhaInd = (rot, a, b, cls, dc) => { const dif = a != null && b != null ? b - a : null, p = dif != null && a ? dif / a : null;
        return `<tr class="${cls || ''}"><td>${garEsc(rot)}</td><td class="num">${fmt(a, dc)}</td><td class="num">${fmt(b, dc)}</td><td class="num${dif < -0.0001 ? ' f-ruim' : ''}">${fmt(dif, dc)}</td><td class="num${dif < -0.0001 ? ' f-ruim' : ''}">${pct(p)}</td></tr>`; };
    const cabInd = (t1) => `<thead><tr><th>${t1}</th><th class="num">Orçado</th><th class="num">${garEsc(rotMes)}</th><th class="num">Dif</th><th class="num">%</th></tr></thead>`;
    const indR = `<div class="card fech-card"><h2>Indiretas — valor (R$) — ${garEsc(rotMes)} — ${garEsc(nomeSup)}</h2><div class="tabela-wrap"><table class="tabela-fech">${cabInd('Classe')}<tbody>`
        + FECH_CLASSES.map(([c, rot]) => linhaInd(rot, n(O['ri_' + c]), n(R['ri_' + c]), 'f-sub', 0)).join('')
        + linhaInd('INDIRETA ÁGUA', O.iA, R.iA, 'f-forte f-it', 0) + linhaInd('LIGAÇÕES DE ESGOTO', n(O.iE), n(R.iE), 'f-sub', 0)
        + linhaInd('INDIRETAS TOTAIS', O.iTot, R.iTot, 'f-forte', 0) + '</tbody></table></div></div>';
    const evR = (c) => n(r['ev_' + c]), evO = (c) => n(ev[c === 'LNE' ? 'iE' : 'ri_' + c]);
    const ticket = (c) => { const val = c === 'LNE' ? r.iE : r['ri_' + c], q = evR(c); return val != null && q ? val / q : null; };
    const classesEv = FECH_CLASSES.concat([['LNE', 'LIGAÇÕES DE ESGOTO']]);
    const indE = `<div class="card fech-card"><h2>Indiretas — eventos faturados — ${garEsc(rotMes)} — ${garEsc(nomeSup)}</h2>`
        + `<p class="nota-secao">Orçado em eventos: planilha de eventos do orçado SUP (quando houver). Ticket médio = valor ÷ eventos do BI.</p>`
        + `<div class="tabela-wrap"><table class="tabela-fech"><thead><tr><th>Classe</th><th class="num">Orçado</th><th class="num">${garEsc(rotMes)}</th><th class="num">Dif</th><th class="num">%</th><th class="num">Ticket médio (R$)</th></tr></thead><tbody>`
        + classesEv.map(([c, rot]) => linhaInd(rot, evO(c), evR(c), 'f-sub', 0).replace('</tr>', `<td class="num">${fmt(ticket(c), 2)}</td></tr>`)).join('')
        + (() => { const tq = classesEv.reduce((t, [c]) => t + (evR(c) || 0), 0), to = classesEv.some(([c]) => evO(c) != null) ? classesEv.reduce((t, [c]) => t + (evO(c) || 0), 0) : null;
            return linhaInd('TOTAL (soma das classes)', to, tq || null, 'f-forte', 0).replace('</tr>', `<td class="num">${fmt(tq ? (R.iTot || 0) / tq : null, 2)}</td></tr>`); })()
        + '</tbody></table></div></div>';
    alvo.innerHTML = dre + indR + indE;
}
var syncFechamento = criaSync('fechamento', 'Fechamento', () => fechMapa,
    (m) => { fechMapa = m; try { localStorage.setItem(FECH_LS, JSON.stringify(fechMapa)); } catch (e) {} },
    () => fechDesenhar(),
    () => !!(document.activeElement && document.activeElement.classList && document.activeElement.classList.contains('fech-in')));

// ===== Andamento do mês (aba Indiretas): realizado × o que deveria estar no dia útil =====
// O Python manda os dados em data-ritmo (dias úteis do mês, dia útil automático pela data D-1, orçados de cada planilha e
// realizado em R$ e eventos); aqui as duas tabelas são montadas e refeitas a cada filtro do quadro.
// Filtros (lembrados neste navegador): orçado (padrão: o orçado SUP), dia útil de referência (automático por padrão; um escolhido
// à mão vale só para aquele mês) e Cortes pelos dias úteis normais ou só pelos dias de corte.
const RITMO_LS = 'faturamento_ind_ritmo';
let ritmoPref = { fonte: '', cortes: 'uteis', dia: {} };
try { ritmoPref = Object.assign(ritmoPref, JSON.parse(localStorage.getItem(RITMO_LS) || '{}') || {}); } catch (e) { /* sem armazenamento */ }
function ritmoSalva() { try { localStorage.setItem(RITMO_LS, JSON.stringify(ritmoPref)); } catch (e) { /* ignora */ } }
const RITMO_FILHOS = { iA: ['ri_CORTE', 'ri_RELIGAÇÃO', 'ri_LNA', 'ri_SANÇÃO', 'ri_OUTROS'], tot: ['iA', 'iE'] };
function ritmoFmt(v, ev, compacto) {
    if (v == null || !isFinite(v)) return '-';
    if (ev) return Math.round(v).toLocaleString('pt-BR');
    if (compacto) return 'R$ ' + (Math.abs(v) >= 1e6 ? (v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' mi'
        : (v / 1e3).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' mil');
    return 'R$ ' + Math.round(v).toLocaleString('pt-BR');
}
const ritmoCor = (at) => (at == null ? '' : at >= 1 ? 'ritmo-ok' : at >= 0.9 ? 'ritmo-atencao' : 'ritmo-baixo');
// contas de uma tabela: linhas simples pelo próprio orçado; Fat. de água - Indireto e Total somam as linhas de baixo.
// fcs: {linha: {fc, man}} = forecast da aba Forecast/Indiretas (man = ajustado à mão: ✎ ou meta 🎯).
// Com "Considerar o forecast" (fcOn), a linha com forecast ajustado à mão desconta esse forecast do que precisa por dia útil
// e a Situação mostra o fechamento por ele; linha com forecast automático (o próprio ritmo) fica igual.
function ritmoContas(linhas, fonte, n, tot, nCorte, totCorte, soCorte, ev, fcs, fcOn) {
    const pre = ev ? 'ev_' : '', porK = {};
    const simples = (l) => {
        const o = l.orc[fonte], r = l.real || 0, corte = soCorte && l.k === pre + 'ri_CORTE';
        const nn = corte ? nCorte : n, tt = corte ? totCorte : tot, f = (fcs && fcs[l.k]) || {}, fc = f.fc == null ? null : f.fc, man = !!f.man;
        const base = { o, r, ritmo: nn ? r / nn : null, proj: nn ? r / nn * tt : null, falta: tt - nn, fc, man, fech: r + (fc || 0) };
        if (o == null) return { ...base, esp: null, prec: null, cob: false };
        const desconta = fcOn && man ? (fc || 0) : 0;
        return { ...base, esp: tt ? o * nn / tt : null, prec: tt - nn > 0 ? Math.max(o - r - desconta, 0) / (tt - nn) : null,
                 cob: r >= o || (fcOn && man && base.fech >= o) };
    };
    const soma = (k) => {
        if (porK[k]) return porK[k];
        const l = linhas.find((x) => x.k === pre + k);
        const filhos = RITMO_FILHOS[k];
        if (!filhos) return (porK[k] = l ? simples(l) : null);
        const fs = filhos.map(soma).filter(Boolean), s = (c) => (fs.some((x) => x[c] != null) ? fs.reduce((a, x) => a + (x[c] || 0), 0) : null);
        const o = l ? l.orc[fonte] : null, r = l ? l.real || 0 : 0;
        const comOrc = fs.filter((x) => x.o != null && x.o > 0);
        return (porK[k] = { o: o != null ? o : s('o'), r, esp: s('esp'), ritmo: s('ritmo'), prec: s('prec'), proj: s('proj'), falta: tot - n,
                            fc: s('fc'), fech: r + (s('fc') || 0), man: fs.some((x) => x.man), filhos: true,
                            cob: comOrc.length > 0 && comOrc.every((x) => x.cob) });
    };
    return linhas.map((l) => ({ l, c: soma(l.k.replace(/^ev_/, '')) }));
}
function ritmoTabela(D, linhas, fonte, n, nCorte, soCorte, ev, fcs, fcOn) {
    const tot = D.dias.length, totCorte = D.dias.filter((d) => d[1]).length;
    // eventos por dia útil podem ser poucos: uma casa decimal (1,4 por dia) em vez de arredondar para 1
    const Fd = (v) => (ev && v != null && isFinite(v) ? v.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : ritmoFmt(v, ev));
    const F = (v) => ritmoFmt(v, ev), Fc = (v) => ritmoFmt(v, ev, true), P = (v) => (v == null || !isFinite(v) ? '-' : Math.round(v * 100) + '%');
    const colFc = !fcOn;                     // chave desligada: as contas ficam pelo ritmo e o forecast aparece em duas colunas
    const cab = `<tr><th>Classe</th><th>Orçado<br>do mês</th><th class="ritmo-dia">Esperado até<br>o ${n}º dia útil</th><th>Realizado</th>`
        + (colFc ? '<th class="ritmo-fc">Forecast</th><th class="ritmo-fc">Real. +<br>Forecast</th>' : '')
        + '<th class="ritmo-dia">Diferença</th><th class="ritmo-dia">% do<br>esperado</th><th>Faz por<br>dia útil</th>'
        + `<th>Precisa por dia útil<br><small>faltam ${tot - n}</small></th><th class="ritmo-sit">Situação</th></tr>`;
    const corpo = ritmoContas(linhas, fonte, n, tot, nCorte, totCorte, soCorte, ev, fcs, fcOn).map(({ l, c }) => {
        const at = c.esp ? c.r / c.esp : null, cls = ritmoCor(at);
        let sit = '';
        if (c.o != null && c.o > 0) {
            const pf = c.fech / c.o, lapis = c.man ? ' ✎' : '';
            if (c.r >= c.o) sit = '<span class="ritmo-ok">orçado do mês já batido</span>';
            else if (fcOn && c.man && c.cob) sit = `<span class="ritmo-ok">orçado coberto pelo forecast${lapis}: fecha com ${Fc(c.fech)} (${P(pf)})</span>`;
            else if (fcOn && c.man) sit = `<span class="${ritmoCor(pf)}">pelo forecast${lapis} fecha com ${Fc(c.fech)} (${P(pf)} do orçado)</span>`;
            else if (c.falta <= 0) sit = `<span class="ritmo-baixo">fechou em ${P(c.r / c.o)} do orçado</span>`;
            else if (at != null && at >= 1) sit = `<span class="ritmo-ok">no ritmo: fecha o mês com ${Fc(c.proj)}</span>`;
            else sit = `<span class="${cls}">no ritmo atual fecha com ${Fc(c.proj)} (${P(c.proj / c.o)} do orçado)</span>`;
        }
        const dif = c.esp != null ? c.r - c.esp : null;
        const corte = soCorte && l.k.endsWith('ri_CORTE') ? ' <small class="ritmo-tag" title="Esperado e ritmo pelos dias de corte">dias de corte</small>' : '';
        const precTxt = c.prec == null ? '-' : (c.o != null && (c.r >= c.o || (c.prec === 0 && fcOn && c.man))) ? '—' : Fd(c.prec);
        const fcCel = colFc ? `<td class="num">${c.fc == null ? '-' : F(c.fc)}${c.man && !c.filhos ? ' <small class="ritmo-tag" title="Forecast ajustado à mão na aba Forecast / Indiretas">✎</small>' : ''}</td>`
            + `<td class="num"><b>${c.fc == null ? '-' : F(c.fech)}</b></td>` : '';
        return `<tr class="${l.forte ? 'dre-forte' : 'dre-abertura'}"><td class="dre-rotulo">${String(l.rot).replace(/&/g, '&amp;').replace(/</g, '&lt;')}${corte}</td><td class="num">${F(c.o)}</td>`
            + `<td class="num">${F(c.esp)}</td><td class="num"><b>${F(c.r)}</b></td>${fcCel}`
            + `<td class="num ${dif == null ? '' : dif >= 0 ? 'ritmo-ok' : 'ritmo-baixo'}">${dif == null ? '-' : (dif > 0 ? '+' : dif < 0 ? '−' : '') + F(Math.abs(dif))}</td>`
            + `<td class="num"><span class="ritmo-pct ${cls}">${P(at)}</span></td><td class="num">${Fd(c.ritmo)}</td>`
            + `<td class="num">${precTxt}</td><td class="ritmo-sit">${sit}</td></tr>`;
    }).join('');
    return `<div class="tabela-wrap"><table class="tabela-dre ritmo-tabela"><thead>${cab}</thead><tbody>${corpo}</tbody></table></div>`;
}
// forecast de cada linha das tabelas de Indiretas do mesmo quadro (valores e eventos): o que está na tela, editado ou automático
function ritmoForecasts(card) {
    const bloco = card.closest('.sup-bloco'), r = {};
    if (!bloco) return r;
    bloco.querySelectorAll('table.tabela-previsao tbody tr[data-k]').forEach((tr) => {
        const tab = tr.closest('table'), k = tr.dataset.k;
        if (!PREV_BASICAS.includes(k) || typeof prevLinhaAgora !== 'function') return;
        const a = prevLinhaAgora(tab, tr, k);
        r[k] = { fc: a.fc, man: prevEdicoes[prevChave(tab, k)] !== undefined || prevEdicoes[prevChaveMeta(tab, k)] !== undefined };
    });
    return r;
}
function ritmoDesenhar(card) {
    let D; try { D = JSON.parse(card.dataset.ritmo); } catch (e) { return; }
    const e = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    const tot = D.dias.length, auto = Math.min(D.auto, tot);
    const fonte = D.fontes.includes(ritmoPref.fonte) ? ritmoPref.fonte : D.padrao;
    const manual = ritmoPref.dia[D.ref], n = manual >= 1 && manual <= tot ? manual : auto, soCorte = ritmoPref.cortes === 'corte';
    const nCorte = D.dias.slice(0, n).filter((d) => d[1]).length, fcOn = ritmoPref.fc !== false;    // chave começa ligada
    const dm = (iso) => iso.slice(8, 10) + '/' + iso.slice(5, 7);
    const quadros = D.dias.map((d, i) => `<i class="${i < n ? 'ritmo-passou' : ''}${d[1] ? '' : ' ritmo-sem-corte'}" title="${i + 1}º dia útil · ${dm(d[0])}${d[1] ? '' : ' (sem corte)'}"></i>`).join('');
    const opDia = `<option value="">Automático (${auto}º · dados até ${dm(D.corte)})</option>`
        + D.dias.map((d, i) => `<option value="${i + 1}"${manual === i + 1 ? ' selected' : ''}>${i + 1}º dia útil (${dm(d[0])})</option>`).join('');
    const opF = D.fontes.map((f) => `<option value="${e(f)}"${f === fonte ? ' selected' : ''}>${e(f)}${f === D.padrao ? ' (padrão)' : ''}</option>`).join('');
    card.querySelector('.ritmo-barra').innerHTML = `<span class="ritmo-dias" aria-hidden="true">${quadros}</span>`
        + `<span class="ritmo-resumo"><b>${n}º</b> de ${tot} dias úteis · ${n < tot ? `faltam ${tot - n}` : 'mês completo'} · dados até ${dm(D.corte)} (D-1)`
        + `${manual ? ' · <b class="ritmo-manual">dia útil escolhido à mão</b>' : ''} · orçado ${e(fonte || '-')}${soCorte ? ' · Cortes pelos dias de corte' : ''}`
        + `${fcOn ? ' · considerando o forecast ajustado à mão (✎)' : ''}</span>`
        + '<span class="ritmo-filtros">'
        + `<label class="ritmo-chave" title="Ligada: Precisa por dia útil e Situação consideram o forecast ajustado à mão na aba Forecast / Indiretas. Desligada: contas pelo ritmo, com as colunas Forecast e Real. + Forecast."><input type="checkbox" class="ritmo-sel" data-campo="fc"${fcOn ? ' checked' : ''}> Considerar o forecast</label>`
        + `<label>Orçado <select class="ritmo-sel" data-campo="fonte">${opF}</select></label>`
        + `<label>Dia útil de referência <select class="ritmo-sel" data-campo="dia">${opDia}</select></label>`
        + `<label>Cortes <select class="ritmo-sel" data-campo="cortes"><option value="uteis">dias úteis normais</option>`
        + `<option value="corte"${soCorte ? ' selected' : ''}>só os dias de corte (${D.dias.filter((d) => d[1]).length})</option></select></label></span>`;
    if (!D.fontes.length) card.querySelector('.ritmo-barra').insertAdjacentHTML('beforeend', '<span class="ritmo-baixo">Sem planilha de orçado na pasta.</span>');
    const fcs = ritmoForecasts(card);
    card.querySelector('.ritmo-fin').innerHTML = ritmoTabela(D, D.fin, fonte, n, nCorte, soCorte, false, fcs, fcOn);
    card.querySelector('.ritmo-ev').innerHTML = ritmoTabela(D, D.ev, fonte, n, nCorte, soCorte, true, fcs, fcOn);
    card.querySelectorAll('.ritmo-sel').forEach((s) => s.addEventListener('change', () => {
        const c = s.dataset.campo;
        if (c === 'dia') { if (s.value) ritmoPref.dia[D.ref] = +s.value; else delete ritmoPref.dia[D.ref]; }
        else if (c === 'fc') ritmoPref.fc = s.checked;
        else ritmoPref[c] = s.value;
        ritmoSalva(); document.querySelectorAll('.ritmo-card[data-ritmo]').forEach(ritmoDesenhar);
    }));
}
document.addEventListener('DOMContentLoaded', () => document.querySelectorAll('.ritmo-card[data-ritmo]').forEach(ritmoDesenhar));
// forecast editado (aqui, na aba Forecast ou pela pasta compartilhada): o quadro refaz as contas
document.addEventListener('forecast-recalculado', () => document.querySelectorAll('.ritmo-card[data-ritmo]').forEach(ritmoDesenhar));

// ===== Slides da apresentação (PowerPoint com tabelas editáveis, no modelo da apresentação de resultados) =====
// Cada tabela é lida da tela célula a célula (texto, negrito, alinhamento e a cor de situação) e vai para o site, que monta o
// .pptx com o python-pptx: DRE, Análise de Garantia, Andamento do mês (R$ e eventos) e Indiretas + Plano de ação.
const SL_COR = { c2560c: 'C2560C', '9c0006': '9C0006', '166534': '166534', '15803d': '166534', '1f8a70': '166534', '9a3412': '9A3412',
                 e8710a: 'C2560C', c2410c: 'C2560C', b42318: '9C0006' };
const SL_FUNDO = { ffc7ce: ['FFC7CE', '9C0006'], dcfce7: ['DCFCE7', '166534'], ffedd5: ['FFEDD5', '9A3412'], ffe4d5: ['FFC7CE', '9C0006'] };
function slHex(cor) {
    const m = String(cor || '').match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/);
    if (!m || (m[4] !== undefined && +m[4] === 0)) return null;
    return [m[1], m[2], m[3]].map((v) => (+v).toString(16).padStart(2, '0')).join('');
}
function slTexto(el) {
    const c = el.cloneNode(true);
    c.querySelectorAll('br').forEach((b) => b.replaceWith('\n'));
    c.querySelectorAll('button, .btn-prev-linha, script').forEach((b) => b.remove());
    return c.textContent.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter((l, i, a) => l || a.length === 1).join('\n');
}
function slCelula(td) {
    const st = getComputedStyle(td);
    const t = slTexto(td), al = /right|end/.test(st.textAlign) ? 'r' : /center/.test(st.textAlign) ? 'c' : 'l';
    const unico = td.children.length === 1 && td.children[0].textContent.trim() === td.textContent.trim() ? td.children[0] : null;
    const pesado = (el) => parseInt(getComputedStyle(el).fontWeight, 10) >= 600;
    const cel = { t, al, b: pesado(td) || (!!unico && pesado(unico)) };
    const pilula = td.querySelector('.ritmo-pct, .gar-sit');
    const fundo = slHex((pilula && pilula.textContent.trim() === t ? getComputedStyle(pilula) : st).backgroundColor);
    if (fundo && SL_FUNDO[fundo]) { cel.fundo = SL_FUNDO[fundo][0]; cel.cor = SL_FUNDO[fundo][1]; return cel; }
    const cor = slHex(getComputedStyle(unico || td).color);
    if (cor && SL_COR[cor]) cel.cor = SL_COR[cor];
    return cel;
}
// tabela → {linhas: [{tipo: cab|corpo|forte|total|principal, cels: [{t, al, b, cor, fundo, cs}]}]}
// opcoes.tipoLinha(tr, i, ultima) devolve o tipo da linha do corpo; colunas e linhas escondidas não entram
function slTabela(tab, opcoes = {}) {
    if (!tab) return null;
    const vis = (el) => getComputedStyle(el).display !== 'none' && !el.hidden;
    const linhas = [];
    const corpo = Array.from(tab.querySelectorAll('tbody tr')).filter((tr) => vis(tr) && !tr.classList.contains('dre-vazia') && !tr.classList.contains('prev-oculta'));
    Array.from(tab.querySelectorAll('thead tr')).filter(vis).forEach((tr) => {
        const cels = Array.from(tr.cells).filter(vis).map((th) => ({ ...slCelula(th), b: true, cs: th.colSpan > 1 ? th.colSpan : undefined }));
        if (cels.length) linhas.push({ tipo: 'cab', cels });
    });
    corpo.forEach((tr, i) => {
        const cels = Array.from(tr.cells).filter(vis).map((td) => ({ ...slCelula(td), cs: td.colSpan > 1 ? td.colSpan : undefined }));
        if (!cels.length || (cels.length === 1 && !cels[0].t)) return;
        const tipo = opcoes.tipoLinha ? opcoes.tipoLinha(tr, i, i === corpo.length - 1) : 'corpo';
        // nas linhas fortes / total, o negrito da linha vale para todas as células
        linhas.push({ tipo, cels });
    });
    return { linhas };
}
// Justificativas do painel (card do Resumo) → quadro de texto do slide DRE: água, esgoto e observações gerais, por grupo.
// Com uma superintendência escolhida, só os grupos dela. Negrito do texto vai junto. [[texto, negrito], ...] por parágrafo.
function slParagrafos(el, prefixo) {
    const pars = [[]];
    const novo = () => { if (pars[pars.length - 1].length) pars.push([]); };
    const anda = (n, b) => {
        if (n.nodeType === 3) { const t = n.textContent.replace(/\s+/g, ' '); if (t.trim() || pars[pars.length - 1].length) pars[pars.length - 1].push([t, b]); return; }
        if (n.nodeType !== 1 || n.matches('button, script, style, img')) return;
        if (n.tagName === 'BR') { novo(); return; }
        const bloco = /^(P|DIV|LI|UL|OL|H\d)$/.test(n.tagName);
        if (bloco) novo();
        const negrito = b || /^(B|STRONG)$/.test(n.tagName) || parseInt(n.style.fontWeight, 10) >= 600;
        n.childNodes.forEach((c) => anda(c, negrito));
        if (bloco) novo();
    };
    el.childNodes.forEach((c) => anda(c, false));
    return pars.map((par) => {
        const p = par.slice();
        if (p.length) { p[0] = [p[0][0].replace(/^\s+/, ''), p[0][1]]; p[p.length - 1] = [p[p.length - 1][0].replace(/\s+$/, ''), p[p.length - 1][1]]; }
        return p.filter(([t]) => t);
    }).filter((p) => p.length).map((p, i) => (prefixo && i === 0 ? [[prefixo, true]].concat(p) : p));
}
function slJustificativas(sup) {
    const lista = document.getElementById('lista-justificativas');
    if (!lista) return { secoes: [] };
    let mapa = {};
    try { mapa = JSON.parse(document.getElementById('info-filtros').textContent).grupoSup || {}; } catch (e) { mapa = {}; }
    const supDe = (g) => { const k = Object.keys(mapa).find((x) => normGrupo(x) === normGrupo(g)); return k ? mapa[k] : null; };
    const secoes = { agua: [], esgoto: [], geral: [] };
    lista.querySelectorAll('.jg').forEach((b) => {
        const g = b.dataset.grupo || '';
        if (g && sup && sup !== 'TODAS' && supDe(g) && supDe(g) !== sup) return;
        ['agua', 'esgoto'].forEach((serv) => {
            const txt = b.querySelector(`[data-serv="${serv}"] .jg-txt`);
            if (!txt) return;
            secoes[g ? serv : 'geral'].push(...slParagrafos(txt, g ? `Grupo ${g}: ` : ''));
        });
    });
    const titulos = { agua: 'Faturamento Direto Água', esgoto: 'Faturamento Direto Esgoto', geral: 'Observações gerais' };
    return { secoes: Object.keys(titulos).filter((k) => secoes[k].length).map((k) => ({ titulo: titulos[k], pars: secoes[k] })) };
}
const slForte = (tr) => tr.classList.contains('dre-forte') || tr.classList.contains('linha-total') || tr.classList.contains('linha-media');
async function slidesSpec(semDiv) {
    // valor ainda sendo digitado (forecast, meta 🎯 ou justificativa): confirma antes de ler a tela, e refaz as contas do forecast
    const ativo = document.activeElement;
    if (ativo && ativo !== document.body && ativo.closest && ativo.closest('.prev-edit, .prev-meta-edit, .jg-txt')) ativo.blur();
    prevRecalcularTodas();
    const sup = ESTADO.sup, mes = ESTADO.mes;
    const nomeMes = ((document.querySelector('#selMes option[value="' + mes + '"]') || {}).textContent || mes || '').trim();
    const supNome = supDoPainel() === 'LESTE' ? 'Leste' : 'Interior';
    const bloco = document.querySelector(`#view-indiretas .sup-bloco[data-sup="${sup}"][data-mes="${mes}"]`);
    const card = bloco && bloco.querySelector('.ritmo-card');
    let D = null; try { D = card ? JSON.parse(card.dataset.ritmo) : null; } catch (e) { D = null; }
    const corte = D && D.corte ? D.corte.split('-').reverse().join('/') : new Date(Date.now() - 864e5).toLocaleDateString('pt-BR');
    const tab = (t, fonte, cabFonte, tipoLinha, extra) => {
        const r = slTabela(t, { tipoLinha }); return r && r.linhas.length > 1 ? { tipo: 'tabela', fonte, cab_fonte: cabFonte, ...r, ...(extra || {}) } : null;
    };
    const slides = [];
    // 1. DRE: a tabela do Forecast sem a coluna Forecast, com o quadro de texto do modelo à direita
    const tDre = document.querySelector(`#view-forecast .prev-bloco[data-sup="${sup}"] table.tabela-previsao`);
    if (tDre) {
        const tinha = tDre.classList.contains('prev-sem-forecast'); tDre.classList.add('prev-sem-forecast');
        const t = tab(tDre, 8.5, 8, (tr) => (slForte(tr) ? 'forte' : 'corpo'));
        if (!tinha) tDre.classList.remove('prev-sem-forecast');
        if (t) slides.push({ titulo: 'DRE', largura: 7.55, texto_dre: slJustificativas(sup), itens: [t] });
    }
    // 2. Análise de Garantia: os cartões, o Resumo e o quadro por grupo (como o print, sem vazamento, vistoria e sem retorno)
    try {
        const [g] = await printItens(semDiv ? 'garantia-sem-div' : 'garantia');
        if (g) {
            const tmp = document.createElement('div'); tmp.style.cssText = 'position:absolute; left:-20000px; top:0; width:1400px;';
            tmp.appendChild(g); document.body.appendChild(tmp);
            const itens = [];
            const kpis = Array.from(g.querySelectorAll('.gar-kpi')).map((k) => ({ rot: (k.querySelector('span') || {}).textContent || '',
                val: (k.querySelector('b') || {}).textContent || '', nota: (k.querySelector('small') || {}).textContent || '' }));
            if (kpis.length) itens.push({ tipo: 'kpis', cards: kpis });
            Array.from(g.querySelectorAll('table')).forEach((t, i) => {
                if (i) {
                    let h = t.closest('.tabela-wrap') || t; h = h.previousElementSibling;
                    while (h && !/^H\d$/.test(h.tagName) && !h.classList.contains('gar-sub-tit')) h = h.previousElementSibling;
                    itens.push({ tipo: 'sub', t: h ? h.textContent.trim() : 'Por grupo' });
                }
                const x = tab(t, i ? 9.5 : 10.5, i ? 9.5 : 10.5, (tr, j, ultima) => (ultima && /total/i.test(tr.cells[0] ? tr.cells[0].textContent : '') ? (i ? 'total' : 'principal') : slForte(tr) ? 'forte' : 'corpo'));
                if (x) itens.push(x);
            });
            tmp.remove();
            if (itens.length) slides.push({ titulo: 'Análise de Garantia', itens });
        }
    } catch (e) { console.warn('Slides: garantia indisponível', e); }
    // 3 e 4. Andamento do mês (R$ e eventos): faixa dos dias úteis e a tabela, como está na tela (com ou sem o forecast)
    if (card) {
        const dias = Array.from(card.querySelectorAll('.ritmo-dias i')).map((d, i) => ({ n: i + 1, passou: d.classList.contains('ritmo-passou') }));
        const res = card.querySelector('.ritmo-resumo'), txt = res ? res.textContent.replace(/\s+/g, ' ').trim() : '';
        const m = txt.match(/^(\S+)(.*)$/), partes = m ? [[m[1], true, '1A2740'], [m[2], false, '176B9C']] : [[txt, false, '176B9C']];
        [['.ritmo-fin', 'Realizado × esperado no dia útil'], ['.ritmo-ev', 'Eventos faturados — realizado × esperado no dia útil']].forEach(([sel, sub]) => {
            const t = tab(card.querySelector(sel + ' table'), 10.5, 10, (tr, j, ultima) => (ultima ? 'total' : slForte(tr) ? 'forte' : 'corpo'));
            if (t) slides.push({ titulo: 'Faturamento Indireto — Andamento do Mês', itens: [
                { tipo: 'sub', t: `${sub} — ${nomeMes}`, cor: '394D73' }, { tipo: 'dias', dias, texto_partes: partes }, t] });
        });
    }
    // 5. Indiretas (R$, sem a coluna Forecast) e o plano de ação do mês
    const tInd = bloco && bloco.querySelector('table.tabela-previsao');
    if (tInd) {
        const tinha = tInd.classList.contains('prev-sem-forecast'); tInd.classList.add('prev-sem-forecast');
        const itens = [tab(tInd, 9.5, 9, (tr, j, ultima) => (ultima ? 'total' : slForte(tr) ? 'forte' : 'corpo'))].filter(Boolean);
        if (!tinha) tInd.classList.remove('prev-sem-forecast');
        const plano = document.querySelector('#plano-card.tem-dados #planoTabela');
        const tp = plano && tab(plano, 8, 8);
        if (tp) {
            // como no modelo: projeto em negrito no centro, textos longos (onde, como) à esquerda
            tp.linhas.forEach((l) => { if (l.tipo === 'cab') return;
                l.cels.forEach((c, i) => { if (i && String(c.t || '').length > 24) c.al = 'l'; });
                if (l.cels[0]) { l.cels[0].b = true; l.cels[0].cor = '1A2740'; l.cels[0].al = 'c'; } });
            itens.push({ tipo: 'sub', t: 'Plano de ação' }, tp);
        }
        if (itens.length) slides.push({ titulo: 'Faturamento Indireto e Plano de Ação', itens });
    }
    return { sup: supNome, mes: nomeMes, atualizado: `Dados atualizados até ${corte}`, slides };
}
async function gerarSlides(semDiv) {
    printAviso('Montando os slides…');
    let spec;
    try { spec = await slidesSpec(semDiv); } catch (e) { printAviso('Não foi possível montar os slides: ' + e.message, 7000); return; }
    if (!spec.slides.length) { printAviso('Nada para colocar nos slides com os filtros da tela.', 6000); return; }
    let fn = null; try { fn = window.parent && window.parent !== window ? window.parent.baixarSlidesSite : null; } catch (e) { fn = null; }
    if (typeof fn !== 'function') { printAviso('Os slides são gerados pelo site do painel (com a análise carregada). Abra o relatório pelo site.', 7000); return spec; }
    printAviso('Gerando os slides (PowerPoint)… na primeira vez demora um pouco mais.');
    const r = await fn(spec);
    printAviso(r && r.erro ? r.erro : `Slides baixados: ${spec.slides.length} slide(s) no modelo da apresentação.`, 7000);
    return spec;
}

// ===== Faturamento por projeto (frente de serviço) =====
// DRE: acordeão — a linha da classe (▸ RI Cortes/Recorte…) abre e fecha os projetos dela; "Abrir todas" / "Fechar todas".
// Indiretas: clicar no projeto abre as equipes dele.
function dreAcord(tr, abrir) {
    const tab = tr.closest('table'), k = tr.dataset.acord;
    if (abrir === undefined) abrir = tr.getAttribute('aria-expanded') !== 'true';
    tab.querySelectorAll(`tr.dre-projeto[data-de="${k}"]`).forEach((x) => { x.hidden = !abrir; });
    tr.setAttribute('aria-expanded', abrir ? 'true' : 'false');
    const s = tr.querySelector('.acord-seta'); if (s) s.textContent = abrir ? '▾' : '▸';
}
function projAlterna(tr) {
    const i = tr.dataset.proj, tab = tr.closest('table'), abrir = tr.querySelector('.dre-rotulo').textContent.startsWith('▸');
    tab.querySelectorAll(`tr.proj-equipe[data-de="${i}"]`).forEach((x) => { x.hidden = !abrir; });
    const r = tr.querySelector('.dre-rotulo'); r.textContent = r.textContent.replace(/^[▸▾] /, abrir ? '▾ ' : '▸ ');
}
document.addEventListener('click', (e) => {
    if (!e.target.closest) return;
    const a = e.target.closest('tr.dre-acord'); if (a) { dreAcord(a); return; }
    const t = e.target.closest('.dre-acord-todos');
    if (t) { const card = t.closest('.card'); card.querySelectorAll('tr.dre-acord').forEach((x) => dreAcord(x, t.dataset.abrir === '1')); return; }
    const tr = e.target.closest('.proj-tabela tr.proj-linha[tabindex]'); if (tr) projAlterna(tr);
});
document.addEventListener('keydown', (e) => {
    if ((e.key !== 'Enter' && e.key !== ' ') || !e.target.closest) return;
    const a = e.target.closest('tr.dre-acord'); if (a) { e.preventDefault(); dreAcord(a); return; }
    const tr = e.target.closest('.proj-tabela tr.proj-linha[tabindex]'); if (tr) { e.preventDefault(); projAlterna(tr); }
});

// ===== DRE histórico (aba "DRE histórico"): realizado por cidade × mês, somado nas cidades marcadas =====
// [chave, rótulo, formato, pai]: o pai abre/fecha as linhas de baixo. Formatos: moeda | num | dec
const DH_LINHAS = [
    ['bruto', '(+) Faturamento Bruto', 'moeda', null],
    ['dTot', 'Faturamento Direto', 'moeda', 'bruto'],
    ['dA', 'Faturamento Direto de Água', 'moeda', 'dTot'],
    ['dE', 'Faturamento Direto de Esgoto', 'moeda', 'dTot'],
    ['iA', 'Faturamento Indireto de Água', 'moeda', 'bruto'],
    ['ri_CORTE', 'RI Cortes/Recorte', 'moeda', 'iA'],
    ['ri_RELIGAÇÃO', 'RI Religações', 'moeda', 'iA'],
    ['ri_LNA', 'RI Ligações - Água', 'moeda', 'iA'],
    ['ri_SANÇÃO', 'RI Fiscalização', 'moeda', 'iA'],
    ['ri_OUTROS', 'Demanda Cliente', 'moeda', 'iA'],
    ['iE', 'Faturamento Indireto de Esgoto', 'moeda', 'bruto'],
    ['canc', '(−) Cancelamentos', 'moeda', null],
    ['liq', '(=) Faturamento Líquido', 'moeda', null],
    ['indA', 'Indicadores de Água', 'titulo', null],
    ['ecoA', 'Economias Faturadas de Água', 'num', 'indA'],
    ['volA', 'Volume Faturado de Água (m³)', 'num', 'indA'],
    ['vmA', 'Volume Médio de Água (m³/economia)', 'dec', 'indA'],
    ['tarA', 'Tarifa Média de Água (R$/m³)', 'dec', 'indA'],
    ['tickA', 'Ticket Médio de Água (R$/economia)', 'dec', 'indA'],
    ['indE', 'Indicadores de Esgoto', 'titulo', null],
    ['ecoE', 'Economias Faturadas de Esgoto', 'num', 'indE'],
    ['volE', 'Volume Faturado de Esgoto (m³)', 'num', 'indE'],
    ['vmE', 'Volume Médio de Esgoto (m³/economia)', 'dec', 'indE'],
    ['tarE', 'Tarifa Média de Esgoto (R$/m³)', 'dec', 'indE'],
    ['tickE', 'Ticket Médio de Esgoto (R$/economia)', 'dec', 'indE'],
];
const DH = { dados: null, sup: null, cidades: null, abertos: new Set(['bruto', 'dTot', 'iA', 'indA', 'indE']) };
const DH_MES = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
const dhRotuloMes = (ref) => DH_MES[+ref.slice(0, 2) - 1] + '/' + ref.slice(3);

function dhIniciar() {
    if (DH.dados) return true;
    const el = document.getElementById('dhDados');
    if (!el) return false;
    try { DH.dados = JSON.parse(el.textContent); } catch (e) { return false; }
    const m = DH.dados.meses, opc = (sel, i) => { sel.innerHTML = m.map((r, k) => `<option value="${k}">${dhRotuloMes(r)}</option>`).join(''); sel.value = String(i); };
    opc(document.getElementById('dhDe'), Math.max(0, m.length - 12));
    opc(document.getElementById('dhAte'), m.length - 1);
    ['dhDe', 'dhAte', 'dhModo'].forEach((id) => document.getElementById(id).addEventListener('change', dhDesenhar));
    const btn = document.getElementById('dhBtnCid'), lista = document.getElementById('dhListaCid');
    btn.addEventListener('click', () => { lista.hidden = !lista.hidden; btn.setAttribute('aria-expanded', String(!lista.hidden)); });
    document.addEventListener('click', (e) => { if (!lista.hidden && !e.target.closest('.dh-cidades')) { lista.hidden = true; btn.setAttribute('aria-expanded', 'false'); } });
    lista.addEventListener('change', (e) => {
        const caixas = Array.from(lista.querySelectorAll('.dh-cid'));
        if (e.target.id === 'dhTodas') caixas.forEach((c) => { c.checked = e.target.checked; });
        DH.cidades = new Set(caixas.filter((c) => c.checked).map((c) => c.value));
        dhDesenhar();
    });
    document.getElementById('dhAbrir').addEventListener('click', () => { DH_LINHAS.forEach(([k]) => DH.abertos.add(k)); dhDesenhar(); });
    document.getElementById('dhFechar').addEventListener('click', () => { DH.abertos.clear(); dhDesenhar(); });
    document.getElementById('dhCsv').addEventListener('click', dhBaixar);
    document.getElementById('dhTabela').addEventListener('click', (e) => {
        const tr = e.target.closest('tr[data-grupo]'); if (!tr) return;
        const k = tr.dataset.grupo; DH.abertos.has(k) ? DH.abertos.delete(k) : DH.abertos.add(k); dhDesenhar();
    });
    document.getElementById('dhTabela').addEventListener('keydown', (e) => {
        if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('tr[data-grupo]')) { e.preventDefault(); e.target.closest('tr[data-grupo]').click(); }
    });
    return true;
}

// Cidades da superintendência do cabeçalho; ao trocar a SUP, todas voltam a ficar marcadas
function dhListaCidades() {
    const sup = (typeof ESTADO !== 'undefined' && ESTADO.sup) || 'TODAS';
    const nomes = Array.from(new Set(DH.dados.cidades.filter((c) => sup === 'TODAS' || c.sup === sup).map((c) => c.cidade)));
    if (DH.sup !== sup || !DH.cidades) {
        DH.sup = sup; DH.cidades = new Set(nomes);
        const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        document.getElementById('dhListaCid').innerHTML = `<label><input type="checkbox" id="dhTodas" checked> <b>Todas</b></label>`
            + nomes.map((n) => `<label><input type="checkbox" class="dh-cid" value="${esc(n)}" checked> ${esc(n)}</label>`).join('');
    }
    document.getElementById('dhBtnCid').textContent = `Cidades (${DH.cidades.size}/${nomes.length}) ▾`;
    const todas = document.getElementById('dhTodas'); if (todas) todas.checked = DH.cidades.size === nomes.length;
    return sup;
}

// Soma das cidades marcadas nos meses `idx` e as linhas derivadas (economias = média mensal; médias sobre as somas)
function dhAgrega(sup, idx) {
    const s = {};
    DH.dados.cidades.forEach((c) => {
        if ((sup !== 'TODAS' && c.sup !== sup) || !DH.cidades.has(c.cidade)) return;
        Object.keys(c.v).forEach((k) => { s[k] = (s[k] || 0) + idx.reduce((t, i) => t + (c.v[k][i] || 0), 0); });
    });
    const v = (k) => s[k] || 0, div = (a, b) => (b ? a / b : null), n = idx.length || 1;
    const r = { dA: v('dA'), dE: v('dE'), canc: v('canc'), volA: v('volA'), volE: v('volE'), ecoA: v('ecoA') / n, ecoE: v('ecoE') / n,
                iE: v('ri_LNE') };
    ['CORTE', 'RELIGAÇÃO', 'LNA', 'SANÇÃO', 'OUTROS'].forEach((cl) => { r['ri_' + cl] = v('ri_' + cl); });
    r.dTot = r.dA + r.dE;
    r.iA = r.ri_CORTE + r['ri_RELIGAÇÃO'] + r.ri_LNA + r['ri_SANÇÃO'] + r.ri_OUTROS;
    r.bruto = r.dTot + r.iA + r.iE;
    r.liq = r.bruto + r.canc;                               // cancelamento vem negativo da fatura
    ['A', 'E'].forEach((x) => {
        r['vm' + x] = div(v('vol' + x), v('eco' + x));
        r['tar' + x] = div(r['d' + x], r['vol' + x]);
        r['tick' + x] = div(r['d' + x], v('eco' + x));
    });
    return r;
}

// Colunas: um mês (ou um ano) por coluna dentro do período, e o total do período
function dhColunas() {
    let de = +document.getElementById('dhDe').value, ate = +document.getElementById('dhAte').value;
    if (de > ate) [de, ate] = [ate, de];
    const meses = DH.dados.meses, idx = []; for (let i = de; i <= ate; i++) idx.push(i);
    let cols;
    if (document.getElementById('dhModo').value === 'anual') {
        const anos = {}; idx.forEach((i) => { (anos[meses[i].slice(3)] = anos[meses[i].slice(3)] || []).push(i); });
        cols = Object.keys(anos).sort().map((a) => ({ rotulo: a + (anos[a].length < 12 ? ` (${anos[a].length} meses)` : ''), idx: anos[a] }));
    } else cols = idx.map((i) => ({ rotulo: dhRotuloMes(meses[i]), idx: [i] }));
    if (cols.length > 1) cols.push({ rotulo: 'Total do período', idx, total: true });
    return cols;
}

function dhFmt(v, f) {
    if (v === null || v === undefined || !isFinite(v)) return '-';
    return v.toLocaleString('pt-BR', { minimumFractionDigits: f === 'num' ? 0 : 2, maximumFractionDigits: f === 'num' ? 0 : 2 });
}

function dhVisivel(pai) {
    for (let p = pai; p; p = (DH_LINHAS.find((l) => l[0] === p) || [])[3]) if (!DH.abertos.has(p)) return false;
    return true;
}

function dhDesenhar() {
    if (!dhIniciar()) return;
    const tab = document.getElementById('dhTabela');
    if (!DH.dados.meses.length) { tab.innerHTML = '<tbody><tr><td>Sem meses com dados.</td></tr></tbody>'; return; }
    const sup = dhListaCidades(), cols = dhColunas(), vals = cols.map((c) => dhAgrega(sup, c.idx));
    const temFilhos = new Set(DH_LINHAS.map((l) => l[3]).filter(Boolean));
    const nivel = (k) => { let n = 0; for (let p = (DH_LINHAS.find((l) => l[0] === k) || [])[3]; p; p = DH_LINHAS.find((l) => l[0] === p)[3]) n++; return n; };
    let h = '<thead><tr><th class="dh-rotulo">Econômico</th>' + cols.map((c) => `<th class="${c.total ? 'dh-total' : ''}">${c.rotulo}</th>`).join('') + '</tr></thead><tbody>';
    DH_LINHAS.forEach(([k, rot, f, pai]) => {
        if (!dhVisivel(pai)) return;
        const grupo = temFilhos.has(k), aberto = DH.abertos.has(k);
        const cls = [grupo ? 'dh-grupo' : '', f === 'titulo' ? 'dh-titulo' : '', pai ? '' : 'dre-forte', 'dh-n' + nivel(k)].filter(Boolean).join(' ');
        const attr = grupo ? ` data-grupo="${k}" tabindex="0" aria-expanded="${aberto}"` : '';
        const seta = grupo ? `<span class="acord-seta">${aberto ? '▾' : '▸'}</span> ` : '';
        h += `<tr class="${cls}"${attr}><td class="dre-rotulo dh-rotulo">${seta}${rot}</td>`
            + cols.map((c, i) => `<td class="num${c.total ? ' dh-total' : ''}${f !== 'titulo' && vals[i][k] < 0 ? ' neg' : ''}">${f === 'titulo' ? '' : dhFmt(vals[i][k], f)}</td>`).join('') + '</tr>';
    });
    tab.innerHTML = h + '</tbody>';
}

function dhBaixar() {
    if (!dhIniciar()) return;
    const sup = dhListaCidades(), cols = dhColunas(), vals = cols.map((c) => dhAgrega(sup, c.idx));
    const linhas = DH_LINHAS.filter((l) => l[2] !== 'titulo').map(([k, rot, f]) => [rot].concat(vals.map((v) => {
        const x = v[k]; return x === null || !isFinite(x) ? '' : Math.round(x * (f === 'num' ? 1 : 100)) / (f === 'num' ? 1 : 100);
    })));
    baixarPlanilha(['Econômico'].concat(cols.map((c) => c.rotulo)), linhas, 'DRE_historico_' + (sup === 'TODAS' ? 'todas' : sup));
}

// Aba Dados, peso de cada ciclo no orçado: Orçado × Superintendência escolhem a tabela mostrada
document.addEventListener('change', (e) => {
    const sel = e.target.closest && e.target.closest('.peso-ciclo-sel'); if (!sel) return;
    const caixa = sel.closest('.val-bloco'), v = {};
    caixa.querySelectorAll('.peso-ciclo-sel').forEach((s) => { v[s.dataset.campo] = s.value; });
    caixa.querySelectorAll('.peso-ciclo-bloco').forEach((b) => { b.hidden = !(b.dataset.fonte === v.fonte && b.dataset.sup === v.sup); });
});
// Projeção digitada: o faturamento de água / esgoto do mês repartido pela % de cada ciclo (e o acumulado até o ciclo)
function pesoProjetar(caixa) {
    const val = {};
    caixa.querySelectorAll('.peso-proj').forEach((i) => { val[i.dataset.serv] = i.value.trim() === '' ? null : prevLer(i.value); });
    const moeda = (v) => 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    caixa.querySelectorAll('.peso-ciclo-bloco').forEach((b) => {
        const acum = { a: 0, e: 0 }, fat = { a: 0, e: 0 }, real = { a: 0, e: 0 }, falta = { a: 0, e: 0 };
        b.querySelectorAll('tr[data-pa]').forEach((tr) => {
            ['a', 'e'].forEach((s) => {
                const p = parseFloat(tr.dataset['p' + s]) || 0, total = val[s];
                acum[s] += p;
                tr.querySelector('.proj-' + s).textContent = total == null ? '-' : moeda(p * total);
                tr.querySelector('.proj-' + s + 'a').textContent = total == null ? '-' : moeda(acum[s] * total);
                if (total == null) return;
                if (tr.dataset.fat === '1') { fat[s] += p * total; real[s] += parseFloat(tr.dataset['r' + s]) || 0; } else falta[s] += p * total;
            });
        });
        ['a', 'e'].forEach((s) => { const c = b.querySelector('.proj-t' + s); if (c) c.textContent = val[s] == null ? '-' : moeda(val[s]); });
        const res = b.querySelector('.peso-proj-resumo');
        const partes = [['a', 'água'], ['e', 'esgoto']].filter(([s]) => val[s] != null).map(([s, n]) =>
            `${n}: grupos já faturados <b>${moeda(fat[s])}</b> (realizado ${moeda(real[s])}, diferença ${moeda(real[s] - fat[s])}); grupos que faltam <b>${moeda(falta[s])}</b>`);
        if (res) { res.hidden = !partes.length; res.innerHTML = partes.length ? '<b>Projeção do valor digitado</b> — ' + partes.join('; ') + '.' : ''; }
    });
}
// Valor digitado: salvo por mês neste navegador e na pasta conectada (quem abrir a mesma pasta vê); volta ao abrir o relatório
const PESO_PROJ_LS = 'faturamento_projecao_ciclos';
let pesoProjMapa = {};
try { pesoProjMapa = JSON.parse(localStorage.getItem(PESO_PROJ_LS) || '{}') || {}; } catch (e) { pesoProjMapa = {}; }
function pesoProjSalvarLocal() { try { localStorage.setItem(PESO_PROJ_LS, JSON.stringify(pesoProjMapa)); } catch (e) { /* sem armazenamento */ } }
function pesoProjAplicar() {
    document.querySelectorAll('.peso-ciclo-filtros[data-ref]').forEach((f) => {
        const v = pesoProjMapa[f.dataset.ref] || {};
        f.querySelectorAll('.peso-proj').forEach((i) => { if (document.activeElement !== i) i.value = v[i.dataset.serv] || ''; });
        pesoProjetar(f.closest('.val-bloco'));
    });
}
document.addEventListener('input', (e) => {
    const i = e.target.closest && e.target.closest('.peso-proj'); if (!i) return;
    const caixa = i.closest('.val-bloco'), ref = caixa.querySelector('.peso-ciclo-filtros').dataset.ref, v = {};
    caixa.querySelectorAll('.peso-proj').forEach((x) => { if (x.value.trim()) v[x.dataset.serv] = x.value.trim(); });
    if (Object.keys(v).length) pesoProjMapa[ref] = v; else delete pesoProjMapa[ref];
    pesoProjSalvarLocal();
    if (typeof syncProjCiclos !== 'undefined') syncProjCiclos.agendar();
    pesoProjetar(caixa);
});
var syncProjCiclos = criaSync('projecaoCiclos', 'Projeção por ciclo', () => pesoProjMapa,
    (m) => { pesoProjMapa = m; pesoProjSalvarLocal(); }, () => pesoProjAplicar(),
    () => !!(document.activeElement && document.activeElement.classList && document.activeElement.classList.contains('peso-proj')));
document.addEventListener('DOMContentLoaded', () => { pesoProjAplicar(); syncProjCiclos.puxar(); });
// Excel da tabela do peso de cada ciclo, com as colunas da projeção digitada (% em pontos percentuais)
document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('.peso-baixar'); if (!b) return;
    const bloco = b.closest('.peso-ciclo-bloco'), caixa = b.closest('.val-bloco');
    let linhas = []; try { linhas = JSON.parse(bloco.querySelector('.peso-ciclo-dados').textContent); } catch (x) { linhas = []; }
    if (!linhas.length) return;
    const val = {}; caixa.querySelectorAll('.peso-proj').forEach((i) => { val[i.dataset.serv] = i.value.trim() === '' ? null : prevLer(i.value); });
    const cols = Object.keys(linhas[0]), extra = [];
    if (val.a != null) extra.push(['Projeção Água do ciclo', 'a', false], ['Projeção Água acumulada', 'a', true]);
    if (val.e != null) extra.push(['Projeção Esgoto do ciclo', 'e', false], ['Projeção Esgoto acumulada', 'e', true]);
    const acum = { a: 0, e: 0 };
    const corpo = linhas.map((l) => {
        const pa = l['% Água (faturamento)'] || 0, pe = l['% Esgoto (faturamento)'] || 0;
        acum.a += pa; acum.e += pe;
        const base = cols.map((c) => (c.startsWith('%') && typeof l[c] === 'number' ? Math.round(l[c] * 1e6) / 1e4 : typeof l[c] === 'number' ? Math.round(l[c] * 100) / 100 : l[c]));
        return base.concat(extra.map(([, s, ac]) => Math.round((ac ? acum[s] : (s === 'a' ? pa : pe)) * val[s] * 100) / 100));
    });
    const cab = cols.map((c) => (c.startsWith('%') ? c.replace(/^% /, '') + ' (%)' : c)).concat(extra.map(([n]) => n));
    if (val.a != null || val.e != null) {
        corpo.push(cab.map(() => ''));
        if (val.a != null) corpo.push(['Faturamento de água digitado para a projeção', val.a].concat(cab.slice(2).map(() => '')));
        if (val.e != null) corpo.push(['Faturamento de esgoto digitado para a projeção', val.e].concat(cab.slice(2).map(() => '')));
    }
    baixarPlanilha(cab, corpo, b.dataset.arquivo);
});
