/* =====================================================================
   mark-timeline.js — « 🕒 Repères par ligne » (fenêtre d'édition)
   ---------------------------------------------------------------------
   Panneau repliable, une ligne par ligne de paroles : temps du repère, source
   (🏷 manuel · 📥 LRC · 📏 accords · 🎤 mot à mot · aucun), et pour chaque ligne :
     ▶  écouter à partir d'1 s avant le repère
     −/+ décaler du « pas » choisi (0,05 / 0,1 / 0,5 / 1 s)
     ⏱  caler le début de la ligne sur l'instant courant du MP3
     ✕  supprimer le repère
   Cliquer sur le texte d'une ligne place le curseur de l'éditeur dessus ET y
   positionne le prochain « 🏷 Marquer ligne ». La ligne en cours de lecture est
   surlignée. Les lignes dont le temps est antérieur à la ligne précédente sont
   signalées ⚠. « ↶ Annuler » annule les modifications faites depuis ce panneau.

   Les données restent dans App.wordMarkLines (rien n'est dupliqué) ; les
   opérations passent par App._setLineStartTime / _clearLineMarks / _lineStartTime.
   ===================================================================== */
(function () {
    'use strict';

    const panel = document.getElementById('editor-panel');
    const textarea = document.getElementById('song-editor');
    if (!panel || !textarea) return;
    const audio = () => document.getElementById('hiddenAudioPlayer');
    const app = () => window.App;

    const SOURCE_LABEL = {
        word:  { icon: '🎤', text: 'minutée mot à mot' },
        mline: { icon: '🏷', text: 'marquée à la main (ligne)' },
        line:  { icon: '📏', text: 'déduite des accords' },
        lrc:   { icon: '📥', text: 'importée du LRC' },
        none:  { icon: '·',  text: 'aucun repère' },
    };

    // ---------------- préférences ----------------
    const store = {
        get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (_) { return d; } },
        set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} },
    };
    let step = parseFloat(store.get('mtlStep', '0.1')) || 0.1;

    // ---------------- DOM ----------------
    const details = document.createElement('details');
    details.id = 'markTimeline';
    details.className = 'mtl';
    details.open = store.get('mtlOpen', '0') === '1';
    details.innerHTML =
        '<summary>🕒 Repères par ligne <span class="mtl-summary-info" id="mtlSummary"></span></summary>' +
        '<div class="mtl-head">' +
        '  <label>Pas <select id="mtlStep">' +
        '    <option value="0.05">0,05 s</option><option value="0.1">0,1 s</option>' +
        '    <option value="0.5">0,5 s</option><option value="1">1 s</option></select></label>' +
        '  <button type="button" id="mtlUndo" disabled title="Annuler la dernière modification faite depuis cette liste">↶ Annuler</button>' +
        '  <span class="mtl-msg" id="mtlMsg" aria-live="polite"></span>' +
        '</div>' +
        '<div class="mtl-list" id="mtlList" role="list"></div>';
    const legend = panel.querySelector('.highlight-legend');
    panel.insertBefore(details, legend || textarea);

    const listEl = details.querySelector('#mtlList');
    const summaryEl = details.querySelector('#mtlSummary');
    const msgEl = details.querySelector('#mtlMsg');
    const undoBtn = details.querySelector('#mtlUndo');
    const stepSel = details.querySelector('#mtlStep');
    stepSel.value = String(step);
    if (stepSel.value !== String(step)) { step = 0.1; stepSel.value = '0.1'; }

    // ---------------- utilitaires ----------------
    const fmt = t => {
        if (t === null || t === undefined) return '—';
        const m = Math.floor(t / 60);
        return m + ':' + (t - m * 60).toFixed(1).padStart(4, '0');
    };
    const say = text => { msgEl.textContent = text || ''; };
    const audioReady = () => { const a = audio(); return !!(a && a.src && a.src !== location.href && a.readyState >= 1); };
    const owner = () => (app() && app().editingFile) || '__new__';

    // ---------------- annulation ----------------
    const undoStack = [];
    let undoOwner = null;
    function pushUndo() {
        if (undoOwner !== owner()) { undoStack.length = 0; undoOwner = owner(); }
        undoStack.push(JSON.stringify(app().wordMarkLines || []));
        if (undoStack.length > 30) undoStack.shift();
        undoBtn.disabled = false;
    }
    function undo() {
        if (!undoStack.length || !app()) return;
        app().wordMarkLines = JSON.parse(undoStack.pop());
        undoBtn.disabled = undoStack.length === 0;
        app()._updateMarkingHint && app()._updateMarkingHint();
        say('↶ Modification annulée.');
        render(true);
    }
    undoBtn.addEventListener('click', undo);

    // ---------------- calcul des lignes ----------------
    let rows = [];
    function compute() {
        const A = app();
        const content = textarea.value;
        const starts = A._lineStartsOf(A._extractAllWords(content));
        const byLine = new Map();
        (A.wordMarkLines || []).forEach(m => {
            if (!byLine.has(m.lineIndex)) byLine.set(m.lineIndex, []);
            byLine.get(m.lineIndex).push(m);
        });
        const known = new Set(starts.map(s => s.lineIndex));
        let orphans = 0;
        byLine.forEach((ms, l) => { if (!known.has(l)) orphans += ms.length; });

        let prev = null;
        rows = starts.map(w => {
            const ms = byLine.get(w.lineIndex) || [];
            let time = null, kind = 'none';
            if (ms.length) {
                time = Math.min(...ms.map(m => m.time));
                kind = ms.some(m => !m.source) ? 'word'
                     : ms.some(m => m.source === 'mline') ? 'mline'
                     : ms.some(m => m.source === 'line') ? 'line' : 'lrc';
            }
            const warn = time !== null && prev !== null && time < prev - 0.001;
            if (time !== null) prev = time;
            return { lineIndex: w.lineIndex, time, kind, warn, label: A._lineLabel(content, w.lineIndex), word: w };
        });
        return { rows, orphans };
    }

    // ---------------- rendu ----------------
    let lastSig = null;
    function signature() {
        const A = app();
        return textarea.value + '\u0001' +
            JSON.stringify((A.wordMarkLines || []).map(m => [m.lineIndex, m.time, m.source || '']));
    }

    function render(force) {
        if (!app() || typeof app()._lineStartsOf !== 'function') return;
        const sig = signature();
        if (!force && sig === lastSig) return;
        lastSig = sig;

        const { rows: rs, orphans } = compute();
        listEl.textContent = '';
        const frag = document.createDocumentFragment();
        const counts = { word: 0, mline: 0, line: 0, lrc: 0, none: 0 };
        let warns = 0;

        rs.forEach(r => {
            counts[r.kind]++;
            if (r.warn) warns++;
            const row = document.createElement('div');
            row.className = 'mtl-row mtl-' + r.kind + (r.warn ? ' mtl-warn' : '');
            row.dataset.line = String(r.lineIndex);
            row.setAttribute('role', 'listitem');

            const num = document.createElement('span');
            num.className = 'mtl-num'; num.textContent = String(r.lineIndex + 1);

            const label = document.createElement('button');
            label.type = 'button'; label.className = 'mtl-label'; label.dataset.act = 'goto';
            label.textContent = r.label || '…';
            label.title = 'Aller à cette ligne dans l\'éditeur (et y placer le prochain « 🏷 Marquer ligne »)';

            const time = document.createElement('span');
            time.className = 'mtl-time'; time.textContent = fmt(r.time);
            if (r.warn) time.title = '⚠ Ce repère est antérieur à celui de la ligne précédente';

            const badge = document.createElement('span');
            badge.className = 'mtl-badge';
            badge.textContent = SOURCE_LABEL[r.kind].icon + (r.warn ? '⚠' : '');
            badge.title = SOURCE_LABEL[r.kind].text;

            const acts = document.createElement('span');
            acts.className = 'mtl-actions';
            const mk = (act, text, title, needsMark) => {
                const b = document.createElement('button');
                b.type = 'button'; b.dataset.act = act; b.textContent = text; b.title = title;
                if (needsMark && r.time === null) b.disabled = true;
                acts.appendChild(b);
            };
            mk('play',  '▶', 'Écouter à partir d\'1 s avant ce repère', true);
            mk('minus', '−', 'Avancer le repère plus tôt (− pas)', true);
            mk('plus',  '+', 'Reculer le repère plus tard (+ pas)', true);
            mk('now',   '⏱', 'Caler le début de cette ligne sur l\'instant courant du MP3', false);
            mk('del',   '✕', 'Supprimer le repère de cette ligne', true);

            row.append(num, label, time, badge, acts);
            frag.appendChild(row);
        });
        listEl.appendChild(frag);

        const marked = rs.length - counts.none;
        summaryEl.textContent = rs.length
            ? `${marked}/${rs.length} lignes` +
              (counts.mline ? ` · 🏷${counts.mline}` : '') + (counts.lrc ? ` · 📥${counts.lrc}` : '') +
              (counts.line ? ` · 📏${counts.line}` : '') + (counts.word ? ` · 🎤${counts.word}` : '') +
              (warns ? ` · ⚠${warns}` : '') + (orphans ? ` · ${orphans} repère(s) orphelin(s)` : '')
            : 'aucune ligne de paroles';
        currentLine = null;
        highlightCurrent(true);
    }

    // ---------------- ligne en cours de lecture ----------------
    let currentLine = null;
    function highlightCurrent(forceScroll) {
        const a = audio();
        if (!a || !details.open) return;
        const t = a.currentTime;
        let cur = null;
        // Ligne dont le repère est le plus récent sans dépasser la position de lecture
        // (robuste si des repères sont dans le désordre).
        for (const r of rows) {
            if (r.time !== null && r.time <= t + 0.0001 && (cur === null || r.time >= cur.time)) cur = r;
        }
        const line = cur ? cur.lineIndex : null;
        if (line === currentLine && !forceScroll) return;
        currentLine = line;
        listEl.querySelectorAll('.mtl-current').forEach(el => el.classList.remove('mtl-current'));
        if (line === null) return;
        const el = listEl.querySelector('.mtl-row[data-line="' + line + '"]');
        if (!el) return;
        el.classList.add('mtl-current');
        if (!a.paused) { // défile dans le panneau seulement (jamais la page)
            if (el.offsetTop < listEl.scrollTop || el.offsetTop + el.offsetHeight > listEl.scrollTop + listEl.clientHeight) {
                listEl.scrollTop = Math.max(0, el.offsetTop - listEl.clientHeight / 3);
            }
        }
    }
    const a0 = audio();
    if (a0) a0.addEventListener('timeupdate', () => highlightCurrent(false));

    // ---------------- actions ----------------
    function afterEdit(text) {
        app()._updateMarkingHint && app()._updateMarkingHint();
        say(text);
        render(true);
    }

    function gotoLine(line) {
        const A = app();
        const lines = textarea.value.split('\n');
        let pos = 0;
        for (let i = 0; i < line; i++) pos += lines[i].length + 1;
        textarea.focus();
        textarea.setSelectionRange(pos, pos);
        const lh = parseFloat(getComputedStyle(textarea).lineHeight) || (parseFloat(getComputedStyle(textarea).fontSize) || 13) * 1.4;
        textarea.scrollTop = Math.max(0, line * lh - textarea.clientHeight / 3);
        // Le prochain « 🏷 Marquer ligne » partira de cette ligne
        A._lineMarkOwner = A.editingFile || '__new__';
        A._lineMarkNextLine = line;
        const r = rows.find(x => x.lineIndex === line);
        if (r) A._highlightNextWord(r.word);
        say(`🏷 Prochaine ligne à marquer : « ${r ? r.label : ''} » (ligne ${line + 1}).`);
    }

    listEl.addEventListener('click', e => {
        const btn = e.target.closest('[data-act]');
        if (!btn || btn.disabled) return;
        const rowEl = btn.closest('.mtl-row');
        if (!rowEl) return;
        const A = app();
        const line = Number(rowEl.dataset.line);
        const act = btn.dataset.act;
        const t = A._lineStartTime(line);

        if (act === 'goto') { gotoLine(line); return; }

        if (act === 'play') {
            const a = audio();
            const hasSrc = !!(a && a.src && a.src !== location.href);
            if (!hasSrc) { A.showError('Chargez le MP3 (bouton « Ouvrir MP3 ») avant d\'écouter.'); return; }
            const at = Math.max(0, t - 1);
            try { a.currentTime = at; } catch (_) {}
            // Avec récupération automatique si le lecteur a perdu son MP3 (longue inactivité…)
            const p = (typeof A._playMp3WithRecovery === 'function')
                ? A._playMp3WithRecovery({ at })
                : a.play();
            Promise.resolve(p).catch(err => { if (err.name !== 'AbortError') A.showError('Lecture impossible : ' + err.message); });
            return;
        }

        if (act === 'minus' || act === 'plus') {
            if (t === null) return;
            pushUndo();
            const nt = Math.max(0, t + (act === 'plus' ? step : -step));
            A._setLineStartTime(line, nt);
            afterEdit(`Ligne ${line + 1} : ${fmt(t)} → ${fmt(nt)}`);
            return;
        }

        if (act === 'now') {
            if (!audioReady()) { A.showError('Chargez le MP3 (bouton « Ouvrir MP3 ») pour caler sur l\'instant courant.'); return; }
            pushUndo();
            const nt = audio().currentTime;
            A._setLineStartTime(line, nt);
            afterEdit(`Ligne ${line + 1} calée sur ${fmt(nt)}` + (t !== null ? ` (avant : ${fmt(t)})` : ''));
            return;
        }

        if (act === 'del') {
            const precise = (A.wordMarkLines || []).some(w => w.lineIndex === line && !w.source);
            if (precise && !confirm('Cette ligne est minutée mot à mot (🎤).\n\nSupprimer tous ses repères ?')) return;
            pushUndo();
            const n = A._clearLineMarks(line);
            afterEdit(`Ligne ${line + 1} : ${n} repère(s) supprimé(s).`);
        }
    });

    stepSel.addEventListener('change', () => { step = parseFloat(stepSel.value) || 0.1; store.set('mtlStep', String(step)); });

    // ---------------- cycle de vie ----------------
    details.addEventListener('toggle', () => {
        store.set('mtlOpen', details.open ? '1' : '0');
        if (details.open) render(true);
    });
    // app.js modifie wordMarkLines par programme (marquage, import, remappage…) : un contrôle léger
    // toutes les 400 ms (uniquement panneau ouvert) garde la liste à jour sans toucher à ces fonctions.
    setInterval(() => { if (details.open && !document.hidden) render(false); }, 400);
    // Résumé visible même panneau fermé (mise à jour plus rare)
    setInterval(() => { if (!details.open && !document.hidden) render(false); }, 1500);
    render(true);
})();
