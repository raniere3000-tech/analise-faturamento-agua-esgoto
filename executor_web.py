# -*- coding: utf-8 -*-
"""
Ponte entre o site (Pyodide) e o pacote `faturamento`.

O site grava os arquivos escolhidos numa pasta virtual e chama as duas fases:
  preparar()  -> lê a pasta, monta a base e devolve o Top 20 (JSON) para o usuário conferir
  continuar() -> aplica os ajustes (se houver) e gera o relatório e os Excel
"""
import json
import sys

sys.path.insert(0, "/app")

try:
    from faturamento import Sessao  # noqa: E402
except ModuleNotFoundError as erro:  # worker antigo guardado no cache do navegador
    raise ModuleNotFoundError(
        "Os arquivos do programa não foram carregados (versão antiga em cache no navegador). "
        "Pressione Ctrl+F5 para recarregar a página e tente de novo.") from erro

_estado = {}


def preparar(pasta, progresso):
    """Fase 1. `progresso(percentual, descricao)` é uma função JavaScript do site."""
    sessao = Sessao(pasta, progresso=progresso)
    _estado["sessao"] = sessao
    return json.dumps(sessao.preparar(), ensure_ascii=False)


def continuar(ajustes_json, ref=None):
    """Fase 2. Devolve (referência atual, referência anterior). `ref`: mês escolhido no filtro do painel (refaz a
    análise daquele mês com a base já lida)."""
    ajustes = json.loads(ajustes_json or "[]")
    return _estado["sessao"].continuar(ajustes, ref=ref or None)


def acompanhamento(sup, fotos_json, caminho, ref=None, orcados_json=None):
    """Export "Acompanhamento Mensal" (botão do site): grava o .xlsx em `caminho` e devolve JSON com o nome do arquivo
    e a "foto" do realizado acumulado das indiretas, que o site guarda no ajustes_relatorio.json para o próximo export."""
    from faturamento.acompanhamento import dados_acompanhamento, gera_xlsx, nome_arquivo
    ctx = _estado["sessao"].contexto_do_mes(ref or None)      # o mês que está na tela (None = o mais recente)
    orc = json.loads(orcados_json or "{}")                    # orçados escolhidos no botão (vazio = os padrões)
    dados = dados_acompanhamento(ctx, sup or "TODAS", orc.get("ciclo") or None, orc.get("indiretas") or None)
    conteudo, foto = gera_xlsx(dados, json.loads(fotos_json or "[]"))
    with open(caminho, "wb") as f:
        f.write(conteudo)
    return json.dumps({"nome": nome_arquivo(dados), "foto": foto, "ref": dados["ref"], "sup": dados["sup"]}, ensure_ascii=False)


def extrair(params_json, arquivo, caminho):
    """Extração de bases (site: Dados › Bases analíticas › Por matrículas e meses). params: {modo: "lista"|"todas",
    texto, nomeArquivo, meses, formato}; `arquivo`: bytes do arquivo de matrículas (ou None). Grava em `caminho` e
    devolve JSON com o nome do arquivo e o resumo."""
    from faturamento.extrair_base import extrai_base, ligacoes_do_arquivo, ligacoes_do_texto
    p = json.loads(params_json or "{}")
    ctx = _estado["sessao"].contexto_do_mes(None)              # todos os meses da pasta (não só até o mês da tela)
    ligs = None
    if p.get("modo") != "todas":
        ligs = ligacoes_do_texto(p.get("texto") or "")
        if arquivo is not None and type(arquivo).__name__ != "JsNull":   # null do navegador chega como JsNull, não None
            vistos = set(ligs)
            dados = arquivo.to_bytes() if hasattr(arquivo, "to_bytes") else bytes(arquivo)   # Uint8Array do navegador
            ligs += [l for l in ligacoes_do_arquivo(p.get("nomeArquivo") or "", dados) if l not in vistos]
        if not ligs:
            raise ValueError("Nenhuma matrícula informada (cole a lista ou escolha um arquivo).")
    r = extrai_base(ctx, ligs, p.get("meses") or [], p.get("formato") or "matricula")
    with open(caminho, "wb") as f:
        f.write(r.pop("conteudo"))
    return json.dumps(r, ensure_ascii=False)


def slides(spec_json, caminho):
    """Slides da apresentação (.pptx com tabelas editáveis) a partir da descrição montada no relatório."""
    from faturamento.slides import gera_pptx
    spec = json.loads(spec_json or "{}")
    with open(caminho, "wb") as f:
        f.write(gera_pptx(spec))
    nome = f"Slides_{spec.get('sup') or 'Interior'}_{spec.get('mes') or ''}".replace("/", "-").replace(" ", "_") + ".pptx"
    return json.dumps({"nome": nome, "slides": len(spec.get("slides") or [])}, ensure_ascii=False)


def escalonamento(params_json, caminho):
    """Validação do escalonamento do esgoto (botão do Comparativo Esgoto Mês a Mês). params: {sup, grupos (lista ou null)}.
    Grava o arquivo em `caminho` e devolve JSON com o nome e o resumo."""
    from faturamento.escalonamento import gera_escalonamento
    p = json.loads(params_json or "{}")
    ctx = _estado["sessao"].contexto_do_mes(None)              # todos os meses da pasta
    r = gera_escalonamento(ctx, p.get("sup") or "TODAS", p.get("grupos") or None)
    with open(caminho, "wb") as f:
        f.write(r.pop("conteudo"))
    return json.dumps(r, ensure_ascii=False)

