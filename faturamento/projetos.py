# -*- coding: utf-8 -*-
"""Faturamento por projeto (frente de serviço): cruza cada evento faturado do serviço avulso com a equipe que executou
a O.S. na mesma matrícula e no mesmo mês, e soma por frente/projeto contra o orçado do RF.

Arquivos na pasta (reconhecidos pelas colunas, qualquer nome):
  - atividades executadas (export do sistema de campo): colunas Recurso, Matrícula e Data;
  - tabela de frentes: colunas Grupo de equipes e Frente de Serviços (e, se quiserem, Projeto = nome da linha no RF).
Regras:
  - equipe = o grupo da tabela com que o Recurso começa (RIOCERLT 01 → RIOCERLT);
  - o mês é sempre a referência do faturamento: a O.S. precisa ser do mesmo mês; sem O.S. compatível no mês, o valor fica
    em "Sem projeto identificado" (soma da classe não muda);
  - só as classes de regras.json "projetos_classes" abrem por frente (cortes, religações, fiscalização); a frente da O.S.
    precisa estar na lista da classe. Mais de uma O.S. compatível no mês: vale a mais recente;
  - projeto = coluna Projeto da tabela (se houver) ou a própria frente; orçado = linha do RF com o mesmo nome do projeto.
"""
import html
import json

import pandas as pd

from .config import REGRAS, chave_texto

SEM_PROJETO = "Sem projeto identificado"
COL_RECURSO, COL_MATRICULA, COL_DATA = "Recurso", "Matrícula", "Data"


def _chaves(colunas):
    return {chave_texto(c): c for c in colunas}


def eh_frentes(colunas):
    k = _chaves(colunas)
    return ("GRUPODEEQUIPES" in k or "GRUPODEEQUIPE" in k) and "FRENTEDESERVICOS" in k


def eh_atividades(colunas):
    k = _chaves(colunas)
    return {"RECURSO", "MATRICULA", "DATA"}.issubset(k)


def _lig(serie):
    """Número da ligação comparável entre arquivos: só dígitos, sem zeros à esquerda e sem o '.0' do Excel."""
    s = serie.astype(str).str.strip().str.replace(r"\.0+$", "", regex=True).str.replace(r"\D", "", regex=True)
    return s.str.lstrip("0")


def processa_frentes(caminho, aba=0):
    from .leitura import le_dataframe
    df = le_dataframe(caminho, sheet_name=aba)
    k = _chaves(df.columns)
    grupo = k.get("GRUPODEEQUIPES") or k.get("GRUPODEEQUIPE")
    t = pd.DataFrame({"grupo": df[grupo].astype(str).str.strip().str.upper(), "frente": df[k["FRENTEDESERVICOS"]].astype(str).str.strip()})
    t["projeto"] = df[k["PROJETO"]].astype(str).str.strip() if "PROJETO" in k else t["frente"]
    t.loc[t["projeto"].isin(["", "nan", "None"]), "projeto"] = t["frente"]
    t = t[~t["grupo"].isin(["", "NAN", "NONE"]) & ~t["frente"].isin(["", "nan", "None"])]
    return t.drop_duplicates("grupo").reset_index(drop=True)


def processa_atividades(caminho, aba=0):
    """Só o que o cruzamento usa: ligação, mês (MM/AAAA), data e o Recurso. O arquivo tem centenas de colunas."""
    from .leitura import le_dataframe, padroniza_referencia
    df = le_dataframe(caminho, sheet_name=aba)
    k = _chaves(df.columns)
    t = pd.DataFrame({"lig": _lig(df[k["MATRICULA"]]), "recurso": df[k["RECURSO"]].astype(str).str.strip().str.upper(),
                      "data": df[k["DATA"]].astype(str).str.strip()})
    t["ref"] = padroniza_referencia(t["data"].str.slice(0, 10))
    t["quando"] = pd.to_datetime(t["data"], errors="coerce", dayfirst=True)
    t = t[(t["lig"] != "") & t["ref"].notna()]
    return t[["lig", "ref", "recurso", "quando"]].reset_index(drop=True)


def _grupo_do_recurso(recursos, grupos):
    """Recurso → grupo da tabela com que ele começa (o mais longo primeiro: RIOCALTL não vira RIOCAL...)."""
    ordem = sorted(grupos, key=len, reverse=True)
    return {r: next((g for g in ordem if r.startswith(g)), None) for r in recursos}


def classes_compativeis():
    """{classe do avulso: {frente (chave_texto)}} de regras.json."""
    return {cl: {chave_texto(f) for f in frentes} for cl, frentes in (REGRAS.get("projetos_classes") or {}).items()}


def atribui(ctx):
    """Acrescenta ao serviço avulso as colunas __frente, __projeto e __equipe (uma vez por análise)."""
    av = ctx.avulso
    if getattr(ctx, "projetos_pronto", False) or av is None or not len(av):
        return
    ctx.projetos_pronto = True
    frentes, ativ = getattr(ctx, "frentes", None), getattr(ctx, "atividades", None)
    if frentes is None or not len(frentes) or ativ is None or not len(ativ) or "N. da Ligacao" not in av.columns:
        return
    compat = classes_compativeis()
    g = _grupo_do_recurso(ativ["recurso"].unique(), frentes["grupo"].tolist())
    a = ativ.assign(grupo=ativ["recurso"].map(g)).dropna(subset=["grupo"])
    info = frentes.set_index("grupo")
    a = a.assign(frente=a["grupo"].map(info["frente"]), projeto=a["grupo"].map(info["projeto"]))
    a["kfrente"] = a["frente"].map(chave_texto)
    a = a.sort_values("quando", ascending=False, na_position="last")
    por_chave = {}
    for lig, ref, kf, fr, pj, gr in a[["lig", "ref", "kfrente", "frente", "projeto", "grupo"]].itertuples(index=False):
        por_chave.setdefault((lig, ref), []).append((kf, fr, pj, gr))       # já na ordem: a mais recente primeiro
    lig_av = _lig(av["N. da Ligacao"])
    fr_l, pj_l, eq_l = [], [], []
    for lig, ref, cl in zip(lig_av, av["Referencia"], av["Classe"]):
        ok = compat.get(cl)
        achou = None
        if ok:
            achou = next(((fr, pj, gr) for kf, fr, pj, gr in por_chave.get((lig, ref), ()) if kf in ok), None)
            if achou is None:
                achou = (SEM_PROJETO, SEM_PROJETO, "")
        fr_l.append(achou[0] if achou else None); pj_l.append(achou[1] if achou else None); eq_l.append(achou[2] if achou else None)
    ctx.avulso = av.assign(__frente=fr_l, __projeto=pj_l, __equipe=eq_l)


def tem_projetos(ctx):
    av = getattr(ctx, "avulso", None)
    return av is not None and "__projeto" in av.columns and av["__projeto"].notna().any()


def _orcado_projeto(ctx, fonte, sup, ref, projeto):
    """Linha do RF com o nome do projeto (comparado sem acento/espaço), no mês e na superintendência."""
    from .dre import TODAS, _sup_orcado
    info = ctx.orcado.get(fonte)
    if not info or projeto == SEM_PROJETO:
        return None
    d = info["dados"]
    d = d[(d["Referencia"] == ref) & (d["Rubrica"].map(chave_texto) == chave_texto(projeto))]
    if sup != TODAS and len(d):
        d = d[d["Sup"].map(_sup_orcado) == _sup_orcado(sup)]
    return float(d["Valor"].sum()) if len(d) else None


def _avulso_mes(ctx, sup, ref):
    from .dre import _filtra
    av = _filtra(ctx.avulso, sup)
    if av is None or not len(av):
        return av
    return av[(av["Referencia"] == ref) & (av["Classe"] != "EXCLUIR") & av["__projeto"].notna()]


def _classes_do_projeto(ctx):
    """{projeto: classes em que as frentes dele podem entrar} — o orçado do projeto só vai na linha da DRE se for uma classe só."""
    compat, r = classes_compativeis(), {}
    fr = getattr(ctx, "frentes", None)
    if fr is None:
        return r
    for f, p in zip(fr["frente"], fr["projeto"]):
        for cl, ok in compat.items():
            if chave_texto(f) in ok:
                r.setdefault(p, set()).add(cl)
    return r


def linhas_dre(ctx, sup, ref, classe, fontes):
    """Sub-linhas da DRE de uma classe: [(projeto, {fonte: orçado}, realizado)], com "Sem projeto identificado" no fim."""
    if not tem_projetos(ctx):
        return []
    av = _avulso_mes(ctx, sup, ref)
    if av is None or not len(av):
        return []
    av = av[av["Classe"] == classe]
    if not len(av):
        return []
    soma = av.groupby("__projeto")["Valor Parcela"].sum()
    so_uma = {p for p, cls in _classes_do_projeto(ctx).items() if cls == {classe}}
    linhas = [(p, {f: (_orcado_projeto(ctx, f, sup, ref, p) if p in so_uma else None) for f in fontes}, float(v))
              for p, v in soma.sort_values(ascending=False).items() if p != SEM_PROJETO]
    if SEM_PROJETO in soma.index:
        linhas.append((SEM_PROJETO, {f: None for f in fontes}, float(soma[SEM_PROJETO])))
    return linhas


def quadro_html(ctx, sup, ref):
    """Quadro da aba Indiretas: um projeto por linha (eventos, faturado, orçado, Δ, % do orçado, ticket, participação),
    com as equipes de cada projeto ao clicar."""
    from .dre import _fontes
    from .formatacao import fmt_num, nome_mes
    nome_mes_ = html.escape(nome_mes(ref))
    if not tem_projetos(ctx):
        falta = []
        if getattr(ctx, "atividades", None) is None or not len(ctx.atividades):
            falta.append("o arquivo das atividades executadas (colunas Recurso, Matrícula e Data)")
        if getattr(ctx, "frentes", None) is None or not len(ctx.frentes):
            falta.append("a tabela de frentes (colunas Grupo de equipes e Frente de Serviços)")
        if not falta:
            return ""
        return (f'<div class="card proj-card"><h2>Indiretas por projeto (frente de serviço) — {nome_mes_}</h2>'
                f'<p class="nota-secao">Para abrir o faturamento das indiretas por projeto, coloque na pasta {" e ".join(falta)}.</p></div>')
    av = _avulso_mes(ctx, sup, ref)
    if av is None or not len(av):
        return ""
    fontes, _ = _fontes(ctx)
    sups = [f for f in fontes if (ctx.orcado.get(f) or {}).get("tipo") == "sup"]
    fonte = (sups or fontes or [None])[0]
    lig = _lig(av["N. da Ligacao"])
    total_v = float(av["Valor Parcela"].sum())
    g = av.assign(__l=lig).groupby("__projeto").agg(v=("Valor Parcela", "sum"), n=("__l", "nunique"))
    eq = av.assign(__l=lig).groupby(["__projeto", "__equipe"]).agg(v=("Valor Parcela", "sum"), n=("__l", "nunique"))
    R = lambda x: "–" if x is None else "R$ " + fmt_num(x, 0)
    pct = lambda x: "–" if x is None else fmt_num(x * 100, 0) + "%"
    cor = lambda x: "" if x is None else "proj-ok" if x >= 1 else "proj-atencao" if x >= 0.9 else "proj-baixo"
    ordem = [p for p in g.sort_values("v", ascending=False).index if p != SEM_PROJETO] + ([SEM_PROJETO] if SEM_PROJETO in g.index else [])
    linhas, soma_orc = [], 0.0
    for i, p in enumerate(ordem):
        v, n = float(g.loc[p, "v"]), int(g.loc[p, "n"])
        o = _orcado_projeto(ctx, fonte, sup, ref, p) if fonte else None
        soma_orc += o or 0.0
        at = v / o if o else None
        dif = v - o if o is not None else None
        sem = p == SEM_PROJETO
        equipes = eq.loc[p] if p in eq.index.get_level_values(0) else None
        tem_eq = equipes is not None and not sem and len(equipes) > 0
        foco = ' tabindex="0"' if tem_eq else ""
        linhas.append(f'<tr class="{"proj-sem" if sem else "dre-forte proj-linha"}" data-proj="{i}"{foco}>'
                      f'<td class="dre-rotulo">{"▸ " if tem_eq else ""}{html.escape(p)}</td><td class="num">{fmt_num(n)}</td><td class="num">{R(v)}</td>'
                      f'<td class="num">{R(o)}</td><td class="num {"" if dif is None else "proj-ok" if dif >= 0 else "proj-baixo"}">'
                      f'{"–" if dif is None else ("+" if dif > 0 else "") + R(dif)}</td><td class="num"><span class="proj-pct {cor(at)}">{pct(at)}</span></td>'
                      f'<td class="num">{"R$ " + fmt_num(v / n, 2) if n else "–"}</td><td class="num">{pct(v / total_v if total_v else None)}</td></tr>')
        if tem_eq:
            for e_, (ve, ne) in equipes.sort_values("v", ascending=False).iterrows():
                linhas.append(f'<tr class="proj-equipe" data-de="{i}" hidden><td class="dre-rotulo">{html.escape(str(e_))}</td><td class="num">{fmt_num(int(ne))}</td>'
                              f'<td class="num">{R(float(ve))}</td><td></td><td></td><td></td><td class="num">{"R$ " + fmt_num(float(ve) / ne, 2) if ne else "–"}</td>'
                              f'<td class="num">{pct(float(ve) / total_v if total_v else None)}</td></tr>')
    n_tot = int(lig.nunique())
    linhas.append(f'<tr class="linha-total"><td class="dre-rotulo">Total (cortes, religações e fiscalização)</td><td class="num">{fmt_num(n_tot)}</td>'
                  f'<td class="num">{R(total_v)}</td><td class="num">{R(soma_orc or None)}</td><td></td><td></td>'
                  f'<td class="num">{"R$ " + fmt_num(total_v / n_tot, 2) if n_tot else "–"}</td><td class="num">100%</td></tr>')
    classes = ", ".join(sorted(classes_compativeis()))
    return (f'<div class="card proj-card"><h2>Indiretas por projeto (frente de serviço) — {nome_mes_}</h2>'
            '<p class="nota-secao">Cada evento faturado do serviço avulso procura a O.S. executada na mesma matrícula e no mesmo mês '
            '(referência do faturamento), por uma equipe de frente compatível com a classe; a equipe vem do começo do Recurso e a frente, '
            f'da tabela Grupo de equipes × Frente de Serviços. Classes abertas: {html.escape(classes)}. Sem O.S. compatível no mês, o valor '
            f'fica em <b>{SEM_PROJETO}</b>. Orçado: a linha do {html.escape(fonte or "RF")} com o nome do projeto (coluna Projeto da tabela, '
            'ou a própria frente). Clique no projeto para ver as equipes.</p>'
            '<div class="tabela-wrap"><table class="tabela-dre proj-tabela"><thead><tr><th>Projeto / frente</th><th>Eventos</th>'
            f'<th>Faturado (R$)</th><th>Orçado<br>{html.escape(fonte or "")}</th><th>Δ R$</th><th>% do orçado</th><th>Ticket médio</th>'
            '<th>Part. no total</th></tr></thead><tbody>' + "".join(linhas) + "</tbody></table></div></div>")


def resumo_leitura(ctx):
    """Linha para "Bases carregadas": quantas atividades e equipes, e quantas não acharam frente."""
    a, f = getattr(ctx, "atividades", None), getattr(ctx, "frentes", None)
    if a is None or f is None or not len(a) or not len(f):
        return None
    g = _grupo_do_recurso(a["recurso"].unique(), f["grupo"].tolist())
    sem = sorted(r for r, x in g.items() if x is None)
    return {"atividades": len(a), "frentes": int(f["frente"].nunique()), "recursos_sem_frente": sem[:30]}
