# -*- coding: utf-8 -*-
"""Orçado por ciclo (grupo) da aba Diretas: Água e Esgoto, realizado × orçado RF e × orçado SUP.

Cada métrica tem o seu próprio peso por ciclo, separado para água e para esgoto:
  - Faturamento: média, nos últimos 3 meses, da participação do grupo no valor faturado (água ou esgoto) do mês.
  - Volume: idem, pela participação no volume faturado (Consumo Faturado, só onde > 0).
  - Economias: idem, pela participação nas economias faturadas (Economias_Totais, só onde Consumo Faturado > 0).
Orçado do ciclo = peso da métrica × orçado da DRE (diretas água/esgoto, volume e economias) do mês atual.
"""
import html

import pandas as pd

from .comparativo import agrega_por_grupo
from .dre import TODAS, _fontes, orcado
from .previsao import _refs_base, valores_grupo
from .tabelas_html import gera_tabela

RUBRICAS = (("Água", "AGUA", "dA", "volA", "ecoA"), ("Esgoto", "ESGOTO", "dE", "volE", "ecoE"))


METRICAS = ("valor", "volume", "economias")


def pesos_por_ciclo(ctx, rubrica_txt):
    """{métrica: {grupo: peso}} pela participação média do grupo nos últimos meses (cada métrica soma 1). Com cache."""
    cache = ctx.__dict__.setdefault("_cache_pesos", {})
    chave = (id(ctx.base_completa), ctx.ref_atual, rubrica_txt.upper())
    if chave not in cache:
        cache[chave] = _pesos_por_ciclo(ctx, rubrica_txt)
    return cache[chave]


def _pesos_por_ciclo(ctx, rubrica_txt):
    s = "E" if "ESGOTO" in rubrica_txt.upper() else "A"
    colunas = {"valor": "d" + s, "volume": "vol" + s, "economias": "eco" + s}
    refs = _refs_base(ctx)
    acum = {m: {} for m in METRICAS}
    n = {m: 0 for m in METRICAS}
    for r in refs:
        por_g = valores_grupo(ctx, r, TODAS)
        for m, col in colunas.items():
            total = sum(v[col] for v in por_g.values())
            if not total:
                continue
            n[m] += 1
            for g, v in por_g.items():
                acum[m][g] = acum[m].get(g, 0.0) + v[col] / total
    return {m: {g: v / n[m] for g, v in acum[m].items()} if n[m] else {} for m in METRICAS}


def _realizado_por_grupo(ctx, rubrica_txt):
    """Realizado do mês atual por grupo (todos os grupos), calculado uma vez por serviço."""
    cache = ctx.__dict__.setdefault("_cache_real_ciclo", {})
    chave = (id(ctx.base_completa), ctx.ref_atual, rubrica_txt.upper())
    if chave not in cache:
        base = ctx.base_completa
        atual = base[base["Referencia de Leitura"] == ctx.ref_atual].copy()
        atual["Grupo"] = atual["Grupo"].astype(str).str.strip()
        cache[chave] = agrega_por_grupo(atual, rubrica_txt).set_index("Grupo") if len(atual) else pd.DataFrame()
    return cache[chave]


def comparativo_orcado(ctx, rotulo_rubrica, rubrica_txt, k_fat, k_vol, k_eco, orc):
    """DataFrame no formato do comparativo: *_atual = realizado do mês, *_anterior = orçado do ciclo."""
    pesos = pesos_por_ciclo(ctx, rubrica_txt)
    real = _realizado_por_grupo(ctx, rubrica_txt)
    grupos = sorted(set().union(*pesos.values()) | set(real.index))
    linhas = []
    for g in grupos:
        r = real.loc[g] if g in real.index else None
        fat_o, vol_o, eco_o = (pesos[m].get(g, 0.0) * (orc.get(k) or 0.0)
                               for m, k in (("valor", k_fat), ("volume", k_vol), ("economias", k_eco)))
        fat_r = float(r["Faturamento"]) if r is not None else 0.0
        eco_r = float(r["Economias"]) if r is not None else 0.0
        vol_r = float(r["Volume_Faturado"]) if r is not None else 0.0
        div = lambda a, b: a / b if b else 0.0
        linhas.append({
            "Grupo": g, "Dias_Leitura_atual": 0.0, "Dias_Leitura_anterior": 0.0,
            "Faturamento_atual": fat_r, "Faturamento_anterior": fat_o,
            "Economias_atual": eco_r, "Economias_anterior": eco_o,
            "Volume_Faturado_atual": vol_r, "Volume_Faturado_anterior": vol_o,
            "Volume_Medio_atual": div(vol_r, eco_r), "Volume_Medio_anterior": div(vol_o, eco_o),
            "Tarifa_Media_atual": div(fat_r, vol_r), "Tarifa_Media_anterior": div(fat_o, vol_o),
            "Ticket_Medio_atual": div(fat_r, eco_r), "Ticket_Medio_anterior": div(fat_o, eco_o),
        })
    return pd.DataFrame(linhas)


def dados_orcados_por_grupo(ctx):
    """Todos os orçados da pasta × peso dos grupos: para o mês da análise e os meses seguintes que estiverem nas planilhas.
    Vai embutido (JSON) e a tabela é montada no navegador (relatorio.js, orcGruposDesenhar), com os filtros de SUP e grupos.
    O orçado SUP sem o mês fica vazio aqui (não usa o RF no lugar, para mostrar o que cada arquivo tem)."""
    from .dre import _fontes, fonte_substituta
    from .comparativo import _chave_ref
    fontes, _ = _fontes(ctx)
    fontes = [f for f in fontes if "SUP" not in f.upper()] + [f for f in fontes if "SUP" in f.upper()]
    atual = _chave_ref(ctx.ref_atual) or (0, 0)
    meses = sorted({r for f in fontes for r in ctx.orcado[f]["dados"]["Referencia"].dropna().unique()
                    if (_chave_ref(r) or (0, 0)) >= atual}, key=lambda r: _chave_ref(r))
    orc = {}
    for f in fontes:
        for r in meses:
            if fonte_substituta(ctx, f, r) or not (ctx.orcado[f]["dados"]["Referencia"] == r).any():
                continue
            v = orcado(ctx, f, TODAS, r)
            orc.setdefault(f, {})[r] = {k: v.get(k) for k in ("dA", "dE", "volA", "volE", "ecoA", "ecoE")}
    pesos = {s: pesos_por_ciclo(ctx, rub) for s, rub in (("A", "AGUA"), ("E", "ESGOTO"))}
    return {"mesAtual": ctx.ref_atual, "meses": meses, "fontes": [f for f in fontes if f in orc], "orc": orc, "pesos": pesos,
            "refsPeso": _refs_base(ctx)}


def orcados_por_grupo_html(ctx):
    import json
    from .formatacao import nome_mes
    d = dados_orcados_por_grupo(ctx)
    if not d["fontes"] or not d["meses"]:
        return ""
    refs = ", ".join(nome_mes(r) for r in d["refsPeso"]) or "sem meses anteriores na base"
    return ('<div class="card orc-grupos-card" id="orcGruposCard">'
            '<h2 class="prev-titulo">Orçados por grupo — todos os arquivos'
            '<span class="prev-acoes"><button type="button" class="btn-just" id="orcGruposBaixar" title="Baixar a tabela (Excel)" '
            'aria-label="Baixar a tabela (Excel)">&#11015;</button></span></h2>'
            '<p class="nota-secao">Orçado de cada grupo = orçado do mês (todas as superintendências) × peso do grupo. O peso é a média da '
            'participação do grupo no faturamento, no volume ou nas economias faturadas (separado para água e esgoto) nos 3 meses '
            f'anteriores ao mês da análise (<b>{html.escape(refs)}</b>); os meses seguintes usam o mesmo peso. '
            'A Superintendência do cabeçalho vale aqui; os grupos são escolhidos no filtro <b>Grupos</b> desta tabela.</p>'
            '<div class="orc-grupos-filtros"><label>Mês <select id="orcGruposMes"></select></label>'
            '<label>Serviço <select id="orcGruposServ"><option value="A">Água</option><option value="E">Esgoto</option>'
            '<option value="AE">Água + esgoto</option></select></label>'
            '<label>Métrica <select id="orcGruposMetrica"><option value="valor">Faturamento (R$)</option>'
            '<option value="volume">Volume (m³)</option><option value="economias">Economias</option></select></label>'
            '<span class="orc-grupos-dd"><button type="button" id="orcGruposBtnGrupos" aria-haspopup="true" aria-expanded="false">Grupos: todos ▾</button>'
            '<span class="orc-grupos-lista" id="orcGruposLista" hidden></span></span></div>'
            '<div class="tabela-wrap"><table class="tabela-dre orc-grupos-tabela" id="orcGruposTabela"><thead></thead><tbody></tbody></table></div>'
            '<script type="application/json" id="orc-grupos-dados">' + json.dumps(d, ensure_ascii=False).replace("</", "<\\/") + '</script></div>')


def gera_tabelas_orcado_ciclo_html(ctx):
    """Duas tabelas (Água e Esgoto por ciclo) contra o orçado escolhido no seletor da própria seção.
    Cada planilha gera seu par de tabelas; o seletor mostra só o par da planilha escolhida."""
    if getattr(ctx, "base_completa", None) is None or not len(ctx.orcado):
        return ""
    fontes, _ = _fontes(ctx)
    fontes = [f for f in fontes if "SUP" not in f.upper()] + [f for f in fontes if "SUP" in f.upper()]
    blocos = []
    for f in fontes:
        orc = orcado(ctx, f, TODAS, ctx.ref_atual)
        if not orc or all(orc.get(k) is None for k in ("dA", "dE")):
            continue
        tabelas = ""
        for rotulo, rub, kf, kv, ke in RUBRICAS:
            comp = comparativo_orcado(ctx, rotulo, rub, kf, kv, ke, orc)
            if not len(comp):
                continue
            slug = "orc-" + rub.lower() + "-" + "".join(c for c in f.lower() if c.isalnum())
            tabelas += gera_tabela(ctx, comp, f"{rotulo} por ciclo — Realizado × Orçado {html.escape(f)} ({ctx.mes_atual})", slug,
                                   com_dias=False, rot_atual="Realizado", rot_ant="Orçado",
                                   detalhe="diretas-esgoto" if "ESGOTO" in rub.upper() else "diretas-agua")
        if tabelas:
            blocos.append((f, tabelas))
    if not blocos:
        return ""
    e = lambda v: html.escape(v, quote=True)
    opcoes = "".join(f'<option value="{e(f)}">{html.escape(f)}</option>' for f, _ in blocos)
    seletor = ('<div class="barra-orcado-ciclo"><label>Orçado por ciclo — comparar com '
               f'<select id="selOrcCiclo" onchange="selecionarOrcadoCiclo(this.value)">{opcoes}</select></label>'
               '<p class="nota-secao">Orçado de cada grupo de leitura = orçado do mês × peso do grupo. Cada métrica tem o seu peso, separado '
               'para água e esgoto: faturamento pela participação do grupo no valor faturado, volume pela participação no volume e '
               'economias pela participação nas economias (média dos últimos 3 meses).</p></div>')
    corpo = "".join(f'<div class="orc-ciclo-bloco" data-orc-ciclo="{e(f)}"{"" if i == 0 else " hidden"}>{t}</div>'
                    for i, (f, t) in enumerate(blocos))
    return seletor + corpo + orcados_por_grupo_html(ctx)


# ---------- Aba Dados: peso de cada ciclo e orçado parcial ----------
def _ordem_grupo(g):
    from .leitura import chave_grupo
    k = chave_grupo(g)
    try:
        return (0, float(k), k)
    except ValueError:
        return (1, 0.0, k)


def pesos_ciclo_df(ctx, fonte, sup=TODAS):
    """Uma linha por ciclo (grupo), na ordem de leitura: peso no faturamento, volume e economias (água e esgoto), o peso
    acumulado e o orçado do ciclo e acumulado (orçado do mês da superintendência × peso). Numa superintendência, os pesos
    são refeitos só entre os grupos dela (somam 100%)."""
    from .leitura import chave_grupo
    orc = orcado(ctx, fonte, sup, ctx.ref_atual) or {}
    gsup = getattr(ctx, "grupo_sup", None) or {}
    pesos = {s: pesos_por_ciclo(ctx, rub) for s, rub in (("A", "AGUA"), ("E", "ESGOTO"))}
    real = {s: _realizado_por_grupo(ctx, rub) for s, rub in (("A", "AGUA"), ("E", "ESGOTO"))}
    grupos = set()
    for s in pesos.values():
        for m in s.values():
            grupos |= set(m)
    if sup != TODAS:
        grupos = {g for g in grupos if gsup.get(chave_grupo(g)) == sup}
    grupos = sorted(grupos, key=_ordem_grupo)
    if not grupos:
        return pd.DataFrame()
    norm = {}
    for s in ("A", "E"):
        for m in METRICAS:
            tot = sum(pesos[s][m].get(g, 0.0) for g in grupos)
            norm[(s, m)] = {g: (pesos[s][m].get(g, 0.0) / tot if tot else 0.0) for g in grupos}
    linhas, acum = [], {"A": 0.0, "E": 0.0}
    for g in grupos:
        fat = lambda s: float(real[s].loc[g, "Faturamento"]) if len(real[s]) and g in real[s].index else 0.0
        l = {"Grupo": g, "Superintendência": gsup.get(chave_grupo(g), "SEM SUP"),
             "Faturado no mês": "Sim" if fat("A") or fat("E") else "Não"}
        for s, nome, k in (("A", "Água", "dA"), ("E", "Esgoto", "dE")):
            p = norm[(s, "valor")][g]
            acum[s] += p
            l[f"% {nome} (faturamento)"] = p
            l[f"% {nome} acumulado"] = acum[s]
            l[f"Orçado {nome} do ciclo"] = p * (orc.get(k) or 0.0)
            l[f"Orçado {nome} acumulado"] = acum[s] * (orc.get(k) or 0.0)
            l[f"Realizado {nome}"] = fat(s)
            l[f"% {nome} (volume)"] = norm[(s, "volume")][g]
            l[f"% {nome} (economias)"] = norm[(s, "economias")][g]
        linhas.append(l)
    return pd.DataFrame(linhas)


def pesos_ciclo_html(ctx):
    """Tópico da aba Dados: a % de cada ciclo e o orçado parcial (acumulado até o ciclo), por orçado e superintendência."""
    from .dre import lista_sups, _nome_sup
    from .formatacao import fmt_num, nome_mes
    import json
    if getattr(ctx, "base_completa", None) is None or not len(ctx.orcado):
        return '<p class="nota-secao">Sem planilha de orçado ou sem base de faturamento.</p>'
    fontes, _ = _fontes(ctx)
    fontes = [f for f in fontes if "SUP" not in f.upper()] + [f for f in fontes if "SUP" in f.upper()]
    sups = [s for s in lista_sups(ctx) if s != "SEM SUP"]
    e = lambda v: html.escape(str(v), quote=True)
    pct = lambda v: fmt_num(v * 100, 2) + "%"
    moeda = lambda v: "R$ " + fmt_num(v, 2)
    blocos, primeiro = [], True
    for f in fontes:
        for sup in sups:
            df = pesos_ciclo_df(ctx, f, sup)
            if not len(df):
                continue
            cab = ["Grupo", "Faturado no mês", "% Água", "% Água acumulado", "Orçado água do ciclo", "Orçado água acumulado",
                   "% Esgoto", "% Esgoto acumulado", "Orçado esgoto do ciclo", "Orçado esgoto acumulado",
                   "Projeção água do ciclo", "Projeção água acumulada", "Projeção esgoto do ciclo", "Projeção esgoto acumulada"]
            corpo = []
            for _, l in df.iterrows():
                cls = ' class="ciclo-faturado"' if l["Faturado no mês"] == "Sim" else ""
                cls += (f' data-pa="{l["% Água (faturamento)"]:.10f}" data-pe="{l["% Esgoto (faturamento)"]:.10f}"'
                        f' data-fat="{1 if l["Faturado no mês"] == "Sim" else 0}"'
                        f' data-ra="{l["Realizado Água"]:.2f}" data-re="{l["Realizado Esgoto"]:.2f}"')
                corpo.append(f"<tr{cls}><td>{html.escape(str(l['Grupo']))}</td><td>{l['Faturado no mês']}</td>"
                             + "".join(f'<td class="num">{fn(l[c])}</td>' for fn, c in (
                                 (pct, "% Água (faturamento)"), (pct, "% Água acumulado"), (moeda, "Orçado Água do ciclo"),
                                 (moeda, "Orçado Água acumulado"), (pct, "% Esgoto (faturamento)"), (pct, "% Esgoto acumulado"),
                                 (moeda, "Orçado Esgoto do ciclo"), (moeda, "Orçado Esgoto acumulado")))
                             + '<td class="num proj-a">-</td><td class="num proj-aa">-</td>'
                               '<td class="num proj-e">-</td><td class="num proj-ea">-</td></tr>')
            fat = df[df["Faturado no mês"] == "Sim"]
            pa, pe = fat["% Água (faturamento)"].sum(), fat["% Esgoto (faturamento)"].sum()
            oa = df["Orçado Água do ciclo"].sum()
            oe = df["Orçado Esgoto do ciclo"].sum()
            corpo.append(f'<tr class="linha-total"><td>Total</td><td>{len(fat)} de {len(df)} faturados</td>'
                         f'<td class="num">100,00%</td><td></td><td class="num">{moeda(oa)}</td><td></td>'
                         f'<td class="num">100,00%</td><td></td><td class="num">{moeda(oe)}</td><td></td>'
                         '<td class="num proj-ta">-</td><td></td><td class="num proj-te">-</td><td></td></tr>')
            resumo = (f'<p class="nota-secao"><b>Orçado parcial dos grupos já faturados em {html.escape(nome_mes(ctx.ref_atual))}</b>: '
                      f'água {pct(pa)} do orçado = <b>{moeda(pa * oa)}</b> (realizado {moeda(fat["Realizado Água"].sum())}); '
                      f'esgoto {pct(pe)} = <b>{moeda(pe * oe)}</b> (realizado {moeda(fat["Realizado Esgoto"].sum())}).</p>'
                      '<p class="nota-secao peso-proj-resumo" hidden></p>')
            nome_xlsx = f"peso_ciclos_{''.join(c for c in f if c.isalnum())}_{sup}"
            botao = (f'<button type="button" class="btn-just peso-baixar" data-arquivo="{e(nome_xlsx)}" title="Baixar a tabela com a '
                     'projeção digitada (Excel)" aria-label="Baixar a tabela com a projeção digitada (Excel)">&#11015;</button>')
            dados_js = json.dumps(df.to_dict(orient="records"), ensure_ascii=False).replace("</", "<\\/")
            blocos.append(f'<div class="peso-ciclo-bloco" data-fonte="{e(f)}" data-sup="{e(sup)}"{"" if primeiro else " hidden"}>'
                          f'<h4>{html.escape(f)} — {html.escape(_nome_sup(sup))} {botao}</h4>{resumo}'
                          '<div class="tabela-wrap"><table class="tabela-dados tabela-peso-ciclo"><thead><tr>'
                          + "".join(f"<th>{c}</th>" for c in cab) + "</tr></thead><tbody>" + "".join(corpo) + "</tbody></table></div>"
                          f'<script type="application/json" class="peso-ciclo-dados">{dados_js}</script></div>')
            primeiro = False
    if not blocos:
        return '<p class="nota-secao">Sem orçado de diretas no mês para calcular o peso dos ciclos.</p>'
    refs = ", ".join(nome_mes(r) for r in _refs_base(ctx)) or "sem meses anteriores na base"
    opc = lambda itens: "".join(f'<option value="{e(v)}">{html.escape(t)}</option>' for v, t in itens)
    return ('<p class="nota-secao">Quanto cada ciclo (grupo de leitura) pesa no orçado do mês, para fazer o orçado parcial: '
            'some a % dos grupos que já faturaram e multiplique pelo orçado. O peso é a média da participação do grupo no '
            f'faturamento de água (ou de esgoto) nos 3 meses anteriores (<b>{html.escape(refs)}</b>), o mesmo do Orçado por ciclo da '
            'aba Diretas. Numa superintendência, a % é refeita só entre os grupos dela e o orçado é o dela. O Excel traz também a % '
            'pelo volume e pelas economias. Linhas em destaque: grupos que já faturaram no mês. Para projetar outro valor, digite o '
            'faturamento de água e/ou de esgoto do mês: as colunas Projeção repartem esse valor pela % de cada ciclo. O valor fica salvo para o mês (neste navegador e na pasta '
            'conectada, para quem abrir a mesma pasta) e vai no Excel.</p>'
            f'<div class="peso-ciclo-filtros" data-ref="{e(ctx.ref_atual)}">'
            f'<label>Orçado <select class="peso-ciclo-sel" data-campo="fonte">{opc([(f, f) for f in fontes])}</select></label> '
            f'<label>Superintendência <select class="peso-ciclo-sel" data-campo="sup">{opc([(s, _nome_sup(s)) for s in sups])}</select></label>'
            '<label>Projetar faturamento de água R$ <input type="text" inputmode="decimal" class="peso-proj" data-serv="a" '
            'placeholder="ex.: 9.500.000" aria-label="Faturamento de água para projetar por ciclo"></label>'
            '<label>de esgoto R$ <input type="text" inputmode="decimal" class="peso-proj" data-serv="e" '
            'placeholder="ex.: 500.000" aria-label="Faturamento de esgoto para projetar por ciclo"></label>'
            '</div>' + "".join(blocos))
