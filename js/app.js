/* =========================================================
   Sorteador — lógica da aplicação
   Todo o sorteio usa crypto.getRandomValues com amostragem
   por rejeição (sem viés de módulo).
   ========================================================= */
(function () {
  'use strict';

  /* ---------------------------------------------------------
     Utilidades
     --------------------------------------------------------- */
  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));

  const TWO_32 = 0x100000000;
  const TWO_53 = 2 ** 53;

  /** Inteiro aleatório uniforme em [0, n). Suporta n até 2^53. */
  function randBelow(n) {
    if (!Number.isSafeInteger(n) || n < 1) throw new RangeError('Intervalo inválido');
    if (n === 1) return 0;
    const buf = new Uint32Array(2);
    if (n <= TWO_32) {
      const limit = TWO_32 - (TWO_32 % n);
      let x;
      do { crypto.getRandomValues(buf); x = buf[0]; } while (x >= limit);
      return x % n;
    }
    const limit = TWO_53 - (TWO_53 % n);
    let x;
    do {
      crypto.getRandomValues(buf);
      x = (buf[0] & 0x1fffff) * TWO_32 + buf[1];
    } while (x >= limit);
    return x % n;
  }

  const randInt = (min, max) => min + randBelow(max - min + 1);

  /** Embaralha (Fisher–Yates) uma cópia do array. */
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = randBelow(i + 1);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /** Escolhe k elementos distintos (por posição) do array. */
  function sample(arr, k) {
    const a = arr.slice();
    const n = a.length;
    k = Math.min(k, n);
    for (let i = 0; i < k; i++) {
      const j = i + randBelow(n - i);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a.slice(0, k);
  }

  function parseList(text) {
    let lines = String(text || '').split(/\r?\n/);
    const filled = lines.filter(l => l.trim());
    if (filled.length === 1 && /[,;]/.test(filled[0])) lines = filled[0].split(/[,;]/);
    return lines.map(l => l.trim()).filter(Boolean);
  }

  function dedupe(list) {
    const seen = new Set();
    return list.filter(item => {
      const key = item.toLocaleLowerCase('pt-BR');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  const plural = (n, one, many) => `${n.toLocaleString('pt-BR')} ${n === 1 ? one : many}`;
  const fmtNum = n => n.toLocaleString('pt-BR');
  const now = () => new Date();
  const fmtDate = d => d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const clampInt = (v, min, max, fallback) => {
    const n = parseInt(v, 10);
    if (Number.isNaN(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  };
  const el = (tag, props = {}, children = []) => {
    const node = document.createElement(tag);
    Object.entries(props).forEach(([k, v]) => {
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k === 'style') node.style.cssText = v;
      else node.setAttribute(k, v);
    });
    [].concat(children).forEach(c => c != null && node.append(c));
    return node;
  };
  const prefersReducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------------------------------------------------------
     Armazenamento local (seguro contra erros)
     --------------------------------------------------------- */
  const store = {
    get(key, fallback) {
      try {
        const v = localStorage.getItem('sorteador:' + key);
        return v == null ? fallback : JSON.parse(v);
      } catch (e) { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem('sorteador:' + key, JSON.stringify(value)); } catch (e) { /* ignora */ }
    }
  };

  /* ---------------------------------------------------------
     Toast & copiar
     --------------------------------------------------------- */
  let toastTimer;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 2200);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch (e) {
      const ta = el('textarea', { style: 'position:fixed;opacity:0' });
      ta.value = text;
      document.body.append(ta);
      ta.select();
      try { document.execCommand('copy'); } catch (err) { /* ignora */ }
      ta.remove();
    }
    toast('Copiado para a área de transferência');
  }

  /* ---------------------------------------------------------
     Tema
     --------------------------------------------------------- */
  $('#themeToggle').addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('sorteador:theme', next); } catch (e) {}
    drawWheel();
  });

  /* ---------------------------------------------------------
     Abas
     --------------------------------------------------------- */
  const tabs = $$('.tab');
  let activeTab = 'nomes';

  function selectTab(name, focus = false) {
    if (!$('#panel-' + name)) name = 'nomes';
    activeTab = name;
    tabs.forEach(t => {
      const on = t.dataset.tab === name;
      t.setAttribute('aria-selected', on);
      t.tabIndex = on ? 0 : -1;
      if (on && focus) t.focus();
      $('#panel-' + t.dataset.tab).hidden = !on;
    });
    store.set('tab', name);
    if (name === 'roleta') drawWheel();
  }

  tabs.forEach((t, i) => {
    t.addEventListener('click', () => selectTab(t.dataset.tab));
    t.addEventListener('keydown', e => {
      let idx = null;
      if (e.key === 'ArrowRight') idx = (i + 1) % tabs.length;
      if (e.key === 'ArrowLeft') idx = (i - 1 + tabs.length) % tabs.length;
      if (e.key === 'Home') idx = 0;
      if (e.key === 'End') idx = tabs.length - 1;
      if (idx !== null) { e.preventDefault(); selectTab(tabs[idx].dataset.tab, true); }
    });
  });

  /* ---------------------------------------------------------
     Persistência dos campos
     --------------------------------------------------------- */
  const PERSIST = ['nomesLista', 'nomesQtd', 'nomesTitulo', 'nomesSemRepetir', 'nomesRemover', 'nomesAnimacao',
    'numMin', 'numMax', 'numQtd', 'numSemRepetir', 'numOrdenar', 'numAnimacao',
    'roletaLista', 'roletaRemover', 'roletaSom',
    'timesLista', 'timesValor', 'timesNomes', 'dadosQtd', 'dadosFaces',
    'ceiaPessoas', 'ceiaComidas', 'ceiaTitulo',
    'amigoLista', 'amigoRestricoes', 'amigoEvento', 'amigoValor', 'amigoData'];

  function loadFields() {
    const saved = store.get('fields', {});
    PERSIST.forEach(id => {
      const node = document.getElementById(id);
      if (!node || !(id in saved)) return;
      if (node.type === 'checkbox') node.checked = !!saved[id];
      else node.value = saved[id];
    });
    if (saved.timesModo) {
      const r = $(`input[name="timesModo"][value="${saved.timesModo}"]`);
      if (r) r.checked = true;
    }
    if (!saved.roletaLista && !$('#roletaLista').value) {
      $('#roletaLista').value = ['Pizza', 'Hambúrguer', 'Sushi', 'Churrasco', 'Massa', 'Salada'].join('\n');
    }
  }

  let saveTimer;
  function saveFields() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const data = {};
      PERSIST.forEach(id => {
        const node = document.getElementById(id);
        if (node) data[id] = node.type === 'checkbox' ? node.checked : node.value;
      });
      data.timesModo = $('input[name="timesModo"]:checked').value;
      store.set('fields', data);
    }, 250);
  }

  document.addEventListener('input', saveFields);
  document.addEventListener('change', saveFields);

  /* ---------------------------------------------------------
     Contadores, ferramentas das listas, steppers
     --------------------------------------------------------- */
  const counters = { nomesLista: 'nomesCount', roletaLista: 'roletaCount', timesLista: 'timesCount', ceiaPessoas: 'ceiaPessoasCount', ceiaComidas: 'ceiaComidasCount', amigoLista: 'amigoCount' };

  function updateCounters() {
    Object.entries(counters).forEach(([listId, countId]) => {
      const n = parseList(document.getElementById(listId).value).length;
      document.getElementById(countId).textContent = plural(n, 'item', 'itens');
    });
    updateCeiaInfo();
  }

  Object.keys(counters).forEach(id => {
    document.getElementById(id).addEventListener('input', () => {
      updateCounters();
      if (id === 'roletaLista') drawWheel();
    });
  });

  function setList(id, items) {
    const ta = document.getElementById(id);
    ta.value = items.join('\n');
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  }

  $$('[data-action]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.target;
      const items = parseList(document.getElementById(id).value);
      switch (btn.dataset.action) {
        case 'dedupe': {
          const out = dedupe(items);
          setList(id, out);
          const removed = items.length - out.length;
          toast(removed ? `${plural(removed, 'duplicado removido', 'duplicados removidos')}` : 'Nenhum duplicado encontrado');
          break;
        }
        case 'shuffle':
          setList(id, shuffle(items));
          toast('Lista embaralhada');
          break;
        case 'sort':
          setList(id, items.slice().sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base', numeric: true })));
          break;
        case 'clear':
          if (!items.length) return;
          lastCleared = { id, value: document.getElementById(id).value };
          setList(id, []);
          toastUndo('Lista limpa');
          break;
        case 'copyFrom': {
          const src = parseList(document.getElementById(btn.dataset.source).value);
          if (!src.length) { toast('A lista de Nomes está vazia'); return; }
          setList(id, src);
          toast(`${plural(src.length, 'nome copiado', 'nomes copiados')}`);
          break;
        }
      }
    });
  });

  // "Desfazer" para limpar lista
  let lastCleared = null;
  function toastUndo(msg) {
    const t = $('#toast');
    t.replaceChildren(document.createTextNode(msg + ' · '));
    const undo = el('button', { type: 'button', style: 'background:none;border:0;color:inherit;font:inherit;font-weight:700;text-decoration:underline;cursor:pointer;padding:0' , text: 'Desfazer' });
    undo.addEventListener('click', () => {
      if (lastCleared) {
        const ta = document.getElementById(lastCleared.id);
        ta.value = lastCleared.value;
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        lastCleared = null;
      }
      t.hidden = true;
    });
    t.append(undo);
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 5000);
  }

  // Importar arquivos .txt / .csv
  $$('input[type="file"][data-import]').forEach(input => {
    input.addEventListener('change', async () => {
      const file = input.files && input.files[0];
      if (!file) return;
      const text = await file.text();
      const isCsv = /\.csv$/i.test(file.name);
      let items = text.split(/\r?\n/).map(line => {
        if (!isCsv) return line.trim();
        const first = line.split(/[;,\t]/)[0] || '';
        return first.replace(/^"|"$/g, '').trim();
      }).filter(Boolean);
      const target = input.dataset.import;
      const current = parseList(document.getElementById(target).value);
      setList(target, current.concat(items));
      toast(`${plural(items.length, 'item importado', 'itens importados')}`);
      input.value = '';
    });
  });

  // Steppers +/-
  $$('.step').forEach(btn => {
    btn.addEventListener('click', () => {
      const input = document.getElementById(btn.dataset.for);
      const min = input.min !== '' ? +input.min : -Infinity;
      const max = input.max !== '' ? +input.max : Infinity;
      const v = (parseInt(input.value, 10) || 0) + (+btn.dataset.step);
      input.value = Math.min(max, Math.max(min, v));
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  });

  /* ---------------------------------------------------------
     Histórico
     --------------------------------------------------------- */
  let history = store.get('history', []);

  function addHistory(type, title, summary) {
    history.unshift({ type, title, summary, time: Date.now() });
    history = history.slice(0, 50);
    store.set('history', history);
    renderHistory();
  }

  function renderHistory() {
    const list = $('#historicoLista');
    list.replaceChildren();
    $('#historicoVazio').hidden = history.length > 0;
    $('#historicoLimpar').hidden = history.length === 0;
    history.forEach(h => {
      const li = el('li', { class: 'history-item', title: 'Clique para copiar' }, [
        el('span', { class: 'history-type', text: h.type }),
        el('div', { class: 'history-main' }, [
          el('strong', { text: h.title }),
          el('span', { text: h.summary })
        ]),
        el('time', { class: 'history-time', datetime: new Date(h.time).toISOString(), text: fmtDate(new Date(h.time)) })
      ]);
      li.style.cursor = 'pointer';
      li.addEventListener('click', () => copyText(`${h.title}\n${h.summary}\n${fmtDate(new Date(h.time))}`));
      list.append(li);
    });
  }

  $('#historicoLimpar').addEventListener('click', () => {
    if (!history.length) return;
    const backup = history;
    history = [];
    store.set('history', history);
    renderHistory();
    const t = $('#toast');
    t.replaceChildren(document.createTextNode('Histórico apagado · '));
    const undo = el('button', { type: 'button', style: 'background:none;border:0;color:inherit;font:inherit;font-weight:700;text-decoration:underline;cursor:pointer;padding:0', text: 'Desfazer' });
    undo.addEventListener('click', () => { history = backup; store.set('history', history); renderHistory(); t.hidden = true; });
    t.append(undo);
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 5000);
  });

  /* ---------------------------------------------------------
     Confete
     --------------------------------------------------------- */
  const confettiCanvas = $('#confetti');
  const cctx = confettiCanvas.getContext('2d');
  let confettiRaf = null;

  function confetti() {
    if (prefersReducedMotion()) return;
    const dpr = window.devicePixelRatio || 1;
    const W = window.innerWidth, H = window.innerHeight;
    confettiCanvas.width = W * dpr;
    confettiCanvas.height = H * dpr;
    cctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const colors = ['#6366f1', '#8b5cf6', '#ec4899', '#f59e0b', '#10b981', '#3b82f6', '#ef4444'];
    const parts = [];
    for (let i = 0; i < 180; i++) {
      const fromLeft = i % 2 === 0;
      parts.push({
        x: fromLeft ? -10 : W + 10,
        y: H * (0.55 + Math.random() * 0.3),
        vx: (fromLeft ? 1 : -1) * (6 + Math.random() * 9),
        vy: -(10 + Math.random() * 12),
        w: 6 + Math.random() * 6,
        h: 8 + Math.random() * 8,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.35,
        color: colors[i % colors.length],
        life: 0
      });
    }
    cancelAnimationFrame(confettiRaf);
    const start = performance.now();
    (function frame(t) {
      cctx.clearRect(0, 0, W, H);
      let alive = false;
      parts.forEach(p => {
        p.vy += 0.35;
        p.vx *= 0.985;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vr;
        if (p.y < H + 40) alive = true;
        cctx.save();
        cctx.translate(p.x, p.y);
        cctx.rotate(p.rot);
        cctx.fillStyle = p.color;
        cctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.rot * 2)));
        cctx.restore();
      });
      if (alive && t - start < 5000) confettiRaf = requestAnimationFrame(frame);
      else cctx.clearRect(0, 0, W, H);
    })(start);
  }

  /* ---------------------------------------------------------
     Modal de resultado (com animação de suspense)
     --------------------------------------------------------- */
  const modal = $('#modal');
  let modalState = null;
  let lastFocus = null;

  /**
   * opts: { eyebrow, title, pool, results, style: 'list'|'balls', meta, animate, onAgain, copy, onReveal }
   */
  function openDraw(opts) {
    if (modal.hidden) lastFocus = document.activeElement;
    closeModal(true);
    const state = { opts, timers: [], revealed: false };
    modalState = state;

    $('#modalEyebrow').textContent = opts.eyebrow || 'Sorteando…';
    $('#modalTitulo').textContent = opts.title || ' ';
    $('#modalMeta').textContent = '';
    $('#modalActions').hidden = true;
    const winners = $('#modalWinners');
    winners.replaceChildren();
    winners.className = 'winners';
    const reel = $('#modalReel');
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    $('.modal-close', modal).focus();

    const animate = opts.animate && !prefersReducedMotion();
    if (!animate) {
      reel.hidden = true;
      reveal(state, false);
      return;
    }

    reel.hidden = false;
    reel.classList.add('spinning');
    const pool = opts.pool.length ? opts.pool : opts.results;
    const total = 2200;
    const startT = performance.now();
    let last = -1;
    (function step() {
      if (modalState !== state) return;
      const elapsed = performance.now() - startT;
      if (elapsed >= total) {
        reel.classList.remove('spinning');
        reveal(state, true);
        return;
      }
      // desacelera progressivamente
      const progress = elapsed / total;
      const delay = 40 + Math.pow(progress, 2.2) * 260;
      let idx = Math.floor(Math.random() * pool.length);
      if (pool.length > 1 && idx === last) idx = (idx + 1) % pool.length;
      last = idx;
      reel.textContent = pool[idx];
      state.timers.push(setTimeout(step, delay));
    })();
  }

  function reveal(state, animated) {
    if (state.revealed) return;
    state.revealed = true;
    const { opts } = state;
    const winners = $('#modalWinners');
    const reel = $('#modalReel');
    reel.hidden = true;
    $('#modalEyebrow').textContent = opts.results.length === 1 ? 'Resultado' : `${opts.results.length} resultados`;

    if (opts.style === 'balls') {
      winners.classList.add('balls');
      opts.results.forEach((r, i) => {
        const ball = el('span', { class: 'ball' + (opts.results.length === 1 ? ' single' : ''), text: r });
        ball.style.animationDelay = (animated ? Math.min(i * 120, 2400) : 0) + 'ms';
        winners.append(el('li', {}, ball));
      });
    } else {
      if (opts.results.length === 1) winners.classList.add('single');
      opts.results.forEach((r, i) => {
        const li = el('li', {}, [el('span', { class: 'pos', text: (i + 1) + 'º' }), el('span', { text: r })]);
        li.style.animationDelay = (animated ? Math.min(i * 180, 2400) : 0) + 'ms';
        winners.append(li);
      });
    }

    $('#modalMeta').textContent = opts.meta || '';
    $('#modalActions').hidden = false;
    if (opts.onReveal) opts.onReveal();
    confetti();
  }

  function closeModal(silent) {
    if (modalState) {
      modalState.timers.forEach(clearTimeout);
      // Garante que o resultado seja registrado mesmo se o modal for fechado antes do fim
      if (!modalState.revealed && modalState.opts.onReveal) {
        modalState.revealed = true;
        modalState.opts.onReveal();
      }
      modalState = null;
    }
    if (silent) return;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    modal.hidden = true;
    document.body.style.overflow = '';
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  $$('[data-close]', modal).forEach(b => b.addEventListener('click', () => closeModal()));
  $('#modalCopiar').addEventListener('click', () => {
    const o = modalState && modalState.opts;
    if (o) copyText(o.copy);
  });
  $('#modalNovamente').addEventListener('click', () => {
    const o = modalState && modalState.opts;
    if (o && o.onAgain) o.onAgain();
  });
  $('#modalTelaCheia').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else if (modal.requestFullscreen) modal.requestFullscreen().catch(() => toast('Tela cheia não suportada neste navegador'));
  });

  // Foco preso dentro do modal
  modal.addEventListener('keydown', e => {
    if (e.key !== 'Tab') return;
    const f = $$('button:not([hidden]):not(:disabled)', $('.modal-dialog')).filter(b => b.offsetParent !== null);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });

  /* ---------------------------------------------------------
     Helpers para os cartões de "último resultado"
     --------------------------------------------------------- */
  function renderListResult(container, title, items, meta, copy, style) {
    const body = [];
    if (title) body.push(el('p', { class: 'result-title', text: title }));
    if (style === 'balls') {
      const wrap = el('div', { class: 'number-balls' });
      items.forEach((n, i) => {
        const b = el('span', { class: 'ball' + (items.length === 1 ? ' single' : ''), text: n });
        b.style.animationDelay = Math.min(i * 40, 800) + 'ms';
        wrap.append(b);
      });
      body.push(wrap);
    } else {
      const ol = el('ol', { class: 'result-list' });
      items.forEach((n, i) => {
        const li = el('li', {}, [el('span', { class: 'pos', text: i + 1 }), el('span', { text: n })]);
        li.style.animationDelay = Math.min(i * 40, 800) + 'ms';
        ol.append(li);
      });
      body.push(ol);
    }
    body.push(el('p', { class: 'result-meta', text: meta }));
    const copyBtn = el('button', { class: 'btn btn-ghost btn-sm', type: 'button', text: 'Copiar resultado' });
    copyBtn.addEventListener('click', () => copyText(copy));
    body.push(el('div', { class: 'result-actions' }, copyBtn));
    container.replaceChildren(...body);
  }

  /* ---------------------------------------------------------
     Sorteio de nomes
     --------------------------------------------------------- */
  function drawNames() {
    let items = parseList($('#nomesLista').value);
    if ($('#nomesSemRepetir').checked) items = dedupe(items);
    if (items.length === 0) {
      toast('Adicione pelo menos um nome na lista');
      $('#nomesLista').focus();
      return;
    }
    let qtd = clampInt($('#nomesQtd').value, 1, items.length, 1);
    if (+$('#nomesQtd').value > items.length) {
      toast(`Só há ${plural(items.length, 'participante', 'participantes')} — sorteando todos`);
    }
    $('#nomesQtd').value = qtd;

    const results = sample(items, qtd);
    const title = $('#nomesTitulo').value.trim() || 'Sorteio de nomes';
    const date = now();
    const meta = `${plural(items.length, 'participante', 'participantes')} · ${fmtDate(date)}`;
    const copy = `${title}\n${results.map((r, i) => `${i + 1}º ${r}`).join('\n')}\n${meta}`;

    openDraw({
      eyebrow: 'Sorteando…',
      title,
      pool: items,
      results,
      style: 'list',
      meta,
      copy,
      animate: $('#nomesAnimacao').checked,
      onAgain: drawNames,
      onReveal() {
        renderListResult($('#nomesResultado'), title, results, meta, copy, 'list');
        addHistory('Nomes', title, results.join(', '));
        if ($('#nomesRemover').checked) {
          const lines = parseList($('#nomesLista').value);
          results.forEach(r => {
            const idx = lines.findIndex(l => l.toLocaleLowerCase('pt-BR') === r.toLocaleLowerCase('pt-BR'));
            if (idx >= 0) lines.splice(idx, 1);
          });
          setList('nomesLista', lines);
        }
      }
    });
  }
  $('#nomesSortear').addEventListener('click', drawNames);

  /* ---------------------------------------------------------
     Sorteio de números
     --------------------------------------------------------- */
  const MAX_NUMBERS = 10000;

  function numError(msg) {
    const e = $('#numErro');
    e.textContent = msg || '';
    e.hidden = !msg;
  }

  function drawNumbers() {
    const min = parseInt($('#numMin').value, 10);
    const max = parseInt($('#numMax').value, 10);
    let qtd = parseInt($('#numQtd').value, 10);
    const unique = $('#numSemRepetir').checked;

    if ([min, max, qtd].some(Number.isNaN)) return numError('Preencha todos os campos com números inteiros.');
    if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max)) return numError('Os números são grandes demais.');
    if (min > max) return numError('O valor "De" deve ser menor ou igual ao valor "Até".');
    if (qtd < 1) return numError('A quantidade deve ser pelo menos 1.');
    if (qtd > MAX_NUMBERS) return numError(`A quantidade máxima é ${fmtNum(MAX_NUMBERS)}.`);
    const range = max - min + 1;
    if (!Number.isSafeInteger(range)) return numError('O intervalo é grande demais.');
    if (unique && qtd > range) return numError(`Sem repetição, é possível sortear no máximo ${fmtNum(range)} números nesse intervalo.`);
    numError('');

    let results;
    if (!unique) {
      results = Array.from({ length: qtd }, () => randInt(min, max));
    } else if (range <= 200000 && qtd > range / 4) {
      // Fisher–Yates parcial sobre o intervalo completo
      const all = Array.from({ length: range }, (_, i) => min + i);
      results = sample(all, qtd);
    } else {
      const set = new Set();
      while (set.size < qtd) set.add(randInt(min, max));
      results = Array.from(set);
    }
    if ($('#numOrdenar').checked) results.sort((a, b) => a - b);

    const shown = results.map(fmtNum);
    const title = qtd === 1 ? `Número entre ${fmtNum(min)} e ${fmtNum(max)}` : `${fmtNum(qtd)} números entre ${fmtNum(min)} e ${fmtNum(max)}`;
    const date = now();
    const meta = `${unique ? 'Sem repetição' : 'Com repetição'} · ${fmtDate(date)}`;
    const copy = `${title}\n${shown.join(', ')}\n${meta}`;

    // Pool para a animação: números aleatórios no intervalo (visual apenas)
    const pool = Array.from({ length: 40 }, () => fmtNum(randInt(min, max)));

    openDraw({
      eyebrow: 'Sorteando…',
      title,
      pool,
      results: shown,
      style: 'balls',
      meta,
      copy,
      animate: $('#numAnimacao').checked,
      onAgain: drawNumbers,
      onReveal() {
        renderListResult($('#numResultado'), title, shown, meta, copy, 'balls');
        addHistory('Números', title, shown.join(', '));
      }
    });
  }
  $('#numSortear').addEventListener('click', drawNumbers);

  $$('[data-preset]').forEach(chip => {
    chip.addEventListener('click', () => {
      const [min, max, qtd, unique, sorted] = chip.dataset.preset.split(',');
      $('#numMin').value = min;
      $('#numMax').value = max;
      $('#numQtd').value = qtd;
      if (unique !== undefined) $('#numSemRepetir').checked = unique === '1';
      if (sorted !== undefined) $('#numOrdenar').checked = sorted === '1';
      numError('');
      saveFields();
    });
  });

  /* ---------------------------------------------------------
     Roleta
     --------------------------------------------------------- */
  const canvas = $('#roletaCanvas');
  const ctx = canvas.getContext('2d');
  const WHEEL_COLORS = ['#6366f1', '#ec4899', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ef4444', '#14b8a6', '#f97316', '#84cc16', '#06b6d4', '#d946ef'];
  let wheelRotation = 0;
  let spinning = false;

  const wheelItems = () => parseList($('#roletaLista').value);

  function segColor(i, n) {
    let c = WHEEL_COLORS[i % WHEEL_COLORS.length];
    // evita duas fatias vizinhas iguais na volta completa
    if (n > 1 && i === n - 1 && c === WHEEL_COLORS[0]) c = WHEEL_COLORS[(i + 1) % WHEEL_COLORS.length];
    return c;
  }

  function drawWheel() {
    const items = wheelItems();
    const size = canvas.width;
    const r = size / 2;
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.translate(r, r);

    if (!items.length) {
      ctx.beginPath();
      ctx.arc(0, 0, r - 8, 0, Math.PI * 2);
      ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--surface-2').trim() || '#eee';
      ctx.fill();
      ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--muted').trim() || '#888';
      ctx.font = '600 32px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Adicione opções', 0, -r * 0.38);
      ctx.restore();
      return;
    }

    const n = items.length;
    const seg = (Math.PI * 2) / n;
    const fontSize = Math.max(14, Math.min(40, 520 / Math.max(n, 6)));

    for (let i = 0; i < n; i++) {
      const start = wheelRotation + i * seg - Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, r - 8, start, start + seg);
      ctx.closePath();
      ctx.fillStyle = segColor(i, n);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.85)';
      ctx.lineWidth = n > 60 ? 1 : 3;
      ctx.stroke();

      // texto
      ctx.save();
      ctx.rotate(start + seg / 2);
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff';
      ctx.font = `700 ${fontSize}px Inter, system-ui, sans-serif`;
      ctx.shadowColor = 'rgba(0,0,0,.25)';
      ctx.shadowBlur = 4;
      const maxW = r * 0.62;
      let label = items[i];
      if (ctx.measureText(label).width > maxW) {
        while (label.length > 1 && ctx.measureText(label + '…').width > maxW) label = label.slice(0, -1);
        label += '…';
      }
      if (n <= 120) ctx.fillText(label, r - 34, 0);
      ctx.restore();
    }

    // aro externo
    ctx.beginPath();
    ctx.arc(0, 0, r - 6, 0, Math.PI * 2);
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.restore();
  }

  function indexAtPointer(rotation, n) {
    const seg = (Math.PI * 2) / n;
    const offset = ((-rotation) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
    return Math.floor(offset / seg) % n;
  }

  // Som de clique (Web Audio)
  let audioCtx = null;
  function tick() {
    if (!$('#roletaSom').checked) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type = 'square';
      o.frequency.value = 900;
      g.gain.setValueAtTime(0.04, audioCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.04);
      o.connect(g).connect(audioCtx.destination);
      o.start();
      o.stop(audioCtx.currentTime + 0.05);
    } catch (e) { /* sem áudio */ }
  }

  function spinWheel() {
    if (spinning) return;
    const items = wheelItems();
    if (items.length < 2) {
      toast('Adicione pelo menos 2 opções na roleta');
      $('#roletaLista').focus();
      return;
    }
    spinning = true;
    $('#roletaGirar').disabled = true;
    $('#roletaResultado').textContent = 'Girando…';

    const n = items.length;
    const seg = (Math.PI * 2) / n;
    const winner = randBelow(n);
    // posição dentro da fatia (evita bordas)
    const within = seg * (0.12 + (randBelow(1000) / 1000) * 0.76);
    const targetOffset = winner * seg + within;
    const TAU = Math.PI * 2;
    const current = ((wheelRotation % TAU) + TAU) % TAU;
    const desired = ((-targetOffset) % TAU + TAU) % TAU;
    let delta = desired - current;
    if (delta < 0) delta += TAU;
    const spins = 5 + randBelow(3);
    const start = wheelRotation;
    const end = wheelRotation + spins * TAU + delta;
    const duration = prefersReducedMotion() ? 300 : 5200 + randBelow(1200);
    const t0 = performance.now();
    let lastIdx = indexAtPointer(start, n);
    const ease = t => 1 - Math.pow(1 - t, 4);

    (function frame(t) {
      const p = Math.min(1, (t - t0) / duration);
      wheelRotation = start + (end - start) * ease(p);
      drawWheel();
      const idx = indexAtPointer(wheelRotation, n);
      if (idx !== lastIdx) { tick(); lastIdx = idx; }
      if (p < 1) return requestAnimationFrame(frame);

      wheelRotation = end % TAU;
      spinning = false;
      $('#roletaGirar').disabled = false;
      const name = items[winner];
      const res = $('#roletaResultado');
      res.replaceChildren(el('span', { class: 'winner-name', text: name }));
      confetti();
      addHistory('Roleta', 'Roleta', name);
      if ($('#roletaRemover').checked) {
        const rest = items.slice();
        rest.splice(winner, 1);
        setTimeout(() => setList('roletaLista', rest), 1400);
      }
    })(t0);
  }

  $('#roletaGirar').addEventListener('click', spinWheel);
  canvas.addEventListener('click', spinWheel);

  /* ---------------------------------------------------------
     Times
     --------------------------------------------------------- */
  const TEAM_COLORS = ['#4f46e5', '#db2777', '#d97706', '#059669', '#2563eb', '#7c3aed', '#dc2626', '#0d9488', '#ea580c', '#65a30d'];
  let lastTeamsText = '';

  function updateTimesLabel() {
    const mode = $('input[name="timesModo"]:checked').value;
    $('#timesValorLabel').textContent = mode === 'qtd' ? 'Número de times' : 'Pessoas por time';
  }
  $$('input[name="timesModo"]').forEach(r => r.addEventListener('change', updateTimesLabel));

  function timesError(msg) {
    const e = $('#timesErro');
    e.textContent = msg || '';
    e.hidden = !msg;
  }

  function drawTeams() {
    const people = dedupe(parseList($('#timesLista').value));
    if (people.length < 2) return timesError('Adicione pelo menos 2 participantes.');
    const mode = $('input[name="timesModo"]:checked').value;
    const val = parseInt($('#timesValor').value, 10);
    if (Number.isNaN(val) || val < 1) return timesError('Informe um valor válido.');
    let k = mode === 'qtd' ? val : Math.ceil(people.length / val);
    if (mode === 'qtd' && k > people.length) return timesError(`Não é possível formar ${k} times com ${people.length} participantes.`);
    if (k < 2 && mode === 'tam') return timesError('Com esse tamanho todos ficariam em um único time.');
    if (k < 1) k = 1;
    timesError('');

    const customNames = $('#timesNomes').value.split(',').map(s => s.trim()).filter(Boolean);
    const shuffled = shuffle(people);
    const teams = Array.from({ length: k }, (_, i) => ({ name: customNames[i] || `Time ${i + 1}`, members: [] }));
    // distribuição equilibrada; times com sobra também são escolhidos ao acaso
    const order = shuffle(teams.map((_, i) => i));
    shuffled.forEach((p, i) => teams[order[i % k]].members.push(p));

    const out = $('#timesResultado');
    const grid = el('div', { class: 'teams-grid' });
    teams.forEach((t, i) => {
      const card = el('div', { class: 'team' }, [
        el('div', { class: 'team-head', style: `background:${TEAM_COLORS[i % TEAM_COLORS.length]}` }, [
          el('span', { text: t.name }),
          el('small', { text: plural(t.members.length, 'pessoa', 'pessoas') })
        ]),
        el('ul', {}, t.members.map(m => el('li', { text: m })))
      ]);
      card.style.animationDelay = (i * 70) + 'ms';
      grid.append(card);
    });
    out.replaceChildren(grid, el('p', { class: 'result-meta', text: `${plural(people.length, 'participante', 'participantes')} em ${plural(k, 'time', 'times')} · ${fmtDate(now())}` }));
    $('#timesCopiar').hidden = false;

    lastTeamsText = teams.map(t => `${t.name}:\n${t.members.map(m => '• ' + m).join('\n')}`).join('\n\n');
    addHistory('Times', `${plural(k, 'time', 'times')}`, teams.map(t => `${t.name}: ${t.members.join(', ')}`).join(' | '));
    if (window.innerWidth <= 900) out.scrollIntoView({ behavior: 'smooth', block: 'start' });
    confetti();
  }
  $('#timesSortear').addEventListener('click', drawTeams);
  $('#timesCopiar').addEventListener('click', () => copyText(lastTeamsText));

  /* ---------------------------------------------------------
     Quem Leva o Quê? (divisão de comidas da ceia)
     --------------------------------------------------------- */
  const CEIA_SUGESTOES = ['Peru', 'Chester', 'Pernil', 'Bacalhoada', 'Arroz à grega', 'Farofa', 'Salpicão',
    'Maionese', 'Salada verde', 'Panetone', 'Rabanada', 'Pavê', 'Torta de sobremesa', 'Frutas', 'Castanhas',
    'Refrigerante', 'Suco', 'Vinho', 'Espumante', 'Gelo'];
  let lastCeiaText = '';

  function updateCeiaInfo() {
    const info = $('#ceiaInfo');
    if (!info) return;
    const p = dedupe(parseList($('#ceiaPessoas').value)).length;
    const c = dedupe(parseList($('#ceiaComidas').value)).length;
    if (!p || !c) { info.textContent = ''; return; }
    if (c === p) info.textContent = 'Cada pessoa vai levar exatamente 1 item.';
    else if (c > p) info.textContent = `Há mais itens que pessoas: alguns vão levar ${Math.ceil(c / p)} itens (a divisão fica o mais equilibrada possível).`;
    else info.textContent = 'Há mais pessoas que itens: alguns itens serão divididos entre duas ou mais pessoas.';
  }

  $('#ceiaSugestao').addEventListener('click', () => {
    const current = parseList($('#ceiaComidas').value);
    const merged = dedupe(current.concat(CEIA_SUGESTOES));
    setList('ceiaComidas', merged);
    toast('Sugestões adicionadas. Apague o que não quiser.');
  });

  function ceiaError(msg) {
    const e = $('#ceiaErro');
    e.textContent = msg || '';
    e.hidden = !msg;
  }

  function drawCeia() {
    const people = dedupe(parseList($('#ceiaPessoas').value));
    const foods = dedupe(parseList($('#ceiaComidas').value));
    if (!people.length) return ceiaError('Adicione pelo menos uma pessoa.');
    if (!foods.length) return ceiaError('Adicione pelo menos uma comida ou bebida.');
    ceiaError('');

    const ps = shuffle(people);
    const fs = shuffle(foods);
    const assign = new Map(ps.map(p => [p, []]));
    if (fs.length >= ps.length) {
      // cada pessoa recebe ao menos 1 item; sobras distribuídas de forma equilibrada
      fs.forEach((f, i) => assign.get(ps[i % ps.length]).push(f));
    } else {
      // todos os itens são cobertos; pessoas extras dividem itens com alguém
      ps.forEach((p, i) => assign.get(p).push(fs[i % fs.length]));
    }

    // conta quantas pessoas dividem cada item
    const shared = {};
    assign.forEach(items => items.forEach(f => { shared[f] = (shared[f] || 0) + 1; }));

    const ordered = people.filter(p => assign.has(p)); // mostra na ordem digitada
    const title = $('#ceiaTitulo').value.trim() || 'Ceia de Natal';
    const list = el('ol', { class: 'ceia-list' });
    ordered.forEach((p, i) => {
      const items = assign.get(p);
      const li = el('li', {}, [
        el('span', { class: 'ceia-avatar', text: p.charAt(0).toUpperCase(), style: `background:${TEAM_COLORS[i % TEAM_COLORS.length]}` }),
        el('div', {}, [
          el('div', { class: 'ceia-person', text: p }),
          el('div', { class: 'ceia-items' }, items.map(f => el('span', { class: 'ceia-item', text: shared[f] > 1 ? `${f} (dividido)` : f })))
        ])
      ]);
      li.style.animationDelay = Math.min(i * 60, 900) + 'ms';
      list.append(li);
    });
    $('#ceiaResultado').replaceChildren(
      el('p', { class: 'result-title', text: title }),
      list,
      el('p', { class: 'result-meta', text: `${plural(people.length, 'pessoa', 'pessoas')} · ${plural(foods.length, 'item', 'itens')} · ${fmtDate(now())}` })
    );
    $('#ceiaCopiar').hidden = false;

    lastCeiaText = `🎄 *${title}* 🎄\nQuem leva o quê:\n\n` +
      ordered.map(p => `• *${p}*: ${assign.get(p).map(f => shared[f] > 1 ? `${f} (dividido)` : f).join(', ')}`).join('\n');
    addHistory('Ceia', title, ordered.map(p => `${p}: ${assign.get(p).join(', ')}`).join(' | '));
    if (window.innerWidth <= 900) $('#ceiaResultado').scrollIntoView({ behavior: 'smooth', block: 'start' });
    confetti();
  }
  $('#ceiaSortear').addEventListener('click', drawCeia);
  $('#ceiaCopiar').addEventListener('click', () => copyText(lastCeiaText));

  /* ---------------------------------------------------------
     Amigo Secreto
     --------------------------------------------------------- */
  const AMIGO_KEY = 'Sorteador🎁';

  // Codifica o resultado no link de forma embaralhada (não fica legível só de olhar o link)
  function encodeToken(obj) {
    const bytes = new TextEncoder().encode(JSON.stringify(obj));
    const key = new TextEncoder().encode(AMIGO_KEY);
    const x = bytes.map((b, i) => b ^ key[i % key.length]);
    let bin = '';
    x.forEach(b => { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function decodeToken(tok) {
    const bin = atob(tok.replace(/-/g, '+').replace(/_/g, '/'));
    const key = new TextEncoder().encode(AMIGO_KEY);
    const x = Uint8Array.from(bin, (c, i) => c.charCodeAt(0) ^ key[i % key.length]);
    return JSON.parse(new TextDecoder().decode(x));
  }

  function amigoError(msg) {
    const e = $('#amigoErro');
    e.textContent = msg || '';
    e.hidden = !msg;
  }

  /** Gera pares (quem tira quem) sem auto-sorteio e respeitando restrições. */
  function secretSanta(people, forbidden) {
    const n = people.length;
    const ok = (a, b) => a !== b && !forbidden.has(a + '\u0000' + b);
    for (let attempt = 0; attempt < 20000; attempt++) {
      const perm = shuffle(people);
      if (people.every((p, i) => ok(p, perm[i]))) return people.map((p, i) => [p, perm[i]]);
    }
    // busca exaustiva (com backtracking) para casos muito restritos
    const order = shuffle(people);
    const used = new Set();
    const result = [];
    function bt(i) {
      if (i === n) return true;
      for (const cand of shuffle(people)) {
        if (used.has(cand) || !ok(order[i], cand)) continue;
        used.add(cand); result.push([order[i], cand]);
        if (bt(i + 1)) return true;
        used.delete(cand); result.pop();
      }
      return false;
    }
    return bt(0) ? result : null;
  }

  function amigoLink(token) {
    return location.href.split('#')[0] + '#amigo=' + token;
  }

  function renderAmigo(data) {
    const out = $('#amigoResultado');
    const list = el('ol', { class: 'amigo-list' });
    data.pairs.forEach(([giver, , token], i) => {
      const target = el('span', { class: 'amigo-target', text: '' });
      const ver = el('button', { class: 'btn btn-ghost btn-sm', type: 'button', text: 'Espiar', title: 'Mostrar quem esta pessoa tirou (spoiler!)' });
      ver.addEventListener('click', () => {
        if (target.textContent) { target.textContent = ''; ver.textContent = 'Espiar'; return; }
        target.textContent = '→ ' + decodeToken(token).r;
        ver.textContent = 'Esconder';
      });
      const copy = el('button', { class: 'btn btn-primary btn-sm', type: 'button', text: 'Copiar link' });
      copy.addEventListener('click', () => copyText(amigoMessage(giver, token)));
      const li = el('li', {}, [
        el('span', { class: 'amigo-name' }, [document.createTextNode(giver + ' '), target]),
        el('div', { class: 'amigo-actions' }, [ver, copy])
      ]);
      li.style.animationDelay = Math.min(i * 50, 800) + 'ms';
      list.append(li);
    });
    out.replaceChildren(
      el('p', { class: 'result-title', text: data.evento || 'Amigo secreto' }),
      list,
      el('p', { class: 'result-meta', text: `${plural(data.pairs.length, 'participante', 'participantes')} · ${fmtDate(new Date(data.time))} · Envie para cada pessoa apenas o link dela.` })
    );
    $('#amigoCopiarTodos').hidden = false;
  }

  function amigoMessage(giver, token) {
    return `🎁 Olá, ${giver}! Abra o link para descobrir seu amigo secreto:\n${amigoLink(token)}`;
  }

  function drawAmigo() {
    const people = dedupe(parseList($('#amigoLista').value));
    if (people.length < 3) return amigoError('O amigo secreto precisa de pelo menos 3 participantes.');

    const norm = s => s.toLocaleLowerCase('pt-BR');
    const byNorm = new Map(people.map(p => [norm(p), p]));
    const forbidden = new Set();
    const unknown = [];
    $('#amigoRestricoes').value.split(/\r?\n/).forEach(line => {
      const names = line.split(/[,;]| - /).map(s => s.trim()).filter(Boolean);
      if (names.length < 2) return;
      const real = names.map(nm => byNorm.get(norm(nm)) || (unknown.push(nm), null)).filter(Boolean);
      real.forEach(a => real.forEach(b => { if (a !== b) forbidden.add(a + '\u0000' + b); }));
    });
    if (unknown.length) return amigoError(`Nas restrições há nomes que não estão na lista: ${unknown.join(', ')}.`);

    const pairs = secretSanta(people, forbidden);
    if (!pairs) return amigoError('Não existe sorteio possível com essas restrições. Remova alguma.');
    amigoError('');

    const evento = $('#amigoEvento').value.trim();
    const valor = $('#amigoValor').value.trim();
    const dataEv = $('#amigoData').value.trim();
    const data = {
      evento, time: Date.now(),
      pairs: pairs.map(([d, r]) => [d, null, encodeToken({ e: evento, d, r, v: valor, t: dataEv })])
    };
    // ordem original para facilitar o envio
    data.pairs.sort((a, b) => people.indexOf(a[0]) - people.indexOf(b[0]));
    store.set('amigo', data);
    renderAmigo(data);
    addHistory('Amigo secreto', evento || 'Amigo secreto', `${plural(people.length, 'participante', 'participantes')} · resultado secreto`);
    if (window.innerWidth <= 900) $('#amigoResultado').scrollIntoView({ behavior: 'smooth', block: 'start' });
    confetti();
    toast('Sorteio feito! Agora envie a cada pessoa o link dela.');
  }
  $('#amigoSortear').addEventListener('click', drawAmigo);
  $('#amigoCopiarTodos').addEventListener('click', () => {
    const data = store.get('amigo', null);
    if (!data) return;
    copyText(data.pairs.map(([g, , t]) => `${g}: ${amigoLink(t)}`).join('\n'));
  });

  // Tela de revelação (quando alguém abre o link pessoal)
  function openReveal() {
    const m = /#amigo=([A-Za-z0-9_-]+)/.exec(location.hash);
    if (!m) return false;
    let info;
    try { info = decodeToken(m[1]); } catch (e) { toast('Link de amigo secreto inválido'); return false; }
    const rv = $('#revelar');
    $('#revelarEvento').textContent = info.e || 'Amigo secreto';
    $('#revelarOla').textContent = `Olá, ${info.d}!`;
    $('#revelarNome').hidden = true;
    $('#revelarBtn').hidden = false;
    $('#revelarOcultar').hidden = true;
    $('#revelarInstr').textContent = 'Confira se ninguém está olhando sua tela 👀';
    $('#revelarInfo').textContent = [info.v && `Valor: ${info.v}`, info.t && `Data: ${info.t}`].filter(Boolean).join(' · ');
    rv.hidden = false;
    document.body.style.overflow = 'hidden';
    $('#revelarBtn').onclick = () => {
      $('#revelarNome').textContent = info.r;
      $('#revelarNome').hidden = false;
      $('#revelarBtn').hidden = true;
      $('#revelarOcultar').hidden = false;
      $('#revelarInstr').textContent = 'Você tirou:';
      confetti();
    };
    $('#revelarBtn').focus();
    return true;
  }
  $('#revelarOcultar').addEventListener('click', () => {
    $('#revelarNome').hidden = true;
    $('#revelarBtn').hidden = false;
    $('#revelarOcultar').hidden = true;
    $('#revelarInstr').textContent = 'Confira se ninguém está olhando sua tela 👀';
  });
  $('#revelarFechar').addEventListener('click', () => {
    $('#revelar').hidden = true;
    document.body.style.overflow = '';
    window.history.replaceState(null, '', location.pathname + location.search);
  });
  window.addEventListener('hashchange', openReveal);

  /* ---------------------------------------------------------
     Moeda
     --------------------------------------------------------- */
  const coin = $('#coin');
  let coinDeg = 0;
  let coinBusy = false;
  const coinCount = store.get('coin', { cara: 0, coroa: 0 });

  function renderCoinStats() {
    $('#coinStats').textContent = `Cara: ${coinCount.cara} · Coroa: ${coinCount.coroa}`;
  }

  function flipCoin() {
    if (coinBusy) return;
    coinBusy = true;
    const isCoroa = randBelow(2) === 1;
    const currentlyCoroa = (coinDeg / 180) % 2 === 1;
    coinDeg += 1800 + (isCoroa !== currentlyCoroa ? 180 : 0);
    $('#coinResultado').innerHTML = '&nbsp;';
    coin.style.transform = `rotateY(${coinDeg}deg)`;
    const wait = prefersReducedMotion() ? 50 : 1650;
    setTimeout(() => {
      const r = isCoroa ? 'Coroa' : 'Cara';
      $('#coinResultado').textContent = r;
      coinCount[isCoroa ? 'coroa' : 'cara']++;
      store.set('coin', coinCount);
      renderCoinStats();
      addHistory('Moeda', 'Cara ou coroa', r);
      coinBusy = false;
    }, wait);
  }
  coin.addEventListener('click', flipCoin);
  $('#coinJogar').addEventListener('click', flipCoin);
  $('#coinZerar').addEventListener('click', () => {
    coinCount.cara = 0; coinCount.coroa = 0;
    store.set('coin', coinCount);
    renderCoinStats();
  });

  /* ---------------------------------------------------------
     Dados
     --------------------------------------------------------- */
  const PIPS = {
    1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9]
  };

  function dieNode(value, faces) {
    const d = el('div', { class: 'die', 'aria-label': `Dado: ${value}` });
    if (faces === 6) {
      const pips = el('div', { class: 'pips' });
      for (let c = 1; c <= 9; c++) {
        const cell = el('span');
        if (PIPS[value].includes(c)) cell.className = 'pip';
        cell.style.gridArea = `${Math.ceil(c / 3)} / ${((c - 1) % 3) + 1}`;
        pips.append(cell);
      }
      d.append(pips);
    } else {
      d.textContent = value;
    }
    return d;
  }

  let diceBusy = false;
  function rollDice() {
    if (diceBusy) return;
    const qtd = clampInt($('#dadosQtd').value, 1, 10, 1);
    $('#dadosQtd').value = qtd;
    const faces = parseInt($('#dadosFaces').value, 10);
    const values = Array.from({ length: qtd }, () => randInt(1, faces));
    const area = $('#dadosArea');
    diceBusy = true;

    const finish = () => {
      area.replaceChildren(...values.map(v => {
        const n = dieNode(v, faces);
        n.classList.add('rolling');
        return n;
      }));
      const sum = values.reduce((a, b) => a + b, 0);
      $('#dadosSoma').textContent = qtd > 1 ? `Soma: ${sum}` : `D${faces}`;
      addHistory('Dados', `${qtd}× D${faces}`, qtd > 1 ? `${values.join(' + ')} = ${sum}` : String(values[0]));
      diceBusy = false;
    };

    if (prefersReducedMotion()) return finish();
    let frames = 0;
    (function shuffleFrame() {
      area.replaceChildren(...Array.from({ length: qtd }, () => dieNode(1 + Math.floor(Math.random() * faces), faces)));
      if (++frames < 8) setTimeout(shuffleFrame, 60);
      else finish();
    })();
  }
  $('#dadosRolar').addEventListener('click', rollDice);

  /* ---------------------------------------------------------
     Atalhos de teclado
     --------------------------------------------------------- */
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !modal.hidden) { closeModal(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      if (!modal.hidden) { if (!$('#modalActions').hidden) $('#modalNovamente').click(); return; }
      ({ nomes: drawNames, numeros: drawNumbers, roleta: spinWheel, times: drawTeams, ceia: drawCeia, amigo: drawAmigo, moeda: flipCoin })[activeTab]();
    }
  });

  /* ---------------------------------------------------------
     Inicialização
     --------------------------------------------------------- */
  loadFields();
  updateCounters();
  updateTimesLabel();
  renderHistory();
  renderCoinStats();
  selectTab(store.get('tab', 'nomes'));
  const savedAmigo = store.get('amigo', null);
  if (savedAmigo && savedAmigo.pairs) renderAmigo(savedAmigo);
  openReveal();
  drawWheel();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(drawWheel);
  window.addEventListener('resize', () => { if (activeTab === 'roleta') drawWheel(); });
})();
