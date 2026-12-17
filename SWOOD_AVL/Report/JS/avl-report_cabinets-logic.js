// ── Cabinet colour palette (mirrors cutting.js) ──────────────────────────────
const _CAB_COLORS = [
    'var(--color-cab-0)','var(--color-cab-1)','var(--color-cab-2)','var(--color-cab-3)','var(--color-cab-4)',
    'var(--color-cab-5)','var(--color-cab-6)','var(--color-cab-7)','var(--color-cab-8)','var(--color-cab-9)',
    'var(--color-cab-10)','var(--color-cab-11)','var(--color-cab-12)','var(--color-cab-13)','var(--color-cab-14)'
];
function _cabColor(idx) {
    if (idx === null || idx === undefined || idx < 0) return 'var(--color-cab-nocab)';
    return _CAB_COLORS[idx % _CAB_COLORS.length];
}
function _cabDot(color, size) {
    const s = size || 10;
    return `<span style="display:inline-block;width:${s}px;height:${s}px;border-radius:2px;background:${color};flex-shrink:0;"></span>`;
}

document.addEventListener("DOMContentLoaded", () => {
    const secEl = document.getElementById('view-cabinets') || document;
    const getEl = (id) => secEl.querySelector('#' + id) || document.getElementById(id);

    // 1. Populate Footer Metadata
    const proj = (typeof reportData !== 'undefined' && reportData) ? reportData.Project : null;
    if (proj) {
        if (getEl('foot-cus')) getEl('foot-cus').innerText = proj.CUS_NAME || '';
        if (getEl('foot-projnr')) getEl('foot-projnr').innerText = proj.PRJ_NR || '';
        if (getEl('foot-eng')) getEl('foot-eng').innerText = proj.ENGINEER || '';
        if (getEl('foot-projname')) getEl('foot-projname').innerText = proj.PRJ_NAME || '';
        if (getEl('foot-projpos')) getEl('foot-projpos').innerText = proj.PRJ_POSITION || '';
        if (getEl('foot-report')) getEl('foot-report').innerText = (proj.REPORT_TYPE || '') + " | " + (proj.REPORT_VERSION || '');
    }

    // 2. Prepare Data
    const getArray = (v) => {
        if (!v) return [];
        if (Array.isArray(v)) return v;
        if (typeof v === 'object') return [v];
        return [];
    };
    const cabinetsRaw = (proj && proj.CABINET) ? getArray(proj.CABINET) : [];
    const cabinetsData = [...cabinetsRaw];
    
    // Sort cabinets by SNR_CAB before assigning color indices
    cabinetsData.sort((a, b) => {
        const valA = a.SNR_CAB === 'No CAB' ? 'ZZZZZ' : (a.SNR_CAB || 'No CAB');
        const valB = b.SNR_CAB === 'No CAB' ? 'ZZZZZ' : (b.SNR_CAB || 'No CAB');
        return String(valA).localeCompare(String(valB), undefined, { numeric: true });
    });
    
    cabinetsData.forEach((cab, i) => { cab._cabIdx = i; });

    // ── Project-level lookup maps (new structure) ─────────────────────────────
    const intProdMap  = {};
    const extProdMap  = {};
    const fittingsMap = {};
    if (proj) {
        getArray(proj.INTERNALPRODUCTION).forEach(p => { if(p.FILENAME) intProdMap[p.FILENAME]  = p; });
        getArray(proj.EXTERNALPRODUCTION).forEach(p => { if(p.FILENAME) extProdMap[p.FILENAME]  = p; });
        [...getArray(proj.FITTING), ...getArray(proj.FITTING_EFICAD)].forEach(f => { if(f.FILENAME) fittingsMap[f.FILENAME] = f; });
    }

    // ── Build No CAB fake cabinet for orphan components ──────────────────────
    const usedIntProds = new Set();
    const usedExtProds = new Set();
    const usedFittings = new Set();
    cabinetsData.forEach(cab => {
        getArray(cab.INTERNALPRODUCTION_PER_CAB).forEach(ref => usedIntProds.add(ref.FILENAME));
        getArray(cab.EXTERNALPRODUCTION_PER_CAB).forEach(ref => usedExtProds.add(ref.FILENAME));
        [...getArray(cab.FITTING_PER_CAB), ...getArray(cab.FITTING_EFICAD_PER_CAB)].forEach(ref => usedFittings.add(ref.FILENAME));
    });

    const cabFilenames = new Set(cabinetsData.map(c => c.FILENAME).filter(Boolean));
    const noCabInt = proj ? getArray(proj.INTERNALPRODUCTION).filter(p => !usedIntProds.has(p.FILENAME) && !cabFilenames.has(p.FILENAME)).map(p => ({FILENAME: p.FILENAME, QUANTITY: p.QTY || p.QUANTITY || "1"})) : [];
    const noCabExt = proj ? getArray(proj.EXTERNALPRODUCTION).filter(p => !usedExtProds.has(p.FILENAME)).map(p => ({FILENAME: p.FILENAME, QUANTITY: p.QTY || p.QUANTITY || "1"})) : [];
    const noCabFit = proj ? [...getArray(proj.FITTING), ...getArray(proj.FITTING_EFICAD)].filter(f => !usedFittings.has(f.FILENAME)).map(f => ({FILENAME: f.FILENAME, QUANTITY: f.QTY || f.QUANTITY || "1"})) : [];

    if (noCabInt.length > 0 || noCabExt.length > 0 || noCabFit.length > 0) {
        cabinetsData.push({
            _cabIdx: -1,
            SNR_CAB: "",
            DESCRIPTION_CAB: window.AVL_LANG && window.AVL_LANG.t ? window.AVL_LANG.t("type.nocab") : "NoCab Components",
            INTERNALPRODUCTION_PER_CAB: noCabInt,
            EXTERNALPRODUCTION_PER_CAB: noCabExt,
            FITTING_PER_CAB: noCabFit,
            QTY: "1"
        });
    }
    let cabinetsTable;
    let currentCabinetData = null; // Track current cabinet for default details

    const updateMasterCount = () => {
        const d = getEl('item-count-display');
        if (d) {
            const c = cabinetsTable ? cabinetsTable.getData("active").length : cabinetsData.length;
            d.innerHTML = window.AVL_LANG && window.AVL_LANG.t ? window.AVL_LANG.t("ui.totalitems", {count: c}) : `Total: ${c} items`;
        }
    };

    // 3. Initialize Cabinets Base Table
    const getCabinetColumns = () => {
        const imgPath = window.AVL_OFFLINE_MODE ? '_SOURCE/IMG/Cabs/' : '../IMG/Cabs/';

        return [
        {
            title: window.AVL_LANG && window.AVL_LANG.t ? window.AVL_LANG.t("th.cabsnr") : "SNR_CAB",
            field: "SNR_CAB",
            width: 100,
            minWidth: 90,
            widthGrow: 0,
            sorter: (a, b) => {
                if (a === b) return 0;
                if (a === "") return 1;
                if (b === "") return -1;
                return String(a).localeCompare(String(b), undefined, { numeric: true });
            },
            formatter: (cell) => {
                const row = cell.getRow().getData();
                const snr = row.SNR_CAB || "";
                const color = _cabColor(row._cabIdx ?? 0);
                return `<span style="display:inline-flex;align-items:center;gap:6px;">${_cabDot(color)}<span>${snr}</span></span>`;
            }
        },
        {
            title: window.AVL_LANG && window.AVL_LANG.t ? window.AVL_LANG.t("th.desc") : "Description",
            field: "DESCRIPTION_CAB",
            minWidth: 220,
            widthGrow: 2,
            formatter: (cell) => {
                const row = cell.getRow().getData();
                const desc = row.DESCRIPTION_CAB || "";
                const fn = row.FILENAME || "";
                return `<strong>${desc}</strong><br/><span style="color:var(--color-text-placeholder); font-size: 0.85em;">${fn}</span>`;
            }
        },
        { title: window.AVL_LANG && window.AVL_LANG.t ? window.AVL_LANG.t("th.quantity") : "Qty", field: "QTY", width: 80, minWidth: 72, widthGrow: 0, hozAlign: "center" },
        {
            title: window.AVL_LANG && window.AVL_LANG.t ? window.AVL_LANG.t("th.thumbnail") : "Thumbnail",
            field: "FILENAME",
            width: 240,
            minWidth: 180,
            widthGrow: 0,
            hozAlign: "center",
            headerSort: false,
            formatter: (cell) => {
                const fn = cell.getValue();
                if (!fn) return "";
                return `<img src="${imgPath}${fn}_CAB.jpg" style="max-height:140px; margin-top:5px; border-radius:4px;" onerror="this.style.display='none'" />`;
            }
        },
        { title: window.AVL_LANG && window.AVL_LANG.t ? window.AVL_LANG.t("th.comment") : "Comment", field: "COMMENT_CAB", minWidth: 160, widthGrow: 1.5 }
    ];
    };

    const cabContainer = getEl("cabinets-table");
    if (cabContainer) {
        if (typeof Tabulator !== 'undefined' && Tabulator.findTable) {
            const existing = Tabulator.findTable(cabContainer);
            if (existing && existing.length > 0) existing[0].destroy();
        }

        cabinetsTable = new Tabulator(cabContainer, {
            data: cabinetsData,
            layout: "fitColumns",
            responsiveLayout: "collapse",
            rowHeight: 160,
            initialSort: [
                { column: "SNR_CAB", dir: "asc" },
            ],
            columns: getCabinetColumns()
        });

        cabinetsTable.on("tableBuilt", updateMasterCount);
        cabinetsTable.on("dataLoaded", updateMasterCount);
        cabinetsTable.on("dataFiltered", updateMasterCount);
    }

    // 4. Search Filter
    const searchInput = getEl("global-search");
    if (searchInput && cabinetsTable) {
        searchInput.addEventListener("input", function () {
            const val = this.value;
            cabinetsTable.setFilter([
                [
                    { field: "SNR_CAB", type: "like", value: val },
                    { field: "DESCRIPTION_CAB", type: "like", value: val },
                    { field: "FILENAME", type: "like", value: val },
                    { field: "COMMENT_CAB", type: "like", value: val }
                ]
            ]);
        });
    }

    // 5. Master/Detail Logic (Scoped to view-cabinets container to prevent offline ID collision)
    let componentsTable = null;
    let isSyncing = false; // Flag to prevent recursion
    const masterView = getEl('master-view');
    const detailView = getEl('detail-view');
    const closeBtn = getEl('close-detail-btn');
    const thumbImg = secEl.querySelector('#thumb-img') || secEl.querySelector('#detail-thumbnail-img') || getEl('thumb-img');
    const detailGroupSelect = getEl('detail-group-by');
    const detailSearchInput = getEl('detail-global-search');
    const exportDetailBtn = getEl('export-detail-btn');
    const exportDetailMenu = getEl('export-detail-menu');
    const exportDetailCsv = getEl('export-detail-csv');
    const exportDetailXlsx = getEl('export-detail-xlsx');
    let currentDetailGroupBy = detailGroupSelect ? detailGroupSelect.value : 'typeSort';

    const formatDetailGroupLabel = (value) => {
        if (currentDetailGroupBy === 'typeSort') {
            const typeMap = { 1: "INTERNALPRODUCTION", 2: "EXTERNALPRODUCTION", 3: "FITTING" };
            const typeKey = typeMap[value] || value;
            return window.AVL_LANG && window.AVL_LANG.t ? window.AVL_LANG.t("type." + typeKey) : String(typeKey);
        }
        return (value === null || value === undefined || value === '') ? '—' : String(value);
    };

    const getDetailGroupByArg = (fieldVal) => {
        if (!fieldVal) return false;
        if (fieldVal === 'typeSort') return (data) => data.typeSort;
        return fieldVal;
    };

    const updateDetailCount = (filteredRows) => {
        const d = getEl('detail-item-count-display');
        if (d) {
            const c = Array.isArray(filteredRows)
                ? filteredRows.length
                : (componentsTable ? componentsTable.getData("active").length : 0);
            d.innerHTML = window.AVL_LANG && window.AVL_LANG.t ? window.AVL_LANG.t("ui.totalitems", {count: c}) : `Total: ${c} items`;
        }
    };

    const setThumbWithFallback = (imgEl, subPath) => {
        if (!imgEl || !subPath) return;
        const candidates = window.AVL_OFFLINE_MODE
            ? [`_SOURCE/IMG/${subPath}`, `_SOURCE_ASSETS/IMG/${subPath}`]
            : [`../IMG/${subPath}`, `../../_SOURCE_ASSETS/IMG/${subPath}`];
        let idx = 0;
        imgEl.onload = () => {
            imgEl.style.display = 'block';
        };
        imgEl.onerror = () => {
            idx++;
            if (idx < candidates.length) {
                imgEl.src = candidates[idx];
            } else {
                imgEl.style.display = 'none';
            }
        };
        imgEl.src = candidates[0];
    };

    // Panel Details Logic (Supports Cabinet, Fitting & Component views)
    const updatePanelDetails = (data) => {
        const cabGroup = getEl('cabinet-info-group');
        const compGroup = getEl('component-info-group') || getEl('panel-info-group');
        const fitGroup = getEl('fitting-info-group');
        const header = getEl('details-header');
        if (!cabGroup || !compGroup || !header) return;

        const t = (...args) => window.AVL_LANG && window.AVL_LANG.t ? window.AVL_LANG.t(...args) : args[0];

        // Hide all groups first
        cabGroup.style.display = 'none';
        compGroup.style.display = 'none';
        if (fitGroup) fitGroup.style.display = 'none';

        if (!data) {
            // SHOW CABINET INFO (Nothing selected in components table)
            header.innerText = t("ui.cabinfo") || "Cabinet Info";
            if (currentCabinetData) {
                if (getEl('cab-detail-snr')) getEl('cab-detail-snr').innerText = currentCabinetData.SNR_CAB || '-';
                if (getEl('cab-detail-desc')) getEl('cab-detail-desc').innerText = currentCabinetData.DESCRIPTION_CAB || '-';
                if (getEl('cab-detail-qty')) getEl('cab-detail-qty').innerText = currentCabinetData.QTY || '-';
                if (getEl('cab-detail-file')) getEl('cab-detail-file').innerText = currentCabinetData.FILENAME || '-';
                if (getEl('cab-detail-comment')) getEl('cab-detail-comment').innerText = currentCabinetData.COMMENT_CAB || '-';
                if (thumbImg) {
                    thumbImg.style.transform = '';
                    if (currentCabinetData.FILENAME) {
                        setThumbWithFallback(thumbImg, `Cabs/${currentCabinetData.FILENAME}_CAB.jpg`);
                    } else {
                        thumbImg.style.display = 'none';
                    }
                }
            }
            cabGroup.style.display = 'flex';
            return;
        }

        if (data._type === 'FITTING') {
            // SHOW FITTING INFO
            if (fitGroup) fitGroup.style.display = 'flex';
            header.innerText = t("ui.fitinfo") || "Fitting Info";
            if (getEl('fit-detail-file')) getEl('fit-detail-file').innerText = data.FILENAME || '-';
            if (getEl('fit-detail-supplier')) getEl('fit-detail-supplier').innerText = data.SUPPLIER || '-';
            if (getEl('fit-detail-code')) getEl('fit-detail-code').innerText = data.SUPPLIERCODE || '-';
            if (getEl('fit-detail-desc-ext')) getEl('fit-detail-desc-ext').innerText = data.DESCRIPTION_EXTENDED || '-';
            if (thumbImg) {
                thumbImg.style.transform = 'scale(1.3)';
                setThumbWithFallback(thumbImg, `Fittings/${data.FILENAME}_Fitting.jpg`);
            }
            return;
        }

        // SHOW COMPONENT INFO (Production Parts)
        header.innerText = t("ui.compinfo") || "Component Info";
        if (getEl('detail-eb-l')) getEl('detail-eb-l').innerText = data.PAN_EBL_MATREF || '-';
        if (getEl('detail-eb-r')) getEl('detail-eb-r').innerText = data.PAN_EBR_MATREF || '-';
        if (getEl('detail-eb-f')) getEl('detail-eb-f').innerText = data.PAN_EBF_MATREF || '-';
        if (getEl('detail-eb-b')) getEl('detail-eb-b').innerText = data.PAN_EBB_MATREF || '-';
        if (getEl('detail-lam-o')) getEl('detail-lam-o').innerText = data.PAN_LAMTOP_MATREF || '-';
        if (getEl('detail-lam-u')) getEl('detail-lam-u').innerText = data.PAN_LAMBOT_MATREF || '-';

        let cncA = '-', cncB = '-';
        getArray(data.PROGRAMS).forEach(p => {
            if (p && p.PROG_PHASENAME === 'A') cncA = p.PROG_FILENAME || '-';
            if (p && p.PROG_PHASENAME === 'B') cncB = p.PROG_FILENAME || '-';
        });
        if (getEl('detail-cnc-a')) getEl('detail-cnc-a').innerText = cncA;
        if (getEl('detail-cnc-b')) getEl('detail-cnc-b').innerText = cncB;

        if (getEl('comp-detail-comment')) getEl('comp-detail-comment').innerText = data.COMMENT || '—';

        compGroup.style.display = 'flex';
        if (thumbImg) {
            thumbImg.style.transform = '';
            setThumbWithFallback(thumbImg, `Labels/${data.FILENAME}_Label.jpg`);
        }
    };

    const getViewer = () => (window.getAVLViewer ? window.getAVLViewer('cabinets') : null);

    // Reverse Selection Listener (FROM 3D VIEWER -> TABLE)
    const handleCabinetComponentSelected = (name) => {
        if (!componentsTable || isSyncing) return;
        isSyncing = true;
        try {
            if (!name) {
                componentsTable.deselectRow();
                updatePanelDetails(null);
                return;
            }
            const rows = componentsTable.getRows("active");
            const query = String(name).toLowerCase();
            const segments = query.split('/').map(s => s.replace(/-\d+$/, ''));
            const lastBase = segments[segments.length - 1] || '';

            let target = rows.find(r => {
                const fn = String(r.getData().FILENAME || '').toLowerCase();
                return fn && fn === lastBase;
            });
            if (!target) {
                target = rows.find(r => {
                    const fn = String(r.getData().FILENAME || '').toLowerCase();
                    return fn && segments.includes(fn);
                });
            }
            if (!target) {
                target = rows.find(r => {
                    const fn = String(r.getData().FILENAME || '').toLowerCase();
                    return fn && (query.includes(fn) || fn.includes(query));
                });
            }

            if (target) {
                if (!target.isSelected()) {
                    componentsTable.deselectRow();
                    target.select();
                }
                try { target.scrollTo("center", true); } catch (e) {}
                updatePanelDetails(target.getData());
            } else {
                componentsTable.deselectRow();
                updatePanelDetails(null);
            }
        } finally {
            isSyncing = false;
        }
    };
    window.onComponentSelected = handleCabinetComponentSelected;
    const initialViewer = getViewer();
    if (initialViewer && initialViewer.setOnComponentSelected) {
        initialViewer.setOnComponentSelected(handleCabinetComponentSelected);
    }

    const getComponentColumns = () => {
        const t = (...args) => window.AVL_LANG && window.AVL_LANG.t ? window.AVL_LANG.t(...args) : args[0];
        const fmtDimDownload = (v) => (v !== '' && v != null) ? (window.AVL_UNITS ? window.AVL_UNITS.formatDim(v) : v) : '';

        return [
            {
                title: t("th.desc"),
                titleDownload: t("th.desc"),
                field: "DESCRIPTION",
                minWidth: 140,
                widthGrow: 1,
                formatter: (cell) => {
                    const row = cell.getRow().getData();
                    return `<strong>${row.DESCRIPTION || ''}</strong><br/><span class="component-filename" style="font-size: 0.85em;">${row.FILENAME || ''}</span>`;
                }
            },
            { title: t("th.panelid"), field: "FILENAME", visible: false, download: true },
            { title: t("th.quantity"), field: "QTY", width: 80, minWidth: 78, widthGrow: 0, hozAlign: "center", sorter: "number" },
            { title: t("th.matref"), field: "PAN_MATREF", width: 106, minWidth: 98, widthGrow: 0 },
            {
                title: t("th.length"),
                field: "PAN_LWEB",
                width: 74,
                minWidth: 72,
                widthGrow: 0,
                hozAlign: "center",
                sorter: "number",
                formatter: (cell) => {
                    const data = cell.getRow().getData();
                    const val = data.PAN_LWEB || "";
                    const raw = data.PAN_STL || "";
                    const fmtVal = (window.AVL_UNITS && val !== '') ? window.AVL_UNITS.formatDim(val) : val;
                    const fmtRaw = (window.AVL_UNITS && raw !== '') ? window.AVL_UNITS.formatDim(raw) : raw;
                    if (!raw || raw === val) return fmtVal;
                    return `<span>${fmtVal}</span><div style="margin-top: 4px;"><span class="raw-dimension" style="font-size: 0.85em;">${fmtRaw}</span></div>`;
                },
                accessorDownload: fmtDimDownload
            },
            { title: t("th.rawlength"), field: "PAN_STL", visible: false, download: true, accessorDownload: fmtDimDownload },
            {
                title: t("th.width"),
                field: "PAN_WWEB",
                width: 74,
                minWidth: 72,
                widthGrow: 0,
                hozAlign: "center",
                sorter: "number",
                formatter: (cell) => {
                    const data = cell.getRow().getData();
                    const val = data.PAN_WWEB || "";
                    const raw = data.PAN_STW || "";
                    const fmtVal = (window.AVL_UNITS && val !== '') ? window.AVL_UNITS.formatDim(val) : val;
                    const fmtRaw = (window.AVL_UNITS && raw !== '') ? window.AVL_UNITS.formatDim(raw) : raw;
                    if (!raw || raw === val) return fmtVal;
                    return `<span>${fmtVal}</span><div style="margin-top: 4px;"><span class="raw-dimension" style="font-size: 0.85em;">${fmtRaw}</span></div>`;
                },
                accessorDownload: fmtDimDownload
            },
            { title: t("th.rawwidth"), field: "PAN_STW", visible: false, download: true, accessorDownload: fmtDimDownload },
            {
                title: t("th.thickness"),
                field: "PAN_TWL",
                width: 70,
                minWidth: 68,
                widthGrow: 0,
                hozAlign: "center",
                sorter: "number",
                formatter: (cell) => {
                    const data = cell.getRow().getData();
                    const val = data.PAN_TWL || "";
                    const raw = data.PAN_STT || "";
                    const fmtVal = (window.AVL_UNITS && val !== '') ? window.AVL_UNITS.formatDim(val) : val;
                    const fmtRaw = (window.AVL_UNITS && raw !== '') ? window.AVL_UNITS.formatDim(raw) : raw;
                    if (!raw || raw === val) return fmtVal;
                    return `<span>${fmtVal}</span><div style="margin-top: 4px;"><span class="raw-dimension" style="font-size: 0.85em;">${fmtRaw}</span></div>`;
                },
                accessorDownload: fmtDimDownload
            },
            { title: t("th.rawthickness"), field: "PAN_STT", visible: false, download: true, accessorDownload: fmtDimDownload },
            {
                title: t("th.edges"),
                field: "PAN_EBCOUNT",
                width: 78,
                minWidth: 76,
                widthGrow: 0,
                hozAlign: "center",
                vertAlign: "middle",
                headerSort: true,
                sorter: "number",
                cssClass: "edge-icon-cell",
                formatter: function(cell) {
                    const data = cell.getRow().getData();
                    const hasL = !!(data.PAN_EBL_NAME && data.PAN_EBL_NAME.trim());
                    const hasR = !!(data.PAN_EBR_NAME && data.PAN_EBR_NAME.trim());
                    const hasF = !!(data.PAN_EBF_NAME && data.PAN_EBF_NAME.trim());
                    const hasB = !!(data.PAN_EBB_NAME && data.PAN_EBB_NAME.trim());

                    if (!data.PAN_EBCOUNT && data.PAN_EBCOUNT !== "0" && data.PAN_EBCOUNT !== 0) return "";
                    const s = 24, p = 2;
                    function edge(x1, y1, x2, y2, active) {
                        return active
                            ? '<line class="solid-edge" x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" stroke-width="2.5" stroke-linecap="round" stroke="currentColor"/>'
                            : '<line class="dashed-edge" x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" stroke="currentColor" stroke-width="1.2" stroke-dasharray="3 2" stroke-linecap="round" opacity="0.35"/>';
                    }
                    return '<svg width="'+s+'" height="'+s+'" viewBox="0 0 '+s+' '+s+'" xmlns="http://www.w3.org/2000/svg" style="display:block;margin:auto;">'
                        + edge(p, p, s-p, p, hasB) + edge(p, s-p, s-p, s-p, hasF) + edge(p, p, p, s-p, hasL) + edge(s-p, p, s-p, s-p, hasR)
                        + '</svg>';
                }
            }
        ];
    };

    const openDetail = (cabData) => {
        currentCabinetData = cabData;
        if (masterView) masterView.style.display = 'none';
        if (detailView) detailView.style.display = 'flex';
        if (detailSearchInput) detailSearchInput.value = '';
        currentDetailGroupBy = detailGroupSelect ? detailGroupSelect.value : 'typeSort';

        const titleEl = getEl('detail-title');
        if (titleEl) {
            const snr = cabData.SNR_CAB || '';
            const desc = cabData.DESCRIPTION_CAB || '';
            titleEl.innerText = snr ? `${snr} - ${desc}` : desc;
        }

        // Load 3D model
        const viewer = getViewer();
        if (viewer) {
            viewer.setOnComponentSelected(handleCabinetComponentSelected);
            viewer.highlightComponentByName("");
            requestAnimationFrame(() => viewer.resize());
            setTimeout(() => viewer.resize(), 60);

            const glbPrefix = window.AVL_OFFLINE_MODE ? '_SOURCE/GLB/' : '../GLB/';
            viewer.loadGLBFromURL(cabData.FILENAME ? `${glbPrefix}${cabData.FILENAME}.glb` : '');
        } else {
            if (window.highlightComponentByName) window.highlightComponentByName("");
            requestAnimationFrame(() => {
                if (window.resizeViewer) window.resizeViewer();
                else window.dispatchEvent(new Event('resize'));
            });
            setTimeout(() => {
                if (window.resizeViewer) window.resizeViewer();
                else window.dispatchEvent(new Event('resize'));
            }, 60);

            if (window.loadGLBFromURL) {
                const glbPrefix = window.AVL_OFFLINE_MODE ? '_SOURCE/GLB/' : '../GLB/';
                window.loadGLBFromURL(cabData.FILENAME ? `${glbPrefix}${cabData.FILENAME}.glb` : '');
            }
        }

        // Set initial Panel Details to Cabinet Info
        updatePanelDetails(null);

        // Build Flattened Components List
        const allComp = [];

        getArray(cabData.INTERNALPRODUCTION_PER_CAB).forEach(ref => {
            const base = intProdMap[ref.FILENAME] || {};
            allComp.push({
                ...base,
                QTY: ref.QUANTITY || base.QTY || "1",
                FILENAME: ref.FILENAME,
                DESCRIPTION: base.DESCRIPTION || ref.FILENAME,
                _type: "INTERNALPRODUCTION",
                typeSort: 1
            });
        });

        getArray(cabData.EXTERNALPRODUCTION_PER_CAB).forEach(ref => {
            const base = extProdMap[ref.FILENAME] || {};
            allComp.push({
                ...base,
                QTY: ref.QUANTITY || base.QTY || "1",
                FILENAME: ref.FILENAME,
                DESCRIPTION: base.DESCRIPTION || ref.FILENAME,
                _type: "EXTERNALPRODUCTION",
                typeSort: 2
            });
        });

        [...getArray(cabData.FITTING_PER_CAB), ...getArray(cabData.FITTING_EFICAD_PER_CAB)].forEach(ref => {
            const base = fittingsMap[ref.FILENAME] || {};
            allComp.push({
                ...base,
                QTY: ref.QUANTITY || base.QTY || "1",
                FILENAME: ref.FILENAME,
                DESCRIPTION: base.DESCRIPTION || ref.FILENAME,
                _type: "FITTING",
                typeSort: 3
            });
        });

        const compContainer = getEl("detail-components-table");
        if (compContainer) {
            if (typeof Tabulator !== 'undefined' && Tabulator.findTable) {
                const existingComp = Tabulator.findTable(compContainer);
                if (existingComp && existingComp.length > 0) existingComp[0].destroy();
            }

            componentsTable = new Tabulator(compContainer, {
                data: allComp,
                layout: "fitColumns",
                groupBy: getDetailGroupByArg(currentDetailGroupBy),
                groupHeader: (value, count) => {
                    return `${formatDetailGroupLabel(value)} <span>(${count})</span>`;
                },
                selectableRows: 1,
                columns: getComponentColumns()
            });

            componentsTable.on("tableBuilt", () => updateDetailCount());
            componentsTable.on("dataLoaded", () => updateDetailCount());
            componentsTable.on("dataFiltered", (filters, rows) => updateDetailCount(rows));

            componentsTable.on("rowSelectionChanged", (data, rows) => {
                if (isSyncing) return;
                isSyncing = true;
                try {
                    const v = getViewer();
                    if (rows.length > 0) {
                        const cdata = rows[0].getData();
                        if (v) v.highlightComponentByName(cdata.FILENAME);
                        else if (window.highlightComponentByName) window.highlightComponentByName(cdata.FILENAME);
                        updatePanelDetails(cdata);
                    } else {
                        if (v) v.highlightComponentByName("");
                        else if (window.highlightComponentByName) window.highlightComponentByName("");
                        updatePanelDetails(null);
                    }
                } finally {
                    isSyncing = false;
                }
            });

            // Toggle-off: clicking an already-selected row deselects it and clears highlight
            let prevSelectedRowOnMouseDown = null;
            componentsTable.on("rowMouseDown", (e, row) => {
                prevSelectedRowOnMouseDown = row.isSelected() ? row : null;
            });
            componentsTable.on("rowClick", (e, row) => {
                if (prevSelectedRowOnMouseDown === row && row.isSelected()) {
                    row.deselect();
                }
                prevSelectedRowOnMouseDown = null;
            });

            updateDetailCount();
            setTimeout(() => {
                if (componentsTable) componentsTable.redraw(true);
            }, 60);
        }
    };

    if (detailGroupSelect) {
        detailGroupSelect.addEventListener("change", (e) => {
            currentDetailGroupBy = e.target.value;
            if (componentsTable) {
                componentsTable.setGroupBy(getDetailGroupByArg(currentDetailGroupBy));
            }
        });
    }

    if (detailSearchInput) {
        detailSearchInput.addEventListener("input", (e) => {
            if (!componentsTable) return;
            const val = e.target.value.toLowerCase();
            componentsTable.setFilter((data) => {
                return ['DESCRIPTION', 'FILENAME', 'PAN_MATREF', 'PAN_LWEB', 'PAN_WWEB', 'PAN_TWL', 'SUPPLIER', 'SUPPLIERCODE', 'COMMENT']
                    .some(k => String(data[k] || '').toLowerCase().includes(val));
            });
        });
    }

    const getDetailExportBaseName = () => {
        const snr = currentCabinetData && currentCabinetData.SNR_CAB ? String(currentCabinetData.SNR_CAB).trim() : '';
        const desc = currentCabinetData && currentCabinetData.DESCRIPTION_CAB ? String(currentCabinetData.DESCRIPTION_CAB).trim() : 'Cabinet';
        const safe = [snr, desc].filter(Boolean).join('_').replace(/[/\\?%*:|"<>]/g, '_');
        return `${safe || 'Cabinet'}_Components`;
    };

    if (exportDetailBtn && exportDetailMenu) {
        exportDetailBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            exportDetailMenu.classList.toggle("show");
            exportDetailBtn.classList.toggle("active");
        });

        document.addEventListener("click", (e) => {
            if (!exportDetailMenu.contains(e.target) && !exportDetailBtn.contains(e.target)) {
                exportDetailMenu.classList.remove("show");
                exportDetailBtn.classList.remove("active");
            }
        });

        if (exportDetailCsv) {
            exportDetailCsv.addEventListener("click", () => {
                if (componentsTable) {
                    const fmtGroup = (key, count) => `${formatDetailGroupLabel(key)} (${count})`;
                    if (window.AVL_CSV) {
                        window.AVL_CSV.exportTabulator(componentsTable, `${getDetailExportBaseName()}.csv`, { formatGroupHeader: fmtGroup });
                    } else {
                        componentsTable.download("csv", `${getDetailExportBaseName()}.csv`, { delimiter: ";" });
                    }
                }
                exportDetailMenu.classList.remove("show");
                exportDetailBtn.classList.remove("active");
            });
        }

        if (exportDetailXlsx) {
            exportDetailXlsx.addEventListener("click", () => {
                if (componentsTable) {
                    const fmtGroup = (key, count) => `${formatDetailGroupLabel(key)} (${count})`;
                    if (window.AVL_CSV) {
                        window.AVL_CSV.exportTabulatorXLSX(componentsTable, `${getDetailExportBaseName()}.xlsx`, { sheetName: "Components", formatGroupHeader: fmtGroup });
                    } else {
                        componentsTable.download("xlsx", `${getDetailExportBaseName()}.xlsx`, { sheetName: "Components" });
                    }
                }
                exportDetailMenu.classList.remove("show");
                exportDetailBtn.classList.remove("active");
            });
        }
    }

    window.addEventListener("avl:langChanged", () => {
        if (cabinetsTable) cabinetsTable.setColumns(getCabinetColumns());
        updateMasterCount();
        if (componentsTable) {
            componentsTable.setColumns(getComponentColumns());
            if (currentDetailGroupBy === 'typeSort') {
                componentsTable.setGroupBy(getDetailGroupByArg('typeSort'));
            }
            updateDetailCount();
        }
    });

    window.addEventListener("avl:unitChanged", () => {
        if (componentsTable) {
            componentsTable.setColumns(getComponentColumns());
        }
    });

    if (cabinetsTable) {
        cabinetsTable.on("rowClick", (e, row) => {
            openDetail(row.getData());
        });
    }

    if (closeBtn) {
        closeBtn.addEventListener('click', () => {
            if (detailView) detailView.style.display = 'none';
            if (masterView) masterView.style.display = 'flex';
            const v = getViewer();
            if (v) v.highlightComponentByName("");
            else if (window.highlightComponentByName) window.highlightComponentByName("");
            if (componentsTable) componentsTable.deselectRow();
            currentCabinetData = null;
            updatePanelDetails(null);
        });
    }
});
