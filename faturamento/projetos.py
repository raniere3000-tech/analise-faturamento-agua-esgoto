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
  - projeto = coluna Projeto da tabela (se houver), a linha do RF de regras.json "projetos_rf" ou a própria frente; orçado = linha do RF com o mesmo nome do projeto.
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


def _cabecalho_csv(caminho):
    """(linha, separador, nomes) do cabeçalho de um CSV com ; , ou tab, ou None."""
    import csv
    from .leitura import BYTES_CABECALHO, _texto_csv
    for n, l in enumerate(_texto_csv(caminho, BYTES_CABECALHO).splitlines()[:31]):
        sep = ";" if l.count(";") else max((",", "\t"), key=l.count)
        nomes = [c.strip().strip('"') for c in next(csv.reader([l], delimiter=sep), [])]
        if eh_atividades(nomes) or eh_frentes(nomes):
            return n, sep, nomes
    return None


def tipo_csv_projetos(caminho):
    """Classificação do CSV que não abriu com ponto e vírgula: "atividades", "frentes" ou None."""
    try:
        c = _cabecalho_csv(caminho)
    except (OSError, ValueError, UnicodeDecodeError):
        return None
    return None if c is None else "frentes" if eh_frentes(c[2]) else "atividades"


def processa_frentes(caminho, aba=0):
    import os
    from .leitura import _encoding_csv, le_dataframe
    c = _cabecalho_csv(caminho) if caminho.lower().endswith(".csv") else None
    if c:
        df = pd.read_csv(caminho, sep=c[1], skiprows=c[0], dtype=str, encoding=_encoding_csv(caminho), encoding_errors="replace")
        df.columns = [str(x).strip().strip('"') for x in df.columns]
    else:
        df = le_dataframe(caminho, sheet_name=aba)
    k = _chaves(df.columns)
    grupo = k.get("GRUPODEEQUIPES") or k.get("GRUPODEEQUIPE")
    t = pd.DataFrame({"grupo": df[grupo].astype(str).str.strip().str.upper(), "frente": df[k["FRENTEDESERVICOS"]].astype(str).str.strip()})
    rf = {chave_texto(f): p for f, p in (REGRAS.get("projetos_rf") or {}).items()}     # frente → linha do RF (regras.json)
    padrao = t["frente"].map(lambda f: rf.get(chave_texto(f), f))
    t["projeto"] = df[k["PROJETO"]].astype(str).str.strip() if "PROJETO" in k else padrao
    t.loc[t["projeto"].isin(["", "nan", "None"]), "projeto"] = padrao
    t = t[~t["grupo"].isin(["", "NAN", "NONE"]) & ~t["frente"].isin(["", "nan", "None"])]
    return t.drop_duplicates("grupo").reset_index(drop=True)


def _le_tres_colunas(caminho, aba=0):
    """Recurso, Matrícula e Data do export das atividades, sem carregar as outras centenas de colunas (o arquivo inteiro
    não cabe na memória do navegador). Excel: lido linha a linha (openpyxl, só leitura); CSV: separador ; , ou tab."""
    import csv
    import os
    alvo = ("RECURSO", "MATRICULA", "DATA")
    if os.path.splitext(caminho)[1].lower() in (".xlsx", ".xlsm"):
        from openpyxl import load_workbook
        from .leitura import abre_excel
        wb = load_workbook(abre_excel(caminho)[0], read_only=True, data_only=True)
        try:
            ws = wb[aba] if isinstance(aba, str) else wb.worksheets[aba or 0]
            idx, linhas = None, []
            for n, row in enumerate(ws.iter_rows(values_only=True)):
                if idx is None:
                    k = [chave_texto(v) for v in row]
                    if all(a in k for a in alvo):
                        idx = [k.index(a) for a in alvo]
                    elif n > 30:
                        break
                    continue
                if row and any(v is not None for v in row):
                    linhas.append([row[i] if i < len(row) else None for i in idx])
        finally:
            wb.close()
        if idx is None:
            raise ValueError("cabeçalho com Recurso, Matrícula e Data não encontrado")
        return pd.DataFrame(linhas, columns=["recurso", "lig", "data"])
    if os.path.splitext(caminho)[1].lower() == ".xls":
        from .leitura import le_dataframe
        d = le_dataframe(caminho, sheet_name=aba)
        k = _chaves(d.columns)
        return pd.DataFrame({"recurso": d[k["RECURSO"]], "lig": d[k["MATRICULA"]], "data": d[k["DATA"]]})
    from .leitura import _encoding_csv
    cab = _cabecalho_csv(caminho)
    if cab:
        n, sep, nomes = cab
        k = [chave_texto(c) for c in nomes]
        if all(a in k for a in alvo):
            cols = [nomes[k.index(a)] for a in alvo]
            enc = _encoding_csv(caminho)
            d = pd.read_csv(caminho, sep=sep, skiprows=n, dtype=str, usecols=lambda c: str(c).strip().strip('"') in cols,
                            encoding=enc, encoding_errors="replace")
            d.columns = [str(c).strip().strip('"') for c in d.columns]
            return pd.DataFrame({"recurso": d[cols[0]], "lig": d[cols[1]], "data": d[cols[2]]})
    raise ValueError("cabeçalho com Recurso, Matrícula e Data não encontrado")


_FORMATOS_DATA = ("%d/%m/%Y %H:%M:%S", "%d/%m/%Y %H:%M", "%d/%m/%Y", "%d/%m/%y %H:%M:%S", "%d/%m/%y %H:%M", "%d/%m/%y",
                  "%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M", "%Y-%m-%d", "%d-%m-%Y", "%d.%m.%Y", "%Y/%m/%d")


def _data(valor):
    """Data da atividade como vier do export: data do Excel, número de série do Excel ou texto (dd/mm/aaaa, dd/mm/aa,
    aaaa-mm-dd, com ou sem hora). None se não der."""
    import datetime as dt
    if valor is None:
        return None
    if isinstance(valor, dt.datetime):
        return valor
    if isinstance(valor, dt.date):
        return dt.datetime(valor.year, valor.month, valor.day)
    t = str(valor).strip()
    try:
        n = float(t.replace(",", "."))
        return dt.datetime(1899, 12, 30) + dt.timedelta(days=n) if 20000 < n < 80000 else None
    except ValueError:
        pass
    for f in _FORMATOS_DATA:
        try:
            return dt.datetime.strptime(t, f)
        except ValueError:
            continue
    return None


def _data_do_nome(caminho):
    """Data do nome do export diário (Atividades-INTERIOR_01_12_26.xlsx → 01/12/2026), ou None."""
    import datetime as dt
    import os
    import re
    m = re.search(r"(?<!\d)(\d{1,2})[_\-.](\d{1,2})[_\-.](\d{4}|\d{2})(?!\d)", os.path.basename(caminho))
    if not m:
        return None
    d, mes, a = (int(x) for x in m.groups())
    try:
        return dt.datetime(a + 2000 if a < 100 else a, mes, d)
    except ValueError:
        return None


def processa_atividades(caminho, aba=0):
    """Só o que o cruzamento usa: ligação, mês (MM/AAAA), data e o Recurso. O arquivo tem centenas de colunas.
    Data que não der para ler fica com a data do nome do arquivo (o export é diário)."""
    df = _le_tres_colunas(caminho, aba)
    unicos = pd.unique(df["data"])
    mapa = {}
    for v in unicos:
        mapa[v if v == v else None] = _data(v if v == v else None)
    quando = df["data"].map(lambda v: mapa.get(v if v == v else None))
    padrao = _data_do_nome(caminho)
    if padrao is not None:
        quando = quando.map(lambda d: padrao if d is None else d)
    t = pd.DataFrame({"lig": _lig(df["lig"]), "recurso": df["recurso"].astype(str).str.strip().str.upper(),
                      "quando": pd.to_datetime(quando, errors="coerce")})
    t["ref"] = t["quando"].dt.strftime("%m/%Y")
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
    projs = [p for p in av["__projeto"].unique() if p != SEM_PROJETO]
    com_linha = [f for f in fontes if any(_orcado_projeto(ctx, f, sup, ref, p) is not None for p in projs)]
    fonte = (com_linha or fontes or [None])[0]        # o RF que tem as linhas dos projetos (ex.: RF3), RFs antes do RF SUP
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
    achou = av[av["__projeto"] != SEM_PROJETO]
    cobre = (f'<b>{fmt_num(len(achou))} de {fmt_num(len(av))} lançamentos</b> acharam a O.S. no mês '
             f'({fmt_num(float(achou["Valor Parcela"].sum()) / total_v * 100 if total_v else 0, 0)}% do valor). ')
    return (f'<div class="card proj-card"><h2>Indiretas por projeto (frente de serviço) — {nome_mes_}</h2>'
            f'<p class="nota-secao">{cobre}Cada evento faturado do serviço avulso procura a O.S. executada na mesma matrícula e no mesmo mês '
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
    av = getattr(ctx, "avulso", None)
    eventos = achados = 0
    if av is not None and "__projeto" in av.columns:
        p = av["__projeto"].dropna()
        eventos, achados = len(p), int((p != SEM_PROJETO).sum())
    meses = ", ".join(sorted(a["ref"].dropna().unique(), key=lambda r: (r[3:], r[:2]))[-4:])
    return {"atividades": len(a), "frentes": int(f["frente"].nunique()), "recursos_sem_frente": sem[:30],
            "eventos": eventos, "achados": achados, "meses": meses}
