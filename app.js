/* =========================================================
   Contagem Cíclica — Cruzamento Estoque x Curva ABC
   100% client-side. Nenhum dado sai do navegador.
   ========================================================= */

// ---------- estado ----------
let estoqueRows = null;   // linhas brutas da planilha de estoque
let abcMap = null;        // Map<codigoNormalizado, {classificacao, quantidade, valor}>
let reportRows = [];      // linhas processadas (resultado final, sem filtro)
let activeClassFilter = "TODOS";
let searchTerm = "";

// ---------- utilidades ----------
function normalizeHeader(h) {
  return String(h || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().trim();
}

function normalizeCode(v) {
  if (v === null || v === undefined) return "";
  return String(v).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toUpperCase().trim().replace(/\s+/g, " ");
}

function toNumber(v) {
  if (v === null || v === undefined || v === "") return 0;
  if (typeof v === "number") return v;
  const n = parseFloat(String(v).replace(/\./g, "").replace(",", "."));
  return isNaN(n) ? 0 : n;
}

// encontra a coluna cujo header normalizado contém algum dos aliases
function findColumnKey(headers, aliases) {
  for (const alias of aliases) {
    const hit = headers.find(h => normalizeHeader(h) === alias);
    if (hit) return hit;
  }
  for (const alias of aliases) {
    const hit = headers.find(h => normalizeHeader(h).includes(alias));
    if (hit) return hit;
  }
  return null;
}

function readWorkbook(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target.result);
        const wb = XLSX.read(data, { type: "array", cellDates: false });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const json = XLSX.utils.sheet_to_json(sheet, { defval: "" });
        resolve(json);
      } catch (err) { reject(err); }
    };
    reader.onerror = () => reject(new Error("Falha ao ler o arquivo."));
    reader.readAsArrayBuffer(file);
  });
}

function showError(msg) {
  const box = document.getElementById("errorBox");
  box.textContent = msg;
  box.style.display = "block";
}
function clearError() {
  document.getElementById("errorBox").style.display = "none";
}

// ---------- dropzones ----------
function wireDropzone(zoneId, inputId, onLoaded) {
  const zone = document.getElementById(zoneId);
  const input = document.getElementById(inputId);

  input.addEventListener("change", () => {
    if (input.files && input.files[0]) handleFile(input.files[0]);
  });
  zone.addEventListener("dragover", (e) => { e.preventDefault(); zone.classList.add("dragover"); });
  zone.addEventListener("dragleave", () => zone.classList.remove("dragover"));
  zone.addEventListener("drop", (e) => {
    e.preventDefault();
    zone.classList.remove("dragover");
    if (e.dataTransfer.files && e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
  });

  function handleFile(file) {
    zone.classList.remove("dragover");
    onLoaded(file, zone);
  }
}

function setStatus(prefix, text, ok, count) {
  document.getElementById(`status-${prefix}`).textContent = text;
  document.getElementById(`status-${prefix}`).classList.toggle("ok", !!ok);
  if (count !== undefined) {
    document.getElementById(`count-${prefix}`).textContent = count;
  }
}

function maybeEnableProcess() {
  document.getElementById("btnProcess").disabled = !(estoqueRows && abcMap);
}

// ---------- carregamento dos arquivos ----------
wireDropzone("dz-estoque", "file-estoque", async (file, zone) => {
  clearError();
  setStatus("estoque", "Lendo arquivo…", false);
  try {
    const rows = await readWorkbook(file);
    if (!rows.length) throw new Error("Planilha de estoque vazia.");
    const headers = Object.keys(rows[0]);
    const colSku = findColumnKey(headers, ["sku", "codigo"]);
    const colFisico = findColumnKey(headers, ["estoque fisico"]);
    const colDisp = findColumnKey(headers, ["estoque disponivel"]);
    if (!colSku || !colFisico || !colDisp) {
      throw new Error("Não encontrei as colunas esperadas (SKU, Estoque físico, Estoque disponível) nesta planilha.");
    }
    estoqueRows = { rows, colSku, colFisico, colDisp,
      colDesc: findColumnKey(headers, ["descricao do produto", "descricao", "produto"]),
      colLoc: findColumnKey(headers, ["localizacao", "local"]) };
    zone.classList.add("loaded");
    setStatus("estoque", `${file.name}`, true, `${rows.length} linhas carregadas`);
  } catch (err) {
    estoqueRows = null;
    setStatus("estoque", "Clique ou arraste o arquivo (.xlsx, .xls, .csv)", false, "");
    showError("Estoque: " + err.message);
  }
  maybeEnableProcess();
});

wireDropzone("dz-abc", "file-abc", async (file, zone) => {
  clearError();
  setStatus("abc", "Lendo arquivo…", false);
  try {
    const rows = await readWorkbook(file);
    if (!rows.length) throw new Error("Planilha de curva ABC vazia.");
    const headers = Object.keys(rows[0]);
    const colCodigo = findColumnKey(headers, ["codigo"]);
    const colClasse = findColumnKey(headers, ["classificacao"]);
    if (!colCodigo || !colClasse) {
      throw new Error("Não encontrei as colunas esperadas (Código, Classificação) nesta planilha.");
    }
    const colQtd = findColumnKey(headers, ["quantidade"]);
    const colValor = findColumnKey(headers, ["valor"]);

    // consolida códigos duplicados: fica com a MELHOR classificação (A > B > C)
    // e soma quantidade/valor entre as duplicatas.
    const rank = { A: 1, B: 2, C: 3 };
    const map = new Map();
    for (const r of rows) {
      const code = normalizeCode(r[colCodigo]);
      if (!code) continue;
      const classe = String(r[colClasse] || "").trim().toUpperCase();
      const qtd = colQtd ? toNumber(r[colQtd]) : 0;
      const valor = colValor ? toNumber(r[colValor]) : 0;
      const prev = map.get(code);
      if (!prev) {
        map.set(code, { classificacao: classe, quantidade: qtd, valor: valor });
      } else {
        if ((rank[classe] || 9) < (rank[prev.classificacao] || 9)) prev.classificacao = classe;
        prev.quantidade += qtd;
        prev.valor += valor;
      }
    }
    abcMap = map;
    zone.classList.add("loaded");
    setStatus("abc", `${file.name}`, true, `${rows.length} linhas · ${map.size} códigos únicos`);
  } catch (err) {
    abcMap = null;
    setStatus("abc", "Clique ou arraste o arquivo (.xlsx, .xls, .csv)", false, "");
    showError("Curva ABC: " + err.message);
  }
  maybeEnableProcess();
});

// ---------- processamento ----------
document.getElementById("btnProcess").addEventListener("click", () => {
  clearError();
  try {
    reportRows = buildReport(estoqueRows, abcMap);
    activeClassFilter = "TODOS";
    searchTerm = "";
    document.getElementById("searchInput").value = "";
    renderAll();
  } catch (err) {
    showError("Erro ao processar: " + err.message);
  }
});

document.getElementById("btnReset").addEventListener("click", () => window.location.reload());

function classifySituacao(disp) {
  if (disp < 0) return "negativo";
  if (disp === 0) return "zero";
  if (disp === 1) return "um";
  return null; // fora do critério
}

function buildReport(estoque, abc) {
  if (!estoque) throw new Error("carregue a planilha de estoque.");
  const out = [];
  const rankClasse = { A: 1, B: 2, C: 3 };
  const situacaoWeight = { negativo: 1, zero: 2, um: 3 };

  for (const r of estoque.rows) {
    const skuRaw = r[estoque.colSku];
    const code = normalizeCode(skuRaw);
    const disp = toNumber(r[estoque.colDisp]);
    const fisico = toNumber(r[estoque.colFisico]);
    const situacao = classifySituacao(disp);
    if (situacao === null) continue; // não entra no critério de contagem

    const abcInfo = code ? abc.get(code) : null;
    const classificacao = abcInfo && rankClasse[abcInfo.classificacao] ? abcInfo.classificacao : "D";

    out.push({
      sku: skuRaw ? String(skuRaw) : "(sem SKU)",
      descricao: estoque.colDesc ? String(r[estoque.colDesc] || "") : "",
      localizacao: estoque.colLoc ? String(r[estoque.colLoc] || "") : "",
      disponivel: disp,
      fisico: fisico,
      situacao: situacao,
      classificacao: classificacao,
      quantidadeVendida: abcInfo ? abcInfo.quantidade : 0,
    });
  }

  out.sort((a, b) => {
    const ca = rankClasse[a.classificacao] || 4;
    const cb = rankClasse[b.classificacao] || 4;
    if (ca !== cb) return ca - cb;
    const sa = situacaoWeight[a.situacao], sb = situacaoWeight[b.situacao];
    if (sa !== sb) return sa - sb;
    return b.quantidadeVendida - a.quantidadeVendida;
  });

  return out;
}

// ---------- render ----------
const SITUACAO_LABEL = { negativo: "Estoque negativo", zero: "Sem estoque", um: "1 unidade" };
const CLASSE_LABEL = { A: "A", B: "B", C: "C", D: "N/C" };

function renderAll() {
  renderSummary();
  renderChips();
  renderTable();
  document.getElementById("summary").style.display = "grid";
  document.getElementById("toolbar").style.display = "flex";
  document.getElementById("tableWrap").style.display = "block";
}

function renderSummary() {
  const total = reportRows.length;
  const counts = { A: 0, B: 0, C: 0, D: 0 };
  reportRows.forEach(r => counts[r.classificacao]++);
  const el = document.getElementById("summary");
  el.innerHTML = `
    <div class="card total"><div class="num">${total}</div><div class="lbl">Total a contar</div></div>
    <div class="card a"><div class="num">${counts.A}</div><div class="lbl">Classe A</div></div>
    <div class="card b"><div class="num">${counts.B}</div><div class="lbl">Classe B</div></div>
    <div class="card c"><div class="num">${counts.C}</div><div class="lbl">Classe C</div></div>
    <div class="card d"><div class="num">${counts.D}</div><div class="lbl">Não classificado</div></div>
  `;
}

function renderChips() {
  const chips = ["TODOS", "A", "B", "C", "D"];
  const labels = { TODOS: "Todos", A: "Classe A", B: "Classe B", C: "Classe C", D: "Não classificado" };
  const row = document.getElementById("chipRow");
  row.innerHTML = chips.map(c =>
    `<span class="chip ${c === activeClassFilter ? "active" : ""}" data-c="${c}">${labels[c]}</span>`
  ).join("");
  row.querySelectorAll(".chip").forEach(chip => {
    chip.addEventListener("click", () => {
      activeClassFilter = chip.dataset.c;
      renderChips();
      renderTable();
    });
  });
}

function getFilteredRows() {
  let rows = reportRows;
  if (activeClassFilter !== "TODOS") rows = rows.filter(r => r.classificacao === activeClassFilter);
  if (searchTerm) {
    const t = searchTerm.toLowerCase();
    rows = rows.filter(r => r.sku.toLowerCase().includes(t) || r.descricao.toLowerCase().includes(t));
  }
  return rows;
}

function renderTable() {
  const rows = getFilteredRows();
  const tbody = document.getElementById("tbody");
  const empty = document.getElementById("emptyState");
  if (!rows.length) {
    tbody.innerHTML = "";
    empty.style.display = "block";
    return;
  }
  empty.style.display = "none";
  tbody.innerHTML = rows.map((r, i) => `
    <tr>
      <td class="rank">${i + 1}</td>
      <td><span class="badge ${r.classificacao}">${CLASSE_LABEL[r.classificacao]}</span></td>
      <td class="sku">${escapeHtml(r.sku)}</td>
      <td class="desc">${escapeHtml(r.descricao)}</td>
      <td><span class="sit ${r.situacao}">${SITUACAO_LABEL[r.situacao]}</span></td>
      <td class="num-cell">${r.disponivel}</td>
      <td class="num-cell">${r.fisico}</td>
      <td class="qty">${r.quantidadeVendida ? Math.round(r.quantidadeVendida) : "—"}</td>
      <td>${escapeHtml(r.localizacao) || "—"}</td>
    </tr>
  `).join("");
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

document.getElementById("searchInput").addEventListener("input", (e) => {
  searchTerm = e.target.value;
  renderTable();
});

// ---------- exportação ----------
document.getElementById("btnExport").addEventListener("click", () => {
  const rows = getFilteredRows();
  const data = rows.map((r, i) => ({
    "Prioridade": i + 1,
    "Classificação ABC": CLASSE_LABEL[r.classificacao],
    "SKU": r.sku,
    "Descrição": r.descricao,
    "Situação": SITUACAO_LABEL[r.situacao],
    "Estoque Disponível": r.disponivel,
    "Estoque Físico": r.fisico,
    "Quantidade Vendida (ref.)": r.quantidadeVendida,
    "Localização": r.localizacao,
  }));
  const ws = XLSX.utils.json_to_sheet(data);
  ws["!cols"] = [{ wch: 10 }, { wch: 10 }, { wch: 28 }, { wch: 45 }, { wch: 16 }, { wch: 14 }, { wch: 12 }, { wch: 18 }, { wch: 14 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Contagem");
  const today = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `contagem-ciclica_${today}.xlsx`);
});

document.getElementById("btnPrint").addEventListener("click", () => window.print());
