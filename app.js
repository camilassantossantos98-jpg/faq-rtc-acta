{
const ASSUNTOS = [
  'Visão geral da reforma',
  'Cronograma e transição',
  'Alíquotas e regimes diferenciados',
  'Base de cálculo',
  'Créditos e não cumulatividade',
  'Créditos de PIS/Cofins na transição',
  'Split payment e recolhimento',
  'Documentos fiscais e obrigações acessórias',
  'Eventos e notas de débito e crédito',
  'Simples Nacional e produtor rural',
  'Imposto Seletivo',
  'Operações e regimes específicos',
  'Contratos, preços e gestão',
  'ICMS: benefícios e saldos credores'
];
const VIEWS = ['inicio', 'sumario', 'pendentes', 'enviar'];
const $ = s => document.querySelector(s);
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ESC[c]);
const str = v => typeof v === 'string' ? v : '';
// fold: minúsculas sem acento, mesmo comprimento do texto original (para destacar a busca)
const fold = s => { s = String(s ?? ''); let o = ''; for (let i = 0; i < s.length; i++) { const c = s[i]; o += ((c.normalize('NFD')[0] || c).toLowerCase())[0] || c; } return o; };
const slug = s => fold(s).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'outros';
const toks = q => fold(q).split(/\s+/).filter(t => t.length > 1);
const dt = ms => ms ? new Date(ms).toLocaleDateString('pt-BR') : '';
const plural = (n, a, b) => n + ' ' + (n === 1 ? a : b);
const quando = v => (v && Date.parse(v)) || 0;
const acta = e => /@acta\.com\.br$/i.test(String(e || '').trim());

/*
  Dados no Supabase (ver supabase/01-estrutura.sql):
  perguntas: id, texto, detalhe, assunto, autor, criada_em, excluida
  respostas: id, pergunta_id, resposta, tecnico, base_legal, autor, criada_em, atualizada_em, excluida
  perfis:    id, email, nome, nome_confirmado
  As permissões são garantidas pelo banco; o site só esconde botões que não se aplicam.
*/
const CFG = window.FAQ_CONFIG || {};
const configurado = !!(window.supabase && CFG.url && CFG.chave && !/COLE[-_]AQUI/.test(CFG.url + CFG.chave));
const sb = configurado ? window.supabase.createClient(CFG.url, CFG.chave) : null;

const P = new Map(), R = new Map();
const S = { pronto: !sb, me: '', email: '', nome: '', admin: false, pOk: false, fail: false, ultima: 0, vis: '',
  q: '', fq: '', cur: { v: '', a: null }, edit: null, openEd: null, pre: null, preq: '', names: {}, del: {} };

const resps = id => R.get(id) || [];
const temResp = id => resps(id).length > 0;
const all = () => [...P.values()];
const pode = () => !!S.me && acta(S.email);
const respondi = id => resps(id).some(r => r.autor === S.me);
const nome = uid => (uid && S.names[uid]) || '';
const por = uid => { const n = nome(uid); return n ? ' por ' + esc(n) : ' pela equipe ACTA'; };

function grupos() {
  const qs = all().sort((a, b) => a.criadaEm - b.criadaEm || a.id.localeCompare(b.id));
  const extra = [...new Set(qs.map(q => q.assunto))].filter(a => !ASSUNTOS.includes(a)).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  return [...ASSUNTOS, ...extra].map((nome, i) => ({ nome, slug: slug(nome), n: i + 1, itens: qs.filter(q => q.assunto === nome) }));
}

function estado() {
  if (!S.pOk) return S.fail ? 'Não foi possível carregar as perguntas.' : 'Carregando perguntas…';
  return '';
}

// texto simples -> parágrafos e listas ("- " ou "* " no início da linha)
function rich(t) {
  const lines = str(t).replace(/\r/g, '').split('\n');
  let out = '', para = [], list = [];
  const fp = () => { if (para.length) out += '<p>' + para.map(esc).join('<br>') + '</p>'; para = []; };
  const fl = () => { if (list.length) out += '<ul>' + list.map(l => '<li>' + esc(l) + '</li>').join('') + '</ul>'; list = []; };
  for (const raw of lines) {
    const l = raw.trim();
    if (!l) { fp(); fl(); continue; }
    const m = l.match(/^[-•*]\s+(.*)$/);
    if (m) { fp(); list.push(m[1]); } else { fl(); para.push(l); }
  }
  fp(); fl();
  return out;
}

function hl(text, t) {
  text = str(text); const f = fold(text), mk = new Array(text.length).fill(false);
  for (const x of t) { let i = 0; while ((i = f.indexOf(x, i)) > -1) { for (let k = i; k < i + x.length; k++) mk[k] = true; i += x.length; } }
  let out = '', on = false;
  for (let i = 0; i < text.length; i++) { if (mk[i] !== on) { out += mk[i] ? '<mark>' : '</mark>'; on = mk[i]; } out += esc(text[i]); }
  return out + (on ? '</mark>' : '');
}
function snip(text, t) {
  text = str(text).replace(/\s+/g, ' ').trim(); if (!text) return '';
  const f = fold(text); let i = Math.min(...t.map(x => { const k = f.indexOf(x); return k < 0 ? Infinity : k; }));
  if (!isFinite(i)) i = 0;
  const a = Math.max(0, i - 60), b = Math.min(text.length, a + 220);
  return (a ? '… ' : '') + hl(text.slice(a, b), t) + (b < text.length ? ' …' : '');
}

const pill = id => temResp(id) ? '<i class="pill ok">Respondida</i>' : '<i class="pill wait">Aguardando resposta</i>';
const item = q => `<li><a href="#pergunta-${esc(q.id)}"><span class="qt">${esc(q.texto)}</span><span class="meta"><span>${esc(q.assunto)}</span>${pill(q.id)}</span></a></li>`;
const vazio = m => `<li class="vazio">${esc(estado() || m)}</li>`;
const toc = (gs, cur) => gs.map(g => `<li class="${g.itens.length ? '' : 'empty'}"><a href="#assunto-${g.slug}"${g.slug === cur ? ' aria-current="true"' : ''}><span class="n">${g.n}</span><span class="t">${esc(g.nome)}</span><b>${g.itens.length}</b></a></li>`).join('');

function acoesResp(q, r) {
  const b = [];
  if (r.autor && r.autor === S.me && pode()) b.push(`<button class="btn ghost" type="button" data-act="resp" data-r="${esc(r.id)}">Editar minha resposta</button>`);
  else if (S.admin) b.push(`<button class="btn ghost" type="button" data-act="resp" data-r="${esc(r.id)}">Editar resposta (administrador)</button>`);
  if (S.admin) b.push(`<button class="btn danger" type="button" data-act="delresp" data-r="${esc(r.id)}">${S.del['r:' + r.id] ? 'Clique de novo para excluir' : 'Excluir resposta'}</button>`);
  return b.length ? `<div class="acts">${b.join('')}</div>` : '';
}
function resposta(q, comAcoes) {
  const rs = resps(q.id);
  if (!rs.length) return '<p class="aguarda">Aguardando resposta da equipe ACTA.</p>';
  return rs.map((r, i) => {
    const base = r.baseLegal.split(/[;\n]+/).map(s => s.trim()).filter(Boolean);
    return `<div class="resp">${rs.length > 1 ? `<h3 class="rh">Resposta ${i + 1}</h3>` : ''}<div class="rich">${rich(r.resposta)}</div>` +
      (r.tecnico.trim() ? `<div class="tec"><h4>Visão técnica</h4><div class="rich">${rich(r.tecnico)}</div></div>` : '') +
      (base.length ? `<p class="base"><b>Base legal</b>${base.map(s => `<span>${esc(s)}</span>`).join('')}</p>` : '') +
      `<p class="meta">Respondida${por(r.autor)}${r.criadaEm ? ' em ' + dt(r.criadaEm) : ''}${r.atualizadaEm > r.criadaEm + 60000 ? ' · atualizada em ' + dt(r.atualizadaEm) : ''}</p>` +
      (comAcoes ? acoesResp(q, r) : '') + '</div>';
  }).join('');
}

/* ---------- telas ---------- */
function renderNav() {
  const dentro = S.vis !== 'login' && S.vis !== 'carregando';
  $('#nav').hidden = !dentro; $('#conta').hidden = !dentro;
  $('#bConta').textContent = S.nome || S.email;
  $('#equipe').hidden = !(dentro && S.admin);
  const pend = all().filter(q => !temResp(q.id)).length;
  $('#nPend').textContent = pend || '';
  document.querySelectorAll('#nav a[data-r]').forEach(a => a.dataset.r === S.cur.v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  let m = '';
  if (dentro && !acta(S.email)) m = 'Este login não é de um e-mail @acta.com.br e não tem acesso ao conteúdo do FAQ.';
  else if (dentro && S.fail) m = 'Não foi possível atualizar as perguntas. Verifique sua conexão; a página tenta de novo sozinha.';
  $('#aviso').hidden = !m; $('#avisoTxt').textContent = m;
}

function renderLogin() {
  const f = $('#fLogin');
  f.querySelectorAll('input,button').forEach(x => x.disabled = !sb);
  if (!sb) msg('#lMsg', window.supabase ? 'O site ainda não foi configurado: preencha o arquivo config.js com a URL e a chave do projeto Supabase.'
    : 'Não foi possível carregar o componente de login. Verifique sua conexão e atualize a página.', 'note');
}

function renderInicio() {
  const qs = all(), resp = qs.filter(q => temResp(q.id)), ld = S.pOk;
  $('#stats').innerHTML = [[qs.length, 'perguntas'], [resp.length, 'respondidas'], [qs.length - resp.length, 'aguardando resposta']]
    .map(([n, l]) => `<div><b>${ld ? n : '–'}</b><span>${l}</span></div>`).join('');
  $('#tocHome').innerHTML = toc(grupos());
  const t = toks(S.q);
  $('#homeBody').hidden = !!t.length; $('#resultados').hidden = !t.length;
  if (t.length) return renderRes(t);
  const ult = id => Math.max(...resps(id).map(r => r.atualizadaEm));
  const rec = resp.sort((a, b) => ult(b.id) - ult(a.id)).slice(0, 6);
  $('#recentes').innerHTML = rec.length ? rec.map(item).join('') : vazio('Nenhuma pergunta respondida ainda.');
  const pend = qs.filter(q => !temResp(q.id)).sort((a, b) => b.criadaEm - a.criadaEm).slice(0, 5);
  $('#pendHome').innerHTML = pend.length ? pend.map(item).join('') : vazio('Nenhuma pergunta aguardando resposta.');
}

const textoResp = id => resps(id).map(r => [r.resposta, r.tecnico, r.baseLegal].join(' ')).join(' ');
function busca(t) {
  return all().map(q => {
    const hay = fold([q.texto, q.detalhe, q.assunto, textoResp(q.id)].join(' '));
    if (!t.every(x => hay.includes(x))) return null;
    const ft = fold(q.texto);
    return { q, s: t.filter(x => ft.includes(x)).length * 2 + (temResp(q.id) ? 1 : 0) };
  }).filter(Boolean).sort((a, b) => b.s - a.s).map(x => x.q);
}
function renderRes(t) {
  const res = busca(t), qq = S.q.trim();
  $('#resTit').textContent = res.length ? `${plural(res.length, 'resultado', 'resultados')} para “${qq}”` : `Nenhum resultado para “${qq}”`;
  $('#resList').innerHTML = res.map(q => `<li><a href="#pergunta-${esc(q.id)}"><span class="qt">${hl(q.texto, t)}</span><span class="snip">${snip(temResp(q.id) ? textoResp(q.id) : q.detalhe, t)}</span><span class="meta"><span>${esc(q.assunto)}</span>${pill(q.id)}</span></a></li>`).join('')
    || `<li class="vazio">${esc(estado()) || 'Tente outras palavras, consulte o <a href="#sumario">sumário</a> ou <a href="#enviar" data-preq>envie esta dúvida</a> para a equipe ACTA.'}</li>`;
}

function renderSumario() {
  const gs = grupos(), t = toks(S.fq); let hits = 0;
  const html = gs.map(g => {
    const its = g.itens.map((q, j) => ({ q, num: g.n + '.' + (j + 1) })).filter(({ q }) => !t.length || t.every(x => fold(q.texto + ' ' + g.nome).includes(x)));
    hits += its.length;
    if (t.length && !its.length) return '';
    const lis = its.map(({ q, num }) => `<li><a href="#pergunta-${esc(q.id)}"><span class="n">${num}</span><span>${t.length ? hl(q.texto, t) : esc(q.texto)}</span><i class="dot${temResp(q.id) ? ' ok' : ''}"><span class="sr">${temResp(q.id) ? 'Respondida' : 'Aguardando resposta'}</span></i></a></li>`).join('');
    return `<section id="s-${g.slug}"><h2><a href="#assunto-${g.slug}">${g.n}. ${esc(g.nome)}</a><small>${plural(g.itens.length, 'pergunta', 'perguntas')}</small></h2>${lis ? `<ol>${lis}</ol>` : `<p class="vazio">Ainda sem perguntas. <a href="#enviar" data-pre="${esc(g.nome)}">Envie a primeira</a></p>`}</section>`;
  }).join('');
  const e = estado();
  $('#sumList').innerHTML = e ? `<p class="vazio">${esc(e)}</p>` : (t.length && !hits ? `<p class="vazio">Nenhuma pergunta encontrada para “${esc(S.fq.trim())}”.</p>` : html);
}

function renderAssunto(sl) {
  const gs = grupos(), g = gs.find(x => x.slug === sl);
  const open = new Set([...document.querySelectorAll('#aList details[open]')].map(d => d.dataset.id));
  $('#aToc').innerHTML = toc(gs, sl);
  $('#aEnviar').dataset.pre = g ? g.nome : '';
  if (!g) { $('#aTit').textContent = 'Assunto não encontrado'; $('#aSub').textContent = ''; $('#aList').innerHTML = '<p class="vazio"><a href="#sumario">Voltar ao sumário</a></p>'; return; }
  const nr = g.itens.filter(q => temResp(q.id)).length;
  $('#aTit').textContent = g.n + '. ' + g.nome;
  $('#aSub').textContent = g.itens.length ? `${plural(g.itens.length, 'pergunta', 'perguntas')} · ${plural(nr, 'respondida', 'respondidas')}` : '';
  $('#aList').innerHTML = g.itens.length ? g.itens.map((q, j) => `<details class="faq" data-id="${esc(q.id)}"${open.has(q.id) ? ' open' : ''}>
      <summary><span class="n">${g.n}.${j + 1}</span><span class="qs">${esc(q.texto)}</span>${temResp(q.id) ? '' : '<i class="pill wait">Aguardando</i>'}</summary>
      <div class="ans">${q.detalhe ? `<div class="ctx"><b>Contexto enviado</b><div class="rich">${rich(q.detalhe)}</div></div>` : ''}${resposta(q, false)}<p><a href="#pergunta-${esc(q.id)}">${temResp(q.id) ? 'Abrir a página desta pergunta' : 'Abrir a pergunta para responder'}</a></p></div>
    </details>`).join('') : `<p class="vazio">${esc(estado() || 'Ainda não há perguntas neste assunto.')}</p>`;
}

function renderPergunta(id) {
  const gs = grupos(), q = P.get(id);
  if (!q) {
    $('#pqMain').innerHTML = `<p class="crumb"><a href="#sumario">Sumário</a></p><h1>${S.pOk ? 'Pergunta não encontrada' : esc(estado())}</h1>${S.pOk ? '<p>Ela pode ter sido excluída. <a href="#sumario">Voltar ao sumário</a></p>' : ''}`;
    $('#pqSide').innerHTML = ''; return;
  }
  const g = gs.find(x => x.nome === q.assunto), j = g.itens.findIndex(x => x.id === id);
  const ed = S.edit && S.edit.id === id ? S.edit.mode : '';
  let acts = '';
  if (pode() && !respondi(id)) acts += `<button class="btn" type="button" data-act="resp">${temResp(id) ? 'Adicionar outra resposta' : 'Responder'}</button>`;
  if (S.admin) acts += `<button class="btn ghost" type="button" data-act="perg">Editar pergunta (administrador)</button><button class="btn danger" type="button" data-act="del">${S.del['p:' + id] ? 'Clique de novo para excluir' : 'Excluir pergunta'}</button>`;
  $('#pqMain').innerHTML = `<p class="crumb"><a href="#sumario">Sumário</a> › <a href="#assunto-${g.slug}">${esc(q.assunto)}</a></p>
    <p class="num">Pergunta ${g.n}.${j + 1} ${pill(id)}</p>
    <h1>${ed === 'perg' ? 'Editando pergunta' : esc(q.texto)}</h1>
    ${q.detalhe && ed !== 'perg' ? `<div class="ctx"><b>Contexto enviado</b><div class="rich">${rich(q.detalhe)}</div></div>` : ''}
    <p class="meta">Enviada${por(q.autor)}${q.criadaEm ? ' em ' + dt(q.criadaEm) : ''}</p>
    ${ed ? '' : `<div class="answer-box"><h2>${resps(id).length > 1 ? 'Respostas' : 'Resposta'}</h2>${resposta(q, true)}${temResp(id) ? '<p class="nota">Conteúdo informativo, conforme a legislação vigente na data da resposta; não substitui a análise do caso concreto.</p>' : ''}</div>
    ${acts ? `<div class="acts">${acts}</div>` : ''}`}`;
  $('#pqSide').innerHTML = `<h3>Neste assunto</h3><ol class="toc mini">${g.itens.map((x, k) => `<li><a href="#pergunta-${esc(x.id)}"${x.id === id ? ' aria-current="true"' : ''}><span class="n">${g.n}.${k + 1}</span><span class="t">${esc(x.texto)}</span></a></li>`).join('')}</ol>
    <p><a href="#assunto-${g.slug}">Ver o assunto completo</a></p><a class="btn ghost" href="#enviar" data-pre="${esc(q.assunto)}">Enviar outra dúvida</a>`;
}

function renderPendentes() {
  const qs = all().filter(q => !temResp(q.id)).sort((a, b) => a.criadaEm - b.criadaEm), p = pode();
  $('#pSub').textContent = (qs.length ? plural(qs.length, 'pergunta', 'perguntas') + ', da mais antiga para a mais recente. ' : '') +
    (p ? 'Clique numa pergunta para responder.' : 'A equipe ACTA responde por ordem de chegada.');
  $('#pList').innerHTML = qs.length ? qs.map(q => `<li><a href="#pergunta-${esc(q.id)}"${p ? ` data-resp="${esc(q.id)}"` : ''}><span class="qt">${esc(q.texto)}</span><span class="meta"><span>${esc(q.assunto)}</span><span>Enviada${por(q.autor)}${q.criadaEm ? ' em ' + dt(q.criadaEm) : ''}</span>${p ? '<i class="pill ok">Responder</i>' : ''}</span></a></li>`).join('')
    : vazio('Nenhuma pergunta aguardando resposta.');
}

function opcoes(sel, val) {
  sel.innerHTML = '<option value="">Selecione o assunto</option>' + grupos().map(g => `<option>${esc(g.nome)}</option>`).join('') + '<option value="__outro">Outro assunto…</option>';
  sel.value = val || '';
  if (sel.selectedIndex < 0) sel.value = '';
}
function renderEnviar() {
  const sel = $('#eAss');
  if (document.activeElement !== sel) opcoes(sel, S.pre ?? sel.value);
  S.pre = null;
  if (S.preq && !$('#eTexto').value) $('#eTexto').value = S.preq;
  S.preq = '';
  $('#eOutroBox').hidden = sel.value !== '__outro';
  const bloq = !pode();
  const b = $('#eBloq'); b.hidden = !bloq;
  b.textContent = 'Este login não tem permissão para enviar dúvidas.';
  $('#fEnviar').querySelectorAll('input,textarea,select,button').forEach(x => x.disabled = bloq);
}

function render() {
  renderNav();
  if (S.vis === 'login') return renderLogin();
  if (S.vis === 'carregando') return;
  const { v, a } = S.cur;
  if (v === 'inicio') renderInicio();
  else if (v === 'sumario') renderSumario();
  else if (v === 'assunto') renderAssunto(a);
  else if (v === 'pergunta') renderPergunta(a);
  else if (v === 'pendentes') renderPendentes();
  else if (v === 'enviar') renderEnviar();
}

function route() {
  const h = location.hash.slice(1) || 'inicio';
  let v = h, a = null;
  if (h.startsWith('pergunta-')) { v = 'pergunta'; a = h.slice(9); }
  else if (h.startsWith('assunto-')) { v = 'assunto'; a = h.slice(8); }
  else if (!VIEWS.includes(h)) v = 'inicio';
  const vis = !S.pronto ? 'carregando' : S.me ? v : 'login';
  const mudou = S.cur.v !== v || S.cur.a !== a || S.vis !== vis;
  S.cur = { v, a }; S.vis = vis;
  if (mudou) {
    S.edit = null; $('#pqEdit').innerHTML = ''; msg('#pqMsg', '');
    if (v === 'enviar') msg('#eMsg', '');
    document.querySelectorAll('main > .view').forEach(s => s.hidden = s.id !== 'v-' + vis);
    window.scrollTo(0, 0);
  }
  render();
  if (vis === 'pergunta' && S.openEd === a && S.pOk) { S.openEd = null; if (pode() && !respondi(a)) editar(a, 'resp'); }
}

/* ---------- dados ---------- */
const expirou = e => !!e && (e.code === 'PGRST301' || e.code === 'PGRST303' || /jwt/i.test(String(e.message || '')));
let seq = 0;
async function carregar() {
  if (!S.me) return;
  const n = ++seq, uid = S.me;
  try {
    const [p, r, f] = await Promise.all([
      sb.from('perguntas').select('id,texto,detalhe,assunto,autor,criada_em').eq('excluida', false),
      sb.from('respostas').select('id,pergunta_id,resposta,tecnico,base_legal,autor,criada_em,atualizada_em').eq('excluida', false),
      sb.from('perfis').select('id,nome')
    ]);
    const erro = p.error || r.error || f.error;
    if (erro) throw erro;
    if (n !== seq || uid !== S.me) return;
    P.clear(); R.clear(); S.names = {};
    for (const x of f.data || []) if (x.nome) S.names[x.id] = x.nome;
    for (const q of p.data || []) {
      if (!str(q.texto).trim()) continue;
      P.set(q.id, { id: q.id, texto: str(q.texto), detalhe: str(q.detalhe), assunto: str(q.assunto).trim() || 'Outros', autor: q.autor || '', criadaEm: quando(q.criada_em) });
    }
    for (const a of r.data || []) {
      if (!P.has(a.pergunta_id) || !str(a.resposta).trim()) continue;
      if (!R.has(a.pergunta_id)) R.set(a.pergunta_id, []);
      R.get(a.pergunta_id).push({ id: String(a.id), autor: a.autor || '', resposta: str(a.resposta), tecnico: str(a.tecnico), baseLegal: str(a.base_legal),
        criadaEm: quando(a.criada_em), atualizadaEm: quando(a.atualizada_em) || quando(a.criada_em) });
    }
    R.forEach(l => l.sort((x, y) => x.criadaEm - y.criadaEm || x.id - y.id));
    S.pOk = true; S.fail = false; S.ultima = Date.now();
  } catch (e) {
    if (n !== seq || uid !== S.me) return;
    if (expirou(e)) return sair();
    S.fail = true;
  }
  route();
}

async function aoEntrar(sessao) {
  const u = sessao && sessao.user, uid = u ? u.id : '';
  const primeira = !S.pronto; S.pronto = true;
  if (uid === S.me && !primeira) return;
  S.me = uid; S.email = u ? str(u.email) : ''; S.nome = ''; S.admin = false; S.pOk = false; S.fail = false; S.del = {};
  P.clear(); R.clear(); S.names = {};
  if ($('#dConta').open) $('#dConta').close();
  route();
  if (!uid) return;
  let pf = null;
  try {
    const [perfil, adm] = await Promise.all([sb.from('perfis').select('nome,nome_confirmado').eq('id', uid), sb.rpc('e_admin')]);
    if (uid !== S.me) return;
    pf = perfil && perfil.data && perfil.data[0] || null;
    S.nome = pf ? str(pf.nome) : '';
    S.admin = !!(adm && adm.data === true);
  } catch (e) {}
  await carregar();
  if (uid === S.me && pf && !pf.nome_confirmado && pode()) abrirConta(true);
}

async function sair() {
  try { await sb.auth.signOut({ scope: 'local' }); } catch (e) {}
  aoEntrar(null);
}

/* ---------- escrita ---------- */
function msg(sel, text, kind) { const el = $(sel); el.className = 'msg' + (kind ? ' ' + kind : ''); el.textContent = text; }
function msgHtml(sel, html) { const el = $(sel); el.className = 'msg ok'; el.innerHTML = html; }
// executa uma consulta do Supabase; nenhuma linha devolvida = o banco recusou a alteração
async function ok1(consulta) {
  const { data, error } = await consulta;
  if (error) throw error;
  if (Array.isArray(data) && !data.length) throw { code: '42501' };
  return data;
}
function erroMsg(e, proprio) {
  const c = e && e.code, m = String(e && e.message || '');
  if (expirou(e)) return 'Sua sessão expirou. Saia e entre novamente.';
  if (c === '42501' || /permission|policy|row-level/i.test(m)) return proprio ? 'Seu acesso não permite esta ação. Fale com o responsável pelo site.' : 'Seu acesso não permite alterar o conteúdo de outra pessoa.';
  if (c === '23505') return 'Você já respondeu esta pergunta. Use “Editar minha resposta”.';
  if (c === '23514') return 'O texto está fora do tamanho permitido.';
  if (c === '23503') return 'Esta pergunta não existe mais. Atualize a página.';
  return 'Não foi possível salvar. Verifique sua conexão e tente novamente.';
}
async function salvar(fn, sel, proprio) {
  try { await fn(); return true; }
  catch (e) { msg(sel, erroMsg(e, proprio), 'err'); return false; }
}

$('#fLogin').addEventListener('submit', async e => {
  e.preventDefault();
  if (!sb) return;
  const email = $('#lEmail').value.trim().toLowerCase(), senha = $('#lSenha').value;
  if (!acta(email)) { $('#lEmail').focus(); return msg('#lMsg', 'Use o seu e-mail @acta.com.br.', 'err'); }
  if (!senha) { $('#lSenha').focus(); return msg('#lMsg', 'Digite a sua senha.', 'err'); }
  const btn = e.target.querySelector('[type=submit]'); btn.disabled = true;
  msg('#lMsg', 'Entrando…');
  let r;
  try { r = await sb.auth.signInWithPassword({ email, password: senha }); } catch (err) { r = { error: err || {} }; }
  btn.disabled = false;
  if (r.error) {
    const c = r.error.code || '', m = String(r.error.message || '');
    return msg('#lMsg', c === 'invalid_credentials' || /invalid login/i.test(m) ? 'E-mail ou senha incorretos.'
      : c === 'email_not_confirmed' || /not confirmed/i.test(m) ? 'Seu cadastro ainda não foi confirmado. Fale com o responsável pelo site.'
      : r.error.status === 429 ? 'Muitas tentativas seguidas. Aguarde alguns minutos e tente de novo.'
      : 'Não foi possível entrar agora. Verifique sua conexão e tente de novo.', 'err');
  }
  $('#lSenha').value = ''; msg('#lMsg', '');
  aoEntrar(r.data && r.data.session);
});
$('#bSair').addEventListener('click', sair);

function abrirConta(primeira) {
  $('#dTit').textContent = primeira ? 'Boas-vindas ao FAQ RTC' : 'Minha conta';
  $('#dSub').textContent = primeira ? 'Confirme como seu nome deve aparecer nas perguntas e respostas. Se quiser, troque também a senha que você recebeu.' : S.email;
  $('#cNome').value = S.nome; $('#cSenha').value = ''; msg('#cMsg', '');
  $('#dConta').showModal(); $('#cNome').focus();
}
$('#bConta').addEventListener('click', () => abrirConta(false));
$('#cFechar').addEventListener('click', () => $('#dConta').close());
$('#fConta').addEventListener('submit', async e => {
  e.preventDefault();
  const n = $('#cNome').value.trim().replace(/\s+/g, ' '), senha = $('#cSenha').value;
  if (n.length < 2) { $('#cNome').focus(); return msg('#cMsg', 'Informe o seu nome.', 'err'); }
  if (senha && senha.length < 8) { $('#cSenha').focus(); return msg('#cMsg', 'A nova senha precisa ter pelo menos 8 caracteres.', 'err'); }
  const btn = e.target.querySelector('[type=submit]'); btn.disabled = true;
  try {
    await ok1(sb.from('perfis').update({ nome: n, nome_confirmado: true }).eq('id', S.me).select('id'));
    S.nome = n; S.names[S.me] = n; render();
  } catch (err) { btn.disabled = false; return msg('#cMsg', erroMsg(err, true), 'err'); }
  if (senha) {
    let r;
    try { r = await sb.auth.updateUser({ password: senha }); } catch (err) { r = { error: err || {} }; }
    if (r.error) {
      btn.disabled = false; $('#cSenha').value = '';
      const c = r.error.code;
      return msg('#cMsg', 'Nome salvo. ' + (c === 'same_password' ? 'A nova senha é igual à atual.' : c === 'weak_password' ? 'A senha foi recusada por ser fraca: misture letras e números.' : 'Não foi possível trocar a senha agora.'), 'err');
    }
  }
  btn.disabled = false;
  $('#dConta').close();
});

$('#fEnviar').addEventListener('submit', async e => {
  e.preventDefault();
  if (!pode()) return msg('#eMsg', 'Este login não tem permissão para enviar dúvidas.', 'err');
  const texto = $('#eTexto').value.trim(), detalhe = $('#eDet').value.trim();
  let assunto = $('#eAss').value;
  if (assunto === '__outro') assunto = $('#eOutro').value.trim();
  if (texto.length < 10) { $('#eTexto').focus(); return msg('#eMsg', 'Escreva a pergunta (pelo menos 10 caracteres).', 'err'); }
  if (!assunto) { $('#eAss').focus(); return msg('#eMsg', 'Escolha um assunto ou informe um novo.', 'err'); }
  const btn = e.target.querySelector('[type=submit]'); btn.disabled = true;
  let id = '';
  const ok = await salvar(async () => { id = (await ok1(sb.from('perguntas').insert({ texto, detalhe, assunto }).select('id')))[0].id; }, '#eMsg', true);
  btn.disabled = false;
  if (!ok) return;
  e.target.reset(); $('#eOutroBox').hidden = true;
  await carregar();
  msgHtml('#eMsg', `Pergunta enviada. Ela já está no sumário, em “${esc(assunto)}”, aguardando resposta. <a href="#pergunta-${esc(id)}">Ver a pergunta</a>`);
});
$('#eAss').addEventListener('change', e => { $('#eOutroBox').hidden = e.target.value !== '__outro'; if (e.target.value === '__outro') $('#eOutro').focus(); });

function editar(id, mode, rid) {
  const q = P.get(id); if (!q) return;
  const r = mode === 'resp' && rid ? resps(id).find(x => x.id === rid) : null;
  if (rid && !r) return;
  S.edit = { id, mode, rid: rid || '' }; msg('#pqMsg', '');
  const box = $('#pqEdit');
  if (mode === 'resp') {
    const titulo = r ? (r.autor === S.me ? 'Editar minha resposta' : 'Editar resposta de ' + (nome(r.autor) || 'equipe ACTA')) : (temResp(id) ? 'Adicionar outra resposta' : 'Responder');
    box.innerHTML = `<form class="form edit" id="fEd" novalidate><h2>${esc(titulo)}</h2><p class="qref">${esc(q.texto)}</p>
      ${q.detalhe ? `<div class="ctx"><b>Contexto enviado</b><div class="rich">${rich(q.detalhe)}</div></div>` : ''}
      <div class="field"><label for="rResp">Resposta</label><small>Linguagem acessível, direta ao ponto. Separe parágrafos com uma linha em branco; comece a linha com “- ” para criar uma lista.</small><textarea id="rResp" rows="9" maxlength="8000"></textarea></div>
      <div class="field"><label for="rTec">Visão técnica <span class="opt">(opcional)</span></label><small>Aprofundamento para consultores: mecânica, exceções e pontos de atenção.</small><textarea id="rTec" rows="6" maxlength="8000"></textarea></div>
      <div class="field"><label for="rBase">Base legal <span class="opt">(opcional)</span></label><small>Separe as referências por ponto e vírgula. Ex.: LC nº 214/25, art. 47; EC nº 132/23</small><input id="rBase" maxlength="500" autocomplete="off"></div>
      <div class="acts"><button class="btn" type="submit">Salvar resposta</button><button class="btn ghost" type="button" data-act="cancel">Cancelar</button></div></form>`;
    if (r) { $('#rResp').value = r.resposta; $('#rTec').value = r.tecnico; $('#rBase').value = r.baseLegal; }
  } else {
    box.innerHTML = `<form class="form edit" id="fEd" novalidate><h2>Editar pergunta (administrador)</h2>
      <div class="field"><label for="qTexto">Pergunta</label><textarea id="qTexto" rows="3" maxlength="400"></textarea></div>
      <div class="field"><label for="qDet">Contexto <span class="opt">(opcional)</span></label><textarea id="qDet" rows="4" maxlength="2000"></textarea></div>
      <div class="field"><label for="qAss">Assunto</label><select id="qAss"></select></div>
      <div class="field" id="qOutroBox" hidden><label for="qOutro">Nome do novo assunto</label><input id="qOutro" maxlength="80" autocomplete="off"></div>
      <div class="acts"><button class="btn" type="submit">Salvar pergunta</button><button class="btn ghost" type="button" data-act="cancel">Cancelar</button></div></form>`;
    $('#qTexto').value = q.texto; $('#qDet').value = q.detalhe; opcoes($('#qAss'), q.assunto);
    $('#qAss').addEventListener('change', e => { $('#qOutroBox').hidden = e.target.value !== '__outro'; });
  }
  render();
  box.querySelector('textarea').focus();
}

$('#pqEdit').addEventListener('submit', async e => {
  e.preventDefault();
  const { id, mode, rid } = S.edit || {}; const q = P.get(id); if (!q || !sb) return;
  const btn = e.target.querySelector('[type=submit]');
  let ok;
  if (mode === 'resp') {
    const resposta = $('#rResp').value.trim();
    if (!resposta) { $('#rResp').focus(); return msg('#pqMsg', 'Escreva a resposta antes de salvar.', 'err'); }
    const campos = { resposta, tecnico: $('#rTec').value.trim(), base_legal: $('#rBase').value.trim() };
    const old = rid ? resps(id).find(x => x.id === rid) : null;
    btn.disabled = true;
    ok = await salvar(() => rid
      ? ok1(sb.from('respostas').update(campos).eq('id', rid).select('id'))
      : ok1(sb.from('respostas').insert({ pergunta_id: id, ...campos }).select('id')), '#pqMsg', !old || old.autor === S.me);
  } else {
    const texto = $('#qTexto').value.trim();
    let assunto = $('#qAss').value; if (assunto === '__outro') assunto = $('#qOutro').value.trim();
    if (texto.length < 10) { $('#qTexto').focus(); return msg('#pqMsg', 'Escreva a pergunta (pelo menos 10 caracteres).', 'err'); }
    btn.disabled = true;
    ok = await salvar(() => ok1(sb.from('perguntas').update({ texto, detalhe: $('#qDet').value.trim(), assunto: assunto || 'Outros' }).eq('id', id).select('id')), '#pqMsg', false);
  }
  btn.disabled = false;
  if (!ok) return;
  S.edit = null; $('#pqEdit').innerHTML = '';
  await carregar();
  msg('#pqMsg', mode === 'resp' ? 'Resposta salva e vinculada à pergunta.' : 'Pergunta atualizada.', 'ok');
});

function confirma(k) {
  if (S.del[k]) { delete S.del[k]; return true; }
  S.del[k] = true; render();
  setTimeout(() => { if (S.del[k]) { delete S.del[k]; render(); } }, 5000);
  return false;
}
async function excluir(id) {
  if (!P.has(id) || !confirma('p:' + id)) return;
  if (!await salvar(() => ok1(sb.rpc('excluir_pergunta', { p_id: id })), '#pqMsg', false)) return;
  await carregar();
  location.hash = 'sumario';
}
async function excluirResp(id, rid) {
  if (!confirma('r:' + rid)) return;
  if (!await salvar(() => ok1(sb.rpc('excluir_resposta', { p_id: Number(rid) })), '#pqMsg', false)) return;
  await carregar();
  msg('#pqMsg', 'Resposta excluída.', 'ok');
}

document.addEventListener('click', e => {
  const el = e.target.closest('[data-pre],[data-preq],[data-resp],[data-act]');
  if (!el) return;
  if (el.hasAttribute('data-pre')) S.pre = el.dataset.pre;
  if (el.hasAttribute('data-preq')) S.preq = S.q.trim();
  if (el.dataset.resp) S.openEd = el.dataset.resp;
  const act = el.dataset.act, id = S.cur.a, rid = el.dataset.r || '';
  if (act === 'resp') editar(id, 'resp', rid);
  else if (act === 'perg') editar(id, 'perg');
  else if (act === 'del') excluir(id);
  else if (act === 'delresp') excluirResp(id, rid);
  else if (act === 'cancel') { S.edit = null; $('#pqEdit').innerHTML = ''; render(); }
});
$('#q').addEventListener('input', e => { S.q = e.target.value; renderInicio(); });
$('#q').addEventListener('keydown', e => { if (e.key === 'Escape') { e.target.value = ''; S.q = ''; renderInicio(); } });
$('#fsum').addEventListener('input', e => { S.fq = e.target.value; renderSumario(); });
addEventListener('hashchange', route);

// atualiza sozinho: ao voltar para a aba e a cada 2 minutos (sem atrapalhar quem está escrevendo)
const recente = () => Date.now() - S.ultima < 30000;
addEventListener('focus', () => { if (S.me && !recente()) carregar(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.me && !recente()) carregar(); });
setInterval(() => { if (S.me && !S.edit && document.visibilityState === 'visible') carregar(); }, 120000);

route();
if (sb) sb.auth.onAuthStateChange((ev, sessao) => { setTimeout(() => aoEntrar(sessao), 0); });
}
