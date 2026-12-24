// Vite emits a single standalone asset with no modulepreload. Import the
// resulting URL on the main thread, only after the user selects 3D.
import viewerRuntimeUrl from './wildwood-model-viewer.js?worker&url';

const DWELL_MS = 2600;
const FADE_MS = 225;
const INSPECTION_IDLE_MS = 900;
const MIN_RESUMED_DWELL_MS = 650;
const DEPENDENCY_TIMEOUT_MS = 20000;
const MODEL_TIMEOUT_MS = 30000;
let runtimeImport;
let runtimeAttempt = 0;
let graphicsVerified = false;
let studioEnvironment;

function loadViewerRuntime() {
  if (customElements.get('model-viewer')) return Promise.resolve();
  if (runtimeImport) return runtimeImport;
  let timeout;
  // Native imports cannot be aborted. A fresh retry may register the component
  // before an older request finishes, so a late duplicate registration is settled.
  const url = new URL(viewerRuntimeUrl, document.baseURI);
  if (runtimeAttempt) url.searchParams.set('retry', String(runtimeAttempt));
  const imported = import(/* @vite-ignore */ url.href)
    .catch(error => {
      if (!customElements.get('model-viewer')) throw error;
    });
  const request = Promise.race([
    imported,
    new Promise((_, reject) => {
      timeout = setTimeout(() => reject(new Error('3D runtime unavailable')), DEPENDENCY_TIMEOUT_MS);
    }),
  ])
    .catch(error => {
      if (runtimeImport === request) { runtimeImport = undefined; runtimeAttempt++; }
      throw error;
    })
    .finally(() => clearTimeout(timeout));
  runtimeImport = request;
  return request;
}

function verifyGraphics() {
  if (graphicsVerified) return;
  const context = document.createElement('canvas').getContext('webgl2');
  if (!context) throw new Error('3D graphics unavailable');
  context.getExtension('WEBGL_lose_context')?.loseContext();
  graphicsVerified = true;
}

function loadStudioEnvironment(source) {
  if (studioEnvironment) return studioEnvironment;
  // Keep one validated, self-contained studio map. Owning its download avoids
  // rejected HDR promises persisting in the renderer's environment cache.
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), DEPENDENCY_TIMEOUT_MS);
  const request = fetch(source, {credentials: 'same-origin', signal: controller.signal})
    .then(async response => {
      if (!response.ok) throw new Error('Studio lighting unavailable');
      const buffer = await response.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      const header = new TextDecoder().decode(bytes.subarray(0, 160))
        .match(/^#\?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y (\d+) \+X (\d+)\n/);
      // The reproducible studio exporter writes flat RGBE pixels, four bytes each.
      if (!header || buffer.byteLength !== header[0].length + Number(header[1]) * Number(header[2]) * 4) {
        throw new Error('Studio lighting is invalid');
      }
      return `${URL.createObjectURL(new Blob([buffer], {type: 'application/octet-stream'}))}#studio.hdr`;
    })
    .catch(error => {
      if (studioEnvironment === request) studioEnvironment = undefined;
      throw error;
    })
    .finally(() => clearTimeout(timeout));
  studioEnvironment = request;
  return request;
}

async function downloadModel(source, signal) {
  const response = await fetch(source, {credentials: 'same-origin', signal});
  if (!response.ok) throw new Error('3D model unavailable');
  const buffer = await response.arrayBuffer();
  // Reject an HTML error response or truncated transfer before the renderer
  // allocates a scene. Production validation checks the complete glTF structure.
  if (buffer.byteLength < 12) throw new Error('3D model is invalid');
  const header = new DataView(buffer, 0, 12);
  if (header.getUint32(0, true) !== 0x46546c67 || header.getUint32(4, true) !== 2 || header.getUint32(8, true) !== buffer.byteLength) {
    throw new Error('3D model is invalid');
  }
  return new Blob([buffer], {type: 'model/gltf-binary'});
}

/** Optional 3D presentation. The evolution controller owns the committed chapter. */
export class AvatarThreeDController {
  constructor(owner, assets, environmentUrl) {
    this.owner = owner;
    this.assets = assets;
    this.environmentUrl = environmentUrl;
    this.root = owner.root;
    this.host = this.root.querySelector('[data-evolution-model-host]');
    this.tools = this.root.querySelector('[data-evolution-3d-tools]');
    this.hint = this.root.querySelector('[data-evolution-3d-help]');
    this.viewButtons = this.root.querySelectorAll('[data-evolution-view]');
    this.status = this.root.querySelector('[data-evolution-3d-status]');
    this.retryButton = this.root.querySelector('[data-evolution-3d-action="retry"]');
    this.mode = '2d';
    this.view = 'body';
    this.night = false;
    this.viewer = null;
    this.viewerIndex = null;
    this.idleViewer = null;
    this.idleReady = Promise.resolve();
    this.generation = 0;
    this.pendingIndex = null;
    this.ready = false;
    this.failed = false;
    this.visible = false;
    this.inspectionPointers = new Set();
    this.resumeTimer = 0;
    this.reactionHold = 0;
    this.attempts = new Map();
    this.message = '';
    this.root.querySelectorAll('[data-evolution-mode]').forEach(button => {
      button.addEventListener('click', () => this.setMode(button.dataset.evolutionMode));
    });
    this.retryButton?.addEventListener('click', () => { void this.load(this.owner.index); });
    this.viewButtons.forEach(button => {
      button.addEventListener('click', () => {
        if (!this.ready || this.viewerIndex === null || !this.active) return;
        const view = button.dataset.evolutionView;
        if (view !== 'night') return this.showView(view);
        this.deferTour();
        this.night = !this.night;
        this.viewer.studio.night = this.night;
        this.viewer.studio.request();
        this.update();
      });
    });
    window.addEventListener('pointerup', event => this.releaseInspectionPointer(event), true);
    window.addEventListener('pointercancel', event => this.releaseInspectionPointer(event), true);
    window.addEventListener('blur', () => {
      if (!this.inspectionPointers.size) return;
      this.inspectionPointers.clear();
      this.deferTour();
    });
    new IntersectionObserver(entries => {
      this.visible = entries.some(entry => entry.isIntersecting);
      if (this.visible) this.scheduleDwell();
      else {
        this.pauseDwell();
        this.cancelPrefetch();
      }
      this.update();
    }, {threshold: .05}).observe(owner.canvas);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.active) this.dispose();
      else if (this.active && !this.viewer) {
        void this.load(this.owner.index);
      }
      this.update();
    });
    owner.reducedMotionQuery.addEventListener('change', () => {
      if (owner.reducedMotionQuery.matches) {
        this.clearInspection();
        this.pauseDwell();
        this.cancelPrefetch();
        this.interruptAdvance();
        if (this.snapshotFade) this.clearSnapshot();
      } else {
        this.scheduleDwell();
      }
      this.viewer?.setAttribute('interpolation-decay', owner.reducedMotionQuery.matches ? '0' : '65');
      if (this.viewer) {
        this.viewer.studio.setReducedMotion(owner.reducedMotionQuery.matches);
      }
      this.update();
    });
    this.update();
  }

  get active() { return this.mode === '3d' && this.owner.active; }
  get tourEnabled() {
    return this.active && !this.failed && !this.owner.reducedMotionQuery.matches && this.owner.index < this.owner.stages.length - 1;
  }
  get inspecting() { return this.inspectionPointers.size > 0 || this.resumeTimer !== 0; }
  get canRunTour() {
    return this.tourEnabled && this.view === 'body' && this.visible && !document.hidden && !this.inspecting;
  }
  get stage() { return this.owner.stages[this.owner.index]; }
  t(key) { return this.owner.translate(`avatar.threeD.${key}`); }

  showView(view) {
    if (!this.ready || this.viewerIndex === null) return;
    this.view = view;
    if (view !== 'body') {
      this.pauseDwell();
      this.cancelPrefetch();
      this.interruptAdvance();
      // Always inspect the neutral expression, even when the user
      // enters a portrait in the middle of the tour's brief blink.
      this.viewer.pause();
      this.viewer.currentTime = 0;
    } else {
      this.deferTour();
    }
    this.viewer.showView(this.viewerIndex, view, this.night);
    this.update();
  }

  setMode(next) {
    if (!['2d', '3d'].includes(next) || next === this.mode || !this.owner.active || this.owner.loading) return;
    const resume2d = this.canRunTour;
    this.owner.clearHold();
    this.owner.cancelMotion();
    this.owner.visitId++;
    this.owner.visitWalkState = 'idle';
    this.owner.autoplay = false;
    this.owner.resumeAutoplay = false;
    this.owner.paused = false;
    this.mode = next;
    this.owner.showStableStage(this.owner.index);
    if (next === '3d') void this.load(this.owner.index);
    else {
      this.dispose();
      this.view = 'body';
      this.night = false;
      if (resume2d && !this.owner.reducedMotionQuery.matches) this.owner.startAutoplay();
    }
    this.update();
  }

  select(index, automatic = false) {
    if (!this.active || !this.owner.stages[index]) return;
    if (!automatic) this.clearDwell();
    if (index === this.pendingIndex) {
      // Taking over a pending tour step makes it a manual selection without rereading the model.
      this.pendingFromTour &&= automatic;
      this.update();
      return;
    }
    if (index === this.viewerIndex && this.ready) {
      this.cancelPending();
      this.clearSnapshot();
      this.message = '';
      this.scheduleDwell();
      this.update();
      return;
    }
    void this.load(index, automatic);
  }

  releaseInspectionPointer(event) {
    if (this.inspectionPointers.delete(event.pointerId)) this.deferTour();
  }

  deferTour() {
    if (!this.tourEnabled) return;
    this.pauseDwell();
    clearTimeout(this.resumeTimer);
    this.resumeTimer = 0;
    if (!this.inspectionPointers.size) {
      this.resumeTimer = setTimeout(() => {
        this.resumeTimer = 0;
        this.scheduleDwell();
        this.updateMotion();
      }, Math.max(INSPECTION_IDLE_MS, this.reactionHold - performance.now()));
    }
    this.interruptAdvance();
    this.updateMotion();
  }

  interruptAdvance() {
    if (!this.pendingFromTour) return;
    // Preserve the committed stage if inspection starts as its successor loads.
    if (this.viewerIndex === null) {
      void this.load(this.owner.index);
      return;
    }
    this.cancelPending();
    this.clearSnapshot();
    this.message = '';
    this.update();
  }

  clearInspection() {
    clearTimeout(this.resumeTimer);
    this.resumeTimer = 0;
    this.reactionHold = 0;
    this.inspectionPointers.clear();
  }

  clearDwell() {
    clearTimeout(this.dwellTimer);
    cancelAnimationFrame(this.dwellFrame);
    this.dwellTimer = 0;
    this.dwellFrame = 0;
    this.dwellRemaining = null;
    this.root.style.setProperty('--evolution-tour-progress', '0');
  }

  pauseDwell() {
    if (!this.dwellTimer) return;
    this.dwellRemaining = Math.max(0, this.dwellDeadline - performance.now());
    this.writeDwellProgress(this.dwellRemaining);
    clearTimeout(this.dwellTimer);
    cancelAnimationFrame(this.dwellFrame);
    this.dwellTimer = 0;
    this.dwellFrame = 0;
  }

  writeDwellProgress(remaining) {
    const progress = Math.max(0, Math.min(1, 1 - remaining / DWELL_MS));
    this.root.style.setProperty('--evolution-tour-progress', progress.toFixed(3));
  }

  scheduleDwell() {
    if (!this.canRunTour || !this.ready || this.pendingIndex !== null || this.dwellTimer) return;
    const duration = Math.max(this.dwellRemaining ?? DWELL_MS, MIN_RESUMED_DWELL_MS);
    this.dwellDeadline = performance.now() + duration;
    this.dwellTimer = setTimeout(() => {
      this.dwellTimer = 0;
      this.dwellRemaining = 0;
      this.writeDwellProgress(0);
      if (this.canRunTour && this.pendingIndex === null) this.select(this.owner.index + 1, true);
    }, duration);
    const tick = now => {
      this.writeDwellProgress(this.dwellDeadline - now);
      if (this.dwellTimer) this.dwellFrame = requestAnimationFrame(tick);
    };
    this.dwellFrame = requestAnimationFrame(tick);
    this.prefetchNext();
  }

  prefetchNext() {
    const index = this.owner.index + 1;
    if (this.prefetch?.index === index || !this.owner.stages[index]) return;
    this.cancelPrefetch();
    const source = this.modelSource(index);
    const controller = new AbortController();
    // Keep at most the next transfer, and do so only during a visible 3D tour.
    // Parse or upload it only after the chapter is actually selected.
    this.prefetch = {
      index, source, controller, result: downloadModel(source, controller.signal).catch(() => null),
    };
  }

  cancelPrefetch() {
    this.prefetch?.controller.abort();
    this.prefetch = null;
  }

  modelSource(index) {
    const id = this.owner.stages[index].id;
    const attempt = this.attempts.get(id) || 0;
    return `${this.assets[id].modelUrl}${attempt ? `?retry=${attempt}` : ''}`;
  }

  takeModel(index, source) {
    const prefetched = this.prefetch?.index === index && this.prefetch.source === source ? this.prefetch : null;
    if (prefetched) {
      this.prefetch = null;
      this.downloadAbort = prefetched.controller;
      return prefetched.result.then(model => model ?? downloadModel(source, prefetched.controller.signal));
    }
    this.cancelPrefetch();
    this.downloadAbort = new AbortController();
    return downloadModel(source, this.downloadAbort.signal);
  }

  cancelPending() {
    this.pendingIndex = null;
    this.pendingFromTour = false;
    ++this.generation;
    this.downloadAbort?.abort();
    this.downloadAbort = null;
    this.loadEvents?.abort();
    this.loadEvents = null;
    clearTimeout(this.slowTimer);
    clearTimeout(this.failureTimer);
    cancelAnimationFrame(this.frame);
    if (this.viewer && this.viewerIndex === null) {
      this.viewer.src = null;
      delete this.viewer.dataset.modelSource;
    }
    this.releaseModelUrl();
  }

  releaseModelUrl() {
    if (this.modelObjectUrl) URL.revokeObjectURL(this.modelObjectUrl);
    this.modelObjectUrl = null;
  }

  clearSnapshot() {
    this.snapshotFade?.cancel();
    this.snapshotFade = null;
    if (this.snapshot) {
      URL.revokeObjectURL(this.snapshot.src);
      this.snapshot.remove();
      this.snapshot = null;
    }
    this.viewer?.style.removeProperty('opacity');
  }

  async captureOutgoing(current) {
    // Reuse the committed frame if a rapid selection interrupts a model decode.
    if (this.snapshot && !this.snapshotFade) return;
    this.clearSnapshot();
    if (!this.viewer?.loaded || this.viewerIndex === null) return;
    let snapshot;
    try {
      const frame = await this.viewer.studio.snapshot();
      if (!frame || !current()) return;
      snapshot = new Image();
      snapshot.src = URL.createObjectURL(frame);
      await snapshot.decode();
      if (!current()) {
        URL.revokeObjectURL(snapshot.src);
        return;
      }
      snapshot.alt = '';
      snapshot.setAttribute('aria-hidden', 'true');
      snapshot.setAttribute('data-evolution-3d-snapshot', '');
      Object.assign(snapshot.style, {
        position: 'absolute', inset: '0', width: '100%', height: '100%',
        objectFit: 'contain', pointerEvents: 'none',
      });
      this.snapshot = snapshot;
      this.host.append(snapshot);
    } catch {
      if (snapshot) URL.revokeObjectURL(snapshot.src);
    }
  }

  revealIncoming() {
    if (!this.snapshot || this.owner.reducedMotionQuery.matches) {
      this.clearSnapshot();
      return;
    }
    const timing = {duration: FADE_MS, easing: 'ease-out'};
    // The studio is opaque. Keep it behind the outgoing frame throughout
    // the dissolve so the 2D backdrop cannot leak into the middle frames.
    this.viewer.style.removeProperty('opacity');
    this.snapshotFade = this.snapshot.animate([{opacity: 1}, {opacity: 0}], timing);
    this.snapshotFade.onfinish = () => this.clearSnapshot();
  }

  dispose() {
    this.cancelPending();
    this.cancelPrefetch();
    this.clearDwell();
    this.clearInspection();
    this.clearSnapshot();
    this.ready = this.failed = false;
    if (this.viewer) {
      const retired = this.viewer;
      this.viewer = null;
      this.viewerIndex = null;
      retired.pause();
      retired.studio.release();
      retired.src = null;
      retired.removeAttribute('src');
      retired.removeAttribute('environment-image');
      retired.remove();
      // Reuse one empty component shell. Repeated creation retained listener allocations in v4.3.1.
      this.idleViewer = retired;
      customElements.get('model-viewer').modelCacheSize = 0;
      this.idleReady = new Promise(resolve => setTimeout(resolve, 30));
    }
    this.message = '';
  }

  close() {
    this.dispose();
    this.view = 'body';
    this.night = false;
    this.mode = '2d';
    this.update();
  }

  getViewer(environment) {
    if (this.viewer) return this.viewer;
    const element = this.idleViewer || document.createElement('model-viewer');
    if (!element.studio) throw new Error('3D renderer unavailable');
    const firstUse = !this.idleViewer;
    this.idleViewer = null;
    this.viewer = element;
    element.studio.reduced = this.owner.reducedMotionQuery.matches;
    const attributes = {
      loading: 'eager', reveal: 'auto', 'animation-name': 'Idle',
      'camera-controls': '', 'disable-pan': '', 'touch-action': 'pan-y',
      // At 30 degrees model-viewer measures the minimum from the bounding
      // sphere and the maximum from the framed distance. These limits give
      // the same 0.77 to 2× range as the studio camera.
      'interaction-prompt': 'none', 'min-camera-orbit': 'auto 40deg 88%',
      'disable-tap': '', 'camera-target': '0m 0m 0m',
      'max-camera-orbit': 'auto 100deg 124%', 'field-of-view': '30deg',
      'shadow-intensity': '0', exposure: '1',
      'environment-image': environment,
      'interpolation-decay': this.owner.reducedMotionQuery.matches ? '0' : '65',
    };
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    if (firstUse) {
      element.addEventListener('error', event => {
        const type = event.detail?.type;
        if ((type === 'webglcontextlost' || type === 'studiofailure') && this.active && this.viewer === element) {
          if (type === 'webglcontextlost') graphicsVerified = false;
          this.fail(this.pendingIndex ?? this.owner.index);
        }
      });
      element.addEventListener('pointerdown', event => {
        if (event.button !== 0 || !this.tourEnabled || this.viewerIndex === null) return;
        this.inspectionPointers.add(event.pointerId);
        this.deferTour();
      });
      element.addEventListener('lostpointercapture', event => this.releaseInspectionPointer(event));
      element.addEventListener('avatar-reaction', event => {
        // Let the head settle and the light pulse finish on a late tap.
        this.reactionHold = performance.now() + event.detail.duration - MIN_RESUMED_DWELL_MS;
        this.deferTour();
      });
      element.addEventListener('pointermove', event => {
        if (event.buttons === 0) this.releaseInspectionPointer(event);
      });
      element.addEventListener('wheel', () => {
        if (this.viewerIndex !== null) this.deferTour();
      }, {passive: true});
      element.addEventListener('camera-change', event => {
        // Saving the outgoing frame can emit camera changes tagged with the
        // previous input source. Only actual input may start a new hold.
        if (this.inspecting && this.viewerIndex !== null && event.detail?.source === 'user-interaction') this.deferTour();
      });
      element.addEventListener('focusin', () => {
        if (element.matches(':focus-visible') || element.shadowRoot?.activeElement?.matches(':focus-visible')) this.deferTour();
      });
      element.addEventListener('keydown', event => {
        if (this.viewerIndex === null) return;
        if (event.key.startsWith('Arrow') || ['Enter', 'PageUp', 'PageDown'].includes(event.key)) this.deferTour();
        if (event.key !== 'Home') return;
        event.preventDefault();
        this.showView('body');
      });
    }
    return element;
  }

  async load(index, fromTour = false) {
    this.cancelPending();
    if (!this.active) return;
    this.pendingIndex = index;
    this.pendingFromTour = fromTour;
    this.failed = false;
    this.message = this.ready ? '' : 'loading';
    const token = this.generation;
    const id = this.owner.stages[index].id;
    const source = this.modelSource(index);
    const current = () => token === this.generation && this.active;
    this.slowTimer = setTimeout(() => { if (current()) { this.message = 'slow'; this.update(); } }, 4000);
    this.failureTimer = setTimeout(() => { if (current()) this.fail(index); }, MODEL_TIMEOUT_MS);
    this.update();
    try {
      verifyGraphics();
      const [, environment, model] = await Promise.all([
        loadViewerRuntime(), loadStudioEnvironment(this.environmentUrl), this.takeModel(index, source),
      ]);
      if (!this.viewer && this.idleViewer) await this.idleReady;
      if (!current()) return;
      this.downloadAbort = null;
      if (this.ready) await this.captureOutgoing(current);
      if (!current()) return;

      const element = this.getViewer(environment);
      this.viewerIndex = null;
      if (this.ready && !this.snapshot) this.ready = false;
      element.pause();
      element.style.opacity = this.snapshot ? '0' : '';
      element.studio.reset();
      element.studio.expected = this.owner.stages[index];
      element.showView(index, this.view, this.night, true);
      this.modelObjectUrl = URL.createObjectURL(model);
      const modelSource = `${this.modelObjectUrl}#model.glb`;
      this.loadEvents = new AbortController();
      const signal = this.loadEvents.signal;
      element.addEventListener('load', async event => {
        if (!current() || event.detail?.url !== modelSource) return;
        await element.updateComplete;
        if (!current() || !element.loaded) return;
        this.frame = requestAnimationFrame(() => {
          if (current() && element.src === modelSource && element.loaded) this.commit(element, index, id);
        });
      }, {signal});
      element.addEventListener('error', event => {
        if (event.detail?.type === 'loadfailure' && current() && element.src === modelSource) this.fail(index);
      }, {signal});
      customElements.get('model-viewer').modelCacheSize = 1;
      element.dataset.modelSource = source;
      element.src = modelSource;
      if (!element.isConnected) this.host.append(element);
      this.update();
    } catch {
      if (current()) this.fail(index);
    }
  }

  commit(element, index, id) {
    clearTimeout(this.slowTimer);
    clearTimeout(this.failureTimer);
    this.loadEvents?.abort();
    this.loadEvents = null;
    this.releaseModelUrl();
    element.resetTurntableRotation();
    element.jumpCameraToGoal();
    const animations = element.availableAnimations;
    element.animationName = animations.find(name => /^idle$/i.test(name)) || animations[0];
    element.animationCrossfadeDuration = 0;
    element.currentTime = 0;
    const changed = this.owner.index !== index;
    const announce = changed && !this.pendingFromTour;
    this.viewerIndex = index;
    this.clearDwell();
    this.pendingIndex = null;
    this.pendingFromTour = false;
    this.ready = true;
    this.message = '';
    this.owner.showStableStage(index);
    this.update(announce);
    if (changed) this.revealIncoming();
    else this.clearSnapshot();
    this.scheduleDwell();
    this.root.dispatchEvent(new CustomEvent('avatar-3d:ready', {detail: {id, index}}));
  }

  fail(index) {
    const id = this.owner.stages[index].id;
    this.attempts.set(id, (this.attempts.get(id) || 0) + 1);
    const announce = this.owner.index !== index && !this.pendingFromTour;
    this.dispose();
    this.failed = true;
    this.message = 'error';
    this.owner.showStableStage(index);
    this.update(announce);
  }

  update(announce = false) {
    this.root.dataset.representation = this.mode;
    this.root.dataset.modelReady = String(this.ready);
    if (this.pendingIndex === null) delete this.root.dataset.modelPending;
    else this.root.dataset.modelPending = String(this.pendingIndex);
    this.root.querySelectorAll('[data-evolution-mode]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.evolutionMode === this.mode)));
    this.tools.hidden = this.mode !== '3d';
    const reduced = this.owner.reducedMotionQuery.matches;
    const operable = this.ready && this.viewerIndex !== null && this.active;
    if (this.mode === '3d') {
      this.hint.textContent = this.t(reduced ? 'help' : 'react');
      this.hint.hidden = this.view !== 'body';
      this.viewButtons.forEach(button => {
        const view = button.dataset.evolutionView;
        button.disabled = !this.ready;
        button.setAttribute('aria-disabled', String(!operable));
        button.setAttribute('aria-pressed', String(view === 'night' ? this.night : view === this.view));
        button.querySelector('span').textContent = this.t(view === 'detail' ? `detail-${this.stage.id}` : view);
      });
    }
    this.owner.canvas?.setAttribute('role', this.mode === '3d' ? 'group' : 'img');
    const focused = this.viewer && document.activeElement === this.viewer;
    this.host.setAttribute('aria-hidden', String(!this.ready && !focused));
    if (this.viewer) {
      this.viewer.setAttribute('aria-disabled', String(!operable));
      if (operable || focused) {
        this.viewer.removeAttribute('aria-hidden');
        this.viewer.removeAttribute('tabindex');
      } else {
        this.viewer.setAttribute('aria-hidden', 'true');
        this.viewer.setAttribute('tabindex', '-1');
      }
      this.viewer.alt = this.t('viewer').replace('{title}', this.owner.locale === 'es' ? this.stage.titleEs : this.stage.title);
      if (this.viewer.dataset.locale !== this.owner.locale || this.viewer.dataset.reduced !== String(reduced)) {
        const a11y = {'interaction-prompt': this.t('keyboardHelp') + (reduced ? '' : ` ${this.t('keyReaction')}`)};
        for (const direction of ['front', 'right', 'back', 'left']) {
          for (const elevation of ['', 'upper-', 'lower-']) {
            a11y[elevation + direction] = this.t(elevation === 'upper-' ? 'viewAbove' : elevation === 'lower-' ? 'viewBelow' : 'viewPosition')
              .replace('{direction}', this.t(`camera${direction[0].toUpperCase()}${direction.slice(1)}`));
          }
        }
        this.viewer.a11y = a11y;
        this.viewer.dataset.locale = this.owner.locale;
        this.viewer.dataset.reduced = String(reduced);
      }
    }
    this.updateMotion();
    if (this.status) this.status.textContent = this.message ? this.t(this.message) : '';
    if (this.retryButton) this.retryButton.hidden = !this.failed;
    this.owner.render(announce);
  }

  updateMotion() {
    if (!this.viewer) return;
    const animating = this.ready && this.viewerIndex !== null && this.canRunTour && this.viewer.availableAnimations.length > 0;
    if (animating && this.viewer.paused) this.viewer.play();
    if (!animating && !this.viewer.paused) this.viewer.pause();
  }
}
