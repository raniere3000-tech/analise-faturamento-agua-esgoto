# -*- coding: utf-8 -*-
"""Slides da apresentação de resultados (PowerPoint com tabelas editáveis), no padrão do modelo novo.

O relatório (navegador) monta a descrição de cada slide com o que está na tela: título, tabelas célula a célula (texto,
negrito, alinhamento e a cor de situação), cartões, faixa dos dias úteis. Aqui a descrição vira slides no layout CONTEUDO
do modelo (assets/modelo_slides.pptx: o modelo da apresentação sem os slides, com logo, rodapé e número da página).

Padrão visual: Calibri; título 30 pt negrito #1A2740 (placeholder do layout); tabelas com cabeçalho #1A2740 e texto branco
em negrito, linhas alternadas branco e #F7FAFC, total em negrito com fundo #E7F0F6 (ou #1A2740 com texto branco no total
principal), bordas #DBE4EC, texto à esquerda e números à direita; conteúdo até 6,8 pol. de altura (acima do rodapé).
"""
import copy
import io
import math
import os

from lxml import etree
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml.ns import qn
from pptx.util import Emu, Inches, Pt

ASSETS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "assets")
MODELO = os.path.join(ASSETS, "modelo_slides.pptx")
TEXTO_DRE = os.path.join(ASSETS, "slides_texto_dre.xml")

FONTE = "Calibri"
MARINHO, CORPO, ZEBRA, TOTAL, BORDA, CINZA = "1A2740", "1F2D3D", "F7FAFC", "E7F0F6", "DBE4EC", "64748B"
X0, LARGURA, TOPO, FUNDO = 0.6, 12.13, 1.2, 6.8          # polegadas: margem, largura útil, início e limite do conteúdo
GAP = 0.15
ALINHA = {"l": PP_ALIGN.LEFT, "r": PP_ALIGN.RIGHT, "c": PP_ALIGN.CENTER}


def _rgb(h):
    return RGBColor.from_string(str(h).lstrip("#").upper())


def _run(par, texto, tam, negrito=False, cor=CORPO):
    r = par.add_run()
    r.text = texto
    f = r.font
    f.name, f.size, f.bold = FONTE, Pt(tam), bool(negrito)
    f.color.rgb = _rgb(cor)
    return r


def _texto(slide, x, y, w, h, partes, tam=12, alinha="l", anchor=MSO_ANCHOR.TOP, nome=None):
    """Caixa de texto; partes = texto ou [(texto, negrito, cor)]."""
    cx = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    if nome:
        cx.name = nome
    tf = cx.text_frame
    tf.word_wrap = True
    tf.margin_left = tf.margin_right = Inches(0.02)
    tf.margin_top = tf.margin_bottom = Inches(0)
    tf.vertical_anchor = anchor
    p = tf.paragraphs[0]
    p.alignment = ALINHA.get(alinha, PP_ALIGN.LEFT)
    for t, b, c in ([(partes, False, CORPO)] if isinstance(partes, str) else partes):
        _run(p, t, tam, b, c)
    return cx


def _caixa(slide, x, y, w, h, fundo, borda=None, raio=0.08, nome=None):
    s = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(x), Inches(y), Inches(w), Inches(h))
    if nome:
        s.name = nome
    try:
        s.adjustments[0] = min(0.5, raio / max(min(w, h), 0.01))
    except (IndexError, ValueError):
        pass
    s.fill.solid()
    s.fill.fore_color.rgb = _rgb(fundo)
    if borda:
        s.line.color.rgb = _rgb(borda)
        s.line.width = Pt(0.75)
    else:
        s.line.fill.background()
    s.shadow.inherit = False
    s.text_frame.text = ""
    return s


# ---------- tabelas ----------
def _larg_texto(texto, tam, negrito=False):
    """Largura aproximada (pol.) do texto em Calibri: média de 0,5 em por caractere (0,53 em negrito)."""
    linhas = str(texto or "").split("\n")
    return max((len(l) for l in linhas), default=0) * tam * (0.53 if negrito else 0.5) / 72


def _fonte_da_linha(tab, lt):
    return tab["cab_fonte"] if lt["tipo"] == "cab" else tab["fonte"]


def _larguras(tab, w_total):
    """Largura de cada coluna: proporcional ao texto mais longo; se não couber, as colunas de texto longo quebram linha."""
    n = tab["ncols"]
    precisa = [0.35] * n
    for lt in tab["linhas"]:
        col = 0
        for c in lt["cels"]:
            cs = int(c.get("cs") or 1)
            if cs == 1 and col < n:
                tam = _fonte_da_linha(tab, lt)
                precisa[col] = max(precisa[col], _larg_texto(c.get("t"), tam, c.get("b") or lt["tipo"] != "corpo") + 0.14)
            col += cs
    if tab.get("larguras"):                                # proporções dadas (ex.: plano de ação)
        p = tab["larguras"][:n] + [1] * (n - len(tab["larguras"]))
        s = sum(p)
        return [w_total * v / s for v in p]
    total = sum(precisa)
    if total <= w_total:
        folga = w_total - total                            # sobra: repartida em proporção (as colunas ficam como no modelo)
        return [v + folga * v / total for v in precisa]
    # não cabe: as colunas largas (texto) encolhem até caber, as estreitas (números) ficam
    larg = list(precisa)
    for _ in range(40):
        exc = sum(larg) - w_total
        if exc <= 0.001:
            break
        grandes = [i for i, v in enumerate(larg) if v > 1.2]
        if not grandes:
            k = w_total / sum(larg)
            return [v * k for v in larg]
        tot_g = sum(larg[i] for i in grandes)
        for i in grandes:
            larg[i] = max(1.0, larg[i] - exc * larg[i] / tot_g)
    k = w_total / sum(larg)
    return [v * k for v in larg]


def _alturas(tab, larg):
    """Altura de cada linha (pol.): linhas de texto × fonte + margem; texto que não cabe na coluna quebra."""
    alt = []
    for lt in tab["linhas"]:
        tam = _fonte_da_linha(tab, lt)
        nl, col = 1, 0
        for c in lt["cels"]:
            cs = int(c.get("cs") or 1)
            w = sum(larg[col:col + cs]) - 0.1
            linhas = sum(max(1, math.ceil(_larg_texto(p, tam, c.get("b")) / max(w, 0.2) - 0.02))
                         for p in str(c.get("t") or "").split("\n"))
            nl = max(nl, linhas)
            col += cs
        alt.append(nl * tam * 1.2 / 72 + tab.get("pad", 0.08))
    return alt


def _borda(tcPr, lado):
    ln = etree.SubElement(tcPr, qn(f"a:{lado}"), w="9525", cap="flat", cmpd="sng", algn="ctr")
    sf = etree.SubElement(ln, qn("a:solidFill"))
    etree.SubElement(sf, qn("a:srgbClr"), val=BORDA)
    etree.SubElement(ln, qn("a:prstDash"), val="solid")


def _celula(cel, texto, tam, negrito, cor, fundo, alinha):
    cel.margin_left = cel.margin_right = Inches(0.05)
    cel.margin_top = cel.margin_bottom = Inches(0)
    cel.vertical_anchor = MSO_ANCHOR.MIDDLE
    tf = cel.text_frame
    tf.word_wrap = True
    linhas = str(texto if texto is not None else "").split("\n")
    for i, t in enumerate(linhas):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = ALINHA.get(alinha, PP_ALIGN.LEFT)
        _run(p, t, tam, negrito, cor)
    tcPr = cel._tc.get_or_add_tcPr()
    for lado in ("lnL", "lnR", "lnT", "lnB"):
        _borda(tcPr, lado)
    sf = etree.SubElement(tcPr, qn("a:solidFill"))
    etree.SubElement(sf, qn("a:srgbClr"), val=fundo)


def _tabela(slide, tab, x, y, w, larg, alt, nome=None):
    linhas = tab["linhas"]
    n = tab["ncols"]
    gs = slide.shapes.add_table(len(linhas), n, Inches(x), Inches(y), Inches(w), Inches(sum(alt)))
    if nome:
        gs.name = nome
    t = gs.table
    tblPr = t._tbl.tblPr
    for k in list(tblPr.attrib):
        del tblPr.attrib[k]
    for el in list(tblPr):
        tblPr.remove(el)
    for i, v in enumerate(larg):
        t.columns[i].width = Emu(int(Inches(v)))
    zebra = 0
    for r, lt in enumerate(linhas):
        t.rows[r].height = Emu(int(Inches(alt[r])))
        tipo = lt["tipo"]
        tam = _fonte_da_linha(tab, lt)
        if tipo == "cab":
            fundo_l, cor_l, neg_l = MARINHO, "FFFFFF", True
        elif tipo == "principal":
            fundo_l, cor_l, neg_l = MARINHO, "FFFFFF", True
        elif tipo == "total":
            fundo_l, cor_l, neg_l = TOTAL, CORPO, True
        else:
            fundo_l, cor_l, neg_l = ("FFFFFF" if zebra % 2 == 0 else ZEBRA), CORPO, tipo == "forte"
            zebra += 1
        col = 0
        for c in lt["cels"]:
            if col >= n:
                break
            cs = min(int(c.get("cs") or 1), n - col)
            cel = t.cell(r, col)
            if cs > 1:
                cel.merge(t.cell(r, col + cs - 1))
            escuro = tipo in ("cab", "principal")
            cor = cor_l if escuro else (c.get("cor") or cor_l)
            fundo = fundo_l if escuro else (c.get("fundo") or fundo_l)
            al = ("c" if col else "l") if tipo == "cab" else (c.get("al") or "l")     # cabeçalho como no modelo
            _celula(cel, c.get("t"), tam, neg_l or bool(c.get("b")), cor, fundo, al)
            col += cs
        while col < n:                                     # linha com menos células: completa vazia
            _celula(t.cell(r, col), "", tam, False, cor_l, fundo_l, "l")
            col += 1
    return gs


def _prepara_tabela(tab):
    tab = dict(tab)
    tab["linhas"] = [l for l in tab.get("linhas") or [] if l.get("cels")]
    tab["ncols"] = max((sum(int(c.get("cs") or 1) for c in l["cels"]) for l in tab["linhas"]), default=1)
    tab.setdefault("fonte", 9.5)
    tab.setdefault("cab_fonte", tab["fonte"])
    return tab


# ---------- elementos ----------
def _altura_item(it, w, escala, pad=0.08):
    """(altura em pol., dados de desenho) de um item com as letras multiplicadas por `escala`."""
    tipo = it["tipo"]
    if tipo == "sub":
        return 0.3, None
    if tipo == "kpis":
        return 1.08, None
    if tipo == "dias":
        return 0.55, None
    if tipo == "tabela":
        tab = _prepara_tabela(it)
        tab["fonte"] = max(7.5, tab["fonte"] * escala)
        tab["cab_fonte"] = max(7.5, tab["cab_fonte"] * escala)
        tab["pad"] = pad
        larg = _larguras(tab, w)
        alt = _alturas(tab, larg)
        return sum(alt), (tab, larg, alt)
    return 0.3, None


def _kpis(slide, y, cards):
    n = max(1, len(cards))
    gap = 0.15
    w = (LARGURA - gap * (n - 1)) / n
    for i, k in enumerate(cards):
        x = X0 + i * (w + gap)
        destaque = bool(k.get("destaque"))
        _caixa(slide, x, y, w, 1.08, MARINHO if destaque else ZEBRA, None if destaque else BORDA, nome=f"Cartão {k.get('rot', '')}")
        cor_t, cor_v = ("FFFFFF", "FFFFFF") if destaque else (CINZA, MARINHO)
        _texto(slide, x + 0.18, y + 0.12, w - 0.36, 0.3, [(str(k.get("rot", "")).upper(), True, cor_t)], 10)
        _texto(slide, x + 0.18, y + 0.4, w - 0.36, 0.4, [(str(k.get("val", "")), True, cor_v)], 20)
        if k.get("nota"):
            _texto(slide, x + 0.18, y + 0.82, w - 0.36, 0.2, [(str(k["nota"]), False, cor_t)], 9)


def _dias(slide, y, it):
    _caixa(slide, X0, y, LARGURA, 0.55, ZEBRA, BORDA, nome="Faixa dias úteis")
    dias = it.get("dias") or []
    x = X0 + 0.2
    passo = min(0.27, 5.2 / max(1, len(dias)))
    lado = min(0.22, passo - 0.04)
    for d in dias:
        passou = bool(d.get("passou"))
        _caixa(slide, x, y + 0.165, lado, lado, MARINHO if passou else TOTAL, raio=0.03, nome=f"Dia útil {d.get('n')}")
        _texto(slide, x, y + 0.165, lado, lado, [(str(d.get("n")), True, "FFFFFF" if passou else "94A3B8")], 7, "c", MSO_ANCHOR.MIDDLE)
        x += passo
    _texto(slide, x + 0.2, y, X0 + LARGURA - x - 0.3, 0.55, it.get("texto_partes") or [(it.get("texto", ""), False, "176B9C")],
           11, "l", MSO_ANCHOR.MIDDLE)


def _texto_dre(slide, conteudo=None):
    """Quadro de texto à direita do DRE, com o visual do modelo. `conteudo` = {"secoes": [{"titulo", "pars": [[[texto, negrito],
    ...], ...]}]}: as justificativas do painel. Sem `conteudo` (relatório antigo), fica o texto do modelo."""
    if not os.path.exists(TEXTO_DRE):
        return
    grupo = etree.fromstring(open(TEXTO_DRE, "rb").read())
    if isinstance(conteudo, dict):
        _preenche_texto_dre(grupo, conteudo.get("secoes") or [])
    arvore = slide.shapes._spTree
    for el in grupo:
        arvore.append(copy.deepcopy(el))


def _preenche_texto_dre(grupo, secoes):
    """Troca o texto do modelo pelas seções: título no formato do título do modelo, parágrafos no formato do corpo."""
    caixa = next((sp for sp in grupo if sp.find(".//" + qn("p:txBody")) is not None
                  and any(t.text for t in sp.iter(qn("a:t")))), None)
    if caixa is None:
        return
    corpo = caixa.find(".//" + qn("p:txBody"))
    pars = corpo.findall(qn("a:p"))
    if len(pars) < 2:
        return
    p_tit, p_txt = copy.deepcopy(pars[0]), copy.deepcopy(pars[1])
    for p in pars:
        corpo.remove(p)
    if not secoes:
        secoes = [{"titulo": "Justificativas", "pars": [[["Sem justificativas no painel para este mês.", False]]]}]
    total = sum(len(t) for sec in secoes for par in sec.get("pars") or [] for t, _ in par) + 60 * len(secoes)
    escala = max(0.6, min(1.0, (2100 / total) ** 0.5)) if total else 1.0

    def paragrafo(modelo, partes, tam_padrao):
        p = copy.deepcopy(modelo)
        runs = p.findall(qn("a:r"))
        r0 = runs[0]
        for r in runs:
            p.remove(r)
        fim = p.find(qn("a:endParaRPr"))
        for texto, negrito in partes:
            r = copy.deepcopy(r0)
            rpr = r.find(qn("a:rPr"))
            if rpr is not None:
                rpr.set("b", "1" if negrito else "0")
                rpr.set("sz", str(int(round(int(rpr.get("sz") or tam_padrao) * escala / 50.0) * 50)))
                rpr.set("lang", "pt-BR")
            r.find(qn("a:t")).text = texto
            if fim is not None:
                fim.addprevious(r)
            else:
                p.append(r)
        return p
    for sec in secoes:
        corpo.append(paragrafo(p_tit, [[sec.get("titulo") or "", True]], 1150))
        for par in sec.get("pars") or []:
            partes = [[str(t), bool(b)] for t, b in par if str(t)]
            if partes:
                corpo.append(paragrafo(p_txt, partes, 900))


def _ids_unicos(slide):
    """Os elementos copiados do modelo vêm com id próprio: renumera para não repetir no slide."""
    n = 2
    for el in slide.shapes._spTree.iter(qn("p:cNvPr")):
        el.set("id", str(n))
        n += 1


def _numero_da_pagina(slide, layout):
    """Número da página como no modelo: o placeholder do layout copiado para o slide (campo que se atualiza sozinho)."""
    for sh in layout.placeholders:
        if sh.placeholder_format.type == 13:                 # SLIDE_NUMBER
            slide.shapes._spTree.append(copy.deepcopy(sh._element))


def _monta_slide(prs, layout, sl, atualizado):
    s = prs.slides.add_slide(layout)
    _numero_da_pagina(s, layout)
    for ph in s.placeholders:
        if ph.placeholder_format.type == 1 or ph.name.startswith("Text 1"):   # título
            ph.text_frame.text = sl.get("titulo", "")
            for p in ph.text_frame.paragraphs:
                for r in p.runs:
                    r.font.name, r.font.size, r.font.bold = FONTE, Pt(30), True
                    r.font.color.rgb = _rgb(MARINHO)
    larg_area = float(sl.get("largura") or LARGURA)
    itens = sl.get("itens") or []
    # escolhe a escala das letras para tudo caber até 6,8 pol. (sem passar de 7,5 pt)
    # e, se a letra já chegou no mínimo, diminui o espaço dentro das linhas
    escala, pad = 1.0, 0.08
    for _ in range(24):
        tot = TOPO + sum(_altura_item(it, larg_area, escala, pad)[0] + GAP for it in itens) - GAP
        if tot <= FUNDO:
            break
        if escala > 0.7:
            escala -= 0.05
        elif pad > 0.03:
            pad -= 0.01
        else:
            break
    y = TOPO
    for i, it in enumerate(itens):
        h, dados = _altura_item(it, larg_area, escala, pad)
        if it["tipo"] == "sub":
            _texto(s, X0, y, 9.0, 0.3, [(it.get("t", ""), True, it.get("cor") or MARINHO)], 14)
        elif it["tipo"] == "kpis":
            _kpis(s, y, it.get("cards") or [])
        elif it["tipo"] == "dias":
            _dias(s, y, it)
        elif it["tipo"] == "tabela":
            tab, larg, alt = dados
            _tabela(s, tab, X0, y, larg_area, larg, alt, it.get("nome"))
        y += h + (0.08 if it["tipo"] == "sub" else GAP)
    if sl.get("texto_dre"):
        _texto_dre(s, sl.get("texto_dre"))
    if atualizado:                                         # igual ao modelo: canto de baixo, à direita (editável, pode apagar)
        _texto(s, 9.25, 6.95, 2.65, 0.3, [(atualizado, False, CINZA)], 11, "r", MSO_ANCHOR.MIDDLE, nome="Dados atualizados")
    _ids_unicos(s)
    return s


def gera_pptx(spec, modelo=MODELO):
    """Bytes do .pptx. spec: {sup, mes, atualizado, slides: [{titulo, largura?, texto_dre?, itens: [...]}]}."""
    prs = Presentation(modelo)
    layout = next((l for l in prs.slide_layouts if l.name == "CONTEUDO"), prs.slide_layouts[-1])
    rodape = f"Superintendência {spec.get('sup') or 'Interior'}  |  {spec.get('mes') or ''}".rstrip(" |")
    for sh in layout.shapes:                               # rodapé do layout: superintendência e mês deste arquivo
        if sh.has_text_frame and sh.text_frame.text.startswith("Superintendência"):
            runs = [r for p in sh.text_frame.paragraphs for r in p.runs]
            if runs:
                runs[0].text = rodape
                for r in runs[1:]:
                    r.text = ""
    for sl in spec.get("slides") or []:
        _monta_slide(prs, layout, sl, spec.get("atualizado") or "")
    saida = io.BytesIO()
    prs.save(saida)
    return saida.getvalue()
