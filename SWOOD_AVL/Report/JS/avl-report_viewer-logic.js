/* avl-report_viewer-logic.js - Multi-instance Three.js CAD Viewer (SolidWorks controls, Isolate, Fallbacks) */

class SolidWorksControls {
    constructor(cam, domElement, viewer) {
        this.camera = cam;
        this.domElement = domElement;
        this.viewer = viewer;
        this.target = new THREE.Vector3(0, 0, 0);
        this.worldUp = new THREE.Vector3(0, 1, 0);
        this.mode = 'free'; // 'free' (default 360°) | 'turntable'
        this.dampingFactor = 0.22;
        this.rotateSpeed = 0.0065;
        this.minDistance = 0.08;
        this.maxDistance = 50;
        this.pivotMarker = null;

        this._rotDeltaX = 0;
        this._rotDeltaY = 0;
        this._panOffset = new THREE.Vector3();
        this._zoomAccum = 0;
        this._zoomAnchor = new THREE.Vector3();
        this._hasZoomAnchor = false;
        this._activePivot = new THREE.Vector3();
        this._hasActivePivot = false;

        this._dragMode = null;
        this._activePointerId = null;
        this._lastX = 0;
        this._lastY = 0;
        this._lastMidDownTime = 0;
        this._lastMidDownX = 0;
        this._lastMidDownY = 0;
        this._anim = null;

        this._bindEvents();
    }

    _bindEvents() {
        const el = this.domElement;
        el.addEventListener('contextmenu', (e) => e.preventDefault());

        el.addEventListener('pointerdown', (e) => {
            if (e.button === 1) {
                e.preventDefault();
                this.cancelAnimation();

                const now = performance.now();
                const distPx = Math.hypot(e.clientX - this._lastMidDownX, e.clientY - this._lastMidDownY);
                if (now - this._lastMidDownTime < 350 && distPx < 6) {
                    this._lastMidDownTime = 0;
                    if (this.viewer) this.viewer.fitViewer();
                    return;
                }
                this._lastMidDownTime = now;
                this._lastMidDownX = e.clientX;
                this._lastMidDownY = e.clientY;

                if (e.ctrlKey) {
                    this._dragMode = 'pan';
                } else {
                    this._dragMode = 'rotate';
                    const hit = this._raycastModel(e.clientX, e.clientY);
                    this._activePivot.copy(hit || this.target);
                    this._hasActivePivot = true;
                    if (hit) this._updatePivotMarker(true, hit);
                }

                this._activePointerId = e.pointerId;
                this._lastX = e.clientX;
                this._lastY = e.clientY;
                try { el.setPointerCapture(e.pointerId); } catch (_) {}
            } else if (e.button === 2) {
                e.preventDefault();
                this.cancelAnimation();
                this._dragMode = 'pan';
                this._activePointerId = e.pointerId;
                this._lastX = e.clientX;
                this._lastY = e.clientY;
                try { el.setPointerCapture(e.pointerId); } catch (_) {}
            }
        });

        el.addEventListener('pointermove', (e) => {
            if (!this._dragMode) return;
            const dx = e.clientX - this._lastX;
            const dy = e.clientY - this._lastY;
            this._lastX = e.clientX;
            this._lastY = e.clientY;

            if (this._dragMode === 'rotate') {
                this._rotDeltaX += dx * this.rotateSpeed;
                this._rotDeltaY += dy * this.rotateSpeed;
                if (this.viewer) this.viewer.requestRender();
            } else if (this._dragMode === 'pan') {
                const rect = el.getBoundingClientRect();
                const h = rect.height || 1;
                const dist = Math.max(this.camera.position.distanceTo(this.target), 0.01);
                const fovRad = THREE.MathUtils.degToRad(this.camera.fov);
                const worldPerPx = (2 * dist * Math.tan(fovRad / 2)) / h;

                const camRight = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 0).normalize();
                const camUp = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 1).normalize();

                this._panOffset.addScaledVector(camRight, -dx * worldPerPx);
                this._panOffset.addScaledVector(camUp, dy * worldPerPx);
                if (this.viewer) this.viewer.requestRender();
            }
        });

        const endDrag = () => {
            if (!this._dragMode) return;
            try {
                if (this._activePointerId !== null) el.releasePointerCapture(this._activePointerId);
            } catch (_) {}
            this._dragMode = null;
            this._activePointerId = null;
            this._updatePivotMarker(false);
        };
        el.addEventListener('pointerup', endDrag);
        el.addEventListener('pointercancel', endDrag);

        el.addEventListener('wheel', (e) => {
            e.preventDefault();
            this.cancelAnimation();

            let dy = e.deltaY;
            if (e.deltaMode === 1) dy *= 32;
            else if (e.deltaMode === 2) dy *= 300;
            dy = THREE.MathUtils.clamp(dy, -250, 250);

            // SolidWorks direction: scroll up (dy < 0) zooms OUT, scroll down (dy > 0) zooms IN
            this._zoomAccum += (-dy * 0.0014);
            this._zoomAnchor.copy(this._getZoomAnchor(e.clientX, e.clientY));
            this._hasZoomAnchor = true;
            if (this.viewer) this.viewer.requestRender();
        }, { passive: false });
    }

    _updatePivotMarker(visible, pos) {
        if (!this.pivotMarker) return;
        this.pivotMarker.visible = !!visible;
        if (visible && pos) {
            this.pivotMarker.position.copy(pos);
            const dist = this.camera.position.distanceTo(pos) || 1;
            const s = Math.max(dist * 0.009, 0.002);
            this.pivotMarker.scale.set(s, s, s);
        }
        if (this.viewer) this.viewer.requestRender();
    }

    _raycastModel(clientX, clientY) {
        const v = this.viewer;
        if (!v || !v.model || !v.raycaster || !v.mouse) return null;
        const rect = this.domElement.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return null;
        v.mouse.x = ((clientX - rect.left) / rect.width) * 2 - 1;
        v.mouse.y = -((clientY - rect.top) / rect.height) * 2 + 1;
        v.raycaster.setFromCamera(v.mouse, this.camera);
        const hits = v.raycaster.intersectObject(v.model, true).filter(i =>
            i.object && i.object.isMesh && i.object.type !== 'LineSegments' &&
            i.object.visible !== false && i.object.name !== '__avl_pivot_marker'
        );
        return hits.length > 0 ? hits[0].point.clone() : null;
    }

    _getZoomAnchor(clientX, clientY) {
        const hit = this._raycastModel(clientX, clientY);
        if (hit) return hit;

        const v = this.viewer;
        if (!v || !v.raycaster || !v.mouse) return this.target.clone();
        const rect = this.domElement.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return this.target.clone();

        v.mouse.x = ((clientX - rect.left) / rect.width) * 2 - 1;
        v.mouse.y = -((clientY - rect.top) / rect.height) * 2 + 1;
        v.raycaster.setFromCamera(v.mouse, this.camera);

        const viewDir = new THREE.Vector3().subVectors(this.camera.position, this.target).normalize();
        const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(viewDir, this.target);
        const planeHit = new THREE.Vector3();
        if (v.raycaster.ray.intersectPlane(plane, planeHit)) {
            return planeHit;
        }
        return this.target.clone();
    }

    cancelAnimation() {
        this._anim = null;
    }

    animateTo(endPos, endTarget, endUp, duration = 260) {
        this._rotDeltaX = 0;
        this._rotDeltaY = 0;
        this._panOffset.set(0, 0, 0);
        this._zoomAccum = 0;
        this._anim = {
            startTime: performance.now(),
            duration: Math.max(duration, 1),
            startPos: this.camera.position.clone(),
            endPos: endPos.clone(),
            startTarget: this.target.clone(),
            endTarget: endTarget.clone(),
            startUp: this.camera.up.clone().normalize(),
            endUp: (endUp ? endUp.clone() : this.worldUp.clone()).normalize()
        };
        if (this.viewer) this.viewer.requestRender();
    }

    setMode(newMode) {
        if (newMode === this.mode) return;
        this.mode = newMode === 'free' ? 'free' : 'turntable';
        if (this.mode === 'turntable') {
            const offset = this.camera.position.clone().sub(this.target);
            const dist = offset.length() || 1;
            const dir = offset.clone().normalize();
            const dot = THREE.MathUtils.clamp(dir.dot(this.worldUp), -1, 1);
            if (Math.abs(dot) > 0.999) {
                dir.addScaledVector(new THREE.Vector3(0, 0, 1), 0.03).normalize();
            }
            const endPos = this.target.clone().addScaledVector(dir, dist);
            this.animateTo(endPos, this.target.clone(), this.worldUp.clone(), 240);
        } else if (this.viewer) {
            this.viewer.requestRender();
        }
    }

    update(dt = 1 / 60) {
        let changed = false;

        if (this._anim) {
            const t = Math.min((performance.now() - this._anim.startTime) / this._anim.duration, 1);
            const ease = 1 - Math.pow(1 - t, 3);
            this.camera.position.lerpVectors(this._anim.startPos, this._anim.endPos, ease);
            this.target.lerpVectors(this._anim.startTarget, this._anim.endTarget, ease);
            this.camera.up.lerpVectors(this._anim.startUp, this._anim.endUp, ease).normalize();
            this.camera.lookAt(this.target);
            this.camera.updateMatrixWorld();
            if (t >= 1) {
                this._anim = null;
            }
            return true;
        }

        const alpha = 1 - Math.pow(1 - this.dampingFactor, Math.max(dt, 0.001) * 60);

        // 1. Damped Rotation around active pivot
        if (Math.abs(this._rotDeltaX) > 1e-5 || Math.abs(this._rotDeltaY) > 1e-5) {
            const rx = this._rotDeltaX * alpha;
            const ry = this._rotDeltaY * alpha;
            this._rotDeltaX -= rx;
            this._rotDeltaY -= ry;

            const pivot = this._hasActivePivot ? this._activePivot : this.target;
            const camRight = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 0).normalize();
            const camUp = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 1).normalize();

            if (this.mode === 'turntable') {
                const viewDir = new THREE.Vector3().subVectors(this.camera.position, this.target).normalize();
                const currentPhi = Math.acos(THREE.MathUtils.clamp(viewDir.dot(this.worldUp), -1, 1));
                const desiredPhi = THREE.MathUtils.clamp(currentPhi - ry, 0.015, Math.PI - 0.015);
                const clampedPitch = desiredPhi - currentPhi;

                const qYaw = new THREE.Quaternion().setFromAxisAngle(this.worldUp, -rx);
                const qPitch = new THREE.Quaternion().setFromAxisAngle(camRight, clampedPitch);
                const qTotal = qYaw.multiply(qPitch);

                this.camera.position.sub(pivot).applyQuaternion(qTotal).add(pivot);
                this.target.sub(pivot).applyQuaternion(qTotal).add(pivot);
                this.camera.up.copy(this.worldUp);
            } else {
                const qYaw = new THREE.Quaternion().setFromAxisAngle(camUp, -rx);
                const qPitch = new THREE.Quaternion().setFromAxisAngle(camRight, -ry);
                const qTotal = qYaw.multiply(qPitch);

                this.camera.position.sub(pivot).applyQuaternion(qTotal).add(pivot);
                this.target.sub(pivot).applyQuaternion(qTotal).add(pivot);
                this.camera.up.applyQuaternion(qTotal).normalize();
            }
            changed = true;
        } else {
            this._rotDeltaX = 0;
            this._rotDeltaY = 0;
        }

        // 2. Damped Pan
        if (this._panOffset.lengthSq() > 1e-10) {
            const stepPan = this._panOffset.clone().multiplyScalar(alpha);
            this._panOffset.sub(stepPan);
            this.camera.position.add(stepPan);
            this.target.add(stepPan);
            changed = true;
        } else {
            this._panOffset.set(0, 0, 0);
        }

        // 3. Damped Zoom to Cursor
        if (Math.abs(this._zoomAccum) > 1e-5) {
            const zoomStep = this._zoomAccum * alpha;
            this._zoomAccum -= zoomStep;

            const anchor = this._hasZoomAnchor ? this._zoomAnchor : this.target;
            const dist = this.camera.position.distanceTo(this.target);
            const scale = Math.exp(zoomStep);
            const desiredDist = THREE.MathUtils.clamp(dist * scale, this.minDistance, this.maxDistance);
            const effectiveScale = dist > 1e-5 ? (desiredDist / dist) : 1;

            const offsetPos = this.camera.position.clone().sub(anchor).multiplyScalar(effectiveScale);
            const offsetTarget = this.target.clone().sub(anchor).multiplyScalar(effectiveScale);
            this.camera.position.copy(anchor).add(offsetPos);
            this.target.copy(anchor).add(offsetTarget);
            changed = true;
        } else {
            this._zoomAccum = 0;
        }

        if (changed) {
            this.camera.lookAt(this.target);
            this.camera.updateMatrixWorld();
        }

        return changed;
    }
}

class AVL3DViewer {
    constructor(scopeRoot, options = {}) {
        this.scopeRoot = scopeRoot || document;
        this.key = options.key || 'default';
        this.onComponentSelected = null;

        this.scene = null;
        this.camera = null;
        this.renderer = null;
        this.controls = null;
        this.model = null;
        this.raycaster = null;
        this.mouse = null;

        this.selectedMeshesArray = [];
        this.currentSelectedRoots = [];
        this.allComponents = [];
        this.isZUp = false; // glTF 2.0 / SWOOD_GLTF_OrientationRoot uses Y-Up (+Y = top)
        this.clipPlanes = [];
        this.currentLoadToken = 0;
        this.needsRender = true;
        this.modelBounds = null;
        this.isIsolated = false;
        this.pendingIsolateExitTimer = null;
        this.lastTransparencyState = { isTransparent: null, ignoredKey: null };

        this._toolbar = null;
        this._isolateBtn = null;
        this._rotBtn = null;

        this.init();
    }

    getEl(id) {
        if (this.scopeRoot && this.scopeRoot !== document) {
            return this.scopeRoot.querySelector('#' + id);
        }
        return document.getElementById(id);
    }

    getInfoContainer() {
        if (this.scopeRoot && this.scopeRoot !== document) {
            return this.scopeRoot.querySelector('.viewer-info-container');
        }
        return document.querySelector('.viewer-info-container');
    }

    getWrapper() {
        const c = this.getEl('canvas-container');
        return c ? c.closest('.detail-viewer-wrapper') : null;
    }

    requestRender() {
        this.needsRender = true;
    }

    clearPendingIsolateExit() {
        if (this.pendingIsolateExitTimer !== null) {
            clearTimeout(this.pendingIsolateExitTimer);
            this.pendingIsolateExitTimer = null;
        }
    }

    setOnComponentSelected(cb) {
        this.onComponentSelected = typeof cb === 'function' ? cb : null;
    }

    resize() {
        const c = this.getEl('canvas-container');
        if (!c || !this.camera || !this.renderer) return;
        const w = c.clientWidth;
        const h = c.clientHeight;
        if (w <= 0 || h <= 0) return;
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(w, h);
        this.requestRender();
    }

    async init() {
        if (typeof THREE === 'undefined') {
            console.warn('Three.js is not loaded; 3D viewer disabled.');
            return;
        }

        const container = this.getEl('canvas-container');
        if (!container) return;

        const loadingOverlay = this.getEl('loading-overlay');
        const loadingError = this.getEl('loading-error');

        this.raycaster = new THREE.Raycaster();
        this.mouse = new THREE.Vector2();
        this.modelBounds = { center: new THREE.Vector3(0, 0, 0), radius: 1, size: new THREE.Vector3(1, 1, 1) };

        // 1. Scene setup
        this.scene = new THREE.Scene();

        // 2. Camera setup (avoid 0x0 / NaN aspect when detail view starts hidden)
        const initW = container.clientWidth || 1;
        const initH = container.clientHeight || 1;
        this.camera = new THREE.PerspectiveCamera(45, initW / initH, 0.1, 5000);
        this.camera.position.set(2, 1.8, 2);
        this.camera.up.set(0, 1, 0);

        // 3. Renderer setup
        this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        this.renderer.setSize(initW, initH);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        this.renderer.outputEncoding = THREE.sRGBEncoding;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.2;
        this.renderer.localClippingEnabled = true;
        container.appendChild(this.renderer.domElement);

        // Setup Clipping Planes (X, Y, Z) pointing inward
        this.clipPlanes = [
            new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0),
            new THREE.Plane(new THREE.Vector3(0, -1, 0), 0),
            new THREE.Plane(new THREE.Vector3(0, 0, -1), 0)
        ];

        // 4. SolidWorks CAD Controls setup
        const getHighlightHexInt = () => {
            if (window.AVL_BRAND && typeof window.AVL_BRAND.getColorHexInt === 'function') {
                return window.AVL_BRAND.getColorHexInt('--color-active-primary', 0x0099d9);
            }
            try {
                const raw = getComputedStyle(document.documentElement).getPropertyValue('--color-active-primary').trim();
                if (/^#([0-9a-fA-F]{6})$/.test(raw)) return parseInt(raw.slice(1), 16);
                if (/^#([0-9a-fA-F]{3})$/.test(raw)) {
                    const h = raw.slice(1);
                    return parseInt(h[0] + h[0] + h[1] + h[1] + h[2] + h[2], 16);
                }
            } catch (e) { /* ignore */ }
            return 0x0099d9;
        };
        this.highlightHexInt = getHighlightHexInt();
        this.controls = new SolidWorksControls(this.camera, this.renderer.domElement, this);
        const pivotGeo = new THREE.SphereGeometry(1, 16, 16);
        const pivotMat = new THREE.MeshBasicMaterial({
            color: this.highlightHexInt,
            transparent: true,
            opacity: 0.85,
            depthTest: false
        });
        const pivotMarker = new THREE.Mesh(pivotGeo, pivotMat);
        pivotMarker.name = '__avl_pivot_marker';
        pivotMarker.renderOrder = 999;
        pivotMarker.visible = false;
        this.scene.add(pivotMarker);
        this.controls.pivotMarker = pivotMarker;

        // 5. Lighting
        const ambientLight = new THREE.AmbientLight(0xffffff, 0.65);
        this.scene.add(ambientLight);

        const hemiLight = new THREE.HemisphereLight(0xffffff, 0x8899aa, 0.35);
        this.scene.add(hemiLight);

        const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
        dirLight.position.set(10, 20, 15);
        this.scene.add(dirLight);

        const backLight = new THREE.DirectionalLight(0xffffff, 0.4);
        backLight.position.set(-10, -20, -15);
        this.scene.add(backLight);

        // Resize Handler
        window.addEventListener('resize', () => this.resize());

        // 6. On-Demand Animation Loop
        let lastFrameTime = performance.now();
        const animate = (now) => {
            requestAnimationFrame(animate);
            const dt = THREE.MathUtils.clamp((now - lastFrameTime) / 1000, 0.001, 0.05);
            lastFrameTime = now;
            const active = this.controls ? this.controls.update(dt) : false;
            if (active || this.needsRender) {
                this.renderer.render(this.scene, this.camera);
                this.needsRender = false;
            }
        };
        requestAnimationFrame(animate);

        // 7. Load GLB Data (Unless instructed to wait for dynamic files)
        if (!window.VIEWER_EMPTY_START) {
            try {
                await this.loadModelFromBase64();
                if (loadingOverlay) {
                    loadingOverlay.style.opacity = '0';
                    setTimeout(() => { loadingOverlay.style.display = 'none'; }, 500);
                }
            } catch (err) {
                console.error("Error loading model:", err);
                if (loadingError) {
                    loadingError.style.display = 'block';
                    loadingError.innerText = "Error: " + err;
                }
                if (loadingOverlay) {
                    const spinnerEle = loadingOverlay.querySelector('.spinner');
                    if (spinnerEle) spinnerEle.style.display = 'none';
                    loadingOverlay.style.background = 'rgba(0,0,0,0.8)';
                }
            }
        } else {
            if (loadingOverlay) loadingOverlay.style.display = 'none';
        }

        // 8. Toolbar Listeners
        this.setupToolbar();
        this.setupViewToolbar();
        this.setupRaycaster(container);
        this.setupSearch();
    }

    async loadModelFromBase64() {
        return new Promise((resolve, reject) => {
            if (typeof testGlbData === 'undefined') {
                reject("No base64 data found. Please run the conversion script to create test-glb-data.js!");
                return;
            }

            try {
                const loader = new THREE.GLTFLoader();
                let b64Data = testGlbData;
                if (b64Data.includes(',')) {
                    b64Data = b64Data.split(',')[1];
                }

                const binary_string = window.atob(b64Data);
                const len = binary_string.length;
                const bytes = new Uint8Array(len);
                for (let i = 0; i < len; i++) {
                    bytes[i] = binary_string.charCodeAt(i);
                }

                loader.parse(
                    bytes.buffer,
                    '',
                    (gltf) => {
                        this.model = gltf.scene;
                        this.setupLoadedModel(this.model, resolve);
                    },
                    (error) => {
                        console.error('An error happened in GLTFLoader.parse:', error);
                        reject('GLTFLoader Parse Error: ' + error.message);
                    }
                );
            } catch (e) {
                reject(e.message);
            }
        });
    }

    setupLoadedModel(loadedModel, resolve) {
        this.selectedMeshesArray = [];
        this.currentSelectedRoots = [];
        this.lastTransparencyState = { isTransparent: null, ignoredKey: null };
        this.clearPendingIsolateExit();
        this.isIsolated = false;
        this.updateIsolateButtonUI();

        // 1. Traverse mesh
        loadedModel.traverse((child) => {
            if (child.isMesh) {
                child.castShadow = true;
                child.receiveShadow = true;
                if (child.material) {
                    if (Array.isArray(child.material)) {
                        child.material = child.material.map(m => m.clone());
                        child.userData.originalColors = child.material.map(m => m.color ? m.color.clone() : null);
                        child.userData.originalEmissives = child.material.map(m => m.emissive ? m.emissive.clone() : null);
                        child.material.forEach(m => {
                            m.clippingPlanes = this.clipPlanes;
                            m.clipShadows = true;
                            m.side = THREE.DoubleSide;
                        });
                    } else {
                        child.material = child.material.clone();
                        child.userData.originalColor = child.material.color ? child.material.color.clone() : null;
                        child.userData.originalEmissive = child.material.emissive ? child.material.emissive.clone() : null;
                        child.material.clippingPlanes = this.clipPlanes;
                        child.material.clipShadows = true;
                        child.material.side = THREE.DoubleSide;
                    }
                }

                // Add edges for "shaded with edges" look
                const edges = new THREE.EdgesGeometry(child.geometry, 15);
                const lineMaterial = new THREE.LineBasicMaterial({ color: 0x000000, linewidth: 1, transparent: true, opacity: 0.5 });
                lineMaterial.clippingPlanes = this.clipPlanes;

                const line = new THREE.LineSegments(edges, lineMaterial);
                child.add(line);
            }
        });

        // 2. Automatically Center the model
        const box = new THREE.Box3().setFromObject(loadedModel);
        const center = box.getCenter(new THREE.Vector3());

        loadedModel.position.x += (loadedModel.position.x - center.x);
        loadedModel.position.y += (loadedModel.position.y - center.y);
        loadedModel.position.z += (loadedModel.position.z - center.z);

        this.scene.add(loadedModel);

        // Recalculate Post-Center Box for accurate Clipping Planes & Camera Bounds
        const centeredBox = new THREE.Box3().setFromObject(loadedModel);
        const centeredSize = centeredBox.getSize(new THREE.Vector3());
        const centeredCenter = centeredBox.getCenter(new THREE.Vector3());
        const radius = Math.max(centeredSize.length() * 0.5, 0.1);
        this.modelBounds = { center: centeredCenter, radius: radius, size: centeredSize, box: centeredBox.clone() };

        this.camera.near = Math.max(radius * 0.002, 0.001);
        this.camera.far = Math.max(radius * 100, 5000);
        this.camera.updateProjectionMatrix();

        if (this.controls) {
            this.controls.minDistance = radius * 0.08;
            this.controls.maxDistance = radius * 25;
            this.controls.worldUp.set(0, 1, 0);
            this.controls.cancelAnimation();
        }

        this.clipPlanes[0].constant = centeredBox.max.x;
        this.clipPlanes[1].constant = centeredBox.max.y;
        this.clipPlanes[2].constant = centeredBox.max.z;
        this.setupSectionUI(centeredBox);

        // 2.5 Build Search Index
        this.allComponents = [];
        loadedModel.traverse((child) => {
            if (child.name && !child.name.match(/^(Node|Mesh|Material|Scene|__avl_)/i)) {
                this.allComponents.push({ name: child.name, node: child });
            }
        });

        // 3. Auto scale camera (Always Isometric Y-Up + Fitted View)
        const fitToken = this.currentLoadToken;
        this.applyIsoFitImmediate();
        requestAnimationFrame(() => {
            if (fitToken === this.currentLoadToken && this.model === loadedModel && this.controls && !this.controls._dragMode && !this.controls._anim) {
                this.applyIsoFitImmediate();
            }
        });

        if (resolve) resolve(loadedModel);
    }

    applyIsoFitImmediate() {
        if (!this.model || !this.camera || !this.modelBounds) return;
        this.resize();
        const isoDir = new THREE.Vector3(1, 0.9, 1).normalize();
        const upVec = this.controls ? this.controls.worldUp.clone() : new THREE.Vector3(0, 1, 0);
        const fitDist = this.computeFitDistance(isoDir, upVec);
        this.camera.position.copy(this.modelBounds.center).addScaledVector(isoDir, fitDist);
        this.camera.up.copy(upVec);
        if (this.controls) this.controls.target.copy(this.modelBounds.center);
        this.camera.lookAt(this.modelBounds.center);
        this.camera.updateMatrixWorld();
        this.requestRender();
    }

    getActiveFitTarget() {
        if (this.isIsolated && this.selectedMeshesArray.length > 0 && this.model) {
            this.model.updateMatrixWorld(true);
            const isoBox = new THREE.Box3();
            this.selectedMeshesArray.forEach(mesh => {
                if (mesh) isoBox.expandByObject(mesh);
            });
            if (!isoBox.isEmpty()) {
                const isoSize = isoBox.getSize(new THREE.Vector3());
                return {
                    box: isoBox,
                    center: isoBox.getCenter(new THREE.Vector3()),
                    radius: Math.max(isoSize.length() * 0.5, 0.05)
                };
            }
        }
        return this.modelBounds;
    }

    computeFitDistance(dir, up, boundsObj) {
        const bounds = boundsObj || this.modelBounds;
        if (!this.camera || !bounds) return 3;
        const fovV = THREE.MathUtils.degToRad(this.camera.fov);
        const aspect = this.camera.aspect || 1;
        const fovH = 2 * Math.atan(Math.tan(fovV / 2) * aspect);

        if (!bounds.box) {
            const minHalfFov = Math.max(Math.min(fovV, fovH) / 2, 0.05);
            return (bounds.radius / Math.tan(minHalfFov)) * 1.12;
        }

        const dirN = (dir ? dir.clone() : new THREE.Vector3(1, 0.9, 1)).normalize();
        const upN = (up ? up.clone() : new THREE.Vector3(0, 1, 0)).normalize();
        let camRight = new THREE.Vector3().crossVectors(upN, dirN);
        if (camRight.lengthSq() < 1e-6) {
            camRight = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 0, 1), dirN);
            if (camRight.lengthSq() < 1e-6) camRight.set(1, 0, 0);
        }
        camRight.normalize();
        const camUp = new THREE.Vector3().crossVectors(dirN, camRight).normalize();

        const min = bounds.box.min;
        const max = bounds.box.max;
        const corners = [
            new THREE.Vector3(min.x, min.y, min.z),
            new THREE.Vector3(min.x, min.y, max.z),
            new THREE.Vector3(min.x, max.y, min.z),
            new THREE.Vector3(min.x, max.y, max.z),
            new THREE.Vector3(max.x, min.y, min.z),
            new THREE.Vector3(max.x, min.y, max.z),
            new THREE.Vector3(max.x, max.y, min.z),
            new THREE.Vector3(max.x, max.y, max.z)
        ];

        const center = bounds.center;
        const tanV = Math.max(Math.tan(fovV / 2), 0.05);
        const tanH = Math.max(Math.tan(fovH / 2), 0.05);
        let reqDist = 0;
        for (const corner of corners) {
            const rel = corner.sub(center);
            const d = rel.dot(dirN);
            const r = Math.abs(rel.dot(camRight));
            const u = Math.abs(rel.dot(camUp));
            reqDist = Math.max(reqDist, u / tanV + d, r / tanH + d);
        }
        return Math.max(reqDist * 1.12, bounds.radius * 0.5);
    }

    fitViewer() {
        if (!this.model || !this.controls || !this.modelBounds) return;
        const bounds = this.getActiveFitTarget() || this.modelBounds;
        const center = bounds.center.clone();
        const dir = this.camera.position.clone().sub(this.controls.target);
        if (dir.lengthSq() < 1e-6) dir.set(1, 0.9, 1);
        dir.normalize();
        const endUp = this.controls.mode === 'turntable' ? this.controls.worldUp.clone() : this.camera.up.clone().normalize();
        const dist = this.computeFitDistance(dir, endUp, bounds);
        const endPos = center.clone().addScaledVector(dir, dist);
        this.controls.animateTo(endPos, center, endUp, 260);
    }

    setViewerPreset(presetName) {
        if (!this.model || !this.controls || !this.modelBounds) return;
        const presets = {
            iso:   { dir: new THREE.Vector3(1, 0.9, 1),        up: new THREE.Vector3(0, 1, 0) },
            front: { dir: new THREE.Vector3(0, 0, 1),          up: new THREE.Vector3(0, 1, 0) },
            back:  { dir: new THREE.Vector3(0, 0, -1),         up: new THREE.Vector3(0, 1, 0) },
            left:  { dir: new THREE.Vector3(-1, 0, 0),         up: new THREE.Vector3(0, 1, 0) },
            right: { dir: new THREE.Vector3(1, 0, 0),          up: new THREE.Vector3(0, 1, 0) },
            top:   { dir: new THREE.Vector3(0, 0.9999, 0.014), up: new THREE.Vector3(0, 1, 0) }
        };
        const p = presets[presetName] || presets.iso;
        const bounds = this.getActiveFitTarget() || this.modelBounds;
        const center = bounds.center.clone();
        const dir = p.dir.clone().normalize();
        const up = p.up.clone().normalize();
        const dist = this.computeFitDistance(dir, up, bounds);
        const endPos = center.clone().addScaledVector(dir, dist);
        this.controls.animateTo(endPos, center, up, 260);
    }

    loadGLBFromURL(url, options = {}) {
        const self = this;
        return new Promise((resolve, reject) => {
            const loadToken = ++self.currentLoadToken;
            const loadingOverlay = self.getEl('loading-overlay');
            const loadingError = self.getEl('loading-error');
            const viewerControls = self.getInfoContainer();
            const viewToolbar = self._toolbar || (self.getWrapper() && self.getWrapper().querySelector('.viewer-view-toolbar'));
            const canvasContainer = self.getEl('canvas-container');
            const fallbackContainer = self.getEl('cabinet-img-fallback-container');
            const fallbackImg = self.getEl('cabinet-img-fallback');
            const fallbackErr = self.getEl('cabinet-img-error');

            // Reset visibility to show 3D viewer elements, hide fallback container
            if (viewerControls) viewerControls.style.display = 'block';
            if (viewToolbar) viewToolbar.style.display = 'flex';
            if (canvasContainer) canvasContainer.style.display = 'block';
            if (fallbackContainer) fallbackContainer.style.display = 'none';
            if (fallbackImg) {
                fallbackImg.style.display = 'none';
                fallbackImg.onerror = null;
                fallbackImg.onload = null;
                fallbackImg.src = '';
            }
            if (fallbackErr) fallbackErr.style.display = 'none';

            self.resize();

            if (self.model && self.scene) {
                self.scene.remove(self.model);
                self.model.traverse((child) => {
                    if (child.isMesh || child.type === 'LineSegments') {
                        if (child.geometry) child.geometry.dispose();
                        if (child.material) {
                            if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
                            else child.material.dispose();
                        }
                    }
                });
                self.model = null;
            }
            self.allComponents = [];
            self.selectedMeshesArray = [];
            self.currentSelectedRoots = [];
            self.lastTransparencyState = { isTransparent: null, ignoredKey: null };
            self.clearPendingIsolateExit();
            self.isIsolated = false;
            self.updateIsolateButtonUI();

            // Extract clean base filename from URL or bare name
            const cleanUrl = String(url || '').split('#')[0].split('?')[0].trim();
            const lastSegment = cleanUrl.split(/[/\\]/).pop() || '';
            const filename = lastSegment.replace(/\.(glb|js)$/i, '');

            const buildFallbackUrls = (subpaths) => {
                const out = [];
                const add = (p) => { if (p && !out.includes(p)) out.push(p); };
                (subpaths || []).forEach(sub => {
                    const cleanSub = String(sub || '').replace(/^\/+/, '');
                    if (!cleanSub) return;
                    if (window.AVL_OFFLINE_MODE) {
                        add(`_SOURCE/IMG/${cleanSub}`);
                        add(`_SOURCE_ASSETS/IMG/${cleanSub}`);
                    } else {
                        add(`../IMG/${cleanSub}`);
                        add(`../../_SOURCE_ASSETS/IMG/${cleanSub}`);
                    }
                });
                return out;
            };

            const showFallback = (error) => {
                if (loadToken !== self.currentLoadToken) {
                    resolve(null);
                    return;
                }
                if (error) console.warn('GLB not available, checking fallback image:', error && error.message ? error.message : error);

                const customSubs = Array.isArray(options.fallbackImages) ? options.fallbackImages : [];
                const subpaths = customSubs.length > 0
                    ? customSubs
                    : (filename && filename !== 'undefined' ? [`Cabs/${filename}_CAB.jpg`] : []);
                const imgCandidates = buildFallbackUrls(subpaths);

                if (fallbackContainer && fallbackImg && imgCandidates.length > 0) {
                    if (viewerControls) viewerControls.style.display = 'none';
                    if (viewToolbar) viewToolbar.style.display = 'none';
                    if (canvasContainer) canvasContainer.style.display = 'none';
                    fallbackContainer.style.display = 'flex';

                    let imgIdx = 0;
                    fallbackImg.onload = () => {
                        fallbackImg.style.display = 'block';
                        if (fallbackErr) fallbackErr.style.display = 'none';
                    };
                    fallbackImg.onerror = () => {
                        imgIdx++;
                        if (imgIdx < imgCandidates.length) {
                            fallbackImg.src = imgCandidates[imgIdx];
                        } else {
                            fallbackImg.style.display = 'none';
                            if (fallbackErr) fallbackErr.style.display = 'block';
                        }
                    };
                    fallbackImg.src = imgCandidates[0];

                    if (loadingOverlay) loadingOverlay.style.display = 'none';
                    if (loadingError) loadingError.style.display = 'none';
                    resolve(null);
                    return;
                }

                if (fallbackContainer) {
                    if (viewerControls) viewerControls.style.display = 'none';
                    if (viewToolbar) viewToolbar.style.display = 'none';
                    if (canvasContainer) canvasContainer.style.display = 'none';
                    fallbackContainer.style.display = 'flex';
                    if (fallbackImg) fallbackImg.style.display = 'none';
                    if (fallbackErr) fallbackErr.style.display = 'block';
                    if (loadingOverlay) loadingOverlay.style.display = 'none';
                    if (loadingError) loadingError.style.display = 'none';
                    resolve(null);
                    return;
                }

                if (loadingError && error) {
                    loadingError.style.display = 'block';
                    loadingError.innerText = 'Error: Could not load 3D Model. ' + error.message;
                }
                if (loadingOverlay) {
                    loadingOverlay.style.display = 'none';
                }
                if (error) reject(error);
                else resolve(null);
            };

            if (!filename || filename === 'undefined') {
                showFallback(null);
                return;
            }

            if (loadingOverlay) {
                loadingOverlay.style.display = 'flex';
                loadingOverlay.style.opacity = '1';
                const spinnerEle = loadingOverlay.querySelector('.spinner');
                if (spinnerEle) spinnerEle.style.display = 'block';
                loadingOverlay.style.background = 'rgba(0,0,0,0.5)';
            }
            if (loadingError) loadingError.style.display = 'none';

            // Build deduplicated .js candidate paths (supports _SOURCE/GLB, JS-Strings, and _SOURCE_ASSETS/GLB)
            const candidates = [];
            const addCandidate = (p) => {
                if (p && !candidates.includes(p)) candidates.push(p);
            };

            if (cleanUrl && /[/\\]/.test(cleanUrl)) {
                let normalized = cleanUrl.replace(/\\/g, '/');
                if (/\.(glb)$/i.test(normalized)) {
                    normalized = normalized.replace(/\.glb$/i, '.js');
                } else if (!/\.js$/i.test(normalized)) {
                    normalized += '.js';
                }
                addCandidate(normalized);
            }

            if (window.AVL_OFFLINE_MODE) {
                addCandidate(`_SOURCE/GLB/${filename}.js`);
                addCandidate(`_SOURCE/GLB/JS-Strings/${filename}.js`);
                addCandidate(`_SOURCE_ASSETS/GLB/${filename}.js`);
            } else {
                addCandidate(`../GLB/${filename}.js`);
                addCandidate(`../GLB/JS-Strings/${filename}.js`);
                addCandidate(`../../_SOURCE_ASSETS/GLB/${filename}.js`);
            }

            const scriptId = `dynamic-glb-loader-${self.key}`;

            function tryLoadCandidate(index) {
                if (loadToken !== self.currentLoadToken) {
                    resolve(null);
                    return;
                }
                if (index >= candidates.length) {
                    showFallback(new Error('Missing encoded file for: ' + filename + '.js'));
                    return;
                }

                const candidateUrl = candidates[index];
                const existingScript = document.getElementById(scriptId);
                if (existingScript) existingScript.remove();
                window.dynamicGlbData = undefined;

                const script = document.createElement('script');
                script.id = scriptId;
                script.src = candidateUrl;

                script.onload = () => {
                    if (loadToken !== self.currentLoadToken) {
                        window.dynamicGlbData = undefined;
                        script.remove();
                        resolve(null);
                        return;
                    }
                    if (typeof window.dynamicGlbData === 'undefined') {
                        script.remove();
                        tryLoadCandidate(index + 1);
                        return;
                    }

                    try {
                        let b64Data = window.dynamicGlbData;
                        if (b64Data.includes(',')) b64Data = b64Data.split(',')[1];

                        const binary_string = window.atob(b64Data);
                        const len = binary_string.length;
                        const bytes = new Uint8Array(len);
                        for (let i = 0; i < len; i++) {
                            bytes[i] = binary_string.charCodeAt(i);
                        }

                        const loader = new THREE.GLTFLoader();
                        loader.parse(
                            bytes.buffer,
                            '',
                            (gltf) => {
                                window.dynamicGlbData = undefined;
                                script.remove();
                                if (loadToken !== self.currentLoadToken) {
                                    resolve(null);
                                    return;
                                }
                                self.model = gltf.scene;
                                self.setupLoadedModel(self.model, () => {});
                                if (loadingOverlay) {
                                    loadingOverlay.style.opacity = '0';
                                    setTimeout(() => {
                                        if (loadToken === self.currentLoadToken) loadingOverlay.style.display = 'none';
                                    }, 500);
                                }
                                resolve(self.model);
                            },
                            (error) => {
                                window.dynamicGlbData = undefined;
                                script.remove();
                                showFallback(new Error('ThreeJS Parse Error: ' + error.message));
                            }
                        );
                    } catch (e) {
                        window.dynamicGlbData = undefined;
                        script.remove();
                        showFallback(e);
                    }
                };

                script.onerror = () => {
                    script.remove();
                    tryLoadCandidate(index + 1);
                };

                document.body.appendChild(script);
            }

            tryLoadCandidate(0);
        });
    }

    setupToolbar() {
        const btnReset = this.getEl('btn-reset');
        if (btnReset) {
            btnReset.addEventListener('click', () => {
                this.setViewerPreset('iso');
            });
        }

        const btnAxis = this.getEl('btn-axis');
        if (btnAxis) {
            btnAxis.addEventListener('click', (e) => {
                this.isZUp = !this.isZUp;
                if (this.controls) {
                    this.controls.worldUp.set(0, this.isZUp ? 0 : 1, this.isZUp ? 1 : 0);
                    this.camera.up.copy(this.controls.worldUp);
                }
                e.currentTarget.classList.toggle('active', !this.isZUp);
                this.setViewerPreset('iso');
            });
        }

        const btnTrans = this.getEl('btn-transparency');
        if (btnTrans) {
            btnTrans.addEventListener('click', (e) => {
                if (!this.model) return;
                const btn = e.currentTarget;
                const isTransparent = btn.classList.toggle('active');
                this.setModelTransparency(isTransparent, this.selectedMeshesArray);
            });
        }
    }

    setupViewToolbar() {
        const wrapper = this.getWrapper();
        if (!wrapper) return;
        if (wrapper.querySelector('.viewer-view-toolbar')) return;

        if (!document.getElementById('avl-viewer-toolbar-style')) {
            const style = document.createElement('style');
            style.id = 'avl-viewer-toolbar-style';
            style.textContent = `
                .detail-viewer-wrapper {
                    overflow: hidden;
                    min-height: 0;
                }
                .viewer-view-toolbar {
                    position: absolute;
                    top: 12px;
                    right: 12px;
                    z-index: 100;
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    gap: 2px;
                    padding: 4px;
                    max-height: calc(100% - 24px);
                    overflow-y: auto;
                    border-radius: 6px;
                    background: var(--color-bg-sidebar);
                    border: 1px solid var(--color-border-hr);
                    box-shadow: 0 2px 10px var(--color-shadow-hover, rgba(0,0,0,0.18));
                    backdrop-filter: blur(6px);
                    -webkit-backdrop-filter: blur(6px);
                    opacity: 0.92;
                    transition: opacity 0.2s ease;
                    user-select: none;
                }
                .viewer-view-toolbar:hover {
                    opacity: 1;
                }
                .viewer-view-btn {
                    border: none;
                    background: transparent;
                    color: var(--color-text-primary);
                    font-family: inherit;
                    font-size: 11px;
                    font-weight: 600;
                    letter-spacing: 0.3px;
                    width: 100%;
                    height: 26px;
                    min-width: 30px;
                    padding: 0 4px;
                    border-radius: 4px;
                    cursor: pointer;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    transition: background-color 0.15s ease, color 0.15s ease;
                }
                .viewer-view-btn:hover {
                    background: var(--color-hover-secondary);
                    color: var(--color-active-primary);
                }
                .viewer-view-btn.active {
                    background: var(--color-active-primary);
                    color: #ffffff;
                }
                .viewer-view-btn:disabled {
                    opacity: 0.35;
                    cursor: not-allowed;
                }
                .viewer-view-btn:disabled:hover {
                    background: transparent;
                    color: var(--color-text-primary);
                }
                .viewer-view-btn .material-symbols-rounded {
                    font-size: 17px;
                }
                .viewer-view-sep {
                    width: 18px;
                    height: 1px;
                    margin: 3px 0;
                    background: var(--color-border-hr);
                    opacity: 0.5;
                }
            `;
            document.head.appendChild(style);
        }

        const toolbar = document.createElement('div');
        toolbar.className = 'viewer-view-toolbar';
        toolbar.innerHTML = `
            <button type="button" class="viewer-view-btn" data-view="iso" title="Isometrisch">ISO</button>
            <button type="button" class="viewer-view-btn" data-view="front" title="Vorne">V</button>
            <button type="button" class="viewer-view-btn" data-view="back" title="Hinten">H</button>
            <button type="button" class="viewer-view-btn" data-view="left" title="Links">L</button>
            <button type="button" class="viewer-view-btn" data-view="right" title="Rechts">R</button>
            <button type="button" class="viewer-view-btn" data-view="top" title="Oben">O</button>
            <span class="viewer-view-sep"></span>
            <button type="button" id="viewer-btn-fit" class="viewer-view-btn" title="Ansicht einpassen (Doppelklick Mausrad)">
                <span class="material-symbols-rounded">center_focus_strong</span>
            </button>
            <button type="button" id="viewer-btn-isolate" class="viewer-view-btn" title="Bauteil auswählen, um es zu isolieren" disabled>
                <span class="material-symbols-rounded">visibility_off</span>
            </button>
            <button type="button" id="viewer-btn-rotmode" class="viewer-view-btn active" title="Drehmodus: Freie 360°-Drehung — Klicken für Aufrecht (Modellboden)">
                <span class="material-symbols-rounded">360</span>
            </button>
        `;

        toolbar.querySelectorAll('[data-view]').forEach(btn => {
            btn.addEventListener('click', () => {
                this.setViewerPreset(btn.getAttribute('data-view'));
            });
        });

        const fitBtn = toolbar.querySelector('#viewer-btn-fit');
        if (fitBtn) {
            fitBtn.addEventListener('click', () => this.fitViewer());
        }

        const isolateBtn = toolbar.querySelector('#viewer-btn-isolate');
        if (isolateBtn) {
            isolateBtn.addEventListener('click', () => this.toggleIsolate());
        }

        const rotBtn = toolbar.querySelector('#viewer-btn-rotmode');
        if (rotBtn) {
            rotBtn.addEventListener('click', () => {
                if (!this.controls) return;
                const nextMode = this.controls.mode === 'turntable' ? 'free' : 'turntable';
                this.controls.setMode(nextMode);
                const isFree = nextMode === 'free';
                rotBtn.classList.toggle('active', isFree);
                rotBtn.title = isFree
                    ? 'Drehmodus: Freie 360°-Drehung — Klicken für Aufrecht (Modellboden)'
                    : 'Drehmodus: Aufrecht (Modellboden) — Klicken für Freie 360°-Drehung';
            });
        }

        this._toolbar = toolbar;
        this._isolateBtn = isolateBtn;
        this._rotBtn = rotBtn;

        wrapper.appendChild(toolbar);
        this.updateIsolateButtonUI();
    }

    updateIsolateButtonUI() {
        const btn = this._isolateBtn || this.getEl('viewer-btn-isolate');
        if (!btn) return;
        const hasSelection = this.selectedMeshesArray.length > 0;
        btn.disabled = !hasSelection && !this.isIsolated;
        btn.classList.toggle('active', this.isIsolated);
        const icon = btn.querySelector('.material-symbols-rounded');
        if (icon) {
            icon.textContent = this.isIsolated ? 'visibility' : 'visibility_off';
        }
        if (this.isIsolated) {
            btn.title = 'Isolieren beenden — alle Bauteile anzeigen';
        } else if (hasSelection) {
            btn.title = 'Selektiertes Bauteil isolieren';
        } else {
            btn.title = 'Bauteil auswählen, um es zu isolieren';
        }
    }

    applyIsolationVisibility() {
        if (!this.model) return;
        const selectedSet = new Set(this.selectedMeshesArray);
        this.model.traverse((child) => {
            if (child.isMesh && child.type !== 'LineSegments' && child.name !== '__avl_pivot_marker') {
                child.visible = !this.isIsolated || selectedSet.has(child);
            }
        });
        this.requestRender();
    }

    setIsolateMode(enable, animateFit = true) {
        this.clearPendingIsolateExit();
        if (enable && this.selectedMeshesArray.length === 0) {
            enable = false;
        }
        const changed = (this.isIsolated !== enable);
        this.isIsolated = enable;
        this.applyIsolationVisibility();
        this.updateIsolateButtonUI();
        if (changed && animateFit && this.model && this.controls) {
            this.fitViewer();
        }
    }

    toggleIsolate() {
        this.setIsolateMode(!this.isIsolated, true);
    }

    setModelTransparency(isTransparent, ignoreMeshes = []) {
        if (!this.model) return;

        const ignoredKey = ignoreMeshes.map(m => m.uuid).sort().join(',');
        if (this.lastTransparencyState.isTransparent === isTransparent && this.lastTransparencyState.ignoredKey === ignoredKey) {
            return;
        }
        this.lastTransparencyState = { isTransparent, ignoredKey };

        const ignoreSet = new Set(ignoreMeshes);

        this.model.traverse((child) => {
            if (child.isMesh && child.type !== 'LineSegments' && child.material) {
                const materials = Array.isArray(child.material) ? child.material : [child.material];
                if (!child.userData.originalMatStates) {
                    child.userData.originalMatStates = materials.map(m => ({
                        opacity: m.opacity,
                        transparent: m.transparent,
                        depthWrite: m.depthWrite
                    }));
                }

                const shouldBeGhost = isTransparent && !ignoreSet.has(child);

                materials.forEach((mat, idx) => {
                    const orig = child.userData.originalMatStates[idx] || { opacity: 1, transparent: false, depthWrite: true };
                    if (shouldBeGhost) {
                        mat.transparent = true;
                        mat.depthWrite = false;
                        mat.opacity = 0.2;
                        mat.needsUpdate = true;
                    } else {
                        mat.opacity = orig.opacity;
                        mat.transparent = orig.transparent;
                        mat.depthWrite = orig.depthWrite;
                        mat.needsUpdate = true;
                    }
                });
            }
        });
        this.requestRender();
    }

    setupRaycaster(container) {
        window.addEventListener('pointerdown', (event) => {
            if (!this.model || !this.renderer || !this.camera) return;
            if (event.button !== 0) return;
            if (event.target !== this.renderer.domElement) return;

            const rect = container.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0) return;

            if (event.clientX < rect.left || event.clientX > rect.right ||
                event.clientY < rect.top || event.clientY > rect.bottom) {
                return;
            }

            this.mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
            this.mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

            this.raycaster.setFromCamera(this.mouse, this.camera);

            const intersects = this.raycaster.intersectObject(this.model, true);
            const meshIntersects = intersects.filter(i => {
                if (!i.object.isMesh || i.object.type === 'LineSegments' || i.object.visible === false) return false;
                const mats = Array.isArray(i.object.material) ? i.object.material : [i.object.material];
                return mats.some(m => m && m.opacity > 0);
            });

            if (meshIntersects.length > 0) {
                const hitNode = meshIntersects[0].object;
                let name = "";
                let current = hitNode;
                let componentRoot = current;
                while (current && current !== this.scene) {
                    if (current.name && !current.name.match(/^(Node|Mesh|Material|Scene)/i)) {
                        name = current.name;
                        componentRoot = current;
                        break;
                    }
                    current = current.parent;
                }
                if (!name) name = hitNode.name || "Unknown Component";

                if (this.currentSelectedRoots.length > 0 && this.currentSelectedRoots.includes(componentRoot)) {
                    this.selectComponent(null, "", true);
                } else {
                    this.selectComponent(componentRoot, name, true);
                }
            } else {
                this.selectComponent(null, "", true);
            }
        });
    }

    selectComponent(rootNodes, name, notifyTable = true) {
        const label = this.getEl('component-label');
        const searchInput = this.getEl('component-search');
        const roots = !rootNodes ? [] : (Array.isArray(rootNodes) ? rootNodes.filter(Boolean) : [rootNodes]);

        // Clear previous selection
        this.selectedMeshesArray.forEach(mesh => {
            if (!mesh.material) return;
            if (Array.isArray(mesh.material)) {
                mesh.material.forEach((m, idx) => {
                    const origE = mesh.userData.originalEmissives && mesh.userData.originalEmissives[idx];
                    const origC = mesh.userData.originalColors && mesh.userData.originalColors[idx];
                    if (m.emissive && origE) m.emissive.copy(origE);
                    if (m.color && origC) m.color.copy(origC);
                });
            } else {
                if (mesh.material.emissive && mesh.userData.originalEmissive) {
                    mesh.material.emissive.copy(mesh.userData.originalEmissive);
                }
                if (mesh.material.color && mesh.userData.originalColor) {
                    mesh.material.color.copy(mesh.userData.originalColor);
                }
            }
        });
        this.selectedMeshesArray = [];
        this.currentSelectedRoots = [];

        const notify = (selName) => {
            if (!notifyTable) return;
            const cb = this.onComponentSelected || (typeof window.onComponentSelected === 'function' ? window.onComponentSelected : null);
            if (cb) {
                try { cb(selName); } catch (e) { console.error(e); }
            }
        };

        if (roots.length > 0) {
            this.clearPendingIsolateExit();
            let hlHex = 0x0099d9;
            if (window.AVL_BRAND && typeof window.AVL_BRAND.getColorHexInt === 'function') {
                hlHex = window.AVL_BRAND.getColorHexInt('--color-active-primary', 0x0099d9);
            } else {
                try {
                    const raw = getComputedStyle(document.documentElement).getPropertyValue('--color-active-primary').trim();
                    if (/^#([0-9a-fA-F]{6})$/.test(raw)) hlHex = parseInt(raw.slice(1), 16);
                    else if (/^#([0-9a-fA-F]{3})$/.test(raw)) {
                        const h = raw.slice(1);
                        hlHex = parseInt(h[0] + h[0] + h[1] + h[1] + h[2] + h[2], 16);
                    }
                } catch (e) { /* ignore */ }
            }
            const meshSet = new Set();
            roots.forEach(rootNode => {
                rootNode.traverse((c) => {
                    if (c.isMesh && c.material && c.type !== 'LineSegments' && !meshSet.has(c)) {
                        meshSet.add(c);
                        this.selectedMeshesArray.push(c);
                        if (Array.isArray(c.material)) {
                            if (!c.userData.originalEmissives) c.userData.originalEmissives = c.material.map(m => m.emissive ? m.emissive.clone() : null);
                            if (!c.userData.originalColors) c.userData.originalColors = c.material.map(m => m.color ? m.color.clone() : null);
                            c.material.forEach(m => {
                                if (m.emissive) m.emissive.setHex(hlHex);
                                if (m.color) m.color.setHex(hlHex);
                            });
                        } else {
                            if (!c.userData.originalEmissive && c.material.emissive) c.userData.originalEmissive = c.material.emissive.clone();
                            if (!c.userData.originalColor && c.material.color) c.userData.originalColor = c.material.color.clone();
                            if (c.material.emissive) c.material.emissive.setHex(hlHex);
                            if (c.material.color) c.material.color.setHex(hlHex);
                        }
                    }
                });
            });
            this.currentSelectedRoots = roots;

            if (label) {
                label.innerText = name ? "Selected: " + name : "Selected Component";
                label.style.display = 'block';
            }

            this.setModelTransparency(true, this.selectedMeshesArray);

            if (this.isIsolated && this.selectedMeshesArray.length > 0) {
                this.applyIsolationVisibility();
                this.fitViewer();
            } else if (this.isIsolated) {
                this.setIsolateMode(false, true);
            }
            this.updateIsolateButtonUI();

            notify(name);
        } else {
            if (label) label.style.display = 'none';
            if (searchInput) searchInput.value = '';

            const manualBtn = this.getEl('btn-transparency');
            const isManualGhost = manualBtn && manualBtn.classList.contains('active');
            this.setModelTransparency(isManualGhost, []);

            if (this.isIsolated) {
                if (notifyTable) {
                    this.setIsolateMode(false, true);
                } else {
                    // Defer exit by 0ms so Tabulator's deselect->select pair on row switch preserves isolation
                    this.clearPendingIsolateExit();
                    this.pendingIsolateExitTimer = setTimeout(() => {
                        this.pendingIsolateExitTimer = null;
                        if (this.isIsolated && this.selectedMeshesArray.length === 0) {
                            this.setIsolateMode(false, true);
                        }
                    }, 0);
                }
            } else {
                this.updateIsolateButtonUI();
            }

            notify("");
        }
        this.requestRender();
    }

    setupSearch() {
        const input = this.getEl('component-search');
        const resultsUl = this.getEl('search-results');
        if (!input || !resultsUl) return;

        input.addEventListener('input', (e) => {
            const query = e.target.value.toLowerCase();
            resultsUl.innerHTML = '';
            if (query.length < 1) {
                resultsUl.style.display = 'none';
                return;
            }

            const matches = [];
            const seenNames = new Set();
            for (const c of this.allComponents) {
                if (c.name.toLowerCase().includes(query) && !seenNames.has(c.name)) {
                    matches.push(c);
                    seenNames.add(c.name);
                }
                if (matches.length >= 30) break;
            }

            if (matches.length > 0) {
                resultsUl.style.display = 'block';
                matches.forEach(match => {
                    const li = document.createElement('li');
                    li.style.padding = '8px 12px';
                    li.style.cursor = 'pointer';
                    li.style.borderBottom = '1px solid rgba(255,255,255,0.1)';
                    li.innerText = match.name;
                    li.addEventListener('mouseenter', () => { li.style.background = 'rgba(255,255,255,0.1)'; });
                    li.addEventListener('mouseleave', () => { li.style.background = 'transparent'; });
                    li.addEventListener('click', () => {
                        this.selectComponent(match.node, match.name);
                        input.value = match.name;
                        resultsUl.style.display = 'none';
                    });
                    resultsUl.appendChild(li);
                });
            } else {
                resultsUl.style.display = 'none';
            }
        });

        document.addEventListener('click', (e) => {
            if (!e.target.closest('.search-container')) {
                resultsUl.style.display = 'none';
            }
        });
    }

    highlightComponentByName(filename) {
        if (!this.allComponents || !this.allComponents.length || !filename) {
            this.selectComponent(null, "", false);
            return;
        }
        const query = String(filename).toLowerCase();
        // 1. Prefer exact segment matches (e.g., "00000333-1", "00000333-4", or "00000181-1/00000358-1")
        let matches = this.allComponents.filter(c => {
            const segments = c.name.toLowerCase().split('/');
            return segments.some(seg => seg === query || seg.startsWith(query + '-'));
        });
        // 2. Fallback to substring match
        if (matches.length === 0) {
            matches = this.allComponents.filter(c => c.name.toLowerCase().includes(query));
        }
        if (matches.length > 0) {
            this.selectComponent(matches.map(m => m.node), matches[0].name, false);
            return;
        }
        this.selectComponent(null, "", false);
    }

    setupSectionUI(box) {
        const btn = this.getEl('btn-clipping');
        const panel = this.getEl('section-controls');
        if (!btn || !panel) return;

        btn.addEventListener('click', (e) => {
            const isActive = e.currentTarget.classList.toggle('active');
            panel.style.display = isActive ? 'flex' : 'none';
        });

        const axes = [
            { id: 'clip-x', valId: 'val-clip-x', flipId: 'flip-clip-x', min: box.min.x, max: box.max.x, planeIdx: 0 },
            { id: 'clip-y', valId: 'val-clip-y', flipId: 'flip-clip-y', min: box.min.y, max: box.max.y, planeIdx: 1 },
            { id: 'clip-z', valId: 'val-clip-z', flipId: 'flip-clip-z', min: box.min.z, max: box.max.z, planeIdx: 2 }
        ];

        axes.forEach(axis => {
            const slider = this.getEl(axis.id);
            const valLabel = this.getEl(axis.valId);
            const flipBtn = this.getEl(axis.flipId);
            if (!slider || !valLabel) return;

            let dirFlip = 1;

            if (flipBtn) {
                flipBtn.addEventListener('click', () => {
                    dirFlip *= -1;
                    this.clipPlanes[axis.planeIdx].normal.multiplyScalar(-1);
                    this.clipPlanes[axis.planeIdx].constant = parseFloat(slider.value) * dirFlip;
                    flipBtn.style.color = dirFlip === -1 ? 'var(--color-active-primary)' : 'inherit';
                    this.requestRender();
                });
            }

            slider.min = axis.min;
            slider.max = axis.max;
            slider.step = (axis.max - axis.min) / 500;
            slider.value = axis.max;
            valLabel.innerText = Math.round(axis.max);

            slider.addEventListener('input', (e) => {
                const val = parseFloat(e.target.value);
                valLabel.innerText = Math.round(val);
                this.clipPlanes[axis.planeIdx].constant = val * dirFlip;
                this.requestRender();
            });
        });
    }
}

window.AVL_VIEWERS = window.AVL_VIEWERS || {};

function getActiveViewer() {
    const keys = Object.keys(window.AVL_VIEWERS);
    for (let i = 0; i < keys.length; i++) {
        const v = window.AVL_VIEWERS[keys[i]];
        if (v && v.renderer) {
            const c = v.getEl('canvas-container');
            if (c && c.offsetParent !== null) return v;
        }
    }
    return window.AVL_VIEWERS.default || window.AVL_VIEWERS.cabinets || window.AVL_VIEWERS.bigparts || null;
}

window.getAVLViewer = function(key) {
    if (key && window.AVL_VIEWERS[key]) return window.AVL_VIEWERS[key];
    if (key) {
        const sec = document.getElementById('view-' + key);
        if (sec && sec.querySelector('#canvas-container')) {
            window.AVL_VIEWERS[key] = new AVL3DViewer(sec, { key });
            return window.AVL_VIEWERS[key];
        }
    }
    return window.AVL_VIEWERS.default || getActiveViewer();
};

document.addEventListener("DOMContentLoaded", () => {
    const viewCab = document.getElementById('view-cabinets');
    const viewBp = document.getElementById('view-bigparts');
    if (viewCab || viewBp) {
        if (viewCab && viewCab.querySelector('#canvas-container') && !window.AVL_VIEWERS.cabinets) {
            window.AVL_VIEWERS.cabinets = new AVL3DViewer(viewCab, { key: 'cabinets' });
        }
        if (viewBp && viewBp.querySelector('#canvas-container') && !window.AVL_VIEWERS.bigparts) {
            window.AVL_VIEWERS.bigparts = new AVL3DViewer(viewBp, { key: 'bigparts' });
        }
    } else if (document.getElementById('canvas-container')) {
        const key = document.getElementById('bigparts-table') ? 'bigparts' : 'cabinets';
        const v = new AVL3DViewer(document, { key });
        window.AVL_VIEWERS[key] = v;
        window.AVL_VIEWERS.default = v;
    }
});

// Backward-compatible global proxies delegating to active viewer
window.resizeViewer = () => { const v = getActiveViewer(); if (v) v.resize(); };
window.loadGLBFromURL = (url, options) => { const v = getActiveViewer(); return v ? v.loadGLBFromURL(url, options) : Promise.resolve(null); };
window.load3DModelForCabinet = (filename) => {
    const prefix = window.AVL_OFFLINE_MODE ? '_SOURCE/GLB/' : '../GLB/';
    return window.loadGLBFromURL(filename ? `${prefix}${filename}.glb` : '');
};
window.highlightComponentByName = (filename) => { const v = getActiveViewer(); if (v) v.highlightComponentByName(filename); };
window.fitViewer = () => { const v = getActiveViewer(); if (v) v.fitViewer(); };
window.setViewerPreset = (presetName) => { const v = getActiveViewer(); if (v) v.setViewerPreset(presetName); };
window.toggleIsolate = () => { const v = getActiveViewer(); if (v) v.toggleIsolate(); };
