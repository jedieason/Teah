import { normalizeSearchText } from '../search/model.js';
import { changeBanks } from '../../services/catalog.js';
import { NATIONAL_EXAM_PREFIX, bankTitle, isNationalExamBank, stripBankPrefixes } from '../../shared/banks.js';
import {
    collectSyncedAnsweredMap,
    computeBanksSyncedProgress,
    groupNationalExamSubUnits,
    isNationalExamUnitFolder,
    isNationalExamYearFolder,
    nationalExamUnitOrder,
    parseExamSession
} from '../../shared/national-exam.js';

const node = (tag, text, parent, cls) => {
    const el = document.createElement(tag);
    if (text != null) el.textContent = text;
    if (cls) el.className = cls;
    parent?.append(el); return el;
};
const icons = {
    folder: '<path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10H3Z"/>',
    bank: '<path d="M6 3h8l4 4v14H6Z"/><path d="M14 3v5h4M9 12h6M9 16h6"/>',
    more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    list: '<path d="M8 5h13M8 12h13M8 19h13M3 5h1M3 12h1M3 19h1"/>',
    chevron: '<path d="m6 9 6 6 6-6"/>',
    all: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9h10M7 13h10M7 17h6"/>'
};
const icon = name => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
const button = (text, parent, action, cls = 'bank-text-button') => {
    const el = node('button', text, parent, cls); el.type = 'button'; el.onclick = action; return el;
};
export function bankLabel(key) {
    const clean = stripBankPrefixes(key), split = clean.indexOf('｜');
    return split < 0 ? { subject: '其他', title: clean } : { subject: clean.slice(0, split), title: clean.slice(split + 1) };
}

export function mountBankLibrary({
    grid, navigation, input, getUser, getProgress, getAllProgress, getStorageKey,
    onFolder, onExpandedSubject, onOpen, onOpenComposite, onEditContent, onChanged, onManage, refreshSearch
}) {
    const $ = id => document.getElementById(id);
    let catalog = {}, scope = 'library', archived = false, folder = null, expandedSubject = null, query = '', managing = false;
    const describeBank = key => bankLabel(bankTitle(key, catalog));
    let selection = new Set(), visibleKeys = [], menu = null, menuTrigger = null;
    let layout = 'grid', sort = 'name', dialogState = null, busy = false, owner, loaded = false, loading = true;
    try { layout = localStorage.getItem('teah-bank-layout') === 'list' ? 'list' : 'grid'; } catch {}
    const status = $('bankLibraryStatus'), bar = $('bankSelectionBar'), selectAll = $('bankSelectAll');
    const dialog = $('archiveConfirmModal'), form = $('bankActionForm'), confirm = $('archiveActionBtn'), cancel = $('archiveCancelBtn');
    const renameTitle = $('bankRenameTitle'), renameSubject = $('bankRenameSubject'), error = $('bankActionError');
    const requireUser = () => {
        if (getUser()) return true;
        status.textContent = '請先登入後再操作題庫。'; return false;
    };
    const matchesScope = key => {
        if (scope === 'archive') return key.startsWith('_Archive_');
        if (scope === 'national-exam') return !key.startsWith('_Archive_') && isNationalExamBank(key, catalog);
        return !key.startsWith('_Archive_') && !isNationalExamBank(key, catalog);
    };
    const rootLabel = () => scope === 'archive' ? '典藏庫' : scope === 'national-exam' ? '國考' : '全部科目';
    const progressCache = () => (typeof getAllProgress === 'function' ? (getAllProgress() || {}) : {});

    function closeMenu(restoreFocus = false) {
        if (!menu) return;
        menu.remove(); menu = null;
        menuTrigger?.setAttribute('aria-expanded', 'false');
        if (restoreFocus) menuTrigger?.focus();
        menuTrigger = null;
    }
    function progress(key) {
        const p = getProgress(catalog[key]?.storageKey || getStorageKey(key));
        const total = p?.allQuestions?.length || catalog[key]?.count || 0;
        const done = p?.allQuestions ? p.allQuestions.filter(q => q.isAnswered).length : p?.currentIndex || 0;
        return { percent: total ? Math.min(100, Math.round(done / total * 100)) : 0, total, done };
    }
    function folderProgress(subject, banks) {
        if (scope === 'national-exam' && isNationalExamUnitFolder(subject)) {
            const subUnits = groupNationalExamSubUnits(subject, banks, catalog);
            let total = 0, done = 0;
            for (const sub of subUnits) {
                const p = computeBanksSyncedProgress({
                    unit: subject, subUnit: sub.subUnit, bankKeys: sub.bankKeys,
                    catalog, progressCache: progressCache(), getStorageKey
                });
                total += p.total;
                done += p.done;
            }
            return { percent: total ? Math.min(100, Math.round(done / total * 100)) : 0, total, done };
        }
        let total = 0, done = 0;
        for (const key of banks) {
            const p = progress(key);
            total += p.total;
            done += p.done;
        }
        return { percent: total ? Math.min(100, Math.round(done / total * 100)) : 0, total, done };
    }
    function appendProgressUI(parent, p, cls = 'bank-progress') {
        const state = node('span', null, parent, cls);
        node('span', p.percent >= 100 ? '已完成' : p.done ? `已作答 ${p.done}/${p.total} (${p.percent}%)` : '尚未作答', state, p.percent >= 100 ? 'bank-complete' : '');
        if (p.done) {
            const track = node('span', null, state, 'bank-progress-track');
            const fill = node('span', null, track); fill.style.width = `${p.percent}%`;
        }
        return state;
    }
    function updateSelection() {
        bar.hidden = !managing;
        const count = selection.size;
        const totalQuestions = [...selection].reduce((sum, key) => sum + (catalog[key]?.count || 0), 0);
        if (!folder && count > 0) {
            const selectedSubjects = new Set([...selection].map(k => describeBank(k).subject));
            $('bankSelectionCount').textContent = `已選取 ${selectedSubjects.size} 個單元（共 ${count} 份 · ${totalQuestions} 題）`;
        } else {
            $('bankSelectionCount').textContent = `已選取 ${count} 份${count ? ` · ${totalQuestions} 題` : ''}`;
        }
        selectAll.checked = visibleKeys.length > 0 && visibleKeys.every(key => selection.has(key));
        selectAll.indeterminate = visibleKeys.some(key => selection.has(key)) && !selectAll.checked;
        selectAll.disabled = !visibleKeys.length;
        $('bankBatchRename').disabled = count !== 1;
        const editContentBtn = $('bankBatchEditContent');
        if (editContentBtn) editContentBtn.disabled = count === 0;
        $('bankBatchArchive').disabled = $('bankBatchDelete').disabled = $('bankSelectionClear').disabled = count === 0;
        $('bankBatchArchive').textContent = archived ? '還原至題庫' : '移至典藏';
        for (const card of grid.querySelectorAll('[data-json]')) {
            const selected = selection.has(card.dataset.json);
            card.classList.toggle('is-selected', selected);
            const cb = card.querySelector('.bank-checkbox');
            if (cb) cb.checked = selected;
            const open = card.querySelector('.bank-open');
            if (open) {
                if (managing) open.setAttribute('aria-pressed', String(selected));
                else open.removeAttribute('aria-pressed');
            }
        }
        for (const card of grid.querySelectorAll('[data-subject]')) {
            const subject = card.dataset.subject;
            const unitBanks = card.dataset.banks
                ? card.dataset.banks.split('\0').filter(Boolean)
                : visibleKeys.filter(k => describeBank(k).subject === subject);
            const selectedCount = unitBanks.filter(k => selection.has(k)).length;
            const allSelected = unitBanks.length > 0 && selectedCount === unitBanks.length;
            const someSelected = selectedCount > 0 && !allSelected;
            card.classList.toggle('is-selected', allSelected);
            const cb = card.querySelector('.bank-checkbox');
            if (cb) {
                cb.checked = allSelected;
                cb.indeterminate = someSelected;
            }
            const open = card.querySelector('.bank-open');
            if (open) {
                if (managing) open.setAttribute('aria-pressed', String(allSelected));
                else open.removeAttribute('aria-pressed');
            }
        }
    }
    function setManaging(value) {
        if (busy) return;
        if (value && !requireUser()) return;
        managing = value; selection.clear(); closeMenu();
        const manageBtn = $('libraryManage');
        if (manageBtn) {
            manageBtn.textContent = value ? '完成管理' : '管理題庫';
            manageBtn.setAttribute('aria-pressed', String(value));
        }
        onManage(value);
        render();
    }
    function toggle(key) {
        if (selection.has(key)) selection.delete(key); else selection.add(key);
        updateSelection();
    }
    function toggleUnit(subject, banks) {
        const allSelected = banks.length > 0 && banks.every(k => selection.has(k));
        if (allSelected) {
            for (const k of banks) selection.delete(k);
        } else {
            for (const k of banks) selection.add(k);
        }
        updateSelection();
    }
    function navigate(next) {
        folder = next; expandedSubject = null; query = ''; input.value = ''; selection.clear();
        onFolder(next); onExpandedSubject?.(null); render(); refreshSearch();
        (navigation.querySelector('.bank-location button') || grid.querySelector('button'))?.focus({ preventScroll: true });
    }
    function openFolderMenu(trigger, subject, banks) {
        if (busy) return;
        const same = menuTrigger === trigger; closeMenu(); if (same) return;
        menuTrigger = trigger; trigger.setAttribute('aria-expanded', 'true');
        menu = node('div', null, document.body, 'bank-action-menu'); menu.id = 'bankActionMenu';
        menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', `${subject}單元的操作`);
        trigger.setAttribute('aria-controls', menu.id);
        for (const [label, action] of [
            ['選取單元', 'select'],
            ['編輯整個題庫', 'editContent'],
            [archived ? '還原整個單元' : '典藏整個單元', 'archive'],
            ['刪除單元', 'delete']
        ]) {
            const item = button(label, menu, () => {
                closeMenu(true);
                if (!requireUser()) return;
                if (action === 'select') {
                    if (!managing) setManaging(true);
                    toggleUnit(subject, banks);
                } else if (action === 'editContent') {
                    onEditContent?.(subject, null, { isFolder: true, subject, banks, mode: 'bank' });
                } else openAction(action, banks);
            }, action === 'delete' ? 'bank-menu-item bank-danger' : 'bank-menu-item');
            item.setAttribute('role', 'menuitem');
        }
        positionMenu();
        menu.querySelector('button').focus({ preventScroll: true });
    }
    function openMenu(trigger, key) {
        if (busy) return;
        const same = menuTrigger === trigger; closeMenu(); if (same) return;
        menuTrigger = trigger; trigger.setAttribute('aria-expanded', 'true');
        menu = node('div', null, document.body, 'bank-action-menu'); menu.id = 'bankActionMenu';
        menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', `${describeBank(key).title}的操作`);
        trigger.setAttribute('aria-controls', menu.id);
        for (const [label, action] of [
            ['選取', 'select'],
            ['編輯題目', 'editContent'],
            ['重新命名', 'rename'],
            [archived ? '還原至題庫' : '移至典藏', 'archive'],
            ['刪除題庫', 'delete']
        ]) {
            const item = button(label, menu, () => {
                closeMenu(true);
                if (!requireUser()) return;
                if (action === 'select') { if (!managing) setManaging(true); toggle(key); }
                else if (action === 'editContent') { onEditContent?.(key); }
                else openAction(action, [key]);
            }, action === 'delete' ? 'bank-menu-item bank-danger' : 'bank-menu-item');
            item.setAttribute('role', 'menuitem');
        }
        positionMenu();
        menu.querySelector('button').focus({ preventScroll: true });
    }
    function positionMenu() {
        if (!menu || !menuTrigger) return;
        const box = menuTrigger.getBoundingClientRect(), width = 208, height = menu.offsetHeight;
        if (box.bottom < 0 || box.top > innerHeight) { closeMenu(); return; }
        menu.style.left = `${Math.max(8, Math.min(innerWidth - width - 8, box.right - width))}px`;
        menu.style.top = `${Math.max(8, box.bottom + height + 8 > innerHeight ? box.top - height - 4 : box.bottom + 4)}px`;
    }
    function renderNavigation(keys, summaryText = null) {
        navigation.replaceChildren();
        const location = node('div', null, navigation, 'bank-location');
        if (folder) {
            button(rootLabel(), location, () => navigate(null));
            node('span', '／', location, 'bank-muted');
            node('h3', folder, location, 'folder-title');
        } else node('h3', rootLabel(), location, 'folder-title');
        const defaultSummary = `${keys.length} 份 · ${keys.reduce((sum, key) => sum + (catalog[key]?.count || 0), 0)} 題`;
        node('span', summaryText || defaultSummary, location, 'bank-summary');
        const controls = node('div', null, navigation, 'bank-view-controls');
        const sortLabel = node('label', '排序', controls, 'bank-sort-label');
        const select = node('select', null, sortLabel); select.setAttribute('aria-label', '題庫排序');
        for (const [value, label] of [['name', '名稱'], ['count', '題數'], ['progress', '作答進度']]) {
            const option = node('option', label, select); option.value = value;
        }
        select.value = sort; select.onchange = () => { sort = select.value; render(); navigation.querySelector('select').focus(); };
        const views = node('div', null, controls, 'bank-layout-switch'); views.setAttribute('role', 'group'); views.setAttribute('aria-label', '顯示方式');
        for (const [value, label] of [['grid', '格狀檢視'], ['list', '清單檢視']]) {
            const view = button(null, views, () => {
                layout = value; try { localStorage.setItem('teah-bank-layout', value); } catch {}
                render(); navigation.querySelector(`[aria-label="${label}"]`).focus();
            }, 'bank-icon-button');
            view.innerHTML = icon(value); view.setAttribute('aria-label', label); view.setAttribute('aria-pressed', String(layout === value));
        }
    }
    function renderNationalExamSubUnits(scoped) {
        const subUnits = groupNationalExamSubUnits(folder, scoped, catalog);
        const totalQuestions = subUnits.reduce((sum, s) => sum + s.totalQuestions, 0);
        renderNavigation(scoped, `${subUnits.length} 個科目 · ${totalQuestions} 題`);

        const cache = progressCache();
        const enriched = subUnits.map(sub => {
            const answeredByBank = collectSyncedAnsweredMap({
                unit: folder, subUnit: sub.subUnit, bankKeys: sub.bankKeys,
                catalog, progressCache: cache, getStorageKey
            });
            const subProgress = computeBanksSyncedProgress({
                unit: folder, subUnit: sub.subUnit, bankKeys: sub.bankKeys,
                catalog, progressCache: cache, getStorageKey, answeredByBank
            });
            return { sub, answeredByBank, subProgress };
        });

        if (sort === 'count') {
            enriched.sort((a, b) => b.sub.totalQuestions - a.sub.totalQuestions);
        } else if (sort === 'progress') {
            enriched.sort((a, b) => b.subProgress.percent - a.subProgress.percent);
        }

        if (expandedSubject && !enriched.some(item => item.sub.subUnit === expandedSubject)) {
            expandedSubject = null;
            onExpandedSubject?.(null);
        }

        grid.className = `units-grid bank-library-grid ne-unit-grid ${layout === 'list' ? 'bank-list' : ''} ${managing ? 'is-managing' : ''}`;
        grid.replaceChildren();

        for (const { sub, answeredByBank, subProgress } of enriched) {
            const isExpanded = !managing && expandedSubject === sub.subUnit;
            const allSelected = sub.bankKeys.length > 0 && sub.bankKeys.every(k => selection.has(k));
            const someSelected = !allSelected && sub.bankKeys.some(k => selection.has(k));

            const card = node('article', null, grid, `unit-card bank-folder ne-subject-card${isExpanded ? ' is-expanded' : ''}`);
            card.dataset.subject = sub.subUnit;
            card.dataset.banks = sub.bankKeys.join('\0');
            if (allSelected) card.classList.add('is-selected');

            const checkLabel = node('label', null, card, 'bank-check-target');
            const checkbox = node('input', null, checkLabel, 'bank-checkbox');
            checkbox.type = 'checkbox';
            checkbox.checked = allSelected;
            checkbox.indeterminate = someSelected;
            checkbox.setAttribute('aria-label', `選取 ${sub.subUnit}`);
            checkbox.onchange = () => toggleUnit(sub.subUnit, sub.bankKeys);

            const toggleBtn = button(null, card, () => {
                if (managing) {
                    if (!requireUser()) return;
                    toggleUnit(sub.subUnit, sub.bankKeys);
                    return;
                }
                expandedSubject = isExpanded ? null : sub.subUnit;
                onExpandedSubject?.(expandedSubject);
                render();
                const target = grid.querySelector(`.ne-subject-card[data-subject="${CSS.escape(sub.subUnit)}"] .ne-subject-toggle`);
                target?.focus({ preventScroll: true });
            }, 'bank-open bank-folder-open ne-subject-toggle');
            toggleBtn.setAttribute('aria-expanded', String(isExpanded));
            if (managing) toggleBtn.setAttribute('aria-pressed', String(allSelected));

            const box = node('span', null, toggleBtn, 'unit-icon-box');
            box.innerHTML = icon('folder');
            const info = node('span', null, toggleBtn, 'unit-info');
            const titleRow = node('span', null, info, 'ne-subject-title-row');
            node('span', sub.subUnit, titleRow, 'unit-title');
            const chevron = node('span', null, titleRow, 'ne-subject-chevron');
            chevron.innerHTML = icon('chevron');
            node('span', `${sub.years.length} 個年份 · ${sub.totalQuestions} 題`, info, 'unit-subtitle');
            appendProgressUI(toggleBtn, subProgress);

            const more = button(null, card, () => openFolderMenu(more, sub.subUnit, sub.bankKeys), 'bank-more bank-icon-button');
            more.innerHTML = icon('more');
            more.setAttribute('aria-label', `${sub.subUnit}的更多操作`);
            more.setAttribute('aria-haspopup', 'menu');
            more.setAttribute('aria-expanded', 'false');

            if (isExpanded) {
                const menuPanel = node('div', null, card, 'ne-subject-menu');
                menuPanel.setAttribute('role', 'region');
                menuPanel.setAttribute('aria-label', `${sub.subUnit}年份選單`);

                const allBtn = button(null, menuPanel, () => {
                    if (!requireUser()) return;
                    onOpenComposite?.({
                        kind: 'all',
                        unit: folder,
                        subUnit: sub.subUnit,
                        year: null,
                        yearLabel: '全部年份',
                        storageKey: sub.allStorageKey,
                        bankKeys: sub.bankKeys,
                        title: `${sub.subUnit}（全）`,
                        subject: folder,
                        progress: subProgress,
                        answeredByBank
                    });
                }, 'ne-all-button');
                const allIcon = node('span', '全', allBtn, 'ne-all-badge');
                allIcon.setAttribute('aria-hidden', 'true');
                const allInfo = node('span', null, allBtn, 'ne-all-info');
                node('span', `${sub.subUnit}（全）`, allInfo, 'ne-all-title');
                node('span', `全部 ${sub.years.length} 個年份（${sub.sessionCount} 份試卷）· ${sub.totalQuestions} 題`, allInfo, 'ne-all-subtitle');
                appendProgressUI(allBtn, subProgress, 'bank-progress ne-all-progress');

                const yearGrid = node('div', null, menuPanel, 'ne-year-grid');
                for (const yearGroup of sub.years) {
                    const yearProgress = computeBanksSyncedProgress({
                        unit: folder, subUnit: sub.subUnit, bankKeys: yearGroup.bankKeys,
                        catalog, progressCache: cache, getStorageKey, answeredByBank
                    });
                    const yearItem = node('div', null, yearGrid, 'ne-year-item');
                    yearItem.dataset.year = yearGroup.year || yearGroup.yearLabel;

                    const singleOnly = yearGroup.sessions.length === 1;
                    const yearBtn = button(null, yearItem, () => {
                        if (!requireUser()) return;
                        if (singleOnly) {
                            onOpen(yearGroup.sessions[0].key, { syncedProgress: yearProgress, answeredByBank });
                        } else {
                            onOpenComposite?.({
                                kind: 'year',
                                unit: folder,
                                subUnit: sub.subUnit,
                                year: yearGroup.year,
                                yearLabel: yearGroup.yearLabel,
                                storageKey: yearGroup.storageKey,
                                bankKeys: yearGroup.bankKeys,
                                title: `${sub.subUnit} · ${yearGroup.yearLabel}`,
                                subject: folder,
                                progress: yearProgress,
                                answeredByBank
                            });
                        }
                    }, 'ne-year-open');

                    const yearHead = node('span', null, yearBtn, 'ne-year-head');
                    const headingText = singleOnly && yearGroup.sessions[0].termLabel
                        ? `${yearGroup.yearLabel}（${yearGroup.sessions[0].termLabel}）`
                        : yearGroup.yearLabel;
                    node('span', headingText, yearHead, 'ne-year-title');
                    node('span', `${yearGroup.totalQuestions} 題`, yearHead, 'ne-year-count');

                    const yearState = node('span', null, yearBtn, 'ne-year-progress');
                    const statusLabel = yearProgress.percent >= 100
                        ? `已完成 ${yearProgress.done}/${yearProgress.total}`
                        : yearProgress.done
                            ? `${yearProgress.done}/${yearProgress.total} (${yearProgress.percent}%)`
                            : `0/${yearProgress.total}`;
                    node('span', statusLabel, yearState, yearProgress.percent >= 100 ? 'bank-complete' : '');
                    const track = node('span', null, yearState, 'ne-year-track');
                    const fill = node('span', null, track);
                    fill.style.width = `${yearProgress.percent}%`;

                    if (!singleOnly) {
                        const chips = node('div', null, yearItem, 'ne-session-chips');
                        for (const session of yearGroup.sessions) {
                            const sProg = computeBanksSyncedProgress({
                                unit: folder, subUnit: sub.subUnit, bankKeys: [session.key],
                                catalog, progressCache: cache, getStorageKey, answeredByBank
                            });
                            const chipText = sProg.done
                                ? `${session.termLabel || session.examSession} ${sProg.done}/${sProg.total}`
                                : `${session.termLabel || session.examSession} · ${session.count} 題`;
                            const chip = button(chipText, chips, () => {
                                if (!requireUser()) return;
                                onOpen(session.key, { syncedProgress: sProg, answeredByBank });
                            }, `ne-session-chip${sProg.percent >= 100 ? ' is-complete' : sProg.done ? ' has-progress' : ''}`);
                            chip.setAttribute('aria-label', `${sub.subUnit} ${session.examSession}`);
                        }
                    }
                }
            }
        }
    }

    function render() {
        closeMenu();
        const searching = Boolean(query);
        navigation.hidden = searching;
        grid.hidden = searching;
        if (bar) bar.hidden = searching || !managing;
        const keys = Object.keys(catalog).filter(matchesScope);
        const scoped = keys.filter(key => !folder || describeBank(key).subject === folder);
        scoped.sort((a, b) => {
            if (sort === 'count') {
                const diff = (catalog[b]?.count || 0) - (catalog[a]?.count || 0);
                if (diff) return diff;
            } else if (sort === 'progress') {
                const diff = progress(b).percent - progress(a).percent;
                if (diff) return diff;
            } else if (scope === 'national-exam' && folder && isNationalExamYearFolder(folder)) {
                const pa = parseExamSession(describeBank(a).title);
                const pb = parseExamSession(describeBank(b).title);
                if (pb.yearNumber !== pa.yearNumber) return pb.yearNumber - pa.yearNumber;
                if (pb.term !== pa.term) return pb.term - pa.term;
            }
            return bankTitle(a, catalog).localeCompare(bankTitle(b, catalog), 'zh-Hant', { numeric: true });
        });
        visibleKeys = scoped;

        if (scope === 'national-exam' && folder && isNationalExamUnitFolder(folder)) {
            renderNationalExamSubUnits(scoped);
            updateSelection();
            return;
        }

        const isNationalExamRoot = scope === 'national-exam' && !folder;
        const rootSummary = isNationalExamRoot
            ? `${new Set(scoped.map(k => describeBank(k).subject)).size} 個單元 · ${scoped.reduce((sum, key) => sum + (catalog[key]?.count || 0), 0)} 題`
            : null;
        renderNavigation(scoped, rootSummary);
        const folders = !folder;
        grid.className = `units-grid bank-library-grid ${layout === 'list' ? 'bank-list' : ''} ${managing ? 'is-managing' : ''} ${folders ? 'bank-folders' : ''}`;
        grid.replaceChildren();
        if (folders) {
            const groups = new Map();
            for (const key of scoped) { const subject = describeBank(key).subject; if (!groups.has(subject)) groups.set(subject, []); groups.get(subject).push(key); }
            for (const [subject, banks] of [...groups].sort(([a, banksA], [b, banksB]) => {
                if ((a === '其他') !== (b === '其他')) return (a === '其他') - (b === '其他');
                if (sort === 'count') {
                    const countA = banksA.reduce((sum, k) => sum + (catalog[k]?.count || 0), 0);
                    const countB = banksB.reduce((sum, k) => sum + (catalog[k]?.count || 0), 0);
                    if (countB !== countA) return countB - countA;
                } else if (sort === 'progress') {
                    const progA = folderProgress(a, banksA).percent;
                    const progB = folderProgress(b, banksB).percent;
                    if (progB !== progA) return progB - progA;
                } else if (scope === 'national-exam') {
                    const ordDiff = nationalExamUnitOrder(a) - nationalExamUnitOrder(b);
                    if (ordDiff !== 0) return ordDiff;
                }
                return a.localeCompare(b, 'zh-Hant');
            })) {
                const unitQuestions = banks.reduce((sum, key) => sum + (catalog[key]?.count || 0), 0);
                const allSelected = banks.length > 0 && banks.every(k => selection.has(k));
                const someSelected = !allSelected && banks.some(k => selection.has(k));
                const card = node('article', null, grid, 'unit-card bank-folder');
                card.dataset.subject = subject;
                if (allSelected) card.classList.add('is-selected');

                const checkLabel = node('label', null, card, 'bank-check-target');
                const checkbox = node('input', null, checkLabel, 'bank-checkbox');
                checkbox.type = 'checkbox';
                checkbox.checked = allSelected;
                checkbox.indeterminate = someSelected;
                checkbox.setAttribute('aria-label', `選取 ${subject} 單元`);
                checkbox.onchange = () => toggleUnit(subject, banks);

                const open = button(null, card, () => {
                    if (!requireUser()) return;
                    if (managing) toggleUnit(subject, banks);
                    else navigate(subject);
                }, 'bank-open bank-folder-open');
                if (managing) open.setAttribute('aria-pressed', String(allSelected));

                const box = node('span', null, open, 'unit-icon-box');
                box.innerHTML = icon('folder');
                const info = node('span', null, open, 'unit-info');
                node('span', subject, info, 'unit-title');
                const subCountText = scope === 'national-exam' && isNationalExamUnitFolder(subject)
                    ? `${groupNationalExamSubUnits(subject, banks, catalog).length} 個科目 · ${unitQuestions} 題`
                    : `${banks.length} 份題庫 · ${unitQuestions} 題`;
                node('span', subCountText, info, 'unit-subtitle');

                appendProgressUI(open, folderProgress(subject, banks));

                const more = button(null, card, () => openFolderMenu(more, subject, banks), 'bank-more bank-icon-button');
                more.innerHTML = icon('more');
                more.setAttribute('aria-label', `${subject}單元的更多操作`);
                more.setAttribute('aria-haspopup', 'menu');
                more.setAttribute('aria-expanded', 'false');
            }
        } else for (const key of scoped) {
            const label = describeBank(key), p = progress(key);
            const card = node('article', null, grid, 'unit-card bank-card'); card.dataset.json = key;
            const checkLabel = node('label', null, card, 'bank-check-target');
            const checkbox = node('input', null, checkLabel, 'bank-checkbox'); checkbox.type = 'checkbox';
            checkbox.setAttribute('aria-label', `選取 ${label.title}`); checkbox.onchange = () => toggle(key);
            const open = button(null, card, () => {
                if (!requireUser()) return;
                if (managing) toggle(key); else onOpen(key);
            }, 'bank-open');
            const box = node('span', null, open, 'unit-icon-box'); box.innerHTML = icon('bank');
            const info = node('span', null, open, 'unit-info');
            if (!folder) node('span', label.subject, info, 'bank-subject');
            node('span', label.title, info, 'unit-title');
            node('span', `${catalog[key]?.count || 0} 題`, info, 'unit-subtitle');
            appendProgressUI(open, p);
            const more = button(null, card, () => openMenu(more, key), 'bank-more bank-icon-button');
            more.innerHTML = icon('more'); more.setAttribute('aria-label', `${label.title}的更多操作`);
            more.setAttribute('aria-haspopup', 'menu'); more.setAttribute('aria-expanded', 'false');
        }
        if (!scoped.length) {
            const empty = node('div', null, grid, 'empty-state');
            if (loading || !loaded) {
                const p = node('p', archived ? '載入典藏題庫中…' : scope === 'national-exam' ? '載入國考題庫中…' : '載入題庫中…', empty);
                p.setAttribute('role', 'status');
            } else {
                node('p', archived ? '尚無典藏題庫' : scope === 'national-exam' ? '目前沒有國考題庫' : '目前沒有題庫', empty);
            }
        }
        updateSelection();
    }
    function openAction(action, keys) {
        if (!requireUser() || busy) return;
        closeMenu();
        dialogState = { action, keys: [...keys], uid: getUser() };
        const deleting = action === 'delete', renaming = action === 'rename';
        const label = renaming ? '重新命名題庫' : deleting ? '刪除題庫' : archived ? '還原至題庫' : '移至典藏';
        $('archiveConfirmTitle').textContent = label;
        $('archiveConfirmMessage').textContent = renaming ? '修改科目或題庫名稱。' : deleting
            ? '題庫及其中的題目將永久刪除，所有使用者都無法再開啟。此操作無法復原；個人作答紀錄與收藏快照會保留。'
            : archived ? '所選題庫將移回題庫，作答紀錄會保留。' : '所選題庫將移至典藏庫，可隨時還原。';
        const list = $('bankActionList'); list.replaceChildren(); list.hidden = renaming;
        for (const key of keys) {
            const item = node('li', null, list); const info = node('span', null, item);
            node('span', describeBank(key).subject, info, 'bank-muted'); node('strong', describeBank(key).title, info);
            node('span', `${catalog[key]?.count || 0} 題`, item, 'bank-muted');
        }
        $('bankRenameFields').hidden = !renaming;
        const current = describeBank(keys[0]); renameSubject.value = current.subject === '其他' ? '' : current.subject; renameTitle.value = current.title;
        error.hidden = true; confirm.classList.toggle('bank-danger-filled', deleting);
        confirm.textContent = renaming ? '儲存' : `${label}${keys.length > 1 ? `（${keys.length} 份）` : ''}`;
        dialog.style.display = 'flex';
        queueMicrotask(() => (renaming ? renameTitle : cancel).focus());
    }
    function dismiss() { if (busy) return; dialog.style.display = 'none'; dialogState = null; }
    cancel.onclick = dismiss;
    dialog.addEventListener('click', event => { if (event.target === dialog) dismiss(); });
    form.onsubmit = async event => {
        event.preventDefault(); if (busy || !dialogState) return;
        const state = dialogState;
        if (state.uid !== getUser()) { error.textContent = '登入狀態已變更，請關閉視窗後重試。'; error.hidden = false; return; }
        let renamed = '';
        if (state.action === 'rename') {
            const title = renameTitle.value.trim(), subject = renameSubject.value.trim();
            if (!title || /[｜\x00-\x1f\x7f]/.test(title + subject)) {
                error.textContent = '請輸入題庫名稱；科目與名稱不可包含 ｜ 或控制字元。'; error.hidden = false; renameTitle.focus(); return;
            }
            const archPrefix = state.keys[0].startsWith('_Archive_') ? '_Archive_' : '';
            const nePrefix = isNationalExamBank(state.keys[0], catalog) ? NATIONAL_EXAM_PREFIX : '';
            renamed = `${archPrefix}${nePrefix}${subject ? `${subject}｜` : ''}${title}`;
        }
        busy = true; const label = confirm.textContent; error.hidden = true;
        confirm.disabled = cancel.disabled = renameTitle.disabled = renameSubject.disabled = true;
        form.setAttribute('aria-busy', 'true'); confirm.textContent = '處理中…';
        try {
            const changes = await changeBanks(state.action, state.keys, renamed);
            selection.clear();
            status.textContent = '';
            dialog.style.display = 'none'; dialogState = null;
            // Reflect the acknowledged write immediately, even if refreshing the catalog fails.
            const previous = { ...catalog };
            for (const [key, value] of Object.entries(changes)) {
                if (value === null) delete catalog[key];
                else {
                    const source = state.action === 'rename' ? state.keys[0] : key.startsWith('_Archive_') ? key.slice(9) : `_Archive_${key}`;
                    const entry = { ...previous[source], count: value.length, storageKey: previous[source]?.storageKey || getStorageKey(source) };
                    if (state.action === 'rename') delete entry.title;
                    catalog[key] = entry;
                }
            }
            render(); $('libraryManage')?.focus({ preventScroll: true });
            await onChanged(changes);
        } catch (cause) {
            error.textContent = /permission/i.test(`${cause.code || ''} ${cause.message}`)
                ? '權限不足，無法修改題庫。請使用有題庫管理權限的帳號。' : cause.message || '操作失敗，請重試。';
            error.hidden = false;
        } finally {
            busy = false; confirm.disabled = cancel.disabled = renameTitle.disabled = renameSubject.disabled = false;
            form.setAttribute('aria-busy', 'false'); confirm.textContent = label;
        }
    };
    const libraryManageBtn = $('libraryManage');
    if (libraryManageBtn) libraryManageBtn.onclick = () => setManaging(!managing);
    selectAll.onchange = () => { selection = selectAll.checked ? new Set(visibleKeys) : new Set(); updateSelection(); };
    $('bankSelectionClear').onclick = () => { selection.clear(); updateSelection(); selectAll.focus(); };
    const selectionCancelBtn = $('bankSelectionCancel');
    if (selectionCancelBtn) selectionCancelBtn.onclick = () => {
        setManaging(false);
        (grid.querySelector('.bank-open') || navigation.querySelector('button') || document.body).focus?.({ preventScroll: true });
    };
    const batchEditContentBtn = $('bankBatchEditContent');
    if (batchEditContentBtn) batchEditContentBtn.onclick = () => {
        if (selection.size === 1) {
            onEditContent?.([...selection][0]);
        } else if (selection.size > 1) {
            const selectedKeys = [...selection];
            const subject = describeBank(selectedKeys[0]).subject;
            onEditContent?.(subject, null, { isFolder: true, subject, banks: selectedKeys, mode: 'bank' });
        }
    };
    for (const [id, action] of [['bankBatchRename', 'rename'], ['bankBatchArchive', 'archive'], ['bankBatchDelete', 'delete']]) $(id).onclick = () => openAction(action, [...selection]);
    document.addEventListener('pointerdown', event => { if (menu && !menu.contains(event.target) && event.target !== menuTrigger && !menuTrigger?.contains(event.target)) closeMenu(); });
    document.addEventListener('focusin', event => { if (menu && !menu.contains(event.target) && event.target !== menuTrigger) closeMenu(); });
    document.addEventListener('keydown', event => {
        if (!menu) return;
        const items = [...menu.querySelectorAll('button')], index = items.indexOf(document.activeElement);
        if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); closeMenu(true); }
        else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
            event.preventDefault(); items[event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
        }
    });
    window.addEventListener('resize', () => closeMenu());
    document.addEventListener('scroll', () => positionMenu(), true);
    return {
        render(data, options = {}) {
            const nextScope = options.scope || (options.archived ? 'archive' : 'library');
            if (owner !== getUser() || scope !== nextScope) {
                selection.clear(); managing = false; expandedSubject = null;
                const manageBtn = $('libraryManage');
                if (manageBtn) { manageBtn.textContent = '管理題庫'; manageBtn.setAttribute('aria-pressed', 'false'); }
                onManage(false);
            }
            owner = getUser(); catalog = { ...data }; scope = nextScope; archived = scope === 'archive'; folder = options.folder ?? null;
            if ('expandedSubject' in options) expandedSubject = options.expandedSubject;
            loaded = true; loading = false;
            selection = new Set([...selection].filter(key => catalog[key]));
            if (folder && !Object.keys(catalog).some(key => matchesScope(key) && describeBank(key).subject === folder)) {
                folder = null; expandedSubject = null; onFolder(null); onExpandedSubject?.(null);
            }
            query = normalizeSearchText(input.value); render();
        },
        filter(value) {
            if (query === value) return;
            query = value; selection.clear();
            const searching = Boolean(value);
            navigation.hidden = searching;
            grid.hidden = searching;
            if (bar) bar.hidden = searching || !managing;
        },
        toggleManage() { setManaging(!managing); },
        stopManaging() { setManaging(false); },
        setLoading(value = true) { loading = Boolean(value); if (!loaded || !Object.keys(catalog).length) render(); },
        resetForUser() { selection.clear(); expandedSubject = null; setManaging(false); dismiss(); status.textContent = ''; navigation.hidden = false; grid.hidden = false; },
    };
}
