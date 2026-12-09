# -*- coding: utf-8 -*-
"""Leitura e classificação dos arquivos (consumo, fatura e cronograma)."""
import functools
import glob
import io
import os
import re
import zipfile

import numpy as np
import pandas as pd

from . import cache_arquivos
from .config import (COLUNAS_CONSUMO, COLUNAS_CRONOGRAMA, COLUNAS_ECONOMIA_TODAS, COLUNAS_FATURA,
                     NOMES_LIGACAO, NOMES_SAIDA_LEGADOS, NOME_RELATORIO_HTML,
                     NOME_TOP100_XLSX, RUBRICAS_VALIDAS, CHAVES_CANCELAMENTO,
                     CLASSE_INDIRETA_POR_RUBRICA, chave_texto)

# Erros esperados ao abrir/ler planilhas e CSVs (arquivo corrompido, formato inesperado, falta de leitor)
ERROS_LEITURA = (OSError, ValueError, ImportError, KeyError, zipfile.BadZipFile)


def abre_excel(caminho):
    """(fonte, motor) para pd.read_excel / pd.ExcelFile / openpyxl.

    .xlsx vai sempre pelo openpyxl: a detecção automática do pandas desiste ("io.excel.zip.reader") quando o arquivo
    vem de um sistema que grava a pasta de trabalho com outro nome interno, como o export das atividades de campo.
    O openpyxl acha a pasta de trabalho pelo índice do próprio arquivo. Se os nomes internos vierem com barra no
    começo ou barra invertida, o arquivo é remontado na memória com os nomes no padrão."""
    if os.path.splitext(caminho)[1].lower() not in (".xlsx", ".xlsm"):
        return caminho, None
    try:
        with zipfile.ZipFile(caminho) as zf:
            nomes = zf.namelist()
            if not any(n.startswith("/") or "\\" in n for n in nomes):
                return caminho, "openpyxl"
            saida = io.BytesIO()
            with zipfile.ZipFile(saida, "w", zipfile.ZIP_DEFLATED) as novo:
                for n in nomes:
                    novo.writestr(n.replace("\\", "/").lstrip("/"), zf.read(n))
    except zipfile.BadZipFile:
        return caminho, None                           # não é zip: deixa o pandas dar o erro de sempre
    saida.seek(0)
    return saida, "openpyxl"


def le_excel(caminho, **opcoes):
    fonte, motor = abre_excel(caminho)
    return pd.read_excel(fonte, engine=motor, **opcoes)


def livro_excel(caminho):
    fonte, motor = abre_excel(caminho)
    return pd.ExcelFile(fonte, engine=motor)

CABECALHOS_CONHECIDOS = COLUNAS_CONSUMO | COLUNAS_FATURA | COLUNAS_CRONOGRAMA
# Cronograma: o nome da coluna é comparado sem acento/espaço/pontuação ("Qts. Dias", "QTS DIAS", "Qtd Dias" → "Qts. Dias")
NOMES_CRONOGRAMA = {"GRUPO": "Grupo", "DATADALEITURA": "Data da Leitura", "DATALEITURA": "Data da Leitura",
                    "QTSDIAS": "Qts. Dias", "QTDDIAS": "Qts. Dias", "QTDEDIAS": "Qts. Dias", "QTDIAS": "Qts. Dias",
                    "QUANTIDADEDIAS": "Qts. Dias", "QUANTIDADEDEDIAS": "Qts. Dias", "DIASDELEITURA": "Qts. Dias"}
_CHAVES_CONHECIDAS = ({chave_texto(c) for c in CABECALHOS_CONHECIDOS} | set(NOMES_CRONOGRAMA)
                      | {"RECURSO", "MATRICULA", "GRUPODEEQUIPES", "GRUPODEEQUIPE", "FRENTEDESERVICOS"})        # atividades e tabela de frentes


def _texto_csv(caminho, limite=None):
    """Lê o CSV como texto (UTF-8 com BOM; se não der, Latin-1). `limite`: só os primeiros bytes (detecção de cabeçalho/tipo)."""
    with open(caminho, "rb") as f_bytes:
        raw = f_bytes.read(limite) if limite else f_bytes.read()
    try:
        return raw.decode("utf-8-sig")
    except UnicodeDecodeError as erro:
        if limite and erro.start >= len(raw) - 3:            # cortou um caractere no meio: descarta o pedaço final
            return raw[:erro.start].decode("utf-8-sig", errors="ignore")
        return raw.decode("latin-1")


BYTES_CABECALHO = 256 * 1024
# Colunas que o relatório usa (o resto — endereço, bairro, complemento, rota... — não é carregado: economiza memória)
COLUNAS_USADAS_FATURA = set(NOMES_LIGACAO) | {"Grupo", "Rubrica", "Valor Parcela", "Referencia de Leitura", "Data de Vencimento",
                                              "Nome Cliente", "Categoria", "Situacao Ligacao", "Situacao Conta", "Nome da Localidade",
                                              "Situacao Lancamento", "Rota", "Zona"}
COLUNAS_USADAS_CONSUMO = set(NOMES_LIGACAO) | {"Leitura Atual", "Consumo Medido", "Consumo Faturado", "Mes Lancamento",
                                               "Ano Lancamento", "Situacao Conta", "Grupo", "Nome da Localidade", "Situacao Lancamento", "Zona"} | set(COLUNAS_ECONOMIA_TODAS)          # para achar o cabeçalho e o tipo do arquivo basta o começo


def mapeia_unicos(serie, funcao):
    """Aplica `funcao` uma vez por valor distinto (as colunas têm milhões de linhas e poucos valores diferentes)."""
    unicos = serie.dropna().unique()
    return serie.map(dict(zip(unicos, map(funcao, unicos))))


def detecta_linha_cabecalho(caminho, sheet_name=0, max_linhas=30):
    """Índice da linha do cabeçalho (nas primeiras linhas) ou None se não achar.

    Falhar aqui não é erro: devolve None e a leitura usa a primeira linha. Isso também
    cobre CSVs do Excel que começam com a linha "sep=;" (a detecção falha e `le_dataframe`
    pula essa linha sozinha).
    """
    ext = os.path.splitext(caminho)[1].lower()
    try:
        if ext in (".xlsx", ".xls"):
            df_raw = le_excel(caminho, sheet_name=sheet_name, header=None, dtype=str, nrows=max_linhas)
        else:
            linhas = _texto_csv(caminho, BYTES_CABECALHO).splitlines()[:max_linhas]
            # linhas de título têm menos colunas que o cabeçalho: lê linha a linha para não quebrar o parser
            # (export com vírgula ou tab, como o das atividades de campo: separador = o que mais aparece na linha)
            df_raw = pd.DataFrame([[c.strip().strip('"') for c in l.split(max((";", ",", "\t"), key=l.count) if l.count(";") == 0 else ";")]
                                   for l in linhas])
    except ERROS_LEITURA:
        return None
    return _linha_cabecalho(df_raw)


def _linha_cabecalho(df_raw):
    for i in range(len(df_raw)):
        valores_linha = {chave_texto(v) for v in df_raw.iloc[i].tolist() if v is not None and str(v).strip()}
        if len(valores_linha & _CHAVES_CONHECIDAS) >= 2:
            return i
    return None


def _aba_com_cabecalho(raw, max_linhas=30):
    """Aba lida sem cabeçalho (header=None) → DataFrame com o cabeçalho na linha certa, como le_dataframe faria,
    sem ler a planilha de novo. Nomes repetidos ganham .1, .2 (como o pandas)."""
    i = _linha_cabecalho(raw.head(max_linhas))
    i = 0 if i is None else i
    if len(raw) <= i:
        return None
    nomes, vistos = [], {}
    for c in raw.iloc[i].tolist():
        n = _limpa_nome_coluna("" if c is None or (isinstance(c, float) and c != c) else c) or f"Unnamed: {len(nomes)}"
        if n in vistos:
            vistos[n] += 1
            n = f"{n}.{vistos[n]}"
        else:
            vistos[n] = 0
        nomes.append(n)
    df = raw.iloc[i + 1:].reset_index(drop=True)
    df.columns = nomes
    return padroniza_colunas_cronograma(df)


def _limpa_nome_coluna(c):
    c = str(c).strip().replace('"', '').replace('ï»¿', '').replace('\ufeff', '')
    return c.replace("P?blica", "Publica").replace("Pública", "Publica")


def _encoding_csv(caminho):
    """utf-8-sig se o começo do arquivo for UTF-8 válido; senão latin-1."""
    with open(caminho, "rb") as f:
        raw = f.read(BYTES_CABECALHO)
    try:
        raw.decode("utf-8-sig")
        return "utf-8-sig"
    except UnicodeDecodeError as erro:
        return "utf-8-sig" if erro.start >= len(raw) - 3 else "latin-1"


NOMES_VARIANTES = {"SITUACAOLANCAMENTO": "Situacao Lancamento", "SITLANCAMENTO": "Situacao Lancamento",
                   "NOMEDAZONA": "Zona", "NOMEZONA": "Zona", "ZONACOMERCIAL": "Zona"}   # "Zona": cortadas com consumo


def le_dataframe(caminho, nrows=None, sheet_name=0, colunas=None):
    """Lê CSV/Excel com o cabeçalho na linha certa. `colunas`: só essas colunas são carregadas (economiza memória com
    arquivos grandes); o nome é comparado depois de limpo (aspas, BOM, 'P?blica')."""
    ext = os.path.splitext(caminho)[1].lower()
    linha_header = detecta_linha_cabecalho(caminho, sheet_name=sheet_name)
    if linha_header is None:
        linha_header = 0
    filtro = None
    if colunas is not None:
        alvo = set(colunas)
        filtro = lambda c: (_limpa_nome_coluna(c) in alvo or NOMES_CRONOGRAMA.get(chave_texto(c)) in alvo
                            or NOMES_VARIANTES.get(chave_texto(c)) in alvo)
    if ext == ".csv":
        primeira_linha = _texto_csv(caminho, BYTES_CABECALHO).split("\n", 1)[0]
        skip = linha_header
        if primeira_linha.strip().lower().startswith("sep=") and not linha_header:
            skip += 1                                  # a detecção falhou e a 1ª linha é "sep=;"
        opcoes = dict(sep=";", skiprows=skip, dtype=str, nrows=nrows, usecols=filtro)
        enc = _encoding_csv(caminho)
        try:                                           # lê direto do disco, sem carregar o arquivo inteiro como texto
            df = pd.read_csv(caminho, encoding=enc, **opcoes)
        except UnicodeDecodeError:
            df = pd.read_csv(caminho, encoding="latin-1", **opcoes)
    elif ext in (".xlsx", ".xls"):
        df = le_excel(caminho, sheet_name=sheet_name, dtype=str, header=linha_header, nrows=nrows)
        if filtro is not None:
            df = df[[c for c in df.columns if filtro(c)]]
    else:
        return None
    df.columns = [_limpa_nome_coluna(c) for c in df.columns]
    for c in list(df.columns):                         # "Situação Lançamento", "SITUACAO_LANCAMENTO" → nome padrão
        padrao = NOMES_VARIANTES.get(chave_texto(c))
        if padrao and padrao != c and padrao not in df.columns:
            df = df.rename(columns={c: padrao})
    return padroniza_colunas_cronograma(df)


def compacta_textos(df, limite=0.5):
    """Textos repetidos ("VALOR DE AGUA", "514", "10/2026"...) passam a apontar para um único objeto na memória.
    Os valores e o tipo da coluna não mudam; só a memória cai (cada célula deixa de ser uma cópia do texto)."""
    n = len(df)
    if not n:
        return df
    for c in df.columns:
        if df[c].dtype == object:
            unicos = df[c].nunique(dropna=True)
            if unicos <= max(1000, n * limite):
                df[c] = df[c].astype("category").astype(object)
    return df


def padroniza_colunas_cronograma(df):
    """Renomeia variações de nome das colunas do cronograma para os nomes padrão (só se o padrão ainda não existir)."""
    novos, usados = {}, set(df.columns)
    for c in df.columns:
        alvo = NOMES_CRONOGRAMA.get(chave_texto(c))
        if alvo and alvo not in usados and c != alvo:
            novos[c] = alvo
            usados.add(alvo)
    return df.rename(columns=novos) if novos else df


MES_ABREV = {"jan": 1, "fev": 2, "mar": 3, "abr": 4, "mai": 5, "jun": 6,
             "jul": 7, "ago": 8, "set": 9, "out": 10, "nov": 11, "dez": 12}
_RE_COL_MES = re.compile(r"^([a-zç]{3}/\d{2}|soma de \d{2}/\d{2}/\d{4})$", re.I)
_RE_PREFIXO_NUM = re.compile(r"^\d+(?:\.\d+)*\.?\s+")


def colunas_de_mes(colunas):
    return [c for c in colunas if _RE_COL_MES.match(str(c).strip())]


def _sup_do_texto(texto):
    """SUP citada num texto (cabeçalho, aba ou nome de arquivo: "Interior", "RF2T26 Leste.xlsx"), ou None."""
    from .config import ALIAS_SUP, REGRAS
    k = chave_texto(texto)
    for nome in list(REGRAS["superintendencias"]) + list(ALIAS_SUP):
        if chave_texto(nome) and chave_texto(nome) in k:
            return ALIAS_SUP.get(chave_texto(nome), nome)
    return None


def coluna_rubrica_orcado(colunas):
    """Coluna com as linhas do orçado: "Rubrica"; ou, nos modelos sem ela, a primeira coluna que não é mês e cujo
    cabeçalho é o nome de uma SUP ("Interior", "Leste") ou o título do RF ("RF3T | 2025"). None se não houver."""
    colunas = list(colunas)
    if "Rubrica" in colunas:
        return "Rubrica"
    meses = set(colunas_de_mes(colunas))
    for c in colunas:
        if c in meses or str(c).startswith("Unnamed"):
            continue
        k = chave_texto(c)
        if k in ("SUP", "SUPERINTENDENCIA") or k.startswith("ABERTURA"):
            continue
        return c if (_sup_do_texto(c) or k.startswith("RF") or k in ("DESCRICAO", "CONTA", "LINHA")) else None
    return None


def identifica_tipo(colunas, nome=""):
    colunas = set(colunas)
    # eventos faturados do orçado SUP (quantidades): Sup, Rubrica e um ou mais meses, com "evento" no nome do arquivo
    if {"Sup", "Rubrica"}.issubset(colunas) and colunas_de_mes(colunas) and "EVENTO" in chave_texto(nome):
        return "orcado_eventos"
    if {"Sup", "Rubrica"}.issubset(colunas) and len(colunas_de_mes(colunas)) >= 3:
        return "orcado"
    # cabeçalho da coluna das linhas com o nome da SUP ("Sup | Interior | jan/26 ...") ou o título do RF
    if len(colunas_de_mes(colunas)) >= 3 and coluna_rubrica_orcado(colunas) and not COLUNAS_FATURA.issubset(colunas):
        return "orcado"
    # faturamento por projeto: tabela Grupo de equipes × Frente de Serviços e o export das atividades executadas
    from .projetos import eh_atividades, eh_frentes
    if eh_frentes(colunas):
        return "frentes"
    if eh_atividades(colunas):
        return "atividades"
    # O serviço avulso tem as mesmas colunas da fatura (inclusive endereço e localidade),
    # então só o nome do arquivo o diferencia.
    if "avulso" in chave_texto(nome).lower() and COLUNAS_FATURA.issubset(colunas):
        return "avulso"
    if COLUNAS_CONSUMO.issubset(colunas):
        return "consumo"
    if COLUNAS_FATURA.issubset(colunas):
        return "fatura"
    if COLUNAS_CRONOGRAMA.issubset(colunas):
        return "cronograma"
    return "desconhecido"


def referencia_mes(valor):
    """'ago/26', '08/2026', '15/08/2026' ou data -> 'MM/AAAA' (ou None)."""
    t = re.sub(r"^soma de\s+", "", str(valor).strip().lower())
    m = re.match(r"^([a-zç]{3})[a-z]*[/\-. ](\d{2}|\d{4})$", t)
    if m and m.group(1) in MES_ABREV:
        ano = m.group(2) if len(m.group(2)) == 4 else "20" + m.group(2)
        return f"{MES_ABREV[m.group(1)]:02d}/{ano}"
    dt = pd.to_datetime(t, format="%d/%m/%Y", errors="coerce")
    if pd.isna(dt):
        dt = pd.to_datetime(t, format="%m/%Y", errors="coerce")
    return None if pd.isna(dt) else dt.strftime("%m/%Y")


def padroniza_referencia(serie):
    """Qualquer formato comum de data/mês -> 'MM/AAAA' (dd/mm/aaaa, mm/aaaa, aaaa-mm-dd hh:mm:ss, 'out/26'...).
    Converte só os valores distintos (poucos) e devolve a série inteira mapeada."""
    serie = serie.astype(str).str.strip()
    unicos = pd.Series(serie.unique())
    return serie.map(dict(zip(unicos, _padroniza_referencia(unicos))))


def converte_datas(serie, formatos=("%d/%m/%Y", "%Y-%m-%d %H:%M:%S", "%Y-%m-%d", "%d/%m/%Y %H:%M:%S", "%d/%m/%Y %H:%M")):
    """Datas do jeito que vêm do Excel ou do CSV ('05/10/2026', '2026-10-05 00:00:00'...) -> datetime, formato a formato.
    Sem adivinhar com dayfirst: o pandas lia '2026-10-05' como ano-dia-mês (5 de maio) e deixava vazio dia acima de 12."""
    serie = pd.Series(serie).astype(str).str.strip()
    dt = pd.Series(pd.NaT, index=serie.index, dtype="datetime64[ns]")
    for formato in formatos:
        faltam = dt.isna()
        if not faltam.any():
            break
        dt.loc[faltam] = pd.to_datetime(serie[faltam], format=formato, errors="coerce")
    return dt


def _padroniza_referencia(serie):
    dt = converte_datas(serie, ("%d/%m/%Y", "%m/%Y", "%Y-%m-%d %H:%M:%S", "%Y-%m-%d", "%d/%m/%Y %H:%M:%S", "%d/%m/%Y %H:%M",
                                "%Y-%m", "%m-%Y"))
    faltam = dt.isna()
    if faltam.any():                       # nomes de mês ('out/26', 'Outubro/2026') e o que sobrar
        texto = serie[faltam].str.replace(r"(?i)^([a-zç]{3})[a-zç]*", lambda m: m.group(1), regex=True)
        refs = texto.map(referencia_mes)
        dt.loc[faltam] = pd.to_datetime(refs, format="%m/%Y", errors="coerce")
    return dt.dt.strftime("%m/%Y")


def acha_coluna_ligacao(df, tipo, caminho):
    col = next((c for c in NOMES_LIGACAO if c in df.columns), None)
    if col is None:
        raise KeyError(
            f"Coluna de nº de ligação não encontrada no arquivo de {tipo} "
            f"{os.path.basename(caminho)}. Colunas disponíveis: {list(df.columns)}"
        )
    return col


def referencia_do_nome(nome_arquivo):
    """Mês de referência (MM/AAAA) a partir do nome do arquivo de consumo ('Consumo 09-2026.csv', 'Consumo out-26.csv'...)."""
    match = re.search(r"(?<!\d)(\d{2})[-/._ ](\d{4})(?!\d)", nome_arquivo)
    if match and 1 <= int(match.group(1)) <= 12:
        return f"{match.group(1)}/{match.group(2)}"
    match = re.search(r"(?i)([a-zç]{3})[a-zç]*[-/._ ](\d{4}|\d{2})(?!\d)", nome_arquivo)
    if match and match.group(1).lower() in MES_ABREV:
        ano = match.group(2) if len(match.group(2)) == 4 else "20" + match.group(2)
        return f"{MES_ABREV[match.group(1).lower()]:02d}/{ano}"
    return np.nan


def referencia_do_consumo(df, caminho):
    """Mês do arquivo de consumo: pelo nome do arquivo; se não tiver, pelo nome das pastas (ex.: '09-2026/Consumo.csv');
    se ainda não tiver, pelas colunas 'Mes Lancamento' e 'Ano Lancamento' do próprio arquivo."""
    ref = referencia_do_nome(os.path.basename(caminho))
    partes = os.path.normpath(caminho).split(os.sep)[:-1]
    for pasta in reversed(partes[-3:]):
        if isinstance(ref, str):
            break
        ref = referencia_do_nome(pasta + " ")
    if isinstance(ref, str):
        return ref
    if {"Mes Lancamento", "Ano Lancamento"}.issubset(df.columns):
        mes = pd.to_numeric(df["Mes Lancamento"], errors="coerce")
        ano = pd.to_numeric(df["Ano Lancamento"], errors="coerce")
        return [f"{int(m):02d}/{int(a)}" if pd.notna(m) and pd.notna(a) and 1 <= m <= 12 else np.nan for m, a in zip(mes, ano)]
    return np.nan


def processa_consumo(caminho):
    print(f"   ⚙️ Processando CONSUMO: {os.path.basename(caminho)}")
    df = le_dataframe(caminho, colunas=COLUNAS_USADAS_CONSUMO)
    col_ligacao = acha_coluna_ligacao(df, "CONSUMO", caminho)

    for c in ["Leitura Atual", "Consumo Medido", "Consumo Faturado"] + COLUNAS_ECONOMIA_TODAS:
        if c in df.columns:
            df[c] = pd.to_numeric(df[c], errors="coerce").fillna(0)

    df["Total Economias"] = df[COLUNAS_ECONOMIA_TODAS].sum(axis=1)
    df["Qtd. Tipos de Economia"] = (df[COLUNAS_ECONOMIA_TODAS] > 0).sum(axis=1)
    df["Economia Mista"] = np.where(df["Qtd. Tipos de Economia"] > 1, "Sim", "Não")
    df["Referência"] = referencia_do_consumo(df, caminho)

    df["N. Ligação_consumo"] = df[col_ligacao].astype(str).str.strip()

    # o grupo do consumo só serve para a Situação do grupo (grupo lido e ainda sem fatura); no cruzamento manda o da fatura
    if "Grupo" in df.columns:
        df = df.rename(columns={"Grupo": "Grupo_consumo"})
    colunas_conflito = ["Situacao Ligacao", "Nome Cliente", "Categoria", col_ligacao]
    df = df.drop(columns=[c for c in colunas_conflito if c in df.columns], errors="ignore")

    return compacta_textos(df.drop_duplicates(subset=["N. Ligação_consumo", "Referência"]))


def _valor_br(serie):
    return pd.to_numeric(serie.str.replace(".", "", regex=False).str.replace(",", ".", regex=False), errors="coerce")


def processa_fatura(caminho):
    return processa_fatura_completa(caminho)[0]


def processa_fatura_completa(caminho):
    """Devolve (linhas de água/esgoto, linhas de cancelamento) da fatura."""
    print(f"   ⚙️ Processando FATURA: {os.path.basename(caminho)}")
    df = le_dataframe(caminho, colunas=COLUNAS_USADAS_FATURA)
    col_ligacao = acha_coluna_ligacao(df, "FATURA", caminho)

    df["N. da Ligacao"] = df[col_ligacao].astype(str).str.strip()

    df["Valor Parcela"] = (
        df["Valor Parcela"]
        .str.replace(".", "", regex=False)
        .str.replace(",", ".", regex=False)
        .astype(float)
    )
    df_filter = df[df["Rubrica"].isin(RUBRICAS_VALIDAS)].copy()
    compacta_textos(df_filter)
    df_filter["Grupo"] = df_filter["Grupo"].astype(str).str.strip()
    df_filter["Referencia de Leitura"] = padroniza_referencia(df_filter["Referencia de Leitura"])

    eh_canc = lambda r: (lambda k: any(k.startswith(c) if c.startswith("COFINS") else k == c for c in CHAVES_CANCELAMENTO))(chave_texto(r))
    canc = df[mapeia_unicos(df["Rubrica"], eh_canc).fillna(False).astype(bool)].copy()
    canc["Referencia de Leitura"] = padroniza_referencia(canc["Referencia de Leitura"])
    return df_filter, compacta_textos(canc)


def processa_avulso(caminho):
    """Serviços avulsos (receita indireta): uma linha por lançamento, com a classe da rubrica."""
    print(f"   ⚙️ Processando SERVIÇO AVULSO: {os.path.basename(caminho)}")
    df = le_dataframe(caminho)
    df = df.dropna(how="all")
    df = df[df["Rubrica"].notna()].copy()
    df["Valor Parcela"] = _valor_br(df["Valor Parcela"].astype(str).str.strip())
    df["Referencia"] = mapeia_unicos(df["Referencia de Leitura"], referencia_mes)
    df["Classe"] = mapeia_unicos(df["Rubrica"], lambda r: CLASSE_INDIRETA_POR_RUBRICA.get(chave_texto(r)))
    return df


def _numero_orcado(v):
    """Número da célula do orçado; aceita texto no formato brasileiro (ex.: ' R$ 226.713,01 ')."""
    if isinstance(v, str):
        t = v.replace("R$", "").replace("\xa0", "").strip()
        if not t or t in "-–":
            return float("nan")
        if "," in t:
            t = t.replace(".", "").replace(",", ".")
        elif t.count(".") > 1:
            t = t.replace(".", "")
        v = t
    return pd.to_numeric(v, errors="coerce")


# RF por projeto: debaixo de cada projeto ("[ C&R ] CORTE E RELIGAÇÃO") vêm as rubricas dele (Corte, Religação,
# Notificação, Implantação, Outros Água, Base). Cada uma vira a linha "Projeto | CLASSE" e a classe vai para a Abertura:
# Corte → RI Cortes; Religação → RI Religações; Notificação → RI Fiscalização (sanção); Implantação → RI Ligações - Água.
# Outros Água e Base ficam sem abertura: entram em Demanda Cliente, que é o que sobra do Fat. de água - Indireto.
SUB_RUBRICAS_PROJETO = {"CORTE": "CORTE", "RELIGACAO": "RELIGAÇÃO", "NOTIFICACAO": "SANÇÃO", "SANCAO": "SANÇÃO",
                        "FISCALIZACAO": "SANÇÃO", "IMPLANTACAO": "LNA", "LIGACAONOVA": "LNA", "LNA": "LNA",
                        "OUTROSAGUA": "OUTROS", "DEMANDACLIENTE": "OUTROS", "BASE": "BASE"}
ABERTURA_DA_CLASSE = {"CORTE": "CORTE", "RELIGAÇÃO": "RELIGAÇÃO", "SANÇÃO": "SANÇÃO", "LNA": "LIGAÇÃO NOVA"}


def _rubricas_dos_projetos(df):
    """Linhas de rubrica debaixo de cada projeto → "Projeto | CLASSE" com a Abertura da classe. Projeto sem rubricas
    abaixo e sem Abertura DRE (numa SUP que abre os outros projetos): se fatura numa linha só (regras.json "projetos_classes", ex.: Vem com a Gente → LNA),
    vai inteiro para ela. RF sem rubricas debaixo dos projetos fica como está."""
    rub = df["Rubrica"].astype(str).str.strip().tolist()
    sups = df["Sup"].astype(str).tolist()
    abert = df["Abertura"].tolist()
    novos, ab_novas, projeto, sup_atual, com_sub = [], [], None, None, set()
    for r, s, ab in zip(rub, sups, abert):
        if s != sup_atual:
            projeto, sup_atual = None, s
        if r.startswith("["):
            projeto = r
        else:
            cl = SUB_RUBRICAS_PROJETO.get(chave_texto(r)) if projeto else None
            if cl:
                novos.append(f"{projeto} | {cl}")
                ab_novas.append(ABERTURA_DA_CLASSE.get(cl))
                com_sub.add((s, projeto))
                continue
            projeto = None
        novos.append(r)
        ab_novas.append(ab)
    if not com_sub:
        return df
    from .projetos import chave_projeto, classes_compativeis
    compat = classes_compativeis()
    sups_com_sub = {s for s, _ in com_sub}            # só nas SUPs que abrem os projetos por rubrica
    for i, (r, s, ab) in enumerate(zip(novos, sups, ab_novas)):
        vazio = ab is None or (isinstance(ab, float) and pd.isna(ab)) or str(ab).strip() in ("", "nan", "None")
        if r.startswith("[") and "|" not in r and s in sups_com_sub and (s, r) not in com_sub and vazio:
            cls = compat.get(chave_projeto(r)) or set()
            if len(cls) == 1:
                ab_novas[i] = ABERTURA_DA_CLASSE.get(next(iter(cls)))
    return df.assign(Rubrica=novos, Abertura=ab_novas)


def processa_orcado(caminho, aba=0):
    """Planilha de orçado (RF / RF SUP): colunas Sup, Rubrica e um mês por coluna.
    Devolve formato longo: Sup, Rubrica, Referencia (MM/AAAA), Valor."""
    print(f"   ⚙️ Processando ORÇADO: {os.path.basename(caminho)}")
    df = le_dataframe(caminho, sheet_name=aba)
    meses = colunas_de_mes(df.columns)
    col_rub = coluna_rubrica_orcado(df.columns)
    df = df.rename(columns={col_rub: "Rubrica"}) if col_rub and col_rub != "Rubrica" else df
    if "Sup" not in df.columns:
        sup = (_sup_do_texto(col_rub or "") or (_sup_do_texto(aba) if isinstance(aba, str) else None)
               or _sup_do_texto(os.path.basename(caminho)) or "")
        df = df.assign(Sup=sup)
    df = df[df["Rubrica"].notna() & (df["Rubrica"].astype(str).str.strip() != "")]
    # RF novo: coluna "Abertura DRE" diz em que linhas de indireta cada projeto entra ("CORTE 75% RELIGAÇÃO 25%", "SANÇÃO")
    abertura = next((c for c in df.columns if chave_texto(c).startswith("ABERTURA")), None)
    df = df.assign(Abertura=df[abertura] if abertura else None)
    df = _rubricas_dos_projetos(df)
    longo = df.melt(id_vars=["Sup", "Rubrica", "Abertura"], value_vars=meses, var_name="Mes", value_name="Valor")
    longo["Valor"] = longo["Valor"].map(_numero_orcado)
    longo = longo.dropna(subset=["Valor"])
    longo["Referencia"] = longo["Mes"].map(referencia_mes)
    longo["Sup"] = longo["Sup"].astype(str).str.strip()
    # o RF antigo numera as linhas ("01.01.01.01. Fat. Bruto de água - Direto"): tira o número
    longo["Rubrica"] = longo["Rubrica"].astype(str).str.strip().str.replace(_RE_PREFIXO_NUM, "", regex=True)
    ab = longo["Abertura"].astype(str).str.strip()
    longo["Abertura"] = ab.where(longo["Abertura"].notna() & ~ab.isin(["", "nan", "None"]), None)
    return longo[["Sup", "Rubrica", "Referencia", "Valor", "Abertura"]]


def processa_cronograma(caminho):
    print(f"   ⚙️ Processando CRONOGRAMA: {os.path.basename(caminho)}")
    nome = os.path.basename(caminho)
    ext = os.path.splitext(caminho)[1].lower()
    frames = []
    if ext in (".xlsx", ".xls"):
        try:
            livro = livro_excel(caminho)          # abre o arquivo uma vez só (cronograma costuma ter uma aba por mês)
            abas = livro.sheet_names
        except Exception as exc:   # arquivo problemático não derruba a análise; o motivo é informado
            print(f"   ⚠️ Cronograma {nome} não pôde ser aberto ({exc}); ignorado.")
            return pd.DataFrame()
        for aba in abas:
            try:
                df = _aba_com_cabecalho(livro.parse(aba, header=None, dtype=str))      # cada aba lida uma vez
            except Exception as exc:
                print(f"   ⚠️ Aba '{aba}' de {nome} ignorada ({exc}).")
                continue
            if df is not None and COLUNAS_CRONOGRAMA.issubset(set(df.columns)):
                df["Aba/Mês Cronograma"] = str(aba)
                frames.append(df)
    else:
        df = le_dataframe(caminho)
        if df is not None and COLUNAS_CRONOGRAMA.issubset(set(df.columns)):
            df["Aba/Mês Cronograma"] = nome
            frames.append(df)
    if not frames:
        print(f"   ⚠️ {nome}: nenhuma aba com as colunas Grupo, Data da Leitura e Qts. Dias.")
        return pd.DataFrame(columns=["Grupo", "Data da Leitura", "Qts. Dias", "Aba/Mês Cronograma", "Referencia Cronograma", "Localidade"])
    df_final = pd.concat(frames, ignore_index=True)
    df_final["Grupo"] = df_final["Grupo"].astype(str).str.strip()
    df_final = df_final[df_final["Grupo"] != ""]
    df_final["Grupo"] = df_final["Grupo"].map(chave_grupo)
    df_final["Qts. Dias"] = pd.to_numeric(df_final["Qts. Dias"].astype(str).str.replace(",", ".", regex=False), errors="coerce")
    df_final = df_final[df_final["Grupo"].str.fullmatch(r"\d+") | df_final["Qts. Dias"].notna()]   # tira linhas de título/total
    # mês da leitura: permite cruzar o cronograma com a fatura por grupo E mês (dias de leitura de cada mês)
    df_final["Referencia Cronograma"] = padroniza_referencia(df_final["Data da Leitura"])
    # cidade do grupo (coluna Localidade): define a superintendência de cada grupo (Interior, Leste...)
    col_loc = next((c for c in df_final.columns if chave_texto(c) in ("LOCALIDADE", "NOMEDALOCALIDADE", "CIDADE", "MUNICIPIO")), None)
    df_final["Localidade"] = df_final[col_loc].astype(str).str.strip() if col_loc else np.nan
    print(f"   ✅ Cronograma {nome}: {df_final['Grupo'].nunique()} grupos, meses: "
          f"{', '.join(sorted(df_final['Referencia Cronograma'].dropna().unique(), key=lambda r: (r[3:], r[:2]))) or 'sem data'}")
    return df_final[["Grupo", "Data da Leitura", "Qts. Dias", "Aba/Mês Cronograma", "Referencia Cronograma", "Localidade"]].drop_duplicates(
        subset=["Grupo", "Referencia Cronograma", "Aba/Mês Cronograma"])


@functools.lru_cache(maxsize=65536)
def chave_grupo(valor):
    """'514', '514.0', ' 05 ' → '514', '5' (mesmo formato na fatura e no cronograma)."""
    t = str(valor).strip()
    if re.fullmatch(r"\d+(\.0+)?", t):
        return str(int(float(t)))
    return t


def lista_arquivos_entrada(pasta):
    """CSV/XLSX/XLS da pasta E das subpastas (sem os arquivos que o próprio pipeline gera nem os temporários do Excel '~$').
    Arquivos com o mesmo nome em pastas diferentes são arquivos diferentes (o caminho os distingue)."""
    saidas = {os.path.abspath(os.path.join(pasta, n))
              for n in (NOME_RELATORIO_HTML, NOME_TOP100_XLSX) + NOMES_SAIDA_LEGADOS}
    brutos = []
    for ext in ("csv", "xlsx", "xls"):
        brutos += glob.glob(os.path.join(pasta, "**", f"*.{ext}"), recursive=True)
    brutos = [c for c in sorted(set(brutos)) if os.path.abspath(c) not in saidas and not os.path.basename(c).startswith("~$")]
    return sorted(brutos, key=lambda c: (c.count(os.sep), c))         # pasta principal primeiro, depois subpastas


def nome_relativo(caminho, pasta):
    """'Leste/Consumo 09-2026.csv' — o nome que aparece nos avisos e nas bases carregadas."""
    try:
        return os.path.relpath(caminho, pasta).replace(os.sep, "/")
    except ValueError:
        return os.path.basename(caminho)


def _hash_arquivo(caminho):
    import hashlib
    h = hashlib.sha1()
    with open(caminho, "rb") as f:
        for bloco in iter(lambda: f.read(1 << 20), b""):
            h.update(bloco)
    return h.hexdigest()


def _classifica_um(caminho, nome):
    """{tipo, aba} do arquivo, ou {motivo} se não for reconhecido (com erro=True quando nem deu para ler)."""
    df_head = None
    try:
        if caminho.lower().endswith((".xlsx", ".xls")):
            from .tarifa import abas_de_tarifa
            abas = livro_excel(caminho).sheet_names
            aba_tarifa = abas_de_tarifa(abas, nome)        # estrutura tarifária (tblTarifas) pode vir junto de outro tipo
            if aba_tarifa is not None and "TARIF" in chave_texto(os.path.basename(nome)):
                return {"tipo": "tarifa", "aba": aba_tarifa}
            achado, extras = None, []
            for aba in abas:
                df_head = le_dataframe(caminho, nrows=5, sheet_name=aba)
                if df_head is None:
                    continue
                tipo = identifica_tipo(df_head.columns, nome)
                if tipo == "desconhecido":
                    continue
                # tabela de frentes e atividades podem estar em qualquer aba (ex.: as duas no mesmo Excel): todas entram
                if achado is None:
                    achado = {"tipo": tipo, "aba": aba, **({"aba_tarifa": aba_tarifa} if aba_tarifa is not None else {})}
                elif tipo in ("frentes", "atividades"):
                    extras.append({"tipo": tipo, "aba": aba})
            if achado:
                return {**achado, **({"extras": extras} if extras else {})}
            if aba_tarifa is not None:
                return {"tipo": "tarifa", "aba": aba_tarifa}
        else:
            df_head = le_dataframe(caminho, nrows=5)
            if df_head is not None:
                tipo = identifica_tipo(df_head.columns, nome)
                if tipo != "desconhecido":
                    return {"tipo": tipo, "aba": 0}
            from .projetos import tipo_csv_projetos          # atividades / frentes exportadas com vírgula ou tab
            tipo = tipo_csv_projetos(caminho)
            if tipo:
                return {"tipo": tipo, "aba": 0}
    except Exception as exc:   # um arquivo ilegível é ignorado, mas listado com o motivo
        print(f"   ⚠️ {nome} ignorado: não foi possível ler ({exc})")
        return {"motivo": f"não foi possível ler: {exc}", "erro": True}
    motivo = "colunas não correspondem a consumo, fatura ou cronograma"
    if df_head is not None and "EVENTO" in chave_texto(nome) and "Rubrica" in df_head.columns:
        motivo = "eventos do orçado SUP fora do modelo (esperado: colunas Sup, Rubrica e um mês por coluna, como out/26)"
    elif df_head is not None and {"Sup", "Rubrica"}.issubset(df_head.columns):
        motivo = "planilha de orçado fora do modelo (esperado: colunas Sup, Rubrica e meses como jan/26, igual ao RF01T26)"
    return {"motivo": motivo}


def classifica_arquivos(pasta, progresso=None):
    """Descobre o tipo de cada arquivo. Devolve dict com listas de caminhos por tipo
    e `ignorados`: lista de {arquivo, motivo} para os que não foram reconhecidos."""
    arquivos = lista_arquivos_entrada(pasta)
    print(f"🔍 {len(arquivos)} arquivo(s) encontrado(s) em: {pasta}\n")
    if progresso:
        progresso.atualiza(2, "Varrendo arquivos")
    if not arquivos:
        if progresso:
            progresso.atualiza(18, "Nenhum arquivo")
        raise FileNotFoundError(f"Nenhum arquivo CSV/XLSX/XLS em {pasta}")

    classificados, ignorados = [], []
    vistos = {}                                      # conteúdo idêntico em dois lugares conta uma vez só
    # só arquivos com o MESMO tamanho podem ser cópias: os demais nem são lidos para o hash (era o passo mais lento)
    tamanhos = {}
    for c in arquivos:
        try:
            tamanhos.setdefault(cache_arquivos.tamanho(c), []).append(c)      # o que veio do cache foi gravado vazio
        except OSError:
            pass
    suspeitos = {c for grupo in tamanhos.values() if len(grupo) > 1 for c in grupo}
    for idx, caminho in enumerate(arquivos, start=1):
        nome = nome_relativo(caminho, pasta)
        # arquivo de uma análise anterior (guardado no navegador): não precisa do hash nem de abrir o arquivo
        assinatura = (("cache", caminho) if cache_arquivos.em_cache(caminho)
                      else _hash_arquivo(caminho) if caminho in suspeitos else ("unico", caminho))
        if assinatura in vistos:
            ignorados.append({"arquivo": nome, "motivo": f"conteúdo idêntico a {vistos[assinatura]} (não contado duas vezes)"})
        else:
            vistos[assinatura] = nome
            r = cache_arquivos.carrega(caminho, "classe")
            if r is None:
                r = _classifica_um(caminho, nome)
                if not r.get("erro"):                    # erro de leitura pode ser passageiro: não guarda
                    cache_arquivos.guarda(caminho, "classe", r)
            if r.get("tipo"):
                classificados.append({"caminho": caminho, "tipo": r["tipo"], "aba": r.get("aba", 0)})
                for x in r.get("extras", []):              # outras abas do mesmo livro (frentes / atividades)
                    classificados.append({"caminho": caminho, "tipo": x["tipo"], "aba": x["aba"]})
                if r.get("aba_tarifa") is not None:          # livro que também traz a estrutura tarifária
                    classificados.append({"caminho": caminho, "tipo": "tarifa", "aba": r["aba_tarifa"]})
            else:
                ignorados.append({"arquivo": nome, "motivo": r["motivo"]})
        if progresso:
            progresso.etapa(idx, len(arquivos), 2, 18, f"Classificando ({idx}/{len(arquivos)})")

    resultado = {t: [c["caminho"] for c in classificados if c["tipo"] == t]
                 for t in ("consumo", "fatura", "cronograma", "avulso")}
    resultado["orcado"] = [(c["caminho"], c["aba"]) for c in classificados if c["tipo"] == "orcado"]
    resultado["orcado_eventos"] = [(c["caminho"], c["aba"]) for c in classificados if c["tipo"] == "orcado_eventos"]
    resultado["tarifa"] = [(c["caminho"], c["aba"]) for c in classificados if c["tipo"] == "tarifa"]
    resultado["frentes"] = [(c["caminho"], c["aba"]) for c in classificados if c["tipo"] == "frentes"]
    resultado["atividades"] = [(c["caminho"], c["aba"]) for c in classificados if c["tipo"] == "atividades"]
    resultado["ignorados"] = ignorados
    print(f"📁 Consumo: {len(resultado['consumo'])} | Fatura: {len(resultado['fatura'])} | "
          f"Cronograma: {len(resultado['cronograma'])} | "
          f"Serviço avulso: {len(resultado['avulso'])} | Orçado: {len(resultado['orcado'])} | "
          f"Eventos do orçado SUP: {len(resultado['orcado_eventos'])}")
    for ig in ignorados:
        print(f"   ⚠️ Ignorado: {ig['arquivo']} — {ig['motivo']}")

    faltando = [nome for nome, lista in (("FATURA", resultado["fatura"]), ("CONSUMO", resultado["consumo"])) if not lista]
    if faltando:
        raise FileNotFoundError(
            "Nenhum arquivo de " + " nem de ".join(faltando) + " foi identificado na pasta. "
            "Confira se os arquivos têm as colunas esperadas "
            f"(fatura: {sorted(COLUNAS_FATURA)}; consumo: {sorted(COLUNAS_CONSUMO)})."
            + (" Arquivos ignorados: " + "; ".join(f"{i['arquivo']} ({i['motivo']})" for i in ignorados) if ignorados else "")
        )
    return resultado
