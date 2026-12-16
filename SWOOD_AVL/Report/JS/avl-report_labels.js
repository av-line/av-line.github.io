// avl-report_labels.js — AV-Line Production Label Renderer (100×50mm)
// Depends on: QRCode (qrcode.min.js), reportData

(function () {

    // ── QR Code helper (uses qrcodejs library, renders to canvas then img) ──────
    function generateQR(text, targetEl) {
        if (!text || typeof QRCode === 'undefined') {
            targetEl.innerHTML = `<div class="lbl-qr-empty">—</div>`;
            return;
        }
        targetEl.innerHTML = '';
        try {
            new QRCode(targetEl, {
                text: text,
                width:  104,
                height: 104,
                correctLevel: QRCode.CorrectLevel.M
            });
        } catch(e) {
            targetEl.innerHTML = `<div class="lbl-qr-empty" title="${text}">QR</div>`;
        }
    }

    // ── Build the label HTML skeleton ──────────────────────────────────────────
    function buildLabelHTML(data) {
        const proj  = (typeof reportData !== 'undefined') ? reportData.Project : {};

        // -- Info values --
        const project   = proj.PRJ_NAME    || '—';
        const prjNr     = proj.PRJ_NR      || '';
        const prjPos    = proj.PRJ_POSITION || '';
        const cusName   = proj.CUS_NAME    || '';
        const snrCab    = data.SNR_CAB     || '—';
        const snrList   = data.SNR_CABList || '—';
        const partName  = data.FILENAME    || '—';
        const desc      = data.DESCRIPTION || '—';
        const cabDesc   = data._cabDesc    || '';          // cabinet description for the ref panel
        const comment   = data.COMMENT     || '';

        // -- Dimensions --
        const l   = parseFloat(data.PAN_LWEB) || 0;
        const b   = parseFloat(data.PAN_WWEB) || 0;
        const d   = data.PAN_TWL  || '—';
        const rl  = data.PAN_STL  || '—';
        const rb  = data.PAN_STW  || '—';
        const rd  = data.PAN_STT  || '—';

        // -- Rotation: rotate image 90° right when width (b) > length (l) --
        const doRotate = b > l && l > 0;

        // -- Materials --
        const matRef    = data.PAN_MATREF       || '';
        const lamTop    = data.PAN_LAMTOP_MATREF || '';
        const lamBot    = data.PAN_LAMBOT_MATREF || '';

        // -- Image path: relative from HTML subfolder --
        let imgSrc = `../IMG/Labels/${data.FILENAME}_Label.jpg`;
        if (data.LABEL_IMG_BASE64) {
            imgSrc = data.LABEL_IMG_BASE64.startsWith('data:') 
                ? data.LABEL_IMG_BASE64 
                : 'data:image/jpeg;base64,' + data.LABEL_IMG_BASE64;
        }

        // -- QR programs: take up to 2 programs that have a PROG_FILENAME --
        const programs = Array.isArray(data.PROGRAMS) ? data.PROGRAMS : [];
        const qrProgs  = programs.filter(p => p.PROG_FILENAME && p.PROG_FILENAME.trim()).slice(0, 2);

        // -- Edgeband matrefs --
        const ebF = data.PAN_EBF_MATREF ? data.PAN_EBF_MATREF.trim() : '';
        const ebB = data.PAN_EBB_MATREF ? data.PAN_EBB_MATREF.trim() : '';
        const ebL = data.PAN_EBL_MATREF ? data.PAN_EBL_MATREF.trim() : '';
        const ebR = data.PAN_EBR_MATREF ? data.PAN_EBR_MATREF.trim() : '';

        // -- Cabinet colour dot --
        const cabColors = [
            'var(--color-cab-0)','var(--color-cab-1)','var(--color-cab-2)','var(--color-cab-3)','var(--color-cab-4)',
            'var(--color-cab-5)','var(--color-cab-6)','var(--color-cab-7)','var(--color-cab-8)','var(--color-cab-9)',
            'var(--color-cab-10)','var(--color-cab-11)','var(--color-cab-12)','var(--color-cab-13)','var(--color-cab-14)'
        ];
        const cabColor = (data._cabIdx === null || data._cabIdx === undefined || data._cabIdx < 0) ? 'var(--color-cab-nocab)' : cabColors[(data._cabIdx ?? 0) % cabColors.length];

        // -- Rotation badge (Material Symbols rotate_right) shown top-left of image area when rotated --
        const rotateBadge = doRotate
            ? `<div class="lbl-rotate-badge" title="Image rotated 90° right">
                   <span class="material-symbols-rounded">rotate_right</span>
               </div>`
            : '';

        // -- Dimension display strings formatted by unit engine --
        const fmt = (v) => (window.AVL_UNITS && v != null && String(v).trim() !== '' && String(v).trim() !== '—') ? window.AVL_UNITS.formatDim(v) : (v || '—');
        const lStr  = fmt(data.PAN_LWEB);
        const bStr  = fmt(data.PAN_WWEB);
        const dStr  = fmt(data.PAN_TWL);
        const rlStr = fmt(data.PAN_STL);
        const rbStr = fmt(data.PAN_STW);
        const rdStr = fmt(data.PAN_STT);

        return `
        <div class="lbl-root" id="lbl-render">

            <!-- ══ TOP STRIP ══════════════════════════════════════════════════ -->
            <div class="lbl-top">

                <!-- Left: Project / Desc / Comment — always top-aligned -->
                <div class="lbl-top-info">
                    <div class="lbl-prjnr">${prjNr}${prjPos ? ' | ' + prjPos : ''}</div>
                    <div class="lbl-project">${project}</div>
                    <div class="lbl-cusname ${cusName ? '' : 'lbl-field-placeholder'}">${cusName || '—'}</div>
                    <div class="lbl-desc">${desc}</div>
                    <div class="lbl-comment ${comment ? '' : 'lbl-field-placeholder'}">${comment || '—'}</div>
                </div>

                <!-- Center: Cabinet + List refs -->
                <div class="lbl-top-refs">
                    <div class="lbl-ref-row lbl-partname">
                        <span class="lbl-ref-val">${cabDesc || desc}</span>
                    </div>
                    <div class="lbl-ref-row">
                        <span class="lbl-ref-icon" style="background:${cabColor};"></span>
                        <span class="lbl-ref-val">${snrCab}</span>
                    </div>
                    <div class="lbl-ref-row">
                        <span class="lbl-ref-label">List</span>
                        <span class="lbl-ref-val lbl-ref-list">${snrList}</span>
                    </div>
                    <div class="lbl-ref-row">
                        <span class="lbl-ref-label">ID</span>
                        <span class="lbl-ref-val lbl-id-val">${partName}</span>
                    </div>
                </div>

                <!-- Right: QR codes -->
                <div class="lbl-top-qr">
                    <div class="lbl-qr-wrap">
                        <div class="lbl-qr-box" id="lbl-qr1"
                             data-qr="${qrProgs[0] ? qrProgs[0].PROG_FILENAME : ''}">
                        </div>
                        <div class="lbl-qr-label">${qrProgs[0] ? (qrProgs[0].PROG_FILENAME || '') : 'No program'}</div>
                    </div>
                    <div class="lbl-qr-wrap">
                        <div class="lbl-qr-box" id="lbl-qr2"
                             data-qr="${qrProgs[1] ? qrProgs[1].PROG_FILENAME : ''}">
                        </div>
                        <div class="lbl-qr-label">${qrProgs[1] ? (qrProgs[1].PROG_FILENAME || '') : 'No program'}</div>
                    </div>
                </div>

            </div><!-- /lbl-top -->

            <!-- ══ BOTTOM SECTION ═════════════════════════════════════════════ -->
            <div class="lbl-bottom">

                <!-- Left 60%: Panel image -->
                <div class="lbl-img-zone">
                    ${rotateBadge}
                    <img src="${imgSrc}"
                         data-rawsrc="${imgSrc}"
                         alt="${desc}"
                         class="lbl-img${doRotate ? ' lbl-img-rotated' : ''}"
                         onerror="this.style.display='none';this.nextElementSibling.style.display='flex';" />
                    <div class="lbl-img-fallback">
                        <span class="material-symbols-rounded">image_not_supported</span>
                        <span>${data.FILENAME}</span>
                    </div>
                </div>

                <!-- Right 40%: Dimensions + Materials + Edgebands -->
                <div class="lbl-info-zone">

                    <div class="lbl-dim-block">
                        <div class="lbl-dim-row lbl-dim-finished">
                            <span class="lbl-dim-label">L×B×D</span>
                            <span class="lbl-dim-val">${lStr} × ${bStr} × ${dStr}</span>
                        </div>
                        <div class="lbl-dim-row lbl-dim-raw">
                            <span class="lbl-dim-label">RL×RB×RD</span>
                            <span class="lbl-dim-val">${rlStr} × ${rbStr} × ${rdStr}</span>
                        </div>
                    </div>

                    <div class="lbl-mat-divider"></div>

                    <div class="lbl-mat-block">
                        <div class="lbl-mat-row ${lamTop ? '' : 'lbl-mat-empty'}">
                            <span class="lbl-mat-icon lbl-mat-top">⊤</span>
                            <span class="lbl-mat-val">${lamTop || '—'}</span>
                        </div>
                        <div class="lbl-mat-row lbl-mat-core">
                            <span class="lbl-mat-icon lbl-mat-mid">▪</span>
                            <span class="lbl-mat-val lbl-mat-bold">${matRef || '—'}</span>
                        </div>
                        <div class="lbl-mat-row ${lamBot ? '' : 'lbl-mat-empty'}">
                            <span class="lbl-mat-icon lbl-mat-bot">⊥</span>
                            <span class="lbl-mat-val">${lamBot || '—'}</span>
                        </div>
                    </div>

                    <div class="lbl-mat-divider"></div>

                    <div class="lbl-eb-block">
                        <div class="lbl-mat-row ${ebF ? '' : 'lbl-mat-empty'}">
                            <span class="lbl-mat-icon lbl-eb-icon">F</span>
                            <span class="lbl-mat-val">${ebF || '—'}</span>
                        </div>
                        <div class="lbl-mat-row ${ebB ? '' : 'lbl-mat-empty'}">
                            <span class="lbl-mat-icon lbl-eb-icon">B</span>
                            <span class="lbl-mat-val">${ebB || '—'}</span>
                        </div>
                        <div class="lbl-mat-row ${ebL ? '' : 'lbl-mat-empty'}">
                            <span class="lbl-mat-icon lbl-eb-icon">L</span>
                            <span class="lbl-mat-val">${ebL || '—'}</span>
                        </div>
                        <div class="lbl-mat-row ${ebR ? '' : 'lbl-mat-empty'}">
                            <span class="lbl-mat-icon lbl-eb-icon">R</span>
                            <span class="lbl-mat-val">${ebR || '—'}</span>
                        </div>
                    </div>

                </div>
            </div><!-- /lbl-bottom -->

        </div><!-- /lbl-root -->`;
    }

    // ── CSS injected once ──────────────────────────────────────────────────────
    function injectStyles() {
        if (document.getElementById('lbl-styles')) return;
        const style = document.createElement('style');
        style.id = 'lbl-styles';
        style.textContent = `
/* ══════════════════════════════════════════════
   Label Root — 100×50mm @ 96dpi = 378×189px
   We render at 2× for crispness: 756×378px
══════════════════════════════════════════════ */
.lbl-root {
    width:  756px;
    height: 378px;
    border: 1px solid var(--color-border-hr);
    border-radius: 4px;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    font-family: 'Inter', 'Outfit', sans-serif;
    font-size: 13px;
    color: var(--color-text-primary);
    background: var(--color-bg-sidebar);
    box-shadow: 0 4px 24px var(--color-shadow);
    flex-shrink: 0;
}

/* ── Top strip ──────────────────────────────── */
.lbl-top {
    display: flex;
    align-items: stretch;
    border-bottom: 1px solid var(--color-border-hr);
    height: 130px;
    flex-shrink: 0;
}

/* Left: project info — always top-aligned, stable positions */
.lbl-top-info {
    flex: 1 1 0;
    padding: 7px 10px 6px;
    display: flex;
    flex-direction: column;
    justify-content: flex-start;
    gap: 0;
    border-right: 1px solid var(--color-bg-secondary);
    overflow: hidden;
}
.lbl-project {
    font-weight: 700;
    font-size: 13px;
    color: var(--color-active-primary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    margin-top: 1px;
}
/* Part description — bold, always at fixed row 4 */
.lbl-desc {
    font-size: 14px;
    font-weight: 700;
    margin-top: 4px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}
.lbl-comment {
    font-size: 11px;
    color: var(--color-text-placeholder);
    margin-top: 3px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}
/* Placeholder rows render at same height but invisible */
.lbl-field-placeholder {
    opacity: 0;
    pointer-events: none;
}
.lbl-prjnr {
    font-size: 10px;
    font-weight: 700;
    color: var(--color-text-placeholder);
    letter-spacing: 0.06em;
    text-transform: uppercase;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}
.lbl-cusname {
    font-size: 11px;
    color: var(--color-text-placeholder);
    font-weight: 500;
    margin-top: 1px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}
.lbl-id-val {
    font-size: 11px;
    font-weight: 500;
    color: var(--color-text-placeholder);
}

/* Center: refs */
.lbl-top-refs {
    width: 160px;
    flex-shrink: 0;
    padding: 7px 10px 6px;
    display: flex;
    flex-direction: column;
    justify-content: flex-start;
    gap: 4px;
    border-right: 1px solid var(--color-bg-secondary);
}
.lbl-ref-row {
    display: flex;
    align-items: center;
    gap: 5px;
    font-size: 12px;
}
.lbl-ref-icon {
    width: 10px; height: 10px;
    border-radius: 2px;
    flex-shrink: 0;
}
.lbl-ref-label {
    font-size: 10px;
    color: var(--color-text-placeholder);
    width: 22px;
    flex-shrink: 0;
}
.lbl-ref-val {
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}
/* Cabinet description above SNR_CAB — smaller, muted */
.lbl-partname .lbl-ref-val {
    font-size: 11px;
    font-weight: 500;
    color: var(--color-text-placeholder);
}
/* List ID — bold, prominent */
.lbl-ref-list {
    font-weight: 700;
    font-size: 13px;
}

/* Right: QR zone — wider, larger QR boxes */
.lbl-top-qr {
    flex: 0 0 40%;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
    padding: 8px 14px;
    flex-shrink: 0;
    border-left: 1px solid var(--color-bg-secondary);
}
.lbl-qr-wrap {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
    flex: 1;
}
.lbl-qr-box {
    width: 104px; height: 104px;
    border: 1px solid var(--color-bg-secondary);
    border-radius: 2px;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    background: #fff;
}
.lbl-qr-box canvas { display: block; }
.lbl-qr-box img    { display: block; }
.lbl-qr-empty {
    font-size: 11px;
    color: var(--color-text-placeholder);
    text-align: center;
    padding: 4px;
}
.lbl-qr-label {
    font-size: 9.5px;
    color: var(--color-text-placeholder);
    font-weight: 600;
    letter-spacing: 0.03em;
    text-align: center;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 108px;
}

/* ── Bottom section ────────────────────────── */
.lbl-bottom {
    display: flex;
    flex: 1;
    overflow: hidden;
}

/* Image zone 60% */
.lbl-img-zone {
    flex: 0 0 60%;
    position: relative;
    overflow: hidden;
    border-right: 1px solid var(--color-border-hr);
    background: var(--color-bg-primary);
}

/* Normal image */
.lbl-img {
    width: 100%;
    height: 100%;
    object-fit: contain;
    display: block;
    padding: 4px;
    box-sizing: border-box;
}

/* Rotated image: rotate 90° clockwise, scale to fill container */
.lbl-img-rotated {
    position: absolute;
    top: 50%;
    left: 50%;
    /* The image zone is ~454×248px (60% of 756 wide, 248 tall).
       Swap width/height so the rotated image fits the zone. */
    width: 100%;
    height: 100%;
    transform: translate(-50%, -50%) rotate(90deg);
    object-fit: contain;
    padding: 4px;
    box-sizing: border-box;
}

/* Rotate badge — top-left corner of image area */
.lbl-rotate-badge {
    position: absolute;
    top: 4px;
    left: 4px;
    z-index: 2;
    display: flex;
    align-items: center;
    justify-content: center;
    pointer-events: none;
    color: #000;
    filter: drop-shadow(0 1px 2px rgba(255,255,255,0.7));
}
.lbl-rotate-badge .material-symbols-rounded {
    font-size: 18px;
    font-variation-settings: 'FILL' 0, 'wght' 500, 'GRAD' 0, 'opsz' 20;
}

.lbl-img-fallback {
    display: none;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    height: 100%;
    gap: 6px;
    color: var(--color-text-placeholder);
    font-size: 12px;
}
.lbl-img-fallback .material-symbols-rounded { font-size: 36px; opacity: 0.4; }

/* Info zone 40% */
.lbl-info-zone {
    flex: 0 0 40%;
    display: flex;
    flex-direction: column;
    padding: 8px 10px;
    gap: 0;
    overflow: hidden;
}

/* Dimensions */
.lbl-dim-block { display: flex; flex-direction: column; gap: 4px; }
.lbl-dim-row {
    display: flex;
    flex-direction: column;
    gap: 1px;
}
.lbl-dim-label {
    font-size: 10px;
    color: var(--color-text-placeholder);
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
}
.lbl-dim-val {
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.02em;
}
.lbl-dim-raw .lbl-dim-val {
    font-size: 11px;
    font-weight: 500;
    color: var(--color-text-placeholder);
}

.lbl-mat-divider {
    height: 1px;
    background: var(--color-border-hr);
    margin: 7px 0;
}

/* Materials */
.lbl-mat-block { display: flex; flex-direction: column; gap: 3px; }
.lbl-mat-row {
    display: flex;
    align-items: center;
    gap: 5px;
    font-size: 12px;
}
.lbl-mat-empty { opacity: 0.35; }
.lbl-mat-icon {
    width: 14px;
    text-align: center;
    font-size: 11px;
    flex-shrink: 0;
    color: var(--color-text-placeholder);
}
.lbl-mat-top  { color: #06B6D4; }
.lbl-mat-mid  { color: var(--color-active-primary); }
.lbl-mat-bot  { color: #F59E0B; }
.lbl-mat-val {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: 11px;
}
/* Core material row — larger and more prominent */
.lbl-mat-core .lbl-mat-val {
    font-size: 13.5px;
    font-weight: 700;
    letter-spacing: 0.01em;
}
.lbl-mat-bold { font-weight: 700; font-size: 13.5px; }

/* Edgeband block */
.lbl-eb-block { display: flex; flex-direction: column; gap: 2px; }
.lbl-eb-icon {
    font-size: 10px;
    font-weight: 700;
    font-style: normal;
    color: var(--color-text-placeholder);
    width: 14px;
    text-align: center;
    flex-shrink: 0;
    font-family: monospace;
    letter-spacing: 0;
}

/* ── Label preview wrapper inside modal ────── */
.lbl-modal-wrapper {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 14px;
    padding: 4px 0 8px;
}
.lbl-modal-caption {
    font-size: 0.82em;
    color: var(--color-text-placeholder);
    text-align: center;
    letter-spacing: 0.04em;
}
        `;
        document.head.appendChild(style);
    }

    // ── Public render function ─────────────────────────────────────────────────
    window.renderLabel = function(data, containerEl) {
        injectStyles();
        containerEl.innerHTML = `<div class="lbl-modal-wrapper">
            ${buildLabelHTML(data)}
        </div>`;

        // Generate QR codes after DOM is painted
        requestAnimationFrame(() => {
            const box1 = containerEl.querySelector('#lbl-qr1');
            const box2 = containerEl.querySelector('#lbl-qr2');
            if (box1) generateQR(box1.dataset.qr, box1);
            if (box2) generateQR(box2.dataset.qr, box2);

            const imgEl = containerEl.querySelector('.lbl-img');
            if (imgEl && imgEl.dataset.rawsrc && !imgEl.dataset.rawsrc.startsWith('data:')) {
                const xhr = new XMLHttpRequest();
                xhr.open('GET', imgEl.dataset.rawsrc, true);
                xhr.responseType = 'blob';
                xhr.onload = () => {
                    if ((xhr.status === 200 || xhr.status === 0) && xhr.response && xhr.response.size > 0) {
                        const url = URL.createObjectURL(xhr.response);
                        const img = new Image();
                        img.onload = () => {
                            const c = document.createElement('canvas');
                            c.width = img.width; c.height = img.height;
                            const ctx = c.getContext('2d', { willReadFrequently: true });
                            ctx.drawImage(img, 0, 0);
                            try {
                                const data = ctx.getImageData(0, 0, c.width, c.height).data;
                                let top = 0, bottom = c.height, left = 0, right = c.width;
                                const isBg = (i) => data[i] >= 250 && data[i+1] >= 250 && data[i+2] >= 250;
                                topLoop: for (let y = 0; y < c.height; y++) { for (let x = 0; x < c.width; x++) { if (!isBg((y * c.width + x) * 4)) { top = y; break topLoop; } } }
                                if (top !== c.height) {
                                    bottomLoop: for (let y = c.height - 1; y >= 0; y--) { for (let x = 0; x < c.width; x++) { if (!isBg((y * c.width + x) * 4)) { bottom = y; break bottomLoop; } } }
                                    leftLoop: for (let x = 0; x < c.width; x++) { for (let y = 0; y < c.height; y++) { if (!isBg((y * c.width + x) * 4)) { left = x; break leftLoop; } } }
                                    rightLoop: for (let x = c.width - 1; x >= 0; x--) { for (let y = 0; y < c.height; y++) { if (!isBg((y * c.width + x) * 4)) { right = x; break rightLoop; } } }
                                    const pad = 2;
                                    top = Math.max(0, top - pad); bottom = Math.min(c.height, bottom + pad);
                                    left = Math.max(0, left - pad); right = Math.min(c.width, right + pad);
                                    const cropW = right - left; const cropH = bottom - top;
                                    const cc = document.createElement('canvas');
                                    cc.width = cropW; cc.height = cropH;
                                    cc.getContext('2d').drawImage(c, left, top, cropW, cropH, 0, 0, cropW, cropH);
                                    imgEl.src = cc.toDataURL('image/jpeg', 0.9);
                                    imgEl.style.objectFit = 'contain';
                                }
                            } catch(e) {}
                            URL.revokeObjectURL(url);
                        };
                        img.onerror = () => URL.revokeObjectURL(url);
                        img.src = url;
                    }
                };
                xhr.onerror = () => {};
                xhr.send();
            }
        });
    };

    // ── PDF Label Download — pure jsPDF drawing (no html2canvas, no DOM capture) ───
    // QR: qrcodejs renders synchronously to a temp canvas → read as PNG dataURL.
    // Page size: exactly 100×50mm landscape (matches the HTML label definition).

    function qrToDataURL(text, sizePx) {
        if (!text || typeof QRCode === 'undefined') return null;
        const tmp = document.createElement('div');
        tmp.style.cssText = 'position:absolute;top:-9999px;left:0;';
        document.body.appendChild(tmp);
        try {
            new QRCode(tmp, { text, width: sizePx, height: sizePx, correctLevel: QRCode.CorrectLevel.M });
            const canvas = tmp.querySelector('canvas');
            const url = canvas ? canvas.toDataURL('image/png') : null;
            document.body.removeChild(tmp);
            return url;
        } catch (e) {
            if (document.body.contains(tmp)) document.body.removeChild(tmp);
            return null;
        }
    }

    function loadImageDataURL(src, doRotate, timeoutMs) {
        return new Promise((resolve) => {
            let resolved = false;
            const timer = setTimeout(() => { if (!resolved) { resolved = true; resolve(null); } }, timeoutMs);

            function finish(data) {
                if (!resolved) { resolved = true; clearTimeout(timer); resolve(data); }
            }

            if (src.startsWith('data:')) {
                if (!doRotate) return finish(src);
                return attemptCanvasFallback(src, null);
            }

            // Always resolve to an absolute URL to avoid fetch relative path quirks
            const absSrc = new URL(src, window.document.baseURI || window.location.href).href;

            function fetchBlobXHR(url) {
                return new Promise((res, rej) => {
                    const xhr = new XMLHttpRequest();
                    xhr.open('GET', url, true);
                    xhr.responseType = 'blob';
                    xhr.onload = () => {
                        if (xhr.status === 200 || xhr.status === 0) {
                            if (xhr.response && xhr.response.size > 0) res(xhr.response);
                            else rej(new Error('Empty response'));
                        } else rej(new Error('Status ' + xhr.status));
                    };
                    xhr.onerror = () => rej(new Error('Network error'));
                    xhr.send();
                });
            }

            async function tryLoad() {
                let blob = null;

                // 1. Fetch API (CORS)
                if (!blob) {
                    try { 
                        const resp = await fetch(absSrc, { mode: 'cors' });
                        const b = await resp.blob(); 
                        if (b.size > 0) blob = b;
                    } catch(e) {}
                }

                // 2. Fetch API (default)
                if (!blob) {
                    try { 
                        const resp = await fetch(absSrc);
                        const b = await resp.blob(); 
                        if (b.size > 0) blob = b;
                    } catch(e) {}
                }

                // 3. XHR Blob
                if (!blob) {
                    try { blob = await fetchBlobXHR(absSrc); } catch (e) {}
                }

                if (blob) {
                    if (!doRotate) {
                        const reader = new FileReader();
                        reader.onloadend = () => finish(reader.result);
                        reader.onerror = () => attemptCanvasFallback(absSrc);
                        reader.readAsDataURL(blob);
                        return;
                    } else {
                        const blobUrl = URL.createObjectURL(blob);
                        attemptCanvasFallback(blobUrl, blobUrl);
                        return;
                    }
                }

                // Fallback to Image -> Canvas
                attemptCanvasFallback(absSrc, null);
            }

            function attemptCanvasFallback(imageSrc, blobUrlToRevoke) {
                const img = new Image();
                const isFileProtocol = window.location.protocol === 'file:';
                
                // Only use crossOrigin if not file:// and not blobUrl
                if (!blobUrlToRevoke && !isFileProtocol) {
                    img.crossOrigin = 'Anonymous';
                }
                
                img.onload = () => {
                    try {
                        const c = document.createElement('canvas');
                        const ctx = c.getContext('2d');
                        if (doRotate) {
                            c.width = img.naturalHeight;
                            c.height = img.naturalWidth;
                            ctx.translate(c.width / 2, c.height / 2);
                            ctx.rotate(90 * Math.PI / 180);
                            ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
                        } else {
                            c.width = img.naturalWidth;
                            c.height = img.naturalHeight;
                            ctx.drawImage(img, 0, 0);
                        }
                        const data = c.toDataURL('image/jpeg', 0.85);
                        if (blobUrlToRevoke) URL.revokeObjectURL(blobUrlToRevoke);
                        finish(data);
                    } catch(e) {
                        console.error('Canvas tainted for image:', imageSrc, e);
                        if (blobUrlToRevoke) URL.revokeObjectURL(blobUrlToRevoke);
                        finish(null);
                    }
                };

                img.onerror = () => {
                    if (blobUrlToRevoke) URL.revokeObjectURL(blobUrlToRevoke);
                    // Retry without crossOrigin if we used it
                    if (img.crossOrigin) {
                        const img2 = new Image();
                        img2.onload = () => {
                            try {
                                const c = document.createElement('canvas');
                                const ctx = c.getContext('2d');
                                if (doRotate) {
                                    c.width = img2.naturalHeight;
                                    c.height = img2.naturalWidth;
                                    ctx.translate(c.width / 2, c.height / 2);
                                    ctx.rotate(90 * Math.PI / 180);
                                    ctx.drawImage(img2, -img2.naturalWidth / 2, -img2.naturalHeight / 2);
                                } else {
                                    c.width = img2.naturalWidth;
                                    c.height = img2.naturalHeight;
                                    ctx.drawImage(img2, 0, 0);
                                }
                                finish(c.toDataURL('image/jpeg', 0.85));
                            } catch(err) { finish(null); }
                        };
                        img2.onerror = () => finish(null);
                        img2.src = imageSrc;
                    } else {
                        finish(null);
                    }
                };
                img.src = imageSrc;
            }

            tryLoad();
        });
    }

    // ── Truncate a string so doc.getTextWidth(str) <= maxMM ──────────────────────
    function truncMM(doc, str, maxMM) {
        if (!str) return '';
        str = String(str);
        while (str.length > 1 && doc.getTextWidth(str) > maxMM) str = str.slice(0, -1);
        return str;
    }

    // ── Draw one label page (100×50mm) into an open jsPDF doc ────────────────────
    async function drawLabel(doc, data) {
        const proj = (typeof reportData !== 'undefined') ? reportData.Project : {};
        const project = proj.PRJ_NAME || '';
        const prjNr = proj.PRJ_NR || '';
        const prjPos = proj.PRJ_POSITION || '';
        const cus = proj.CUS_NAME || '';
        const desc = data.DESCRIPTION || '—';
        const fname = data.FILENAME || '—';
        const snr = data.SNR_CAB || '—';
        const list = data.SNR_CABList || '—';
        const cabDesc = data._cabDesc || desc;
        const matRef = data.PAN_MATREF || '';
        const lamTop = data.PAN_LAMTOP_MATREF || '';
        const lamBot = data.PAN_LAMBOT_MATREF || '';
        const lStr = data.PAN_LWEB || '—';
        const bStr = data.PAN_WWEB || '—';
        const thick = data.PAN_TWL || '—';
        const rl = data.PAN_STL || '';
        const rb = data.PAN_STW || '';
        const rd = data.PAN_STT || '';
        const ebF = data.PAN_EBF_MATREF || '';
        const ebB = data.PAN_EBB_MATREF || '';
        const ebL = data.PAN_EBL_MATREF || '';
        const ebR = data.PAN_EBR_MATREF || '';
        const comment = data.COMMENT || '';

        const CAB_COLORS = ['#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6',
            '#06B6D4', '#F97316', '#EC4899', '#84CC16', '#14B8A6',
            '#A855F7', '#6366F1', '#F43F5E', '#0EA5E9', '#D97706'];
        const cabColorHex = (data._cabIdx === null || data._cabIdx === undefined || data._cabIdx < 0) ? '#9CA3AF' : CAB_COLORS[data._cabIdx % CAB_COLORS.length];
        const hex2rgb = h => { h = h.replace('#', ''); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; };
        const [cabR, cabG, cabB] = hex2rgb(cabColorHex);

        const programs = Array.isArray(data.PROGRAMS) ? data.PROGRAMS : [];
        const qrProgs = programs.filter(p => p.PROG_FILENAME && p.PROG_FILENAME.trim()).slice(0, 2);

        // ── Colour palette (exact match to HTML labels) ──────────────────────────
        const PW = 100, PH = 50;
        const BG = [255, 255, 255];       
        const BG_IMG = [255, 255, 255];   
        const BORDER = [0, 0, 0];     
        const TXT = [0, 0, 0];         
        const ACCENT = [0, 0, 0];     
        const MUTED = [0, 0, 0];    

        // ── Layout Proportions ───────────────────────────────────────────────────
        const TOP_H = 17;
        const COL_INFO = 39;
        const COL_REFS = 60;
        const IMG_W = 60;
        const BOT_Y = TOP_H;

        // ── Typography Scales (HTML -> 100x50mm PDF) ─────────────────────────────
        const FONT_SM = 4;    // 11px CSS equivalent
        const FONT_MD = 5;    // 13px CSS equivalent
        const FONT_LG = 6;    // 15px CSS equivalent

        // ── Backgrounds ──────────────────────────────────────────────────────────
        doc.setFillColor(...BG);
        doc.rect(0, 0, PW, PH, 'F');
        doc.setFillColor(...BG_IMG);
        doc.rect(0, BOT_Y, IMG_W, PH - BOT_Y, 'F');

        // ── Borders ──────────────────────────────────────────────────────────────
        doc.setDrawColor(...BORDER);
        doc.setLineWidth(0.1);
        doc.line(0, TOP_H, PW, TOP_H);
        doc.line(COL_INFO, 0, COL_INFO, TOP_H);
        doc.line(COL_REFS, 0, COL_REFS, TOP_H);
        doc.line(IMG_W, BOT_Y, IMG_W, PH);
        doc.rect(0, 0, PW, PH);

        // ── Info Column (0 → 39mm) ───────────────────────────────────────────────
        const IM = 2; 
        let iy = 2.5;
        doc.setFont('helvetica', 'bold'); doc.setFontSize(FONT_SM); doc.setTextColor(...MUTED);
        doc.text(((prjNr || '') + (prjPos ? ' | ' + prjPos : '')).toUpperCase(), IM, iy);
        iy += 3.0;
        doc.setFont('helvetica', 'bold'); doc.setFontSize(FONT_MD); doc.setTextColor(...ACCENT);
        doc.text(truncMM(doc, project, COL_INFO - IM - 1), IM, iy);
        iy += 2.5;
        doc.setFont('helvetica', 'normal'); doc.setFontSize(FONT_SM); doc.setTextColor(...MUTED);
        doc.text(truncMM(doc, cus, COL_INFO - IM - 1), IM, iy);
        iy += 3.2;
        doc.setFont('helvetica', 'bold'); doc.setFontSize(FONT_LG); doc.setTextColor(...TXT);
        doc.text(truncMM(doc, desc, COL_INFO - IM - 1), IM, iy);
        iy += 2.5;
        doc.setFont('helvetica', 'normal'); doc.setFontSize(FONT_SM); doc.setTextColor(...MUTED);
        doc.text(truncMM(doc, comment || ' ', COL_INFO - IM - 1), IM, iy);

        // ── Refs Column (39 → 60mm) ──────────────────────────────────────────────
        const RL = COL_INFO + 2;
        let ry = 2.5;
        doc.setFont('helvetica', 'normal'); doc.setFontSize(FONT_SM); doc.setTextColor(...MUTED);
        doc.text(truncMM(doc, cabDesc, COL_REFS - RL - 1), RL, ry);
        ry += 3.5;
        doc.setFillColor(cabR, cabG, cabB);
        doc.rect(RL, ry - 2.0, 2.0, 2.0, 'F');
        doc.setFont('helvetica', 'bold'); doc.setFontSize(FONT_LG); doc.setTextColor(...TXT);
        doc.text(truncMM(doc, snr, COL_REFS - RL - 4), RL + 3, ry);
        ry += 3.2;
        doc.setFont('helvetica', 'normal'); doc.setFontSize(FONT_SM); doc.setTextColor(...MUTED);
        doc.text('List', RL, ry);
        doc.setFont('helvetica', 'bold'); doc.setFontSize(FONT_MD); doc.setTextColor(...TXT);
        doc.text(truncMM(doc, list, COL_REFS - RL - 6), RL + 5, ry);
        ry += 3.0;
        doc.setFont('helvetica', 'normal'); doc.setFontSize(FONT_SM); doc.setTextColor(...MUTED);
        doc.text('ID', RL, ry);
        doc.setFont('helvetica', 'bold'); doc.setFontSize(FONT_SM); doc.setTextColor(...MUTED);
        doc.text(truncMM(doc, fname, COL_REFS - RL - 5), RL + 4, ry);

        // ── QR Zone (60 → 100mm) ─────────────────────────────────────────────────
        const QZW = PW - COL_REFS;
        const QSZ = 10; 
        const qSpace = (QZW - (2 * QSZ)) / 3;
        for (let qi = 0; qi < 2; qi++) {
            const prog = qrProgs[qi];
            const qx = COL_REFS + qSpace + qi * (QSZ + qSpace);
            const qy = 2.0;
            if (prog && prog.PROG_FILENAME) {
                const qrUrl = qrToDataURL(prog.PROG_FILENAME, 104);
                if (qrUrl) {
                    doc.setFillColor(255, 255, 255);
                    doc.rect(qx, qy, QSZ, QSZ, 'F');
                    doc.addImage(qrUrl, 'PNG', qx, qy, QSZ, QSZ);
                }
                const lbl = prog.PROG_FILENAME;
                doc.setFont('helvetica', 'bold'); doc.setFontSize(FONT_SM); doc.setTextColor(...MUTED);
                doc.text(truncMM(doc, lbl, QSZ + qSpace), qx + QSZ/2, qy + QSZ + 2.5, { align: 'center' });
            } else {
                doc.setFillColor(255, 255, 255);
                doc.setDrawColor(210, 216, 226);
                doc.setLineWidth(0.1);
                doc.rect(qx, qy, QSZ, QSZ, 'FD');
                doc.setFont('helvetica', 'bold'); doc.setFontSize(FONT_LG); doc.setTextColor(...MUTED);
                doc.text('-', qx + QSZ/2, qy + QSZ/2 + 1.0, { align: 'center' });
                doc.setFont('helvetica', 'bold'); doc.setFontSize(FONT_SM); doc.setTextColor(...MUTED);
                doc.text('No program', qx + QSZ/2, qy + QSZ + 2.5, { align: 'center' });
            }
        }

        // ── Image Zone (0 → 60mm Bottom) ─────────────────────────────────────────
        const BOT_H = PH - TOP_H;
        const IP = 2;
        doc.setDrawColor(210, 216, 226); doc.setLineWidth(0.1);
        const IB_X = IP, IB_Y = BOT_Y + IP, IB_W = IMG_W - 2*IP, IB_H = BOT_H - 2*IP;
        
        let imgSrc = `../IMG/Labels/${fname}_Label.jpg`;
        if (typeof userSelectedImages !== 'undefined' && userSelectedImages[`${fname}_Label.jpg`]) {
            imgSrc = userSelectedImages[`${fname}_Label.jpg`];
        } else if (data.LABEL_IMG_BASE64) {
            imgSrc = data.LABEL_IMG_BASE64.startsWith('data:') 
                ? data.LABEL_IMG_BASE64 
                : 'data:image/jpeg;base64,' + data.LABEL_IMG_BASE64;
        }

        const lNum = parseFloat(data.PAN_LWEB) || 0;
        const bNum = parseFloat(data.PAN_WWEB) || 0;
        const doRotate = bNum > lNum && lNum > 0;
        const imgData = await loadImageDataURL(imgSrc, doRotate, 2500);
        if (imgData) {
            const dim = await new Promise(res => {
                const img = new Image();
                img.onload = () => {
                    const c = document.createElement('canvas');
                    c.width = img.width; c.height = img.height;
                    const ctx = c.getContext('2d', { willReadFrequently: true });
                    ctx.drawImage(img, 0, 0);
                    try {
                        const data = ctx.getImageData(0, 0, c.width, c.height).data;
                        let top = 0, bottom = c.height, left = 0, right = c.width;
                        const isBg = (i) => data[i] >= 250 && data[i+1] >= 250 && data[i+2] >= 250;
                        
                        topLoop: for (let y = 0; y < c.height; y++) {
                            for (let x = 0; x < c.width; x++) {
                                if (!isBg((y * c.width + x) * 4)) { top = y; break topLoop; }
                            }
                        }
                        if (top === c.height) return res({w: img.width, h: img.height, url: img.src});
                        
                        bottomLoop: for (let y = c.height - 1; y >= 0; y--) {
                            for (let x = 0; x < c.width; x++) {
                                if (!isBg((y * c.width + x) * 4)) { bottom = y; break bottomLoop; }
                            }
                        }
                        leftLoop: for (let x = 0; x < c.width; x++) {
                            for (let y = 0; y < c.height; y++) {
                                if (!isBg((y * c.width + x) * 4)) { left = x; break leftLoop; }
                            }
                        }
                        rightLoop: for (let x = c.width - 1; x >= 0; x--) {
                            for (let y = 0; y < c.height; y++) {
                                if (!isBg((y * c.width + x) * 4)) { right = x; break rightLoop; }
                            }
                        }
                        
                        const pad = 2;
                        top = Math.max(0, top - pad);
                        bottom = Math.min(c.height, bottom + pad);
                        left = Math.max(0, left - pad);
                        right = Math.min(c.width, right + pad);
                        
                        const cropW = right - left;
                        const cropH = bottom - top;
                        const cc = document.createElement('canvas');
                        cc.width = cropW; cc.height = cropH;
                        cc.getContext('2d').drawImage(c, left, top, cropW, cropH, 0, 0, cropW, cropH);
                        
                        res({ w: cropW, h: cropH, url: cc.toDataURL('image/jpeg', 0.9) });
                    } catch(e) { res({ w: img.width, h: img.height, url: img.src }); }
                };
                img.onerror = () => res({w: 1, h: 1, url: imgData});
                img.src = imgData;
            });
            const imgAspect = dim.w / dim.h;
            const boxAspect = IB_W / IB_H;
            let drawW = IB_W, drawH = IB_H;
            let drawX = IB_X, drawY = IB_Y;
            
            if (imgAspect > boxAspect) {
                drawH = drawW / imgAspect;
                drawY += (IB_H - drawH) / 2;
            } else {
                drawW = drawH * imgAspect;
                drawX += (IB_W - drawW) / 2;
            }
            doc.addImage(dim.url, 'JPEG', drawX, drawY, drawW, drawH, undefined, 'FAST');
            
            if (doRotate) {
                if (!cachedRotateIconPNG) cachedRotateIconPNG = await getRotateIconPNG();
                if (cachedRotateIconPNG) {
                    doc.setFillColor(255, 255, 255);
                    doc.rect(IB_X + 0.5, IB_Y + 0.5, 4.5, 4.5, 'F');
                    doc.addImage(cachedRotateIconPNG, 'PNG', IB_X + 1, IB_Y + 1, 3.5, 3.5, undefined, 'FAST');
                }
            }
        } else {
            const cx = IMG_W / 2;
            doc.setFont('helvetica', 'bold'); doc.setFontSize(FONT_MD); doc.setTextColor(...TXT);
            doc.text(truncMM(doc, fname, IMG_W - 4), cx, BOT_Y + 7, { align: 'center' });
            doc.setFont('helvetica', 'bold'); doc.setFontSize(FONT_LG); doc.setTextColor(...TXT);
            doc.text(truncMM(doc, `${lStr} x ${bStr}`, IMG_W - 4), cx, BOT_Y + 16, { align: 'center' });
            doc.setFont('helvetica', 'normal'); doc.setFontSize(FONT_SM); doc.setTextColor(...MUTED);
            doc.text('mm', cx, BOT_Y + 19.5, { align: 'center' });
            if (matRef) {
                doc.setFont('helvetica', 'normal'); doc.setFontSize(FONT_MD);
                doc.setTextColor(ACCENT[0], ACCENT[1], ACCENT[2]);
                doc.text(truncMM(doc, matRef, IMG_W - 4), cx, BOT_Y + 25, { align: 'center' });
            }
        }

        // ── Info Zone (60 → 100mm Bottom) ────────────────────────────────────────
        const IX = IMG_W + 2;
        const IW = PW - IMG_W - 4;
        let vy = BOT_Y + 2.5;

        doc.setFont('helvetica', 'bold'); doc.setFontSize(FONT_SM); doc.setTextColor(...MUTED);
        doc.text('L x B x D', IX, vy);
        vy += 2.5;
        doc.setFont('helvetica', 'bold'); doc.setFontSize(FONT_LG); doc.setTextColor(...TXT);
        doc.text(truncMM(doc, `${lStr} x ${bStr} x ${thick}`, IW), IX, vy);
        vy += 2.5;
        doc.setFont('helvetica', 'normal'); doc.setFontSize(FONT_SM); doc.setTextColor(...MUTED);
        doc.text('RL x RB x RD', IX, vy);
        vy += 2.0;
        doc.setFont('helvetica', 'normal'); doc.setFontSize(FONT_SM); doc.setTextColor(...MUTED);
        doc.text(truncMM(doc, `${rl} x ${rb} x ${rd}`, IW), IX, vy);
        vy += 1.5;
        
        doc.setDrawColor(...BORDER); doc.setLineWidth(0.1);
        doc.line(IX, vy, PW - 2, vy);
        vy += 2.5;

        const valColor = v => v ? TXT : MUTED;

        // Materials
        doc.setDrawColor(...BORDER); doc.setLineWidth(0.1);
        doc.line(IX, vy - 1.0, IX + 2, vy - 1.0);
        doc.line(IX + 1, vy - 1.0, IX + 1, vy + 0.5);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(FONT_MD); doc.setTextColor(...valColor(lamTop));
        doc.text(truncMM(doc, lamTop || '—', IW - 4), IX + 4, vy);
        vy += 2.8;
        
        doc.setFillColor(...ACCENT);
        doc.rect(IX + 0.3, vy - 1.2, 1.2, 1.2, 'F');
        doc.setFont('helvetica', 'bold'); doc.setFontSize(FONT_MD); doc.setTextColor(...valColor(matRef));
        doc.text(truncMM(doc, matRef || '—', IW - 4), IX + 4, vy);
        vy += 2.8;
        
        doc.setDrawColor(...BORDER); doc.setLineWidth(0.1);
        doc.line(IX, vy + 0.5, IX + 2, vy + 0.5);
        doc.line(IX + 1, vy + 0.5, IX + 1, vy - 1.0);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(FONT_MD); doc.setTextColor(...valColor(lamBot));
        doc.text(truncMM(doc, lamBot || '—', IW - 4), IX + 4, vy);
        vy += 1.5;

        doc.setDrawColor(...BORDER); doc.setLineWidth(0.1);
        doc.line(IX, vy, PW - 2, vy);
        vy += 2.5;

        // Edges
        doc.setFontSize(FONT_MD);
        const edges = [['F', ebF], ['B', ebB], ['L', ebL], ['R', ebR]];
        for (const [lbl, val] of edges) {
            doc.setFont('helvetica', 'bold'); doc.setTextColor(...MUTED); 
            doc.text(lbl, IX, vy);
            doc.setFont('helvetica', 'normal'); doc.setTextColor(...valColor(val));
            doc.text(truncMM(doc, val || '—', IW - 4), IX + 4, vy);
            vy += 2.2;
        }

        // Outer border
        doc.setDrawColor(...BORDER); doc.setLineWidth(0.1);
        doc.rect(0, 0, PW, PH);
    }

    function getLabelsFolderHint() {
        try {
            const htmlDir = window.location.href.replace(/\/[^/]+$/, '');
            const srcDir  = htmlDir.replace(/\/[^/]+$/, '');
            return decodeURIComponent(srcDir)
                .replace(/^file:\/\/\//i, '')
                .replace(/\//g, '\\') + '\\IMG\\Labels';
        } catch (e) { return '_SOURCE\\IMG\\Labels'; }
    }

    function showLabelsFolderDialog(path) {
        return new Promise((resolve) => {
            // ── i18n helper — falls back if AVL_LANG not yet loaded ──
            const T = (key, fb) => (window.AVL_LANG ? window.AVL_LANG.t(key) : fb);

            // ── Backdrop ──
            const backdrop = document.createElement('div');
            backdrop.style.cssText = [
                'position:fixed','top:0','left:0','width:100%','height:100%',
                'background:rgba(0,0,0,0.55)','backdrop-filter:blur(3px)',
                'display:flex','align-items:center','justify-content:center',
                'z-index:' + (window.AVL_OFFLINE_MODE ? '10005' : '9998')
            ].join(';');

            // ── Dialog box ──
            const box = document.createElement('div');
            box.style.cssText = [
                'background:var(--color-bg-sidebar,#1e2130)',
                'color:var(--color-text-primary,#e2e8f0)',
                'border:1px solid var(--color-border-hr,#2d3452)',
                'border-radius:6px',
                'padding:24px 24px 20px',
                'width:480px','max-width:94vw',
                'box-shadow:0 12px 40px rgba(0,0,0,0.45)',
                'font-family:inherit','font-size:13px'
            ].join(';');

            // ── Icon + heading + close button ──
            const heading = document.createElement('div');
            heading.style.cssText = 'display:flex;align-items:center;gap:10px;margin-bottom:14px';
            heading.innerHTML = `
                <span class="material-symbols-rounded" style="font-size:22px;color:var(--color-active-primary,#3B82F6)">folder_open</span>
                <strong style="font-size:14px;flex:1">${T('label.dialog.title', 'Include Label Images?')}</strong>`;

            const closeBtn = document.createElement('button');
            closeBtn.style.cssText = [
                'flex-shrink:0','display:flex','align-items:center','justify-content:center',
                'background:transparent','border:none',
                'color:var(--color-text-placeholder,#94a3b8)',
                'border-radius:4px','padding:2px','cursor:pointer',
                'transition:color 0.15s,background 0.15s'
            ].join(';');
            closeBtn.innerHTML = '<span class="material-symbols-rounded" style="font-size:20px">close</span>';
            closeBtn.title = T('modal.close', 'Close');
            closeBtn.onmouseover = () => {
                closeBtn.style.color = 'var(--color-text-primary,#e2e8f0)';
                closeBtn.style.background = 'var(--color-bg-secondary,#252a3f)';
            };
            closeBtn.onmouseout = () => {
                closeBtn.style.color = '';
                closeBtn.style.background = '';
            };
            closeBtn.onclick = () => { document.body.removeChild(backdrop); resolve(null); };
            heading.appendChild(closeBtn);

            // ── Body text ──
            const body = document.createElement('p');
            body.style.cssText = 'margin:0 0 12px;color:var(--color-text-placeholder,#94a3b8);line-height:1.55';
            body.textContent = T('label.dialog.body', 'To embed part images in the PDF, select the Labels folder in the next dialog. Copy the path below and paste it into the dialog address bar.');

            // ── Path row ──
            const pathRow = document.createElement('div');
            pathRow.style.cssText = [
                'display:flex','align-items:center','gap:8px',
                'background:var(--color-bg-primary,#151826)',
                'border:1px solid var(--color-bg-secondary,#252a3f)',
                'border-radius:4px','padding:9px 12px','margin-bottom:20px'
            ].join(';');

            const pathText = document.createElement('span');
            pathText.style.cssText = 'flex:1;font-family:monospace;font-size:11.5px;word-break:break-all;user-select:all;color:var(--color-text-primary,#e2e8f0)';
            pathText.textContent = path;

            const lblCopy   = T('label.dialog.copy',   'Copy');
            const lblCopied = T('label.dialog.copied', 'Copied!');
            const iconCopy  = '<span class="material-symbols-rounded" style="font-size:16px">content_copy</span>';
            const iconCheck = '<span class="material-symbols-rounded" style="font-size:16px">check</span>';

            const copyBtn = document.createElement('button');
            copyBtn.style.cssText = [
                'flex-shrink:0','display:flex','align-items:center','gap:4px',
                'background:var(--color-bg-secondary,#252a3f)',
                'border:1px solid var(--color-border-hr,#2d3452)',
                'color:var(--color-text-primary,#e2e8f0)',
                'border-radius:4px','padding:5px 10px',
                'cursor:pointer','font-size:12px','font-family:inherit',
                'transition:background 0.15s,color 0.15s'
            ].join(';');
            copyBtn.innerHTML = `${iconCopy} ${lblCopy}`;
            copyBtn.title = lblCopy;
            function flashCopied() {
                copyBtn.innerHTML = `${iconCheck} ${lblCopied}`;
                copyBtn.style.color = 'var(--color-active-primary,#3B82F6)';
                setTimeout(() => {
                    copyBtn.innerHTML = `${iconCopy} ${lblCopy}`;
                    copyBtn.style.color = '';
                }, 2000);
            }

            copyBtn.onclick = () => {
                navigator.clipboard.writeText(path).then(flashCopied).catch(() => {
                    // Fallback for file:// where clipboard may be blocked
                    try { const ta = document.createElement('textarea'); ta.value = path; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta); } catch(e){}
                    flashCopied();
                });
            };

            pathRow.appendChild(pathText);
            pathRow.appendChild(copyBtn);

            // ── Action buttons ──
            const footer = document.createElement('div');
            footer.style.cssText = 'display:flex;justify-content:flex-end;gap:10px';

            const cancelBtn = document.createElement('button');
            cancelBtn.style.cssText = [
                'padding:8px 18px',
                'background:var(--color-bg-secondary,#252a3f)',
                'border:1px solid var(--color-border-hr,#2d3452)',
                'color:var(--color-text-primary,#e2e8f0)',
                'border-radius:4px','cursor:pointer','font-family:inherit','font-size:13px'
            ].join(';');
            cancelBtn.textContent = T('label.dialog.skip', 'Skip Images');
            cancelBtn.onclick = () => { document.body.removeChild(backdrop); resolve(false); };

            const okBtn = document.createElement('button');
            okBtn.style.cssText = [
                'padding:8px 18px',
                'background:var(--color-active-primary,#3B82F6)',
                'border:none','color:#fff',
                'border-radius:4px','cursor:pointer','font-family:inherit','font-size:13px',
                'display:flex','align-items:center','gap:6px'
            ].join(';');
            okBtn.innerHTML = `<span class="material-symbols-rounded" style="font-size:16px">folder_open</span> ${T('label.dialog.select', 'Select Folder')}`;
            okBtn.onclick = () => { document.body.removeChild(backdrop); resolve(true); };

            footer.appendChild(cancelBtn);
            footer.appendChild(okBtn);

            box.appendChild(heading);
            box.appendChild(body);
            box.appendChild(pathRow);
            box.appendChild(footer);
            backdrop.appendChild(box);
            document.body.appendChild(backdrop);
        });
    }

    // Global selected images cache
    let userSelectedImages = {};
    let cachedRotateIconPNG = null;

    function getRotateIconPNG() {
        return new Promise(resolve => {
            const c = document.createElement('canvas');
            c.width = 64; c.height = 64;
            const ctx = c.getContext('2d');
            ctx.font = '48px "Material Symbols Rounded"';
            ctx.fillStyle = '#000000';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('rotate_right', 32, 32);
            resolve(c.toDataURL('image/png'));
        });
    }

    function promptForImages(isMultiple) {
        return new Promise((resolve) => {
            const input = document.createElement('input');
            input.type = 'file';
            if (isMultiple) {
                input.webkitdirectory = true;
                input.directory = true;
                input.multiple = true;
            } else {
                input.accept = 'image/*';
            }
            let resolved = false;
            
            input.onchange = (e) => {
                if (resolved) return; 
                resolved = true;
                const files = e.target.files;
                userSelectedImages = {}; // Clear previous
                if (files) {
                    for (let i = 0; i < files.length; i++) {
                        userSelectedImages[files[i].name] = URL.createObjectURL(files[i]);
                    }
                }
                resolve(true);
            };
            
            input.oncancel = () => {
                if (!resolved) { resolved = true; resolve(false); }
            };
            
            input.click();
        });
    }

    // ── Main print entry point ────────────────────────────────────────────────────
    async function printLabels(partsArray, downloadFilename) {
        if (!partsArray || !partsArray.length) { alert('No labels to print.'); return; }

        const jspdfLib = window.jspdf || (typeof jspdf !== 'undefined' ? jspdf : null);
        if (!jspdfLib) { alert('jsPDF not loaded — check internet connection.'); return; }
        const { jsPDF } = jspdfLib;

        // Custom folder dialog with copy-to-clipboard button
        // null  = user dismissed/closed → abort entirely
        // true  = user clicked "Select Folder" → pick folder then generate
        // false = user clicked "Skip Images"   → generate without images
        const userWantsImages = await showLabelsFolderDialog(getLabelsFolderHint());
        if (userWantsImages === null) return;   // ← close/X clicked — abort
        if (userWantsImages) {
            const folderPicked = await promptForImages(true);
            if (!folderPicked) return;   // ← native folder picker cancelled — abort
        } else {
            userSelectedImages = {};
        }

        const overlay = document.getElementById('print-overlay');
        const overlayMsg = document.getElementById('print-overlay-msg');
        if (overlay) overlay.style.display = 'flex';

        const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: [100, 50] });

        for (let i = 0; i < partsArray.length; i++) {
            if (overlayMsg) overlayMsg.textContent = `Generating PDF… ${i + 1} / ${partsArray.length}`;
            if (i > 0) doc.addPage([100, 50], 'landscape');
            await drawLabel(doc, partsArray[i]);
        }

        if (overlay) overlay.style.display = 'none';

        const safeName = (downloadFilename || 'Labels').replace(/[/\\?%*:|"<>]/g, '_');
        doc.save(`${safeName}.pdf`);
    }

    window.generatePDFLabels = printLabels;

})();
