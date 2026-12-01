# -*- coding: utf-8 -*-
"""Cálculos de análise: Top 100 quedas, resumo por grupo e consumo mínimo por matrícula."""
import os

import numpy as np
import pandas as pd

from .config import CONSUMO_MINIMO_POR_CATEGORIA, MINIMO_POR_TIPO_ECONOMIA
from .formatacao import nome_mes_curto, normaliza_texto


_CACHE_COMP = {}          # (id das tabelas, rubrica) -> comparação por ligação (a parte cara do Top 100), reaproveitada


def _texto(serie):
    """str + strip calculado uma vez por valor distinto (bem mais rápido que .astype(str).str.strip() na coluna inteira)."""
    return serie.map({u: ("" if u is None or (isinstance(u, float) and u != u) else str(u).strip()) for u in serie.unique()})


def comparativo_ligacoes(df_at, df_ant, rubrica):
    """Uma linha por ligação que faturou a rubrica nos dois meses: consumo e valor de cada mês, nome, grupo, categoria,
    SUP e situação de lançamento. Calculado uma vez por par de tabelas e rubrica (cache)."""
    chave = (id(df_at), id(df_ant), len(df_at), len(df_ant), rubrica)
    if chave in _CACHE_COMP:
        return _CACHE_COMP[chave]
    com_sit = "Situacao Lancamento" in df_at.columns and "Situacao Lancamento" in df_ant.columns
    serv = "E" if "ESGOTO" in rubrica.upper() else "A"

    def lado(df, atual):
        filtro = (df["__serv"] == serv) if "__serv" in df.columns else df["Rubrica"].str.contains(rubrica, case=False, na=False)
        extras = ["Nome Cliente", "Grupo", "Categoria", "__sup"] if atual else []
        cols = [c for c in ["N. Ligação", "Consumo Faturado", "Valor (R$)", "Situacao Lancamento"] + extras if c in df.columns]
        d = df.loc[filtro, cols]                       # só as colunas usadas (não copia a tabela inteira)
        out = pd.DataFrame({"N. Ligação": _texto(d["N. Ligação"]),
                            "Consumo": pd.to_numeric(d["Consumo Faturado"], errors="coerce").fillna(0),
                            "Valor": pd.to_numeric(d["Valor (R$)"], errors="coerce").fillna(0),
                            "Sit": _texto(d["Situacao Lancamento"]) if com_sit else ""})
        aggs = {"Consumo": "sum", "Valor": "sum", "Sit": "first"}
        if atual:
            for c, nome in (("Nome Cliente", "Nome_Cliente"), ("Grupo", "Grupo"), ("Categoria", "Categoria"), ("__sup", "Superintendência")):
                out[nome] = _texto(d[c]) if c in d.columns else ""
                aggs[nome] = "first"
        return out.groupby("N. Ligação", sort=False).agg(aggs)

    at, ant = lado(df_at, True), lado(df_ant, False)
    comp = at.join(ant, how="inner", lsuffix="_Atual", rsuffix="_Anterior").reset_index()
    comp.attrs["com_sit"] = com_sit
    if len(_CACHE_COMP) > 8:
        _CACHE_COMP.clear()
    _CACHE_COMP[chave] = comp
    return comp


def gera_top100_quedas(df_at, df_ant, rubrica, ref_at, ref_ant, aumento=False, por_grupo=False, sup=None):
    """Top 100 ligações com maior queda de consumo (ou maior aumento, com `aumento=True`) entre os dois meses.
    sup: só as ligações dessa superintendência (None/TODAS = todas).
    por_grupo=True: as 100 maiores de CADA grupo, na ordem geral (+ coluna Superintendência) — o Top 100 de qualquer
    conjunto de grupos sai dessa lista, e é isso que o filtro de grupos usa no navegador."""
    base = comparativo_ligacoes(df_at, df_ant, rubrica)
    com_sit = base.attrs.get("com_sit", False)
    if sup and sup != "TODAS":
        base = base[base["Superintendência"] == sup]
    p = "Aumento" if aumento else "Queda"
    sinal = -1 if aumento else 1
    dif = sinal * (base["Consumo_Anterior"] - base["Consumo_Atual"])
    comp = base[dif > 0].copy()
    comp[f"{p}_Consumo"] = dif[dif > 0]
    ant_pos = comp["Consumo_Anterior"] > 0
    # no aumento, quem não consumia no mês anterior fica sem % (vazio), em vez de 0%
    comp[f"{p}_%"] = np.where(ant_pos, comp[f"{p}_Consumo"] / comp["Consumo_Anterior"].where(ant_pos, 1) * 100,
                              np.nan if aumento else 0)
    comp[f"{p}_Valor_R$"] = sinal * (comp["Valor_Anterior"] - comp["Valor_Atual"])
    comp = comp.sort_values(f"{p}_Consumo", ascending=False, kind="stable")
    comp = comp.groupby("Grupo", sort=False).head(100) if por_grupo else comp.head(100)
    comp["Ranking"] = range(1, len(comp) + 1)

    col_nome_at, col_nome_ant = f"Consumo {ref_at}", f"Consumo {ref_ant}"
    col_valor_at, col_valor_ant = f"Valor R$ {ref_at}", f"Valor R$ {ref_ant}"
    col_sit_at, col_sit_ant = f"Situação Lançamento {ref_at}", f"Situação Lançamento {ref_ant}"
    comp = comp.rename(columns={"Sit_Atual": col_sit_at, "Sit_Anterior": col_sit_ant,
                                "Consumo_Atual": col_nome_at, "Consumo_Anterior": col_nome_ant,
                                "Valor_Atual": col_valor_at, "Valor_Anterior": col_valor_ant})
    return comp[["Ranking", "N. Ligação", "Nome_Cliente", "Grupo", "Categoria"]
                + ([col_sit_at, col_sit_ant] if com_sit else [])
                + [col_nome_at, col_nome_ant, f"{p}_Consumo", f"{p}_%", col_valor_at, col_valor_ant, f"{p}_Valor_R$"]
                + (["Superintendência"] if por_grupo else [])].reset_index(drop=True)


def gera_top100_aumentos(df_at, df_ant, ref_at, ref_ant, sup=None):
    """(água, esgoto): Top 100 ligações com maior aumento de consumo."""
    print("📈 Calculando Top 100 clientes com maior aumento de consumo...")
    return tuple(gera_top100_quedas(df_at, df_ant, rub, ref_at, ref_ant, aumento=True, sup=sup) for rub in ("AGUA", "ESGOTO"))


def monta_dados_resumo_grupo(ctx):
    """Consolida água+esgoto por grupo para alimentar KPIs, gráfico, insights e tabela resumo."""
    print("📊 Montando dados de resumo consolidado por grupo...")
    resumo = ctx.comp_agua.merge(
        ctx.comp_esgoto, on="Grupo", how="outer", suffixes=("_agua", "_esgoto")
    ).fillna(0)

    resumo["FatAgua_Atual"] = resumo["Faturamento_atual_agua"]
    resumo["FatAgua_Anterior"] = resumo["Faturamento_anterior_agua"]
    resumo["FatEsgoto_Atual"] = resumo["Faturamento_atual_esgoto"]
    resumo["FatEsgoto_Anterior"] = resumo["Faturamento_anterior_esgoto"]
    resumo["Fat_Atual"] = resumo["FatAgua_Atual"] + resumo["FatEsgoto_Atual"]
    resumo["Fat_Anterior"] = resumo["FatAgua_Anterior"] + resumo["FatEsgoto_Anterior"]

    resumo["Eco_Atual"] = resumo[["Economias_atual_agua", "Economias_atual_esgoto"]].max(axis=1)
    resumo["Eco_Anterior"] = resumo[["Economias_anterior_agua", "Economias_anterior_esgoto"]].max(axis=1)

    resumo["VolFat_Atual"] = resumo["Volume_Faturado_atual_agua"]
    resumo["VolFat_Anterior"] = resumo["Volume_Faturado_anterior_agua"]

    if not ctx.df_minimo_por_grupo.empty:
        minimo = ctx.df_minimo_por_grupo[["Grupo", "Acima_Atual", "Acima_Ant"]].copy()
        resumo = resumo.merge(minimo, on="Grupo", how="left").fillna(0)
    else:
        resumo["Acima_Atual"] = 0
        resumo["Acima_Ant"] = 0

    # dias 0 = grupo sem leitura no mês (ou sem esgoto): não entra na média, senão puxa os dias para baixo
    for sufixo in ("atual", "anterior"):
        cols = [f"Dias_Leitura_{sufixo}_agua", f"Dias_Leitura_{sufixo}_esgoto"]
        resumo[f"Dias_Leitura_{sufixo.capitalize()}"] = resumo[cols].where(resumo[cols] > 0).mean(axis=1).fillna(0)

    colunas_finais = [
        "Grupo", "FatAgua_Atual", "FatAgua_Anterior", "FatEsgoto_Atual", "FatEsgoto_Anterior",
        "Fat_Atual", "Fat_Anterior", "Eco_Atual", "Eco_Anterior",
        "VolFat_Atual", "VolFat_Anterior", "Acima_Atual", "Acima_Ant",
        "Dias_Leitura_Atual", "Dias_Leitura_Anterior"
    ]
    return resumo[colunas_finais].sort_values("Grupo").reset_index(drop=True)


def calcula_minimo_matricula(linha):
    """Devolve o mínimo (m³) da matrícula, ou None se a categoria não tem mínimo cadastrado."""
    qtds = {c: float(linha.get(c, 0) or 0) for c in MINIMO_POR_TIPO_ECONOMIA}
    tipos_presentes = [c for c, q in qtds.items() if q > 0]
    if len(tipos_presentes) > 1:                      # ligação mista
        return sum(q * MINIMO_POR_TIPO_ECONOMIA[c] for c, q in qtds.items())
    minimo_cat = CONSUMO_MINIMO_POR_CATEGORIA.get(normaliza_texto(linha.get("Categoria", "")))
    if minimo_cat is None:
        return None
    return minimo_cat * sum(qtds.values())


def exporta_top100(df_atual, df_anterior, ref_atual, ref_anterior, caminho_saida):
    print("🏆 Calculando Top 100 clientes com maior queda de consumo...")

    top_agua_df = gera_top100_quedas(df_atual, df_anterior, "AGUA", ref_atual, ref_anterior)
    top_esg_df = gera_top100_quedas(df_atual, df_anterior, "ESGOTO", ref_atual, ref_anterior)

    from .tabelas_html import xlsx_bytes            # xlsxwriter ou openpyxl, o que estiver instalado
    os.makedirs(os.path.dirname(caminho_saida), exist_ok=True)
    with open(caminho_saida, "wb") as f:
        f.write(xlsx_bytes({"Top100_Agua": top_agua_df, "Top100_Esgoto": top_esg_df}))

    print(f"✅ Top 100 quedas exportado para: {caminho_saida}")
    return top_agua_df, top_esg_df


def classifica_minimo(agua):
    """Para linhas de ÁGUA: o mesmo cálculo da tabela Acima × Abaixo do mínimo, linha a linha, para a base detalhada.
    Devolve DataFrame (mesmo índice) com: minimo_economia (m³ por economia da categoria; vazio na mista), minimo
    (mínimo da matrícula), conta (texto da conta) e classe (Acima / Abaixo / Fora: motivo)."""
    tipos = list(MINIMO_POR_TIPO_ECONOMIA)
    d = pd.DataFrame(index=agua.index)
    qtds = pd.DataFrame({c: pd.to_numeric(agua[c], errors="coerce").fillna(0) if c in agua.columns else 0.0 for c in tipos},
                        index=agua.index)
    consumo = pd.to_numeric(agua.get("Consumo Faturado", 0), errors="coerce").fillna(0)
    economias = qtds.sum(axis=1)
    cats = agua["Categoria"].fillna("") if "Categoria" in agua.columns else pd.Series("", index=agua.index)
    base = qtds.assign(Categoria=cats)
    base["Minimo_Matricula"] = minimo_matricula_vetorizado(base) if len(base) else pd.Series(dtype=float)
    mista = (qtds > 0).sum(axis=1) > 1
    min_cat = cats.map({c: CONSUMO_MINIMO_POR_CATEGORIA.get(normaliza_texto(c)) for c in cats.unique()}).astype(float)
    d["minimo_economia"] = min_cat.where(~mista)
    d["minimo"] = base["Minimo_Matricula"]

    def conta(chave):                                  # texto calculado uma vez por combinação (categoria + quantidades)
        cat, *qs = chave
        partes = [(q, c) for q, c in zip(qs, tipos) if q > 0]
        if len(partes) > 1:
            total = sum(q * MINIMO_POR_TIPO_ECONOMIA[c] for q, c in partes)
            nome = lambda c: c.replace("Qtd. Economia ", "")
            return " + ".join(f"{q:g} {nome(c)} × {MINIMO_POR_TIPO_ECONOMIA[c]:g}" for q, c in partes) + f" = {total:g} m³"
        m = CONSUMO_MINIMO_POR_CATEGORIA.get(normaliza_texto(cat))
        n = sum(qs)
        if m is None:
            return f"categoria {cat or '(vazia)'} sem mínimo cadastrado"
        return f"{n:g} economia(s) × {m:g} ({cat}) = {m * n:g} m³"
    chaves = list(zip(cats, *[qtds[c] for c in tipos]))
    textos = {k: conta(k) for k in set(chaves)}
    d["conta"] = [textos[k] for k in chaves]
    classe = (consumo > d["minimo"]).map({True: "Acima", False: "Abaixo"})
    classe = classe.where(d["minimo"].notna(), "Fora: categoria sem mínimo")
    classe = classe.where(economias > 0, "Fora: sem economia")
    classe = classe.where(consumo > 0, "Fora: consumo 0")
    d["classe"] = classe
    return d


def minimo_matricula_vetorizado(df):
    """Mesma regra de `calcula_minimo_matricula`, para a tabela inteira de uma vez (NaN = categoria sem mínimo)."""
    tipos = list(MINIMO_POR_TIPO_ECONOMIA)
    qtds = df[tipos].astype(float)
    mista = (qtds > 0).sum(axis=1) > 1
    minimo_misto = sum(qtds[c] * MINIMO_POR_TIPO_ECONOMIA[c] for c in tipos)
    cats = df["Categoria"].fillna("")
    unicas = cats.unique()
    minimo_cat = cats.map({c: CONSUMO_MINIMO_POR_CATEGORIA.get(normaliza_texto(c)) for c in unicas}).astype(float)
    return minimo_misto.where(mista, minimo_cat * qtds.sum(axis=1))


def dados_variacao_categoria_cidade(ctx):
    """Faturamento direto (água e esgoto) do mês anterior e do atual por grupo × SUP × categoria × cidade × serviço.
    Vai embutido no relatório; a tabela da aba Análise soma no navegador pela visão (categoria ou cidade), pelo serviço e
    pelos filtros de Superintendência e Grupo (relatorio.js, varCatDesenhar)."""
    from .leitura import chave_grupo
    partes = []
    for mes, df in (("an", ctx.df_anterior), ("at", ctx.df_atual)):
        if df is None or not len(df):
            continue
        serv = df["__serv"] if "__serv" in df.columns else df["Rubrica"].astype(str).str.upper().map(
            lambda r: "E" if "ESGOTO" in r else "A" if "AGUA" in r else "")
        cid = df["__cidade"] if "__cidade" in df.columns else df.get("Nome da Localidade", pd.Series("", index=df.index))
        consumo = pd.to_numeric(df["Consumo Faturado"], errors="coerce").fillna(0)
        eco = pd.to_numeric(df["Economias_Totais"], errors="coerce").fillna(0) if "Economias_Totais" in df.columns else consumo * 0
        # economias acima do mínimo: mesma regra da tabela Acima × Abaixo do mínimo (só linhas de água)
        agua = serv == "A"
        acima = pd.Series(0.0, index=df.index)
        if agua.any() and "Categoria" in df.columns:
            cl = classifica_minimo(df[agua])
            qtd = sum(pd.to_numeric(df.loc[agua, c], errors="coerce").fillna(0) if c in df.columns else 0.0 for c in MINIMO_POR_TIPO_ECONOMIA)
            acima.loc[agua] = qtd.where(cl["classe"] == "Acima", 0.0)
        t = pd.DataFrame({"m": mes, "g": df["Grupo"].map({g: chave_grupo(g) for g in df["Grupo"].dropna().unique()}),
                          "sup": df["__sup"] if "__sup" in df.columns else "", "cat": df.get("Categoria", pd.Series("", index=df.index)),
                          "cid": cid, "s": serv, "v": pd.to_numeric(df["Valor (R$)"], errors="coerce").fillna(0),
                          # economias e volume faturados: só onde Consumo Faturado > 0 (regra do Comparativo das Diretas)
                          "eco": eco.where(consumo > 0, 0.0), "vol": consumo.where(consumo > 0, 0.0), "aci": acima})
        t = t[t["s"].isin(["A", "E"])]
        for c in ("g", "sup", "cat", "cid"):
            t[c] = t[c].astype(object).where(t[c].notna(), "").astype(str).str.strip()
        t["cat"] = t["cat"].replace("", "SEM CATEGORIA")
        t["cid"] = t["cid"].replace("", "SEM CIDADE")
        partes.append(t.groupby(["m", "g", "sup", "cat", "cid", "s"], sort=False)[["v", "eco", "vol", "aci"]].sum().reset_index())
    if not partes:
        return None
    a = pd.concat(partes, ignore_index=True)
    dims = {c: sorted(a[c].unique()) for c in ("g", "sup", "cat", "cid")}
    idx = {c: {v: i for i, v in enumerate(dims[c])} for c in dims}
    linhas = [[0 if m == "an" else 1, idx["g"][g], idx["sup"][sp], idx["cat"][ct], idx["cid"][cd], 0 if s == "A" else 1, round(float(v), 2),
               round(float(e), 2), round(float(vo), 2), round(float(ac), 2)]
              for m, g, sp, ct, cd, s, v, e, vo, ac in a.itertuples(index=False)]
    return {"atual": ctx.mes_atual_curto, "anterior": ctx.mes_anterior_curto, "dims": dims, "linhas": linhas}


def gera_variacao_categoria_cidade_html(ctx):
    import html
    import json
    d = dados_variacao_categoria_cidade(ctx)
    if not d:
        return ""
    return ('<div class="card var-cat-card" id="varCatCard">'
            f'<h2 class="prev-titulo">Variação do faturamento direto por categoria e cidade — {html.escape(ctx.mes_atual_curto)} × '
            f'{html.escape(ctx.mes_anterior_curto)}<span class="prev-acoes"><button type="button" class="btn-just" id="varCatBaixar" '
            'title="Baixar a tabela (Excel)" aria-label="Baixar a tabela (Excel)">&#11015;</button></span></h2>'
            '<p class="nota-secao">Faturamento direto (Valor das rubricas de água e esgoto da fatura) do mês anterior e do atual, '
            'pela categoria ou pela cidade da ligação. Economias e volume faturados contam só onde o Consumo Faturado é maior que 0 '
            '(como no Comparativo das Diretas); tarifa média = faturamento ÷ volume. Em <b>Total</b>, como no Resumo: economias = '
            'a maior entre água e esgoto, volume = o da água e tarifa = faturamento total ÷ volume da água. Economias acima do mínimo: '
            'mesma regra da tabela Acima × Abaixo do mínimo (economias de água com consumo acima do mínimo da matrícula). '
            'Segue os filtros de Superintendência e Grupo do cabeçalho. Clique no título de uma coluna para ordenar.</p>'
            '<div class="orc-grupos-filtros"><label>Visão <select id="varCatVisao"><option value="cat">Categoria</option>'
            '<option value="cid">Cidade</option></select></label>'
            '<label>Faturamento <select id="varCatServ"><option value="T">Total (água + esgoto)</option><option value="A">Água</option>'
            '<option value="E">Esgoto</option></select></label></div>'
            '<div class="tabela-wrap"><table class="tabela-dre var-cat-tabela" id="varCatTabela"><thead></thead><tbody></tbody></table></div>'
            '<script type="application/json" id="var-cat-dados">' + json.dumps(d, ensure_ascii=False).replace("</", "<\\/") + '</script></div>')


def dados_consumo_categoria_mes(ctx):
    """Consumo faturado (m³) de todos os meses da pasta por mês × grupo × SUP × categoria × serviço (água / esgoto).
    Só linhas com Consumo Faturado > 0 (regra do Comparativo das Diretas). Vai embutido no relatório; a tabela da aba Análise
    soma no navegador pela visão (categoria, grupo ou grupo e categoria), pelo serviço e pelos filtros (relatorio.js, conCatDesenhar)."""
    from .leitura import chave_grupo
    b = getattr(ctx, "base_completa", None)
    if b is None or not len(b):
        b = getattr(ctx, "base_final", None)
    if b is None or not len(b) or "Consumo Faturado" not in b.columns:
        return None
    serv = b["__serv"] if "__serv" in b.columns else b["Rubrica"].astype(str).str.upper().map(
        lambda r: "E" if "ESGOTO" in r else "A" if "AGUA" in r else "")
    consumo = pd.to_numeric(b["Consumo Faturado"], errors="coerce").fillna(0)
    ok = serv.isin(["A", "E"]) & (consumo > 0)
    b, serv, consumo = b[ok], serv[ok], consumo[ok]
    if not len(b):
        return None
    t = pd.DataFrame({"m": b["Referencia de Leitura"].astype(str).values,
                      "g": b["Grupo"].map({g: chave_grupo(g) for g in b["Grupo"].dropna().unique()}).values,
                      "sup": (b["__sup"] if "__sup" in b.columns else pd.Series("", index=b.index)).values,
                      "cat": (b["Categoria"] if "Categoria" in b.columns else pd.Series("", index=b.index)).values,
                      "s": serv.values, "vol": consumo.values})
    for c in ("g", "sup", "cat"):
        t[c] = t[c].astype(object).where(t[c].notna(), "").astype(str).str.strip()
    t["cat"] = t["cat"].replace("", "SEM CATEGORIA")
    a = t.groupby(["m", "g", "sup", "cat", "s"], sort=False)["vol"].sum().reset_index()
    meses = sorted(a["m"].unique(), key=lambda r: (r[3:], r[:2]))
    dims = {c: sorted(a[c].unique()) for c in ("g", "sup", "cat")}
    idx = {c: {v: i for i, v in enumerate(dims[c])} for c in dims}
    im = {m: i for i, m in enumerate(meses)}
    linhas = [[im[m], idx["g"][g], idx["sup"][sp], idx["cat"][ct], 0 if s == "A" else 1, round(float(v), 2)]
              for m, g, sp, ct, s, v in a.itertuples(index=False)]
    return {"meses": meses, "rotulos": [nome_mes_curto(m) for m in meses], "dims": dims, "linhas": linhas}


def gera_consumo_categoria_mes_html(ctx):
    import html
    import json
    d = dados_consumo_categoria_mes(ctx)
    if not d:
        return ""
    return ('<div class="card con-cat-card" id="conCatCard">'
            '<h2 class="prev-titulo">Consumo faturado por categoria — mês a mês<span class="prev-acoes"><button type="button" '
            'class="btn-just" id="conCatBaixar" title="Baixar a tabela (Excel)" aria-label="Baixar a tabela (Excel)">&#11015;</button>'
            '</span></h2>'
            '<p class="nota-secao">Consumo faturado (m³) de cada mês da pasta, pela categoria e pelo grupo da ligação no próprio mês. '
            'Conta só onde o Consumo Faturado é maior que 0 (como no Comparativo das Diretas). Δ % = último mês × o anterior. '
            'Segue os filtros de Superintendência e Grupo do cabeçalho. Clique no título de uma coluna para ordenar.</p>'
            '<div class="orc-grupos-filtros"><label>Visão <select id="conCatVisao"><option value="cat">Categoria</option>'
            '<option value="g">Grupo</option><option value="gc">Grupo e categoria</option></select></label>'
            '<label>Consumo <select id="conCatServ"><option value="0">Água</option><option value="1">Esgoto</option></select></label></div>'
            '<div class="tabela-wrap"><table class="tabela-dre con-cat-tabela" id="conCatTabela"><thead></thead><tbody></tbody></table></div>'
            '<script type="application/json" id="con-cat-dados">' + json.dumps(d, ensure_ascii=False).replace("</", "<\\/") + '</script></div>')
