/* =====================================================================
   EVENTOS E PAINEL · checklists por evento, pós-evento e o novo Painel
   Os modelos de checklist ficam na tabela "modelos_checklist" e o andamento
   de cada evento em "eventos_ficha" (mesmas regras de acesso das demandas).
   O nível de envolvimento vem da etiqueta do Google Agenda ([EVENTO INTERNO],
   [EXTERNO]...) e pode ser trocado na ficha de cada evento.
   Carregado depois do login, depois de app.js e demandas.js.
   ===================================================================== */
(function(){
"use strict";
const sb = window.__SB__;
if(!sb) return;

/* ---------- regras ---------- */
const ENV = {
  alto:  {n: "Alto envolvimento", c: "Alto",  cor: "#007AFF", d: "Produção nossa, do começo ao fim"},
  medio: {n: "Médio envolvimento", c: "Médio", cor: "#FF9500", d: "Ações com lojistas e da casa, com apoio forte"},
  baixo: {n: "Só apoio", c: "Apoio", cor: "#8E8E93", d: "Eventos de parceiros: divulgação, espaço e estrutura"},
  fora:  {n: "Fora da lista", c: "Fora", cor: "#AEAEB2", d: "Não aparece em Eventos nem no Painel"},
};
const ORDEM_ENV = ["alto", "medio", "baixo"];
// etiqueta do Google Agenda → envolvimento
const ENV_TAG = {
  "evento interno": "alto", "interno": "alto", "viagem prime": "alto", "producao casapark": "alto",
  "promocao": "alto", "promocional": "alto", "campanha": "alto", "institucional": "alto",
  "evento lojista": "medio", "lojista": "medio", "sessao solidaria": "medio", "endomkt": "medio", "endomarketing": "medio",
  "externo": "baixo", "evento externo": "baixo", "fornecedor": "baixo", "internacional": "baixo", "cinema": "baixo",
  "lembrete": "fora", "reuniao": "fora", "jabot": "fora", "producao jabot": "fora", "montagem": "fora", "data comemorativa": "fora",
};
// sem etiqueta (itens que só estão na planilha): pelo formato
const ENV_FMT = {"Evento": "alto", "Talk": "alto", "Viagem": "alto", "Evento lojista": "medio", "Sessão solidária": "medio", "Endomarketing": "medio",
  "Feira": "baixo", "Evento externo": "baixo", "Mercado": "baixo", "Cinema": "baixo"};
const SEM_LISTA = new Set(["Campanha", "Ação de campanha", "Feriado", "Data comercial", "Ponto facultativo"]);   // campanhas têm aba própria

const EV = {modelos: {}, ordemModelos: [], fichas: new Map(), ok: false, erro: null, pendente: false};
S.evx = {sel: null, filtro: LS.get("evx-filtro", "proximos"), env: LS.get("evx-env", "todos"), q: "", verApoio: false};
const podeEditar = () => window.PERFIL && window.PERFIL.papel !== "leitor";
const eu = () => (window.PERFIL && window.PERFIL.nome) || "";
const DMx = () => window.__DM__ && window.__DM__.ok ? window.__DM__ : null;
const dataD = s => s ? lerData(String(s).slice(0, 10)) : null;
const semAc = t => norm(t);
const meta = it => (window.AGENDA_META || {})[it.id] || {};

// compromissos da equipe que não são eventos (férias, folgas...): ficam fora, a não ser que tenham etiqueta
const NAO_EVENTO = /\bf[eé]rias\b|\bfolga|day.?off|licen[cç]a|recesso|plant[aã]o|home.?office|atestado|aus[eê]ncia|\bausente|consulta m[eé]dica/i;
function envAuto(it){
  const tg = meta(it).tag;
  if(tg && ENV_TAG[tg]) return ENV_TAG[tg];
  if(NAO_EVENTO.test(it.nome)) return "fora";
  if(/^dia d(o|a|e|os|as)\s/i.test(it.nome.trim()) || it.formato === "Data comemorativa") return "fora";   // datas comemorativas: viram post na pauta, não evento
  // só no Google e sem etiqueta: entra apenas se for talk ou viagem (o resto é compromisso, até ganhar etiqueta)
  if(/^G-/.test(it.id)) return ["Talk", "Viagem"].includes(it.formato) ? "alto" : "fora";
  if(it.formato === "Evento" && it.cat === "Agenda externa") return "baixo";
  return ENV_FMT[it.formato] || "fora";
}
const ehCampanha = it => it.formato === "Campanha" || it.formato === "Ação de campanha";
function tipoAuto(it, env){
  const n = semAc(it.nome);
  if(ehCampanha(it)) return "campanha";
  if(it.formato === "Viagem") return "viagem";
  if(/visita/.test(n)) return "visita";
  if(/corrida/.test(n) && !/talk/.test(n)) return "corrida";
  if(it.formato === "Talk" || /\btalks?\b|palestra|curso|workshop|bate.papo|masterclass|hacks/.test(n)) return "talk";
  if(/halloween|infantil|crianc|kids|papai noel|pascoa|teatro|contacao/.test(n)) return "infantil";
  if(/arrai|junina|confra|festa|jantar|happy/.test(n)) return "festa";
  if(/vitrine|praca|premia|mostra|exposi|lancamento/.test(n)) return "praca";
  if(env === "baixo") return "externo";
  return "outro";
}
const chaveDe = it => (/^G-/.test(it.id) && meta(it).chave) || it.id;

/* ---------- dados ---------- */
async function carregar(){
  const [a, b] = await Promise.all([
    sb.from("modelos_checklist").select("tipo, nome, descricao, itens, ordem").order("ordem"),
    sb.from("eventos_ficha").select("*"),
  ]);
  if(a.error || b.error){ EV.erro = (a.error || b.error).message; return; }
  EV.modelos = Object.fromEntries((a.data || []).map(m => [m.tipo, m]));
  EV.ordemModelos = (a.data || []).map(m => m.tipo);
  EV.fichas = new Map((b.data || []).map(f => [f.chave, f]));
  EV.ok = true; EV.erro = null;
}
const ocupado = () => { const ae = document.activeElement; return ae && ($("#conteudo").contains(ae) || $("#dlg-corpo").contains(ae)) && (/TEXTAREA/.test(ae.tagName) || (ae.tagName === "INPUT" && !/checkbox|radio|button/.test(ae.type))); };
function redesenhar(){
  if(!["eventos", "painel"].includes(S.aba) && !($("#dlg").open && $("#dlg").dataset.evx)) return;
  if(ocupado()){ EV.pendente = true; return; }          // não atrapalha quem está digitando
  EV.pendente = false;
  if($("#dlg").open && $("#dlg").dataset.evx){ abrirNoDialogo($("#dlg").dataset.evx); return; }
  if(!$("#dlg").open) renderLeve();
}
// redesenha sem perder a rolagem da lista nem o foco
function renderLeve(){
  const l = $(".evx-lista"), top = l ? l.scrollTop : 0;
  render();
  const l2 = $(".evx-lista"); if(l2) l2.scrollTop = top;
}
document.addEventListener("focusout", () => { if(EV.pendente) setTimeout(() => { if(!ocupado()) redesenhar(); }, 50); });
function aplicar(ev){
  const n = ev.new, o = ev.old;
  if(ev.eventType === "DELETE"){ for(const [k, f] of EV.fichas) if(f.id === o.id) EV.fichas.delete(k); }
  else EV.fichas.set(n.chave, n);
  redesenhar();
}
carregar().then(() => { if(["eventos", "painel"].includes(S.aba)) render(); });
sb.channel("eventos-equipe")
  .on("postgres_changes", {event: "*", schema: "public", table: "eventos_ficha"}, aplicar)
  .on("postgres_changes", {event: "*", schema: "public", table: "modelos_checklist"}, () => carregar().then(redesenhar))
  .subscribe();

/* ---------- montar a lista de eventos a partir do calendário ---------- */
function prazoDe(it, dias){
  if(dias > 0) return utilAnterior(somar(it.ini, -dias));     // cai no fim de semana/feriado → dia útil anterior
  if(dias < 0) return proximoUtil(somar(it.fim, -dias));      // pós-evento: conta a partir do último dia
  return it.ini;
}
// campanhas: as etapas que já existiam no sistema antigo (com o que já foi marcado) viram o checklist inicial
let _legado = {arq: null, linhas: null};
function legadoCampanha(it){
  if(typeof ARQUIVOS === "undefined" || typeof D === "undefined") return [];
  if(_legado.arq !== ARQUIVOS){ _legado = {arq: ARQUIVOS, linhas: ARQUIVOS["base_gestao.csv"] ? lerCSV(ARQUIVOS["base_gestao.csv"]) : []}; }
  let rows = _legado.linhas.filter(r => r.id_item === it.id).map(r => ({id: r.id_tarefa, area: r.area, etapa: r.etapa, fase: r.fase, regra: r.prazo_regra, prazo: r.prazo, tarefa: r.tarefa, tipo: r.tipo_tarefa, status: r.status_tarefa, resp: r.responsavel}));
  if(!rows.length){
    let mod = ((D && D.modelos) || {})[it.formato] || [];
    if(it.campanha === "Natal") mod = mod.concat((D && D.natal_extra) || []);
    rows = mod.map(([cod, area, regra, tarefa, tipo]) => ({id: it.id + "-" + cod, area, regra, tarefa: tarefa || it.nome, tipo, status: "a fazer"}));
  }
  const ovr = LS.get("status", {});
  return rows.filter(r => r.tipo !== "registro").map(r => {
    const st = String(ovr[r.id] || r.status || "a fazer").toLowerCase();
    const pz = (r.regra && prazoPorRegra(r.regra, it.ini, it.fim)) || lerData(r.prazo || "");
    return st === "cancelada" ? null : {id: r.id, texto: r.tarefa, fase: r.area || r.etapa || r.fase || "Etapas", dias: 0, data: pz ? chaveD(pz) : null, feito: st === "concluída", resp: r.resp || ""};
  }).filter(Boolean);
}
function montarEvento(it){
  const chave = chaveDe(it), f = EV.fichas.get(chave) || null;
  const auto = envAuto(it);
  const env = ehCampanha(it) ? "alto" : ((f && f.envolvimento) || auto);
  const tAuto = tipoAuto(it, env);
  const tipo = (f && f.tipo && EV.modelos[f.tipo]) ? f.tipo : (EV.modelos[tAuto] ? tAuto : "outro");
  let base = f ? (f.checklist || []) : null;
  if(!base && ehCampanha(it) && tipo === "campanha"){ const l = legadoCampanha(it); if(l.length) base = l; }
  if(!base) base = (EV.modelos[tipo] || {}).itens || [];
  const itens = base.map(x => {
    const prazo = (x.data && dataD(x.data)) || prazoDe(it, +x.dias || 0);   // data escolhida à mão vale mais que a regra
    return {...x, feito: !!x.feito, prazo, atrasado: !x.feito && prazo < HOJE, d: dif(HOJE, prazo)};
  }).sort((a, b) => a.prazo - b.prazo || 0);
  const feitos = itens.filter(x => x.feito).length;
  const prog = {f: feitos, n: itens.length, pct: itens.length ? Math.round(100 * feitos / itens.length) : 0, atras: itens.filter(x => x.atrasado).length};
  const prox = itens.find(x => !x.feito);
  return {it, chave, f, env, envAuto: auto, tipo, tipoAuto: tAuto, base, itens, prog, prox, resp: (f && f.responsavel) || it.resp || ""};
}
function todosEventos(){
  if(!M) return [];
  return M.itens.filter(it => !SEM_LISTA.has(it.formato) && !FMT_CICLO.has(it.formato) && it.cat !== "Feriado" && it.statusData !== "cancelada")
    .map(montarEvento).filter(e => e.env !== "fora");
}
function campanhasAtivas(){
  if(!M) return [];
  return M.itens.filter(i => ehCampanha(i) && i.statusData !== "cancelada" && i.fim >= somar(HOJE, -14) && i.ini <= somar(HOJE, 100)).map(montarEvento);
}
const acharEv = id => { const it = M.porId[id]; return it ? montarEvento(it) : null; };

/* ---------- gravar ---------- */
async function garantirFicha(e){
  if(e.f) return e.f;
  if(!podeEditar()){ notificar("Seu perfil é de leitura."); return null; }
  const linha = {chave: e.chave, nome: e.it.nome.slice(0, 200), data: chaveD(e.it.ini), data_fim: chaveD(e.it.fim), tipo: e.tipo,
    checklist: (e.base || []).map(x => ({...x, feito: !!x.feito})), pos_evento: {}};
  let r = await sb.from("eventos_ficha").insert(linha).select().single();
  if(r.error && r.error.code === "23505") r = await sb.from("eventos_ficha").select("*").eq("chave", e.chave).single();   // alguém criou ao mesmo tempo
  if(r.error){ notificar("Não foi possível salvar: " + r.error.message); return null; }
  EV.fichas.set(r.data.chave, r.data); e.f = r.data;
  return r.data;
}
async function gravar(f, campos, rpc){
  const antes = EV.fichas.get(f.chave);
  const local = {...f, ...campos};
  if(rpc && rpc.pos) local.pos_evento = {...(f.pos_evento || {}), ...rpc.pos};
  if(rpc && rpc.item) local.checklist = (f.checklist || []).map(x => x.id === rpc.item ? {...x, ...rpc.campos} : x);
  EV.fichas.set(f.chave, local);
  let r;
  if(rpc && rpc.pos) r = await sb.rpc("ficha_pos", {p_id: f.id, p_campos: rpc.pos}).single();
  else if(rpc && rpc.item) r = await sb.rpc("ficha_item", {p_id: f.id, p_item: rpc.item, p_campos: rpc.campos}).single();
  else r = await sb.from("eventos_ficha").update(campos).eq("id", f.id).select().single();
  if(r.error){ EV.fichas.set(f.chave, antes); notificar("Não foi possível salvar: " + r.error.message); redesenhar(); return null; }
  if(r.data && r.data.chave) EV.fichas.set(r.data.chave, r.data);
  return r.data;
}
async function marcarItem(id, itemId, feito){
  const e = acharEv(id); if(!e) return;
  const f = await garantirFicha(e); if(!f) return;
  await gravar(f, {}, {item: itemId, campos: {feito, feito_em: feito ? new Date().toISOString() : null, feito_por: feito ? eu() : null}});
  renderLeve();
}
// aviso no rodapé; aparece também por cima da ficha aberta no diálogo (camada de popover)
function notificar(msg, desfazer){
  const dlg = $("#dlg"); let box = $("#toasts"), pop = null;
  if(dlg && dlg.open && typeof HTMLElement.prototype.showPopover === "function"){
    pop = document.createElement("div"); pop.popover = "manual"; pop.className = "evx-pop"; dlg.appendChild(pop); pop.showPopover(); box = pop;   // dentro do diálogo: fora dele a página fica inerte
  }
  if(!box) return;
  const el = document.createElement("div"); el.className = "toast"; el.setAttribute("role", "status");
  el.innerHTML = `${icone("i-check", "p")}<span>${esc(msg)}</span>${desfazer ? `<button class="evx-desfazer">Desfazer</button>` : ""}`;
  if(desfazer){ el.style.pointerEvents = "auto"; el.querySelector("button").onclick = () => { desfazer(); el.remove(); if(pop) pop.remove(); }; }
  box.appendChild(el);
  setTimeout(() => { el.classList.add("sai"); setTimeout(() => { el.remove(); if(pop) pop.remove(); }, 300); }, desfazer ? 6000 : 2600);
}
const toastDesfazer = notificar;

/* ---------- peças visuais ---------- */
const envPill = env => `<span class="evx-env" style="--c:${ENV[env].cor}">${esc(ENV[env].c)}</span>`;
const nomeModelo = t => (EV.modelos[t] || {}).nome || "Outro";
function quandoCurto(d){
  const n = dif(HOJE, d);
  if(n === 0) return "hoje"; if(n === 1) return "amanhã"; if(n === -1) return "ontem";
  if(n < 0) return `${-n} dias atrás`;
  return `em ${n} dias`;
}
function linhaPrazo(x, itId){
  if(x.feito) return `<span class="peq sec">${x.feito_por ? "feito por " + esc(x.feito_por.split(" ")[0]) : "feito"}${x.feito_em ? " · " + fData(new Date(x.feito_em)) : ""}</span>`;
  const cls = x.atrasado ? "atraso" : x.d <= 3 ? "atencao" : "sec";
  const txt = `${fSem(x.prazo)} · ${x.atrasado ? "atrasado " + plural(-x.d, "dia") : quandoCurto(x.prazo)}`;
  if(!itId || !podeEditar()) return `<span class="peq tab ${cls}">${txt}</span>`;
  return `<button type="button" class="evx-data peq tab ${cls}" data-evx-data="${esc(x.id)}" data-evx-it="${esc(itId)}" data-v="${chaveD(x.prazo)}" title="Mudar a data">${txt}${x.dataManual ? ` <span class="evx-data-m" title="data escolhida à mão">●</span>` : ""}</button>`;
}
function selResp(valor, attrs, cls = "evx-resp"){
  const nomes = [...new Set([...(M.equipe || []), ...(valor ? [valor] : [])])];
  return `<select class="${cls} ${valor ? "" : "vazio"}" ${attrs} ${podeEditar() ? "" : "disabled"} aria-label="Responsável" title="${valor ? esc(valor) : "Atribuir a alguém"}"><option value="">${valor ? "Ninguém" : "Atribuir"}</option>${nomes.map(n => `<option ${n === valor ? "selected" : ""}>${esc(n)}</option>`).join("")}</select>`;
}
const anelP = (p, cor) => anel(p.pct, cor || (p.atras ? "#FF3B30" : p.pct === 100 ? "#34C759" : "#007AFF"));

/* =====================================================================
   ABA EVENTOS
   ===================================================================== */
function filtrar(lista){
  const f = S.evx;
  let l = lista;
  if(f.filtro === "proximos") l = l.filter(e => e.it.fim >= HOJE);
  else if(f.filtro === "realizados") l = l.filter(e => e.it.fim < HOJE && e.it.fim >= somar(HOJE, -400)).reverse();
  if(f.env !== "todos") l = l.filter(e => e.env === f.env);
  if(f.q.trim()){ const q = semAc(f.q); l = l.filter(e => semAc(e.it.nome).includes(q) || semAc(nomeModelo(e.tipo)).includes(q)); }
  return l;
}
function posPreenchido(f){ const p = (f && f.pos_evento) || {}; return !!(p.licoes || p.contratempos || p.presentes || p.inscritos || (p.fornecedores || []).length || (p.links || []).length); }
function itemLista(e){
  const sel = e.it.id === S.evx.sel;
  const passado = e.it.fim < HOJE;
  let sub;
  if(passado) sub = posPreenchido(e.f) ? `<span class="ok">pós-evento registrado</span>` : (e.env !== "baixo" ? `<span class="atencao">falta o pós-evento</span>` : "realizado");
  else if(e.prog.atras) sub = `<span class="atraso">${plural(e.prog.atras, "item atrasado", "itens atrasados")}</span>`;
  else if(e.prox) sub = `próximo: ${esc(e.prox.texto)}`;
  else sub = e.prog.n ? `<span class="ok">checklist completo</span>` : "sem checklist";
  return `<li><button class="evx-li" data-evx="${esc(e.it.id)}" aria-current="${sel}">
    <span class="data-bloco">${fData(e.it.ini)}<small>${SEM_C[e.it.ini.getDay()]} · ${e.it.ini.getFullYear()}</small></span>
    <span class="evx-li-t"><b>${esc(e.it.nome)}</b><small>${esc(nomeModelo(e.tipo))}${e.it.statusData === "a confirmar" ? " · data a confirmar" : ""}</small><small class="evx-sub">${sub}</small></span>
    <span class="evx-li-p">${e.prog.n ? `<span class="evx-mini" role="img" aria-label="${e.prog.pct}% concluído"><i style="width:${e.prog.pct}%;background:${e.prog.atras ? "#FF3B30" : e.prog.pct === 100 ? "#34C759" : "var(--madeira)"}"></i></span><span class="tab peq sec">${e.prog.f}/${e.prog.n}</span>` : ""}</span>
  </button></li>`;
}
function vEventosNovo(){
  if(EV.erro) return `<section class="cartao"><h2>Não foi possível carregar os eventos</h2><p class="sec">${esc(EV.erro)}</p></section>`;
  if(!EV.ok) return `<section class="cartao"><p class="vazio">Carregando os checklists…</p></section>`;
  const todos = todosEventos();
  const lista = filtrar(todos);
  if(!S.evx.sel || !lista.some(e => e.it.id === S.evx.sel)){
    const p = S.evx.filtro === "realizados" ? lista[0] : (lista.find(e => e.env === "alto") || lista[0]);
    S.evx.sel = p ? p.it.id : null;
  }
  const sel = S.evx.sel ? acharEv(S.evx.sel) : null;
  const grupos = ORDEM_ENV.map(env => {
    const l = lista.filter(e => e.env === env); if(!l.length) return "";
    const fechado = env === "baixo" && S.evx.env !== "baixo" && !S.evx.verApoio && !l.some(e => e.it.id === S.evx.sel);
    return `<div class="evx-grupo"><div class="evx-grupo-cab"><span class="evx-ponto" style="background:${ENV[env].cor}"></span><b>${ENV[env].n}</b><span class="sec peq">${l.length}</span>
        ${fechado ? `<button class="btn texto peq" data-evx-apoio style="margin-left:auto">Mostrar</button>` : ""}</div>
      ${fechado ? `<p class="peq sec evx-grupo-d">${esc(ENV[env].d)}.</p>` : `<ul class="evx-ul">${l.map(itemLista).join("")}</ul>`}</div>`;
  }).join("");
  const n = {alto: todos.filter(e => e.env === "alto" && e.it.fim >= HOJE).length};
  return `<div class="vista"><div class="filtros">
      <div class="segmentado" role="group" aria-label="Período">${[["proximos", "Próximos"], ["realizados", "Realizados"], ["todos", "Todos"]].map(([v, t]) => `<button data-evx-filtro="${v}" aria-pressed="${S.evx.filtro === v}">${t}</button>`).join("")}</div>
      <div class="segmentado" role="group" aria-label="Envolvimento">${[["todos", "Todos"], ...ORDEM_ENV.map(k => [k, ENV[k].c])].map(([v, t]) => `<button data-evx-env="${v}" aria-pressed="${S.evx.env === v}">${t}</button>`).join("")}</div>
      <input type="search" id="evx-q" placeholder="Buscar evento" value="${esc(S.evx.q)}" aria-label="Buscar evento" style="min-width:200px">
    </div>
    <div class="grade evx-grade">
      <section class="cartao c5 evx-col" aria-label="Lista de eventos">
        <div class="cab" style="margin-bottom:8px"><h2>${plural(lista.length, "evento")}</h2><span class="peq sec">${S.evx.filtro === "proximos" ? n.alto + " com alto envolvimento" : ""}</span></div>
        <div class="evx-lista">${grupos || `<p class="vazio">Nenhum evento com esses filtros.</p>`}</div>
      </section>
      <section class="cartao c7 evx-ficha-c" id="evx-ficha" aria-live="polite">${sel ? fichaEvento(sel) : `<p class="vazio">Escolha um evento na lista.</p>`}</section>
    </div></div>`;
}

/* ---------- ficha do evento ---------- */
const FRACAS = new Set(["casapark","evento","eventos","talk","talks","prime","edicao","casa","para","sobre","tema","definir","com","dia","noite","mensal","semestre","especial"]);
const palavrasNome = n => semAc(n).replace(/\b(19|20)\d\d\b/g, " ").replace(/[^a-z ]/g, " ").split(/\s+/).filter(w => w.length >= 4 && !FRACAS.has(w));
function ultimaVez(e){
  const w = palavrasNome(e.it.nome), base = w.join(" ");
  let melhor = null, nota = 0;
  for(const f of EV.fichas.values()){
    if(f.chave === e.chave || !posPreenchido(f) || !f.data || dataD(f.data) >= e.it.ini) continue;
    const wf = palavrasNome(f.nome);
    let s = 0;
    if(base && wf.join(" ") === base) s = 3;
    else if(w.some(x => wf.includes(x)) && f.tipo === e.tipo) s = 2;
    if(s > nota || (s === nota && s && f.data > melhor.data)){ melhor = f; nota = s; }
  }
  return nota >= 2 ? melhor : null;
}
const estrelas = n => `<span class="evx-estrelas" aria-label="nota ${n} de 5">${[1,2,3,4,5].map(k => `<i class="${k <= n ? "on" : ""}">★</i>`).join("")}</span>`;
function blocoUltimaVez(e){
  const f = ultimaVez(e); if(!f) return "";
  const p = f.pos_evento || {};
  const forn = (p.fornecedores || []).filter(x => x.nome);
  return `<details class="evx-ultima" open><summary><span class="rotulo">Da última vez</span><b>${esc(f.nome)}</b><span class="peq sec">${fDataA(dataD(f.data))}</span></summary>
    <div class="evx-ultima-c">
      ${p.licoes ? `<div><span class="rotulo">Lições</span><p>${esc(p.licoes)}</p></div>` : ""}
      ${p.contratempos ? `<div><span class="rotulo">Contratempos</span><p>${esc(p.contratempos)}</p></div>` : ""}
      ${p.inscritos || p.presentes ? `<div><span class="rotulo">Público</span><p class="tab">${p.inscritos ? plural(+p.inscritos, "inscrito") : ""}${p.inscritos && p.presentes ? " · " : ""}${p.presentes ? plural(+p.presentes, "presente") : ""}${p.inscritos && p.presentes ? ` (${Math.round(100 * p.presentes / p.inscritos)}%)` : ""}</p></div>` : ""}
      ${forn.length ? `<div><span class="rotulo">Fornecedores</span><ul class="evx-forn-l">${forn.map(x => `<li><span>${esc(x.nome)}${x.servico ? ` <small class="sec">· ${esc(x.servico)}</small>` : ""}</span>${x.nota ? estrelas(+x.nota) : ""}</li>`).join("")}</ul></div>` : ""}
    </div></details>`;
}
function fichaEvento(e, noDialogo){
  const it = e.it, ed = podeEditar();
  const dItem = dif(HOJE, it.ini);
  const qd = dItem > 0 ? (dItem === 1 ? "amanhã" : "faltam " + plural(dItem, "dia")) : (HOJE <= it.fim ? "acontecendo agora" : "realizado");
  const passou = it.fim < HOJE;
  const fases = [...new Set(e.itens.map(x => x.fase))];
  // as fases na ordem do modelo (a primeira vez que cada uma aparece no checklist)
  const ordemF = [...new Set((e.base || []).map(x => x.fase))];
  fases.sort((a, b) => ordemF.indexOf(a) - ordemF.indexOf(b));
  const corpoCk = fases.map(fase => {
    const l = e.itens.filter(x => x.fase === fase);
    const pf = {f: l.filter(x => x.feito).length, n: l.length};
    const atr = l.some(x => x.atrasado);
    const ini = l[0].prazo, fim = l[l.length - 1].prazo;
    const ultimoDias = (e.f ? e.f.checklist : (EV.modelos[e.tipo] || {}).itens || []).filter(x => x.fase === fase).map(x => +x.dias).pop() ?? 0;
    return `<div class="evx-fase ${pf.f === pf.n ? "completa" : ""}">
      <div class="evx-fase-cab"><h3>${esc(fase)}</h3><span class="peq sec tab">${+ini === +fim ? fSem(ini) : fData(ini) + " a " + fData(fim)}</span>
        <span class="evx-fase-n tab peq ${atr ? "atraso" : pf.f === pf.n ? "ok" : "sec"}">${pf.f}/${pf.n}</span></div>
      <ul class="evx-ck">${l.map(x => `<li class="${x.feito ? "feito" : ""} ${x.atrasado ? "atrasado" : ""}">
          <label class="alvo"><input type="checkbox" class="marcar" data-evx-ck="${esc(x.id)}" data-evx-it="${esc(it.id)}" ${x.feito ? "checked" : ""} ${ed ? "" : "disabled"} aria-label="Concluir: ${esc(x.texto)}"></label>
          <div class="evx-ck-t"><span class="t-nome" ${ed ? `data-evx-ed="${esc(x.id)}" data-evx-it="${esc(it.id)}" title="Clique para editar"` : ""}>${esc(x.texto)}</span>${linhaPrazo(x, it.id)}</div>
          <div class="evx-ck-d">${selResp(x.resp || "", `data-evx-resp-item="${esc(x.id)}" data-evx-it="${esc(it.id)}"`)}${ed ? `<button class="evx-x evx-ed" data-evx-ed="${esc(x.id)}" data-evx-it="${esc(it.id)}" aria-label="Editar item: ${esc(x.texto)}" title="Editar texto">${icone("i-lapis")}</button><button class="evx-x" data-evx-del="${esc(x.id)}" data-evx-it="${esc(it.id)}" aria-label="Remover item: ${esc(x.texto)}" title="Remover item">${icone("i-x")}</button>` : ""}</div>
        </li>`).join("")}</ul>
      ${ed ? `<form class="evx-add" data-evx-add="${esc(fase)}" data-evx-it="${esc(it.id)}" data-evx-dias="${ultimoDias}"><span class="evx-add-ico" aria-hidden="true">+</span><input name="t" placeholder="Adicionar item em ${esc(fase)}" aria-label="Novo item em ${esc(fase)}" autocomplete="off" maxlength="160"><input type="date" name="d" aria-label="Data do novo item (opcional)" title="Data (opcional)"><button class="btn peq" type="submit">Adicionar</button></form>` : ""}
    </div>`;
  }).join("");
  let leitura;
  if(passou) leitura = posPreenchido(e.f) ? "Pós-evento registrado. Ele aparece em “Da última vez” na próxima edição." : "O evento já aconteceu: registre o pós-evento abaixo para a próxima edição começar com as lições desta.";
  else if(e.prog.atras) leitura = `${plural(e.prog.atras, "item está atrasado", "itens estão atrasados")}. ${e.f ? "" : "Este checklist ainda não foi usado: se o que passou já foi feito, marque tudo de uma vez."}${ed ? ` <button class="btn peq evx-em-dia" data-evx-em-dia="${esc(it.id)}">Marcar ${e.prog.atras === 1 ? "o atrasado" : "os " + e.prog.atras + " atrasados"} como feito${e.prog.atras === 1 ? "" : "s"}</button>` : ""}`;
  else if(e.prox) leitura = `Em dia. Próximo: “${esc(e.prox.texto)}”, ${quando(e.prox.prazo)}.`;
  else leitura = e.prog.n ? "Checklist completo." : "Este modelo ainda não tem itens. Adicione os itens abaixo, fase por fase.";
  if(it.statusData === "a confirmar" && dItem > 0) leitura += " A data ainda está a confirmar: os prazos acompanham a data do Google Agenda.";
  const tipos = EV.ordemModelos.length ? EV.ordemModelos : Object.keys(EV.modelos);
  const dm = DMx(); const lig = dm ? dm.lista.filter(d => d.item_calendario === it.id && d.situacao === "ativa") : [];
  return `<div class="evx-topo">
      <div><span class="rotulo">${esc(nomeModelo(e.tipo))} · ${esc(recNome(it))}</span>
        <h2 class="evx-h">${esc(it.nome)}</h2>
        <p class="sec" style="margin:4px 0 0">${fPeriodo(it.ini, it.fim)}${it.hora ? " · " + esc(it.hora) : ""} · <b class="${passou ? "" : dItem <= 7 ? "atencao" : ""}">${qd}</b></p></div>
      <div class="evx-topo-d">${pillData(it)}${noDialogo && !ehCampanha(it) ? `<button class="btn texto peq" data-evx-ir="${esc(it.id)}">Abrir em Eventos ${icone("i-dir", "p")}</button>` : ""}</div>
    </div>
    <div class="evx-resumo">
      <div class="evx-anel">${anelP(e.prog)}<span><b class="tab">${e.prog.f} de ${e.prog.n}</b><small class="sec">itens feitos</small></span></div>
      ${ehCampanha(it) ? "" : `<label><span class="rotulo">Envolvimento</span><select data-evx-campo="envolvimento" data-evx-it="${esc(it.id)}" ${ed ? "" : "disabled"}>
        <option value="">Auto · ${esc(ENV[e.envAuto].c)}</option>${["alto", "medio", "baixo", "fora"].map(k => `<option value="${k}" ${e.f && e.f.envolvimento === k ? "selected" : ""}>${esc(ENV[k].n)}</option>`).join("")}</select></label>`}
      <label><span class="rotulo">Modelo</span><select data-evx-campo="tipo" data-evx-it="${esc(it.id)}" ${ed ? "" : "disabled"}>${tipos.map(t => `<option value="${esc(t)}" ${t === e.tipo ? "selected" : ""}>${esc(nomeModelo(t))}</option>`).join("")}</select></label>
      <label><span class="rotulo">Responsável</span>${selResp(e.resp, `data-evx-campo="responsavel" data-evx-it="${esc(it.id)}"`, "evx-resp-g")}</label>
    </div>
    ${alerta(leitura)}
    ${blocoUltimaVez(e)}
    ${passou ? blocoPos(e, true) : ""}
    <div class="evx-ck-cab"><h3>${ehCampanha(it) ? "Etapas da campanha" : "Checklist"}</h3><span class="peq sec">Prazos contados a partir ${ehCampanha(it) ? "do início da campanha" : "da data do evento"}; fins de semana e feriados passam para o dia útil anterior.</span></div>
    ${corpoCk || `<p class="vazio">Sem itens.</p>`}
    ${!passou ? blocoPos(e, false) : ""}
    ${dm ? `<div class="evx-dem"><div class="cab" style="margin-bottom:8px"><h3>Demandas ligadas</h3>${ed ? `<button class="btn peq" data-dm-do-item="${esc(it.id)}">${icone("i-mais", "p")}Nova demanda</button>` : ""}</div>
      ${lig.length ? lig.map(d => `<button class="evx-dem-l" data-dm="${d.id}"><span>${esc(d.titulo)}</span><small class="sec">${d.prazo ? fData(dataD(d.prazo)) : "sem prazo"} · ${esc({a_fazer: "a fazer", fazendo: "fazendo", em_aprovacao: "em aprovação", feito: "feito"}[d.etapa] || d.etapa)}</small>${avatar(d.responsavel)}</button>`).join("") : `<p class="peq sec" style="margin:0">Peças, posts e comunicação do evento aparecem aqui quando a demanda é ligada a ele.</p>`}</div>` : ""}`;
}
function blocoPos(e, destaque){
  const p = (e.f && e.f.pos_evento) || {}, ed = podeEditar(), id = esc(e.it.id), dis = ed ? "" : "disabled";
  const forn = p.fornecedores || [], links = p.links || [];
  const notaSel = (k, v) => `<span class="evx-nota" role="radiogroup" aria-label="Nota">${[1,2,3,4,5].map(n => `<button type="button" class="${n <= v ? "on" : ""}" data-evx-nota="${k}" data-v="${n}" data-evx-it="${id}" ${dis} aria-label="${n} de 5">★</button>`).join("")}</span>`;
  return `<section class="evx-pos ${destaque ? "destaque" : ""}" data-evx-pos="${id}">
    <div class="evx-pos-cab"><h3>${ehCampanha(e.it) ? "Pós-campanha" : "Pós-evento"}</h3><span class="peq sec evx-salvo" aria-live="polite"></span></div>
    ${destaque ? "" : `<p class="peq sec" style="margin:-4px 0 12px">Preencha depois do evento. O que ficar registrado aqui aparece na próxima edição.</p>`}
    <div class="evx-pos-g">
      <label><span class="rotulo">Inscritos</span><input type="number" min="0" inputmode="numeric" data-evx-pos-campo="inscritos" value="${esc(p.inscritos ?? "")}" ${dis}></label>
      <label><span class="rotulo">Presentes</span><input type="number" min="0" inputmode="numeric" data-evx-pos-campo="presentes" value="${esc(p.presentes ?? "")}" ${dis}></label>
      <label class="larga"><span class="rotulo">Lições para a próxima vez</span><textarea rows="3" data-evx-pos-campo="licoes" placeholder="O que funcionou e o que mudar" ${dis}>${esc(p.licoes || "")}</textarea></label>
      <label class="larga"><span class="rotulo">Contratempos</span><textarea rows="2" data-evx-pos-campo="contratempos" placeholder="O que deu errado ou quase deu" ${dis}>${esc(p.contratempos || "")}</textarea></label>
    </div>
    <div class="evx-sub-cab"><span class="rotulo">Fornecedores</span>${ed ? `<button type="button" class="btn texto peq" data-evx-forn-add="${id}">+ Fornecedor</button>` : ""}</div>
    <div class="evx-linhas" data-evx-lista="fornecedores">${forn.map((x, k) => `<div class="evx-linha" data-k="${k}"><input data-f="nome" placeholder="Fornecedor" value="${esc(x.nome || "")}" ${dis}><input data-f="servico" placeholder="Serviço" value="${esc(x.servico || "")}" ${dis}>${notaSel(k, +x.nota || 0)}${ed ? `<button type="button" class="evx-x" data-evx-lin-del="fornecedores" data-k="${k}" data-evx-it="${id}" aria-label="Remover">×</button>` : ""}</div>`).join("") || `<p class="peq sec" style="margin:0">Nenhum fornecedor registrado.</p>`}</div>
    <div class="evx-sub-cab"><span class="rotulo">Fotos e links</span>${ed ? `<button type="button" class="btn texto peq" data-evx-link-add="${id}">+ Link</button>` : ""}</div>
    <div class="evx-linhas" data-evx-lista="links">${links.map((x, k) => `<div class="evx-linha l2" data-k="${k}"><input data-f="titulo" placeholder="Ex.: fotos do Cesar" value="${esc(x.titulo || "")}" ${dis}><input data-f="url" type="url" placeholder="https://" value="${esc(x.url || "")}" ${dis}>${x.url && /^https:\/\//.test(x.url) ? `<a class="btn texto peq" href="${esc(x.url)}" target="_blank" rel="noopener">Abrir</a>` : "<span></span>"}${ed ? `<button type="button" class="evx-x" data-evx-lin-del="links" data-k="${k}" data-evx-it="${id}" aria-label="Remover">×</button>` : ""}</div>`).join("") || `<p class="peq sec" style="margin:0">Nenhum link.</p>`}</div>
  </section>`;
}

/* ---------- ficha dentro do diálogo (Calendário, Painel, busca) ---------- */
function abrirNoDialogo(id){
  const e = acharEv(id); if(!e) return;
  const d = $("#dlg");
  $("#dlg-corpo").innerHTML = `<div class="evx-dlg">${fichaEvento(e, true)}</div>`;
  d.dataset.evx = id; d.dataset.aberto = id; d.dataset.tarefa = ""; delete d.dataset.semana;
  if(!d.open) d.showModal();
}
$("#dlg").addEventListener("close", () => { delete $("#dlg").dataset.evx; delete $("#dlg").dataset.semana; if(EV.pendente || ["eventos", "painel"].includes(S.aba)) renderLeve(); });
const abrirItemAntes = abrirItem;
abrirItem = function(id){
  const it = M && M.porId[id];
  if(it && EV.ok && ehCampanha(it) && EV.modelos.campanha){ abrirNoDialogo(id); return; }
  if(it && EV.ok && !SEM_LISTA.has(it.formato) && !FMT_CICLO.has(it.formato) && it.cat !== "Feriado"){
    const e = montarEvento(it);
    if(e.env !== "fora" || (e.f && e.f.envolvimento === "fora")){   // tirado da lista à mão: abre a ficha para poder voltar
      if(S.aba === "eventos"){ S.evx.sel = id; renderLeve(); return; }
      abrirNoDialogo(id); return;
    }
  }
  delete $("#dlg").dataset.evx;
  abrirItemAntes(id);
};
// outra tela vai ocupar o diálogo (ficha de demanda): a ficha do evento deixa de ser redesenhada nele
document.addEventListener("click", ev => { if(ev.target.closest && ev.target.closest("[data-dm],[data-dm-do-item],[data-dm-nova],[data-kt],[data-k-dia]")){ delete $("#dlg").dataset.evx; delete $("#dlg").dataset.semana; } }, true);

/* =====================================================================
   PAINEL · próximos eventos, o que vence nesta semana, campanhas
   ===================================================================== */
function doPessoa(resp){ return S.pessoa === "todos" || (S.pessoa === "sem" ? !resp : resp === S.pessoa); }
// tudo o que está pendente até uma data: itens de checklist (eventos e campanhas), demandas e itens do checklist das demandas
function pendencias(evs, ate){
  const l = [], semInicio = [];
  for(const e of evs){
    if(e.it.fim < somar(HOJE, -14)) continue;
    if(e.env === "baixo" && !e.f) continue;          // só apoio: entra quando alguém começa a usar o checklist
    const abertos = e.itens.filter(x => !x.feito && x.prazo <= ate);
    if(!e.f){ const velhos = abertos.filter(x => x.prazo < HOJE); if(velhos.length && doPessoa(e.resp)) semInicio.push({e, n: velhos.length}); }
    abertos.forEach(x => { if(!e.f && x.prazo < HOJE) return; if(doPessoa(x.resp || e.resp)) l.push({k: "ck", e, x, prazo: x.prazo, resp: x.resp || e.resp}); });
  }
  const dm = DMx();
  if(dm) dm.lista.filter(d => d.situacao === "ativa" && d.etapa !== "feito").forEach(d => {
    if(d.prazo && dataD(d.prazo) <= ate && doPessoa(d.responsavel)) l.push({k: "dm", d, prazo: dataD(d.prazo), resp: d.responsavel});
    const fLig = d.item_calendario && M.porId[d.item_calendario] ? EV.fichas.get(chaveDe(M.porId[d.item_calendario])) : null;
    const idsFicha = new Set(((fLig && fLig.checklist) || []).map(c => c.id));
    (d.checklist || []).forEach(x => { if(idsFicha.has(x.id)) return;   // a mesma tarefa já está na ficha do evento: aparece uma vez só
      if(!x.feito && x.prazo && dataD(x.prazo) <= ate && doPessoa(x.resp || d.responsavel)) l.push({k: "dmck", d, x, prazo: dataD(x.prazo), resp: x.resp || d.responsavel}); });
  });
  l.sort((a, b) => a.prazo - b.prazo);
  return {l, semInicio};
}
const venceSemana = evs => pendencias(evs, somar(HOJE, 7));
// carga por semana (atrasados contam na semana atual) e os eventos/campanhas que começam em cada uma
function cargaSemanas(evs, n){
  const s0 = inicioSemana(HOJE);
  const sem = [...Array(n)].map((_, k) => ({k, a: somar(s0, 7 * k), b: somar(s0, 7 * k + 6), ev: 0, dm: 0, itens: [], marcos: []}));
  pendencias(evs, somar(s0, 7 * n - 1)).l.forEach(v => {
    const k = v.prazo < s0 ? 0 : Math.floor(dif(s0, v.prazo) / 7); if(k < 0 || k >= n) return;
    if(v.k === "ck") sem[k].ev++; else sem[k].dm++; sem[k].itens.push(v);
  });
  evs.filter(e => e.env !== "baixo" || ehCampanha(e.it)).forEach(e => { const k = Math.floor(dif(s0, e.it.ini) / 7); if(k >= 0 && k < n && !sem[k].marcos.includes(e)) sem[k].marcos.push(e); });
  const tot = sem.map(x => x.ev + x.dm), media = tot.reduce((a, b) => a + b, 0) / n;
  const corte = Math.max(6, Math.round(media * 1.5));
  sem.forEach(x => { x.tot = x.ev + x.dm; x.pesada = x.tot >= corte; });
  return sem;
}
async function marcarItemDemanda(id, itemId, feito){
  const dm = DMx(); const d = dm && dm.lista.find(x => x.id === id); if(!d) return;
  if(!podeEditar()){ notificar("Seu perfil é de leitura."); return; }
  const antes = d.checklist || [];
  d.checklist = antes.map(x => x.id === itemId ? {...x, feito} : x);
  const r = await sb.from("demandas").update({checklist: d.checklist}).eq("id", id).select().single();
  if(r.error){ d.checklist = antes; notificar("Não foi possível salvar: " + r.error.message); }
  else { Object.assign(d, r.data); if(feito) notificar("Feito ✓"); }
  redesenharAqui();
}
function linhaVence(v){
  const atras = v.prazo < HOJE;
  if(v.k === "dmck"){
    const d = v.d, x = v.x;
    return `<li class="pnl-v"><label class="alvo"><input type="checkbox" class="marcar" data-dmck="${d.id}" data-dmck-item="${esc(x.id)}" ${podeEditar() ? "" : "disabled"} aria-label="Concluir: ${esc(x.t)}"></label>
      <button class="pnl-v-t" data-dm="${d.id}"><b>${esc(x.t)}</b><small>Demanda: ${esc(d.titulo)}${atras ? ` · <span class="atraso">atrasado ${plural(-dif(HOJE, v.prazo), "dia")}</span>` : ""}</small></button>${avatar(v.resp)}</li>`;
  }
  if(v.k === "dm"){
    const d = v.d, et = {a_fazer: "a fazer", fazendo: "fazendo", em_aprovacao: "em aprovação"}[d.etapa] || d.etapa;
    return `<li class="pnl-v"><span class="pnl-tag" title="Demanda">${icone("i-kanban", "p")}</span>
      <button class="pnl-v-t" data-dm="${d.id}"><b>${esc(d.titulo)}</b><small>Demanda · ${esc(et)}${atras ? ` · <span class="atraso">atrasada ${plural(-dif(HOJE, v.prazo), "dia")}</span>` : ""}</small></button>${avatar(v.resp)}</li>`;
  }
  return `<li class="pnl-v"><label class="alvo"><input type="checkbox" class="marcar" data-evx-ck="${esc(v.x.id)}" data-evx-it="${esc(v.e.it.id)}" ${podeEditar() ? "" : "disabled"} aria-label="Concluir: ${esc(v.x.texto)}"></label>
    <button class="pnl-v-t" data-evx-abrir="${esc(v.e.it.id)}"><b>${esc(v.x.texto)}</b><small>${esc(v.e.it.nome)}${atras ? ` · <span class="atraso">atrasado ${plural(-dif(HOJE, v.prazo), "dia")}</span>` : ""}</small></button>${avatar(v.resp)}</li>`;
}
function grupoDia(d){
  const n = dif(HOJE, d);
  if(n < 0) return "Atrasado"; if(n === 0) return "Hoje"; if(n === 1) return "Amanhã";
  return SEMANA[d.getDay()][0].toUpperCase() + SEMANA[d.getDay()].slice(1) + ", " + fData(d);
}
function cartaoEvento(e){
  const d = dif(HOJE, e.it.ini), agora = d <= 0;
  return `<button class="pnl-ev" data-evx-abrir="${esc(e.it.id)}" style="--c:${ENV[e.env].cor}">
    <span class="pnl-ev-d"><b>${e.it.ini.getDate()}</b><small>${MES_C[e.it.ini.getMonth()]}</small></span>
    <span class="pnl-ev-t"><span class="pnl-ev-l1"><b>${esc(e.it.nome)}</b></span>
      <small class="sec">${esc(nomeModelo(e.tipo))} · ${agora ? "acontecendo" : d === 1 ? "amanhã" : "em " + d + " dias"}${e.it.statusData === "a confirmar" ? " · data a confirmar" : ""}</small>
      <small class="pnl-ev-p">${e.prog.atras ? `<span class="atraso">${plural(e.prog.atras, "item atrasado", "itens atrasados")}${e.f ? "" : " · checklist não iniciado"}</span>` : e.prox ? `Próximo: ${esc(e.prox.texto)} · ${fData(e.prox.prazo)}` : `<span class="ok">checklist completo</span>`}</small></span>
    <span class="pnl-ev-a">${anelP(e.prog)}</span></button>`;
}
const COR_EV = "#007AFF", COR_DM = "#AF52DE", COR_PESADA = "#FF9500";
const nomeCurto = n => { const t = String(n).replace(/\s*[–-]\s*Casapark Prime$/i, "").replace(/^Casapark\s+/i, ""); return t.length > 16 ? t.slice(0, 15).trim() + "…" : t; };
function blocoCarga(sem){
  const W = 1000, H = 250, pb = 58, pt = 26, esq = 34, n = sem.length, bw = (W - esq) / n;
  const mx = Math.max(6, ...sem.map(x => x.tot)), passo = mx > 40 ? 10 : mx > 16 ? 5 : 2, topo = Math.ceil(mx / passo) * passo;
  const y = v => H - pb - (v / topo) * (H - pb - pt);
  const grades = [...Array(Math.floor(topo / passo) + 1)].map((_, i) => i * passo).map(v => `<line class="grade-l" x1="${esq}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text class="eixo" x="${esq - 8}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join("");
  const barras = sem.map((x, k) => {
    const cx = esq + k * bw, w = bw * .56, x0 = cx + (bw - w) / 2;
    const segs = [[x.ev, COR_EV], [x.dm, COR_DM]].filter(q => q[0]); let base = 0;
    const r = segs.map(([v, cor], j) => { const y1 = y(base + v), h = y(base) - y1; base += v; return `<rect class="${EV.animouCarga ? "" : "cresce"}" style="animation-delay:${k * 40}ms" x="${x0}" y="${y1}" width="${w}" height="${Math.max(h - 1.5, 1)}" rx="${j === segs.length - 1 ? 6 : 1.5}" fill="${cor}"/>`; }).join("");
    const rot = k === 0 ? "esta semana" : fData(x.a);
    const marco = x.marcos.length ? nomeCurto(x.marcos[0].it.nome) + (x.marcos.length > 1 ? " +" + (x.marcos.length - 1) : "") : "";
    return `<g class="pnl-sem" data-semana="${k}" role="button" tabindex="0" aria-label="Semana de ${fData(x.a)}: ${plural(x.tot, "entrega")}${x.pesada ? ", semana pesada" : ""}">
      <rect class="pnl-sem-alvo" x="${cx + 2}" y="${pt - 22}" width="${bw - 4}" height="${H - pt + 20}" rx="10"/>
      ${r}${x.tot ? `<text class="pnl-sem-n ${x.pesada ? "pesada" : ""}" x="${x0 + w / 2}" y="${y(x.tot) - 8}" text-anchor="middle">${x.tot}${x.pesada ? " ▲" : ""}</text>` : ""}
      <text class="eixo ${k === 0 ? "forte" : ""}" x="${x0 + w / 2}" y="${H - pb + 20}" text-anchor="middle">${rot}</text>
      ${marco ? `<text class="pnl-sem-m" x="${x0 + w / 2}" y="${H - pb + 38}" text-anchor="middle">${esc(marco)}</text>` : ""}</g>`;
  }).join("");
  const pesadas = sem.filter(x => x.pesada), pior = [...sem].sort((a, b) => b.tot - a.tot)[0];
  let leitura;
  if(!pior || !pior.tot) leitura = "Nenhuma entrega com data nas próximas semanas.";
  else if(pesadas.length){
    const p = pesadas.sort((a, b) => b.tot - a.tot)[0];
    const prox = sem.find(x => x.k > p.k && x.marcos.length) || sem.find(x => x.k >= p.k && x.marcos.length);
    leitura = `<b>Semana pesada: ${p.k === 0 ? "esta semana" : "a de " + fData(p.a)}</b>, com ${plural(p.tot, "entrega")}${p.marcos.length ? ` (começa ${esc(p.marcos[0].it.nome)})` : prox ? ` antes de ${esc(prox.marcos[0].it.nome)} (${fData(prox.marcos[0].it.ini)})` : ""}. Vale adiantar o que der nas semanas anteriores.${pesadas.length > 1 ? ` Outras semanas acima do normal: ${pesadas.slice(1).map(x => fData(x.a)).join(", ")}.` : ""}`;
  } else leitura = `Carga equilibrada. A semana mais cheia é ${pior.k === 0 ? "esta" : "a de " + fData(pior.a)}, com ${plural(pior.tot, "entrega")}.`;
  setTimeout(() => { EV.animouCarga = true; }, 50);   // a animação das barras só na primeira vez
  return `<section class="cartao c12 pnl-c pnl-carga"><div class="cab"><h2>Carga das próximas semanas</h2><div class="legenda-g"><span><i style="background:${COR_EV}"></i>Checklists de eventos e campanhas</span><span><i style="background:${COR_DM}"></i>Demandas</span><span class="peq sec">Clique numa semana para ver tudo</span></div></div>
    <svg class="svg-g" viewBox="0 0 ${W} ${H}" role="img" aria-label="Entregas por semana">${grades}${barras}</svg>${alerta(leitura)}</section>`;
}
function abrirSemana(k){
  const evs = [...todosEventos(), ...campanhasAtivas()], sem = cargaSemanas(evs, 8), x = sem[+k]; if(!x) return;
  const grupos = {}; x.itens.forEach(v => { const g = grupoDia(v.prazo); (grupos[g] ||= []).push(v); });
  const d = $("#dlg"); delete d.dataset.evx; d.dataset.semana = k; d.dataset.aberto = ""; d.dataset.tarefa = "";
  $("#dlg-corpo").innerHTML = `<div class="evx-dlg"><span class="rotulo">${+k === 0 ? "Esta semana (com o que está atrasado)" : "Semana"}</span>
    <h2 class="evx-h" style="padding-right:40px">${fData(x.a)} a ${fData(x.b)} · ${plural(x.tot, "entrega")}${x.pesada ? ` <span class="pill atencao">semana pesada</span>` : ""}</h2>
    ${x.marcos.length ? `<div class="pnl-apoio" style="border:0;margin-top:12px;padding:0"><span class="rotulo">Começam nesta semana</span><div>${x.marcos.map(e => `<button class="pnl-chip" data-evx-abrir="${esc(e.it.id)}">${esc(e.it.nome)} <small class="tab">${fData(e.it.ini)}</small></button>`).join("")}</div></div>` : ""}
    <div style="margin-top:20px">${Object.entries(grupos).map(([g, l]) => `<div class="pnl-dia ${g === "Atrasado" ? "atr" : g === "Hoje" ? "hj" : ""}"><span class="rotulo">${esc(g)}</span><ul>${l.map(linhaVence).join("")}</ul></div>`).join("") || `<p class="vazio">Nada com data nesta semana.</p>`}</div></div>`;
  if(!d.open) d.showModal();
}
function vPainelNovo(){
  if(!EV.ok) return `<div class="vista"><section class="cartao"><p class="vazio">${EV.erro ? "Não foi possível carregar os eventos: " + esc(EV.erro) : "Carregando…"}</p></section></div>`;
  const evs = todosEventos();
  const lim45 = somar(HOJE, 45);
  const prox = evs.filter(e => e.it.fim >= HOJE && e.it.ini <= lim45);
  const principais = prox.filter(e => e.env !== "baixo"), apoio = prox.filter(e => e.env === "baixo");
  const camps = campanhasAtivas();
  const {l: vence, semInicio} = venceSemana([...evs, ...camps]);
  const sem = cargaSemanas([...evs, ...camps], 8);
  const pesada = sem.filter(x => x.pesada && x.k > 0).sort((a, b) => b.tot - a.tot)[0];
  const atrasados = vence.filter(v => v.prazo < HOJE).length;
  const hr = new Date().getHours(); const saud = hr < 12 ? "Bom dia" : hr < 18 ? "Boa tarde" : "Boa noite";
  const nome = S.pessoa !== "todos" && S.pessoa !== "sem" ? S.pessoa.split(" ")[0] : (eu() || "").split(" ")[0];
  const pessoas = [...new Set([...(M.equipe || []), ...evs.map(e => e.resp).filter(Boolean)])];
  const p1 = principais[0];
  const resumo = [
    vence.length ? `<b>${plural(vence.length, "coisa vence", "coisas vencem")}</b> até ${fSem(somar(HOJE, 7))}${atrasados ? `, ${atrasados} já ${atrasados === 1 ? "atrasada" : "atrasadas"}` : ""}` : "<b>Nada vence nos próximos 7 dias</b>",
    p1 ? `próximo evento: <b>${esc(p1.it.nome)}</b> ${dif(HOJE, p1.it.ini) <= 0 ? "acontecendo agora" : quando(p1.it.ini)}` : "",
    pesada ? `semana pesada a partir de <b>${fData(pesada.a)}</b> (${plural(pesada.tot, "entrega")})` : "",
  ].filter(Boolean).join(" · ") + ".";
  const hero = `<section class="hero pnl-hero"><div><span class="hero-eyebrow"><span class="logo-cp" role="img" aria-label="Casapark"></span>Marketing</span><h2>${saud}${nome ? ", " + esc(nome) : ""}.</h2><p>${resumo}</p>
      <div class="linha">${podeEditar() ? `<button class="btn" data-dm-nova>${icone("i-mais", "p")}Nova demanda</button>` : ""}<button class="btn vidro" data-aba="eventos">${icone("i-evento", "p")}Eventos</button><button class="btn vidro" data-k-abrir>${icone("i-busca", "p")}Buscar</button></div></div>
    <div class="hero-lado"><label>Ver como <select id="pessoa"><option value="todos">Toda a equipe</option><option value="sem" ${S.pessoa === "sem" ? "selected" : ""}>Sem responsável</option>${pessoas.map(p => `<option ${S.pessoa === p ? "selected" : ""}>${esc(p)}</option>`).join("")}</select></label>
      <div class="hero-data"><b>${HOJE.getDate()}</b><span>${MESES[HOJE.getMonth()]}<br>${SEMANA[HOJE.getDay()]}</span></div></div></section>`;

  // 1 · próximos eventos
  const blocoEv = `<section class="cartao c7 pnl-c"><div class="cab"><h2>Próximos eventos</h2><span class="peq sec">até ${fData(lim45)} · ${plural(principais.length, "evento")}</span></div>
    ${principais.length ? `<div class="pnl-evs">${principais.slice(0, 8).map(cartaoEvento).join("")}</div>${principais.length > 8 ? `<button class="btn texto" data-aba="eventos">Ver os outros ${principais.length - 8} em Eventos ${icone("i-dir", "p")}</button>` : ""}` : `<p class="vazio">Nenhum evento de alto ou médio envolvimento nos próximos 45 dias.</p>`}
    ${apoio.length ? `<div class="pnl-apoio"><span class="rotulo">Só apoio no período</span><div>${apoio.slice(0, 10).map(e => `<button class="pnl-chip" data-evx-abrir="${esc(e.it.id)}">${esc(e.it.nome)} <small class="tab">${fData(e.it.ini)}</small></button>`).join("")}${apoio.length > 10 ? `<span class="peq sec">+${apoio.length - 10}</span>` : ""}</div></div>` : ""}
  </section>`;

  // 2 · vence esta semana
  const grupos = {}; vence.forEach(v => { const g = grupoDia(v.prazo); (grupos[g] ||= []).push(v); });
  const nMax = 18; let mostrados = 0;
  const listaV = Object.entries(grupos).map(([g, l]) => { if(mostrados >= nMax) return ""; const corte = l.slice(0, nMax - mostrados); mostrados += corte.length;
    return `<div class="pnl-dia ${g === "Atrasado" ? "atr" : g === "Hoje" ? "hj" : ""}"><span class="rotulo">${esc(g)}</span><ul>${corte.map(linhaVence).join("")}</ul></div>`; }).join("");
  const blocoV = `<section class="cartao c5 pnl-c"><div class="cab"><h2>Vence esta semana</h2><span class="peq sec">${S.pessoa === "todos" ? "toda a equipe" : S.pessoa === "sem" ? "sem responsável" : esc(S.pessoa)}</span></div>
    ${listaV || `<p class="vazio">Nada vence nos próximos 7 dias${S.pessoa !== "todos" ? " para este filtro" : ""}.</p>`}
    ${vence.length > nMax ? `<p class="peq sec">e mais ${vence.length - nMax}. Veja cada evento em Eventos e as demandas em Demandas.</p>` : ""}
    ${semInicio.length ? `<div class="pnl-aviso">${icone("i-info", "p")}<span>${semInicio.length === 1 ? "Ainda sem nada marcado no checklist" : semInicio.length + " eventos e campanhas ainda sem nada marcado no checklist"}: ${semInicio.slice(0, 3).map(s => `<button class="link-item" data-evx-abrir="${esc(s.e.it.id)}">${esc(s.e.it.nome)}</button> (${s.n} itens com prazo passado)`).join(", ")}${semInicio.length > 3 ? "…" : ""}. Marque o que já foi feito para os prazos ficarem certos.</span></div>` : ""}
  </section>`;

  // 3 · campanhas em andamento: etapas com check direto no card
  const campsV = camps.filter(c => c.it.fim >= HOJE).sort((a, b) => a.it.ini - b.it.ini);
  const dm = DMx();
  const blocoC = `<section class="cartao c7 pnl-c"><div class="cab"><h2>Campanhas em andamento</h2><button class="btn texto" data-aba="campanhas">Todas as campanhas ${icone("i-dir", "p")}</button></div>
    ${campsV.length ? `<div class="pnl-camps">${campsV.map(c => {
      const noAr = HOJE >= c.it.ini;
      const fases = [...new Set(c.itens.map(x => x.fase))];
      const abertas = dm ? dm.lista.filter(d => d.item_calendario === c.it.id && d.situacao === "ativa" && d.etapa !== "feito").length : 0;
      const prox = c.itens.filter(x => !x.feito).slice(0, 2);
      return `<div class="pnl-camp ${c.prog.atras ? "atr" : ""}">
        <button class="pnl-camp-cab" data-evx-abrir="${esc(c.it.id)}"><span class="rotulo">${noAr ? `<span class="ok">● no ar</span> até ${fData(c.it.fim)}` : `começa ${quando(c.it.ini)}`}</span><b>${esc(c.it.nome)}</b></button>
        <span class="etapas" style="grid-template-columns:repeat(${fases.length},minmax(0,1fr))" role="img" aria-label="${c.prog.f} de ${c.prog.n} etapas">${fases.map(fs => { const l = c.itens.filter(x => x.fase === fs); const ok = l.every(x => x.feito), atr = l.some(x => x.atrasado); return `<span class="${ok ? "feita" : atr ? "atrasada" : ""}" title="${esc(fs)}"></span>`; }).join("")}</span>
        ${prox.length ? `<ul class="pnl-camp-l">${prox.map(x => `<li><label class="alvo"><input type="checkbox" class="marcar" data-evx-ck="${esc(x.id)}" data-evx-it="${esc(c.it.id)}" ${podeEditar() ? "" : "disabled"} aria-label="Concluir: ${esc(x.texto)}"></label><span><b>${esc(x.texto)}</b><small class="${x.atrasado ? "atraso" : "sec"}">${x.atrasado ? "atrasado desde " + fData(x.prazo) : "até " + fSem(x.prazo)}</small></span></li>`).join("")}</ul>` : `<p class="peq ok" style="margin:4px 0 0">Todas as etapas concluídas.</p>`}
        <small class="sec">${abertas ? plural(abertas, "demanda aberta", "demandas abertas") : "nenhuma demanda aberta"}</small></div>`; }).join("")}</div>` : `<p class="vazio">Nenhuma campanha no ar ou começando nos próximos 100 dias.</p>`}
  </section>`;

  return `<div class="grade vista">${hero}${blocoCarga(sem)}${blocoEv}${blocoV}${blocoC}${blocoPrime()}</div>`;
}

/* ---------- abas: Eventos e Painel novos; "Hoje" entra no Painel ---------- */
VISTAS.eventos = vEventosNovo;
VISTAS.painel = vPainelNovo;
{
  const a = ABAS.find(x => x.id === "eventos"); if(a) a.sub = "Checklist de cada evento, do planejamento ao pós-evento. O envolvimento vem das etiquetas do Google Agenda.";
  const p = ABAS.find(x => x.id === "painel"); if(p) p.sub = "Próximos eventos, o que vence nesta semana e campanhas em andamento.";
  const ig = ABAS.findIndex(x => x.id === "geral"); if(ig >= 0) ABAS.splice(ig, 1);
  if(S.aba === "geral") S.aba = "painel";
  $("#nav").innerHTML = navHTML();
  if(["eventos", "painel"].includes(S.aba)) render();
}

/* ---------- interação ---------- */
document.addEventListener("click", async ev => {
  const b = ev.target.closest("[data-evx],[data-evx-em-dia],[data-evx-data],[data-dmck-abrir],[data-semana],[data-evx-filtro],[data-evx-env],[data-evx-apoio],[data-evx-abrir],[data-evx-ir],[data-evx-del],[data-evx-ed],[data-evx-nota],[data-evx-forn-add],[data-evx-link-add],[data-evx-lin-del]");
  if(!b) return;
  const ds = b.dataset;
  if(ds.evx){ S.evx.sel = ds.evx; renderLeve(); if(matchMedia("(max-width: 900px)").matches) $("#evx-ficha")?.scrollIntoView({behavior: "smooth", block: "start"}); }
  else if(ds.evxFiltro){ S.evx.filtro = ds.evxFiltro; S.evx.sel = null; LS.set("evx-filtro", ds.evxFiltro); render(); }
  else if(ds.evxEnv){ S.evx.env = ds.evxEnv; S.evx.sel = null; LS.set("evx-env", ds.evxEnv); render(); }
  else if(ds.evxData){
    const inp = document.createElement("input"); inp.type = "date"; inp.value = ds.v; inp.className = "evx-data-in";
    inp.dataset.evxDataIn = ds.evxData; inp.dataset.evxIt = ds.evxIt; inp.setAttribute("aria-label", "Nova data do item");
    b.replaceWith(inp); inp.focus(); try { inp.showPicker(); } catch(e){}
    inp.addEventListener("blur", () => setTimeout(() => { if(inp.isConnected && !inp.dataset.salvo) redesenharAqui(); }, 150));
  }
  else if(ds.semana){ abrirSemana(ds.semana); }
  else if(ds.dmckAbrir){ const dm = DMx(); if(dm){ const bt = document.createElement("button"); bt.dataset.dm = ds.dmckAbrir; bt.hidden = true; document.body.appendChild(bt); bt.click(); bt.remove(); } }
  else if(ds.evxEmDia){
    const e = acharEv(ds.evxEmDia); if(!e) return; const f = await garantirFicha(e); if(!f) return;
    const antes = f.checklist || [], agora = new Date().toISOString(); let n = 0;
    const depois = antes.map(x => (!x.feito && ((x.data && dataD(x.data)) || prazoDe(e.it, +x.dias || 0)) < HOJE) ? (n++, {...x, feito: true, feito_em: agora, feito_por: eu()}) : x);
    await gravar(f, {checklist: depois}); redesenharAqui();
    notificar(plural(n, "item marcado", "itens marcados") + " como feito", async () => { const g = EV.fichas.get(f.chave); await gravar(g, {checklist: antes}); redesenharAqui(); });
  }
  else if(ds.evxApoio !== undefined){ S.evx.verApoio = true; renderLeve(); }
  else if(ds.evxAbrir){ abrirNoDialogo(ds.evxAbrir); }
  else if(ds.evxIr){ $("#dlg").close(); S.evx.sel = ds.evxIr; const it = M.porId[ds.evxIr]; if(it && it.fim < HOJE) S.evx.filtro = "realizados"; else S.evx.filtro = "proximos"; S.evx.env = "todos"; irPara("eventos"); }
  else if(ds.evxEd){
    const li = b.closest("li"); const nome = li && li.querySelector(".t-nome"); if(!nome || li.querySelector(".evx-ed-in")) return;
    const inp = document.createElement("input"); inp.className = "evx-ed-in"; inp.value = nome.textContent; inp.maxLength = 160;
    inp.dataset.evxEdIn = ds.evxEd; inp.dataset.evxIt = ds.evxIt; inp.dataset.orig = nome.textContent; inp.setAttribute("aria-label", "Texto do item (Enter salva, Esc cancela)");
    nome.replaceWith(inp); li.classList.add("editando"); inp.focus(); inp.select();
  }
  else if(ds.evxDel){
    const e = acharEv(ds.evxIt); if(!e) return; const f = await garantirFicha(e); if(!f) return;
    const antes = f.checklist || []; const sai = antes.find(x => x.id === ds.evxDel);
    await gravar(f, {checklist: antes.filter(x => x.id !== ds.evxDel)}); redesenharAqui();
    if(sai) toastDesfazer("Item removido: " + sai.texto, async () => { const g = EV.fichas.get(f.chave); await gravar(g, {checklist: [...(g.checklist || []), sai]}); redesenharAqui(); });
  }
  else if(ds.evxNota !== undefined){ ev.preventDefault(); salvarLinhas(b.closest("[data-evx-pos]"), "fornecedores", +ds.evxNota, +ds.v); }
  else if(ds.evxFornAdd || ds.evxLinkAdd){
    const campo = ds.evxFornAdd ? "fornecedores" : "links";
    const e = acharEv(ds.evxFornAdd || ds.evxLinkAdd); if(!e) return; const f = await garantirFicha(e); if(!f) return;
    const atual = lerLinhas(b.closest("[data-evx-pos]"), campo);
    await gravar(f, {}, {pos: {[campo]: [...atual, campo === "fornecedores" ? {nome: "", servico: "", nota: 0} : {titulo: "", url: ""}]}});
    redesenharAqui();
    setTimeout(() => { const l = $$(`[data-evx-lista="${campo}"] .evx-linha input`); const u = l[l.length - 2] || l[l.length - 1]; if(u) u.focus(); }, 30);
  }
  else if(ds.evxLinDel){
    const pos = b.closest("[data-evx-pos]"); const e = acharEv(pos.dataset.evxPos); if(!e || !e.f) return;
    const l = lerLinhas(pos, ds.evxLinDel); l.splice(+ds.k, 1);
    await gravar(e.f, {}, {pos: {[ds.evxLinDel]: l}}); redesenharAqui();
  }
});
const redesenharAqui = () => {
  const d = $("#dlg");
  if(d.open && d.dataset.evx) abrirNoDialogo(d.dataset.evx);
  else if(d.open && d.dataset.semana !== undefined){ abrirSemana(d.dataset.semana); renderLeve(); }
  else renderLeve();
};
document.addEventListener("change", async ev => {
  const t = ev.target;
  if(t.matches("[data-evx-ck]")){
    const li = t.closest("li"); if(li) li.classList.toggle("feito", t.checked);
    await marcarItem(t.dataset.evxIt, t.dataset.evxCk, t.checked);
    redesenharAqui();
    if(t.checked) notificar("Feito ✓");
  }
  else if(t.matches("[data-evx-data-in]")){
    if(!t.value) return;
    t.dataset.salvo = "1";
    const e = acharEv(t.dataset.evxIt); if(!e) return; const f = await garantirFicha(e); if(!f) return;
    await gravar(f, {}, {item: t.dataset.evxDataIn, campos: {data: t.value, dataManual: true}}); redesenharAqui();
    notificar("Data alterada para " + fSem(lerData(t.value)));
  }
  else if(t.matches("[data-dmck]")){ marcarItemDemanda(t.dataset.dmck, t.dataset.dmckItem, t.checked); }
  else if(t.matches("[data-evx-resp-item]")){
    const e = acharEv(t.dataset.evxIt); if(!e) return; const f = await garantirFicha(e); if(!f) return;
    await gravar(f, {}, {item: t.dataset.evxRespItem, campos: {resp: t.value || null}}); redesenharAqui();
  }
  else if(t.matches("[data-evx-campo]")){
    const e = acharEv(t.dataset.evxIt); if(!e) return;
    const campo = t.dataset.evxCampo, v = t.value || null;
    if(campo === "tipo"){
      if(e.prog.f && !confirm(`Trocar o modelo para “${nomeModelo(v)}”? O checklist atual (${e.prog.f} de ${e.prog.n} feitos) será substituído pelo do novo modelo.`)){ t.value = e.tipo; return; }
      const f = await garantirFicha(e); if(!f) return;
      await gravar(f, {tipo: v, checklist: ((EV.modelos[v] || {}).itens || []).map(x => ({...x, feito: false}))});
      notificar("Modelo trocado: " + nomeModelo(v));
    } else {
      const f = await garantirFicha(e); if(!f) return;
      await gravar(f, {[campo]: v});
      if(campo === "envolvimento") notificar(v === "fora" ? "Evento tirado da lista. Para voltar, abra pelo Calendário." : "Envolvimento: " + (v ? ENV[v].n : "automático"));
    }
    redesenharAqui();
  }
});
// digitação: busca e pós-evento (salva sozinho)
let tBusca = null; const tPos = {};
document.addEventListener("input", ev => {
  const t = ev.target;
  if(t.id === "evx-q"){ clearTimeout(tBusca); tBusca = setTimeout(() => { S.evx.q = t.value; const p = t.selectionStart; render(); const el = $("#evx-q"); if(el){ el.focus(); el.setSelectionRange(p, p); } }, 180); return; }
  const pos = t.closest && t.closest("[data-evx-pos]"); if(!pos) return;
  if(t.matches("[data-evx-pos-campo]")){
    const campo = t.dataset.evxPosCampo; avisoSalvo(pos, "Salvando…");
    clearTimeout(tPos[campo]); tPos[campo] = setTimeout(() => salvarPos(pos, {[campo]: t.type === "number" ? (t.value === "" ? null : Math.max(0, +t.value)) : t.value.slice(0, 4000)}), 700);
  } else if(t.closest("[data-evx-lista]")){
    const campo = t.closest("[data-evx-lista]").dataset.evxLista; avisoSalvo(pos, "Salvando…");
    clearTimeout(tPos[campo]); tPos[campo] = setTimeout(() => salvarPos(pos, {[campo]: lerLinhas(pos, campo)}), 700);
  }
});
function avisoSalvo(pos, txt){ const s = pos.querySelector(".evx-salvo"); if(s) s.textContent = txt; }
async function salvarPos(pos, campos){
  const e = acharEv(pos.dataset.evxPos); if(!e) return;
  const f = await garantirFicha(e); if(!f) return;
  const r = await gravar(f, {}, {pos: campos});
  const vivo = document.querySelector(`[data-evx-pos="${CSS.escape(pos.dataset.evxPos)}"]`);
  if(vivo) avisoSalvo(vivo, r ? "Salvo" : "Não salvou");
}
function lerLinhas(pos, campo){
  return $$(`[data-evx-lista="${campo}"] .evx-linha`, pos).map(l => {
    const o = {}; $$("input", l).forEach(i => { o[i.dataset.f] = i.value.slice(0, 300); });
    if(campo === "fornecedores") o.nota = $$(".evx-nota button.on", l).length;
    return o;
  });
}
async function salvarLinhas(pos, campo, k, nota){
  const l = lerLinhas(pos, campo); if(!l[k]) return;
  l[k].nota = l[k].nota === nota ? 0 : nota;     // clicar na mesma estrela apaga a nota
  const e = acharEv(pos.dataset.evxPos); if(!e) return; const f = await garantirFicha(e); if(!f) return;
  await gravar(f, {}, {pos: {[campo]: l}}); redesenharAqui();
}
document.addEventListener("submit", async ev => {
  const fm = ev.target; if(!fm.matches("[data-evx-add]")) return; ev.preventDefault();
  const txt = (fm.t.value || "").trim(); if(!txt) return;
  const e = acharEv(fm.dataset.evxIt); if(!e) return; const f = await garantirFicha(e); if(!f) return;
  const novo = {id: "n" + Date.now().toString(36), texto: txt.slice(0, 160), fase: fm.dataset.evxAdd, dias: +fm.dataset.evxDias || 0, feito: false, ...(fm.d && fm.d.value ? {data: fm.d.value, dataManual: true} : {})};
  await gravar(f, {checklist: [...(f.checklist || []), novo]});
  const fase = fm.dataset.evxAdd; redesenharAqui();
  setTimeout(() => { const n = $$("[data-evx-add]").find(x => x.dataset.evxAdd === fase); if(n) n.t.focus(); }, 30);
});

async function salvarTextoItem(inp){
  if(inp.dataset.feito) return; inp.dataset.feito = "1";
  const txt = inp.value.trim();
  if(!txt || txt === inp.dataset.orig){ redesenharAqui(); return; }
  const e = acharEv(inp.dataset.evxIt); if(!e) return; const f = await garantirFicha(e); if(!f) return;
  const orig = inp.dataset.orig, id = inp.dataset.evxEdIn;
  await gravar(f, {}, {item: id, campos: {texto: txt}}); redesenharAqui();
  notificar("Item atualizado", async () => { const g = EV.fichas.get(f.chave); await gravar(g, {}, {item: id, campos: {texto: orig}}); redesenharAqui(); });
}
document.addEventListener("keydown", ev => {
  const t = ev.target; if(!t.matches || !t.matches("[data-evx-ed-in]")) return;
  if(ev.key === "Enter"){ ev.preventDefault(); salvarTextoItem(t); }
  else if(ev.key === "Escape"){ ev.preventDefault(); ev.stopPropagation(); t.dataset.feito = "1"; redesenharAqui(); }
});
document.addEventListener("focusout", ev => { const t = ev.target; if(t.matches && t.matches("[data-evx-ed-in]")) salvarTextoItem(t); });
document.addEventListener("keydown", ev => { const g = ev.target.closest && ev.target.closest("[data-semana]"); if(g && (ev.key === "Enter" || ev.key === " ")){ ev.preventDefault(); abrirSemana(g.dataset.semana); } });

/* ---------- Painel: Casapark Prime (premiações vigentes e quanto falta para fechar) ---------- */
function blocoPrime(){
  const P = M.itens.filter(i => i.cat === "Casapark Prime" && i.statusData !== "cancelada");
  const pontuacao = P.filter(i => (i.formato === "Ciclo" || i.formato === "Premiação") && i.fim >= HOJE).sort((a, b) => a.ini - b.ini);
  const vigentes = pontuacao.filter(i => i.ini <= HOJE), proximas = pontuacao.filter(i => i.ini > HOJE).slice(0, 2);
  const apur = P.filter(i => i.formato === "Apuração" && i.ini >= HOJE).sort((a, b) => a.ini - b.ini)[0];
  const viagem = P.filter(i => i.formato === "Viagem" && i.fim >= HOJE).sort((a, b) => a.ini - b.ini)[0];
  const C = typeof CICLO_PRIME !== "undefined" ? CICLO_PRIME : null;
  const barra = i => { const tot = Math.max(1, dif(i.ini, i.fim)), foi = Math.min(tot, Math.max(0, dif(i.ini, HOJE))), falta = dif(HOJE, i.fim);
    return `<div class="pr-item"><div class="pr-l1"><b>${esc(i.nome)}</b><span class="pr-falta ${falta <= 15 ? "atencao" : ""}">${falta === 0 ? "fecha hoje" : falta === 1 ? "fecha amanhã" : "faltam <b>" + falta + "</b> dias"}</span></div>
      <div class="barra ${falta <= 15 ? "alerta-b" : ""}" role="img" aria-label="${Math.round(100 * foi / tot)}% do período"><i style="width:${Math.round(100 * foi / tot)}%"></i></div>
      <small class="sec">${fDataA(i.ini)} a ${fDataA(i.fim)}${i.formato === "Premiação" && C ? " · ganha " + esc(C.casaDecorada.criterio) : ""}</small></div>`; };
  const prox = i => `<li><span>${esc(i.nome)}</span><small class="sec">começa ${quando(i.ini)}</small></li>`;
  return `<section class="cartao c5 pnl-c pnl-prime"><div class="cab"><h2>Casapark Prime</h2><button class="btn texto" data-aba="prime">Abrir ${icone("i-dir", "p")}</button></div>
    ${vigentes.length ? vigentes.map(barra).join("") : `<p class="vazio" style="padding-top:0">Nenhuma pontuação aberta hoje.</p>`}
    ${C ? `<div class="pr-crit">${C.viagens.map(v => `<span><b>${esc(v.nome.replace("Viagem ", ""))}</b> ${esc(v.pontos)} pts + ${C.lojas} lojas</span>`).join("")}</div>` : ""}
    <ul class="pr-lista">
      ${apur ? `<li><span>${esc(apur.nome)}</span><small class="sec">${quando(apur.ini)}</small></li>` : ""}
      ${proximas.map(prox).join("")}
      ${viagem ? `<li><button class="link-item" data-evx-abrir="${esc(viagem.id)}">${esc(viagem.nome.replace(/\s*[–-]\s*Casapark Prime$/, ""))}</button><small class="sec">${dif(HOJE, viagem.ini) <= 0 ? "acontecendo" : quando(viagem.ini)}</small></li>` : ""}
    </ul></section>`;
}

/* ---------- uma tarefa, um lugar: progresso e campanhas do sistema antigo passam a ler as fichas ---------- */
const progressoAntes = progresso;
progresso = function(it){
  if(it && it.id && EV.ok && M && M.porId[it.id] === it && !FMT_CICLO.has(it.formato) && it.cat !== "Feriado"){
    const e = montarEvento(it);
    if(ehCampanha(it) || e.env !== "fora") return {feitas: e.prog.f, total: e.prog.n, pct: e.prog.pct, atrasadas: e.prog.atras};
  }
  return progressoAntes(it);
};
const estadoCampanhaAntes = estadoCampanha;
estadoCampanha = function(it){
  if(!EV.ok || !EV.modelos.campanha) return estadoCampanhaAntes(it);
  const e = montarEvento(it);
  const fases = [...new Set((e.base || []).map(x => x.fase))];
  const nomes = M.etapas.filter(n => fases.includes(n)).concat(fases.filter(n => !M.etapas.includes(n)));
  const etapas = nomes.map(nome => { const l = e.itens.filter(x => x.fase === nome);
    const ts = l.map(x => ({idt: x.id, tarefa: x.texto, tipo: "etapa", prazo: x.prazo, status: x.feito ? "concluída" : "a fazer", aberta: !x.feito, atrasada: x.atrasado}));
    return {nome, ts, prazo: l.length ? l[0].prazo : null, feitas: l.filter(x => x.feito).length, completa: l.length > 0 && l.every(x => x.feito), atrasada: l.some(x => x.atrasado)}; });
  let real = etapas.findIndex(x => !x.completa); if(real === -1) real = etapas.length;
  let previsto;
  if(HOJE > it.fim) previsto = etapas.length; else if(HOJE >= it.ini) previsto = Math.max(0, etapas.findIndex(x => x.nome === "Veiculação"));
  else { previsto = etapas.findIndex(x => x.prazo && x.prazo >= HOJE); if(previsto === -1) previsto = etapas.length - 1; }
  const pecas = e.itens.map(x => ({status: x.feito ? "concluída" : "a fazer", atrasada: x.atrasado}));
  const cont = {concluida: 0, andamento: 0, fazer: 0, atrasada: 0, cancelada: 0};
  pecas.forEach(t => { if(t.status === "concluída") cont.concluida++; else if(t.atrasada) cont.atrasada++; else cont.fazer++; });
  return {etapas, real, previsto, pecas, cont, ficha: e};
};
const cartaoCampanhaAntes = cartaoCampanha;
cartaoCampanha = function(c){
  if(!c.it || !c.ficha) return cartaoCampanhaAntes(c);
  const e = c.ficha, it = c.it, d = dif(HOJE, it.ini);
  const fase = HOJE > it.fim ? "encerrada" : HOJE >= it.ini ? "no ar" : "em preparação";
  const dm = DMx(); const abertas = dm ? dm.lista.filter(x => x.item_calendario === it.id && x.situacao === "ativa" && x.etapa !== "feito").length : 0;
  const atual = c.etapas[c.real];
  let txt;
  if(e.prog.atras) txt = `${plural(e.prog.atras, "item atrasado", "itens atrasados")}. ${e.prox ? `Próximo: “${esc(e.prox.texto)}”.` : ""}`;
  else if(e.prox) txt = `Em dia. Próximo: “${esc(e.prox.texto)}”, ${quando(e.prox.prazo)}.`;
  else txt = "Todas as etapas concluídas.";
  return `<section class="cartao c4"><div class="cab" style="margin-bottom:8px"><span class="rotulo">${fase}</span>${pillData(it)}</div>
    <h3><button class="link-item" data-item="${esc(it.id)}" style="font:inherit">${esc(c.nome)}</button></h3>
    <p class="sec peq" style="margin:4px 0 0">${fPeriodo(it.ini, it.fim)} · ${d > 0 ? "começa " + quando(it.ini) : fase === "no ar" ? "termina " + quando(it.fim) : "terminou"}</p>
    <div class="etapas" style="grid-template-columns:repeat(${c.etapas.length},minmax(0,1fr))" role="img" aria-label="Etapa atual: ${esc(atual ? atual.nome : "concluída")}">${c.etapas.map((et, k) => `<span class="${et.completa ? "feita" : et.atrasada ? "atrasada" : k === c.real ? "atual" : ""}" title="${esc(et.nome)}: ${et.feitas} de ${et.ts.length}"></span>`).join("")}</div>
    <p style="margin:0">Etapa atual: <b>${esc(atual ? atual.nome : "Concluída")}</b></p>
    <hr class="fina"><span class="rotulo">Checklist · ${e.prog.f} de ${e.prog.n}</span>${barraProg({pct: e.prog.pct}, e.prog.atras ? "alerta-b" : "")}
    <p class="peq sec" style="margin:8px 0 0">${abertas ? plural(abertas, "demanda aberta", "demandas abertas") + " ligada" + (abertas > 1 ? "s" : "") : "Nenhuma demanda aberta ligada"}</p>
    ${alerta(txt)}</section>`;
};

/* =====================================================================
   LINKS ÚTEIS · atalhos para entregas de fornecedores, pastas e ferramentas
   Tabela "links_uteis" no Supabase (equipe edita; só links https).
   ===================================================================== */
const LK = {lista: [], ok: false, erro: null, q: "", editando: null};
async function carregarLinks(){
  const r = await sb.from("links_uteis").select("*").order("ordem").order("titulo");
  if(r.error){ LK.erro = r.error.message; return; }
  LK.lista = r.data || []; LK.ok = true; LK.erro = null;
}
carregarLinks().then(() => { if(S.aba === "links") render(); });
sb.channel("links-equipe").on("postgres_changes", {event: "*", schema: "public", table: "links_uteis"}, ev => {
  if(ev.eventType === "DELETE") LK.lista = LK.lista.filter(x => x.id !== ev.old.id);
  else { const i = LK.lista.findIndex(x => x.id === ev.new.id); if(i >= 0) LK.lista[i] = ev.new; else LK.lista.push(ev.new); }
  if(S.aba === "links" && !$("#dlg").open && !ocupado()) render();
}).subscribe();
const dominio = u => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch(e){ return ""; } };
const GRUPOS_SUG = ["Fornecedores", "Agência", "Fotos e vídeos", "Pastas e documentos", "Ferramentas", "Redes sociais"];
function vLinks(){
  if(LK.erro) return `<section class="cartao"><h2>Não foi possível carregar os links</h2><p class="sec">${esc(LK.erro)}</p></section>`;
  if(!LK.ok) return `<section class="cartao"><p class="vazio">Carregando…</p></section>`;
  const ed = podeEditar(), q = semAc(LK.q);
  const l = LK.lista.filter(x => !q || semAc(x.titulo + " " + (x.grupo || "") + " " + (x.descricao || "") + " " + dominio(x.url)).includes(q));
  const grupos = {}; l.forEach(x => { (grupos[x.grupo || "Outros"] ||= []).push(x); });
  const nomes = Object.keys(grupos).sort((a, b) => (a === "Outros") - (b === "Outros") || a.localeCompare(b));
  const cartao = x => `<div class="lk-card"><a class="lk-a" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">
      <span class="lk-ini" style="background:${corAv(x.titulo)}">${esc((x.titulo || "?").trim()[0].toUpperCase())}</span>
      <span class="lk-t"><b>${esc(x.titulo)}</b>${x.descricao ? `<small>${esc(x.descricao)}</small>` : ""}<small class="lk-dom">${esc(dominio(x.url))} ↗</small></span></a>
      ${ed ? `<button class="lk-ed" data-lk-editar="${x.id}" aria-label="Editar ${esc(x.titulo)}" title="Editar">✎</button>` : ""}</div>`;
  const corpo = LK.lista.length ? (nomes.map(g => `<section class="lk-grupo"><h2 class="lk-g">${esc(g)} <span class="peq sec">${grupos[g].length}</span></h2><div class="lk-grade">${grupos[g].map(cartao).join("")}</div></section>`).join("") || `<p class="vazio">Nenhum link com essa busca.</p>`)
    : `<section class="cartao lk-vazio">${icone("i-link")}<h2>Os atalhos do marketing num lugar só</h2><p class="sec">Entregas da Jabot, fotos do Cesar, pastas da Zero Vinte, planilhas e ferramentas: cada link vira um botão aqui, separado por grupo.</p>${ed ? `<button class="btn primario" data-lk-novo>${icone("i-mais", "p")}Adicionar o primeiro link</button>` : ""}</section>`;
  return `<div class="vista"><div class="filtros"><input type="search" id="lk-q" placeholder="Buscar link" value="${esc(LK.q)}" aria-label="Buscar link" style="min-width:240px">${ed && LK.lista.length ? `<button class="btn primario" data-lk-novo>${icone("i-mais", "p")}Novo link</button>` : ""}</div>${corpo}</div>`;
}
function abrirLink(id){
  const x = id ? LK.lista.find(l => l.id === id) : {titulo: "", url: "", grupo: "", descricao: ""};
  if(!x) return;
  LK.editando = id || null;
  const grupos = [...new Set([...LK.lista.map(l => l.grupo).filter(Boolean), ...GRUPOS_SUG])];
  const d = $("#dlg"); delete d.dataset.evx; delete d.dataset.semana; d.dataset.aberto = ""; d.dataset.tarefa = "";
  $("#dlg-corpo").innerHTML = `<div class="evx-dlg"><span class="rotulo">Links úteis</span><h2 class="evx-h" style="padding-right:40px">${id ? "Editar link" : "Novo link"}</h2>
    <form id="lk-form" class="campos" style="margin-top:20px">
      <label class="larga">Nome do botão<input type="text" name="titulo" required maxlength="120" value="${esc(x.titulo)}" placeholder="Ex.: Fotos do Natal (Cesar)"></label>
      <label class="larga">Link<input type="text" name="url" required maxlength="1000" value="${esc(x.url)}" placeholder="https://" inputmode="url"></label>
      <label>Grupo<input type="text" name="grupo" maxlength="60" value="${esc(x.grupo || "")}" list="lk-grupos" placeholder="Ex.: Fornecedores"><datalist id="lk-grupos">${grupos.map(g => `<option value="${esc(g)}">`).join("")}</datalist></label>
      <label>Descrição (opcional)<input type="text" name="descricao" maxlength="300" value="${esc(x.descricao || "")}" placeholder="O que tem nesse link"></label>
      <div class="larga linha" style="justify-content:space-between;margin-top:8px">${id ? `<button type="button" class="btn texto atraso" data-lk-excluir>Excluir link</button>` : "<span></span>"}<button class="btn primario" type="submit">Salvar</button></div>
    </form></div>`;
  if(!d.open) d.showModal();
  setTimeout(() => { const i = $("#lk-form [name=titulo]"); if(i) i.focus(); }, 30);
}
async function salvarLink(fm){
  let url = fm.url.value.trim();
  if(/^http:\/\//i.test(url)) url = "https://" + url.slice(7);
  if(!/^https:\/\//i.test(url)) url = "https://" + url.replace(/^\/+/, "");
  try { new URL(url); } catch(e){ notificar("Esse link não parece válido."); return; }
  const campos = {titulo: fm.titulo.value.trim().slice(0, 120), url, grupo: fm.grupo.value.trim() || null, descricao: fm.descricao.value.trim() || null};
  if(!campos.titulo) return;
  const r = LK.editando ? await sb.from("links_uteis").update(campos).eq("id", LK.editando).select().single()
                        : await sb.from("links_uteis").insert({...campos, ordem: LK.lista.length}).select().single();
  if(r.error){ notificar("Não foi possível salvar: " + r.error.message); return; }
  const i = LK.lista.findIndex(x => x.id === r.data.id); if(i >= 0) LK.lista[i] = r.data; else LK.lista.push(r.data);
  $("#dlg").close(); render(); notificar(LK.editando ? "Link atualizado" : "Link adicionado");
}
document.addEventListener("click", async ev => {
  const b = ev.target.closest("[data-lk-novo],[data-lk-editar],[data-lk-excluir]"); if(!b) return;
  if(b.dataset.lkNovo !== undefined) abrirLink(null);
  else if(b.dataset.lkEditar) abrirLink(b.dataset.lkEditar);
  else if(b.dataset.lkExcluir !== undefined){
    const x = LK.lista.find(l => l.id === LK.editando); if(!x || !confirm(`Excluir o link “${x.titulo}”?`)) return;
    const r = await sb.from("links_uteis").delete().eq("id", x.id);
    if(r.error){ notificar("Não foi possível excluir: " + r.error.message); return; }
    LK.lista = LK.lista.filter(l => l.id !== x.id); $("#dlg").close(); render(); notificar("Link excluído");
  }
});
document.addEventListener("submit", ev => { if(ev.target.id !== "lk-form") return; ev.preventDefault(); if(podeEditar()) salvarLink(ev.target); });
let tLk = null;
document.addEventListener("input", ev => { if(ev.target.id !== "lk-q") return; clearTimeout(tLk); const t = ev.target; tLk = setTimeout(() => { LK.q = t.value; const p = t.selectionStart; render(); const el = $("#lk-q"); if(el){ el.focus(); el.setSelectionRange(p, p); } }, 150); });
{
  const spr = document.querySelector("svg symbol") && document.querySelector("svg symbol").parentNode;
  if(spr && !document.getElementById("i-lapis")) spr.insertAdjacentHTML("beforeend", '<symbol id="i-lapis" viewBox="0 0 24 24"><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z"/><path d="m13.5 6.5 4 4"/></symbol>');
  if(spr && !document.getElementById("i-link")) spr.insertAdjacentHTML("beforeend", '<symbol id="i-link" viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></symbol>');
  ABAS.push({id: "links", nome: "Links úteis", ico: "i-link", sub: "Atalhos para entregas de fornecedores, pastas e ferramentas do marketing."});
  const iF = ORDEM_ABAS.indexOf("fornecedores"); ORDEM_ABAS.splice(iF >= 0 ? iF + 1 : ORDEM_ABAS.length, 0, "links");
  GRUPO_ABA.links = "Cadastros";
  ABAS.sort((a, b) => ORDEM_ABAS.indexOf(a.id) - ORDEM_ABAS.indexOf(b.id));
  ABAS.forEach(a => { a.grupo = GRUPO_ABA[a.id]; });
  VISTAS.links = vLinks;
  $("#nav").innerHTML = navHTML();
  if(S.aba === "links") render();
}

/* ---------- estilos ---------- */
const css = document.createElement("style");
css.textContent = `
.evx-grade{align-items:start}
.evx-col{position:sticky;top:16px;max-height:calc(100vh - 32px);display:flex;flex-direction:column;padding:20px 12px 12px 20px}
.evx-lista{overflow:auto;padding-right:8px;margin-right:-4px}
.evx-grupo+.evx-grupo{margin-top:12px}
.evx-grupo-cab{display:flex;align-items:center;gap:8px;padding:8px 4px;position:sticky;top:0;background:var(--branco);z-index:1}
.evx-grupo-cab b{font:600 13px/1.2 var(--f-titulo)}
.evx-grupo-d{margin:0 0 4px 22px}
.evx-ponto{width:10px;height:10px;border-radius:50%;flex:none}
.evx-ul{list-style:none;margin:0;padding:0}
.evx-li{display:grid;grid-template-columns:52px minmax(0,1fr) 64px;gap:12px;align-items:center;width:100%;padding:10px 8px;border:0;border-radius:12px;background:none;text-align:left;cursor:pointer;color:inherit;transition:background .15s}
.evx-li:hover{background:var(--suave)}
.evx-li[aria-current="true"]{background:color-mix(in srgb,var(--madeira) 10%,transparent)}
.evx-li-t{min-width:0}
.evx-li-t b{display:block;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.evx-li-t small{display:block;font-size:12px;color:var(--concreto);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.evx-li-p{display:flex;flex-direction:column;align-items:flex-end;gap:4px}
.evx-mini{display:block;width:56px;height:5px;border-radius:3px;background:var(--trilho);overflow:hidden}
.evx-mini i{display:block;height:100%;border-radius:3px;transition:width .3s}
.evx-env{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:600;color:var(--c)}
.evx-env::before{content:"";width:8px;height:8px;border-radius:50%;background:var(--c)}
.evx-topo{display:flex;justify-content:space-between;gap:12px 20px;align-items:flex-start;flex-wrap:wrap}
.evx-topo-d{display:flex;flex-direction:column;align-items:flex-end;gap:6px}
.evx-h{font:700 26px/1.15 var(--f-titulo)!important;letter-spacing:-.025em!important;margin:6px 0 0!important}
.evx-resumo{display:grid;grid-template-columns:auto repeat(3,minmax(110px,1fr));gap:12px;align-items:end;margin:20px 0 0;padding:16px;background:var(--suave);border-radius:16px}
.evx-resumo label{display:flex;flex-direction:column;gap:6px;min-width:0}
.evx-resumo select{width:100%;min-height:36px;padding:6px 10px}
.evx-anel{display:flex;align-items:center;gap:10px;padding-right:8px}
.evx-anel .anel{width:52px;height:52px}
.evx-anel span{display:flex;flex-direction:column;line-height:1.2}
.evx-anel small{font-size:12px}
.evx-ck-cab{display:flex;align-items:baseline;justify-content:space-between;gap:4px 16px;flex-wrap:wrap;margin:28px 0 0}
.evx-ck-cab h3{font:600 18px/1.3 var(--f-titulo);margin:0}
.evx-ck-cab .peq{max-width:52ch}
.evx-fase{margin-top:16px}
.evx-fase-cab{display:flex;align-items:baseline;gap:10px;padding:8px 0;border-bottom:1px solid var(--areia)}
.evx-fase-cab h3{font:600 14px/1.3 var(--f-titulo);margin:0;text-transform:uppercase;letter-spacing:.04em;color:var(--concreto)}
.evx-fase.completa .evx-fase-cab h3{color:var(--salvia)}
.evx-fase-n{margin-left:auto;font-weight:600}
.evx-ck{list-style:none;margin:0;padding:0}
.evx-ck li{display:grid;grid-template-columns:40px minmax(0,1fr) auto;gap:2px 8px;align-items:center;padding:2px 0;border-bottom:1px solid var(--suave);border-radius:10px;transition:background .15s}
.evx-ck li:hover{background:color-mix(in srgb,var(--suave) 60%,transparent)}
.evx-ck-t{display:flex;flex-direction:column;padding:6px 0;min-width:0}
.evx-ck-t .t-nome{font-weight:500;transition:color .2s}
.evx-ck li.feito .t-nome{color:var(--concreto);text-decoration:line-through;text-decoration-color:var(--pedra)}
.evx-ck-d{display:flex;align-items:center;gap:2px}
.evx-resp{-webkit-appearance:none;appearance:none;min-height:26px;padding:3px 10px;font-size:12px;font-weight:500;border:0;border-radius:999px;background:color-mix(in srgb,var(--madeira) 12%,transparent);color:var(--madeira);max-width:96px;cursor:pointer;text-align:center;transition:opacity .15s,background .15s}
.evx-resp.vazio{background:none;color:var(--pedra);opacity:0}
li:hover .evx-resp.vazio,.evx-resp.vazio:focus{opacity:1;background:var(--suave)}
.evx-resp:disabled{cursor:default}
li.feito .evx-resp.vazio{display:none}
.evx-x{width:30px;height:30px;border:0;border-radius:50%;background:none;color:var(--pedra);font-size:18px;line-height:1;cursor:pointer;opacity:0;transition:opacity .15s,background .15s}
li:hover>.evx-ck-d .evx-x,.evx-x:focus-visible,.evx-linha .evx-x{opacity:1}
.evx-x:hover{background:var(--suave);color:var(--tijolo)}
.evx-x{display:inline-grid;place-items:center}.evx-x .ico{width:15px;height:15px}
li:hover>.evx-ck-d .evx-x,li:focus-within>.evx-ck-d .evx-x{opacity:1}
.evx-x.evx-ed:hover{color:var(--grafite)}
.evx-ck-t .t-nome[data-evx-ed]{cursor:text;border-radius:4px}.evx-ck-t .t-nome[data-evx-ed]:hover{background:var(--suave)}
.evx-ed-in{width:100%;min-height:32px;padding:4px 8px;font:inherit;font-size:14px;border:1px solid var(--madeira);border-radius:8px;background:var(--branco);color:var(--grafite)}
.evx-add{display:grid;grid-template-columns:40px minmax(0,1fr);align-items:center}
.evx-add-ico{display:grid;place-items:center;color:var(--pedra);font-size:20px}
.evx-add input{border:0;background:none;min-height:38px;padding:6px 0;box-shadow:none!important}
.evx-add input::placeholder{color:var(--pedra)}
.evx-add input:focus::placeholder{color:var(--concreto)}
.evx-pos{margin-top:28px;padding:20px;border-radius:16px;background:var(--suave)}
.evx-pos.destaque{background:color-mix(in srgb,#FF9500 9%,var(--branco));box-shadow:inset 0 0 0 1px color-mix(in srgb,#FF9500 25%,transparent);margin-top:20px}
.evx-pos-cab{display:flex;align-items:baseline;justify-content:space-between;margin-bottom:12px}
.evx-pos-cab h3{font:600 18px/1.3 var(--f-titulo);margin:0}
.evx-salvo{transition:opacity .3s}
.evx-pos-g{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.evx-pos-g label{display:flex;flex-direction:column;gap:6px}
.evx-pos-g .larga{grid-column:span 2}
.evx-pos textarea{font:inherit;color:inherit;padding:10px 14px;border:1px solid var(--areia);border-radius:var(--raio-p);background:var(--branco);resize:vertical;min-height:64px;transition:border-color .15s,box-shadow .15s}
.evx-pos textarea:focus{outline:none;border-color:var(--madeira);box-shadow:0 0 0 3px rgba(0,122,255,.18)}
.evx-pos input{width:100%;background:var(--branco)}
.evx-sub-cab{display:flex;align-items:center;justify-content:space-between;margin:16px 0 6px}
.evx-linhas{display:flex;flex-direction:column;gap:8px}
.evx-linha{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr) auto 30px;gap:8px;align-items:center}
.evx-linha.l2{grid-template-columns:minmax(0,1fr) minmax(0,1.4fr) auto 30px}
.evx-nota{display:inline-flex}
.evx-nota button{border:0;background:none;padding:2px;font-size:18px;line-height:1;color:var(--areia);cursor:pointer;transition:transform .1s,color .15s}
.evx-nota button.on{color:#FFB800}
.evx-nota button:hover{transform:scale(1.15)}
.evx-estrelas i{font-style:normal;color:var(--areia);font-size:13px}.evx-estrelas i.on{color:#FFB800}
.evx-ultima{margin-top:16px;border-radius:16px;background:color-mix(in srgb,var(--madeira) 7%,var(--branco));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--madeira) 18%,transparent)}
.evx-ultima summary{display:flex;gap:8px;align-items:baseline;flex-wrap:wrap;padding:14px 16px;cursor:pointer;list-style:none}
.evx-ultima summary::-webkit-details-marker{display:none}
.evx-ultima-c{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px 20px;padding:0 16px 16px}
.evx-ultima-c p{margin:4px 0 0;white-space:pre-wrap}
.evx-forn-l{list-style:none;margin:4px 0 0;padding:0}
.evx-forn-l li{display:flex;justify-content:space-between;gap:8px}
.evx-dem{margin-top:28px;padding-top:16px;border-top:1px solid var(--suave)}
.evx-dem h3{font:600 18px/1.3 var(--f-titulo);margin:0}
.evx-dem-l{display:grid;grid-template-columns:minmax(0,1fr) auto 26px;gap:12px;align-items:center;width:100%;padding:10px 8px;border:0;border-radius:10px;background:none;text-align:left;color:inherit;cursor:pointer}
.evx-dem-l:hover{background:var(--suave)}
.evx-dlg{padding:32px}
.evx-em-dia{min-height:30px;padding:4px 12px;margin-left:6px;font-size:13px;vertical-align:middle}
.evx-pop{position:fixed;inset:auto auto 24px 50%;transform:translateX(-50%);margin:0;border:0;padding:0;background:none;overflow:visible;flex-direction:column;align-items:center;gap:8px}
.evx-pop:popover-open{display:flex}
.evx-desfazer{border:0;background:none;color:#0A84FF;font:600 14px/1 var(--f-texto);padding:4px 0 4px 8px;cursor:pointer}
:root[data-theme="dark"] .evx-desfazer{color:#0062CC}
.evx-dlg .evx-topo{padding-right:40px}
/* painel */
.pnl-hero h2{font-size:38px}
.pr-item+.pr-item{margin-top:14px}
.pr-l1{display:flex;justify-content:space-between;gap:12px;align-items:baseline;margin-bottom:6px}
.pr-l1 b{font-weight:600}
.pr-falta{font-size:13px;color:var(--concreto);white-space:nowrap}
.pr-falta b{font:700 18px var(--f-titulo);color:var(--grafite)}
.pr-falta.atencao b{color:#FF9500}
.pnl-prime .barra{height:8px}
.pnl-prime .barra i{background:#AF52DE}
.pnl-prime .barra.alerta-b i{background:#FF9500}
.pr-item small{display:block;margin-top:4px;font-size:12.5px}
.pr-crit{display:flex;gap:8px;flex-wrap:wrap;margin:16px 0 4px}
.pr-crit span{background:var(--suave);border-radius:999px;padding:5px 12px;font-size:12.5px}
.pr-lista{list-style:none;margin:12px 0 0;padding:0}
.pr-lista li{display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-top:1px solid var(--suave);font-size:14px}
.lk-grupo+.lk-grupo{margin-top:28px}
.lk-g{font:600 15px/1.3 var(--f-titulo);margin:0 0 12px;color:var(--concreto);text-transform:uppercase;letter-spacing:.05em}
.lk-grade{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px}
.lk-card{position:relative}
.lk-a{display:flex;gap:14px;align-items:center;padding:16px 44px 16px 16px;border-radius:16px;background:var(--branco);box-shadow:var(--sombra);color:inherit;text-decoration:none;min-height:76px;transition:transform .2s,box-shadow .2s}
.lk-a:hover{transform:translateY(-2px);box-shadow:var(--sombra-alta)}
.lk-a:focus-visible{outline:3px solid rgba(0,122,255,.35);outline-offset:2px}
.lk-ini{width:40px;height:40px;border-radius:12px;display:grid;place-items:center;color:#fff;font:700 17px/1 var(--f-titulo);flex:none}
.lk-t{min-width:0;display:flex;flex-direction:column;gap:2px}
.lk-t b{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lk-t small{font-size:12.5px;color:var(--concreto);overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.lk-dom{color:var(--madeira)!important}
.lk-ed{position:absolute;top:10px;right:10px;width:30px;height:30px;border:0;border-radius:50%;background:none;color:var(--pedra);cursor:pointer;opacity:0;transition:opacity .15s,background .15s}
.lk-card:hover .lk-ed,.lk-ed:focus-visible{opacity:1}
.lk-ed:hover{background:var(--suave);color:var(--madeira)}
.lk-vazio{text-align:center;padding:48px 28px}
.lk-vazio>.ico{width:40px;height:40px;color:var(--madeira);margin-bottom:12px}
.lk-vazio p{max-width:52ch;margin:8px auto 20px}
.pnl-carga .svg-g{width:100%;height:auto;display:block;overflow:visible}
.pnl-sem{cursor:pointer;outline:none}
.pnl-sem-alvo{fill:transparent;transition:fill .15s}
.pnl-sem:hover .pnl-sem-alvo,.pnl-sem:focus-visible .pnl-sem-alvo{fill:var(--suave)}
.pnl-sem-n{font:600 14px var(--f-texto);fill:var(--grafite)}
.pnl-sem-n.pesada{fill:#FF9500}
.pnl-sem-m{font:500 11.5px var(--f-texto);fill:var(--concreto)}
.evx-data{border:0;background:none;padding:0;text-align:left;cursor:pointer;border-radius:4px;font:inherit}
.evx-data:hover{text-decoration:underline;text-underline-offset:3px}
.evx-data-m{color:var(--madeira);font-size:8px;vertical-align:middle}
.evx-data-in{min-height:30px;padding:2px 8px;font-size:13px;max-width:170px}
.evx-add{grid-template-columns:40px minmax(0,1fr) 150px auto;gap:8px}
.evx-add input[type=date]{min-height:32px;padding:2px 8px;font-size:13px;opacity:0;transition:opacity .15s}
.evx-add:focus-within input[type=date]{opacity:1}
.evx-add .btn{min-height:32px;padding:4px 14px;opacity:0;pointer-events:none;transition:opacity .15s}
.evx-add:focus-within .btn{opacity:1;pointer-events:auto}
.pnl-c{display:flex;flex-direction:column;align-self:start}
.pnl-evs{display:flex;flex-direction:column;gap:8px}
.pnl-ev{display:grid;grid-template-columns:52px minmax(0,1fr) 56px;gap:14px;align-items:center;width:100%;padding:12px 14px;border:0;border-radius:16px;background:var(--suave);text-align:left;color:inherit;cursor:pointer;position:relative;transition:transform .2s,box-shadow .2s,background .2s}
.pnl-ev::before{content:"";position:absolute;left:0;top:14px;bottom:14px;width:3px;border-radius:0 3px 3px 0;background:var(--c)}
.pnl-ev:hover{transform:translateY(-1px);box-shadow:var(--sombra-alta);background:var(--branco)}
.pnl-ev-d{display:flex;flex-direction:column;align-items:center;line-height:1}
.pnl-ev-d b{font:700 24px/1 var(--f-titulo);font-variant-numeric:tabular-nums}
.pnl-ev-d small{font-size:12px;color:var(--concreto);text-transform:uppercase;letter-spacing:.06em;margin-top:4px}
.pnl-ev-t{min-width:0;display:flex;flex-direction:column;gap:2px}
.pnl-ev-t b{font-weight:600;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pnl-ev-t small{font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pnl-ev-a .anel{width:52px;height:52px}
.pnl-apoio{margin-top:16px;padding-top:12px;border-top:1px solid var(--suave)}
.pnl-apoio>div{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.pnl-chip{border:0;border-radius:999px;background:var(--suave);padding:6px 12px;font-size:13px;color:inherit;cursor:pointer}
.pnl-chip:hover{background:var(--trilho-h)}
.pnl-chip small{color:var(--concreto);margin-left:4px}
.pnl-dia+.pnl-dia{margin-top:12px}
.pnl-dia>.rotulo{display:block;padding:4px 0;font-weight:600}
.pnl-dia.atr>.rotulo{color:var(--tijolo)}
.pnl-dia.hj>.rotulo{color:var(--madeira)}
.pnl-dia ul{list-style:none;margin:0;padding:0}
.pnl-v{display:grid;grid-template-columns:40px minmax(0,1fr) 26px;gap:4px 8px;align-items:center;border-bottom:1px solid var(--suave)}
.pnl-tag{display:grid;place-items:center;width:40px;color:var(--concreto)}
.pnl-v-t{border:0;background:none;padding:8px 0;text-align:left;color:inherit;cursor:pointer;min-width:0}
.pnl-v-t b{display:block;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pnl-v-t small{display:block;font-size:12px;color:var(--concreto);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pnl-v-t:hover b{color:var(--madeira)}
.pnl-aviso{display:flex;gap:10px;align-items:flex-start;margin-top:16px;padding:12px 14px;border-radius:12px;background:color-mix(in srgb,#FF9500 10%,var(--branco));font-size:13px}
.pnl-aviso .ico{color:#FF9500;margin-top:2px;flex:none}
.pnl-camps{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:12px}
.pnl-camp{display:flex;flex-direction:column;gap:6px;padding:16px;border-radius:16px;background:var(--suave);min-width:0}
.pnl-camp-cab{display:flex;flex-direction:column;gap:2px;border:0;background:none;padding:0;text-align:left;color:inherit;cursor:pointer}
.pnl-camp-cab b{font:600 16px/1.3 var(--f-titulo)}
.pnl-camp-cab:hover b{color:var(--madeira)}
.pnl-camp small{font-size:12.5px}
.pnl-camp .etapas{margin:4px 0 2px}
.pnl-camp-l{list-style:none;margin:0;padding:0}
.pnl-camp-l li{display:grid;grid-template-columns:36px minmax(0,1fr);align-items:center;margin-left:-6px}
.pnl-camp-l .alvo{min-width:36px;min-height:36px}
.pnl-camp-l b{display:block;font-weight:500;font-size:14px;line-height:1.3}
.pnl-camp-l small{display:block;font-size:12px}
@media (max-width:900px){
  .evx-col{position:static;max-height:none;padding:20px}
  .evx-lista{max-height:420px}
  .evx-resumo{grid-template-columns:1fr 1fr}
  .evx-anel{grid-column:span 2}
  .evx-linha,.evx-linha.l2{grid-template-columns:1fr 1fr 30px}
  .evx-linha .evx-nota,.evx-linha a{grid-column:span 2}
  .evx-pos-g{grid-template-columns:1fr 1fr}
  .evx-x{opacity:1}
  .evx-resp.vazio{opacity:1}
  .evx-dlg{padding:24px 18px}
  .pnl-hero h2{font-size:30px}
  .evx-add{grid-template-columns:40px minmax(0,1fr) auto}
  .evx-add input[name=t]{grid-column:2 / span 2}
  .evx-add input[type=date]{grid-column:2;opacity:1}
  .evx-add .btn{opacity:1;pointer-events:auto}
  .lk-grade{grid-template-columns:1fr}
  .lk-ed{opacity:1}
}`;
document.head.appendChild(css);
})();
