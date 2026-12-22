// avl-report_cutting-pdf.js — AV-Line Cutting Plan Vector PDF Generator (A4)
// Depends on: jspdf (window.jspdf.jsPDF), reportData, AVL_LANG, AVL_UNITS

(function () {
    'use strict';

    const CAB_HEX = [
        '#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6',
        '#06B6D4', '#F97316', '#EC4899', '#84CC16', '#14B8A6',
        '#A855F7', '#6366F1', '#F43F5E', '#0EA5E9', '#D97706'
    ];
    const NOCAB_HEX = '#9CA3AF';
    let BRAND_BLUE = [0, 153, 217];   // #0099D9 (refreshed from CSS/brand at generation time)
    const SLATE_900 = [15, 23, 42];     // #0F172A
    const SLATE_600 = [71, 85, 105];    // #475569
    const SLATE_400 = [148, 163, 184];  // #94A3B8
    const SLATE_200 = [226, 232, 240];  // #E2E8F0
    const SLATE_100 = [241, 245, 249];  // #F1F5F9
    const SLATE_50  = [248, 250, 252];  // #F8FAFC
    const CUT_PINK  = [219, 39, 119];   // #DB2777
    const WARN_RED  = [220, 38, 38];    // #DC2626
    const WARN_BG   = [254, 242, 242];  // #FEF2F2
    const NOTE_AMB  = [180, 83, 9];     // #B45309
    const NOTE_BG   = [255, 251, 235];  // #FFFBEB

    const DEFAULT_LOGO_URL = 'https://av-line.github.io/images/LogoAV.webp';

    function getLogoUrl() {
        if (window.AVL_BRAND && typeof window.AVL_BRAND.getLogo === 'function') {
            return window.AVL_BRAND.getLogo('printLight') || '';
        }
        return DEFAULT_LOGO_URL;
    }

    function resolveBrandAccentRgb() {
        if (window.AVL_BRAND && typeof window.AVL_BRAND.getColorRgb === 'function') {
            const pdfAccent = window.AVL_BRAND.getCssVar('--pdf-accent', '');
            if (pdfAccent) return window.AVL_BRAND.getColorRgb('--pdf-accent', [0, 153, 217]);
            return window.AVL_BRAND.getColorRgb('--color-active-primary', [0, 153, 217]);
        }
        try {
            const cs = getComputedStyle(document.documentElement);
            const raw = (cs.getPropertyValue('--pdf-accent') || cs.getPropertyValue('--color-active-primary') || '').trim();
            const hexMatch = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(raw);
            if (hexMatch) {
                let h = hexMatch[1];
                if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
                return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
            }
            const rgbMatch = /^rgba?\(\s*([0-9.]+)\s*[, ]\s*([0-9.]+)\s*[, ]\s*([0-9.]+)/i.exec(raw);
            if (rgbMatch) {
                return [Math.round(parseFloat(rgbMatch[1])), Math.round(parseFloat(rgbMatch[2])), Math.round(parseFloat(rgbMatch[3]))];
            }
        } catch (e) { /* ignore */ }
        return [0, 153, 217];
    }

    function getBrandNameUpper() {
        const name = (window.AVL_BRAND && typeof window.AVL_BRAND.get === 'function' && window.AVL_BRAND.get().name)
            ? window.AVL_BRAND.get().name
            : 'AV-Line';
        return String(name).toUpperCase();
    }

    const t = (key, params) => {
        if (window.AVL_LANG && typeof window.AVL_LANG.t === 'function') {
            const v = window.AVL_LANG.t(key, params);
            if (v && v !== key) return v;
        }
        return key;
    };

    // Sanitize text for jsPDF built-in Helvetica (WinAnsi / Latin-1)
    function pdfText(str) {
        if (str === null || str === undefined) return '';
        let s = String(str)
            .replace(/[\u2014\u2013]/g, '-')
            .replace(/\u2026/g, '...')
            .replace(/[\u00A0\u2007\u202F]/g, ' ')
            .replace(/[\r\n\t]+/g, ' ');
        // Strip characters outside Latin-1 range (0x00..0xFF)
        let out = '';
        for (let i = 0; i < s.length; i++) {
            const code = s.charCodeAt(i);
            out += (code <= 255) ? s[i] : ' ';
        }
        return out.replace(/\s{2,}/g, ' ').trim();
    }

    function truncMM(doc, str, maxMM) {
        const clean = pdfText(str);
        if (!clean || maxMM <= 1) return '';
        if (doc.getTextWidth(clean) <= maxMM) return clean;
        const ell = '...';
        const ellW = doc.getTextWidth(ell);
        let s = clean;
        while (s.length > 1 && doc.getTextWidth(s) + ellW > maxMM) {
            s = s.slice(0, -1);
        }
        return s.length <= 1 ? clean.slice(0, 1) : (s.trimEnd() + ell);
    }

    function getCabHex(cabIdx) {
        if (cabIdx === null || cabIdx === undefined || cabIdx < 0) return NOCAB_HEX;
        return CAB_HEX[cabIdx % CAB_HEX.length];
    }

    function hexToRgb(hex) {
        const h = String(hex || '#9CA3AF').replace('#', '');
        return [
            parseInt(h.slice(0, 2), 16) || 0,
            parseInt(h.slice(2, 4), 16) || 0,
            parseInt(h.slice(4, 6), 16) || 0
        ];
    }

    function mixWithWhite(hex, whiteRatio) {
        const [r, g, b] = hexToRgb(hex);
        const w = whiteRatio;
        const c = 1 - w;
        return [
            Math.round(r * c + 255 * w),
            Math.round(g * c + 255 * w),
            Math.round(b * c + 255 * w)
        ];
    }

    function fmtDim(mmVal) {
        const isImpSrc = window.AVL_UNITS && window.AVL_UNITS.getSourceFormat() !== 'metric';
        const srcVal = isImpSrc ? (mmVal / 25.4) : mmVal;
        const res = window.AVL_UNITS ? window.AVL_UNITS.formatDim(srcVal) : String(Math.round(mmVal));
        return pdfText(res);
    }

    function fmtArea(m2Val) {
        const res = window.AVL_UNITS ? window.AVL_UNITS.formatAreaFromM2(m2Val) : `${m2Val.toFixed(3)} m\u00B2`;
        return pdfText(res);
    }

    // ── Shared guillotine strip & saw-cut ordering ─────────────────────────────
    function computeBoardOrder(board, usableH) {
        const placements = (board && Array.isArray(board.placements)) ? board.placements : [];
        const candidates = new Set();
        placements.forEach(pl => {
            candidates.add(Math.round(pl.y));
            candidates.add(Math.round(pl.y + pl.h));
        });
        const mainCuts = [...candidates].sort((a, b) => a - b).filter(y => {
            if (y <= 0 || y >= usableH) return false;
            return placements.every(pl => (pl.y + pl.h) <= y + 0.5 || pl.y >= y - 0.5);
        });

        const bounds = [0, ...mainCuts, usableH];
        const bands = new Map();
        placements.forEach(pl => {
            let bandIdx = 0;
            for (let k = 0; k < bounds.length - 1; k++) {
                if (pl.y >= bounds[k] - 0.5 && pl.y < bounds[k + 1] - 0.5) {
                    bandIdx = k;
                    break;
                }
            }
            if (!bands.has(bandIdx)) bands.set(bandIdx, []);
            bands.get(bandIdx).push(pl);
        });

        const sortedBandKeys = [...bands.keys()].sort((a, b) => a - b);
        const strips = [];
        const orderedPlacements = [];
        let partCounter = 1;

        sortedBandKeys.forEach((bandKey, idx) => {
            const stripNum = idx + 1;
            const yStart = bounds[bandKey] ?? 0;
            const yEnd = bounds[bandKey + 1] ?? usableH;
            const stripPlacements = bands.get(bandKey).slice().sort((a, b) => {
                if (Math.abs(a.x - b.x) > 0.5) return a.x - b.x;
                return a.y - b.y;
            });
            const stripItems = stripPlacements.map(pl => {
                const entry = {
                    placement: pl,
                    part: pl.part,
                    stripNum,
                    stripYStart: yStart,
                    stripYEnd: yEnd,
                    stripHeight: Math.max(0, yEnd - yStart),
                    partIndex: partCounter++,
                    rotated: !!pl.rotated
                };
                orderedPlacements.push(entry);
                return entry;
            });
            strips.push({
                stripNum,
                yStart,
                yEnd,
                height: Math.max(0, yEnd - yStart),
                items: stripItems
            });
        });

        return { mainCuts, strips, orderedPlacements };
    }

    // ── Logo loader (fast timeout, offline-safe fallback, data: URI safe) ──────
    function loadLogoPNG(timeoutMs) {
        return new Promise(resolve => {
            const logoUrl = getLogoUrl();
            if (!logoUrl) { resolve(null); return; }
            let done = false;
            const timer = setTimeout(() => { if (!done) { done = true; resolve(null); } }, timeoutMs || 800);
            try {
                const img = new Image();
                if (!logoUrl.startsWith('data:')) {
                    img.crossOrigin = 'Anonymous';
                }
                img.onload = () => {
                    if (done) return;
                    try {
                        const maxH = 120;
                        const natW = img.naturalWidth || img.width;
                        const natH = img.naturalHeight || img.height;
                        const ratio = natH > maxH ? (maxH / natH) : 1;
                        const c = document.createElement('canvas');
                        c.width = Math.max(1, Math.round(natW * ratio));
                        c.height = Math.max(1, Math.round(natH * ratio));
                        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
                        done = true;
                        clearTimeout(timer);
                        resolve({ dataUrl: c.toDataURL('image/png'), w: c.width, h: c.height });
                    } catch (e) {
                        done = true;
                        clearTimeout(timer);
                        resolve(null);
                    }
                };
                img.onerror = () => { if (!done) { done = true; clearTimeout(timer); resolve(null); } };
                img.src = logoUrl;
            } catch (e) {
                if (!done) { done = true; clearTimeout(timer); resolve(null); }
            }
        });
    }

    // ── Vector primitives ──────────────────────────────────────────────────────
    function drawCheckbox(doc, x, y, size) {
        doc.setDrawColor(...SLATE_600);
        doc.setFillColor(255, 255, 255);
        doc.setLineWidth(0.28);
        doc.rect(x, y, size, size, 'FD');
    }

    function drawGrainIcon(doc, x, y, dir, size) {
        doc.setDrawColor(...BRAND_BLUE);
        doc.setLineWidth(0.45);
        if (dir === 'V') {
            const cx = x + size / 2;
            doc.line(cx, y, cx, y + size);
            doc.line(cx - 1.3, y + size - 1.5, cx, y + size);
            doc.line(cx + 1.3, y + size - 1.5, cx, y + size);
        } else {
            const cy = y + size / 2;
            doc.line(x, cy, x + size, cy);
            doc.line(x + size - 1.5, cy - 1.3, x + size, cy);
            doc.line(x + size - 1.5, cy + 1.3, x + size, cy);
        }
    }

    function drawVectorEdgeBox(doc, x, y, s, rawPart) {
        const p = rawPart || {};
        const hL = !!(p.PAN_EBL_NAME && String(p.PAN_EBL_NAME).trim()) || !!(p.PAN_EBL_MATREF && p.PAN_EBL_MATREF !== '-');
        const hR = !!(p.PAN_EBR_NAME && String(p.PAN_EBR_NAME).trim()) || !!(p.PAN_EBR_MATREF && p.PAN_EBR_MATREF !== '-');
        const hF = !!(p.PAN_EBF_NAME && String(p.PAN_EBF_NAME).trim()) || !!(p.PAN_EBF_MATREF && p.PAN_EBF_MATREF !== '-');
        const hB = !!(p.PAN_EBB_NAME && String(p.PAN_EBB_NAME).trim()) || !!(p.PAN_EBB_MATREF && p.PAN_EBB_MATREF !== '-');

        const drawSide = (x1, y1, x2, y2, active) => {
            if (active) {
                doc.setDrawColor(...SLATE_900);
                doc.setLineWidth(0.55);
                doc.setLineDashPattern([], 0);
            } else {
                doc.setDrawColor(...SLATE_400);
                doc.setLineWidth(0.2);
                doc.setLineDashPattern([0.7, 0.5], 0);
            }
            doc.line(x1, y1, x2, y2);
        };
        drawSide(x, y, x + s, y, hB);         // top = Back
        drawSide(x, y + s, x + s, y + s, hF); // bottom = Front
        drawSide(x, y, x, y + s, hL);         // left
        drawSide(x + s, y, x + s, y + s, hR); // right
        doc.setLineDashPattern([], 0);
    }

    function drawHeader(doc, pageW, title, rightMeta, logo) {
        const mx = 10;
        if (logo && logo.dataUrl && logo.h > 0) {
            const lh = 5.5;
            const lw = lh * (logo.w / logo.h);
            try { doc.addImage(logo.dataUrl, 'PNG', mx, 6.5, lw, lh, 'avl_logo', 'FAST'); } catch (e) {}
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(9.5);
            doc.setTextColor(...SLATE_900);
            doc.text(pdfText(title), mx + lw + 3.5, 10.6);
        } else {
            const brandName = pdfText(getBrandNameUpper());
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(10);
            doc.setTextColor(...BRAND_BLUE);
            doc.text(brandName, mx, 10.6);
            doc.setTextColor(...SLATE_900);
            doc.text(' | ' + pdfText(title), mx + doc.getTextWidth(brandName) + 1, 10.6);
        }

        if (rightMeta) {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(8);
            doc.setTextColor(...SLATE_600);
            doc.text(truncMM(doc, rightMeta, pageW * 0.55), pageW - mx, 10.6, { align: 'right' });
        }

        doc.setDrawColor(...BRAND_BLUE);
        doc.setLineWidth(0.4);
        doc.line(mx, 14.0, pageW - mx, 14.0);
    }

    function drawFooter(doc, pageW, pageH, leftText, pageNum, totalPages) {
        const mx = 10;
        const fy = pageH - 9.5;
        doc.setDrawColor(...SLATE_400);
        doc.setLineWidth(0.2);
        doc.line(mx, fy - 3, pageW - mx, fy - 3);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.2);
        doc.setTextColor(...SLATE_600);
        doc.text(truncMM(doc, leftText, pageW - mx * 2 - 32), mx, fy);

        doc.setFont('helvetica', 'bold');
        doc.setTextColor(...SLATE_900);
        doc.text(`${pdfText(t('cut.pdf.page'))} ${pageNum} / ${totalPages}`, pageW - mx, fy, { align: 'right' });
    }

    // ── Exact Pagination Planner ───────────────────────────────────────────────
    function buildPagePlan(ctx) {
        const usableH = Math.max(10, ctx.H - ctx.padT - ctx.padB);
        const boardInfos = ctx.boardIndices.map(bi => {
            const brd = ctx.boards[bi];
            const order = computeBoardOrder(brd, usableH);
            let usedArea = 0;
            brd.placements.forEach(p => { usedArea += p.w * p.h; });
            const boardArea = ctx.W * ctx.H;
            const eff = boardArea > 0 ? (usedArea / boardArea) * 100 : 0;
            const wasteM2 = Math.max(0, (boardArea - usedArea) / 1e6);

            // Unique cabinets on this board
            const cabMap = new Map();
            order.orderedPlacements.forEach(e => {
                if (!cabMap.has(e.part.cabIdx)) {
                    cabMap.set(e.part.cabIdx, {
                        cabIdx: e.part.cabIdx,
                        cabNr: e.part.cabNr || 'No CAB',
                        cabDesc: e.part.cabDesc || ''
                    });
                }
            });

            // Simulate exact Cut List portrait pages
            const cutListPages = [];
            if (ctx.includePlan) {
                const Y_MAX = 281;
                const STRIP_H = 6.5;
                const ROW_H = 9.0;
                let pageRows = [];
                let y = 39; // First cut-list page starts lower (summary banner)

                const pushPage = () => {
                    cutListPages.push(pageRows);
                    pageRows = [];
                    y = 35; // Continuation page
                };

                order.strips.forEach(strip => {
                    if (strip.items.length === 0) return;
                    // Avoid orphaned strip header at bottom of page
                    if (y + STRIP_H + ROW_H > Y_MAX && pageRows.length > 0) {
                        pushPage();
                    }
                    pageRows.push({ type: 'strip', strip });
                    y += STRIP_H;

                    strip.items.forEach(item => {
                        if (y + ROW_H > Y_MAX && pageRows.length > 0) {
                            pushPage();
                            pageRows.push({ type: 'strip', strip, cont: true });
                            y += STRIP_H;
                        }
                        pageRows.push({ type: 'part', item });
                        y += ROW_H;
                    });
                });
                if (pageRows.length > 0 || cutListPages.length === 0) {
                    cutListPages.push(pageRows);
                }
            }

            return {
                boardIndex: bi,
                boardNum: bi + 1,
                board: brd,
                order,
                eff,
                wasteM2,
                partCount: order.orderedPlacements.length,
                cabinets: [...cabMap.values()].sort((a, b) => a.cabIdx - b.cabIdx),
                cutListPages,
                graphicPageNum: null,
                cutListStartPageNum: null
            };
        });

        // Pre-calculate Cover Page rows & exact cover page count
        let coverPageChunks = [];
        if (ctx.includeCover) {
            // Compute y used by header/meta/params/KPIs/alerts/legend on Cover Page 1
            let y = 20;
            y += 14; // Title + subtitle
            y += 27; // Project metadata box
            y += 30; // Saw parameters box
            y += 22; // 4 KPI cards
            if (ctx.unplaceable && ctx.unplaceable.length > 0) {
                y += 14 + Math.min(3, Math.ceil(ctx.unplaceable.length / 2)) * 4;
            }
            if (ctx.doneCount > 0) {
                y += 11;
            }
            const allCabs = collectAllCabinets(boardInfos);
            if (allCabs.length > 0) {
                const legRows = Math.ceil(allCabs.length / 3);
                y += 13.5 + legRows * 5.5 + 4;
            }
            // Remaining space for Board Index table on Cover Page 1
            const Y_MAX = 280;
            const TABLE_HDR = 13;
            const ROW_H = 7.5;
            const firstAvail = Math.max(0, Math.floor((Y_MAX - y - TABLE_HDR) / ROW_H));
            const contAvail = Math.floor((Y_MAX - 28 - TABLE_HDR) / ROW_H);

            if (boardInfos.length === 0) {
                coverPageChunks = [[]];
            } else if (firstAvail >= 1) {
                let idx = 0;
                coverPageChunks.push(boardInfos.slice(0, firstAvail));
                idx = firstAvail;
                while (idx < boardInfos.length) {
                    coverPageChunks.push(boardInfos.slice(idx, idx + contAvail));
                    idx += contAvail;
                }
            } else {
                // Legend filled page 1 completely -> start index table on cover page 2
                coverPageChunks.push([]);
                for (let idx = 0; idx < boardInfos.length; idx += contAvail) {
                    coverPageChunks.push(boardInfos.slice(idx, idx + contAvail));
                }
            }
        }

        // Assign exact page numbers
        let pageCursor = 1;
        pageCursor += coverPageChunks.length;

        boardInfos.forEach(info => {
            if (ctx.includePlan) {
                info.graphicPageNum = pageCursor++;
                info.cutListStartPageNum = pageCursor;
                pageCursor += info.cutListPages.length;
            }
        });

        const totalPages = pageCursor - 1;
        return { boardInfos, coverPageChunks, totalPages };
    }

    function collectAllCabinets(boardInfos) {
        const map = new Map();
        boardInfos.forEach(info => {
            info.cabinets.forEach(c => {
                if (!map.has(c.cabIdx)) map.set(c.cabIdx, c);
            });
        });
        return [...map.values()].sort((a, b) => a.cabIdx - b.cabIdx);
    }

    function estimatePageCount(ctx) {
        return buildPagePlan(ctx).totalPages;
    }

    // ── Cover Page(s) (A4 Portrait 210 × 297 mm) ───────────────────────────────
    function drawCoverPages(doc, ctx, plan, logo, footerLeft) {
        const PW = 210, PH = 297, MX = 12, CW = PW - MX * 2;
        const proj = (typeof reportData !== 'undefined' && reportData.Project) ? reportData.Project : {};
        const projHeaderMeta = [proj.PRJ_NR, proj.PRJ_NAME].filter(Boolean).join(' - ');

        const allCabs = collectAllCabinets(plan.boardInfos);
        let totalParts = 0;
        let totalUsedArea = 0;
        plan.boardInfos.forEach(b => {
            totalParts += b.partCount;
            b.board.placements.forEach(p => { totalUsedArea += p.w * p.h; });
        });
        const totalBoardArea = plan.boardInfos.length * ctx.W * ctx.H;
        const totalEff = totalBoardArea > 0 ? ((totalUsedArea / totalBoardArea) * 100).toFixed(1) : '0.0';
        const totalWasteM2 = Math.max(0, (totalBoardArea - totalUsedArea) / 1e6);

        plan.coverPageChunks.forEach((chunk, cIdx) => {
            if (cIdx > 0) doc.addPage('a4', 'portrait');
            const pageNum = cIdx + 1;
            drawHeader(doc, PW, t('cut.pdf.title'), projHeaderMeta, logo);

            let y = 20;

            if (cIdx === 0) {
                // Title & subtitle
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(17);
                doc.setTextColor(...SLATE_900);
                doc.text(pdfText(t('cut.pdf.title')), MX, y + 4);

                doc.setFont('helvetica', 'normal');
                doc.setFontSize(8.5);
                doc.setTextColor(...SLATE_600);
                doc.text(pdfText(t('cut.pdf.subtitle')), MX, y + 9.5);

                const dateStr = new Date().toLocaleDateString();
                doc.text(`${pdfText(t('cut.pdf.date'))}: ${dateStr}`, PW - MX, y + 9.5, { align: 'right' });
                y += 14;

                // Project metadata box (2 columns x 2 rows)
                doc.setFillColor(...SLATE_50);
                doc.setDrawColor(...SLATE_200);
                doc.setLineWidth(0.25);
                doc.roundedRect(MX, y, CW, 24, 1.5, 1.5, 'FD');

                const metaItems = [
                    [t('foot.projnr'), [proj.PRJ_NR, proj.PRJ_POSITION].filter(Boolean).join(' / ') || '-'],
                    [t('foot.cus'), proj.CUS_NAME || '-'],
                    [t('foot.projname'), proj.PRJ_NAME || '-'],
                    [t('foot.eng'), proj.ENGINEER || '-']
                ];
                const colW = CW / 2;
                metaItems.forEach(([lbl, val], i) => {
                    const col = i % 2;
                    const row = Math.floor(i / 2);
                    const cx = MX + 3.5 + col * colW;
                    const ry = y + 5.2 + row * 11;
                    doc.setFont('helvetica', 'bold');
                    doc.setFontSize(6.5);
                    doc.setTextColor(...SLATE_600);
                    doc.text(truncMM(doc, String(lbl).replace(/:$/, '').toUpperCase(), colW - 6), cx, ry);

                    doc.setFont('helvetica', 'bold');
                    doc.setFontSize(8.5);
                    doc.setTextColor(...SLATE_900);
                    doc.text(truncMM(doc, val, colW - 6), cx, ry + 4.2);
                });
                y += 27;

                // Saw Parameters box
                doc.setFillColor(255, 255, 255);
                doc.setDrawColor(...SLATE_200);
                doc.roundedRect(MX, y, CW, 27, 1.5, 1.5, 'FD');
                doc.setFillColor(...BRAND_BLUE);
                doc.rect(MX, y, 1.2, 27, 'F');

                doc.setFont('helvetica', 'bold');
                doc.setFontSize(8);
                doc.setTextColor(...SLATE_900);
                doc.text(pdfText(t('cut.pdf.cover.params').toUpperCase()), MX + 4, y + 5.5);

                const grainText = ctx.hasGrainLocked
                    ? (ctx.grain === 'V' ? t('cut.pdf.cover.grain_v') : t('cut.pdf.cover.grain_h'))
                    : t('cut.pdf.cover.grain_free');
                const padStr = `${fmtDim(ctx.padL)} / ${fmtDim(ctx.padR)} / ${fmtDim(ctx.padT)} / ${fmtDim(ctx.padB)}`;
                const paramGrid = [
                    [t('cut.pdf.cover.material'), `${ctx.matRef}${ctx.matDesc && ctx.matDesc !== ctx.matRef ? ' - ' + ctx.matDesc : ''}`],
                    [t('cut.pdf.cover.cabinet'), ctx.cabFilterLabel || 'ALL'],
                    [t('cut.pdf.cover.boardsize'), `${fmtDim(ctx.W)} \u00D7 ${fmtDim(ctx.H)}`],
                    [t('cut.pdf.cover.kerf'), fmtDim(ctx.kerf)],
                    [t('cut.pdf.cover.padding'), padStr],
                    [t('cut.pdf.cover.grain'), grainText]
                ];
                const pColW = (CW - 8) / 3;
                paramGrid.forEach(([lbl, val], idx) => {
                    const row = Math.floor(idx / 3);
                    const col = idx % 3;
                    const px = MX + 4 + col * pColW;
                    const py = y + 11 + row * 8.2;
                    doc.setFont('helvetica', 'normal');
                    doc.setFontSize(6.5);
                    doc.setTextColor(...SLATE_600);
                    doc.text(truncMM(doc, lbl, pColW - 4), px, py);
                    doc.setFont('helvetica', 'bold');
                    doc.setFontSize(8);
                    doc.setTextColor(...SLATE_900);
                    doc.text(truncMM(doc, val, pColW - 4), px, py + 3.8);
                });
                y += 30;

                // 4 KPI Cards
                const kpis = [
                    { val: String(plan.boardInfos.length), lbl: t('cut.stat.boards'), accent: false },
                    { val: String(totalParts), lbl: t('cut.stat.placed'), accent: false },
                    { val: `${totalEff}%`, lbl: t('cut.stat.efficiency'), accent: true },
                    { val: fmtArea(totalWasteM2), lbl: t('cut.stat.waste'), accent: false }
                ];
                const gap = 3;
                const cardW = (CW - gap * 3) / 4;
                kpis.forEach((k, i) => {
                    const kx = MX + i * (cardW + gap);
                    doc.setFillColor(...SLATE_50);
                    doc.setDrawColor(...(k.accent ? BRAND_BLUE : SLATE_200));
                    doc.setLineWidth(k.accent ? 0.45 : 0.25);
                    doc.roundedRect(kx, y, cardW, 17, 1.5, 1.5, 'FD');

                    doc.setFont('helvetica', 'bold');
                    doc.setFontSize(13);
                    doc.setTextColor(...(k.accent ? BRAND_BLUE : SLATE_900));
                    doc.text(pdfText(k.val), kx + cardW / 2, y + 8.5, { align: 'center' });

                    doc.setFont('helvetica', 'bold');
                    doc.setFontSize(6.5);
                    doc.setTextColor(...SLATE_600);
                    doc.text(pdfText(k.lbl).toUpperCase(), kx + cardW / 2, y + 14, { align: 'center' });
                });
                y += 22;

                // Unplaceable warning banner
                if (ctx.unplaceable && ctx.unplaceable.length > 0) {
                    const lines = Math.min(3, Math.ceil(ctx.unplaceable.length / 2));
                    const bh = 10 + lines * 4;
                    doc.setFillColor(...WARN_BG);
                    doc.setDrawColor(...WARN_RED);
                    doc.setLineWidth(0.35);
                    doc.roundedRect(MX, y, CW, bh, 1.5, 1.5, 'FD');
                    doc.setFont('helvetica', 'bold');
                    doc.setFontSize(7.8);
                    doc.setTextColor(...WARN_RED);
                    doc.text(truncMM(doc, t('cut.pdf.cover.unplaceable', { n: ctx.unplaceable.length }), CW - 6), MX + 3, y + 5.2);

                    doc.setFont('helvetica', 'normal');
                    doc.setFontSize(7.0);
                    doc.setTextColor(...SLATE_900);
                    const listStr = ctx.unplaceable.map(u => `${u.desc} (${fmtDim(u.w)}\u00D7${fmtDim(u.h)})`).join('  |  ');
                    const wrapped = doc.splitTextToSize(pdfText(listStr), CW - 6).slice(0, lines);
                    doc.text(wrapped, MX + 3, y + 9.5);
                    y += bh + 4;
                }

                // Already-cut exclusion notice
                if (ctx.doneCount > 0) {
                    doc.setFillColor(...NOTE_BG);
                    doc.setDrawColor(...NOTE_AMB);
                    doc.setLineWidth(0.25);
                    doc.roundedRect(MX, y, CW, 8.5, 1.2, 1.2, 'FD');
                    doc.setFont('helvetica', 'bold');
                    doc.setFontSize(7.5);
                    doc.setTextColor(...NOTE_AMB);
                    doc.text(truncMM(doc, t('cut.pdf.cover.alreadycut', { done: ctx.doneCount, total: ctx.totalItemsCount }), CW - 6), MX + 3, y + 5.5);
                    y += 11;
                }

                // Cabinet color legend
                if (allCabs.length > 0) {
                    doc.setFont('helvetica', 'bold');
                    doc.setFontSize(8.5);
                    doc.setTextColor(...SLATE_900);
                    doc.text(pdfText(t('cut.pdf.cover.legend')), MX, y + 4);
                    y += 10.5;

                    const lColW = CW / 3;
                    allCabs.forEach((c, i) => {
                        const row = Math.floor(i / 3);
                        const col = i % 3;
                        const lx = MX + col * lColW;
                        const ly = y + row * 5.5;
                        const rgb = hexToRgb(getCabHex(c.cabIdx));
                        doc.setFillColor(...rgb);
                        doc.roundedRect(lx, ly - 2.6, 3.0, 3.0, 0.5, 0.5, 'F');
                        doc.setFont('helvetica', 'bold');
                        doc.setFontSize(7.2);
                        doc.setTextColor(...SLATE_900);
                        const txt = c.cabDesc && c.cabDesc !== c.cabNr ? `${c.cabNr} - ${c.cabDesc}` : c.cabNr;
                        doc.text(truncMM(doc, txt, lColW - 6), lx + 4.5, ly);
                    });
                    y += Math.ceil(allCabs.length / 3) * 5.5 + 4;
                }
            }

            // Board Index Table
            if (chunk.length > 0) {
                doc.setFillColor(...BRAND_BLUE);
                doc.rect(MX, y, 1.4, 4.5, 'F');
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(9.5);
                doc.setTextColor(...SLATE_900);
                const idxTitle = cIdx === 0 ? t('cut.pdf.cover.boardindex') : `${t('cut.pdf.cover.boardindex')} ${t('cut.pdf.cont')}`;
                doc.text(pdfText(idxTitle), MX + 3.5, y + 3.6);
                y += 6.5;

                // Columns: [ ] (8) | Platte (20) | Seite (18) | Teile (16) | Effizienz (22) | Verschnitt (26) | Schränke (76) = 186mm
                const cols = [
                    { w: 8,  lbl: '', align: 'center' },
                    { w: 20, lbl: t('cut.pdf.col.board'), align: 'left' },
                    { w: 18, lbl: t('cut.pdf.col.page'), align: 'center' },
                    { w: 16, lbl: t('cut.pdf.col.parts'), align: 'center' },
                    { w: 22, lbl: t('cut.pdf.col.eff'), align: 'center' },
                    { w: 26, lbl: t('cut.pdf.col.waste'), align: 'right' },
                    { w: 76, lbl: t('cut.pdf.col.cabs'), align: 'left' }
                ];

                // Table header
                doc.setFillColor(...SLATE_100);
                doc.setDrawColor(...SLATE_200);
                doc.setLineWidth(0.2);
                doc.rect(MX, y, CW, 6.5, 'FD');
                let cx = MX;
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(7.2);
                doc.setTextColor(...SLATE_600);
                cols.forEach(c => {
                    const tx = c.align === 'center' ? cx + c.w / 2 : (c.align === 'right' ? cx + c.w - 2 : cx + 2);
                    doc.text(truncMM(doc, c.lbl, c.w - 2), tx, y + 4.4, { align: c.align });
                    cx += c.w;
                });
                y += 6.5;

                // Rows
                chunk.forEach((info, rIdx) => {
                    const rh = 7.5;
                    if (rIdx % 2 === 1) {
                        doc.setFillColor(...SLATE_50);
                        doc.rect(MX, y, CW, rh, 'F');
                    }
                    doc.setDrawColor(...SLATE_200);
                    doc.setLineWidth(0.18);
                    doc.line(MX, y + rh, MX + CW, y + rh);

                    let rx = MX;
                    // [ ] checkbox
                    drawCheckbox(doc, rx + 2.2, y + 2.0, 3.5);
                    rx += cols[0].w;

                    // Board
                    doc.setFont('helvetica', 'bold');
                    doc.setFontSize(8);
                    doc.setTextColor(...SLATE_900);
                    doc.text(`${pdfText(t('cut.list.board'))} ${info.boardNum}`, rx + 2, y + 5.0);
                    rx += cols[1].w;

                    // Page
                    doc.setFont('helvetica', 'bold');
                    doc.setTextColor(...BRAND_BLUE);
                    const pgLbl = info.graphicPageNum ? `${info.graphicPageNum} - ${info.cutListStartPageNum + info.cutListPages.length - 1}` : '-';
                    doc.text(pgLbl, rx + cols[2].w / 2, y + 5.0, { align: 'center' });
                    rx += cols[2].w;

                    // Parts
                    doc.setFont('helvetica', 'normal');
                    doc.setTextColor(...SLATE_900);
                    doc.text(String(info.partCount), rx + cols[3].w / 2, y + 5.0, { align: 'center' });
                    rx += cols[3].w;

                    // Efficiency
                    doc.setFont('helvetica', 'bold');
                    doc.text(`${info.eff.toFixed(1)}%`, rx + cols[4].w / 2, y + 5.0, { align: 'center' });
                    rx += cols[4].w;

                    // Waste
                    doc.setFont('helvetica', 'normal');
                    doc.text(fmtArea(info.wasteM2), rx + cols[5].w - 2, y + 5.0, { align: 'right' });
                    rx += cols[5].w;

                    // Cabinets (colored dots + numbers)
                    let dotX = rx + 2;
                    const maxDotX = rx + cols[6].w - 3;
                    doc.setFont('helvetica', 'bold');
                    doc.setFontSize(7.0);
                    info.cabinets.forEach(c => {
                        const nr = pdfText(c.cabNr);
                        const wNeeded = 3.5 + doc.getTextWidth(nr) + 3.5;
                        if (dotX + wNeeded > maxDotX) return;
                        doc.setFillColor(...hexToRgb(getCabHex(c.cabIdx)));
                        doc.roundedRect(dotX, y + 2.5, 2.5, 2.5, 0.4, 0.4, 'F');
                        doc.setTextColor(...SLATE_900);
                        doc.text(nr, dotX + 3.4, y + 4.9);
                        dotX += wNeeded;
                    });

                    y += rh;
                });
            }

            drawFooter(doc, PW, PH, footerLeft, pageNum, plan.totalPages);
        });
    }

    // ── Board Graphic Page (A4 Landscape 297 × 210 mm, full-page) ──────────────
    function drawBoardGraphicPage(doc, ctx, info, totalPages, logo, footerLeft) {
        doc.addPage('a4', 'landscape');
        const PW = 297, PH = 210, MX = 10;
        const headerTitle = `${t('cut.list.board')} ${info.boardNum} / ${ctx.boards.length}  -  ${ctx.matRef}`;
        const headerMeta = `${fmtDim(ctx.W)} \u00D7 ${fmtDim(ctx.H)}  |  ${t('cut.stat.efficiency')}: ${info.eff.toFixed(1)}%  |  ${t('cut.stat.waste')}: ${fmtArea(info.wasteM2)}`;
        drawHeader(doc, PW, headerTitle, headerMeta, logo);

        // Viewport for scaled board drawing (leave right margin for outer height dim)
        const vx = ctx.includeIndex ? 30 : 16;
        const vy = 26;
        const vw = PW - vx - 18;
        const vh = PH - vy - 26; // leave bottom space for padding info + board legend

        const scale = Math.min(vw / ctx.W, vh / ctx.H);
        const bw = ctx.W * scale;
        const bh = ctx.H * scale;
        const bx = vx + (vw - bw) / 2;
        const by = vy + (vh - bh) / 2;

        // Board background + subtle 45° diagonal waste hatch
        doc.setFillColor(...SLATE_50);
        doc.rect(bx, by, bw, bh, 'F');

        doc.setDrawColor(218, 224, 232);
        doc.setLineWidth(0.12);
        const step = 4.5;
        for (let d = -bh; d < bw; d += step) {
            // Line y - by = (x - bx) - d  -> from top/left to bottom/right clipped to [bx..bx+bw, by..by+bh]
            const x1 = Math.max(bx, bx + d);
            const y1 = by + (x1 - bx - d);
            const x2 = Math.min(bx + bw, bx + d + bh);
            const y2 = by + (x2 - bx - d);
            if (x2 > x1 && y2 > y1) {
                doc.line(x1, y1, x2, y2);
            }
        }

        // Usable padded area indicator
        const hasPad = ctx.padL > 0 || ctx.padR > 0 || ctx.padT > 0 || ctx.padB > 0;
        if (hasPad) {
            const ux = bx + ctx.padL * scale;
            const uy = by + ctx.padT * scale;
            const uw = Math.max(1, (ctx.W - ctx.padL - ctx.padR) * scale);
            const uh = Math.max(1, (ctx.H - ctx.padT - ctx.padB) * scale);
            doc.setDrawColor(...BRAND_BLUE);
            doc.setLineWidth(0.25);
            doc.setLineDashPattern([1.6, 1.2], 0);
            doc.rect(ux, uy, uw, uh, 'S');
            doc.setLineDashPattern([], 0);
        }

        // Offcut dimension labels in large free rectangles (when indexing enabled)
        if (ctx.includeIndex && Array.isArray(info.board.freeRects)) {
            info.board.freeRects.forEach(fr => {
                if (fr.w < 150 || fr.h < 150) return;
                const fx = bx + (ctx.padL + fr.x) * scale;
                const fy = by + (ctx.padT + fr.y) * scale;
                const fw = fr.w * scale;
                const fh = fr.h * scale;
                if (fw < 16 || fh < 9) return;
                // Ensure no placement overlaps this freeRect
                const overlaps = info.board.placements.some(pl =>
                    pl.x < fr.x + fr.w - 0.5 && pl.x + pl.w > fr.x + 0.5 &&
                    pl.y < fr.y + fr.h - 0.5 && pl.y + pl.h > fr.y + 0.5
                );
                if (overlaps) return;

                doc.setDrawColor(...SLATE_400);
                doc.setLineWidth(0.18);
                doc.setLineDashPattern([1.2, 1.2], 0);
                doc.rect(fx + 0.4, fy + 0.4, fw - 0.8, fh - 0.8, 'S');
                doc.setLineDashPattern([], 0);

                doc.setFont('helvetica', 'normal');
                doc.setFontSize(6.2);
                doc.setTextColor(...SLATE_600);
                const offTxt = `${pdfText(t('cut.pdf.offcut'))} ${fmtDim(fr.w)} \u00D7 ${fmtDim(fr.h)}`;
                doc.text(truncMM(doc, offTxt, fw - 2), fx + fw / 2, fy + fh / 2 + 1.1, { align: 'center' });
            });
        }

        // Draw placed parts
        info.order.orderedPlacements.forEach(entry => {
            const pl = entry.placement;
            const part = entry.part;
            const rx = bx + (ctx.padL + pl.x) * scale;
            const ry = by + (ctx.padT + pl.y) * scale;
            const rw = pl.w * scale;
            const rh = pl.h * scale;
            const hex = getCabHex(part.cabIdx);
            const fillRgb = mixWithWhite(hex, 0.83);
            const borderRgb = hexToRgb(hex);

            doc.setFillColor(...fillRgb);
            doc.setDrawColor(...borderRgb);
            doc.setLineWidth(0.32);
            doc.rect(rx, ry, rw, rh, 'FD');

            const dimStr = `${fmtDim(pl.w)} \u00D7 ${fmtDim(pl.h)}${entry.rotated ? ' (90\u00B0)' : ''}`;
            const idxStr = `#${entry.partIndex}`;

            // Index badge + adaptive label inside part
            if (rw >= 24 && rh >= 14) {
                let textTop = ry + 4.2;
                if (ctx.includeIndex) {
                    doc.setFont('helvetica', 'bold');
                    doc.setFontSize(6.4);
                    const badgeW = Math.max(5.5, doc.getTextWidth(idxStr) + 2.4);
                    doc.setFillColor(...borderRgb);
                    doc.roundedRect(rx + 1.0, ry + 1.0, badgeW, 3.8, 0.6, 0.6, 'F');
                    doc.setTextColor(255, 255, 255);
                    doc.text(idxStr, rx + 1.0 + badgeW / 2, ry + 3.6, { align: 'center' });
                }

                // Description centered
                const availW = rw - 2.5;
                const cx = rx + rw / 2;
                const cy = ry + rh / 2;
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(rh >= 22 ? 7.4 : 6.4);
                doc.setTextColor(...SLATE_900);
                const descShift = (ctx.includeIndex && rh < 18) ? 2.0 : 0;
                doc.text(truncMM(doc, part.desc, availW - (ctx.includeIndex && rh < 18 ? 7 : 0)), cx + descShift, cy - (rh >= 20 ? 1.5 : 0.4), { align: 'center' });

                if (rh >= 20 && part.filename) {
                    doc.setFont('helvetica', 'normal');
                    doc.setFontSize(5.5);
                    doc.setTextColor(...SLATE_600);
                    doc.text(truncMM(doc, part.filename, availW), cx, cy + 2.3, { align: 'center' });
                }

                doc.setFont('helvetica', 'bold');
                doc.setFontSize(5.8);
                doc.setTextColor(...SLATE_900);
                doc.text(truncMM(doc, dimStr, availW), cx, cy + (rh >= 20 ? 5.8 : 3.2), { align: 'center' });
            } else if (rw >= 13 && rh >= 8.5) {
                const cx = rx + rw / 2;
                const cy = ry + rh / 2;
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(5.8);
                doc.setTextColor(...SLATE_900);
                const line1 = ctx.includeIndex ? `${idxStr} ${part.desc}` : part.desc;
                doc.text(truncMM(doc, line1, rw - 1.5), cx, cy - 0.6, { align: 'center' });
                doc.setFont('helvetica', 'normal');
                doc.setFontSize(5.0);
                doc.setTextColor(...SLATE_600);
                doc.text(truncMM(doc, dimStr, rw - 1.5), cx, cy + 2.6, { align: 'center' });
            } else if (rw < 13 && rh >= 20) {
                // Tall narrow strip: rotate text 90 deg vertically
                const cx = rx + rw / 2 + 1.2;
                const cy = ry + rh / 2;
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(Math.min(6.2, Math.max(4.4, rw * 0.65)));
                doc.setTextColor(...SLATE_900);
                const vText = ctx.includeIndex ? `${idxStr} ${part.desc}` : dimStr;
                doc.text(truncMM(doc, vText, rh - 2), cx, cy, { align: 'center', angle: 90 });
            } else if (rw >= 4.2 && rh >= 4.0) {
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(Math.min(6.0, Math.max(4.0, Math.min(rw, rh) * 0.65)));
                doc.setTextColor(...SLATE_900);
                const lbl = ctx.includeIndex ? idxStr : fmtDim(pl.w);
                doc.text(truncMM(doc, lbl, rw - 0.8), rx + rw / 2, ry + rh / 2 + 1.0, { align: 'center' });
            }
        });

        // Guillotine main cut lines + left-margin strip height callouts
        info.order.mainCuts.forEach(cutY => {
            const cy = by + (ctx.padT + cutY) * scale;
            const ux1 = bx + ctx.padL * scale;
            const ux2 = bx + (ctx.W - ctx.padR) * scale;
            doc.setDrawColor(...CUT_PINK);
            doc.setLineWidth(0.38);
            doc.setLineDashPattern([2.2, 1.3], 0);
            doc.line(ux1, cy, ux2, cy);
            doc.setLineDashPattern([], 0);
            // Small cut marker triangle at left & right of usable area
            doc.setFillColor(...CUT_PINK);
            doc.triangle(ux1 - 1.4, cy - 0.9, ux1 - 1.4, cy + 0.9, ux1, cy, 'F');
            doc.triangle(ux2 + 1.4, cy - 0.9, ux2 + 1.4, cy + 0.9, ux2, cy, 'F');
        });

        // Strip height callouts along left edge when indexing/dims enabled
        if (ctx.includeIndex && info.order.strips.length > 0) {
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(5.8);
            info.order.strips.forEach(strip => {
                const sy1 = by + (ctx.padT + strip.yStart) * scale;
                const sy2 = by + (ctx.padT + strip.yEnd) * scale;
                const sh = sy2 - sy1;
                if (sh < 4.5) return;
                const midY = (sy1 + sy2) / 2;
                doc.setDrawColor(...CUT_PINK);
                doc.setLineWidth(0.2);
                doc.line(bx - 3.5, sy1 + 0.5, bx - 3.5, sy2 - 0.5);
                doc.line(bx - 4.5, sy1 + 0.5, bx - 2.5, sy1 + 0.5);
                doc.line(bx - 4.5, sy2 - 0.5, bx - 2.5, sy2 - 0.5);
                doc.setTextColor(...CUT_PINK);
                doc.text(`S${strip.stripNum}: ${fmtDim(strip.height)}`, bx - 5.2, midY + 1.0, { align: 'right' });
            });
        }

        // Outer board border
        doc.setDrawColor(...SLATE_900);
        doc.setLineWidth(0.42);
        doc.rect(bx, by, bw, bh, 'S');

        // Outer Width dimension above board
        const dimTopY = by - 3.2;
        doc.setDrawColor(...SLATE_600);
        doc.setLineWidth(0.22);
        doc.line(bx, dimTopY, bx + bw, dimTopY);
        doc.line(bx, dimTopY - 1.5, bx, dimTopY + 1.5);
        doc.line(bx + bw, dimTopY - 1.5, bx + bw, dimTopY + 1.5);
        doc.setFillColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        const wTxt = fmtDim(ctx.W);
        const wTxtW = doc.getTextWidth(wTxt) + 4;
        doc.rect(bx + bw / 2 - wTxtW / 2, dimTopY - 2.4, wTxtW, 4.4, 'F');
        doc.setTextColor(...SLATE_900);
        doc.text(wTxt, bx + bw / 2, dimTopY + 1.0, { align: 'center' });

        // Outer Height dimension on right side (avoids left-side S1/S2 strip callouts)
        const dimRightX = bx + bw + 5.0;
        if (dimRightX <= PW - 6) {
            doc.setDrawColor(...SLATE_600);
            doc.setLineWidth(0.22);
            doc.line(dimRightX, by, dimRightX, by + bh);
            doc.line(dimRightX - 1.5, by, dimRightX + 1.5, by);
            doc.line(dimRightX - 1.5, by + bh, dimRightX + 1.5, by + bh);
            const hTxt = fmtDim(ctx.H);
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(7.5);
            doc.setTextColor(...SLATE_900);
            doc.text(hTxt, dimRightX + 3.4, by + bh / 2, { align: 'center', angle: 90 });
        }

        // Grain indicator top-left above board
        if (ctx.hasGrainLocked) {
            drawGrainIcon(doc, bx, by - 9.2, ctx.grain, 4.0);
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(6.8);
            doc.setTextColor(...BRAND_BLUE);
            doc.text(pdfText(ctx.grain === 'V' ? t('cut.pdf.cover.grain_v') : t('cut.pdf.cover.grain_h')), bx + 5.5, by - 6.2);
        }

        // Bottom bar below board: padding info + cabinet legend for this board
        const legY = by + bh + 6.5;
        if (hasPad) {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(6.8);
            doc.setTextColor(...BRAND_BLUE);
            const padNote = `${t('cut.pdf.cover.padding')}: ${fmtDim(ctx.padL)} / ${fmtDim(ctx.padR)} / ${fmtDim(ctx.padT)} / ${fmtDim(ctx.padB)}`;
            doc.text(pdfText(padNote), PW - MX, legY, { align: 'right' });
        }

        let lx = MX;
        const maxLX = hasPad ? PW - 85 : PW - MX;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.0);
        info.cabinets.forEach(c => {
            const label = c.cabDesc && c.cabDesc !== c.cabNr ? `${c.cabNr} ${c.cabDesc}` : c.cabNr;
            const txt = truncMM(doc, label, 45);
            const needed = 4 + doc.getTextWidth(txt) + 5;
            if (lx + needed > maxLX) return;
            doc.setFillColor(...hexToRgb(getCabHex(c.cabIdx)));
            doc.roundedRect(lx, legY - 2.5, 2.8, 2.8, 0.4, 0.4, 'F');
            doc.setTextColor(...SLATE_900);
            doc.text(txt, lx + 4.0, legY);
            lx += needed;
        });

        drawFooter(doc, PW, PH, footerLeft, info.graphicPageNum, totalPages);
    }

    // ── Per-Board Cut List Page(s) (A4 Portrait 210 × 297 mm) ─────────────────
    function drawBoardCutListPages(doc, ctx, info, totalPages, logo, footerLeft) {
        const PW = 210, PH = 297, MX = 12, CW = PW - MX * 2;
        const idxOn = !!ctx.includeIndex;

        // Column widths summing to 186 mm
        const colW = {
            chk: 8,
            idx: idxOn ? 10 : 0,
            cab: 28,
            desc: idxOn ? 52 : 62,
            dim: 44,
            edges: 16,
            comment: 28
        };

        const drawTableHeader = (yPos) => {
            doc.setFillColor(...SLATE_100);
            doc.setDrawColor(...SLATE_200);
            doc.setLineWidth(0.2);
            doc.rect(MX, yPos, CW, 6.5, 'FD');

            doc.setFont('helvetica', 'bold');
            doc.setFontSize(6.8);
            doc.setTextColor(...SLATE_600);
            let cx = MX;
            // chk
            cx += colW.chk;
            if (idxOn) {
                doc.text('#', cx + colW.idx / 2, yPos + 4.4, { align: 'center' });
                cx += colW.idx;
            }
            doc.text(truncMM(doc, `${t('th.cabsnr')} / ${t('th.cablist')}`, colW.cab - 2), cx + 1.5, yPos + 4.4);
            cx += colW.cab;
            doc.text(truncMM(doc, t('cut.list.col.desc'), colW.desc - 2), cx + 1.5, yPos + 4.4);
            cx += colW.desc;
            doc.text(truncMM(doc, `${t('th.rawlength')} \u00D7 ${t('th.rawwidth')}`, colW.dim - 2), cx + 1.5, yPos + 4.4);
            cx += colW.dim;
            doc.text(truncMM(doc, t('cut.pdf.col.edges'), colW.edges - 1), cx + colW.edges / 2, yPos + 4.4, { align: 'center' });
            cx += colW.edges;
            doc.text(truncMM(doc, t('cut.pdf.col.comment'), colW.comment - 2), cx + 1.5, yPos + 4.4);
        };

        info.cutListPages.forEach((rows, pIdx) => {
            doc.addPage('a4', 'portrait');
            const pageNum = info.cutListStartPageNum + pIdx;
            const title = `${t('cut.list.board')} ${info.boardNum} - ${t('cut.pdf.cutlist_title')}${pIdx > 0 ? ' ' + t('cut.pdf.cont') : ''}`;
            const meta = `${ctx.matRef}  |  ${fmtDim(ctx.W)} \u00D7 ${fmtDim(ctx.H)}`;
            drawHeader(doc, PW, title, meta, logo);

            let y = 18;
            if (pIdx === 0) {
                // Summary banner for this board
                doc.setFillColor(...SLATE_50);
                doc.setDrawColor(...SLATE_200);
                doc.setLineWidth(0.25);
                doc.roundedRect(MX, y, CW, 12, 1.2, 1.2, 'FD');
                doc.setFillColor(...BRAND_BLUE);
                doc.rect(MX, y, 1.2, 12, 'F');

                doc.setFont('helvetica', 'bold');
                doc.setFontSize(9.5);
                doc.setTextColor(...SLATE_900);
                doc.text(`${pdfText(t('cut.list.board'))} ${info.boardNum} / ${ctx.boards.length}`, MX + 4, y + 5.2);

                doc.setFont('helvetica', 'normal');
                doc.setFontSize(7.5);
                doc.setTextColor(...SLATE_600);
                const sub = `${t('cut.stat.placed')}: ${info.partCount}   |   ${t('cut.stat.efficiency')}: ${info.eff.toFixed(1)}%   |   ${t('cut.stat.waste')}: ${fmtArea(info.wasteM2)}`;
                doc.text(pdfText(sub), MX + 4, y + 9.8);

                if (info.graphicPageNum) {
                    doc.setFont('helvetica', 'bold');
                    doc.setFontSize(7.5);
                    doc.setTextColor(...BRAND_BLUE);
                    doc.text(`${pdfText(t('cut.pdf.page'))} ${info.graphicPageNum}`, PW - MX - 3, y + 7.2, { align: 'right' });
                }

                y += 14.5;
                drawTableHeader(y);
                y += 6.5;
            } else {
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(8.5);
                doc.setTextColor(...SLATE_600);
                doc.text(pdfText(`${t('cut.list.board')} ${info.boardNum} - ${t('cut.pdf.cutlist_title')} ${t('cut.pdf.cont')}`), MX, y + 4);
                y += 8.5;
                drawTableHeader(y);
                y += 6.5;
            }

            rows.forEach((row, rIdx) => {
                if (row.type === 'strip') {
                    const strip = row.strip;
                    doc.setFillColor(238, 246, 252);
                    doc.setDrawColor(...SLATE_200);
                    doc.setLineWidth(0.18);
                    doc.rect(MX, y, CW, 6.5, 'FD');

                    doc.setFont('helvetica', 'bold');
                    doc.setFontSize(7.4);
                    doc.setTextColor(...BRAND_BLUE);
                    const sLbl = `${t('cut.pdf.strip')} ${strip.stripNum} (${fmtDim(strip.height)})${row.cont ? ' ' + t('cut.pdf.cont') : ''}`;
                    doc.text(pdfText(sLbl), MX + 2, y + 4.4);
                    y += 6.5;
                    return;
                }

                const entry = row.item;
                const part = entry.part;
                const raw = part.rawPart || {};
                const rh = 9.0;

                if (rIdx % 2 === 1) {
                    doc.setFillColor(...SLATE_50);
                    doc.rect(MX, y, CW, rh, 'F');
                }
                doc.setDrawColor(...SLATE_200);
                doc.setLineWidth(0.16);
                doc.line(MX, y + rh, MX + CW, y + rh);

                let cx = MX;
                // [ ] Checkbox
                drawCheckbox(doc, cx + 2.2, y + 2.7, 3.6);
                cx += colW.chk;

                // # Index
                if (idxOn) {
                    doc.setFont('helvetica', 'bold');
                    doc.setFontSize(7.8);
                    doc.setTextColor(...SLATE_900);
                    doc.text(`#${entry.partIndex}`, cx + colW.idx / 2, y + 5.6, { align: 'center' });
                    cx += colW.idx;
                }

                // Cab / List
                doc.setFillColor(...hexToRgb(getCabHex(part.cabIdx)));
                doc.roundedRect(cx + 1.5, y + 2.2, 2.5, 2.5, 0.4, 0.4, 'F');
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(7.2);
                doc.setTextColor(...SLATE_900);
                doc.text(truncMM(doc, part.cabNr || 'No CAB', colW.cab - 6), cx + 5.0, y + 4.3);

                const listVal = raw.SNR_CABList ? `List: ${raw.SNR_CABList}` : '';
                if (listVal) {
                    doc.setFont('helvetica', 'normal');
                    doc.setFontSize(6.2);
                    doc.setTextColor(...SLATE_600);
                    doc.text(truncMM(doc, listVal, colW.cab - 3), cx + 1.5, y + 7.6);
                }
                cx += colW.cab;

                // Description / Filename
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(7.5);
                doc.setTextColor(...SLATE_900);
                doc.text(truncMM(doc, part.desc || '-', colW.desc - 3), cx + 1.5, y + 4.2);
                doc.setFont('helvetica', 'normal');
                doc.setFontSize(6.2);
                doc.setTextColor(...SLATE_600);
                doc.text(truncMM(doc, part.filename || '', colW.desc - 3), cx + 1.5, y + 7.6);
                cx += colW.desc;

                // Dimensions
                const dimStr = `${fmtDim(part.stl)} \u00D7 ${fmtDim(part.stw)}`;
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(6.8);
                doc.setTextColor(...SLATE_900);
                doc.text(truncMM(doc, dimStr, colW.dim - (entry.rotated ? 8.5 : 2.5)), cx + 1.5, y + 5.6);
                if (entry.rotated) {
                    doc.setFont('helvetica', 'bold');
                    doc.setFontSize(6.6);
                    doc.setTextColor(...BRAND_BLUE);
                    doc.text('90\u00B0', cx + colW.dim - 1.5, y + 5.6, { align: 'right' });
                }
                cx += colW.dim;

                // 4-edge vector box
                drawVectorEdgeBox(doc, cx + (colW.edges - 5.2) / 2, y + 1.9, 5.2, raw);
                cx += colW.edges;

                // Comment
                doc.setFont('helvetica', 'normal');
                doc.setFontSize(6.5);
                doc.setTextColor(...SLATE_600);
                const cmt = raw.COMMENT ? pdfText(raw.COMMENT) : '-';
                doc.text(truncMM(doc, cmt || '-', colW.comment - 3), cx + 1.5, y + 5.6);

                y += rh;
            });

            drawFooter(doc, PW, PH, footerLeft, pageNum, totalPages);
        });
    }

    // ── Main PDF Generation Entry ──────────────────────────────────────────────
    async function generate(ctx) {
        const jspdfLib = window.jspdf || (typeof jspdf !== 'undefined' ? jspdf : null);
        const jsPDFClass = jspdfLib ? (jspdfLib.jsPDF || jspdfLib) : (typeof jsPDF !== 'undefined' ? jsPDF : null);
        if (!jsPDFClass) {
            alert('jsPDF library is not loaded.');
            return;
        }

        const plan = buildPagePlan(ctx);
        if (plan.totalPages <= 0) return;

        const overlay = document.getElementById('print-overlay');
        const overlayMsg = document.getElementById('print-overlay-msg');
        if (overlay) overlay.style.display = 'flex';
        if (overlayMsg) overlayMsg.textContent = t('cut.pdf.generating');

        try {
            await new Promise(r => setTimeout(r, 40));
            BRAND_BLUE = resolveBrandAccentRgb();
            const logo = await loadLogoPNG(800);

            const proj = (typeof reportData !== 'undefined' && reportData.Project) ? reportData.Project : {};
            const footerLeft = [
                proj.PRJ_NR,
                proj.PRJ_POSITION,
                proj.PRJ_NAME,
                ctx.matRef
            ].filter(Boolean).join('  |  ');

            // First page decides initial orientation: Cover = Portrait, Graphic-only = Landscape
            const firstIsLandscape = !ctx.includeCover;
            const doc = new jsPDFClass({
                orientation: firstIsLandscape ? 'landscape' : 'portrait',
                unit: 'mm',
                format: 'a4'
            });

            let hasFirstPage = false;

            if (ctx.includeCover) {
                drawCoverPages(doc, ctx, plan, logo, footerLeft);
                hasFirstPage = true;
            }

            if (ctx.includePlan) {
                plan.boardInfos.forEach(info => {
                    if (!hasFirstPage) {
                        // First page was already created in landscape above; draw onto page 1
                        // Wait: drawBoardGraphicPage calls doc.addPage unless we handle page 1 cleanly
                        hasFirstPage = true;
                        drawBoardGraphicPageOnCurrent(doc, ctx, info, plan.totalPages, logo, footerLeft);
                    } else {
                        drawBoardGraphicPage(doc, ctx, info, plan.totalPages, logo, footerLeft);
                    }
                    drawBoardCutListPages(doc, ctx, info, plan.totalPages, logo, footerLeft);
                });
            }

            const scopeSuffix = ctx.boardIndices.length === 1 && ctx.boards.length > 1
                ? `Platte${ctx.boardIndices[0] + 1}`
                : 'AllePlatten';
            const rawName = [
                proj.PRJ_NR,
                proj.PRJ_POSITION,
                ctx.matRef,
                scopeSuffix,
                'CuttingPlan'
            ].filter(Boolean).join('_').replace(/[/\\?%*:|"<>]/g, '_');

            doc.save(`${rawName || 'CuttingPlan'}.pdf`);
        } finally {
            if (overlay) overlay.style.display = 'none';
        }
    }

    // Helper when graphic is the very first page of the document (no Cover Page)
    function drawBoardGraphicPageOnCurrent(doc, ctx, info, totalPages, logo, footerLeft) {
        const origAddPage = doc.addPage.bind(doc);
        let skippedFirst = false;
        doc.addPage = function () {
            if (!skippedFirst) {
                skippedFirst = true;
                return doc;
            }
            return origAddPage.apply(doc, arguments);
        };
        try {
            drawBoardGraphicPage(doc, ctx, info, totalPages, logo, footerLeft);
        } finally {
            doc.addPage = origAddPage;
        }
    }

    window.AVL_CUTTING_PDF = {
        generate,
        estimatePageCount,
        computeBoardOrder
    };

})();
