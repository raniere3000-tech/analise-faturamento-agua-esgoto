# -*- coding: utf-8 -*-
"""Tarifa nova (reajuste a partir da vigência): rateio pelos dias de leitura, leitura da planilha Área A e projeção."""
import openpyxl
import pytest

from faturamento.projecao_grupos import projeta
from faturamento.tarifa import PADRAO, PADRAO_NOVA, fracao_nova, processa_tarifa, valor_no_periodo, valor_pela_media

TAB = {"faixas": PADRAO["faixas"], "minimos": PADRAO["minimos"],
       "nova": {"faixas": PADRAO_NOVA["faixas"], "minimos": PADRAO_NOVA["minimos"]}}


def test_vigencia_padrao_01_12_2026():
    assert PADRAO_NOVA["vigencia"] == "2026-12-01"


def test_fracao_pelos_dias_de_leitura():
    # leitura 02/12, anterior 03/11 (29 dias): 28 dias antes de 01/12 e 1 depois
    assert fracao_nova("2026-12-02", 29, "2026-12-01") == pytest.approx(1 / 29)
    assert fracao_nova("2026-12-11", 30, "2026-12-01") == pytest.approx(10 / 30)
    assert fracao_nova("11/12/2026", 30, "2026-12-01") == pytest.approx(10 / 30)     # data do cronograma (dia/mês)
    assert fracao_nova("2026-11-28", 30, "2026-12-01") == 0
    assert fracao_nova("2027-01-04", 33, "2026-12-01") == 1
    assert fracao_nova(None, None, "2026-12-01", "11/2026") == 0      # sem cronograma: pela referência
    assert fracao_nova(None, None, "2026-12-01", "01/2027") == 1


def _escala(t, k):
    """Faixas e mínimos multiplicados por k (o período de k dos dias)."""
    return {"faixas": [[c, (max(i - 1, 0)) * k + 1 if i else 0, f * k, n, p] for c, i, f, n, p in t["faixas"]],
            "minimos": {c: m * k for c, m in t["minimos"].items()}}


def test_rateio_igual_consumo_por_dia():
    """100 m³ em 30 dias, 10 antes da vigência: 3,33 m³/dia × 10 dias na antiga + × 20 dias na nova (faixas proporcionais)."""
    eco = {"res": 1}
    v = valor_no_periodo(TAB, 100, "RESIDENCIAL", eco, f=20 / 30)
    pelo_dia = (valor_pela_media(_escala(TAB, 10 / 30), 100 * 10 / 30, "RESIDENCIAL", eco)
                + valor_pela_media(_escala(TAB["nova"], 20 / 30), 100 * 20 / 30, "RESIDENCIAL", eco))
    assert v == pytest.approx(pelo_dia)
    assert valor_pela_media(TAB, 100, "RESIDENCIAL", eco) < v < valor_pela_media(TAB["nova"], 100, "RESIDENCIAL", eco)
    assert valor_no_periodo(TAB, 100, "RESIDENCIAL", eco, f=0) == pytest.approx(valor_pela_media(TAB, 100, "RESIDENCIAL", eco))


def test_le_planilha_area_a(tmp_path):
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Tarifa Área A"
    ws.append(["Categoria", "Minimo (m3 por economia)", "Faixa ate (m3)", "Tarifa Normal (R$/m3)", "Tarifa Progressiva (R$/m3)", "Limita ao minimo"])
    ws.append(["RESIDENCIAL", 15, 15, 7.4157, 8.4955, "Não"])
    ws.append(["RESIDENCIAL", None, 30, 18.69, 18.69, None])
    ws.append(["RESIDENCIAL", None, None, 67.9638, 67.9638, None])
    ws.append(["PUBLICA", 15, 15, 11.214, 11.214, "Não"])
    ws.append(["PUBLICA", None, None, 24.8068, 24.8068, None])
    ws.append(["Fonte: tabela tarifária", None, None, None, None, None])
    arq = tmp_path / "Tarifa_Area_A.xlsx"
    wb.save(arq)
    t = processa_tarifa(str(arq), "Tarifa Área A")
    assert t["nova"] is True
    assert t["faixas"] == [["RESIDENCIAL", 0, 15, 7.4157, 8.4955], ["RESIDENCIAL", 16, 30, 18.69, 18.69],
                           ["RESIDENCIAL", 31, 99999999999, 67.9638, 67.9638],
                           ["PUBLICA", 0, 15, 11.214, 11.214], ["PUBLICA", 16, 99999999999, 24.8068, 24.8068]]
    assert t["minimos"] == {"RESIDENCIAL": 15, "PUBLICA": 15}


def _g(d, eco=100, vol=1000):
    return {"dA": d, "ecoA": eco, "volA": vol, "dE": 0.0, "ecoE": 0, "volE": 0}


def test_projecao_leva_o_reajuste_do_grupo():
    """Grupo que falta entra com a tarifa histórica × reajuste; o grupo já faturado com reajuste não infla o fator de tarifa."""
    refs = ["10/2026", "11/2026"]
    por_mes = {r: {"1": _g(5000.0), "2": _g(5000.0)} for r in refs}
    atual = {"1": _g(5000.0 * 1.1)}                    # faturou com 10% de reajuste (parte dos dias na tarifa nova)
    reaj = {"hist": {r: {"1": 1.0, "2": 1.0} for r in refs}, "atual": {"1": 1.1, "2": 1.3}}
    p = projeta(por_mes, refs, atual, ["2"], ["1"], reaj)
    assert p["fatores"]["A"]["bruto"]["tar"] == pytest.approx(1.0)
    assert p["grupos"]["2"]["A"]["reajuste"] == 1.3
    assert p["grupos"]["2"]["A"]["valor"] == pytest.approx(5000.0 * 1.3)
    sem = projeta(por_mes, refs, atual, ["2"], ["1"])
    assert sem["grupos"]["2"]["A"]["valor"] == pytest.approx(5000.0 * (1 + 0.5 * 0.1))   # antes: só o fator de tarifa


def test_historico_com_tarifa_nova_volta_para_a_antiga():
    refs = ["12/2026", "01/2027"]
    por_mes = {"12/2026": {"2": _g(6000.0)}, "01/2027": {"2": _g(6500.0)}}
    reaj = {"hist": {"12/2026": {"2": 1.2}, "01/2027": {"2": 1.3}}, "atual": {"2": 1.3}}
    p = projeta(por_mes, refs, {}, ["2"], [], reaj)
    assert p["grupos"]["2"]["A"]["base"]["tar"] == pytest.approx(5.0)      # 6000/1,2 e 6500/1,3 = 5 R$/m³
    assert p["grupos"]["2"]["A"]["valor"] == pytest.approx(1000 * 5.0 * 1.3)


def test_pipeline_dezembro_rateia_pelo_cronograma(tmp_path):
    """Mês da vigência: a Garantia recebe a parte nova de cada grupo e o Forecast leva o reajuste dos grupos que faltam."""
    import json
    import re

    from dados_sinteticos import gera_pasta
    from faturamento import Sessao
    from faturamento.previsao import calcula_previsao
    destino = tmp_path / "dados"
    gera_pasta(str(destino), n_ligacoes=120, n_grupos=4, mes_atual=(12, 2026), n_meses=3, grupos_faltando=1)
    s = Sessao(str(destino), progresso=lambda p, t: None)
    s.preparar()
    s.continuar()
    ctx = s.ctx
    assert ctx.tarifa["vigencia"] == "2026-12-01" and ctx.tarifa.get("nova")
    tarifas = {i["tipo"]: i for i in ctx.bases_info if "tarif" in i["tipo"].lower()}     # aba Dados: qual tarifa e a vigência
    assert tarifas["Estrutura tarifária (antiga)"]["periodo"] == "leituras até 30/11/2026"
    assert "padrão do painel" in tarifas["Estrutura tarifária (antiga)"]["arquivo"]
    assert tarifas["Tarifa nova (reajuste)"]["periodo"] == "a partir de 01/12/2026"
    html = open(s.caminho_html, encoding="utf-8").read()
    t = json.loads(re.search(r'id="tarifa-dados">(.*?)</script>', html, re.S).group(1))
    fr = t["fracoes"]["01"]                                 # cronograma sintético: grupo 01 lido em 05/12 com 28 dias
    assert (fr["leitura"], fr["dias"], fr["antes"], fr["depois"]) == ("2026-12-05", 28, 24, 4)
    sup = sorted(set(ctx.base_final["__sup"]))[0]
    p = calcula_previsao(ctx, sup)["projecao"]
    assert p["grupos"] and all(1 < i["A"]["reajuste"] < 1.5 for i in p["grupos"].values())
    assert all(v == 1 for v in p["reajuste"]["hist"]["10/2026"].values())   # mês antes da vigência: tarifa antiga
