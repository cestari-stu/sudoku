const buscar = (id) => document.getElementById(id);
const slider = buscar("pistas");
const estado = buscar("estado");
const botoes = ["gerar", "resolver", "reiniciar"].map(buscar);
const celulas = [];
const teclas = [];
let original = null;
let atual = Array(81).fill(0);
let origens = Array(81).fill("");
let conflitos = new Set();
let selecionada = null;
let segundos = null;
let revisao = 0;
let pronto = false;
let ocupado = true;
let grafo;
let focoAnterior;
let worker;
let chamada = 0;
const pendentes = new Map();
const formatoTempo = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });

function mensagem(texto, erro = false) {
  estado.textContent = texto;
  estado.classList.toggle("erro", erro);
}

function pedir(acao, dados = null) {
  return new Promise((resolve, reject) => {
    const id = ++chamada;
    pendentes.set(id, { resolve, reject });
    worker.postMessage({ id, acao, dados });
  });
}

function coordenadas(v) {
  return `linha ${Math.floor(v / 9) + 1}, coluna ${v % 9 + 1}`;
}

function montarControles() {
  for (let v = 0; v < 81; v++) {
    const celula = document.createElement("button");
    celula.className = "celula";
    celula.addEventListener("click", () => {
      selecionada = v;
      atualizar();
    });
    buscar("tabuleiro").append(celula);
    celulas.push(celula);
  }
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 0]) {
    const tecla = document.createElement("button");
    tecla.textContent = n || "Apagar";
    if (!n) tecla.className = "apagar";
    tecla.addEventListener("click", () => editar(n));
    buscar("teclado").append(tecla);
    teclas.push(tecla);
  }
}

function montarGrafo({ svg, cores, versoes }) {
  const painel = buscar("grafo");
  const documento = new DOMParser().parseFromString(svg, "image/svg+xml");
  if (documento.documentElement.localName !== "svg") throw new Error("SVG inválido.");
  painel.replaceChildren(documento.documentElement);
  painel.dataset.versoes = versoes.join("/");
  const arestas = Array.from({ length: 81 }, () => []);
  for (const aresta of painel.querySelectorAll('[id^="aresta-"]')) {
    const [, a, b] = aresta.id.split("-");
    arestas[a].push(aresta);
    arestas[b].push(aresta);
  }
  grafo = {
    cores, arestas,
    vertices: celulas.map((_, v) => painel.querySelector(`#vertice-${v} path`)),
    numeros: celulas.map((_, v) => painel.querySelector(`#numero-${v} text`)),
  };
  for (const [v, cor] of cores.entries()) {
    const item = document.createElement("li");
    item.textContent = v || "Vazio";
    item.style.backgroundColor = cor;
    buscar("legenda").append(item);
  }
}

function atualizarGrafo() {
  if (!grafo) return;
  const foco = selecionada ?? 40;
  if (foco !== focoAnterior) {
    if (focoAnterior !== undefined) {
      for (const aresta of grafo.arestas[focoAnterior]) aresta.classList.remove("aresta-ativa");
      grafo.vertices[focoAnterior].classList.remove("vertice-ativo");
    }
    for (const aresta of grafo.arestas[foco]) aresta.classList.add("aresta-ativa");
    grafo.vertices[foco].classList.add("vertice-ativo");
    buscar("foco-grafo").textContent = `Arestas em destaque na ${coordenadas(foco)}.`;
    focoAnterior = foco;
  }
  for (const [v, valor] of atual.entries()) {
    const texto = valor ? String(valor) : "·";
    if (grafo.numeros[v].textContent !== texto) {
      grafo.numeros[v].textContent = texto;
      grafo.vertices[v].style.fill = grafo.cores[valor];
    }
  }
}

function atualizar() {
  slider.disabled = !pronto || ocupado;
  botoes[0].disabled = slider.disabled;
  botoes[1].disabled = botoes[2].disabled = slider.disabled || !original;
  const editavel = original && selecionada !== null && !original[selecionada];
  for (const tecla of teclas) tecla.disabled = !editavel || ocupado;
  for (const [v, celula] of celulas.entries()) {
    const texto = atual[v] ? String(atual[v]) : "";
    if (celula.textContent !== texto) celula.textContent = texto;
    celula.disabled = !original || ocupado;
    celula.classList.toggle("pista", origens[v] === "pista");
    celula.classList.toggle("manual", origens[v] === "manual");
    celula.classList.toggle("algoritmo", origens[v] === "algoritmo");
    celula.classList.toggle("conflito", conflitos.has(v));
    celula.setAttribute("aria-pressed", selecionada === v);
    celula.setAttribute("aria-label", [coordenadas(v), texto || "vazia",
      origens[v] === "algoritmo" ? "calculado" : origens[v],
      conflitos.has(v) ? "conflito" : ""].filter(Boolean).join(", "));
  }
  buscar("pistas-atuais").textContent = original ? original.filter(Boolean).length : "—";
  buscar("vazias").textContent = original ? atual.filter((n) => !n).length : "—";
  buscar("tempo").textContent = segundos === null ? "—" : segundos < 1
    ? `${formatoTempo.format(segundos * 1000)} ms`
    : `${formatoTempo.format(segundos)} s`;
  atualizarGrafo();
}

function reiniciar(texto) {
  revisao++;
  atual = original.slice();
  origens = original.map((n) => n ? "pista" : "");
  conflitos = new Set();
  selecionada = null;
  segundos = null;
  atualizar();
  mensagem(atual.includes(0) ? texto : "O tabuleiro já está completo com as 81 pistas.");
}

async function editar(valor) {
  if (ocupado || !original || selecionada === null || original[selecionada]) return;
  if (valor === atual[selecionada]) return;
  atual[selecionada] = valor;
  origens[selecionada] = valor ? "manual" : "";
  conflitos = new Set();
  segundos = null;
  const minhaRevisao = ++revisao;
  atualizar();
  try {
    const resultado = await pedir("validar", [atual, original]);
    if (minhaRevisao !== revisao) return;
    conflitos = new Set(resultado.conflitos);
    atualizar();
    mensagem(resultado.completo ? "Sudoku concluído corretamente!" : conflitos.size
      ? `${conflitos.size} células em conflito. Revise os números marcados.`
      : "Em jogo. Selecione uma célula e insira um número.");
  } catch {
    if (minhaRevisao === revisao) mensagem("Não foi possível validar a jogada.", true);
  }
}

async function executar(acao) {
  revisao++;
  ocupado = true;
  atualizar();
  mensagem(acao === "gerar" ? "Gerando Sudoku…" : "Buscando uma coloração a partir das pistas originais…");
  try {
    if (acao === "gerar") {
      original = await pedir("gerar", Number(slider.value));
      reiniciar("Tabuleiro gerado. Selecione uma célula para jogar.");
    } else {
      const resultado = await pedir("resolver", original);
      if (resultado.erro) {
        mensagem(resultado.erro, true);
        return;
      }
      atual = resultado.tabuleiro;
      origens = original.map((n) => n ? "pista" : "algoritmo");
      conflitos = new Set();
      segundos = resultado.segundos;
      mensagem("Sudoku resolvido pelo algoritmo. Você pode reiniciar o mesmo tabuleiro.");
    }
  } catch {
    mensagem("Não foi possível concluir a operação. Tente novamente.", true);
  } finally {
    ocupado = false;
    atualizar();
  }
}

async function iniciar() {
  montarControles();
  atualizar();
  try {
    worker = new Worker("worker.js");
    worker.onmessage = ({ data: { id, resultado, erro } }) => {
      const pedido = pendentes.get(id);
      pendentes.delete(id);
      if (erro) pedido.reject(new Error(erro));
      else pedido.resolve(resultado);
    };
    worker.onerror = () => {
      for (const pedido of pendentes.values()) pedido.reject(new Error("Falha no Web Worker."));
      pendentes.clear();
      pronto = false;
      atualizar();
      mensagem("O processamento foi interrompido. Recarregue a página.", true);
    };
    montarGrafo(await pedir("iniciar"));
    pronto = true;
    mensagem("Escolha a quantidade de pistas e clique em Gerar Sudoku.");
  } catch {
    mensagem("Falha ao carregar o Sudoku. Abra por HTTP e verifique o acesso à internet antes de recarregar.", true);
  } finally {
    ocupado = false;
    atualizar();
  }
}

slider.addEventListener("input", () => { buscar("quantidade").value = slider.value; });
botoes[0].addEventListener("click", () => executar("gerar"));
botoes[1].addEventListener("click", () => executar("resolver"));
botoes[2].addEventListener("click", () => reiniciar("Tabuleiro reiniciado. As pistas originais foram preservadas."));
document.addEventListener("keydown", (evento) => {
  if (evento.altKey || evento.ctrlKey || evento.metaKey || evento.target === slider) return;
  if (/^[1-9]$/.test(evento.key)) editar(Number(evento.key));
  if (["Backspace", "Delete"].includes(evento.key) && original && selecionada !== null) {
    evento.preventDefault();
    editar(0);
  }
});
iniciar();
