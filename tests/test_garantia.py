# -*- coding: utf-8 -*-
"""Estrutura tarifária (mesma regra da planilha da Análise de Garantia), aba Garantia e tarifa na etapa 2."""
import json
import os
import re

import openpyxl
import pandas as pd
import pytest

from dados_sinteticos import gera_pasta
from faturamento import Sessao
from faturamento.config import REGRAS
from faturamento.tarifa import minimo_ligacao, valor_pela_media

TAB = dict(REGRAS["estrutura_tarifaria"])


def test_valor_pela_media_igual_a_planilha():
    # Resumo de Ganhos da planilha: PÚBLICA, 1 economia pública, só água
    assert valor_pela_media(TAB, 1405, "PUBLICA", {"pub": 1}) == pytest.approx(26605.0435, abs=1e-4)
    assert valor_pela_media(TAB, 394, "PUBLICA", {"pub": 1}) == pytest.approx(7348.1221, abs=1e-4)
    # abaixo do mínimo cobra o mínimo (3 economias residenciais = 45 m³), com esgoto dobra
    assert valor_pela_media(TAB, 30, "RESIDENCIAL", {"res": 3}, esgoto=True) == pytest.approx(45 * 5.6941 * 2)
    assert minimo_ligacao(TAB, "RESIDENCIAL", {"res": 3}) == 45
    assert minimo_ligacao(TAB, "COMERCIAL", {"res": 1, "com": 2}) == 15 + 40     # mista: cada tipo com o seu mínimo


def _planilha_tarifa(pasta, residencial_minimo=15, tarifa1=5.6941):
    wb = openpyxl.Workbook()
    ws = wb.active; ws.title = "tblTarifas"
    ws.append(["Categoria", "Limite Inicial", "Limite Final", "Tarifa Normal", "Tarifa Progressiva"])
    for f in TAB["faixas"]:
        f = list(f)
        if f[0] == "RESIDENCIAL" and f[1] == 0:
            f[3] = tarifa1
        ws.append(f)
    m = wb.create_sheet("tblMinimo")
    m.append(["Categoria", "Limite por economia"])
    for k, v in TAB["minimos"].items():
        m.append([k, residencial_minimo if k == "RESIDENCIAL" else v])
    wb.save(os.path.join(pasta, "Estrutura Tarifaria.xlsx"))


@pytest.fixture(scope="module")
def sessao(tmp_path_factory):
    pasta = str(tmp_path_factory.mktemp("garantia"))
    gera_pasta(pasta, com_dre=True, n_meses=4, grupos_faltando=2)
    s = Sessao(pasta, progresso=lambda p, t: None)
    s.preparar()
    s.continuar()
    return s


def test_top1000_pela_media_dos_meses_fechados(sessao):
    ctx = sessao.ctx
    g = ctx.resultados["garantia"]
    b = ctx.base_completa
    fechados = sorted({r for r in b["Referencia de Leitura"].unique() if (r[3:], r[:2]) < (ctx.ref_atual[3:], ctx.ref_atual[:2])})
    assert len(fechados) == 3
    lig = g.iloc[0]["lig"]
    x = b[(b["N. Ligação"].astype(str) == lig) & b["__serv"].isin(["A", "E"])]
    por_mes = x.groupby("Referencia de Leitura")["Valor (R$)"].sum()
    assert g.iloc[0]["mVal"] == pytest.approx(por_mes[por_mes.index.isin(fechados)].mean())
    assert g.iloc[0]["val"] == pytest.approx(por_mes.get(ctx.ref_atual, float("nan")), nan_ok=True)
    assert g["mVal"].dropna().is_monotonic_decreasing and list(g["rank"].dropna()[:3]) == [1, 2, 3]
    assert set(g["sit"].dropna()) <= {"EM ANALISE", "LIBERADA"}


def test_aba_garantia_no_relatorio(sessao):
    html = open(sessao.caminho_html, encoding="utf-8").read()
    assert 'id="view-garantia"' in html and 'id="btn-garantia"' in html
    for trecho in ('data-gar-aba="top"', 'data-gar-aba="analise"', 'data-gar-aba="resumo"', 'id="garSoAnalise"', 'id="garEmail"', 'id="garBuscaLig"',
                   'id="garantia-resumo-card"', 'id="garantia-dados" data-gz="1"', 'id="tarifa-dados"',
                   "var syncGarantia = criaSync('garantia'", "raiz.Tarifa = { valor, valorNoPeriodo, fracao, dicaPeriodo, minimo, norm }"):
        assert trecho in html, trecho
    assert "['Garantia — Resumo de Ganhos'" not in html        # a garantia não vai para o PDF executivo
    tarifa = json.loads(re.search(r'<script type="application/json" id="tarifa-dados">(.*?)</script>', html, re.S).group(1))
    assert tarifa["fonte"].startswith("padrão") and len(tarifa["faixas"]) == len(TAB["faixas"])


def test_planilha_de_tarifa_na_pasta(tmp_path):
    from faturamento import analises
    pasta = str(tmp_path)
    gera_pasta(pasta, n_meses=2)
    _planilha_tarifa(pasta, residencial_minimo=10_000, tarifa1=9.99)
    s = Sessao(pasta, progresso=lambda p, t: None)
    resultado = s.preparar()
    ctx = s.ctx
    assert ctx.tarifa["fonte"] == "Estrutura Tarifaria.xlsx"
    assert [f for f in ctx.tarifa["faixas"] if f[0] == "RESIDENCIAL"][0][3] == pytest.approx(9.99)
    assert ctx.tarifa["minimos"]["RESIDENCIAL"] == 10_000
    assert analises.CONSUMO_MINIMO_POR_CATEGORIA["RESIDENCIAL"] == 10_000          # vale para o painel todo
    assert resultado["tarifa"]["minimos"]["RESIDENCIAL"] == 10_000                 # e vai para a etapa 2
    assert not any("Estrutura" in str(i.get("arquivo")) for i in ctx.classificacao["ignorados"])
    # análise seguinte sem a planilha: volta ao regras.json
    os.remove(os.path.join(pasta, "Estrutura Tarifaria.xlsx"))
    s2 = Sessao(pasta, progresso=lambda p, t: None); s2.preparar()
    assert analises.CONSUMO_MINIMO_POR_CATEGORIA["RESIDENCIAL"] == 15 and s2.ctx.tarifa["fonte"].startswith("padrão")


def test_etapa2_recebe_economias_por_tipo_e_esgoto(sessao):
    from faturamento.top20 import calcula_top20_maior_consumo
    r = calcula_top20_maior_consumo(sessao.ctx)
    assert r["tarifa"]["faixas"] and r["linhas"]
    l = r["linhas"][0]
    assert {"eco_res", "eco_com", "eco_ind", "eco_pub", "esgoto"} <= set(l)
    assert l["eco_res"] + l["eco_com"] + l["eco_ind"] + l["eco_pub"] == pytest.approx(l["economias"])
    site = open(os.path.join(os.path.dirname(__file__), "..", "index.html"), encoding="utf-8").read()
    assert '<script src="faturamento/assets/tarifa.js"></script>' in site and 'id="chkMinTodos"' in site
    assert 'data-view="garantia"' in site


def test_os_e_email_no_layout_pedido(sessao):
    html = open(sessao.caminho_html, encoding="utf-8").read()
    assert 'id="garAvisoOS"' in html and "const OS_ABRIR = 'Abrir O.S.', OS_NAO = 'Não abrir O.S.', OS_PRAZO_DIAS = 10;" in html
    assert "const cols = ['Grupo', 'Nº da Ligação', 'Superintendência', 'Motivo', 'Retorno Superintendência'];" in html
    # o aviso de O.S. fica fora do card do resumo (não vai para o PDF)
    assert html.index('id="garAvisoOS"') < html.index('id="garantia-resumo-card"')


def test_email_formatado_e_rascunho_eml(sessao):
    html = open(sessao.caminho_html, encoding="utf-8").read()
    assert "const AZUL = '#333F4F'" in html and "tit('Email'" not in html and "font-size:14pt" in html and "border:none" in html
    assert "function garBaixarEml(html, assunto, nome)" in html and "'X-Unsent: 1'" in html


def test_importar_planilha_de_garantia(sessao):
    html = open(sessao.caminho_html, encoding="utf-8").read()
    assert "function garImportarExcel(texto)" in html and "function garLerTSV(texto)" in html
    assert "if (t.includes('\\t') && garImportarExcel(t))" in html and "Antes do painel (planilha)" not in html
    assert 'data-campo="os_num"' in html and "<th>Nº O.S.</th>" in html


def test_justificativas_agua_e_esgoto_por_grupo(sessao):
    html = open(sessao.caminho_html, encoding="utf-8").read()
    info = json.loads(re.search(r'<script type="application/json" id="just-grupos">(.*?)</script>', html, re.S).group(1))
    assert info["grupos"] and set(info["esgoto"]) <= set(info["grupos"])
    assert "function justBloco(g, agua, esgoto)" in html and "function justConverterAntigo(lista)" in html


def test_analitico_diretas_conta_cada_mes_pelo_grupo_daquele_mes(sessao):
    html = open(sessao.caminho_html, encoding="utf-8").read()
    assert "porMes: [[`Grupo ${rn}`, [eAnt, cAnt, vAnt]], [`Grupo ${ra}`, [eAt, cAt, vAt]]]" in html
    assert "const leitor = (l) =>" in html


def test_icone_da_aba(sessao):
    html = open(sessao.caminho_html, encoding="utf-8").read()
    assert '<link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,' in html


def test_copia_para_celular_le_ajustes_embutidos(sessao):
    html = open(sessao.caminho_html, encoding="utf-8").read()
    assert "function ajustesCopia()" in html and "return ajustesCopia() ? COPIA_LEITURA : null;" in html
    site = open(os.path.join(os.path.dirname(__file__), "..", "index.html"), encoding="utf-8").read()
    assert 'const ARQ_COPIA = "Relatorio_Faturamento.html";' in site and 'id="btnAbrirRel"' in site and "@media (max-width: 760px)" in site


def test_aba_plano_de_acao(sessao):
    html = open(sessao.caminho_html, encoding="utf-8").read()
    for trecho in ('id="view-plano"', 'id="btn-plano"', 'id="planoColar"', 'id="plano-card"', "var syncPlano = criaSync('plano'",
                   "['Plano de Ação', [q('#plano-card.tem-dados')]]"):
        assert trecho in html, trecho
    worker = open(os.path.join(os.path.dirname(__file__), "..", "analisador.worker.js"), encoding="utf-8").read()
    assert '"faturamento/plano_acao.py"' in worker


def test_analise_so_economias_que_faturam_esgoto(sessao):
    """A versão "só esgoto" das tabelas da aba Análise conta só as ligações com esgoto faturado no mês."""
    import re as _re
    from faturamento.tabelas_html import tabelas_so_esgoto
    ctx = sessao.ctx
    html = open(sessao.caminho_html, encoding="utf-8").read()
    assert html.count('class="vista-serv"') == 6 and 'data-vista-btn="esgoto"' in html
    b = ctx.base_final
    ligs = sorted(b["N. Ligação"].astype(str).str.strip().unique())
    sem_esgoto = set(ligs[::3])                                   # um terço das ligações deixa de ter esgoto
    tira = (b["__serv"] == "E") & b["N. Ligação"].astype(str).str.strip().isin(sem_esgoto)
    original = ctx.base_final
    try:
        ctx.base_final = b[~tira]
        c, _, _ = tabelas_so_esgoto(ctx, "", "", "")
    finally:
        ctx.base_final = original
    total = lambda seg: [int(x.replace(".", "")) for x in _re.findall(r">(-?[\d.]+)<", _re.search(r'class="linha-total".*?</tr>', seg, _re.S).group(0))]
    so = total(c[c.index('data-vista="esgoto"'):])
    agua = b[(b["__serv"] == "A") & (b["Referencia de Leitura"] == ctx.ref_atual) & (b["Consumo Faturado"] > 0)
             & ~b["N. Ligação"].astype(str).str.strip().isin(sem_esgoto)]
    ativa = agua[agua["Situacao Ligacao"].astype(str).str.upper().str.contains("ATIV")]["Economias_Totais"].sum()
    assert so[0] == int(ativa)
    assert ctx.base_final is original                            # a base do resto do relatório não muda


def test_pdf_justificativas_um_bloco_por_grupo(sessao):
    html = open(sessao.caminho_html, encoding="utf-8").read()
    assert "const separaGrupos = (c) =>" in html and "flatMap(separaGrupos)" in html
    assert "if (M + LH - y < LH * 0.3) novaPagina();" in html              # quadro grande começa abaixo do título


def test_top1000_filtro_de_categoria(sessao):
    html = open(sessao.caminho_html, encoding="utf-8").read()
    assert 'id="garCatBtn"' in html and 'id="garCatLista"' in html
    assert "(!GAR_CAT_TOP.cats || GAR_CAT_TOP.cats.has(garCat(d)))" in html and "function garFiltroCategoria(p, fonte, aoMudar)" in html


def test_filtros_padrao_e_pessoais(sessao):
    html = open(sessao.caminho_html, encoding="utf-8").read()
    assert "window.aplicarGruposPadrao = function ()" in html and "v === 'Liberado' || v === 'Em Análise'" in html
    site = open(os.path.join(os.path.dirname(__file__), "..", "index.html"), encoding="utf-8").read()
    assert "lerFiltrosSalvos()" in site and '"INTERIOR"' in site and "salvaFiltros({ grupos:" in site


def test_analise_de_garantia_ordenavel(sessao):
    html = open(sessao.caminho_html, encoding="utf-8").read()
    assert "const GAR_COLS_ANALISE = [" in html and "function garOrdenarAnalise(itens)" in html and 'data-ord-an="${c}"' in html


def test_aba_one_page(sessao):
    html = open(sessao.caminho_html, encoding="utf-8").read()
    for trecho in ('id="view-onepage"', 'id="btn-onepage"', 'id="opEditor"', 'id="opFolha"', "function opLinhasPrev(D)",
                   "document.addEventListener('forecast-recalculado', () => opDesenhar());", "'Indiretas por classe'",
                   "function gerarOnePage(libs)", 'onclick="gerarOnePage()"', 'id="opDatasLeitura"',
                   # Top 5: o nome do cliente abre a ficha da matrícula (só na tela: o PDF tira o que é .op-so-tela)
                   "function opTopFicha(x)", 'class="op-top-ficha op-so-tela"', "it('Matrícula', garEsc(x.lig || '–'))",
                   "t.closest('#opFolha .op-top-abre')"):
        assert trecho in html, trecho
    assert "opBlocoAnalise" not in html and "opBlocoProjetos" not in html          # análise do mês e projetos saíram da folha
    raiz = os.path.join(os.path.dirname(__file__), "..")
    worker = open(os.path.join(raiz, "analisador.worker.js"), encoding="utf-8").read()
    assert '"faturamento/one_page.py"' in worker
    site = open(os.path.join(raiz, "index.html"), encoding="utf-8").read()
    assert 'id="btnOnePage"' in site and "w.gerarOnePage(await libsPdf())" in site and 'data-view="onepage"' in site


def test_pdf_celular_folha_curta_nao_troca_largura(sessao):
    html = open(sessao.caminho_html, encoding="utf-8").read()
    assert "const orient = (ph) => (ph >= PW ? 'portrait' : 'landscape');" in html and "pdf.addPage([PW, PH], orient(PH));" in html


def test_aumentos_e_quedas_e_explicacao_em_dados(sessao):
    ctx = sessao.ctx
    html = open(sessao.caminho_html, encoding="utf-8").read()
    for trecho in ('data-gar-aba="variacao"', 'id="garTabelaAumento"', 'id="garTabelaQueda"', 'id="garVarSoAnalise"', 'id="garVcatBtn"',
                   'id="garVarBusca"', 'data-var-baixar="aumento"', "function garVarLista(tipo)", "<summary>7. Garantia</summary>"):
        assert trecho in html, trecho
    g = ctx.resultados["garantia"]
    assert {"vAnt", "cAnt"} <= set(g.columns)
    # faturado do mês anterior = água + esgoto da matrícula no mês anterior
    b = ctx.base_completa
    b = b[(b["Referencia de Leitura"] == ctx.ref_anterior) & b["__serv"].isin(["A", "E"])]
    lig = g[g["vAnt"].notna()].iloc[0]
    esperado = pd.to_numeric(b.loc[b["N. Ligação"].astype(str).str.strip() == lig["lig"], "Valor (R$)"], errors="coerce").sum()
    assert lig["vAnt"] == pytest.approx(esperado)


def test_resumo_somente_grupos_liberados(sessao):
    html = open(sessao.caminho_html, encoding="utf-8").read()
    assert 'id="garSoLiberados"' in html and "function gruposLiberados()" in html
    assert "return garVisivel(d) && !(lib && !(d && lib.has(normGrupo(d.grupo))));" in html


def test_garantia_ignora_correcao_da_etapa_2(pasta_pequena):
    """A etapa 2 corrige o valor só para as tabelas da diretoria; a garantia mostra sempre o valor do sistema."""
    import pandas as pd
    from faturamento import Sessao
    from faturamento.garantia import monta_garantia
    from faturamento.top20 import _ref_atual_base

    def roda(ajustes):
        s = Sessao(pasta_pequena, progresso=lambda pct, desc: None)
        s.preparar()
        ra = _ref_atual_base(s.ctx)
        b = s.ctx.base_final
        lig = str(b[b["Referencia de Leitura"] == ra]["N. Ligação"].iloc[0])
        s.continuar([{**a, "ligacao": lig} for a in ajustes])
        g, _ = monta_garantia(s.ctx)
        linha = g[g["lig"].astype(str) == lig].iloc[0]
        bf = s.ctx.base_final
        m = (bf["N. Ligação"].astype(str) == lig) & (bf["Referencia de Leitura"] == ra)
        return linha, pd.to_numeric(bf.loc[m, "Valor (R$)"], errors="coerce").sum()

    orig, _ = roda([])
    ajust, total_base = roda([{"consumo": 99999, "valor": 123456.0}])
    assert abs(total_base - 123456.0) < 0.01                  # as demais tabelas usam o valor corrigido
    assert abs(ajust["val"] - orig["val"]) < 0.01 and abs(ajust["cons"] - orig["cons"]) < 0.01


def test_aumentos_e_quedas_com_consumo_medido(sessao):
    """Aumentos e quedas: consumo medido do mês anterior e do atual ao lado do faturado (tabela e planilha)."""
    from faturamento.garantia import COLUNAS, monta_garantia
    assert "mdAnt" in COLUNAS and "med" in COLUNAS
    d, _ = monta_garantia(sessao.ctx)
    assert d["mdAnt"].notna().any() and d["med"].notna().any()
    html = open(sessao.caminho_html, encoding="utf-8").read()
    assert "['mdAnt', 'Cons. med. anterior (m³)', 'n'], ['med', 'Cons. med. atual (m³)', 'n']" in html
    assert "'Cons. medido mês anterior (m³)', 'Cons. medido atual (m³)'" in html


def test_os_abertas_categoria_e_lista_de_prioridade(sessao):
    """O.S. abertas: coluna Categoria; Retramitada vai para a lista de prioridade e só é retramitada quando a lista sai."""
    html = open(sessao.caminho_html, encoding="utf-8").read()
    for trecho in ("v.os_cat = d.cat", "<th>Cliente</th><th>Categoria</th><th>Grupo</th>",
                   "else if (sel.value === OS_RETRAM) it.os_lista = garHoje();", "function garOSRetramitarLista(itens)",
                   'id="garOSListaCopiar"', 'id="garOSListaBaixar"', "garOSRetramitarLista(itens);",
                   # as já retramitadas (inclusive as de antes desta versão) ficam à vista para copiar, sem mudar nada
                   "const aguardando = garOSAguardando(os);", 'id="garOSAguardCopiar"', 'id="garOSAguardBaixar"'):
        assert trecho in html, trecho
    # marcar Retramitada não grava mais o status na hora (só a lista copiada/baixada retramita)
    assert "else if (sel.value === OS_RETRAM) { it.os_status = OS_RETRAM;" not in html


def test_conferencia_faturado_x_pedido_e_popup_do_grupo(sessao):
    """Análise de Garantia: selo faturado × pedido (volume do retorno ou a média), filtro de divergentes e download;
    Resumo › Por grupo: a linha abre as matrículas do grupo."""
    html = open(sessao.caminho_html, encoding="utf-8").read()
    for trecho in ("function garPedidoVolume(it)", "function garConferencia(it)", "['conf', 'Faturado × pedido', 't'",
                   'id="garConferencia"', "id=\"garSoDivergentes\"", "function garBaixarConferencia()",
                   'data-gar-grupo="${garEsc(g)}"', "function garAbrirGrupo(g)", "dlg.showModal();"):
        assert trecho in html, trecho


def test_regras_novas_da_garantia(sessao):
    """Garantia: queda = Fat. ajustado − Fat. anterior; aumento = Fat. ajustado − Valor da média; até R$ 1,00 = 0; só conformes e retorno sem volume entram;
    divergente, em análise/sem fatura e sem retorno ficam fora (em cinza, com o valor que dariam)."""
    html = open(sessao.caminho_html, encoding="utf-8").read()
    for trecho in ("const GAR_ZERA_ATE = 1;", "const entra = (cf.st === 'ok' || cf.st === 'sem') && !antSusp;",
                   "? (it.motivo === 'AUMENTO' ? it.anterior : (vmed != null ? vmed : calc))",   # divergente: perda
                   ": (it.motivo === 'AUMENTO' ? vmed : it.anterior);",
                   "Divergentes — não seguiram o solicitado · perda",
                   "const bruto = atual != null && base != null ? atual - base : null;",
                   "['vmed', 'Valor da média (R$)', 'n'", "const vmed = garCalculado(d, it.media);",
                   "const calc = garCalculado(d, vol != null ? vol : it.media);", "['calc', 'Pedido (R$)', 'n'",
                   "['dif', 'Garantia (R$)', 'n'", "rot: '⚠ Divergente — não seguiu o solicitado'", "não entra no resultado",
                   "function garLinhasFora(fora)", "(fora do resultado)", "<th class=\"num gar-col-fora\">Fora do resultado</th>"):
        assert trecho in html, trecho
    # a conta antiga do aumento (atual − calculado) e a coluna mista saíram
    assert "at - calc" not in html and "Ajustado / calculado" not in html


def test_foto_do_fat_anterior_editavel_e_suspeita(sessao):
    """Fat. anterior: refeito pelo consumo medido (m³) informado, com a origem; queda conforme com anterior vazio ou igual ao ajustado fica fora
    do resultado ("⚠ conferir"); importada sem anterior não tira foto."""
    html = open(sessao.caminho_html, encoding="utf-8").read()
    for trecho in ("function garAnteriorSuspeito(it, cf, atual)", "function garOrigemAnterior(it)", 'data-campo="anterior_medido"',
                   # o Fat. anterior sai do consumo medido informado, pela estrutura tarifária (Tarifa.valor já aplica o mínimo)
                   "it.anterior = garCalculado(GAR.porLig.get(tr.dataset.lig), it.anterior_medido);",
                   "'Medido informado (m³)'",
                   "if (it.anterior == null && atual != null && !it.sem_foto && !it.anterior_manual) {",
                   "else if (it.anterior == null) it.sem_foto = true;", 'id="garSoAntSusp"', "Fat. anterior a conferir",
                   "'Origem do Fat. anterior', 'Fat. anterior a conferir'"):
        assert trecho in html, trecho


def test_print_da_garantia_com_ou_sem_divergentes(sessao):
    """Prints: "Análise de Garantia" (com a linha dos divergentes) e "— sem divergentes" (sem essa linha, o resto igual)."""
    html = open(sessao.caminho_html, encoding="utf-8").read()
    assert "'garantia-sem-div': ['Analise_Garantia_sem_divergentes', 1300]" in html
    assert """c.querySelectorAll('tr[data-fora="div"]').forEach((x) => x.remove());""" in html and 'data-fora="${k}"' in html
    site = open(os.path.join(os.path.dirname(__file__), "..", "index.html"), encoding="utf-8").read()
    assert 'data-print="garantia">' in site and 'data-print="garantia-sem-div">' in site


def test_vazamento_corrigido_fora_do_resultado_e_do_print(sessao):
    """Motivo "Vazamento corrigido (manter medido)": não entra no resultado nem nas perdas; linha neutra só com a quantidade,
    fora dos dois prints; sugerido pelo texto (vazamento achado/corrigido, sem negação), para confirmar."""
    html = open(sessao.caminho_html, encoding="utf-8").read()
    for trecho in ("VAZAMENTO: 'Vazamento corrigido (manter medido)'", "function garSugereVazamento(it)",
                   "if (cf.st === 'vaz' || cf.st === 'vist') return { cf, base, bruto, valor: null, entra: false, antSusp: false, fk: cf.st, gar: 0 };",
                   """c.querySelectorAll('tr[data-fora="vaz"], tr[data-fora="vist"], tr[data-fora="vazio"], .gar-col-fora').forEach((x) => x.remove());""", "💧 marcar vazamento",
                   "opt('VAZAMENTO', '💧 Vazamento corrigido (manter medido)')"):
        assert trecho in html, trecho


def test_aumento_em_vistoria_fora_do_resultado_e_do_print(sessao):
    """Motivo "Aumento em vistoria (faturar média)": mesmo tratamento do vazamento (fora do resultado e das perdas, linha neutra
    fora do print), sugerido em aumento quando o texto fala em vistoria ou em faturar a média, para confirmar."""
    html = open(sessao.caminho_html, encoding="utf-8").read()
    for trecho in ("VISTORIA: 'Aumento em vistoria (faturar média)'", "function garSugereVistoria(it)",
                   "if (cf.st === 'vaz' || cf.st === 'vist') return", """tr[data-fora="vaz"], tr[data-fora="vist"]""",
                   "🔎 marcar vistoria", "opt('VISTORIA', '🔎 Aumento em vistoria (faturar média)')"):
        assert trecho in html, trecho


def test_plano_de_acao_sem_as_quebras_do_codigo_do_excel(sessao):
    """Plano colado do Excel: as quebras do código HTML viram espaço (só <br> é quebra de verdade); planos já salvos com
    essas quebras são juntados na exibição (quebras: 2 marca os colados depois da correção)."""
    html = open(sessao.caminho_html, encoding="utf-8").read()
    for trecho in ("c.querySelectorAll('br').forEach((b) => b.replaceWith('\\u2029'));", ".replace(/[\\r\\n]+/g, ' ').split('\\u2029')",
                   "function planoJuntaQuebras(v)", "plano.quebras === 2 ? v : planoJuntaQuebras(v)", "quebras: 2 };"):
        assert trecho in html, trecho


def test_print_da_garantia_sem_linha_sem_retorno_e_sem_coluna_fora(sessao):
    """Prints da garantia (apresentação semanal): sem a linha "Sem retorno" e sem a coluna "Fora do resultado" do quadro por grupo."""
    html = open(sessao.caminho_html, encoding="utf-8").read()
    assert """tr[data-fora="vaz"], tr[data-fora="vist"], tr[data-fora="vazio"], .gar-col-fora""" in html
    assert '<th class="num gar-col-fora">Fora do resultado</th>' in html and "gar-fora gar-col-fora" in html


def test_sub_aba_situacao_de_lancamento_e_botao_analisada(sessao):
    import os
    html = open(sessao.caminho_html, encoding="utf-8").read()
    gar = html[html.index('data-gar-aba="top"'):]
    pos = [gar.index(f'data-gar-aba="{a}"') for a in ("top", "variacao", "situacao", "analise", "resumo")]
    assert pos == sorted(pos)
    for t in ('id="garTabelaSitl"', 'id="garSitlGrupos"', 'id="garSitlBusca"', 'id="garSitlBaixar"'):
        assert t in html, t
    assert html.count('class="btn-just gar-filtro gar-oculta-an"') == 3       # Top, Aumentos e quedas e Situação de lançamento
    assert 'id="sitl-agregados"' in html                                    # mapa código → leitura da situação (visão sintética)
    raiz = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    js = open(os.path.join(raiz, "faturamento", "assets", "relatorio.js"), encoding="utf-8").read()
    assert "criaSync('garantiaAnalisadas'" in js and "syncGarAnalisadas.puxar()" in js
    assert js.count("${garAcoes(lig, naAnalise)}") == 3                      # o botão Analisada nas três tabelas
    assert "garDesenharSitl(); garDesenharAnalise()" in js
