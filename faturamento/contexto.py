# -*- coding: utf-8 -*-
"""Estado compartilhado de uma análise (substitui as variáveis globais do script antigo)."""
from dataclasses import dataclass, field

import pandas as pd

from .progresso import Progresso


@dataclass
class Contexto:
    pasta: str
    progresso: Progresso
    classificacao: dict = field(default_factory=dict)
    base_final: pd.DataFrame = None
    base_completa: pd.DataFrame = None     # base_final antes de limitar ao último grupo faturado
    fatura_total: pd.DataFrame = None
    cancelamento: pd.DataFrame = None      # linhas da fatura com rubricas de cancelamento
    avulso: pd.DataFrame = None            # serviços avulsos (receita indireta)
    orcado: dict = field(default_factory=dict)   # {"rf": {arquivo, dados}, "sup": {...}} (None se não houver)
    tarifa: dict = None                    # estrutura tarifária da análise (faixas, minimos, fonte) — tarifa.define_tarifa
    orcado_eventos: pd.DataFrame = None    # eventos faturados do orçado SUP: Sup, Rubrica, Referencia, Valor (quantidade), Arquivo
    frentes: pd.DataFrame = None           # Grupo de equipes × Frente de Serviços (× Projeto): grupo, frente, projeto
    atividades: pd.DataFrame = None        # O.S. executadas: lig, ref (MM/AAAA), recurso, quando

    # Meses comparados (preenchidos em `define_referencias`)
    ref_atual: str = ""
    ref_anterior: str = ""
    ultimo_grupo: str = ""      # último grupo com faturamento na última referência (um por SUP: "503 (INTERIOR), 404 (LESTE)")
    ultimo_por_sup: dict = field(default_factory=dict)     # {SUP ou None: último grupo faturado}
    mes_atual: str = ""
    mes_anterior: str = ""
    mes_atual_curto: str = ""
    mes_anterior_curto: str = ""
    df_atual: pd.DataFrame = None
    df_anterior: pd.DataFrame = None

    # Resultados intermediários
    comp_agua: pd.DataFrame = None
    comp_esgoto: pd.DataFrame = None
    df_minimo_por_grupo: pd.DataFrame = None
    resultados: dict = field(default_factory=dict)   # tabelas calculadas, usadas na validação (aba Dados)

    # Avisos exibidos no relatório
    ajustes_feitos: int = 0
    avisos_base: list = field(default_factory=list)   # avisos da leitura dos arquivos (aba Dados)
    bases_info: list = field(default_factory=list)
    aviso_ajustes_html: str = ""
    alerta_minimo_html: str = ""
    categorias_sem_minimo: dict = field(default_factory=dict)
