"""Geração, coloração e desenho do grafo do Sudoku."""

import itertools
import random
from time import perf_counter

import networkx as nx


def mesmo_bloco(linha, coluna, outra_linha, outra_coluna):
    return (linha // 3, coluna // 3) == (outra_linha // 3, outra_coluna // 3)


def construir_grafo():
    grafo = nx.Graph()
    grafo.add_nodes_from(range(81))
    for primeiro, segundo in itertools.combinations(grafo, 2):
        linha, coluna = divmod(primeiro, 9)
        outra_linha, outra_coluna = divmod(segundo, 9)
        if (linha == outra_linha or coluna == outra_coluna
                or mesmo_bloco(linha, coluna, outra_linha, outra_coluna)):
            grafo.add_edge(primeiro, segundo)
    return nx.freeze(grafo)


GRAFO = construir_grafo()
# Índice v corresponde à célula (v // 9, v % 9), em ordem de leitura.
VIZINHOS = tuple(tuple(GRAFO[v]) for v in GRAFO)
# Cada linha, coluna e bloco é uma clique de nove vértices do grafo.
CLIQUES = (
    [tuple(range(i, i + 9)) for i in range(0, 81, 9)]
    + [tuple(range(i, 81, 9)) for i in range(9)]
    + [tuple(9 * (l + dl) + c + dc for dl in range(3) for dc in range(3))
       for l in range(0, 9, 3) for c in range(0, 9, 3)]
)
CORES = ('#e8edf2', '#a8d5ff', '#ffd289', '#8bdfbd', '#f8b7d5', '#cdb9f4',
         '#fbafa5', '#a4e4e9', '#d6de8f', '#ffb785')


def gerar(pistas, rng=None):
    if type(pistas) is not int or not 17 <= pistas <= 81:
        raise ValueError('Escolha um número inteiro de pistas entre 17 e 81.')
    rng = random if rng is None else rng

    def ordem():
        # Permuta grupos de três e permuta as posições dentro de cada grupo.
        return [3 * grupo + ordem_interna
                for grupo in rng.sample(range(3), 3)
                for ordem_interna in rng.sample(range(3), 3)]

    linhas, colunas = ordem(), ordem()
    numeros = rng.sample(range(1, 10), 9)
    completo = [numeros[(3 * linha + linha // 3 + coluna) % 9]
                for linha in linhas for coluna in colunas]
    posicoes = set(rng.sample(range(81), pistas))
    return [valor if v in posicoes else 0 for v, valor in enumerate(completo)]


def validar_entrada(tabuleiro):
    if (not isinstance(tabuleiro, (tuple, list)) or len(tabuleiro) != 81
            or any(type(valor) is not int or not 0 <= valor <= 9 for valor in tabuleiro)):
        raise ValueError('O tabuleiro deve conter 81 inteiros entre 0 e 9.')


def conflitos(tabuleiro):
    validar_entrada(tabuleiro)
    return sorted({v for a, b in GRAFO.edges if tabuleiro[a] == tabuleiro[b] != 0
                   for v in (a, b)})


def validar(tabuleiro, original):
    validar_entrada(tabuleiro)
    validar_entrada(original)
    vazias = tabuleiro.count(0)
    erros = conflitos(tabuleiro)
    preservadas = all(pista == 0 or pista == valor
                     for pista, valor in zip(original, tabuleiro))
    return {'vazias': vazias, 'conflitos': erros,
            'completo': vazias == 0 and not erros and preservadas}


def resolver(original):
    validar_entrada(original)
    if conflitos(original):
        raise ValueError('As pistas originais contêm conflitos.')
    cores = list(original)
    inicio = perf_counter()
    # Cada bit indica uma cor. A máscara registra as cores ainda disponíveis.
    bits = (0,) + tuple(1 << i for i in range(9))
    todas = (1 << 9) - 1
    livres = {}
    for v in GRAFO:
        if cores[v] == 0:
            mascara = todas
            for vizinho in VIZINHOS[v]:
                mascara &= ~bits[cores[vizinho]]
            livres[v] = mascara

    def atribuir(v, bit, cores, livres):
        cores[v] = bit.bit_length()
        del livres[v]
        for w in VIZINHOS[v]:
            if w in livres:
                livres[w] &= ~bit
                if livres[w] == 0:
                    return False
        return True

    def propagar(cores, livres):
        # Uma clique de tamanho nove precisa usar todas as nove cores.
        # Se uma cor só pode entrar em um vértice da clique, a escolha é forçada.
        while livres:
            for v, mascara in livres.items():
                if mascara == 0:
                    return False
                if mascara.bit_count() == 1:
                    if not atribuir(v, mascara, cores, livres):
                        return False
                    break
            else:
                for clique in CLIQUES:
                    usadas = uma_vez = repetidas = 0
                    for v in clique:
                        if v in livres:
                            mascara = livres[v]
                            repetidas |= uma_vez & mascara
                            uma_vez |= mascara
                        else:
                            usadas |= bits[cores[v]]
                    if usadas | uma_vez != todas:
                        return False
                    forçadas = uma_vez & ~repetidas
                    if forçadas:
                        bit = forçadas & -forçadas
                        v = next(v for v in clique if livres.get(v, 0) & bit)
                        if not atribuir(v, bit, cores, livres):
                            return False
                        break
                else:
                    return True
        return True

    def colorir(cores, livres):
        if not propagar(cores, livres):
            return None
        if not livres:
            return cores
        # Menos cores disponíveis equivale a maior saturação.
        v = min(livres, key=lambda u: (
            livres[u].bit_count(), -sum(w in livres for w in VIZINHOS[u]), u))
        vizinhos_livres = [w for w in VIZINHOS[v] if w in livres]
        permitidas = [bit for bit in bits[1:] if livres[v] & bit]
        permitidas.sort(key=lambda bit: sum(bool(livres[w] & bit) for w in vizinhos_livres))
        for bit in permitidas:
            # Cada tentativa recebe uma cópia. Um ramo frustrado pode ser descartado.
            novas_cores, novos_livres = cores.copy(), livres.copy()
            if atribuir(v, bit, novas_cores, novos_livres):
                solucao = colorir(novas_cores, novos_livres)
                if solucao is not None:
                    return solucao
        return None

    solucao = colorir(cores, livres)
    segundos = perf_counter() - inicio
    if solucao is None:
        raise ValueError('As pistas originais não admitem uma solução.')
    if not validar(solucao, original)['completo']:
        raise RuntimeError('A solução calculada falhou na validação.')
    return {'tabuleiro': solucao, 'segundos': segundos}


def desenhar_grafo(tabuleiro, selecionado=40, interativo=False):
    """Produz a figura da interface e das imagens do relatório."""
    from matplotlib.figure import Figure
    from matplotlib.patches import Circle, Rectangle

    figura = Figure(figsize=(5.2, 5.2), facecolor='none')
    eixo = figura.add_axes([0, 0, 1, 1], aspect='equal')
    eixo.set(xlim=(-0.8, 8.55), ylim=(8.55, -0.8))
    eixo.set_axis_off()
    posicoes = {v: (v % 9, v // 9) for v in GRAFO}
    for linha in range(0, 9, 3):
        for coluna in range(0, 9, 3):
            eixo.add_patch(Rectangle((coluna - .44, linha - .44), 2.88, 2.88,
                                     facecolor='#f1f4f8', edgecolor='none'))
    for indice in range(9):
        eixo.text(indice, -.59, str(indice + 1), ha='center', va='center',
                  color='#46586c', size=8)
        eixo.text(-.59, indice, str(indice + 1), ha='center', va='center',
                  color='#46586c', size=8)
    for a, b in GRAFO.edges:
        if interativo or selecionado in (a, b):
            xa, ya = posicoes[a]
            xb, yb = posicoes[b]
            eixo.plot((xa, xb), (ya, yb), color='#547e9c', linewidth=1.15,
                      alpha=.62, gid=f'aresta-{a}-{b}', zorder=2)
    for v, (x, y) in posicoes.items():
        eixo.add_patch(Circle((x, y), .235, facecolor=CORES[tabuleiro[v]],
                              edgecolor='#184d66' if v == selecionado else '#8293a3',
                              linewidth=2.4 if v == selecionado else .65,
                              gid=f'vertice-{v}', zorder=3))
        eixo.text(x, y, str(tabuleiro[v]) if tabuleiro[v] else '·',
                  ha='center', va='center', size=9, weight='bold',
                  color='#122840', gid=f'numero-{v}', zorder=4)
    return figura


def grafo_svg():
    from io import StringIO
    from matplotlib import rc_context

    saida = StringIO()
    with rc_context({'svg.fonttype': 'none'}):
        desenhar_grafo([0] * 81, selecionado=None, interativo=True).savefig(saida, format='svg')
    svg = saida.getvalue()
    return svg[svg.index('<svg'):]
