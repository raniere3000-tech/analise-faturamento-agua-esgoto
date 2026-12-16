# -*- coding: utf-8 -*-
"""Faturamento por projeto: cada evento faturado do serviço avulso ganha a frente da equipe que executou a O.S."""
import os

import pandas as pd
import pytest

from dados_sinteticos import gera_pasta
from faturamento import Sessao, dre
from faturamento.config import CLASSE_INDIRETA_POR_RUBRICA, chave_texto
from faturamento.projetos import SEM_PROJETO

# corte executado por equipe do Interior (RIOCRSIN-001): a tabela só tem a da Leste (RIOCRSLT), com o mesmo código
EQUIPE = {"CORTE": "RIOCRSIN-001", "RELIGAÇÃO": "RIOWEB", "SANÇÃO": "RIOFSCLT02"}


@pytest.fixture(scope="module")
def sessao(tmp_path_factory):
    destino = tmp_path_factory.mktemp("projetos") / "dados"
    gera_pasta(str(destino), com_dre=True)
    av = pd.read_csv(os.path.join(destino, "Servico avulso 09-2026.csv"), sep=";", encoding="utf-8-sig", dtype=str)
    meses = {"ago/26": "08/2026", "set/26": "09/2026"}
    linhas = []
    for i, r in av.iterrows():
        cl = CLASSE_INDIRETA_POR_RUBRICA.get(chave_texto(r["Rubrica"]))
        if cl not in EQUIPE or i % 5 == 0:                 # 1 em 5 sem O.S.: vai para a Base
            continue
        mm, aa = meses[r["Referencia de Leitura"]].split("/")
        if cl == "CORTE" and i % 3 == 0:                   # equipe fora da tabela de frentes: Base, e aparece na lista
            linhas.append({"Recurso": "RIOPCDIN-005", "Matrícula": r["N. da Ligacao"], "Data": f"05/{mm}/{aa}",
                           "Status da Atividade": "Concluída", "Tipo de Atividade": "X"})
            continue
        linhas.append({"Recurso": EQUIPE[cl], "Matrícula": "00" + r["N. da Ligacao"], "Data": f"12/{mm}/{aa}",
                       "Status da Atividade": "Concluída", "Tipo de Atividade": cl})
        if i % 7 == 0:                                     # outra O.S. no mês, de frente incompatível: não pode levar o valor
            linhas.append({"Recurso": "RIOLTRLT", "Matrícula": r["N. da Ligacao"], "Data": f"20/{mm}/{aa}",
                           "Status da Atividade": "Concluída", "Tipo de Atividade": "LEITURA"})
    linhas.append({"Recurso": "EQUIPEXYZ", "Matrícula": "1", "Data": "01/09/2026", "Status da Atividade": "Concluída", "Tipo de Atividade": "X"})
    # como o export real: Excel com centenas de colunas (só Recurso, Matrícula e Data são lidas)
    ativ = pd.DataFrame(linhas)
    for i in range(60):
        ativ[f"Pergunta {i}?"] = "x"
    ativ.to_excel(os.path.join(destino, "Export atividades.xlsx"), index=False)
    pd.DataFrame({"Grupo de equipes": ["RIOWEB", "RIOCRSLT", "RIOFSCLT", "RIOLTRLT"],
                  "Frente de Serviços": ["Auto Religação", "Corte", "Fiscalização de ativos", "Leitura"]}).to_csv(
        os.path.join(destino, "Equipes.csv"), sep=";", index=False, encoding="utf-8-sig")
    s = Sessao(str(destino), progresso=lambda p, t: None)
    s.preparar()
    s.continuar()
    return s


def test_arquivos_reconhecidos_pelas_colunas(sessao):
    c = sessao.ctx.classificacao
    assert len(c["frentes"]) == 1 and len(c["atividades"]) == 1
    assert sessao.ctx.frentes["grupo"].tolist()[:2] == ["RIOWEB", "RIOCRSLT"]
    assert sessao.ctx.atividades["lig"].str.startswith("0").sum() == 0          # matrícula sem zeros à esquerda
    assert any("RIOPCDIN" in a and "Base" in a for a in sessao.ctx.avisos_dre)    # executor sem grupo vira aviso


def test_cada_evento_ganha_a_frente_da_equipe_e_a_soma_bate_com_a_classe(sessao):
    ctx = sessao.ctx
    av = ctx.avulso[ctx.avulso["Referencia"] == ctx.ref_atual]
    # projeto = linha do RF (regras.json "projetos_rf"); a frente continua guardada
    assert set(av.loc[av["Classe"] == "CORTE", "__projeto"].dropna()) <= {"Corte e Religação", SEM_PROJETO}
    assert set(av.loc[av["Classe"] == "RELIGAÇÃO", "__projeto"].dropna()) <= {"Corte e Religação", SEM_PROJETO}
    assert set(av.loc[av["Classe"] == "CORTE", "__frente"].dropna()) <= {"Corte", SEM_PROJETO}
    assert (av.loc[av["Classe"] == "CORTE", "__equipe"].dropna() != "RIOLTRLT").all()      # leitura não leva corte
    assert av.loc[~av["Classe"].isin(["CORTE", "RELIGAÇÃO", "SANÇÃO", "LNA"]), "__projeto"].isna().all()   # outros sem abertura
    assert (av.loc[av["__equipe"] == "RIOCRSLT", "Classe"] == "CORTE").all() and (av["__equipe"] == "RIOCRSLT").any()
    real = dre._indiretas_mes(ctx, dre.TODAS, ctx.ref_atual)
    from faturamento.projetos import linhas_dre
    sem = 0
    for cl in ("CORTE", "RELIGAÇÃO", "SANÇÃO", "LNA"):
        sub = linhas_dre(ctx, dre.TODAS, ctx.ref_atual, cl, [])
        assert sum(v for _, _, v in sub) == pytest.approx(real[cl][1])
        assert all(p != SEM_PROJETO for p, _, _ in sub[:-1])           # "Sem projeto" sempre por último
        sem += sum(1 for p, _, _ in sub if p == SEM_PROJETO)
    assert sem >= 1


def test_dre_e_indiretas_mostram_os_projetos(sessao):
    html = open(sessao.caminho_html, encoding="utf-8").read()
    dre_v = html[html.index('id="view-dre"'):html.index('id="view-fechamento"')] if 'id="view-fechamento"' in html else html
    assert 'class="dre-acord ' in dre_v and 'class="dre-projeto" data-de="ri_CORTE" hidden' in dre_v     # acordeão, começa fechado
    assert "lançamentos</b> acharam a O.S. no mês" in html
    ind = html[html.index('id="view-indiretas"'):html.index('id="view-tabelas"')]
    assert "Indiretas por projeto (frente de serviço)" in ind and 'class="proj-equipe"' in ind and "RIOCRSLT" in ind
    assert "Executores sem projeto na tabela de frentes" in ind and "RIOPCDIN" in ind


def test_orcado_pela_linha_do_rf_com_o_nome_do_projeto(sessao):
    from faturamento.projetos import _orcado_projeto
    ctx = sessao.ctx
    fonte = next(iter(ctx.orcado))
    d = ctx.orcado[fonte]["dados"]
    extra = pd.DataFrame({"Sup": [d["Sup"].iloc[0]], "Rubrica": ["CORTE"], "Referencia": [ctx.ref_atual], "Valor": [1234.0]})
    ctx.orcado[fonte]["dados"] = pd.concat([d, extra], ignore_index=True)
    try:
        assert _orcado_projeto(ctx, fonte, dre.TODAS, ctx.ref_atual, "Corte") == pytest.approx(1234.0 + float(
            d[(d["Referencia"] == ctx.ref_atual) & (d["Rubrica"].map(chave_texto) == "CORTE")]["Valor"].sum()))
        assert _orcado_projeto(ctx, fonte, dre.TODAS, ctx.ref_atual, SEM_PROJETO) is None
    finally:
        ctx.orcado[fonte]["dados"] = d


def test_atividades_em_csv_com_virgula_ou_tab(tmp_path):
    from faturamento.leitura import _classifica_um
    from faturamento.projetos import processa_atividades, processa_frentes
    a = tmp_path / "atividades.csv"
    a.write_text('Recurso,Cód. Protocolo Origem,Matrícula,Data,Status da Atividade\n"RIOCERLT 01",9,"00123","12/11/2026",Concluída\n'
                 'RIOWEB,9,456.0,2026-11-03 08:00:00,Concluída\n', encoding="utf-8")
    assert _classifica_um(str(a), "atividades.csv")["tipo"] == "atividades"
    t = processa_atividades(str(a))
    assert t["lig"].tolist() == ["123", "456"] and t["ref"].tolist() == ["11/2026", "11/2026"]
    f = tmp_path / "frentes.csv"
    f.write_text("Grupo de equipe\tFrente de Serviços\nRIOWEB\tAuto Religação\n", encoding="utf-8")
    assert _classifica_um(str(f), "frentes.csv")["tipo"] == "frentes"
    assert processa_frentes(str(f))[["grupo", "frente"]].values.tolist() == [["RIOWEB", "Auto Religação"]]


def test_planilha_equipe_e_setor_e_tabela_de_frentes(tmp_path):
    """Recurso por projeto no formato EQUIPE × SETOR: entra como tabela de frentes; o setor vira a frente/projeto."""
    import openpyxl
    from faturamento.leitura import _classifica_um
    from faturamento.projetos import eh_frentes, processa_frentes
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.append(["EQUIPE", "SETOR"])
    ws.append(["RIOCRSIN-001", "Corte"])
    ws.append(["RIOVCGIN", "Vem com a Gente"])
    arq = tmp_path / "Recurso por projeto.xlsx"
    wb.save(arq)
    assert _classifica_um(str(arq), arq.name)["tipo"] == "frentes"
    t = processa_frentes(str(arq))
    assert t[["grupo", "frente"]].values.tolist() == [["RIOCRSIN-001", "Corte"], ["RIOVCGIN", "Vem com a Gente"]]
    assert t["projeto"].tolist()[0] == "Corte e Religação"            # frente → projeto do RF (regras.json projetos_rf)
    assert not eh_frentes(["Recurso", "Matrícula", "Data", "Equipe", "Setor"])     # export das atividades continua atividades


def test_frentes_e_atividades_em_abas_do_mesmo_excel(tmp_path):
    from faturamento.leitura import _classifica_um
    caminho = tmp_path / "Servicos" / "Base servicos.xlsx"
    caminho.parent.mkdir()
    with pd.ExcelWriter(caminho) as w:
        pd.DataFrame({"Recurso": ["RIOWEB"], "Matrícula": ["10"], "Data": ["03/11/2026"]}).to_excel(w, sheet_name="Atividades", index=False)
        pd.DataFrame({"Grupo de equipe": ["RIOWEB"], "Frente de Serviços": ["Auto Religação"]}).to_excel(w, sheet_name="Frentes", index=False)
    r = _classifica_um(str(caminho), "Servicos/Base servicos.xlsx")
    assert (r["tipo"], r["aba"]) == ("atividades", "Atividades") and r["extras"] == [{"tipo": "frentes", "aba": "Frentes"}]


@pytest.mark.parametrize("variante", ["outro_nome", "barra_no_inicio"])
def test_excel_de_sistema_fora_do_padrao(tmp_path, variante):
    """Export das atividades gravado por outro sistema: o pandas não reconhece sozinho ("io.excel.zip.reader")."""
    import zipfile
    from faturamento.leitura import _classifica_um
    from faturamento.projetos import processa_atividades
    padrao = tmp_path / "padrao.xlsx"
    pd.DataFrame({"Recurso": ["RIOWEB"], "Matrícula": ["0010"], "Data": ["03/11/2026"]}).to_excel(padrao, sheet_name="Atividades", index=False)
    caminho = tmp_path / "Atividades-INTERIOR_03_11_26.xlsx"
    with zipfile.ZipFile(padrao) as zi, zipfile.ZipFile(caminho, "w") as zo:
        for n in zi.namelist():
            d = zi.read(n)
            if variante == "outro_nome":
                if n in ("[Content_Types].xml", "_rels/.rels"):
                    d = d.replace(b"xl/workbook.xml", b"xl/workbook2.xml")
                n = {"xl/workbook.xml": "xl/workbook2.xml", "xl/_rels/workbook.xml.rels": "xl/_rels/workbook2.xml.rels"}.get(n, n)
            else:
                n = "/" + n
            zo.writestr(n, d)
    with pytest.raises(Exception):                 # pandas puro não abre (pandas 3: "io.excel.zip.reader"; pandas 2: KeyError)
        pd.read_excel(caminho)
    r = _classifica_um(str(caminho), caminho.name)
    assert (r["tipo"], r["aba"]) == ("atividades", "Atividades")
    assert processa_atividades(str(caminho), "Atividades")["lig"].tolist() == ["10"]


def test_orcado_do_projeto_na_dre_pela_linha_do_rf(sessao):
    """Fiscalização de ativos → linha "Fiscalização de Ativos" do RF, mostrada na sub-linha da DRE."""
    from faturamento.projetos import linhas_dre
    ctx = sessao.ctx
    fonte = next(iter(ctx.orcado))
    d = ctx.orcado[fonte]["dados"]
    extra = pd.DataFrame({"Sup": [d["Sup"].iloc[0]], "Rubrica": ["Fiscalização de Ativos"], "Referencia": [ctx.ref_atual], "Valor": [44460.0]})
    ctx.orcado[fonte]["dados"] = pd.concat([d, extra], ignore_index=True)
    try:
        sub = {p: o for p, o, _ in linhas_dre(ctx, dre.TODAS, ctx.ref_atual, "SANÇÃO", [fonte])}
        assert sub["Fiscalização de Ativos"][fonte] == pytest.approx(44460.0)
    finally:
        ctx.orcado[fonte]["dados"] = d


@pytest.mark.parametrize("data", ["01/12/26", "01/12/2026 08:30", "2026-12-01", 46357, None])
def test_data_das_atividades_em_qualquer_formato(tmp_path, data):
    """Data como texto com ano de 2 dígitos, número do Excel ou vazia: o mês sai da data ou do nome do export diário."""
    from openpyxl import Workbook
    from faturamento.projetos import processa_atividades
    wb = Workbook()
    ws = wb.active
    ws.append(["Recurso", "Cód. Protocolo Origem", "Matrícula", "Data", "Janela de Serviço", "Janela de Serviço"])
    ws.append(["RIOCERLT 01", 9, 123456, data, None, None])
    caminho = tmp_path / "Atividades-INTERIOR_01_12_26 (3).xlsx"
    wb.save(caminho)
    t = processa_atividades(str(caminho), ws.title)
    assert t[["lig", "ref"]].values.tolist() == [["123456", "12/2026"]]


def test_rf_dividido_por_linha_de_indireta(sessao):
    """No RF, "Projeto | Linha" dá o orçado do projeto em cada linha da DRE; a linha só com o nome do projeto é o total."""
    from faturamento.projetos import _classe_do_texto, _orcado_projeto, linhas_dre
    assert [_classe_do_texto(t) for t in ("CORTE", "RI Religações", "Fiscalização", "LNA", "Cortes/Recorte", "xyz")] == \
        ["CORTE", "RELIGAÇÃO", "SANÇÃO", "LNA", "CORTE", None]
    ctx = sessao.ctx
    fonte = next(iter(ctx.orcado))
    d = ctx.orcado[fonte]["dados"]
    sup = d["Sup"].iloc[0]
    extra = pd.DataFrame({"Sup": [sup] * 4, "Referencia": [ctx.ref_atual] * 4, "Valor": [1500.0, 1000.0, 500.0, 300.0],
                          "Rubrica": ["        Corte e Religa", "Corte e Religa | CORTE", "Corte e Religa | RI Religações",
                                      "Rec. de Cortados | SANÇÃO"]})
    ctx.orcado[fonte]["dados"] = pd.concat([d, extra], ignore_index=True)
    try:
        assert _orcado_projeto(ctx, fonte, dre.TODAS, ctx.ref_atual, "Corte e Religa") == pytest.approx(1500.0)
        assert _orcado_projeto(ctx, fonte, dre.TODAS, ctx.ref_atual, "Corte e Religa", "CORTE") == pytest.approx(1000.0)
        assert _orcado_projeto(ctx, fonte, dre.TODAS, ctx.ref_atual, "Corte e Religa", "SANÇÃO") == 0.0
        assert _orcado_projeto(ctx, fonte, dre.TODAS, ctx.ref_atual, "Rec. de Cortados") == pytest.approx(300.0)
        rel = {p: o[fonte] for p, o, _ in linhas_dre(ctx, dre.TODAS, ctx.ref_atual, "RELIGAÇÃO", [fonte])}
        assert rel["Corte e Religação"] == pytest.approx(500.0)
        san = {p: o[fonte] for p, o, _ in linhas_dre(ctx, dre.TODAS, ctx.ref_atual, "SANÇÃO", [fonte])}
        assert san["Fiscalização de Cortados"] == pytest.approx(300.0)        # aparece mesmo sem nada faturado no mês
        assert dre.orcado(ctx, fonte, dre.TODAS, ctx.ref_atual) == dre.orcado(                       # não mexe nas linhas da DRE
            type("C", (), {"orcado": {fonte: {**ctx.orcado[fonte], "dados": d}}, "ref_atual": ctx.ref_atual})(), fonte, dre.TODAS, ctx.ref_atual)
    finally:
        ctx.orcado[fonte]["dados"] = d


def test_coluna_sem_linhas_de_projeto_usa_o_rf_que_tem(sessao):
    """RF SUP e RFs antigos não têm as linhas dos projetos: a sub-linha usa o RF mais recente que tem, e avisa na célula."""
    from faturamento.projetos import linhas_dre
    ctx = sessao.ctx
    fonte = next(n for n, i in ctx.orcado.items() if i["tipo"] == "rf")
    d = ctx.orcado[fonte]["dados"]
    extra = pd.DataFrame({"Sup": [d["Sup"].iloc[0]] * 2, "Referencia": [ctx.ref_atual] * 2, "Valor": [700.0, 300.0],
                          "Rubrica": ["Corte e Religa | CORTE", "Corte e Religa | RELIGAÇÃO"]})
    ctx.orcado[fonte]["dados"] = pd.concat([d, extra], ignore_index=True)
    ctx.orcado["RF SUP TESTE"] = {"arquivo": "RF SUP TESTE.xlsx", "tipo": "sup", "dados": d}
    try:
        sub = {p: o for p, o, _ in linhas_dre(ctx, dre.TODAS, ctx.ref_atual, "CORTE", [fonte, "RF SUP TESTE"])}
        o = sub["Corte e Religação"]
        assert o[fonte] == pytest.approx(700.0) and o["RF SUP TESTE"] == pytest.approx(700.0)
        assert o.origem == {"RF SUP TESTE": fonte}
        html = dre.tabela_dre(ctx, dre.TODAS, ctx.ref_atual)
        assert 'orc-emprestado" data-src="RF SUP TESTE"' in html
    finally:
        ctx.orcado[fonte]["dados"] = d
        del ctx.orcado["RF SUP TESTE"]


def test_linha_margem_ativo_intangivel_do_rf_na_dre(sessao):
    """Linha só de orçado: aparece na DRE abaixo das indiretas, com o valor do RF e sem realizado."""
    ctx = sessao.ctx
    fonte = next(iter(ctx.orcado))
    d = ctx.orcado[fonte]["dados"]
    extra = pd.DataFrame({"Sup": [d["Sup"].iloc[0]], "Referencia": [ctx.ref_atual], "Valor": [1234567.0],
                          "Rubrica": ["Fat. Bruto - Margem Ativo Intangível"]})
    ctx.orcado[fonte]["dados"] = pd.concat([d, extra], ignore_index=True)
    try:
        assert dre.orcado(ctx, fonte, dre.TODAS, ctx.ref_atual)["margem"] == pytest.approx(1234567.0)
        html = dre.tabela_dre(ctx, dre.TODAS, ctx.ref_atual)
        i = html.index("Fat. Bruto - Margem Ativo Intangível")
        assert html.index("Demanda Cliente") < i < html.index("Economias de Água - Faturadas")
        assert "1.234.567" in html[i:i + 600]
    finally:
        ctx.orcado[fonte]["dados"] = d


def test_rf_novo_modelo_com_abertura_dre(sessao, tmp_path):
    """RF novo: coluna Abertura DRE, projetos com código ("[ C&R ] CORTE E RELIGAÇÃO") e sem as linhas CORTE/RELIGAÇÃO/LNA/SANÇÃO.
    As linhas RI saem da soma dos projetos × %, RI Outros é a sobra, e a sub-linha do projeto leva a parte da linha."""
    from faturamento.leitura import _classifica_um, processa_orcado
    from faturamento.projetos import aberturas, linhas_dre
    ctx = sessao.ctx
    mm, aa = ctx.ref_atual.split("/")
    mes = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"][int(mm) - 1] + "/" + aa[2:]
    sup = ctx.orcado[next(iter(ctx.orcado))]["dados"]["Sup"].iloc[0]
    linhas = [("Fat. Bruto de água - Indireto", None, 1100.0), ("[ C&R ] CORTE E RELIGAÇÃO", "CORTE 75% RELIGAÇÃO 25%", 800.0),
              ("[ FISC ] FISCALIZAÇÃO DE CORTADOS", "SANÇÃO", 100.0), ("[ VCG ] VEM COM A GENTE", "LIGAÇÃO NOVA", 100.0),
              ("[ FISC ] MULTA AB", None, 100.0), ("Fat. Bruto - Margem Ativo Intangível", None, 50.0)]
    df = pd.DataFrame([{"Sup": sup, "Abertura DRE": ab, "Rubrica": r, mes: v, "jan/30": 1, "fev/30": 1} for r, ab, v in linhas])
    caminho = tmp_path / "RF09T26.xlsx"
    df.to_excel(caminho, sheet_name="RF", index=False)
    assert _classifica_um(str(caminho), caminho.name)["tipo"] == "orcado"
    longo = processa_orcado(str(caminho), "RF")
    ctx.orcado["RF09T26"] = {"arquivo": "RF09T26.xlsx", "tipo": "rf", "dados": longo}
    try:
        o = dre.orcado(ctx, "RF09T26", dre.TODAS, ctx.ref_atual)
        assert (o["ri_CORTE"], o["ri_RELIGAÇÃO"], o["ri_SANÇÃO"], o["ri_LNA"], o["ri_OUTROS"]) == (600.0, 200.0, 100.0, 100.0, 100.0)
        assert o["margem"] == 50.0
        assert aberturas(ctx)["FISCALIZACAODECORTADOS"] == {"SANÇÃO": 1.0}      # vale mais que o regras.json (CORTE e SANÇÃO)
        corte = {p: v["RF09T26"] for p, v, _ in linhas_dre(ctx, dre.TODAS, ctx.ref_atual, "CORTE", ["RF09T26"])}
        assert corte["Corte e Religação"] == pytest.approx(600.0)
        rel = {p: v["RF09T26"] for p, v, _ in linhas_dre(ctx, dre.TODAS, ctx.ref_atual, "RELIGAÇÃO", ["RF09T26"])}
        assert rel["Corte e Religação"] == pytest.approx(200.0)
    finally:
        del ctx.orcado["RF09T26"]


def test_aviso_rf_com_projetos_sem_abertura():
    from types import SimpleNamespace
    from faturamento.dre import _avisos_abertura
    linhas = pd.DataFrame({"Sup": ["Interior"] * 3, "Rubrica": ["Fat. Bruto de água - Indireto", "[ C&R ] CORTE E RELIGAÇÃO", "[ VCG ] VEM COM A GENTE"],
                           "Referencia": ["12/2026"] * 3, "Valor": [100.0, 60.0, 40.0]})
    sem = SimpleNamespace(orcado={"RF03T26": {"arquivo": "RF03T26.xlsx", "tipo": "rf", "dados": linhas.assign(Abertura=None)}})
    assert "Abertura DRE" in _avisos_abertura(sem)[0]
    ok = SimpleNamespace(orcado={"RF03T26": {"arquivo": "RF03T26.xlsx", "tipo": "rf",
                                             "dados": linhas.assign(Abertura=[None, "CORTE 75% RELIGAÇÃO 25%", "LIGAÇÃO NOVA"])}})
    assert _avisos_abertura(ok) == []
    ruim = SimpleNamespace(orcado={"RF03T26": {"arquivo": "RF03T26.xlsx", "tipo": "rf",
                                               "dados": linhas.assign(Abertura=[None, "XPTO", "LIGAÇÃO NOVA"])}})
    assert "XPTO" in _avisos_abertura(ruim)[0]


def test_rf_com_rubricas_debaixo_dos_projetos(sessao, tmp_path):
    """RF com a coluna das linhas chamada pelo nome da SUP e as rubricas de cada projeto logo abaixo dele:
    Corte → RI Cortes, Religação → RI Religações, Notificação → RI Fiscalização, Implantação → RI Ligações - Água.
    Outros Água e Base entram em Demanda Cliente (a sobra do indireto). Projeto sem rubricas e de uma linha só
    (Vem com a Gente) vai inteiro para a linha dele."""
    from faturamento.leitura import _classifica_um, processa_orcado
    from faturamento.projetos import aberturas, linhas_dre
    ctx = sessao.ctx
    mm, aa = ctx.ref_atual.split("/")
    mes = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"][int(mm) - 1] + "/" + aa[2:]
    sup = ctx.orcado[next(iter(ctx.orcado))]["dados"]["Sup"].iloc[0]
    linhas = [("Fat. Bruto de água - Indireto", 1000.0), ("Projeto Rec. Ind. - Água", 1000.0),
              ("[ C&R ] CORTE E RELIGAÇÃO", 600.0), ("Corte", 300.0), ("Religação", 200.0), ("Outros Água", 60.0), ("Base", 40.0),
              ("[ HIDR ] FISCALIZAÇÃO DE ATIVOS", 100.0), ("Notificação", 90.0), ("Base", 10.0),
              ("[ VCG ] VEM COM A GENTE", 50.0),
              ("[ CV.A ] CRESCIMENTO VEGETATIVO ÁGUA", 250.0), ("Implantação", 230.0), ("Base", 20.0),
              ("Fat. Bruto de esgoto - Indireto", 0.0)]
    df = pd.DataFrame([{"Sup": sup, "Interior": r, mes: v, "jan/30": 1, "fev/30": 1} for r, v in linhas])
    caminho = tmp_path / "RF10T26.xlsx"
    df.to_excel(caminho, sheet_name="Planilha1", index=False)
    assert _classifica_um(str(caminho), caminho.name)["tipo"] == "orcado"
    longo = processa_orcado(str(caminho), "Planilha1")
    ctx.orcado["RF10T26"] = {"arquivo": "RF10T26.xlsx", "tipo": "rf", "dados": longo}
    try:
        o = dre.orcado(ctx, "RF10T26", dre.TODAS, ctx.ref_atual)
        assert o["iA"] == 1000.0
        assert (o["ri_CORTE"], o["ri_RELIGAÇÃO"], o["ri_SANÇÃO"], o["ri_LNA"]) == (300.0, 200.0, 90.0, 280.0)
        assert o["ri_OUTROS"] == pytest.approx(130.0)              # Outros Água 60 + Bases 40 + 10 + 20
        assert aberturas(ctx)["CORTEERELIGACAO"] == {"CORTE": 1.0, "RELIGAÇÃO": 1.0}
        corte = {p: v["RF10T26"] for p, v, _ in linhas_dre(ctx, dre.TODAS, ctx.ref_atual, "CORTE", ["RF10T26"])}
        assert corte["Corte e Religação"] == pytest.approx(300.0)
        rel = {p: v["RF10T26"] for p, v, _ in linhas_dre(ctx, dre.TODAS, ctx.ref_atual, "RELIGAÇÃO", ["RF10T26"])}
        assert rel["Corte e Religação"] == pytest.approx(200.0)
    finally:
        del ctx.orcado["RF10T26"]


def test_sub_linhas_com_o_nome_do_projeto_no_rf():
    """As sub-linhas mostram o nome do projeto como está no RF (com o código), em todos os projetos; a Base não muda."""
    import types

    import pandas as pd
    from faturamento.projetos import SEM_PROJETO, rotulo_projeto
    d = pd.DataFrame({"Rubrica": ["[ FISC ] FISCALIZAÇÃO DE CORTADOS | CORTE", "[ FAT ] FISCALIZAÇÃO DE ATIVOS",
                                  "[ VCG ] VEM COM A GENTE", "Fat. Bruto de água - Direto"],
                      "Abertura": [None, None, None, None]})
    ctx = types.SimpleNamespace(orcado={"RF": {"dados": d}})
    assert rotulo_projeto(ctx, "Fiscalização de Ativos") == "[ FAT ] FISCALIZAÇÃO DE ATIVOS"
    assert rotulo_projeto(ctx, "[ FISC ] FISCALIZAÇÃO DE CORTADOS") == "[ FISC ] FISCALIZAÇÃO DE CORTADOS"
    assert rotulo_projeto(ctx, "Vem com a Gente") == "[ VCG ] VEM COM A GENTE"
    assert rotulo_projeto(ctx, "Projeto fora do RF") == "Projeto fora do RF"
    assert rotulo_projeto(ctx, SEM_PROJETO) == SEM_PROJETO


def test_planilha_equipes_por_frente_com_prefixo_da_equipe(tmp_path):
    """Planilha "Equipes por frente" (Região, Frente de serviço, Prefixo da equipe (Nomenclatura)) e a aba Resumo ao lado:
    entra como tabela de frentes e as frentes viram os projetos do RF."""
    import openpyxl
    from faturamento.leitura import _classifica_um
    from faturamento.projetos import _grupo_do_recurso, processa_frentes
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Equipes por frente"
    ws.append(["Região", "Frente de serviço", "Prefixo da equipe (Nomenclatura)"])
    for linha in (["Interior (Lagos)", "Corte - Religa", "RIOCRSIN"], ["Interior (Lagos)", "Fiscalização", "RIOFSCIN"],
                  ["Interior (Lagos)", "Recuperação de Cortados", "RIORCSIN"], ["Leste", "VCG Leste", "RIOVCGEXTLT"],
                  ["Leste", "Corte e Religa", "RIOCRSLT"], ["Leste", "Cobrança", "RIOCOBLT"]):
        ws.append(linha)
    r = wb.create_sheet("Resumo")
    r.append(["Região", "Frente de serviço", "Qtde de prefixos", "Prefixos"])
    r.append(["Leste", "Corte e Religa", 1, "RIOCRSLT"])
    arq = tmp_path / "Equipes_por_frente_Interior_e_Leste.xlsx"
    wb.save(arq)
    c = _classifica_um(str(arq), arq.name)
    assert c == {"tipo": "frentes", "aba": "Equipes por frente"}
    t = processa_frentes(str(arq), c["aba"]).set_index("grupo")["projeto"].to_dict()
    assert t == {"RIOCRSIN": "Corte e Religação", "RIOFSCIN": "Fiscalização de Ativos", "RIORCSIN": "Fiscalização de Cortados",
                 "RIOVCGEXTLT": "Vem com a Gente", "RIOCRSLT": "Corte e Religação", "RIOCOBLT": "Cobrança"}
    g = _grupo_do_recurso(["RIOCRSIN-001", "RIOVCGEXTLT 03"], list(t))
    assert g == {"RIOCRSIN-001": "RIOCRSIN", "RIOVCGEXTLT 03": "RIOVCGEXTLT"}
