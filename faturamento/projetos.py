# -*- coding: utf-8 -*-
"""Faturamento por projeto (frente de serviço): cruza cada evento faturado do serviço avulso com a equipe que executou
a O.S. na mesma matrícula e no mesmo mês, e soma por frente/projeto contra o orçado do RF.

Arquivos na pasta (reconhecidos pelas colunas, qualquer nome):
  - atividades executadas (export do sistema de campo): colunas Recurso, Matrícula e Data;
  - tabela de frentes: colunas Grupo de equipes e Frente de Serviços, ou EQUIPE e SETOR (e, se quiserem, Projeto = nome da linha no RF).
Regras:
  - executor = Recurso da O.S. na mesma matrícula e no mesmo mês (referência do faturamento);
  - equipe = o grupo da tabela com que o Recurso começa (RIOCERLT 01 → RIOCERLT) ou, se não houver, o mesmo código de
    equipe de outra região (RIOCRSIN-001 → RIOCRSLT);
  - projeto = coluna Projeto da tabela (se houver), a linha do RF de regras.json "projetos_rf" ou a própria frente;
  - regras.json "projetos_classes" diz em que linhas de indireta cada projeto fatura (Corte e Religa: CORTE e RELIGAÇÃO...);
    só essas classes abrem por projeto. Mais de uma O.S. no mês: vale a mais recente de projeto compatível;
  - sem executor, ou executor sem projeto compatível: o valor fica na Base (a soma da classe não muda);
  - orçado = linha do RF com o nome do projeto (total) e, por linha de indireta, as linhas "Projeto | Linha" (Corte e Religa | CORTE).
"""
import html
import json
import re

import pandas as pd

from .config import REGRAS, chave_texto

SEM_PROJETO = "Base (sem executor no projeto)"
COL_RECURSO, COL_MATRICULA, COL_DATA = "Recurso", "Matrícula", "Data"


def _chaves(colunas):
    return {chave_texto(c): c for c in colunas}


_COLS_EQUIPE = ("GRUPODEEQUIPES", "GRUPODEEQUIPE", "EQUIPE", "EQUIPES", "PREFIXODAEQUIPE*")
_COLS_FRENTE = ("FRENTEDESERVICOS", "FRENTEDESERVICO", "SETOR")


def _col(k, nomes):
    """Coluna pelo nome (sem acento/espaço); "X*" aceita o que começa com X ("Prefixo da equipe (Nomenclatura)")."""
    for n in nomes:
        if n.endswith("*"):
            achou = next((c for kk, c in k.items() if kk.startswith(n[:-1])), None)
            if achou is not None:
                return achou
        elif n in k:
            return k[n]
    return None


def eh_frentes(colunas):
    """Tabela de recurso por projeto: Grupo de equipes × Frente de Serviços, EQUIPE × SETOR, ou Prefixo da equipe × Frente de
    serviço (planilha "Equipes por frente", com a Região ao lado) — o setor/frente é o projeto
    da equipe). O export das atividades (Recurso, Matrícula, Data) nunca é tabela de frentes, mesmo com Equipe e Setor."""
    k = _chaves(colunas)
    return _col(k, _COLS_EQUIPE) is not None and _col(k, _COLS_FRENTE) is not None and not eh_atividades(colunas)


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
    grupo, frente = _col(k, _COLS_EQUIPE), _col(k, _COLS_FRENTE)
    t = pd.DataFrame({"grupo": df[grupo].astype(str).str.strip().str.upper(), "frente": df[frente].astype(str).str.strip()})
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


def _base_recurso(r):
    """Código da equipe sem o número nem a região: RIOCRSIN-001 → RIOCRS, RIOCRSLT → RIOCRS, RIOCERLT 01 → RIOCER."""
    import re
    m = re.match(r"[A-Z0-9]+", str(r).upper())
    cod = m.group(0) if m else ""
    return cod[:-2] if len(cod) >= 7 else None


def _grupo_do_recurso(recursos, grupos):
    """Recurso → grupo da tabela. Primeiro o grupo com que ele começa (o mais longo primeiro: RIOCALTL não vira RIOCAL...);
    senão, o mesmo código de equipe de outra região (RIOCRSIN-001 acha RIOCRSLT: a sigla final é a região)."""
    ordem = sorted(grupos, key=len, reverse=True)
    por_base = {}
    for g in grupos:
        b = _base_recurso(g)
        if b:
            por_base.setdefault(b, g)
    r = {}
    for rec in recursos:
        g = next((g for g in ordem if rec.startswith(g)), None)
        r[rec] = g if g is not None else por_base.get(_base_recurso(rec))
    return r


_RE_CODIGO = re.compile(r"^\s*\[[^\]]*\]\s*")
_ALIASES = None


def chave_projeto(texto):
    """Chave do projeto para comparar o RF, a tabela de frentes e o regras.json: sem o código entre colchetes do RF novo
    ("[ C&R ] CORTE E RELIGAÇÃO" → CORTEERELIGACAO), sem acento, e com os nomes antigos de regras.json "projetos_alias"
    levados ao nome atual ("Corte e Religa" → CORTEERELIGACAO)."""
    global _ALIASES
    if _ALIASES is None:
        _ALIASES = {}
        for nome, outros in (REGRAS.get("projetos_alias") or {}).items():
            k = chave_texto(nome)
            _ALIASES[k] = k
            for o in outros:
                _ALIASES[chave_texto(o)] = k
    k = chave_texto(_RE_CODIGO.sub("", str(texto)))
    return _ALIASES.get(k, k)


def parse_abertura(texto):
    """Coluna "Abertura DRE" do RF → {classe: fração}: "CORTE 75% RELIGAÇÃO 25%" → {CORTE: .75, RELIGAÇÃO: .25};
    "SANÇÃO" → {SANÇÃO: 1}; "LIGAÇÃO NOVA" → {LNA: 1}. Texto sem classe conhecida: {}."""
    t = "" if texto is None else str(texto).strip()
    if not t or t.lower() in ("nan", "none"):
        return {}
    partes = re.findall(r"([^\d%]+?)\s*(\d+(?:[.,]\d+)?)\s*%", t)
    if not partes:
        cl = _classe_do_texto(t)
        return {cl: 1.0} if cl else {}
    r = {}
    for nome, pct in partes:
        cl = _classe_do_texto(re.sub(r"^[eE]\s+", "", nome.strip(" +-/;,|")))
        if cl:
            r[cl] = r.get(cl, 0.0) + float(pct.replace(",", ".")) / 100
    return r


def aberturas(ctx):
    """{chave do projeto: {classe: fração}} do RF mais recente que tem a coluna Abertura DRE (vazio se nenhum tiver)."""
    chave = tuple(id(i.get("dados")) for i in (getattr(ctx, "orcado", None) or {}).values())
    cache = getattr(ctx, "_aberturas", None)
    if cache is not None and cache[0] == chave:
        return cache[1]
    r = {}
    try:
        from .dre import _ordem_rf, fontes_rf
        com = [n for n in fontes_rf(ctx) if ctx.orcado[n]["dados"].get("Abertura") is not None
               and ctx.orcado[n]["dados"]["Abertura"].notna().any()]
    except (AttributeError, KeyError):
        com = []
    if com:
        d = ctx.orcado[max(com, key=_ordem_rf)]["dados"]
        d = d[d["Abertura"].notna()].drop_duplicates("Rubrica", keep="last")
        for rub, ab in zip(d["Rubrica"], d["Abertura"]):
            a = parse_abertura(ab)
            if not a:
                continue
            proj, sub = _divide_rubrica(rub)
            if sub is None:                      # abertura na linha do projeto: "CORTE 75% RELIGAÇÃO 25%"
                r[proj] = a
            else:                                # rubricas debaixo do projeto (Corte, Religação...): junta as classes
                r.setdefault(proj, {}).update({cl: 1.0 for cl in a})
    ctx._aberturas = (chave, r)
    return r


def classes_compativeis(ctx=None):
    """{chave do projeto: {classes do avulso}}: regras.json "projetos_classes" e, por cima, a coluna Abertura DRE do RF novo.
    Projeto fora da lista não leva valor (Leitura, Asfalto...): o evento fica na Base."""
    r = {chave_projeto(p): set(cls) for p, cls in (REGRAS.get("projetos_classes") or {}).items()}
    if ctx is not None:
        r.update({k: set(a) for k, a in aberturas(ctx).items()})
    return r


def classes_abertas(ctx=None):
    """Classes do avulso que abrem por projeto na DRE e nas Indiretas."""
    return {c for cls in classes_compativeis(ctx).values() for c in cls}


def _compativel(projeto, classe, compat):
    return classe in compat.get(chave_projeto(projeto), ())


def atribui(ctx):
    """Acrescenta ao serviço avulso as colunas __frente, __projeto e __equipe (uma vez por análise).

    Cada evento das classes abertas procura quem executou a O.S. na mesma matrícula e no mesmo mês; o projeto do executor
    (tabela de frentes) leva o valor, se o projeto puder faturar aquela classe. Sem executor, ou executor sem projeto: Base.
    ctx.executores_sem_projeto guarda os executores achados que não estão na tabela de frentes, com o valor que deixaram na Base."""
    av = ctx.avulso
    if getattr(ctx, "projetos_pronto", False) or av is None or not len(av):
        return
    ctx.projetos_pronto = True
    ctx.executores_sem_projeto = None
    frentes, ativ = getattr(ctx, "frentes", None), getattr(ctx, "atividades", None)
    if frentes is None or not len(frentes) or ativ is None or not len(ativ) or "N. da Ligacao" not in av.columns:
        return
    compat = classes_compativeis(ctx)
    abertas = {c for cls in compat.values() for c in cls}
    g = _grupo_do_recurso(ativ["recurso"].unique(), frentes["grupo"].tolist())
    info = frentes.set_index("grupo")
    a = ativ.assign(grupo=ativ["recurso"].map(g))
    a = a.assign(frente=a["grupo"].map(info["frente"]), projeto=a["grupo"].map(info["projeto"]))
    a = a.sort_values("quando", ascending=False, na_position="last")
    por_chave = {}
    for lig, ref, rec, fr, pj, gr in a[["lig", "ref", "recurso", "frente", "projeto", "grupo"]].itertuples(index=False):
        por_chave.setdefault((lig, ref), []).append((rec, fr, pj, gr))       # já na ordem: a mais recente primeiro
    lig_av = _lig(av["N. da Ligacao"])
    fr_l, pj_l, eq_l, sem_tab = [], [], [], []
    for i, lig, ref, cl, v in zip(av.index, lig_av, av["Referencia"], av["Classe"], av["Valor Parcela"]):
        if cl not in abertas:
            fr_l.append(None); pj_l.append(None); eq_l.append(None)
            continue
        os_ = por_chave.get((lig, ref), ())
        achou = next(((fr, pj, gr) for rec, fr, pj, gr in os_ if isinstance(gr, str) and _compativel(pj, cl, compat)), None)
        if achou is None:
            fora = next((rec for rec, fr, pj, gr in os_ if not isinstance(gr, str)), None)
            if fora is not None:
                sem_tab.append((i, fora, cl, ref, v))
            achou = (SEM_PROJETO, SEM_PROJETO, "")
        fr_l.append(achou[0]); pj_l.append(achou[1]); eq_l.append(achou[2])
    ctx.avulso = av.assign(__frente=fr_l, __projeto=pj_l, __equipe=eq_l)
    if sem_tab:
        ctx.executores_sem_projeto = pd.DataFrame(sem_tab, columns=["linha", "recurso", "Classe", "Referencia", "valor"])


def executores_sem_projeto(ctx, ref, sup=None):
    """[(equipe, eventos, valor)] dos executores fora da tabela de frentes no mês, do maior valor para o menor."""
    d = getattr(ctx, "executores_sem_projeto", None)
    if d is None or not len(d):
        return []
    d = d[d["Referencia"] == ref]
    if sup is not None:
        from .dre import _filtra
        av = _filtra(ctx.avulso, sup)
        d = d[d["linha"].isin(av.index)] if av is not None else d.iloc[0:0]
    if not len(d):
        return []
    import re
    equipe = d["recurso"].map(lambda r: re.sub(r"[-\s]+\d+$", "", str(r)).strip())
    t = d.assign(equipe=equipe).groupby("equipe").agg(n=("valor", "size"), v=("valor", "sum")).sort_values("v", ascending=False)
    return [(e, int(n), float(v)) for e, (n, v) in t.iterrows()]


def tem_projetos(ctx):
    av = getattr(ctx, "avulso", None)
    return av is not None and "__projeto" in av.columns and av["__projeto"].notna().any()


def _classe_do_texto(texto):
    """Linha de indireta escrita no RF depois do "|": CORTE, RI Cortes/Recorte, Cortes... → classe do avulso (ou None)."""
    from .dre import LINHA_DO_QUADRO, NOME_CLASSE
    k = chave_texto(texto)
    for cl in LINHA_DO_QUADRO:
        nomes = {cl, NOME_CLASSE.get(cl, ""), LINHA_DO_QUADRO[cl], NOME_CLASSE.get(cl, "").split(" (")[0]}
        if k in {chave_texto(n) for n in nomes if n}:
            return cl
    extra = {"CORTES": "CORTE", "RECORTE": "CORTE", "RELIGACOES": "RELIGAÇÃO", "LIGACOES": "LNA", "LIGACOESAGUA": "LNA",
             "FISCALIZACAO": "SANÇÃO", "SANCOES": "SANÇÃO", "RIFISCALIZACAO": "SANÇÃO", "LIGACAONOVA": "LNA",
             "LIGACOESNOVAS": "LNA", "LIGACAONOVAAGUA": "LNA", "LIGACAODEAGUA": "LNA",
             "NOTIFICACAO": "SANÇÃO", "IMPLANTACAO": "LNA", "OUTROSAGUA": "OUTROS", "DEMANDACLIENTE": "OUTROS"}
    return extra.get(k)


def _divide_rubrica(rubrica):
    """"Corte e Religa | CORTE" → ("CORTEERELIGA", "CORTE"); "Corte e Religa" → ("CORTEERELIGA", None)."""
    texto = str(rubrica)
    if "|" in texto:
        proj, linha = texto.split("|", 1)
        cl = _classe_do_texto(linha)
        return chave_projeto(proj), cl if cl else "?"
    return chave_projeto(texto), None


def _orcado_projeto(ctx, fonte, sup, ref, projeto, classe=None):
    """Orçado do projeto no RF, no mês e na superintendência.

    Sem `classe`: a linha do RF com o nome do projeto (o total); sem ela, a soma das linhas "Projeto | Linha".
    Com `classe`: a linha "Projeto | Linha" daquela linha de indireta (ex.: "Corte e Religa | CORTE"); se o RF não divide
    o projeto, o total, mas só quando o projeto fatura em uma linha só (Fiscalização de Ativos)."""
    from .dre import TODAS, _sup_orcado
    info = ctx.orcado.get(fonte)
    if not info or projeto == SEM_PROJETO:
        return None
    d = info["dados"]
    d = d[d["Referencia"] == ref]
    if sup != TODAS and len(d):
        d = d[d["Sup"].map(_sup_orcado) == _sup_orcado(sup)]
    if not len(d):
        return None
    partes = d["Rubrica"].map(_divide_rubrica)
    alvo = chave_projeto(projeto)
    do_proj = d[partes.map(lambda x: x[0] == alvo)]
    if not len(do_proj):
        return None
    if "Abertura" in do_proj.columns and do_proj["Abertura"].notna().any():   # RF novo: valor × % da linha de indireta
        ab = do_proj[do_proj["Abertura"].notna()]
        if classe is None:
            tot = do_proj[partes[do_proj.index].map(lambda x: x[1] is None)]
            return float((tot if len(tot) else ab)["Valor"].sum())
        return float(sum(v * parse_abertura(a).get(classe, 0.0) for v, a in zip(ab["Valor"], ab["Abertura"])))
    linha = partes[do_proj.index].map(lambda x: x[1])
    total, divididas = do_proj[linha.isna()], do_proj[linha.notna()]
    if classe is None:
        return float((total if len(total) else divididas)["Valor"].sum())
    da_classe = divididas[linha[divididas.index] == classe]
    if len(da_classe):
        return float(da_classe["Valor"].sum())
    if len(divididas):                                # o RF divide o projeto, mas não nesta linha: orçado zero aqui
        return 0.0
    so_uma = compat_do_projeto(projeto, ctx) == {classe}
    return float(total["Valor"].sum()) if so_uma and len(total) else None


def _tem_linhas_de_projeto(ctx, fonte, ref):
    """O orçado `fonte` tem, no mês, linhas de projeto ("Corte e Religa", "Corte e Religa | CORTE"...)?"""
    info = ctx.orcado.get(fonte)
    if not info:
        return False
    projetos = set(classes_compativeis(ctx))
    d = info["dados"]
    d = d[d["Referencia"] == ref]
    if "Abertura" in d.columns and d["Abertura"].notna().any():
        return True
    return bool(len(d)) and d["Rubrica"].map(lambda r: "|" in str(r) or chave_projeto(r) in projetos).any()


def fonte_dos_projetos(ctx, fonte, ref):
    """De que planilha sai o orçado dos projetos na coluna `fonte`: dela mesma, se tiver as linhas dos projetos; senão (o RF SUP
    e os RFs antigos não têm), do RF mais recente que tem (ex.: RF03T26). None se nenhum tiver."""
    from .dre import _ordem_rf, fonte_substituta, fontes_rf
    propria = fonte_substituta(ctx, fonte, ref) or fonte
    if _tem_linhas_de_projeto(ctx, propria, ref):
        return propria
    com = [n for n in fontes_rf(ctx) if _tem_linhas_de_projeto(ctx, n, ref)]
    return max(com, key=_ordem_rf) if com else None


class OrcadoProjeto(dict):
    """{coluna de orçado: valor} de uma sub-linha da DRE; `origem` = {coluna: planilha de onde o valor veio, se for outra}."""

    def __init__(self, *a, **k):
        super().__init__(*a, **k)
        self.origem = {}


def compat_do_projeto(projeto, ctx=None):
    return classes_compativeis(ctx).get(chave_projeto(projeto), set())


def nomes_projetos(ctx):
    """{chave do projeto: nome para mostrar}: o da tabela de frentes, senão o de regras.json, senão o do RF sem o código."""
    r = {}
    for info in (getattr(ctx, "orcado", None) or {}).values():
        d = info["dados"]
        if "Abertura" in d.columns:
            for rub in d.loc[d["Abertura"].notna(), "Rubrica"].unique():
                r.setdefault(chave_projeto(rub), _RE_CODIGO.sub("", str(rub)).strip())
    for nome in list(REGRAS.get("projetos_classes") or {}) + list(REGRAS.get("projetos_alias") or {}):
        r[chave_projeto(nome)] = nome
    fr = getattr(ctx, "frentes", None)
    if fr is not None:
        for nome in fr["projeto"].unique():
            r[chave_projeto(nome)] = nome
    return r


def rotulo_projeto(ctx, projeto):
    """Nome do projeto para mostrar nas sub-linhas: o do RF, como está na planilha ("[ FISC ] FISCALIZAÇÃO DE CORTADOS"),
    para todos os projetos ficarem no mesmo padrão; sem o projeto no RF, o nome que já tem. A Base fica como está."""
    if projeto == SEM_PROJETO:
        return projeto
    cache = ctx.__dict__.get("_rotulos_rf")
    if cache is None:
        cache = {}
        for info in (getattr(ctx, "orcado", None) or {}).values():
            d = info["dados"]
            rubs = d["Rubrica"].astype(str)
            proj = rubs[rubs.str.contains("|", regex=False)].str.split("|", n=1).str[0].str.strip().unique().tolist()
            proj += rubs[rubs.str.match(_RE_CODIGO.pattern) & ~rubs.str.contains("|", regex=False)].str.strip().unique().tolist()
            if "Abertura" in d.columns:
                proj += d.loc[d["Abertura"].notna(), "Rubrica"].astype(str).str.strip().unique().tolist()
            for nome in proj:
                if nome:
                    k = chave_projeto(nome)
                    if k not in cache or (_RE_CODIGO.match(nome) and not _RE_CODIGO.match(cache[k])):   # prefere o nome com o código
                        cache[k] = nome
        ctx._rotulos_rf = cache
    return cache.get(chave_projeto(projeto), projeto)


def _avulso_mes(ctx, sup, ref):
    from .dre import _filtra
    av = _filtra(ctx.avulso, sup)
    if av is None or not len(av):
        return av
    return av[(av["Referencia"] == ref) & (av["Classe"] != "EXCLUIR") & av["__projeto"].notna()]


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
    de = {f: fonte_dos_projetos(ctx, f, ref) for f in fontes}

    def orc(p):
        o = OrcadoProjeto()
        for f in fontes:
            o[f] = _orcado_projeto(ctx, de[f], sup, ref, p, classe) if de[f] else None
            if de[f] and de[f] != f and o[f] is not None:
                o.origem[f] = de[f]
        return o
    linhas = [(p, orc(p), float(v)) for p, v in soma.sort_values(ascending=False).items() if p != SEM_PROJETO]
    ja = {chave_projeto(p) for p, _, _ in linhas}
    nomes = nomes_projetos(ctx)
    for k, cls in classes_compativeis(ctx).items():   # projeto com orçado na linha e nada faturado no mês
        if classe in cls and k not in ja:
            p = nomes.get(k, k)
            o = orc(p)
            if any(v for v in o.values()):
                linhas.append((p, o, 0.0))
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
            falta.append("a tabela de recurso por projeto (colunas Grupo de equipes e Frente de Serviços, EQUIPE e SETOR, ou Prefixo da equipe e Frente de serviço)")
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
                      f'<td class="dre-rotulo">{"▸ " if tem_eq else ""}{html.escape(rotulo_projeto(ctx, p))}</td><td class="num">{fmt_num(n)}</td><td class="num">{R(v)}</td>'
                      f'<td class="num">{R(o)}</td><td class="num {"" if dif is None else "proj-ok" if dif >= 0 else "proj-baixo"}">'
                      f'{"–" if dif is None else ("+" if dif > 0 else "") + R(dif)}</td><td class="num"><span class="proj-pct {cor(at)}">{pct(at)}</span></td>'
                      f'<td class="num">{"R$ " + fmt_num(v / n, 2) if n else "–"}</td><td class="num">{pct(v / total_v if total_v else None)}</td></tr>')
        if tem_eq:
            for e_, (ve, ne) in equipes.sort_values("v", ascending=False).iterrows():
                linhas.append(f'<tr class="proj-equipe" data-de="{i}" hidden><td class="dre-rotulo">{html.escape(str(e_))}</td><td class="num">{fmt_num(int(ne))}</td>'
                              f'<td class="num">{R(float(ve))}</td><td></td><td></td><td></td><td class="num">{"R$ " + fmt_num(float(ve) / ne, 2) if ne else "–"}</td>'
                              f'<td class="num">{pct(float(ve) / total_v if total_v else None)}</td></tr>')
    n_tot = int(lig.nunique())
    linhas.append(f'<tr class="linha-total"><td class="dre-rotulo">Total das indiretas abertas por projeto</td><td class="num">{fmt_num(n_tot)}</td>'
                  f'<td class="num">{R(total_v)}</td><td class="num">{R(soma_orc or None)}</td><td></td><td></td>'
                  f'<td class="num">{"R$ " + fmt_num(total_v / n_tot, 2) if n_tot else "–"}</td><td class="num">100%</td></tr>')
    from .dre import NOME_CLASSE
    classes = ", ".join(NOME_CLASSE.get(c, c) for c in sorted(classes_abertas(ctx)))
    achou = av[av["__projeto"] != SEM_PROJETO]
    cobre = (f'<b>{fmt_num(len(achou))} de {fmt_num(len(av))} lançamentos</b> acharam a O.S. no mês '
             f'({fmt_num(float(achou["Valor Parcela"].sum()) / total_v * 100 if total_v else 0, 0)}% do valor). ')
    return (f'<div class="card proj-card"><h2>Indiretas por projeto (frente de serviço) — {nome_mes_}</h2>'
            f'<p class="nota-secao">{cobre}Cada evento faturado do serviço avulso procura a O.S. executada na mesma matrícula e no mesmo mês '
            '(referência do faturamento): o executor (Recurso) leva o valor para o projeto da equipe dele, na tabela Grupo de equipes × '
            f'Frente de Serviços. Classes abertas: {html.escape(classes)}. Sem executor, ou executor sem projeto, o valor fica na '
            f'<b>Base</b>. Orçado: a linha do {html.escape(fonte or "RF")} com o nome do projeto. Clique no projeto para ver as equipes.</p>'
            '<div class="tabela-wrap"><table class="tabela-dre proj-tabela"><thead><tr><th>Projeto / frente</th><th>Eventos</th>'
            f'<th>Faturado (R$)</th><th>Orçado<br>{html.escape(fonte or "")}</th><th>Δ R$</th><th>% do orçado</th><th>Ticket médio</th>'
            '<th>Part. no total</th></tr></thead><tbody>' + "".join(linhas) + "</tbody></table></div>" + _sem_projeto_html(ctx, sup, ref) + "</div>")


def _sem_projeto_html(ctx, sup, ref):
    """Executores achados que não estão na tabela de frentes: o valor deles ficou na Base. É o que falta pôr na tabela."""
    from .formatacao import fmt_num
    lista = executores_sem_projeto(ctx, ref, sup)
    if not lista:
        return ""
    corpo = "".join(f'<tr><td class="dre-rotulo">{html.escape(e)}</td><td class="num">{fmt_num(n)}</td><td class="num">R$ {fmt_num(v, 2)}</td></tr>'
                    for e, n, v in lista)
    tot = sum(v for _, _, v in lista)
    return ('<h3 class="proj-sub">Executores sem projeto na tabela de frentes</h3>'
            '<p class="nota-secao">Estas equipes executaram a O.S. das matrículas faturadas, mas não estão na tabela Grupo de equipes × '
            'Frente de Serviços; o valor delas ficou na Base. Acrescente cada uma na tabela, com a frente (ou a coluna Projeto), e clique em ↻ Atualizar.</p>'
            '<div class="tabela-wrap"><table class="tabela-dre proj-tabela"><thead><tr><th>Equipe (executor)</th><th>Eventos</th><th>Valor na Base</th>'
            '</tr></thead><tbody>' + corpo + f'<tr class="linha-total"><td class="dre-rotulo">Total</td><td class="num">{fmt_num(sum(n for _, n, _ in lista))}</td>'
            f'<td class="num">R$ {fmt_num(tot, 2)}</td></tr></tbody></table></div>')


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
