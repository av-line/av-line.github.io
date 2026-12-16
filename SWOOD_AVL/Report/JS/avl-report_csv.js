/* avl-report_csv.js
   CSV Delimiter & Unified Current-View Export Engine for AV-Line Reports
   ─────────────────────────────────────────────────────────────────────────
   Default: ';'  (European/German Excel standard)
   USA:     ','  (standard CSV)
   Universal: '\t' (TAB — locale-independent)

   Usage:
     window.AVL_CSV.getDelimiter()          → ';' | ',' | '\t'
     window.AVL_CSV.setDelimiter(',')       → persist + fire event
     window.AVL_CSV.getDelimiterLabel()     → human-readable string
     window.AVL_CSV.buildTableMatrix(table, options)
     window.AVL_CSV.exportTabulator(table, filename, options)
     window.AVL_CSV.exportMultipleTables(sections, filename, options)
     window.AVL_CSV.exportTabulatorXLSX(table, filename, options)
     window.AVL_CSV.exportMultipleTablesXLSX(sections, filename, options)

   Event fired on change: 'avl:csvDelimiterChanged'
     detail: { delimiter: ',' }
*/

(function () {
    'use strict';

    const STORAGE_KEY   = 'avl_csv_delimiter';
    const VALID         = [';', ',', '\t'];
    const HASH_TO_DELIM = { semi: ';', comma: ',', tab: '\t', ';': ';', ',': ',', '\t': '\t' };
    const DELIM_TO_HASH = { ';': 'semi', ',': 'comma', '\t': 'tab' };

    function safeGet(key) {
        try { return localStorage.getItem(key); } catch (e) { return null; }
    }

    function safeSet(key, val) {
        try { localStorage.setItem(key, val); } catch (e) { /* ignore SecurityError on file:// */ }
    }

    function getHashParam(name) {
        try {
            const h = window.location.hash;
            if (!h || h.length < 2) return null;
            return new URLSearchParams(h.slice(1)).get(name);
        } catch (e) { return null; }
    }

    let explicitDelimiter = null;
    (function initDelimiterFromUrlOrStorage() {
        const fromHash = getHashParam('csv');
        if (fromHash && HASH_TO_DELIM[fromHash]) {
            explicitDelimiter = HASH_TO_DELIM[fromHash];
            safeSet(STORAGE_KEY, explicitDelimiter);
            return;
        }
        const fromStorage = safeGet(STORAGE_KEY);
        if (fromStorage && VALID.includes(fromStorage)) {
            explicitDelimiter = fromStorage;
        }
    })();

    function getExplicitDelimiter() {
        if (explicitDelimiter && VALID.includes(explicitDelimiter)) return explicitDelimiter;
        const saved = safeGet(STORAGE_KEY);
        if (saved && VALID.includes(saved)) {
            explicitDelimiter = saved;
            return saved;
        }
        return null;
    }

    function toHashToken(d) {
        return DELIM_TO_HASH[d || getDelimiter()] || 'semi';
    }

    function getDelimiter() {
        return getExplicitDelimiter() || ';'; // European default
    }

    function setDelimiter(d) {
        if (!VALID.includes(d)) return;
        explicitDelimiter = d;
        safeSet(STORAGE_KEY, d);
        window.dispatchEvent(new CustomEvent('avl:csvDelimiterChanged', { detail: { delimiter: d } }));
    }

    function getDelimiterLabel() {
        const d = getDelimiter();
        if (d === ',')  return 'Comma (,)';
        if (d === '\t') return 'TAB';
        return 'Semicolon (;)';
    }

    // ── Text & CSV Helpers ───────────────────────────────────────────────────

    function stripHtml(val) {
        if (val == null) return '';
        return String(val)
            .replace(/<br\s*\/?>/gi, ' ')
            .replace(/<[^>]+>/g, '')
            .replace(/&nbsp;/gi, ' ')
            .replace(/&amp;/gi, '&')
            .replace(/&lt;/gi, '<')
            .replace(/&gt;/gi, '>')
            .replace(/&quot;/gi, '"')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function escapeCell(val, delim) {
        const str = val == null ? '' : String(val);
        if (
            str.indexOf(delim) !== -1 ||
            str.indexOf('"') !== -1 ||
            str.indexOf('\n') !== -1 ||
            str.indexOf('\r') !== -1
        ) {
            return '"' + str.replace(/"/g, '""') + '"';
        }
        return str;
    }

    function sanitizeSheetName(name, fallback) {
        const raw = stripHtml(name || fallback || 'Sheet1')
            .replace(/[\\/*?:[\]]/g, '_')
            .trim();
        return (raw || 'Sheet1').substring(0, 31);
    }

    // ── Tabulator Current-View Matrix Builder ────────────────────────────────

    function getExportColumns(table) {
        if (!table || typeof table.getColumns !== 'function') return [];
        const cols = table.getColumns();
        return cols.filter(col => {
            const def = typeof col.getDefinition === 'function' ? col.getDefinition() : (col || {});
            if (def.download === false) return false;
            const isVisible = typeof col.isVisible === 'function' ? col.isVisible() : def.visible !== false;
            if (!isVisible && def.download !== true) return false;
            return true;
        });
    }

    function getColumnHeader(col) {
        const def = typeof col.getDefinition === 'function' ? col.getDefinition() : (col || {});
        const raw = def.titleDownload !== undefined ? def.titleDownload : (def.title !== undefined ? def.title : (def.field || ''));
        return stripHtml(raw);
    }

    function getCellExportValue(row, col) {
        const def = typeof col.getDefinition === 'function' ? col.getDefinition() : (col || {});
        const rowData = typeof row.getData === 'function' ? row.getData() : (row || {});
        const field = def.field;
        let val = field ? rowData[field] : '';

        if (typeof def.accessorDownload === 'function') {
            val = def.accessorDownload(val, rowData, 'download', def.accessorDownloadParams || {}, col);
        } else if (typeof def.accessor === 'function') {
            val = def.accessor(val, rowData, 'download', def.accessorParams || {}, col);
        }

        return val == null ? '' : String(val);
    }

    function collectGroupRows(group, exportCols, outRows, formatGroupHeader, depth) {
        const subGroups = typeof group.getSubGroups === 'function' ? group.getSubGroups() : [];
        const directRows = typeof group.getRows === 'function' ? group.getRows() : [];
        const key = typeof group.getKey === 'function' ? group.getKey() : '';

        // Count active rows recursively inside this group to skip empty groups
        const subRowsBuffer = [];
        if (subGroups && subGroups.length > 0) {
            subGroups.forEach(sg => {
                collectGroupRows(sg, exportCols, subRowsBuffer, formatGroupHeader, depth + 1);
            });
        }

        const directCount = directRows ? directRows.length : 0;
        const totalActiveCount = directCount + countDataRows(subRowsBuffer);
        if (totalActiveCount === 0) return;

        const keyStr = (key === null || key === undefined || key === '') ? '—' : String(key);
        const label = typeof formatGroupHeader === 'function'
            ? formatGroupHeader(key, totalActiveCount, directRows, group, depth)
            : `${keyStr} (${totalActiveCount})`;

        const groupRow = new Array(exportCols.length).fill('');
        if (exportCols.length > 0) groupRow[0] = String(label);
        outRows.push({ _isGroup: true, cells: groupRow });

        if (subGroups && subGroups.length > 0) {
            subRowsBuffer.forEach(item => outRows.push(item));
        } else {
            directRows.forEach(row => {
                outRows.push({
                    _isGroup: false,
                    cells: exportCols.map(col => getCellExportValue(row, col))
                });
            });
        }
    }

    function countDataRows(buffer) {
        let count = 0;
        for (let i = 0; i < buffer.length; i++) {
            if (!buffer[i]._isGroup) count++;
        }
        return count;
    }

    function buildTableMatrix(table, options) {
        const opts = options || {};
        const exportCols = getExportColumns(table);
        const headers = exportCols.map(getColumnHeader);
        const rows = [];

        if (!table || exportCols.length === 0) {
            return { headers, rows };
        }

        const groups = typeof table.getGroups === 'function' ? table.getGroups() : [];
        if (groups && groups.length > 0) {
            const buffer = [];
            groups.forEach(g => collectGroupRows(g, exportCols, buffer, opts.formatGroupHeader, 0));
            buffer.forEach(item => rows.push(item.cells));
        } else {
            const activeRows = typeof table.getRows === 'function' ? table.getRows('active') : [];
            activeRows.forEach(row => {
                rows.push(exportCols.map(col => getCellExportValue(row, col)));
            });
        }

        return { headers, rows };
    }

    // ── Download Triggers ────────────────────────────────────────────────────

    function matrixToCsvLines(matrix, delim) {
        const lines = [];
        if (matrix.headers.length > 0) {
            lines.push(matrix.headers.map(h => escapeCell(h, delim)).join(delim));
        }
        matrix.rows.forEach(rowCells => {
            lines.push(rowCells.map(c => escapeCell(c, delim)).join(delim));
        });
        return lines;
    }

    function triggerDownload(csvText, filename) {
        const blob = new Blob(['\uFEFF' + csvText], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement('a');
        if (link.download !== undefined) {
            const url = URL.createObjectURL(blob);
            link.setAttribute('href', url);
            link.setAttribute('download', filename || 'export.csv');
            link.style.visibility = 'hidden';
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        }
    }

    function exportTabulator(table, filename, options) {
        if (!table) return;
        const opts = options || {};
        const delim = opts.delimiter || getDelimiter();
        const matrix = buildTableMatrix(table, opts);
        const csvText = matrixToCsvLines(matrix, delim).join('\r\n');
        triggerDownload(csvText, filename || 'export.csv');
    }

    function exportMultipleTables(sections, filename, options) {
        const opts = options || {};
        const valid = (sections || []).filter(s => s && s.table);
        if (valid.length === 0) return;

        if (valid.length === 1 && opts.omitSingleTitle !== false) {
            const single = valid[0];
            exportTabulator(single.table, filename, Object.assign({}, opts, {
                formatGroupHeader: single.formatGroupHeader || opts.formatGroupHeader
            }));
            return;
        }

        const delim = opts.delimiter || getDelimiter();
        const chunks = [];
        valid.forEach(sec => {
            const matrix = buildTableMatrix(sec.table, {
                formatGroupHeader: sec.formatGroupHeader || opts.formatGroupHeader
            });
            const lines = [];
            if (sec.title) {
                lines.push(escapeCell(`--- ${stripHtml(sec.title)} ---`, delim));
            }
            matrixToCsvLines(matrix, delim).forEach(l => lines.push(l));
            chunks.push(lines.join('\r\n'));
        });

        triggerDownload(chunks.join('\r\n\r\n'), filename || 'export.csv');
    }

    function exportTabulatorXLSX(table, filename, options) {
        if (!table) return;
        if (typeof XLSX === 'undefined') {
            alert('Excel export library not loaded.');
            return;
        }
        const opts = options || {};
        const matrix = buildTableMatrix(table, opts);
        const aoa = [matrix.headers, ...matrix.rows];
        const wb = XLSX.utils.book_new();
        const ws = XLSX.utils.aoa_to_sheet(aoa);
        const sheetName = sanitizeSheetName(opts.sheetName, 'Data');
        XLSX.utils.book_append_sheet(wb, ws, sheetName);
        XLSX.writeFile(wb, filename || 'export.xlsx');
    }

    function exportMultipleTablesXLSX(sections, filename, options) {
        const valid = (sections || []).filter(s => s && s.table);
        if (valid.length === 0) return;
        if (typeof XLSX === 'undefined') {
            alert('Excel export library not loaded.');
            return;
        }

        const opts = options || {};
        const wb = XLSX.utils.book_new();
        const usedNames = new Set();

        valid.forEach((sec, idx) => {
            const matrix = buildTableMatrix(sec.table, {
                formatGroupHeader: sec.formatGroupHeader || opts.formatGroupHeader
            });
            const aoa = [matrix.headers, ...matrix.rows];
            const ws = XLSX.utils.aoa_to_sheet(aoa);
            let baseName = sanitizeSheetName(sec.title, `Sheet${idx + 1}`);
            let sheetName = baseName;
            let suffix = 2;
            while (usedNames.has(sheetName)) {
                const sfx = `_${suffix++}`;
                sheetName = baseName.substring(0, 31 - sfx.length) + sfx;
            }
            usedNames.add(sheetName);
            XLSX.utils.book_append_sheet(wb, ws, sheetName);
        });

        XLSX.writeFile(wb, filename || 'export.xlsx');
    }

    window.AVL_CSV = {
        getDelimiter,
        getExplicitDelimiter,
        toHashToken,
        setDelimiter,
        getDelimiterLabel,
        buildTableMatrix,
        exportTabulator,
        exportMultipleTables,
        exportTabulatorXLSX,
        exportMultipleTablesXLSX
    };

})();
