// avl-report_programs-table.js — CNC Programs page logic
// Mirrors cutting.js selection pattern exactly.
// Depends on: Tabulator, SheetJS, jsPDF, html2canvas, qrcode.min.js, labels.js, tabledata.js

(function () {

    // ── Cabinet colour palette ────────────────────────────────────────────────────
    const COLORS = [
        'var(--color-cab-0)','var(--color-cab-1)','var(--color-cab-2)','var(--color-cab-3)','var(--color-cab-4)',
        'var(--color-cab-5)','var(--color-cab-6)','var(--color-cab-7)','var(--color-cab-8)','var(--color-cab-9)',
        'var(--color-cab-10)','var(--color-cab-11)','var(--color-cab-12)','var(--color-cab-13)','var(--color-cab-14)'
    ];
    const cabColor = idx => {
        if (idx === null || idx === undefined || idx < 0) return 'var(--color-cab-nocab)';
        return COLORS[idx % COLORS.length];
    };

    // ── Selection state (mirrors cutting.js _st) ─────────────────────────────────
    const _st = { selected: new Set(), lastClickIdx: -1 };

    // ── Persistence: completed programs ──────────────────────────────────────────
    const STORAGE_KEY = 'avl_prog_done';
    // Restore from embedded file state (if tabledata.js was downloaded with JSON_STATE="SAVED")
    if (window.AVL_SAVE) window.AVL_SAVE.restoreAll();
    function loadDone() {
        try { return new Set(JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')); }
        catch (e) { return new Set(); }
    }
    function saveDone(set) {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify([...set])); } catch (e) { }
    }
    const doneSet = loadDone();


    const getArray = (v) => {
        if (!v) return [];
        if (Array.isArray(v)) return v;
        if (typeof v === 'object') return [v];
        return [];
    };
    const flatPrograms = [];

    if (typeof reportData !== 'undefined' && reportData.Project && reportData.Project.INTERNALPRODUCTION) {
        const proj = reportData.Project;

        // Build SNR_CAB → { cabIdx, cab } lookup
        const cabBySNR = {};
        const cabinets = getArray(proj.CABINET);
        if (cabinets.length > 0) {
            const sortedCabs = [...cabinets];
            // Sort cabinets by SNR_CAB for consistent color indexing
            sortedCabs.sort((a, b) => {
                const valA = a.SNR_CAB === 'No CAB' ? 'ZZZZZ' : (a.SNR_CAB || 'No CAB');
                const valB = b.SNR_CAB === 'No CAB' ? 'ZZZZZ' : (b.SNR_CAB || 'No CAB');
                return String(valA).localeCompare(String(valB), undefined, { numeric: true });
            });
            sortedCabs.forEach((cab, cabIdx) => { if (cab.SNR_CAB) cabBySNR[cab.SNR_CAB] = { cabIdx, cab }; });
        }

        const parts = getArray(proj.INTERNALPRODUCTION);
        parts.forEach(part => {
            const programs = getArray(part.PROGRAMS);
            programs.forEach(prog => {
                if (!prog.PROG_FILENAME || !prog.PROG_FILENAME.trim()) return;

                const snr = part.SNR_CAB || '';
                const cabInfo = snr ? cabBySNR[snr] : null;
                const cabIdx  = cabInfo ? cabInfo.cabIdx : -1;
                const cab     = cabInfo ? cabInfo.cab    : null;
                if (!cabInfo) part.SNR_CAB = "No CAB";

                const uid = `${part.FILENAME}__${prog.PROG_FILENAME}`;

                // Tools by number, spindles by number
                const tools = getArray(prog.TOOLS);
                const spindles = getArray(prog.SPINDLES);
                const toolStrs = [
                    ...tools.map(t => t.TOOL_NUMBER ? `T${t.TOOL_NUMBER}` : '').filter(Boolean),
                    ...spindles.map(s => s.SPINDLE_NUMBER ? `S${s.SPINDLE_NUMBER}` : '').filter(Boolean)
                ];

                flatPrograms.push({
                    _uid: uid,
                    _cabIdx: cabIdx,
                    _cabDesc: cab ? (cab.DESCRIPTION_CAB || '') : '',
                    _partData: part,

                    SNR_CAB: part.SNR_CAB || '—',
                    SNR_CABList: part.SNR_CABList || '—',
                    DESCRIPTION: part.DESCRIPTION || '—',
                    FILENAME: part.FILENAME || '—',
                    PAN_MATREF: part.PAN_MATREF || '—',
                    PAN_LWEB: part.PAN_LWEB || '—',
                    PAN_WWEB: part.PAN_WWEB || '—',
                    LABEL_IMG_BASE64: part.LABEL_IMG_BASE64 || null,

                    PROG_FILENAME: prog.PROG_FILENAME || '—',
                    PROG_PHASENAME: prog.PROG_PHASENAME || '—',
                    PROG_COMMENT: prog.PROG_COMMENT || '',
                    PROG_TIME: prog.PROG_TIME != null ? prog.PROG_TIME : '—',
                    TOOLS_STR: toolStrs.join(', ') || '—',

                    done: doneSet.has(uid)
                });
            });
        });
    }

    // ── Tabulator reference ───────────────────────────────────────────────────────
    let tableRef = null;

    // ── Columns ───────────────────────────────────────────────────────────────────
    function getColumns(viewSec) {
        let w = {};
        const root = viewSec || document.getElementById('view-programs') || document;
        const tableContainer = root.querySelector("#data-table") || document.getElementById("data-table");
        if (tableContainer && tableContainer.dataset.colWidths) {
            try { w = JSON.parse(tableContainer.dataset.colWidths); } catch (e) {}
        }
        
        const t = (key) => window.AVL_LANG ? window.AVL_LANG.t(key) : key;

        return [
            // ── Completion checkbox ─────────────────────────────────────────────
            {
                title: '',
                titleDownload: 'Status',
                field: 'done',
                width: 38,
                minWidth: 38,
                hozAlign: 'center',
                vertAlign: 'middle',
                headerSort: false,
                cssClass: 'prog-check-cell',
                formatter: function (cell) {
                    const checked = cell.getValue() ? 'checked' : '';
                    return `<input type="checkbox" class="prog-check" ${checked} />`;
                },
                // Checkbox change — mirrors cut-cb change listener in cutting.js
                cellClick: function (e, cell) {
                    const cb = e.target.closest('.prog-check') || (e.target.classList.contains('prog-check') ? e.target : null);
                    if (!cb) return;
                    e.stopPropagation(); // do not bubble to row click
                    const row = cell.getRow();
                    const uid = row.getData()._uid;
                    const isDone = !row.getData().done; // toggle

                    // If this row is in the selection AND there are multiple selected,
                    // apply to all selected — mirrors cutting.js lines 335-346
                    const targets = (_st.selected.has(uid) && _st.selected.size > 1)
                        ? [..._st.selected]
                        : [uid];

                    targets.forEach(tid => {
                        // find the matching program
                        const prog = flatPrograms.find(p => p._uid === tid);
                        if (!prog) return;
                        prog.done = isDone;
                        if (isDone) doneSet.add(tid);
                        else doneSet.delete(tid);
                        // find and style the Tabulator row
                        const tRow = tableRef?.getRows('active').find(r => r.getData()._uid === tid);
                        if (tRow) applyRowClass(tRow, isDone);
                        const rowCb = tRow?.getElement()?.querySelector('.prog-check');
                        if (rowCb) rowCb.checked = isDone;
                    });

                    saveDone(doneSet);
                    _st.selected.clear();
                    updateSelectionBar();
                },
                accessorDownload: v => v ? '✓' : ''
            },

            // ── SNR ────────────────────────────────────────────────────────────
            {
                title: t('th.cabsnr'),
                field: 'SNR_CAB',
                sorter: 'alphanum',
                width: w["SNR_CAB"] || 65,
                formatter: function (cell) {
                    const d = cell.getRow().getData();
                    const col = cabColor(d._cabIdx);
                    return `<span style="display:inline-flex;align-items:center;gap:5px;">
                        <span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${col};flex-shrink:0;"></span>
                        <span>${d.SNR_CAB}</span>
                    </span>`;
                }
            },
            {
                title: t('th.cablist'),
                field: 'SNR_CABList',
                sorter: 'alphanum',
                width: w["SNR_CABList"] || 55
            },

            // ── Description ────────────────────────────────────────────────────
            {
                title: t('th.desc'),
                field: 'DESCRIPTION',
                width: w["DESCRIPTION"] || undefined,
                minWidth: 100,
                formatter: function (cell) {
                    const d = cell.getRow().getData();
                    return `<span style="font-weight:600;">${d.DESCRIPTION}</span>
                            <div style="margin-top:3px;font-size:0.82em;color:var(--color-text-placeholder);">${d.FILENAME}</div>`;
                }
            },
            {
                title: t('th.panelid'),
                field: 'FILENAME',
                visible: false,
                download: true
            },

            // ── Material ───────────────────────────────────────────────────────
            {
                title: t('th.matref'),
                field: 'PAN_MATREF',
                width: w["PAN_MATREF"] || 120
            },

            // ── L×B ───────────────────────────────────────────────────────────
            {
                title: window.AVL_LANG ? window.AVL_LANG.t('th.lxb') : 'L×B',
                field: 'PAN_LWEB',
                width: w["PAN_LWEB"] || 115,
                hozAlign: 'center',
                sorter: 'number',
                formatter: function (cell) {
                    const d = cell.getRow().getData();
                    return `${d.PAN_LWEB} × ${d.PAN_WWEB}`;
                },
                accessorDownload: function (v, d) {
                    return `${d.PAN_LWEB} × ${d.PAN_WWEB}`;
                }
            },

            // ── Phase ──────────────────────────────────────────────────────────
            {
                title: window.AVL_LANG ? window.AVL_LANG.t('th.phase') : 'Phase',
                field: 'PROG_PHASENAME',
                width: w["PROG_PHASENAME"] || 54,
                hozAlign: 'center'
            },

            // ── QR Code ── generated the same way as in labels.js ──────────────
            {
                title: window.AVL_LANG ? window.AVL_LANG.t('th.qr') : 'QR',
                field: 'PROG_FILENAME',
                width: 60,
                hozAlign: 'center',
                vertAlign: 'middle',
                headerSort: false,
                cssClass: 'prog-qr-cell',
                // Render a placeholder div; the QR is injected after the cell is in the DOM
                formatter: function (cell) {
                    const d = cell.getRow().getData();
                    const val = d.PROG_FILENAME;
                    if (!val || val === '—') return '<span style="opacity:0.25;">—</span>';
                    const uid = 'qr_' + d._uid.replace(/[^a-zA-Z0-9]/g, '_');
                    // Use setTimeout so the div is in the live DOM before QRCode runs
                    setTimeout(() => {
                        if (typeof QRCode === 'undefined') return;
                        const el = document.getElementById(uid);
                        if (!el || el.dataset.qrDone) return;
                        el.dataset.qrDone = '1';
                        el.innerHTML = '';
                        try {
                            new QRCode(el, {
                                text: val, width: 52, height: 52,
                                correctLevel: QRCode.CorrectLevel.M
                            });
                        } catch (e) { el.textContent = 'QR?'; }
                    }, 0);
                    return `<div id="${uid}" class="prog-qr-mini"></div>`;
                },
                download: false
            },

            // ── CNC Program filename ───────────────────────────────────────────
            {
                title: window.AVL_LANG ? window.AVL_LANG.t('th.cncprogram') : 'CNC Program',
                field: 'PROG_FILENAME',
                width: w["PROG_FILENAME"] || undefined,
                minWidth: 150,
                formatter: function (cell) {
                    const v = cell.getValue();
                    if (!v || v === '—') return '<span style="opacity:0.3;">—</span>';
                    return v;
                }
            },

            // ── Tools / Spindles (by number) ───────────────────────────────────
            {
                title: window.AVL_LANG ? window.AVL_LANG.t('th.tools') : 'Tools',
                field: 'TOOLS_STR',
                width: w["TOOLS_STR"] || undefined,
                minWidth: 100,
                formatter: function (cell) {
                    const val = cell.getValue();
                    if (!val || val === '—') return `<span style="opacity:0.3;">—</span>`;
                    return val;
                },
                tooltip: true
            },

            // ── Comment ───────────────────────────────────────────────────────
            {
                title: t('th.comment'),
                field: 'PROG_COMMENT',
                width: w["PROG_COMMENT"] || undefined,
                minWidth: 90,
                formatter: function (cell) {
                    const val = cell.getValue();
                    if (!val || !val.trim()) return `<span style="opacity:0.25;">—</span>`;
                    return `<span style="font-style:italic;font-size:0.88em;">${val.trim()}</span>`;
                }
            },

            // ── Time ──────────────────────────────────────────────────────────
            {
                title: window.AVL_LANG ? window.AVL_LANG.t('th.time') : 'Time (s)',
                field: 'PROG_TIME',
                width: w["PROG_TIME"] || 68,
                hozAlign: 'center',
                sorter: 'number'
            },

        ];
    }

    // ── Row class (done / selected) ───────────────────────────────────────────────
    function applyRowClass(row, isDone) {
        const el = row.getElement();
        if (!el) return;
        if (isDone) el.classList.add('prog-done');
        else el.classList.remove('prog-done');
    }

    function applySelectionClass(row, isSelected) {
        const el = row.getElement();
        if (!el) return;
        if (isSelected) el.classList.add('prog-selected');
        else el.classList.remove('prog-selected');
    }

    // ── Selection bar update ──────────────────────────────────────────────────────
    function updateSelectionBar() {
        const n = _st.selected.size;
        const bar = document.getElementById('prog-sel-bar');
        const txt = document.getElementById('prog-sel-text');
        if (bar) bar.style.display = n > 1 ? '' : 'none';
        if (txt) txt.textContent = `${n} selected`;

        // Update visual state on all rows
        if (!tableRef) return;
        tableRef.getRows('active').forEach(row => {
            applySelectionClass(row, _st.selected.has(row.getData()._uid));
        });
    }

    // ── DOMContentLoaded ─────────────────────────────────────────────────────────
    document.addEventListener('DOMContentLoaded', function () {

        const viewSec = document.getElementById('view-programs')
            || (document.getElementById('prog-sel-bar') ? document : null);
        if (!viewSec) return;
        const tableEl = viewSec.querySelector('#programs-table') || viewSec.querySelector('#data-table') || document.getElementById('programs-table');
        if (!tableEl) return;

        if (typeof reportData === 'undefined') {
            tableEl.innerHTML =
                "<p style='color:red;padding:20px'><strong>Error:</strong> tabledata.js not loaded.</p>";
            return;
        }

        tableRef = new Tabulator(tableEl, {
            data: flatPrograms,
            layout: 'fitColumns',
            height: '100%',
            initialSort: [
                { column: "SNR_CABList", dir: "asc" },
                { column: "SNR_CAB", dir: "asc" }
            ],
            columnDefaults: { tooltip: true },
            columns: getColumns(viewSec),
            rowFormatter: function (row) {
                if (row.getData().done) applyRowClass(row, true);
            }
        });

        // Re-apply classes after any render
        tableRef.on('renderComplete', function () {
            tableRef.getRows().forEach(row => {
                if (row.getData().done) applyRowClass(row, true);
                if (_st.selected.has(row.getData()._uid)) applySelectionClass(row, true);
            });
        });

        // ── Row click: Shift / Ctrl / normal — mirrors cutting.js lines 297-328
        tableRef.on('rowClick', function (e, row) {
            // Ignore clicks on checkbox or print button cells
            if (e.target.closest('.prog-check-cell') || e.target.closest('.prog-print-cell')) return;

            e.preventDefault();
            window.getSelection()?.removeAllRanges();

            const allRows = tableRef.getRows('active');
            const idx = allRows.indexOf(row);
            const uid = row.getData()._uid;

            if (e.shiftKey && _st.lastClickIdx >= 0) {
                // Range select from anchor to current — anchor stays fixed
                const lo = Math.min(_st.lastClickIdx, idx);
                const hi = Math.max(_st.lastClickIdx, idx);
                _st.selected.clear();
                for (let i = lo; i <= hi; i++) {
                    if (allRows[i]) _st.selected.add(allRows[i].getData()._uid);
                }
                // Do NOT update lastClickIdx
            } else if (e.ctrlKey || e.metaKey) {
                if (_st.selected.has(uid)) _st.selected.delete(uid);
                else _st.selected.add(uid);
                _st.lastClickIdx = idx;
            } else {
                if (_st.selected.has(uid)) {
                    _st.selected.delete(uid);
                } else {
                    _st.selected.clear();
                    _st.selected.add(uid);
                }
                _st.lastClickIdx = idx;
            }
            updateSelectionBar();
        });

        // ── "Mark done" button in the selection bar ────────────────────────────
        document.getElementById('prog-mark-done')?.addEventListener('click', () => {
            const targets = [..._st.selected];
            targets.forEach(tid => {
                const prog = flatPrograms.find(p => p._uid === tid);
                if (!prog) return;
                prog.done = true;
                doneSet.add(tid);
                const tRow = tableRef.getRows('active').find(r => r.getData()._uid === tid);
                if (tRow) {
                    applyRowClass(tRow, true);
                    const cb = tRow.getElement()?.querySelector('.prog-check');
                    if (cb) cb.checked = true;
                }
            });
            saveDone(doneSet);
            _st.selected.clear();
            updateSelectionBar();
        });

        // Item counter
        function updateCount() {
            const el = viewSec.querySelector('#item-count-display') || document.getElementById('item-count-display');
            if (!el) return;
            const n = tableRef.getData('active').length;
            el.innerHTML = window.AVL_LANG
                ? window.AVL_LANG.t('ui.totalitems', { count: n })
                : `Total: ${n} Items`;
        }

        // Lang reload
        window.addEventListener('avl:langChanged', () => {
            tableRef.setColumns(getColumns(viewSec));
            updateCount();
        });
        tableRef.on('tableBuilt', updateCount);
        tableRef.on('dataLoaded', updateCount);
        tableRef.on('dataFiltered', updateCount);

        // Search
        const searchInput = viewSec.querySelector('#global-search') || document.getElementById('global-search');
        if (searchInput) {
            searchInput.addEventListener('input', function (e) {
                const val = e.target.value.toLowerCase();
                tableRef.setFilter(function (data) {
                    return ['SNR_CAB', 'SNR_CABList', 'DESCRIPTION', 'FILENAME',
                        'PAN_MATREF', 'PROG_FILENAME', 'PROG_PHASENAME', 'TOOLS_STR', 'PROG_COMMENT']
                        .some(k => String(data[k] || '').toLowerCase().includes(val));
                });
            });
        }

        // Group By
        const groupBySelect = viewSec.querySelector('#group-by') || document.getElementById('group-by');
        if (groupBySelect) {
            groupBySelect.addEventListener('change', e => tableRef.setGroupBy(e.target.value || false));
        }

        // Export dropdown
        const exportBtn = viewSec.querySelector('#export-btn') || document.getElementById('export-btn');
        const exportMenu = viewSec.querySelector('#export-menu') || document.getElementById('export-menu');
        const exportCsv = viewSec.querySelector('#export-csv') || document.getElementById('export-csv');
        const exportXlsx = viewSec.querySelector('#export-xlsx') || document.getElementById('export-xlsx');

        if (exportBtn && exportMenu) {
            exportBtn.addEventListener('click', function (e) {
                e.stopPropagation();
                exportMenu.classList.toggle('show');
                exportBtn.classList.toggle('active');
            });

            if (exportCsv) {
                exportCsv.addEventListener('click', () => {
                    if (window.AVL_CSV) window.AVL_CSV.exportTabulator(tableRef, 'CNC_Programs.csv');
                    else tableRef.download('csv', 'CNC_Programs.csv', { delimiter: ';' });
                    exportMenu.classList.remove('show');
                    exportBtn.classList.remove('active');
                });
            }
            if (exportXlsx) {
                exportXlsx.addEventListener('click', () => {
                    if (window.AVL_CSV) window.AVL_CSV.exportTabulatorXLSX(tableRef, 'CNC_Programs.xlsx', { sheetName: 'CNC Programs' });
                    else tableRef.download('xlsx', 'CNC_Programs.xlsx', { sheetName: 'CNC Programs' });
                    exportMenu.classList.remove('show');
                    exportBtn.classList.remove('active');
                });
            }
        }

        // Save State
        document.getElementById('save-state-btn')?.addEventListener('click', () => {
            if (window.AVL_SAVE) window.AVL_SAVE.download();
        });

        // Footer
        if (reportData && reportData.Project) {
            const prj = reportData.Project;
            const setEl = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v || '—'; };
            setEl('foot-cus', prj.CUS_NAME);
            setEl('foot-projnr', prj.PRJ_NR);
            setEl('foot-eng', prj.ENGINEER);
            setEl('foot-projname', prj.PRJ_NAME);
            setEl('foot-projpos', prj.PRJ_POSITION);
            setEl('foot-report', (prj.REPORT_TYPE || '') + " | " + (prj.REPORT_VERSION || ''));
        }

        // Close export dropdown on outside click
        document.addEventListener('click', e => {
            if (exportMenu && exportBtn && !exportMenu.contains(e.target) && !exportBtn.contains(e.target)) {
                exportMenu.classList.remove('show');
                exportBtn.classList.remove('active');
            }
        });

    }); // DOMContentLoaded

    // ── Helpers ───────────────────────────────────────────────────────────────────
    function toggleDropdown(btnId, menuId) {
        document.getElementById(btnId)?.addEventListener('click', function (e) {
            e.stopPropagation();
            const menu = document.getElementById(menuId);
            const btn = document.getElementById(btnId);
            if (!menu) return;
            const isOpen = menu.classList.contains('show');
            document.querySelectorAll('.dropdown-menu').forEach(m => m.classList.remove('show'));
            document.querySelectorAll('.icon-action-btn').forEach(b => b.classList.remove('active'));
            if (!isOpen) { menu.classList.add('show'); btn.classList.add('active'); }
        });
    }
    function closeDropdown(menuId, btnId) {
        document.getElementById(menuId)?.classList.remove('show');
        document.getElementById(btnId)?.classList.remove('active');
    }

})();
