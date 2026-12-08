/* =====================================================================
   sidebar-menus.js — Menus déroulants de la barre latérale
   ---------------------------------------------------------------------
   Remplace, à l'écran, les groupes de radios (Étude, Karaoké, PDF, piste MP3)
   par des "boutons scindés" [ action ][ choix ▾ ], et regroupe les boutons
   "Ouvrir GP / MP4 / PDF" dans un seul menu "Ouvrir ▾".

   Aucune logique de app.js n'est modifiée : les radios et boutons d'origine
   restent dans le DOM (masqués) et restent la source de vérité. Les menus les
   pilotent (checked + événement "change", ou .click()) et reflètent leur état
   (choix courant, éléments désactivés).
   Si ce script ne se charge pas, l'ancienne barre latérale reste intacte.
   ===================================================================== */
(function () {
    'use strict';

    const sidebar = document.getElementById('sidebar');
    if (!sidebar) return;

    // -----------------------------------------------------------------
    // Menu flottant unique (ajouté à <body> : pas coupé par le scroll de la sidebar)
    // -----------------------------------------------------------------
    const state = { menu: null, anchor: null, trigger: null };

    function closeMenu(focusTrigger) {
        if (!state.menu) return;
        const trigger = state.trigger;
        state.menu.remove();
        if (trigger) trigger.setAttribute('aria-expanded', 'false');
        state.menu = state.anchor = state.trigger = null;
        if (focusTrigger && trigger && !trigger.disabled) trigger.focus();
    }

    function openMenu(trigger, anchor, items) {
        closeMenu(false);
        const menu = document.createElement('div');
        menu.className = 'sb-menu';
        menu.setAttribute('role', 'menu');

        items.forEach(it => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'sb-menu-item';
            b.setAttribute('role', it.radio ? 'menuitemradio' : 'menuitem');
            if (it.radio) b.setAttribute('aria-checked', it.checked ? 'true' : 'false');
            if (it.title) b.title = it.title;
            b.disabled = !!it.disabled;

            const check = document.createElement('span');
            check.className = 'sb-menu-check';
            check.textContent = it.checked ? '✓' : '';
            const label = document.createElement('span');
            label.textContent = it.label;
            b.append(check, label);
            if (it.hint) {
                const hint = document.createElement('span');
                hint.className = 'sb-menu-hint';
                hint.textContent = it.hint;
                b.append(hint);
            }
            b.addEventListener('click', () => {
                if (b.disabled) return;
                closeMenu(true);
                it.onSelect();
            });
            menu.append(b);
        });

        document.body.append(menu);

        // Positionnement sous l'ancre, recadré dans la fenêtre (retourné vers le haut si besoin)
        const r = anchor.getBoundingClientRect();
        menu.style.minWidth = Math.max(r.width, 150) + 'px';
        const mw = menu.offsetWidth, mh = menu.offsetHeight, margin = 8;
        const left = Math.min(Math.max(margin, r.left), Math.max(margin, window.innerWidth - mw - margin));
        let top = r.bottom + 4;
        if (top + mh > window.innerHeight - margin) top = Math.max(margin, r.top - mh - 4);
        menu.style.left = left + 'px';
        menu.style.top = top + 'px';

        trigger.setAttribute('aria-expanded', 'true');
        state.menu = menu; state.anchor = anchor; state.trigger = trigger;
        return menu;
    }

    // Ouvre (ou ferme si déjà ouvert) ; focus clavier seulement si déclenché au clavier
    function toggleMenu(trigger, anchor, buildItems, viaKeyboard) {
        if (state.trigger === trigger) { closeMenu(false); return; }
        const menu = openMenu(trigger, anchor, buildItems());
        if (viaKeyboard) {
            const target = menu.querySelector('.sb-menu-item[aria-checked="true"]:not(:disabled)')
                        || menu.querySelector('.sb-menu-item:not(:disabled)');
            if (target) target.focus();
        }
    }

    document.addEventListener('pointerdown', e => {
        if (!state.menu) return;
        if (state.menu.contains(e.target) || (state.trigger && state.trigger.contains(e.target))) return;
        closeMenu(false);
    }, true);

    document.addEventListener('keydown', e => {
        if (!state.menu) return;
        const items = Array.from(state.menu.querySelectorAll('.sb-menu-item:not(:disabled)'));
        const i = items.indexOf(document.activeElement);
        const focusAt = k => { if (items.length) items[(k + items.length) % items.length].focus(); };
        if (e.key === 'Escape')         { e.preventDefault(); closeMenu(true); }
        else if (e.key === 'ArrowDown') { e.preventDefault(); focusAt(i + 1); }
        else if (e.key === 'ArrowUp')   { e.preventDefault(); focusAt(i < 0 ? items.length - 1 : i - 1); }
        else if (e.key === 'Home')      { e.preventDefault(); focusAt(0); }
        else if (e.key === 'End')       { e.preventDefault(); focusAt(items.length - 1); }
        else if (e.key === 'Tab')       { closeMenu(false); }
    });

    sidebar.addEventListener('scroll', () => closeMenu(false));
    window.addEventListener('resize', () => closeMenu(false));

    // -----------------------------------------------------------------
    // Utilitaires
    // -----------------------------------------------------------------
    const widgets = [];
    const refreshAll = () => widgets.forEach(w => w.refresh());

    function radioLabel(radio) {
        const span = radio.closest('label') && radio.closest('label').querySelector('span');
        return (span ? span.textContent : radio.value).trim();
    }

    // -----------------------------------------------------------------
    // Bouton scindé : [ bouton d'action existant ][ choix courant ▾ ]
    // -----------------------------------------------------------------
    function addSplit(cfg) {
        const main = document.getElementById(cfg.mainId);
        const radios = Array.from(document.querySelectorAll('input[type="radio"][name="' + cfg.radioName + '"]'));
        if (!main || !radios.length) return;

        const wrap = document.createElement('div');
        wrap.className = 'sb-split' + (cfg.extraClass ? ' ' + cfg.extraClass : '');

        const caret = document.createElement('button');
        caret.type = 'button';
        caret.className = 'sb-split-caret';
        caret.setAttribute('aria-haspopup', 'menu');
        caret.setAttribute('aria-expanded', 'false');
        const text = document.createElement('span');
        text.className = 'sb-split-caret-text';
        const arrow = document.createElement('span');
        arrow.setAttribute('aria-hidden', 'true');
        arrow.textContent = '▾';
        caret.append(text, arrow);

        main.parentNode.insertBefore(wrap, main);
        wrap.append(main, caret);

        // Masque les radios d'origine (elles restent dans le DOM, source de vérité)
        radios.forEach(r => {
            const box = r.closest('.track-type-container');
            if (box) box.classList.add('sb-source-hidden');
        });

        let last = null;
        const refresh = () => {
            const checked = radios.find(r => r.checked);
            const lab = checked ? radioLabel(checked) : '—';
            const allDisabled = radios.every(r => r.disabled);
            const key = lab + '|' + allDisabled;
            if (key === last) return;
            last = key;
            text.textContent = lab;
            caret.disabled = allDisabled;
            const t = cfg.title + ' : ' + lab + (allDisabled ? ' (aucun choix disponible)' : '');
            caret.title = t;
            caret.setAttribute('aria-label', t);
        };

        const buildItems = () => radios.map(r => {
            const lab = r.closest('label');
            return {
                radio: true,
                label: radioLabel(r),
                title: (lab && lab.title) || '',
                checked: r.checked,
                disabled: r.disabled,
                hint: r.disabled ? 'indisponible' : '',
                onSelect: () => {
                    if (r.disabled) return;
                    if (!r.checked) {
                        r.checked = true;
                        r.dispatchEvent(new Event('change', { bubbles: true })); // déclenche les handlers de app.js
                    }
                    refreshAll();
                }
            };
        });

        caret.addEventListener('click', e => toggleMenu(caret, wrap, buildItems, e.detail === 0));
        caret.addEventListener('keydown', e => {
            if (e.key === 'ArrowDown' && !state.menu && !caret.disabled) {
                e.preventDefault();
                e.stopPropagation(); // sinon le gestionnaire global déplacerait aussitôt le focus d'un cran
                toggleMenu(caret, wrap, buildItems, true);
            }
        });
        radios.forEach(r => r.addEventListener('change', refreshAll));

        widgets.push({ refresh });
        refresh();
    }

    addSplit({ mainId: 'etudeButton',       radioName: 'etudeType',           title: 'Type d\'etude' });
    addSplit({ mainId: 'karaokeButton',     radioName: 'karaokeContentMode',  title: 'Contenu du karaoke' });
    addSplit({ mainId: 'generatePDFButton', radioName: 'pdfType',             title: 'Type de PDF', extraClass: 'sb-split--pdf' });
    addSplit({ mainId: 'openMP3Button',     radioName: 'trackType',           title: 'Piste MP3' });

    // Libellé orphelin "Type de fichier mp3:" : devenu inutile (le choix est dans le menu)
    Array.from(sidebar.querySelectorAll('span')).forEach(s => {
        if (/^\s*Type de fichier mp3/i.test(s.textContent) && !s.children.length) s.classList.add('sb-source-hidden');
    });

    // -----------------------------------------------------------------
    // Menu unique "Ouvrir ▾" : Guitar Pro / MP4 / PDF
    // (chaque entrée déclenche le bouton d'origine, masqué mais toujours actif)
    // -----------------------------------------------------------------
    const openBtns = ['openGPButton', 'openMP4Button', 'openPDFButton']
        .map(id => document.getElementById(id)).filter(Boolean);

    if (openBtns.length) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.id = 'sbOpenMenuButton';
        btn.className = 'sb-open-menu';
        btn.setAttribute('aria-haspopup', 'menu');
        btn.setAttribute('aria-expanded', 'false');
        btn.title = 'Ouvrir le fichier Guitar Pro, la video MP4 ou le PDF de la chanson';
        btn.textContent = '📂 Ouvrir ▾';
        openBtns[0].parentNode.insertBefore(btn, openBtns[0]);
        openBtns.forEach(b => b.classList.add('sb-source-hidden'));

        const buildItems = () => openBtns.map(b => ({
            radio: false,
            label: b.textContent.replace(/\s+/g, ' ').trim().replace(/^(\S+)\s+Ouvrir\s+/i, '$1 '),
            disabled: b.disabled,
            hint: b.disabled ? 'absent' : '',
            onSelect: () => b.click()
        }));

        btn.addEventListener('click', e => toggleMenu(btn, btn, buildItems, e.detail === 0));
        btn.addEventListener('keydown', e => {
            if (e.key === 'ArrowDown' && !state.menu && !btn.disabled) {
                e.preventDefault();
                e.stopPropagation();
                toggleMenu(btn, btn, buildItems, true);
            }
        });

        widgets.push({ refresh: () => { btn.disabled = openBtns.every(b => b.disabled); } });
    }

    // -----------------------------------------------------------------
    // Synchronisation : app.js modifie radios/boutons par programme (checked, disabled)
    // sans événement ; un contrôle léger toutes les 400 ms garde les libellés à jour.
    // -----------------------------------------------------------------
    refreshAll();
    setInterval(() => { if (!document.hidden) refreshAll(); }, 400);
})();
