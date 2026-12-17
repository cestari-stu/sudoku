const CDN = "https://cdn.jsdelivr.net/pyodide/v0.27.7/full/";
let pyodide;

self.onmessage = async ({ data: { id, acao, dados } }) => {
  try {
    let resultado;
    if (acao === "iniciar") {
      importScripts(CDN + "pyodide.js");
      pyodide = await loadPyodide({ indexURL: CDN });
      await pyodide.loadPackage(["networkx", "matplotlib"]);
      const arquivo = await fetch("sudoku.py");
      if (!arquivo.ok) throw new Error("Não foi possível carregar sudoku.py.");
      pyodide.FS.writeFile("sudoku.py", await arquivo.text());
      resultado = pyodide.runPython(`
import json
import matplotlib
matplotlib.use("svg")
import sudoku

def executar(acao, dados):
    dados = json.loads(dados)
    if acao == "gerar":
        resposta = sudoku.gerar(dados)
    elif acao == "resolver":
        try:
            resposta = sudoku.resolver(dados)
        except ValueError as erro:
            resposta = {"erro": str(erro)}
    elif acao == "validar":
        resposta = sudoku.validar(*dados)
    return json.dumps(resposta)

json.dumps({
    "svg": sudoku.grafo_svg(),
    "cores": sudoku.CORES,
    "versoes": [sudoku.nx.__version__, matplotlib.__version__],
})
`);
    } else {
      const executar = pyodide.globals.get("executar");
      try {
        resultado = executar(acao, JSON.stringify(dados));
      } finally {
        executar.destroy();
      }
    }
    self.postMessage({ id, resultado: JSON.parse(resultado) });
  } catch (erro) {
    console.error(erro);
    self.postMessage({ id, erro: String(erro) });
  }
};
