# -*- coding: utf-8 -*-
"""DRE: a linha do orçado "Fat. Bruto - Margem Ativo Intangível" aparece abaixo do faturamento indireto (RI Outros),
só com o orçado (sem realizado) e sem entrar no Faturamento Bruto."""
import pandas as pd
import pytest

from dados_sinteticos import gera_pasta
from faturamento import Sessao, dre
from faturamento.dados import NOME_LINHA_DRE


@pytest.fixture(scope="module")
def sessao(tmp_path_factory):
    destino = tmp_path_factory.mktemp("margem") / "dados"
    gera_pasta(str(destino), com_dre=True)
    s = Sessao(str(destino), progresso=lambda pct, desc: None)
    s.preparar()
    s.continuar()
    return s


def test_linha_abaixo_das_indiretas():
    chaves = [l[0] for l in dre.LINHAS]
    assert chaves.index("ri_OUTROS") < chaves.index("margem") < chaves.index("ecoA")
    assert NOME_LINHA_DRE["margem"] == "Fat. Bruto - Margem Ativo Intangível"


def test_orcado_mostra_a_linha_sem_somar_no_bruto(sessao):
    ctx = sessao.ctx
    fonte = next(n for n, i in ctx.orcado.items() if i["tipo"] == "rf")
    d = ctx.orcado[fonte]["dados"]
    antes = dre.orcado(ctx, fonte, dre.TODAS)
    extra = pd.DataFrame({"Sup": [d["Sup"].iloc[0]], "Referencia": [ctx.ref_atual], "Valor": [123456.78],
                          "Rubrica": ["Fat. Bruto - Margem Ativo Intangível"]})
    ctx.orcado[fonte]["dados"] = pd.concat([d, extra], ignore_index=True)
    try:
        depois = dre.orcado(ctx, fonte, dre.TODAS)
        assert depois["margem"] == pytest.approx(123456.78)
        assert depois["bruto"] == pytest.approx(antes["bruto"]) and depois.get("iA") == pytest.approx(antes.get("iA"))
        for k in ("_cache_dre", "_orcados_do_mes"):
            ctx.__dict__.pop(k, None)
        html = dre.tabela_dre(ctx, dre.TODAS, ctx.ref_atual)
        i = html.index("Fat. Bruto - Margem Ativo Intangível")
        assert html.index("RI Outros - Água") < i < html.index(">Economias")
        assert "R$ 123.457" in html[i:i + 300]
    finally:
        ctx.orcado[fonte]["dados"] = d
