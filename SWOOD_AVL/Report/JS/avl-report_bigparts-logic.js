// Data processing and table initialization for BigParts Report
document.addEventListener("DOMContentLoaded", () => {

    // 3. UI References (Scoped to view-bigparts container to prevent offline ID collision)
    const secEl = document.getElementById('view-bigparts') || document;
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

    // 2. Helper Functions
    const getArray = (v) => {
        if (!v) return [];
        if (Array.isArray(v)) return v;
        if (typeof v === 'object') return [v];
        return [];
    };

    const setText = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.innerText = val !== undefined && val !== null ? val : '-';
    };

    // Extract BigPart assemblies list
    const allIntProds = proj ? getArray(proj.INTERNALPRODUCTION) : [];
    const bpaList = proj ? getArray(proj.BIGPART_ASSEMBLY) : [];
    const bpList = proj ? getArray(proj.BIGPART) : [];
    const spList = proj ? getArray(proj.SMALLPART) : [];

    const bigPartAssemblies = [];
    if (bpaList.length > 0) {
        bpaList.forEach(bpa => {
            const copy = { ...bpa };
            if (!copy.BPINDEX && copy.FILENAME) {
                const matchBp = bpList.find(b => b.FILENAME === copy.FILENAME);
                if (matchBp && matchBp.BPINDEX) copy.BPINDEX = matchBp.BPINDEX;
            }
            bigPartAssemblies.push(copy);
        });
    } else if (bpList.length > 0) {
        bpList.forEach(bp => {
            bigPartAssemblies.push({ ...bp });
        });
    } else {
        allIntProds.forEach(pan => {
            if (pan.BPINDEX || pan.TO_BIGPART) {
                bigPartAssemblies.push({ ...pan });
            }
        });
    }

    // Sort Assemblies by BPINDEX numeric
    bigPartAssemblies.sort((a, b) => {
        return String(a.BPINDEX || '').localeCompare(String(b.BPINDEX || ''), undefined, { numeric: true });
    });

    const masterView = getEl('master-view');
    const detailView = getEl('detail-view');
    const closeBtn = getEl('close-detail-btn');
    const thumbImg = secEl.querySelector('#detail-thumbnail-img') || getEl('detail-thumbnail-img') || secEl.querySelector('#thumb-img') || getEl('thumb-img');

    let bigPartsTable;
    let smallPartsTable;
    let summaryTable;
    let currentAssemblyData = null;
    let currentDetailDataCount = 0;
    let isSyncing = false;

    const getViewer = () => (window.getAVLViewer ? window.getAVLViewer('bigparts') : null);

    const setThumbWithFallback = (imgEl, subPaths) => {
        if (!imgEl) return;
        const list = Array.isArray(subPaths) ? subPaths : [subPaths];
        const candidates = [];
        const add = (p) => { if (p && !candidates.includes(p)) candidates.push(p); };
        list.forEach(subPath => {
            if (!subPath) return;
            if (window.AVL_OFFLINE_MODE) {
                add(`_SOURCE/IMG/${subPath}`);
                add(`_SOURCE_ASSETS/IMG/${subPath}`);
            } else {
                add(`../IMG/${subPath}`);
                add(`../../_SOURCE_ASSETS/IMG/${subPath}`);
            }
        });
        if (candidates.length === 0) {
            imgEl.style.display = 'none';
            return;
        }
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

    const t = (key, params) => (window.AVL_LANG && window.AVL_LANG.t) ? window.AVL_LANG.t(key, params) : key;

    // ── Update Details Panel (Supports BigPart & SmallPart views) ────────────────
    const updatePanelDetails = (data) => {
        const bpGroup = secEl.querySelector('#bigpart-info-group') || document.getElementById('bigpart-info-group');
        const compGroup = secEl.querySelector('#component-info-group') || document.getElementById('component-info-group');
        const header = secEl.querySelector('#details-header') || document.getElementById('details-header');

        const setSecText = (id, val) => {
            const el = secEl.querySelector('#' + id) || document.getElementById(id);
            if (el) el.innerText = val !== undefined && val !== null ? val : '-';
        };

        if (bpGroup) bpGroup.style.display = 'none';
        if (compGroup) compGroup.style.display = 'none';

        if (!data) {
            // SHOW BIGPART INFO (Default)
            if (bpGroup) bpGroup.style.display = 'flex';
            if (header) header.innerText = t("th.bp_info") || "Big Part Info";
            
            if (currentAssemblyData) {
                setSecText('bp-detail-bpindex', currentAssemblyData.BPINDEX || '-');
                setSecText('bp-detail-desc', currentAssemblyData.DESCRIPTION || '-');
                setSecText('bp-detail-qty', currentAssemblyData.QUANTITY || '1');
                setSecText('bp-detail-file', currentAssemblyData.FILENAME || '-');
                setSecText('bp-detail-comment', currentAssemblyData.COMMENT || '-');
                if (thumbImg) {
                    const fn = currentAssemblyData.FILENAME;
                    setThumbWithFallback(thumbImg, fn ? [`BPASM/${fn}_BPASM.jpg`, `Labels/${fn}_Label.jpg`] : []);
                }
            }
            return;
        }

        // SHOW COMPONENT INFO (Production Parts / SmallParts)
        if (compGroup) compGroup.style.display = 'flex';
        if (header) header.innerText = t("ui.compinfo") || "Component Info";

        // Edges
        setSecText('detail-eb-l', data.PAN_EBL_MATREF || '-');
        setSecText('detail-eb-r', data.PAN_EBR_MATREF || '-');
        setSecText('detail-eb-f', data.PAN_EBF_MATREF || '-');
        setSecText('detail-eb-b', data.PAN_EBB_MATREF || '-');

        // Laminate
        setSecText('detail-lam-o', data.PAN_LAMTOP_MATREF || '-');
        setSecText('detail-lam-u', data.PAN_LAMBOT_MATREF || '-');

        // CNC
        let cncA = '-', cncB = '-';
        if (data.PROGRAMS && Array.isArray(data.PROGRAMS)) {
            data.PROGRAMS.forEach(p => {
                if (p.PROG_PHASENAME === 'A') cncA = p.PROG_FILENAME || '-';
                if (p.PROG_PHASENAME === 'B') cncB = p.PROG_FILENAME || '-';
            });
        }
        setSecText('detail-cnc-a', cncA);
        setSecText('detail-cnc-b', cncB);

        // Comment
        const compCommentEl = secEl.querySelector('#comp-detail-comment') || document.getElementById('comp-detail-comment');
        if (compCommentEl) compCommentEl.innerText = data.COMMENT || '—';

        // Thumbnail
        if (thumbImg) {
            setThumbWithFallback(thumbImg, data.FILENAME ? `Labels/${data.FILENAME}_Label.jpg` : []);
        }
    };

    // Reverse Selection Listener (FROM 3D VIEWER -> SMALLPARTS TABLE)
    const handleBigPartComponentSelected = (name) => {
        if (!smallPartsTable || isSyncing) return;
        isSyncing = true;
        try {
            if (!name) {
                smallPartsTable.deselectRow();
                updatePanelDetails(null);
                return;
            }
            const rows = smallPartsTable.getRows("active");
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
                    smallPartsTable.deselectRow();
                    target.select();
                }
                try { target.scrollTo("center", true); } catch (e) {}
                updatePanelDetails(target.getData());
            } else {
                smallPartsTable.deselectRow();
                updatePanelDetails(null);
            }
        } finally {
            isSyncing = false;
        }
    };
    const initialViewer = getViewer();
    if (initialViewer && initialViewer.setOnComponentSelected) {
        initialViewer.setOnComponentSelected(handleBigPartComponentSelected);
    }

    // 4. Master Table Initialization
    const updateMasterCount = () => {
        const d = getEl('item-count-display');
        if (d) {
            const c = bigPartsTable ? bigPartsTable.getData("active").length : bigPartAssemblies.length;
            d.innerHTML = t("ui.totalitems", { count: c });
        }
    };

    const updateDetailCount = (filteredRows) => {
        const d = getEl('detail-item-count-display');
        if (d) {
            const c = Array.isArray(filteredRows)
                ? filteredRows.length
                : (smallPartsTable ? smallPartsTable.getData("active").length : currentDetailDataCount);
            d.innerHTML = t("ui.totalitems", { count: c });
        }
    };

    const getMasterColumns = () => {
        const imgFolder = window.AVL_OFFLINE_MODE ? '_SOURCE/IMG/' : '../IMG/';

        return [
            { title: t("th.bpindex"), field: "BPINDEX", width: 85, minWidth: 75, widthGrow: 0, sorter: "number" },
            {
                title: t("th.desc"),
                field: "DESCRIPTION",
                minWidth: 220,
                widthGrow: 2,
                formatter: (cell) => {
                    const data = cell.getRow().getData();
                    return `<strong>${data.DESCRIPTION || ""}</strong><br/><span style="color:var(--color-text-placeholder); font-size: 0.85em;">${data.FILENAME || ""}</span>`;
                }
            },
            { title: t("th.quantity"), field: "QUANTITY", width: 80, minWidth: 72, widthGrow: 0, hozAlign: "center" },
            {
                title: t("th.thumbnail"),
                field: "FILENAME",
                width: 160,
                minWidth: 140,
                widthGrow: 0,
                hozAlign: "center",
                headerSort: false,
                formatter: (cell) => {
                    const fn = cell.getValue();
                    if (!fn) return "";
                    return `<img src="${imgFolder}BPASM/${fn}_BPASM.jpg" style="max-height:80px; margin-top:5px; border-radius:4px;" onerror="this.style.display='none'" />`;
                }
            },
            { title: t("th.comment"), field: "COMMENT", minWidth: 160, widthGrow: 1.5, headerSort: false }
        ];
    };

    const bpContainer = getEl("bigparts-table");
    if (bpContainer) {
        if (typeof Tabulator !== 'undefined' && Tabulator.findTable) {
            const existing = Tabulator.findTable(bpContainer);
            if (existing && existing.length > 0) existing[0].destroy();
        }

        bigPartsTable = new Tabulator(bpContainer, {
            data: bigPartAssemblies,
            layout: "fitColumns",
            rowHeight: 95,
            initialSort: [{ column: "BPINDEX", dir: "asc" }],
            columns: getMasterColumns(),
            rowClick: (e, row) => {
                openDetail(row.getData());
            }
        });

        bigPartsTable.on("tableBuilt", updateMasterCount);
        bigPartsTable.on("dataLoaded", updateMasterCount);
        bigPartsTable.on("dataFiltered", updateMasterCount);
    }

    // Master Search
    const searchInput = getEl("global-search");
    if (searchInput && bigPartsTable) {
        searchInput.addEventListener("input", function () {
            const val = this.value;
            bigPartsTable.setFilter([
                [
                    { field: "BPINDEX", type: "like", value: val },
                    { field: "DESCRIPTION", type: "like", value: val },
                    { field: "FILENAME", type: "like", value: val },
                    { field: "COMMENT", type: "like", value: val }
                ]
            ]);
        });
    }

    const fmtDimDownload = (v) => (v !== '' && v != null && v !== '-') ? (window.AVL_UNITS ? window.AVL_UNITS.formatDim(v) : v) : '';

    const getSummaryColumns = () => {
        return [
            { title: t("th.bpindex"), field: "BPINDEX", width: 64, minWidth: 60, widthGrow: 0, hozAlign: "center", headerSort: false },
            { title: t("th.desc"), field: "DESCRIPTION", minWidth: 110, widthGrow: 1.8, headerSort: false },
            { title: t("th.matref"), field: "BP_MATREF", minWidth: 85, widthGrow: 1, headerSort: false },
            { title: t("th.length"), field: "BP_L", width: 70, minWidth: 66, widthGrow: 0, hozAlign: "center", headerSort: false, formatter: (c) => window.AVL_UNITS ? window.AVL_UNITS.formatDim(c.getValue()) : c.getValue(), accessorDownload: fmtDimDownload },
            { title: t("th.width"), field: "BP_W", width: 70, minWidth: 66, widthGrow: 0, hozAlign: "center", headerSort: false, formatter: (c) => window.AVL_UNITS ? window.AVL_UNITS.formatDim(c.getValue()) : c.getValue(), accessorDownload: fmtDimDownload },
            { title: t("th.thickness"), field: "BP_T", width: 66, minWidth: 62, widthGrow: 0, hozAlign: "center", headerSort: false, formatter: (c) => window.AVL_UNITS ? window.AVL_UNITS.formatDim(c.getValue()) : c.getValue(), accessorDownload: fmtDimDownload },
            { title: t("ui.lam"), field: "LAM_INFO", minWidth: 72, widthGrow: 0.9, headerSort: false },
            { title: t("th.quantity"), field: "QUANTITY", width: 74, minWidth: 72, widthGrow: 0, hozAlign: "center", headerSort: false }
        ];
    };

    const getSmallPartColumns = () => {
        return [
            { title: t("th.spindex"), field: "SPINDEX", width: 64, minWidth: 60, widthGrow: 0, hozAlign: "center", sorter: "number" },
            {
                title: t("th.desc"),
                titleDownload: t("th.desc"),
                field: "DESCRIPTION",
                minWidth: 140,
                widthGrow: 1.5,
                formatter: (cell) => {
                    const rData = cell.getRow().getData();
                    return `<strong>${rData.DESCRIPTION || "Component"}</strong><br/><span class="component-filename" style="font-size: 0.85em;">${rData.FILENAME || ""}</span>`;
                }
            },
            { title: t("th.panelid"), field: "FILENAME", visible: false, download: true },
            { title: t("th.length"), field: "PAN_LWEB", width: 74, minWidth: 70, widthGrow: 0, hozAlign: "center", sorter: "number", formatter: (c) => window.AVL_UNITS ? window.AVL_UNITS.formatDim(c.getValue()) : c.getValue(), accessorDownload: fmtDimDownload },
            { title: t("th.width"), field: "PAN_WWEB", width: 74, minWidth: 70, widthGrow: 0, hozAlign: "center", sorter: "number", formatter: (c) => window.AVL_UNITS ? window.AVL_UNITS.formatDim(c.getValue()) : c.getValue(), accessorDownload: fmtDimDownload },
            { title: t("th.thickness"), field: "PAN_TWL", width: 70, minWidth: 66, widthGrow: 0, hozAlign: "center", sorter: "number", formatter: (c) => window.AVL_UNITS ? window.AVL_UNITS.formatDim(c.getValue()) : c.getValue(), accessorDownload: fmtDimDownload },
            { title: t("th.cabsnr"), field: "SNR_CAB", width: 80, minWidth: 74, widthGrow: 0, hozAlign: "center" },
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
                    var data = cell.getRow().getData();
                    var hasL = !!(data.PAN_EBL_NAME && data.PAN_EBL_NAME.trim());
                    var hasR = !!(data.PAN_EBR_NAME && data.PAN_EBR_NAME.trim());
                    var hasF = !!(data.PAN_EBF_NAME && data.PAN_EBF_NAME.trim());
                    var hasB = !!(data.PAN_EBB_NAME && data.PAN_EBB_NAME.trim());

                    if (!data.PAN_EBCOUNT && data.PAN_EBCOUNT !== "0" && data.PAN_EBCOUNT !== 0) return "";
                    var s = 24, p = 2;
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

    // 5. Open Detail View Function
    const openDetail = (assemblyData) => {
        currentAssemblyData = assemblyData;
        const bpIdx = assemblyData.BPINDEX || "";
        const imgFolder = window.AVL_OFFLINE_MODE ? '_SOURCE/IMG/' : '../IMG/';

        // SmallParts under this BigPart: filter SMALLPART list by BPINDEX
        const childParts = [];
        spList.forEach(sp => {
            if (sp.BPINDEX && String(sp.BPINDEX).trim() === String(bpIdx).trim()) {
                const fullPan = allIntProds.find(p => p.FILENAME === sp.FILENAME) || {};
                childParts.push({
                    ...fullPan,
                    ...sp,
                    PAN_LWEB: sp.PAN_LWEB || fullPan.PAN_LWEB || fullPan.PAN_STL || '-',
                    PAN_WWEB: sp.PAN_WWEB || fullPan.PAN_WWEB || fullPan.PAN_STW || '-',
                    PAN_TWL: sp.PAN_TWL || fullPan.PAN_TWL || fullPan.PAN_STT || '-'
                });
            }
        });
        if (childParts.length === 0 && bpIdx) {
            allIntProds.forEach(pan => {
                if (pan.BPINDEX && String(pan.BPINDEX).trim() === String(bpIdx).trim()) {
                    childParts.push(pan);
                }
            });
        }

        currentDetailDataCount = childParts.length;

        // Detail Title
        const titleEl = secEl.querySelector('#detail-title') || document.getElementById('detail-title');
        if (titleEl) {
            titleEl.innerHTML =
                `<span style="display:inline-flex;align-items:center;gap:8px;">` +
                `<span>${assemblyData.DESCRIPTION || "Big Part Details"}</span> ` +
                `<span style="color:var(--color-text-placeholder);font-size:0.85em;font-weight:400;">(BP Index: ${bpIdx})</span>` +
                `</span>`;
        }

        // Switch Views
        if (masterView) masterView.style.display = "none";
        if (detailView) detailView.style.display = "flex";
        setTimeout(() => {
            if (summaryTable && typeof summaryTable.redraw === 'function') summaryTable.redraw(true);
            if (smallPartsTable && typeof smallPartsTable.redraw === 'function') smallPartsTable.redraw(true);
        }, 50);

        const setSecText = (id, val) => {
            const el = secEl.querySelector('#' + id) || document.getElementById(id);
            if (el) el.innerText = val !== undefined && val !== null ? val : '-';
        };

        // TO_BIGPART master record (needed for fallback images & summary row)
        const bpMaster = bpList.find(b => (b.BPINDEX && String(b.BPINDEX).trim() === String(bpIdx).trim()) || b.FILENAME === assemblyData.FILENAME) || {};

        // Load 3D GLB model with graceful BigPart image fallback if no GLB exists (and legacy #bp-label-img fallback for older HTML)
        const glbPrefix = window.AVL_OFFLINE_MODE ? '_SOURCE/GLB/' : '../GLB/';
        const fallbackImages = [];
        if (assemblyData.FILENAME) fallbackImages.push(`Labels/${assemblyData.FILENAME}_Label.jpg`);
        if (bpMaster.FILENAME && bpMaster.FILENAME !== assemblyData.FILENAME) fallbackImages.push(`Labels/${bpMaster.FILENAME}_Label.jpg`);
        if (assemblyData.FILENAME) fallbackImages.push(`BPASM/${assemblyData.FILENAME}_BPASM.jpg`);
        if (bpMaster.FILENAME && bpMaster.FILENAME !== assemblyData.FILENAME) fallbackImages.push(`BPASM/${bpMaster.FILENAME}_BPASM.jpg`);

        const viewer = getViewer();
        if (viewer) {
            viewer.setOnComponentSelected(handleBigPartComponentSelected);
            viewer.highlightComponentByName("");
            requestAnimationFrame(() => viewer.resize());
            setTimeout(() => viewer.resize(), 60);

            viewer.loadGLBFromURL(assemblyData.FILENAME ? `${glbPrefix}${assemblyData.FILENAME}.glb` : '', { fallbackImages });
        } else {
            const bpLabelImg = secEl.querySelector('#bp-label-img') || document.getElementById('bp-label-img');
            if (bpLabelImg) setThumbWithFallback(bpLabelImg, fallbackImages);
        }

        // Sidebar/Thumb Info
        setSecText('bp-detail-bpindex', bpIdx);
        setSecText('bp-detail-desc', assemblyData.DESCRIPTION || '-');
        setSecText('bp-detail-qty', assemblyData.QUANTITY || '1');
        setSecText('bp-detail-file', assemblyData.FILENAME || '-');
        setSecText('bp-detail-comment', assemblyData.COMMENT || '-');

        updatePanelDetails(null);

        const summaryData = [{
            BPINDEX: assemblyData.BPINDEX || bpMaster.BPINDEX || "-",
            DESCRIPTION: assemblyData.DESCRIPTION || bpMaster.DESCRIPTION || "-",
            BP_MATREF: bpMaster.BP_MATREF || assemblyData.PAN_MATREF || "-",
            BP_L: bpMaster.BP_L || assemblyData.PAN_LWEB || assemblyData.PAN_STL || "-",
            BP_W: bpMaster.BP_W || assemblyData.PAN_WWEB || assemblyData.PAN_STW || "-",
            BP_T: bpMaster.BP_T || assemblyData.PAN_TWL || assemblyData.PAN_STT || "-",
            LAM_INFO: (bpMaster.BP_LAMTOP || bpMaster.BP_LAMBOT || assemblyData.PAN_LAMTOP_MATREF || assemblyData.PAN_LAMBOT_MATREF) ?
                `${bpMaster.BP_LAMTOP || assemblyData.PAN_LAMTOP_MATREF || ''} / ${bpMaster.BP_LAMBOT || assemblyData.PAN_LAMBOT_MATREF || ''}` : "-",
            QUANTITY: assemblyData.QUANTITY || bpMaster.QUANTITY || "1"
        }];

        const sumContainer = getEl("bp-summary-table");
        if (sumContainer) {
            if (typeof Tabulator !== 'undefined' && Tabulator.findTable) {
                const existingSum = Tabulator.findTable(sumContainer);
                if (existingSum && existingSum.length > 0) existingSum[0].destroy();
            }

            summaryTable = new Tabulator(sumContainer, {
                data: summaryData,
                layout: "fitColumns",
                rowHeight: 36,
                headerSort: false,
                columns: getSummaryColumns()
            });
        }

        const spContainer = getEl("detail-smallparts-table");
        if (spContainer) {
            if (typeof Tabulator !== 'undefined' && Tabulator.findTable) {
                const existingSp = Tabulator.findTable(spContainer);
                if (existingSp && existingSp.length > 0) existingSp[0].destroy();
            }

            smallPartsTable = new Tabulator(spContainer, {
                data: childParts,
                layout: "fitColumns",
                selectableRows: 1,
                columns: getSmallPartColumns()
            });

            smallPartsTable.on("tableBuilt", () => updateDetailCount());
            smallPartsTable.on("dataLoaded", () => updateDetailCount());
            smallPartsTable.on("dataFiltered", (filters, rows) => updateDetailCount(rows));

            smallPartsTable.on("rowSelectionChanged", (data, rows) => {
                if (isSyncing) return;
                isSyncing = true;
                try {
                    const viewer = getViewer();
                    if (rows.length > 0) {
                        const rdata = rows[0].getData();
                        if (viewer) viewer.highlightComponentByName(rdata.FILENAME);
                        updatePanelDetails(rdata);
                    } else {
                        if (viewer) viewer.highlightComponentByName("");
                        updatePanelDetails(null);
                    }
                } finally {
                    isSyncing = false;
                }
            });

            // Toggle-off: clicking an already-selected row deselects it and clears highlight
            let prevSelectedRowOnMouseDown = null;
            smallPartsTable.on("rowMouseDown", (e, row) => {
                prevSelectedRowOnMouseDown = row.isSelected() ? row : null;
            });
            smallPartsTable.on("rowClick", (e, row) => {
                if (prevSelectedRowOnMouseDown === row && row.isSelected()) {
                    row.deselect();
                }
                prevSelectedRowOnMouseDown = null;
            });

            // SmallParts search
            const detailSearchInput = getEl("detail-global-search");
            if (detailSearchInput) {
                detailSearchInput.value = "";
                detailSearchInput.oninput = function () {
                    const val = this.value;
                    smallPartsTable.setFilter([
                        [
                            { field: "SPINDEX", type: "like", value: val },
                            { field: "DESCRIPTION", type: "like", value: val },
                            { field: "FILENAME", type: "like", value: val }
                        ]
                    ]);
                };
            }

            updateDetailCount();
        }

        setTimeout(() => {
            if (summaryTable) summaryTable.redraw(true);
            if (smallPartsTable) smallPartsTable.redraw(true);
        }, 100);
    };

    if (bigPartsTable) {
        bigPartsTable.on("rowClick", (e, row) => {
            openDetail(row.getData());
        });
    }

    if (closeBtn) {
        closeBtn.addEventListener("click", () => {
            if (detailView) detailView.style.display = "none";
            if (masterView) masterView.style.display = "flex";
            const viewer = getViewer();
            if (viewer) viewer.highlightComponentByName("");
            if (smallPartsTable) smallPartsTable.deselectRow();
            currentAssemblyData = null;
            updatePanelDetails(null);
            if (bigPartsTable) bigPartsTable.redraw(true);
        });
    }

    const exportDetailBtn = getEl("export-detail-btn");
    const exportDetailMenu = getEl("export-detail-menu");
    const exportDetailCsv = getEl("export-detail-csv");
    const exportDetailXlsx = getEl("export-detail-xlsx");

    const getDetailExportBaseName = () => {
        const bp = currentAssemblyData && currentAssemblyData.BPINDEX ? String(currentAssemblyData.BPINDEX).trim() : '';
        const safe = (bp || 'BigPart').replace(/[/\\?%*:|"<>]/g, '_');
        return `BigPart_${safe}_SmallParts`;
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
                if (smallPartsTable) {
                    if (window.AVL_CSV) {
                        window.AVL_CSV.exportTabulator(smallPartsTable, `${getDetailExportBaseName()}.csv`);
                    } else {
                        smallPartsTable.download("csv", `${getDetailExportBaseName()}.csv`, { delimiter: ";" });
                    }
                }
                exportDetailMenu.classList.remove("show");
                exportDetailBtn.classList.remove("active");
            });
        }

        if (exportDetailXlsx) {
            exportDetailXlsx.addEventListener("click", () => {
                if (smallPartsTable) {
                    if (window.AVL_CSV) {
                        window.AVL_CSV.exportTabulatorXLSX(smallPartsTable, `${getDetailExportBaseName()}.xlsx`, { sheetName: "Small Parts" });
                    } else {
                        smallPartsTable.download("xlsx", `${getDetailExportBaseName()}.xlsx`, { sheetName: "Small Parts" });
                    }
                }
                exportDetailMenu.classList.remove("show");
                exportDetailBtn.classList.remove("active");
            });
        }
    }

    window.addEventListener("avl:langChanged", () => {
        if (bigPartsTable) bigPartsTable.setColumns(getMasterColumns());
        updateMasterCount();
        if (summaryTable) summaryTable.setColumns(getSummaryColumns());
        if (smallPartsTable) smallPartsTable.setColumns(getSmallPartColumns());
        updateDetailCount();
    });

    window.addEventListener("avl:unitChanged", () => {
        if (summaryTable) summaryTable.setColumns(getSummaryColumns());
        if (smallPartsTable) smallPartsTable.setColumns(getSmallPartColumns());
    });
});
