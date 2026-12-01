# -*- coding: utf-8 -*-
"""Tour "Como usar" do site: botão no cabeçalho e um passo para cada botão e aba que o site tem."""
import os
import re

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def test_tour_cobre_os_botoes_e_as_abas():
    idx = open(os.path.join(RAIZ, "index.html"), encoding="utf-8").read()
    assert 'id="btnTour"' in idx and "const PASSOS = [" in idx
    tour = idx[idx.index("const PASSOS = ["):idx.index("const CAPS = [")]
    for b in ("btnPasta", "btnAtualizar", "btnAbrirRel", "nuvem", "versao", "btnPdf", "btnPrint", "btnOnePage", "btnCortadas",
              "btnBases", "btnAcomp", "btnEtapa2", "fgSup", "fgRef", "fgMes", "fgGrupo"):
        assert f'"#{b}"' in tour, b
        assert f'id="{b}"' in idx, b                                     # o passo aponta para um elemento que existe
    abas = re.findall(r'<button class="tab[^"]*" data-view="([a-z]+)"', idx)
    assert abas and all(f"data-view='{a}'" in tour for a in abas), abas
