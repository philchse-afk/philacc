/* =====================================================================
   editor-menus.js — Marquage unifié dans la fenêtre d'édition
   ---------------------------------------------------------------------
   Remplace, à l'écran, les groupes « Marquage accords » (3 boutons) et
   « Marquage paroles » (7 boutons) par UN groupe :

     [ ⏱ Accords | 🎤 Mots | 🏷 Lignes ]        ← choix du type de marquage
     [ ● MARQUER (M) ] [ ▶ Au curseur ] [ ⋯ Plus ▾ ]

   - ● MARQUER déclenche le bouton de marquage du mode choisi (raccourci : touche M,
     hors champ de saisie) ; ▶ Au curseur reprend le marquage du même mode à la ligne
     du curseur ; ⋯ Plus propose les actions complémentaires DU MODE CHOISI :
         Accords → ⏱⚡ Marquer (auto BPM)
         Mots    → [|] Séparateur de syllabe
         Lignes  → 📏 Lignes depuis les accords, 📥 Importer un LRC
   - Aucune logique de app.js n'est modifiée : les boutons d'origine restent dans le DOM
     (masqués) et sont simplement cliqués par programme. Les zones d'état
     (karaokeTimerDisplay / wordTimerDisplay) sont DÉPLACÉES telles quelles dans le
     nouveau groupe (mêmes id), donc app.js continue de les alimenter.
   - Si un bouton attendu est introuvable, rien n'est modifié (ancienne barre intacte).
   ===================================================================== */
(function () {
    'use strict';

    const $ = id => document.getElementById(id);
    const panel = $('editor-panel');
    if (!panel) return;

    const MODES = {
        accords: { icon: '⏱', label: 'Accords', main: 'markTimestampBtn',     resume: 'resumeChordFromCursorBtn', status: 'karaokeTimerDisplay',
                   tip: 'Marquer l\'instant de chaque ACCORD (alimente le karaoké « Accords »).' },
        mots:    { icon: '🎤', label: 'Mots',    main: 'markWordTimestampBtn', resume: 'resumeWordFromCursorBtn',  status: 'wordTimerDisplay',
                   tip: 'Marquer l\'instant de chaque MOT ou syllabe des paroles (karaoké « Paroles », surlignage mot par mot).' },
        lignes:  { icon: '🏷', label: 'Lignes',  main: 'markLineManualBtn',    resume: 'resumeLineFromCursorBtn',  status: 'wordTimerDisplay',
                   tip: 'Marquer le DÉBUT de chaque ligne de paroles (karaoké « Paroles », ligne entière). Prioritaire sur l\'import LRC.' },
    };
    // Actions complémentaires proposées par « ⋯ Plus », selon le mode choisi
    const MENU = {
        accords: [ { id: 'markTimestampAutoBtn',   label: '⏱⚡ Marquer (auto BPM)' } ],
        mots:    [ { id: 'insertSyllableSepBtn',   label: '[|] Séparateur de syllabe' } ],
        lignes:  [ { id: 'markLinesFromChordsBtn', label: '📏 Lignes depuis les accords' },
                   { id: 'importLRCBtn',           label: '📥 Importer un LRC…' } ],
    };

    // Tout doit être présent, sinon on ne touche à rien
    const needed = [];
    Object.values(MODES).forEach(m => needed.push(m.main, m.resume, m.status));
    Object.values(MENU).forEach(list => list.forEach(m => needed.push(m.id)));
    if (needed.some(id => !$(id))) return;

    const groupAcc = $('markTimestampBtn').closest('.toolbar-group');
    const groupWords = $('markWordTimestampBtn').closest('.toolbar-group');
    if (!groupAcc || !groupWords || !groupAcc.parentNode) return;

    // ---------------- préférences ----------------
    const store = {
        get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (_) { return d; } },
        set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} },
    };
    let mode = store.get('edmMode', 'mots');
    if (!MODES[mode]) mode = 'mots';

    // ---------------- construction du groupe ----------------
    const group = document.createElement('div');
    group.className = 'toolbar-group edm-group';
    group.id = 'edmGroup';

    const label = document.createElement('div');
    label.className = 'toolbar-group-label';
    label.textContent = 'Marquage';
    label.title = 'Choisissez le type de marquage, lancez le MP3, puis appuyez sur ● MARQUER (touche M) à chaque repère. ' +
                  '« ▶ Au curseur » reprend à la ligne du curseur ; « ⋯ Plus » propose les actions complémentaires du mode choisi.';

    const modesEl = document.createElement('div');
    modesEl.className = 'edm-modes';
    modesEl.setAttribute('role', 'radiogroup');
    modesEl.setAttribute('aria-label', 'Type de marquage');
    const modeBtns = {};
    Object.keys(MODES).forEach(k => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'edm-mode edm-mode--' + k;
        b.dataset.mode = k;
        b.setAttribute('role', 'radio');
        b.textContent = MODES[k].icon + ' ' + MODES[k].label;
        b.title = MODES[k].tip;
        modeBtns[k] = b;
        modesEl.appendChild(b);
    });

    const actions = document.createElement('div');
    actions.className = 'edm-actions';

    const markBtn = document.createElement('button');
    markBtn.type = 'button'; markBtn.id = 'edmMark'; markBtn.className = 'edm-mark';
    const markTxt = document.createElement('span');
    const kbd = document.createElement('kbd');
    kbd.textContent = 'M';
    markBtn.append(markTxt, kbd);

    const resumeBtn = document.createElement('button');
    resumeBtn.type = 'button'; resumeBtn.id = 'edmResume'; resumeBtn.className = 'edm-secondary';
    resumeBtn.textContent = '▶ Au curseur';

    const moreBtn = document.createElement('button');
    moreBtn.type = 'button'; moreBtn.id = 'edmMore'; moreBtn.className = 'edm-secondary';
    moreBtn.setAttribute('aria-haspopup', 'menu'); moreBtn.setAttribute('aria-expanded', 'false');
    moreBtn.textContent = '⋯ Plus ▾';

    actions.append(markBtn, resumeBtn, moreBtn);

    const statuses = document.createElement('div');
    statuses.className = 'edm-statuses';
    const statusAcc = $('karaokeTimerDisplay');
    const statusWords = $('wordTimerDisplay');
    statuses.append(statusAcc, statusWords); // déplacés (mêmes éléments, mêmes id)

    group.append(label, modesEl, actions, statuses);
    groupAcc.parentNode.insertBefore(group, groupAcc);
    groupAcc.classList.add('edm-source-hidden');
    groupWords.classList.add('edm-source-hidden');

    // ---------------- mode ----------------
    function flash(el) {
        el.classList.add('edm-flash');
        setTimeout(() => el.classList.remove('edm-flash'), 160);
    }

    function setMode(k, persist) {
        mode = k;
        if (persist) store.set('edmMode', k);
        group.dataset.mode = k;
        Object.keys(modeBtns).forEach(m => modeBtns[m].setAttribute('aria-checked', m === k ? 'true' : 'false'));
        markTxt.textContent = '● MARQUER';
        const mainOrig = $(MODES[k].main), resumeOrig = $(MODES[k].resume);
        markBtn.title = (mainOrig.title || '') + '\n\nRaccourci clavier : touche M (hors champ de saisie).';
        resumeBtn.title = resumeOrig.title || '';
        moreBtn.title = 'Actions complémentaires du mode ' + MODES[k].label + ' : ' +
                        MENU[k].map(it => it.label.replace(/…$/, '')).join(' ; ');
        closeMenu(false); // le contenu du menu dépend du mode
        // La zone d'état du mode actif passe en premier
        statusAcc.style.order = MODES[k].status === 'karaokeTimerDisplay' ? '0' : '1';
        statusWords.style.order = MODES[k].status === 'wordTimerDisplay' ? '0' : '1';
        syncDisabled();
    }

    function syncDisabled() {
        markBtn.disabled = $(MODES[mode].main).disabled;
        resumeBtn.disabled = $(MODES[mode].resume).disabled;
    }

    Object.keys(modeBtns).forEach(k => modeBtns[k].addEventListener('click', () => setMode(k, true)));
    // Navigation clavier du groupe radio (← →)
    modesEl.addEventListener('keydown', e => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        const keys = Object.keys(MODES);
        const i = keys.indexOf(mode);
        const next = keys[(i + (e.key === 'ArrowRight' ? 1 : keys.length - 1)) % keys.length];
        e.preventDefault();
        setMode(next, true);
        modeBtns[next].focus();
    });

    function doMark() {
        const orig = $(MODES[mode].main);
        if (orig.disabled) return;
        flash(markBtn);
        orig.click();
    }
    markBtn.addEventListener('click', doMark);
    resumeBtn.addEventListener('click', () => { const o = $(MODES[mode].resume); if (!o.disabled) o.click(); });

    // ---------------- raccourci clavier M ----------------
    document.addEventListener('keydown', e => {
        if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.key !== 'm' && e.key !== 'M') return;
        const t = e.target;
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
        if (!panel.offsetParent) return;          // éditeur non affiché
        e.preventDefault();
        doMark();
    });

    // ---------------- menu « Plus » ----------------
    let menuEl = null;
    function closeMenu(focusBack) {
        if (!menuEl) return;
        menuEl.remove(); menuEl = null;
        moreBtn.setAttribute('aria-expanded', 'false');
        if (focusBack) moreBtn.focus();
    }
    function openMenu(viaKeyboard) {
        closeMenu(false);
        const menu = document.createElement('div');
        menu.className = 'sb-menu';
        menu.setAttribute('role', 'menu');
        MENU[mode].forEach(it => {
            const orig = $(it.id);
            const b = document.createElement('button');
            b.type = 'button'; b.className = 'sb-menu-item'; b.setAttribute('role', 'menuitem');
            b.disabled = !!orig.disabled;
            if (orig.title) b.title = orig.title;
            const txt = document.createElement('span');
            txt.textContent = it.label;
            b.appendChild(txt);
            b.addEventListener('click', () => { closeMenu(false); if (!orig.disabled) orig.click(); });
            menu.appendChild(b);
        });
        document.body.appendChild(menu);
        const r = moreBtn.getBoundingClientRect();
        menu.style.minWidth = Math.max(r.width, 220) + 'px';
        const mw = menu.offsetWidth, mh = menu.offsetHeight, m = 8;
        menu.style.left = Math.min(Math.max(m, r.left), Math.max(m, window.innerWidth - mw - m)) + 'px';
        let top = r.bottom + 4;
        if (top + mh > window.innerHeight - m) top = Math.max(m, r.top - mh - 4);
        menu.style.top = top + 'px';
        moreBtn.setAttribute('aria-expanded', 'true');
        menuEl = menu;
        if (viaKeyboard) { const f = menu.querySelector('.sb-menu-item:not(:disabled)'); if (f) f.focus(); }
    }
    moreBtn.addEventListener('click', e => { if (menuEl) closeMenu(false); else openMenu(e.detail === 0); });
    moreBtn.addEventListener('keydown', e => {
        if (e.key === 'ArrowDown' && !menuEl) { e.preventDefault(); e.stopPropagation(); openMenu(true); }
    });
    document.addEventListener('pointerdown', e => {
        if (menuEl && !menuEl.contains(e.target) && !moreBtn.contains(e.target)) closeMenu(false);
    }, true);
    document.addEventListener('keydown', e => {
        if (!menuEl) return;
        const items = Array.from(menuEl.querySelectorAll('.sb-menu-item:not(:disabled)'));
        const i = items.indexOf(document.activeElement);
        const at = k => { if (items.length) items[(k + items.length) % items.length].focus(); };
        if (e.key === 'Escape')         { e.preventDefault(); closeMenu(true); }
        else if (e.key === 'ArrowDown') { e.preventDefault(); at(i + 1); }
        else if (e.key === 'ArrowUp')   { e.preventDefault(); at(i < 0 ? items.length - 1 : i - 1); }
        else if (e.key === 'Home')      { e.preventDefault(); at(0); }
        else if (e.key === 'End')       { e.preventDefault(); at(items.length - 1); }
        else if (e.key === 'Tab')       { closeMenu(false); }
    });
    window.addEventListener('resize', () => closeMenu(false));

    // ---------------- init ----------------
    setMode(mode, false);
    setInterval(() => { if (!document.hidden) syncDisabled(); }, 500);
})();
