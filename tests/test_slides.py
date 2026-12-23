# -*- coding: utf-8 -*-
"""Slides da apresentação (PowerPoint com tabelas editáveis) no modelo da apresentação de resultados."""
import io
import os

import pytest

pptx = pytest.importorskip("pptx")

from faturamento.slides import gera_pptx  # noqa: E402

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _tab(n=3):
    linhas = [{"tipo": "cab", "cels": [{"t": "Classe"}, {"t": "Realizado"}, {"t": "Δ %\nvs RF SUP"}]}]
    linhas += [{"tipo": "corpo", "cels": [{"t": f"Linha {i}"}, {"t": f"R$ {i}.000", "al": "r"}, {"t": "-7,3%", "al": "r", "fundo": "FFC7CE", "cor": "9C0006"}]}
               for i in range(n)]
    linhas.append({"tipo": "total", "cels": [{"t": "Total"}, {"t": "R$ 9.000", "al": "r"}, {"t": "1,0%", "al": "r"}]})
    return {"tipo": "tabela", "fonte": 9.5, "cab_fonte": 9, "linhas": linhas}


def _abre(spec):
    return pptx.Presentation(io.BytesIO(gera_pptx(spec)))


def test_slides_no_layout_do_modelo_com_rodape_numero_e_data():
    spec = {"sup": "Leste", "mes": "Novembro/2026", "atualizado": "Dados atualizados até 22/11/2026",
            "slides": [{"titulo": "DRE", "largura": 7.55, "texto_dre": True, "itens": [_tab(20)]},
                       {"titulo": "Análise de Garantia", "itens": [{"tipo": "kpis", "cards": [{"rot": "Garantia total", "val": "R$ 1,00", "nota": "1 matrícula(s)"}]},
                                                                  _tab(), {"tipo": "sub", "t": "Por grupo"}, _tab(12)]},
                       {"titulo": "Faturamento Indireto — Andamento do Mês",
                        "itens": [{"tipo": "dias", "dias": [{"n": i, "passou": i <= 13} for i in range(1, 20)], "texto": "13º de 19 dias úteis"}, _tab()]}]}
    p = _abre(spec)
    assert [s.slide_layout.name for s in p.slides] == ["CONTEUDO"] * 3
    assert [next(ph for ph in s.placeholders if ph.placeholder_format.type == 1).text for s in p.slides] == ["DRE", "Análise de Garantia", "Faturamento Indireto — Andamento do Mês"]
    rodape = [sh.text_frame.text for sh in p.slides[0].slide_layout.shapes if sh.has_text_frame and "Superintendência" in sh.text_frame.text]
    assert rodape == ["Superintendência Leste  |  Novembro/2026"]
    for s in p.slides:
        nomes = [sh.name for sh in s.shapes]
        assert "Slide Number Placeholder 0" in nomes and "Dados atualizados" in nomes      # página e data (editável)
        ids = [sh.shape_id for sh in s.shapes]
        assert len(ids) == len(set(ids))
    dre = p.slides[0]
    assert any(sh.has_text_frame and sh.text_frame.text.startswith("Faturamento Direto Água") for sh in dre.shapes)   # texto do modelo
    tabela = next(sh for sh in dre.shapes if sh.has_table)
    assert abs(tabela.width / 914400 - 7.55) < 0.01 and tabela.top / 914400 + tabela.height / 914400 <= 6.81       # cabe acima do rodapé
    t = tabela.table
    assert t.cell(0, 2).text == "Δ %\nvs RF SUP" and t.cell(1, 1).text == "R$ 0.000"
    cab = t.cell(0, 0).text_frame.paragraphs[0].runs[0].font
    assert cab.bold and str(cab.color.rgb) == "FFFFFF" and cab.name == "Calibri"
    neg = t.cell(1, 2).text_frame.paragraphs[0].runs[0].font
    assert str(neg.color.rgb) == "9C0006"
    garantia = p.slides[1]
    assert any(sh.name.startswith("Cartão") for sh in garantia.shapes)
    assert sum(1 for sh in garantia.shapes if sh.has_table) == 2
    assert sum(1 for sh in p.slides[2].shapes if sh.name.startswith("Dia útil")) == 19


def test_tabela_grande_diminui_a_letra_para_caber():
    p = _abre({"sup": "Interior", "mes": "Novembro/2026", "slides": [{"titulo": "Teste", "itens": [_tab(30)]}]})
    tabela = next(sh for sh in p.slides[0].shapes if sh.has_table)
    assert (tabela.top + tabela.height) / 914400 <= 6.85
    tam = tabela.table.cell(1, 0).text_frame.paragraphs[0].runs[0].font.size.pt
    assert 7.5 <= tam < 9.5


def test_site_relatorio_e_worker_ligados():
    idx = open(os.path.join(RAIZ, "index.html"), encoding="utf-8").read()
    js = open(os.path.join(RAIZ, "faturamento", "assets", "relatorio.js"), encoding="utf-8").read()
    wk = open(os.path.join(RAIZ, "analisador.worker.js"), encoding="utf-8").read()
    ex = open(os.path.join(RAIZ, "executor_web.py"), encoding="utf-8").read()
    assert 'data-slides="1"' in idx and "window.baixarSlidesSite" in idx and "w.gerarSlides(true)" in idx   # só sem divergentes
    assert 'data-slides="com"' not in idx and "garantia sem divergentes" not in idx
    assert "async function slidesSpec(semDiv)" in js and "async function gerarSlides(semDiv)" in js
    assert '"faturamento/slides.py"' in wk and '"faturamento/assets/modelo_slides.pptx"' in wk and "faseSlides" in wk
    assert "python_pptx-1.0.2-py3-none-any.whl" in wk and os.path.exists(os.path.join(RAIZ, "lib", "python_pptx-1.0.2-py3-none-any.whl"))
    assert "def slides(spec_json, caminho)" in ex


def test_quadro_do_dre_traz_as_justificativas_do_painel():
    """O quadro de texto do slide DRE sai das justificativas do painel (não do texto fixo do modelo), com o negrito."""
    texto = {"secoes": [{"titulo": "Faturamento Direto Água", "pars": [[["Grupo 501: ", True], ["Queda de ", False], ["R$ 1.000", True]]]},
                        {"titulo": "Observações gerais", "pars": [[["Mês com feriado.", False]]]}]}
    p = _abre({"sup": "Interior", "mes": "Dezembro/2026", "slides": [{"titulo": "DRE", "largura": 7.55, "texto_dre": texto, "itens": [_tab(5)]}]})
    caixa = next(sh for sh in p.slides[0].shapes if sh.has_text_frame and sh.name == "Text 4")
    pars = [[(r.text, bool(r.font.bold)) for r in par.runs] for par in caixa.text_frame.paragraphs]
    assert pars == [[("Faturamento Direto Água", True)], [("Grupo 501: ", True), ("Queda de ", False), ("R$ 1.000", True)],
                    [("Observações gerais", True)], [("Mês com feriado.", False)]]
    assert "515" not in caixa.text_frame.text                     # o texto antigo do modelo não aparece mais
    vazio = _abre({"slides": [{"titulo": "DRE", "texto_dre": {"secoes": []}, "itens": [_tab(5)]}]})
    caixa = next(sh for sh in vazio.slides[0].shapes if sh.has_text_frame and sh.name == "Text 4")
    assert "Sem justificativas" in caixa.text_frame.text
    js = open(os.path.join(RAIZ, "faturamento", "assets", "relatorio.js"), encoding="utf-8").read()
    assert "texto_dre: slJustificativas(sup)" in js and "prevRecalcularTodas();\n    const sup = ESTADO.sup" in js
