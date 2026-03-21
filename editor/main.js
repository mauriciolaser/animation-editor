export const CANVAS_WIDTH = 1920;
export const CANVAS_HEIGHT = 1080;
export const CANVAS_ASPECT = '16:9';

const DOCUMENT_VERSION = 2;
const MIN_SIZE = 10;
const DEFAULT_GRID = 10;
const HANDLE_SIZE = 10;
const DEFAULT_INSTANCE = {
  width: 260,
  height: 160,
  x: 120,
  y: 120,
  rotation: 0,
  z: 0,
  color: '#e8bf52',
  notes: '',
};

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function toInt(value, fallback = 0) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Math.round(numeric) : fallback;
}

function padId(value) {
  return String(value).padStart(3, '0');
}

function resolveLocale(object, path, fallback = '') {
  const value = String(path || '')
    .split('.')
    .reduce((acc, key) => (acc && Object.prototype.hasOwnProperty.call(acc, key) ? acc[key] : undefined), object);
  return typeof value === 'string' ? value : fallback;
}

function sequenceName(index, ui = {}) {
  return `${resolveLocale(ui, 'sequencePrefix', 'Sequence')} ${padId(index)}`;
}

function frameName(index, ui = {}) {
  return `${resolveLocale(ui, 'framePrefix', 'Frame')} ${padId(index)}`;
}

function instanceLabel(index, ui = {}) {
  return `${resolveLocale(ui, 'instancePrefix', 'Instance')} ${padId(index)}`;
}

function duplicateName(name, ui = {}) {
  return `${name} ${resolveLocale(ui, 'copySuffix', 'Copy')}`.trim();
}

function makeFrame(index = 1, ui = {}) {
  return { id: `frame_${padId(index)}`, name: frameName(index, ui), instances: [] };
}

function makeSequence(index = 1, ui = {}) {
  return { id: `sequence_${padId(index)}`, name: sequenceName(index, ui), frames: [makeFrame(1, ui)] };
}

export function createBlankDocument(ui = {}) {
  return {
    version: DOCUMENT_VERSION,
    canvas: { width: CANVAS_WIDTH, height: CANVAS_HEIGHT, aspect: CANVAS_ASPECT },
    sequences: [makeSequence(1, ui)],
  };
}

function sanitizeInstance(instance, index) {
  const item = instance && typeof instance === 'object' ? instance : {};
  const id = String(item.id || `instance_${padId(index + 1)}`);
  const width = clamp(toInt(item.width, DEFAULT_INSTANCE.width), MIN_SIZE, CANVAS_WIDTH);
  const height = clamp(toInt(item.height, DEFAULT_INSTANCE.height), MIN_SIZE, CANVAS_HEIGHT);
  const x = clamp(toInt(item.x, DEFAULT_INSTANCE.x), 0, CANVAS_WIDTH - width);
  const y = clamp(toInt(item.y, DEFAULT_INSTANCE.y), 0, CANVAS_HEIGHT - height);
  return {
    id,
    label: String(item.label || id),
    notes: String(item.notes || ''),
    x,
    y,
    width,
    height,
    rotation: toInt(item.rotation, 0),
    z: toInt(item.z, 0),
    color: String(item.color || DEFAULT_INSTANCE.color),
    _order: index + 1,
  };
}

function normalizeFrame(frame, index, ui = {}) {
  const item = frame && typeof frame === 'object' ? frame : {};
  const instances = Array.isArray(item.instances) ? item.instances.map(sanitizeInstance) : [];
  return {
    id: String(item.id || `frame_${padId(index + 1)}`),
    name: String(item.name || frameName(index + 1, ui)),
    instances,
  };
}

function normalizeSequence(sequence, index, ui = {}) {
  const item = sequence && typeof sequence === 'object' ? sequence : {};
  const incomingFrames = Array.isArray(item.frames) && item.frames.length ? item.frames : [makeFrame(index + 1, ui)];
  return {
    id: String(item.id || `sequence_${padId(index + 1)}`),
    name: String(item.name || sequenceName(index + 1, ui)),
    frames: incomingFrames.map((frame, frameIndex) => normalizeFrame(frame, frameIndex, ui)),
  };
}

function migrateLegacyDocument(doc, ui = {}) {
  const base = createBlankDocument(ui);
  base.sequences[0].frames[0].instances = Array.isArray(doc?.instances) ? doc.instances.map(sanitizeInstance) : [];
  return base;
}

export function normalizeAnimationDocument(doc, ui = {}) {
  const incoming = doc && typeof doc === 'object' ? doc : {};
  if (Array.isArray(incoming.instances) && !Array.isArray(incoming.sequences)) {
    return migrateLegacyDocument(incoming, ui);
  }

  const sequences = Array.isArray(incoming.sequences) && incoming.sequences.length
    ? incoming.sequences.map((sequence, index) => normalizeSequence(sequence, index, ui))
    : createBlankDocument(ui).sequences;

  return {
    version: DOCUMENT_VERSION,
    canvas: { width: CANVAS_WIDTH, height: CANVAS_HEIGHT, aspect: CANVAS_ASPECT },
    sequences,
  };
}

function getCenter(instance) {
  return { x: instance.x + instance.width / 2, y: instance.y + instance.height / 2 };
}

function rotatePoint(point, center, angle) {
  const dx = point.x - center.x;
  const dy = point.y - center.y;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return { x: center.x + dx * cos - dy * sin, y: center.y + dx * sin + dy * cos };
}

function getCorners(instance) {
  const center = getCenter(instance);
  const angle = (instance.rotation || 0) * Math.PI / 180;
  return [
    { x: instance.x, y: instance.y },
    { x: instance.x + instance.width, y: instance.y },
    { x: instance.x + instance.width, y: instance.y + instance.height },
    { x: instance.x, y: instance.y + instance.height },
  ].map((point) => rotatePoint(point, center, angle));
}

function getBounds(instance) {
  const corners = getCorners(instance);
  const xs = corners.map((point) => point.x);
  const ys = corners.map((point) => point.y);
  return {
    minX: Math.min(...xs),
    minY: Math.min(...ys),
    maxX: Math.max(...xs),
    maxY: Math.max(...ys),
  };
}

function angleFromCenter(point, center) {
  return Math.atan2(point.y - center.y, point.x - center.x);
}

function rotateVector(vector, angle) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return {
    x: vector.x * cos - vector.y * sin,
    y: vector.x * sin + vector.y * cos,
  };
}

export function createEditor({ onDocumentChange, ui: initialUi = {} } = {}) {
  const canvas = document.getElementById('editorCanvas');
  const ctx = canvas.getContext('2d');
  const gridInput = document.getElementById('gridInput');
  const transformModeBtn = document.getElementById('transformModeBtn');
  const rotateModeBtn = document.getElementById('rotateModeBtn');
  const undoBtn = document.getElementById('undoBtn');
  const redoBtn = document.getElementById('redoBtn');
  const createBtn = document.getElementById('createBtn');
  const deleteBtn = document.getElementById('deleteBtn');
  const importBtn = document.getElementById('importBtn');
  const importTextBtn = document.getElementById('importTextBtn');
  const importFileInput = document.getElementById('importFileInput');
  const exportBtn = document.getElementById('exportBtn');
  const copyBtn = document.getElementById('copyBtn');
  const createSequenceBtn = document.getElementById('createSequenceBtn');
  const duplicateSequenceBtn = document.getElementById('duplicateSequenceBtn');
  const deleteSequenceBtn = document.getElementById('deleteSequenceBtn');
  const moveSequenceUpBtn = document.getElementById('moveSequenceUpBtn');
  const moveSequenceDownBtn = document.getElementById('moveSequenceDownBtn');
  const createFrameBtn = document.getElementById('createFrameBtn');
  const duplicateFrameBtn = document.getElementById('duplicateFrameBtn');
  const deleteFrameBtn = document.getElementById('deleteFrameBtn');
  const moveFrameUpBtn = document.getElementById('moveFrameUpBtn');
  const moveFrameDownBtn = document.getElementById('moveFrameDownBtn');
  const sortAscBtn = document.getElementById('sortAscBtn');
  const sequenceList = document.getElementById('sequenceList');
  const frameList = document.getElementById('frameList');
  const statusText = document.getElementById('statusText');
  const selectionInfo = document.getElementById('selectionInfo');
  const labelInput = document.getElementById('labelInput');
  const notesInput = document.getElementById('notesInput');
  const xInput = document.getElementById('xInput');
  const yInput = document.getElementById('yInput');
  const widthInput = document.getElementById('widthInput');
  const heightInput = document.getElementById('heightInput');
  const rotationInput = document.getElementById('rotationInput');
  const zInput = document.getElementById('zInput');
  const colorInput = document.getElementById('colorInput');
  const bringForwardBtn = document.getElementById('bringForwardBtn');
  const sendBackwardBtn = document.getElementById('sendBackwardBtn');
  const layerList = document.getElementById('layerList');
  const canvasMeta = document.getElementById('canvasMeta');
  const sequenceMeta = document.getElementById('sequenceMeta');
  const frameMeta = document.getElementById('frameMeta');
  const instanceCountMeta = document.getElementById('instanceCountMeta');
  const selectionMeta = document.getElementById('selectionMeta');
  const importTextModal = document.getElementById('importTextModal');
  const importTextArea = document.getElementById('importTextArea');
  const importTextConfirmBtn = document.getElementById('importTextConfirmBtn');
  const importTextCancelBtn = document.getElementById('importTextCancelBtn');

  let ui = initialUi;
  const state = {
    grid: Number(gridInput?.value) || DEFAULT_GRID,
    interactionMode: 'transform',
    document: createBlankDocument(initialUi),
    selectedSequenceId: 'sequence_001',
    selectedFrameId: 'frame_001',
    selectedId: null,
    drag: null,
    nextIds: { sequence: 2, frame: 2, instance: 1 },
    history: {
      undoStack: [],
      redoStack: [],
      isApplying: false,
    },
  };

  function fmt(template, values = {}) {
    return String(template || '').replace(/\{(\w+)\}/g, (_, key) => (values[key] ?? ''));
  }

  function tr(path, fallback = '') {
    return resolveLocale(ui, path, fallback);
  }

  function setStatus(text) {
    statusText.textContent = text;
  }

  function setLocale(nextUi) {
    ui = nextUi || ui;
    syncUi();
  }

  function setInteractionMode(mode, options = {}) {
    const nextMode = mode === 'rotate' ? 'rotate' : 'transform';
    if (state.interactionMode === nextMode) return;
    state.interactionMode = nextMode;
    if (!options.silent) {
      setStatus(nextMode === 'rotate'
        ? tr('status.modeRotate', 'Rotate mode active.')
        : tr('status.modeTransform', 'Transform mode active.'));
    }
    syncUi();
  }

  function syncInteractionModeButtons() {
    [transformModeBtn, rotateModeBtn].forEach((button) => {
      if (!button) return;
      const isActive = button.dataset.toolMode === state.interactionMode;
      button.classList.toggle('is-active', isActive);
      button.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });
  }

  function syncHistoryButtons() {
    if (undoBtn) undoBtn.disabled = state.history.undoStack.length === 0;
    if (redoBtn) redoBtn.disabled = state.history.redoStack.length === 0;
  }

  function getGridSize() {
    return Math.max(2, Number(state.grid) || DEFAULT_GRID);
  }

  function snap(value) {
    return Math.round(value / getGridSize()) * getGridSize();
  }

  function getCanvasScale() {
    return canvas.width / CANVAS_WIDTH;
  }

  function getSelectedSequence() {
    return state.document.sequences.find((sequence) => sequence.id === state.selectedSequenceId) || null;
  }

  function getSelectedFrame() {
    const sequence = getSelectedSequence();
    return sequence?.frames.find((frame) => frame.id === state.selectedFrameId) || null;
  }

  function getCurrentInstances() {
    return getSelectedFrame()?.instances || [];
  }

  function getSelectedInstance() {
    return getCurrentInstances().find((instance) => instance.id === state.selectedId) || null;
  }

  function getSortedInstancesAsc() {
    return [...getCurrentInstances()].sort((a, b) => {
      if (a.z !== b.z) return a.z - b.z;
      return a._order - b._order;
    });
  }

  function updateNextIds() {
    let maxSequence = 0;
    let maxFrame = 0;
    let maxInstance = 0;

    state.document.sequences.forEach((sequence) => {
      const sequenceMatch = /sequence_(\d+)/.exec(sequence.id);
      if (sequenceMatch) maxSequence = Math.max(maxSequence, Number(sequenceMatch[1]));

      sequence.frames.forEach((frame) => {
        const frameMatch = /frame_(\d+)/.exec(frame.id);
        if (frameMatch) maxFrame = Math.max(maxFrame, Number(frameMatch[1]));

        frame.instances.forEach((instance) => {
          const instanceMatch = /instance_(\d+)/.exec(instance.id);
          if (instanceMatch) maxInstance = Math.max(maxInstance, Number(instanceMatch[1]));
        });
      });
    });

    state.nextIds = {
      sequence: maxSequence + 1,
      frame: maxFrame + 1,
      instance: maxInstance + 1,
    };
  }

  function exportFrame(frame) {
    return {
      id: frame.id,
      name: frame.name,
      instances: [...frame.instances]
        .sort((a, b) => {
          if (a.z !== b.z) return a.z - b.z;
          return a._order - b._order;
        })
        .map(({ _order, ...instance }) => ({ ...instance })),
    };
  }

  function exportDocument() {
    return {
      version: DOCUMENT_VERSION,
      canvas: { width: CANVAS_WIDTH, height: CANVAS_HEIGHT, aspect: CANVAS_ASPECT },
      sequences: state.document.sequences.map((sequence) => ({
        id: sequence.id,
        name: sequence.name,
        frames: sequence.frames.map(exportFrame),
      })),
    };
  }

  function emitChange() {
    if (typeof onDocumentChange === 'function') {
      onDocumentChange(exportDocument());
    }
  }

  function selectSequence(sequenceId) {
    const sequence = state.document.sequences.find((item) => item.id === sequenceId);
    if (!sequence) return;
    state.selectedSequenceId = sequence.id;
    state.selectedFrameId = sequence.frames[0]?.id || null;
    state.selectedId = sequence.frames[0]?.instances[0]?.id || null;
  }

  function selectFrame(frameId) {
    const frame = getSelectedSequence()?.frames.find((item) => item.id === frameId);
    if (!frame) return;
    state.selectedFrameId = frame.id;
    state.selectedId = frame.instances[0]?.id || null;
  }

  function openImportTextModal() {
    importTextArea.value = '';
    importTextModal.classList.remove('is-hidden');
    importTextModal.setAttribute('aria-hidden', 'false');
    importTextArea.focus();
  }

  function closeImportTextModal() {
    importTextModal.classList.add('is-hidden');
    importTextModal.setAttribute('aria-hidden', 'true');
  }

  function drawGrid(scale) {
    const grid = getGridSize();
    ctx.save();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.08)';
    ctx.lineWidth = 1;

    for (let x = 0; x <= CANVAS_WIDTH; x += grid) {
      ctx.beginPath();
      ctx.moveTo(x * scale, 0);
      ctx.lineTo(x * scale, CANVAS_HEIGHT * scale);
      ctx.stroke();
    }

    for (let y = 0; y <= CANVAS_HEIGHT; y += grid) {
      ctx.beginPath();
      ctx.moveTo(0, y * scale);
      ctx.lineTo(CANVAS_WIDTH * scale, y * scale);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawCanvasFrame(scale) {
    ctx.save();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.18)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, CANVAS_WIDTH * scale - 2, CANVAS_HEIGHT * scale - 2);
    ctx.restore();
  }

  function drawHandles(instance, scale) {
    const half = HANDLE_SIZE / 2;
    const handles = getCorners(instance).map((corner) => ({
      x: corner.x * scale,
      y: corner.y * scale,
    }));

    ctx.save();
    ctx.fillStyle = state.interactionMode === 'rotate' ? 'rgba(60, 130, 246, 0.95)' : 'rgba(232, 191, 82, 0.98)';
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.22)';
    ctx.lineWidth = 1;
    handles.forEach((handle) => {
      ctx.beginPath();
      if (state.interactionMode === 'rotate') {
        ctx.arc(handle.x, handle.y, half, 0, Math.PI * 2);
      } else {
        ctx.rect(handle.x - half, handle.y - half, HANDLE_SIZE, HANDLE_SIZE);
      }
      ctx.fill();
      ctx.stroke();
    });
    ctx.restore();
  }

  function drawSelectionBox(instance, scale) {
    const corners = getCorners(instance).map((corner) => ({
      x: corner.x * scale,
      y: corner.y * scale,
    }));

    ctx.save();
    ctx.strokeStyle = 'rgba(60, 130, 246, 0.95)';
    ctx.setLineDash([8, 5]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(corners[0].x, corners[0].y);
    corners.slice(1).forEach((corner) => ctx.lineTo(corner.x, corner.y));
    ctx.closePath();
    ctx.stroke();
    ctx.restore();

    drawHandles(instance, scale);
  }

  function drawInstance(instance, isSelected, scale) {
    const center = getCenter(instance);
    const width = instance.width * scale;
    const height = instance.height * scale;
    const angle = (instance.rotation || 0) * Math.PI / 180;

    ctx.save();
    ctx.translate(center.x * scale, center.y * scale);
    ctx.rotate(angle);
    ctx.fillStyle = instance.color || DEFAULT_INSTANCE.color;
    ctx.strokeStyle = isSelected ? 'rgba(60, 130, 246, 0.95)' : 'rgba(0, 0, 0, 0.42)';
    ctx.lineWidth = isSelected ? 2 : 1;
    ctx.fillRect(-width / 2, -height / 2, width, height);
    ctx.strokeRect(-width / 2, -height / 2, width, height);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
    ctx.font = `${Math.max(12, 14 * scale)}px sans-serif`;
    ctx.fillText(instance.label || instance.id, -width / 2 + 8, -height / 2 + 20);
    ctx.fillText(`#${instance.z} · ${instance.rotation || 0}deg`, -width / 2 + 8, Math.min(height / 2 - 10, -height / 2 + 38));
    ctx.restore();

    if (isSelected) {
      drawSelectionBox(instance, scale);
    }
  }

  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const scale = getCanvasScale();
    drawGrid(scale);
    drawCanvasFrame(scale);
    getSortedInstancesAsc().forEach((instance) => {
      drawInstance(instance, instance.id === state.selectedId, scale);
    });
  }

  function resizeCanvas() {
    const wrapper = canvas.parentElement;
    const maxWidth = Math.max(320, wrapper.clientWidth - 28);
    const maxHeight = Math.max(240, window.innerHeight - 320);
    const scale = Math.min(maxWidth / CANVAS_WIDTH, maxHeight / CANVAS_HEIGHT, 1);
    canvas.width = Math.round(CANVAS_WIDTH * scale);
    canvas.height = Math.round(CANVAS_HEIGHT * scale);
    canvas.style.width = `${canvas.width}px`;
    canvas.style.height = `${canvas.height}px`;
    draw();
  }

  function updateMeta() {
    const sequence = getSelectedSequence();
    const frame = getSelectedFrame();
    const selected = getSelectedInstance();

    canvasMeta.textContent = `${tr('meta.canvasPrefix', 'Canvas:')} ${CANVAS_WIDTH} x ${CANVAS_HEIGHT}`;
    sequenceMeta.textContent = sequence
      ? `${tr('meta.sequencePrefix', 'Sequence:')} ${sequence.name}`
      : tr('meta.sequenceNone', 'Sequence: none');
    frameMeta.textContent = frame
      ? `${tr('meta.framePrefix', 'Frame:')} ${frame.name}`
      : tr('meta.frameNone', 'Frame: none');
    instanceCountMeta.textContent = `${tr('meta.instancePrefix', 'Instances:')} ${getCurrentInstances().length}`;
    selectionMeta.textContent = selected
      ? `${tr('meta.selectedPrefix', 'Selected:')} ${selected.label || selected.id}`
      : tr('meta.selectedNone', 'Selected: none');
  }

  function summarizeNotes(notes) {
    const clean = String(notes || '').replace(/\s+/g, ' ').trim();
    if (!clean) return '-';
    return clean.length <= 60 ? clean : `${clean.slice(0, 57)}...`;
  }

  function updateSelectionInfo() {
    const selected = getSelectedInstance();
    const values = selected
      ? [
        selected.id,
        selected.label,
        summarizeNotes(selected.notes),
        selected.color,
        selected.x,
        selected.y,
        selected.width,
        selected.height,
        selected.rotation || 0,
        selected.z,
      ]
      : ['-', '-', '-', '-', '-', '-', '-', '-', '-', '-'];
    const cells = selectionInfo.querySelectorAll('div');
    for (let index = 0; index < cells.length; index += 2) {
      cells[index + 1].textContent = String(values[index / 2] ?? '-');
    }
  }

  function setInputsDisabled(disabled) {
    [
      labelInput,
      notesInput,
      xInput,
      yInput,
      widthInput,
      heightInput,
      rotationInput,
      zInput,
      colorInput,
      deleteBtn,
      bringForwardBtn,
      sendBackwardBtn,
    ].forEach((element) => {
      element.disabled = disabled;
    });
  }

  function updatePropertyInputs() {
    const selected = getSelectedInstance();
    setInputsDisabled(!selected);

    if (!selected) {
      labelInput.value = '';
      notesInput.value = '';
      xInput.value = '';
      yInput.value = '';
      widthInput.value = '';
      heightInput.value = '';
      rotationInput.value = '';
      zInput.value = '';
      colorInput.value = DEFAULT_INSTANCE.color;
      return;
    }

    labelInput.value = selected.label;
    notesInput.value = selected.notes || '';
    xInput.value = String(selected.x);
    yInput.value = String(selected.y);
    widthInput.value = String(selected.width);
    heightInput.value = String(selected.height);
    rotationInput.value = String(selected.rotation || 0);
    zInput.value = String(selected.z);
    colorInput.value = selected.color || DEFAULT_INSTANCE.color;
  }

  function renderSequenceList() {
    sequenceList.innerHTML = '';
    state.document.sequences.forEach((sequence) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = `timeline-item${sequence.id === state.selectedSequenceId ? ' is-selected' : ''}`;

      const title = document.createElement('div');
      title.className = 'timeline-title';
      title.textContent = sequence.name;

      const subtitle = document.createElement('div');
      subtitle.className = 'timeline-subtitle';
      subtitle.textContent = fmt(tr('sequenceSummary', '{count} frames'), { count: sequence.frames.length });

      item.appendChild(title);
      item.appendChild(subtitle);
      item.addEventListener('click', () => {
        selectSequence(sequence.id);
        setStatus(fmt(tr('status.sequenceSelected', 'Sequence selected: {name}'), { name: sequence.name }));
        syncUi();
      });
      sequenceList.appendChild(item);
    });
  }

  function renderFrameList() {
    frameList.innerHTML = '';
    const frames = getSelectedSequence()?.frames || [];
    frames.forEach((frame, index) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = `timeline-item${frame.id === state.selectedFrameId ? ' is-selected' : ''}`;

      const title = document.createElement('div');
      title.className = 'timeline-title';
      title.textContent = frame.name;

      const subtitle = document.createElement('div');
      subtitle.className = 'timeline-subtitle';
      subtitle.textContent = fmt(tr('frameSummary', 'Index {index} · {count} instances'), {
        index: index + 1,
        count: frame.instances.length,
      });

      item.appendChild(title);
      item.appendChild(subtitle);
      item.addEventListener('click', () => {
        selectFrame(frame.id);
        setStatus(fmt(tr('status.frameSelected', 'Frame selected: {name}'), { name: frame.name }));
        syncUi();
      });
      frameList.appendChild(item);
    });
  }

  function renderLayerList() {
    layerList.innerHTML = '';
    const instances = [...getSortedInstancesAsc()].reverse();
    if (!instances.length) {
      const empty = document.createElement('div');
      empty.className = 'hint';
      empty.textContent = tr('layers.empty', 'There are no instances yet. Create one to get started.');
      layerList.appendChild(empty);
      return;
    }

    instances.forEach((instance) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = `layer-item${instance.id === state.selectedId ? ' is-selected' : ''}`;

      const main = document.createElement('div');
      main.className = 'layer-main';

      const title = document.createElement('div');
      title.className = 'layer-title';
      title.textContent = instance.label || instance.id;

      const subtitle = document.createElement('div');
      subtitle.className = 'layer-subtitle';
      subtitle.textContent = `${instance.id} · (${instance.x}, ${instance.y}) · ${instance.width}x${instance.height}`;

      const badge = document.createElement('span');
      badge.className = 'badge layer-badge';

      const colorChip = document.createElement('span');
      colorChip.className = 'color-chip';
      colorChip.style.background = instance.color || DEFAULT_INSTANCE.color;

      const badgeText = document.createElement('span');
      badgeText.textContent = `z ${instance.z}`;

      badge.appendChild(colorChip);
      badge.appendChild(badgeText);
      main.appendChild(title);
      main.appendChild(subtitle);
      item.appendChild(main);
      item.appendChild(badge);
      item.addEventListener('click', () => {
        state.selectedId = instance.id;
        setStatus(fmt(tr('status.selected', 'Selected {id}'), { id: instance.id }));
        syncUi();
      });
      layerList.appendChild(item);
    });
  }

  function syncUi() {
    syncInteractionModeButtons();
    syncHistoryButtons();
    updateMeta();
    updateSelectionInfo();
    updatePropertyInputs();
    renderSequenceList();
    renderFrameList();
    renderLayerList();
    draw();
  }

  function getMousePos(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function getHandleOppositeName(handle) {
    return {
      nw: 'se',
      ne: 'sw',
      se: 'nw',
      sw: 'ne',
    }[handle] || 'se';
  }

  function getHandleCursor(handle) {
    return handle === 'nw' || handle === 'se' ? 'nwse-resize' : 'nesw-resize';
  }

  function hitTestHandle(instance, mouse, scale) {
    const half = HANDLE_SIZE / 2;
    const handleNames = ['nw', 'ne', 'se', 'sw'];
    const handles = getCorners(instance).map((corner, index) => ({
      name: handleNames[index],
      x: corner.x * scale,
      y: corner.y * scale,
    }));

    return handles.find((handle) => (
      mouse.x >= handle.x - half &&
      mouse.x <= handle.x + half &&
      mouse.y >= handle.y - half &&
      mouse.y <= handle.y + half
    )) || null;
  }

  function hitTestRect(instance, mouse, scale) {
    const point = { x: mouse.x / scale, y: mouse.y / scale };
    const center = getCenter(instance);
    const local = rotatePoint(point, center, -((instance.rotation || 0) * Math.PI / 180));
    return (
      local.x >= instance.x &&
      local.x <= instance.x + instance.width &&
      local.y >= instance.y &&
      local.y <= instance.y + instance.height
    );
  }

  function findTopmostInstanceAt(mouse) {
    const scale = getCanvasScale();
    const sorted = [...getSortedInstancesAsc()].reverse();

    for (const instance of sorted) {
      const handle = hitTestHandle(instance, mouse, scale);
      if (handle) return { instance, mode: state.interactionMode, handle: handle.name };
    }

    for (const instance of sorted) {
      if (hitTestRect(instance, mouse, scale)) {
        return { instance, mode: 'move', handle: null };
      }
    }

    return null;
  }

  function startDrag(instance, mode, handle, mouse) {
    const oppositeHandle = getHandleOppositeName(handle);
    const corners = getCorners(instance);
    const handleNames = ['nw', 'ne', 'se', 'sw'];
    const anchorPoint = handle
      ? corners[handleNames.indexOf(oppositeHandle)]
      : null;

    state.drag = {
      instanceId: instance.id,
      mode,
      handle,
      startMouse: mouse,
      startRect: { x: instance.x, y: instance.y, width: instance.width, height: instance.height },
      startRotation: instance.rotation || 0,
      startAngle: angleFromCenter(
        { x: mouse.x / getCanvasScale(), y: mouse.y / getCanvasScale() },
        getCenter(instance),
      ),
      anchorPoint,
      scale: getCanvasScale(),
      historyBefore: beginHistoryCapture(),
    };
  }

  function createSelectionSnapshot() {
    return {
      selectedSequenceId: state.selectedSequenceId,
      selectedFrameId: state.selectedFrameId,
      selectedId: state.selectedId,
    };
  }

  function createHistoryEntry() {
    return {
      document: exportDocument(),
      selection: createSelectionSnapshot(),
    };
  }

  function historyEntryKey(entry) {
    return JSON.stringify(entry);
  }

  function beginHistoryCapture() {
    if (state.history.isApplying) return null;
    return createHistoryEntry();
  }

  function finalizeHistoryCapture(before) {
    if (!before || state.history.isApplying) return;
    const after = createHistoryEntry();
    if (historyEntryKey(before) === historyEntryKey(after)) return;
    state.history.undoStack.push(before);
    if (state.history.undoStack.length > 100) {
      state.history.undoStack.shift();
    }
    state.history.redoStack = [];
  }

  function restoreSelection(selection = {}) {
    const sequence = state.document.sequences.find((item) => item.id === selection.selectedSequenceId) || state.document.sequences[0] || null;
    state.selectedSequenceId = sequence?.id || null;

    const frame = sequence?.frames.find((item) => item.id === selection.selectedFrameId) || sequence?.frames[0] || null;
    state.selectedFrameId = frame?.id || null;

    const instance = frame?.instances.find((item) => item.id === selection.selectedId) || frame?.instances[0] || null;
    state.selectedId = instance?.id || null;
  }

  function applyHistoryEntry(entry, status) {
    state.history.isApplying = true;
    state.document = normalizeAnimationDocument(entry?.document, ui);
    updateNextIds();
    restoreSelection(entry?.selection);
    state.history.isApplying = false;
    setStatus(status);
    syncUi();
    emitChange();
  }

  function undo() {
    if (!state.history.undoStack.length) {
      setStatus(tr('status.nothingToUndo', 'There are no changes to undo.'));
      syncUi();
      return;
    }

    const current = createHistoryEntry();
    const previous = state.history.undoStack.pop();
    state.history.redoStack.push(current);
    applyHistoryEntry(previous, tr('status.undoApplied', 'Change undone.'));
  }

  function redo() {
    if (!state.history.redoStack.length) {
      setStatus(tr('status.nothingToRedo', 'There are no changes to redo.'));
      syncUi();
      return;
    }

    const current = createHistoryEntry();
    const next = state.history.redoStack.pop();
    state.history.undoStack.push(current);
    applyHistoryEntry(next, tr('status.redoApplied', 'Change restored.'));
  }

  function updateResizeDrag(instance, drag, mouse) {
    const angle = (drag.startRotation || 0) * Math.PI / 180;
    const anchor = drag.anchorPoint;
    if (!anchor || !drag.handle) return;

    const pointer = { x: mouse.x / drag.scale, y: mouse.y / drag.scale };
    const localPointer = rotatePoint(pointer, anchor, -angle);

    let width = drag.startRect.width;
    let height = drag.startRect.height;

    if (drag.handle === 'nw' || drag.handle === 'sw') {
      width = snap(anchor.x - localPointer.x);
    } else {
      width = snap(localPointer.x - anchor.x);
    }

    if (drag.handle === 'nw' || drag.handle === 'ne') {
      height = snap(anchor.y - localPointer.y);
    } else {
      height = snap(localPointer.y - anchor.y);
    }

    width = clamp(width, MIN_SIZE, CANVAS_WIDTH);
    height = clamp(height, MIN_SIZE, CANVAS_HEIGHT);

    const anchorVectorByHandle = {
      nw: { x: -width / 2, y: -height / 2 },
      ne: { x: width / 2, y: -height / 2 },
      se: { x: width / 2, y: height / 2 },
      sw: { x: -width / 2, y: height / 2 },
    };
    const anchorVector = anchorVectorByHandle[getHandleOppositeName(drag.handle)];
    const rotatedAnchorVector = rotateVector(anchorVector, angle);
    const center = {
      x: anchor.x - rotatedAnchorVector.x,
      y: anchor.y - rotatedAnchorVector.y,
    };

    instance.width = width;
    instance.height = height;
    instance.x = clamp(snap(center.x - width / 2), 0, CANVAS_WIDTH - width);
    instance.y = clamp(snap(center.y - height / 2), 0, CANVAS_HEIGHT - height);
  }

  function updateDrag(mouse) {
    if (!state.drag) return;
    const instance = getSelectedInstance();
    if (!instance) return;

    const { startMouse, startRect, mode, scale, startRotation, startAngle } = state.drag;
    const deltaX = (mouse.x - startMouse.x) / scale;
    const deltaY = (mouse.y - startMouse.y) / scale;

    if (mode === 'move') {
      instance.x = clamp(snap(startRect.x + deltaX), 0, CANVAS_WIDTH - instance.width);
      instance.y = clamp(snap(startRect.y + deltaY), 0, CANVAS_HEIGHT - instance.height);
    }

    if (mode === 'rotate') {
      const center = getCenter(instance);
      const currentAngle = angleFromCenter({ x: mouse.x / scale, y: mouse.y / scale }, center);
      const nextRotation = startRotation + ((currentAngle - startAngle) * 180 / Math.PI);
      instance.rotation = Math.round(nextRotation);
    }

    if (mode === 'transform') {
      updateResizeDrag(instance, state.drag, mouse);
    }

    updateSelectionInfo();
    updatePropertyInputs();
    renderLayerList();
    draw();
  }

  function stopDrag() {
    if (!state.drag) return;
    const historyBefore = state.drag.historyBefore;
    state.drag = null;
    setStatus(tr('status.changesReady', 'Changes ready to export.'));
    finalizeHistoryCapture(historyBefore);
    syncUi();
    emitChange();
  }

  function updateCanvasCursor(mouse) {
    if (state.drag?.mode === 'rotate') {
      canvas.style.cursor = 'grabbing';
      return;
    }

    if (state.drag?.mode === 'move' || state.drag?.mode === 'transform') {
      canvas.style.cursor = 'grabbing';
      return;
    }

    const hit = findTopmostInstanceAt(mouse);
    if (!hit) {
      canvas.style.cursor = 'default';
      return;
    }

    if (hit.handle && hit.mode === 'transform') {
      canvas.style.cursor = getHandleCursor(hit.handle);
      return;
    }

    canvas.style.cursor = hit.mode === 'rotate' ? 'grab' : 'move';
  }

  function createSequence() {
    const historyBefore = beginHistoryCapture();
    const next = state.nextIds.sequence;
    state.nextIds.sequence += 1;
    const sequence = {
      id: `sequence_${padId(next)}`,
      name: sequenceName(next, ui),
      frames: [makeFrame(state.nextIds.frame, ui)],
    };
    state.nextIds.frame += 1;
    state.document.sequences.push(sequence);
    state.selectedSequenceId = sequence.id;
    state.selectedFrameId = sequence.frames[0].id;
    state.selectedId = null;
    setStatus(fmt(tr('status.sequenceCreated', 'Sequence created: {name}'), { name: sequence.name }));
    finalizeHistoryCapture(historyBefore);
    syncUi();
    emitChange();
  }

  function duplicateSequence() {
    const sequence = getSelectedSequence();
    if (!sequence) return;
    const historyBefore = beginHistoryCapture();
    const duplicated = clone(sequence);
    duplicated.id = `sequence_${padId(state.nextIds.sequence)}`;
    duplicated.name = duplicateName(sequence.name, ui);
    state.nextIds.sequence += 1;
    duplicated.frames = duplicated.frames.map((frame) => {
      const nextFrame = { ...frame, id: `frame_${padId(state.nextIds.frame)}` };
      state.nextIds.frame += 1;
      return nextFrame;
    });
    const index = state.document.sequences.findIndex((item) => item.id === sequence.id);
    state.document.sequences.splice(index + 1, 0, duplicated);
    state.selectedSequenceId = duplicated.id;
    state.selectedFrameId = duplicated.frames[0]?.id || null;
    state.selectedId = duplicated.frames[0]?.instances[0]?.id || null;
    setStatus(fmt(tr('status.sequenceDuplicated', 'Sequence duplicated: {name}'), { name: duplicated.name }));
    finalizeHistoryCapture(historyBefore);
    syncUi();
    emitChange();
  }

  function deleteSequence() {
    if (state.document.sequences.length <= 1) {
      setStatus(tr('status.sequenceDeleteBlocked', 'At least one sequence must remain.'));
      return;
    }
    const sequence = getSelectedSequence();
    if (!sequence) return;
    const historyBefore = beginHistoryCapture();
    state.document.sequences = state.document.sequences.filter((item) => item.id !== sequence.id);
    selectSequence(state.document.sequences[0].id);
    setStatus(fmt(tr('status.sequenceDeleted', 'Sequence deleted: {name}'), { name: sequence.name }));
    finalizeHistoryCapture(historyBefore);
    syncUi();
    emitChange();
  }

  function moveSequence(direction) {
    const sequence = getSelectedSequence();
    if (!sequence) return;
    const index = state.document.sequences.findIndex((item) => item.id === sequence.id);
    const target = direction === 'up' ? index - 1 : index + 1;
    if (target < 0 || target >= state.document.sequences.length) return;
    const historyBefore = beginHistoryCapture();
    const [item] = state.document.sequences.splice(index, 1);
    state.document.sequences.splice(target, 0, item);
    setStatus(direction === 'up'
      ? tr('status.sequenceMovedUp', 'Sequence moved up.')
      : tr('status.sequenceMovedDown', 'Sequence moved down.'));
    finalizeHistoryCapture(historyBefore);
    syncUi();
    emitChange();
  }

  function createFrame() {
    const sequence = getSelectedSequence();
    if (!sequence) return;
    const historyBefore = beginHistoryCapture();
    const source = sequence.frames[sequence.frames.length - 1] || makeFrame(state.nextIds.frame, ui);
    const frame = clone(source);
    frame.id = `frame_${padId(state.nextIds.frame)}`;
    frame.name = frameName(state.nextIds.frame, ui);
    state.nextIds.frame += 1;
    sequence.frames.push(frame);
    state.selectedFrameId = frame.id;
    state.selectedId = frame.instances[0]?.id || null;
    setStatus(fmt(tr('status.frameCreated', 'Frame created: {name}'), { name: frame.name }));
    finalizeHistoryCapture(historyBefore);
    syncUi();
    emitChange();
  }

  function duplicateFrame() {
    const sequence = getSelectedSequence();
    const frame = getSelectedFrame();
    if (!sequence || !frame) return;
    const historyBefore = beginHistoryCapture();
    const duplicated = clone(frame);
    duplicated.id = `frame_${padId(state.nextIds.frame)}`;
    duplicated.name = duplicateName(frame.name, ui);
    state.nextIds.frame += 1;
    const index = sequence.frames.findIndex((item) => item.id === frame.id);
    sequence.frames.splice(index + 1, 0, duplicated);
    state.selectedFrameId = duplicated.id;
    state.selectedId = duplicated.instances[0]?.id || null;
    setStatus(fmt(tr('status.frameDuplicated', 'Frame duplicated: {name}'), { name: duplicated.name }));
    finalizeHistoryCapture(historyBefore);
    syncUi();
    emitChange();
  }

  function deleteFrame() {
    const sequence = getSelectedSequence();
    const frame = getSelectedFrame();
    if (!sequence || !frame) return;
    if (sequence.frames.length <= 1) {
      setStatus(tr('status.frameDeleteBlocked', 'At least one frame must remain in the sequence.'));
      return;
    }
    const historyBefore = beginHistoryCapture();
    sequence.frames = sequence.frames.filter((item) => item.id !== frame.id);
    state.selectedFrameId = sequence.frames[0]?.id || null;
    state.selectedId = sequence.frames[0]?.instances[0]?.id || null;
    setStatus(fmt(tr('status.frameDeleted', 'Frame deleted: {name}'), { name: frame.name }));
    finalizeHistoryCapture(historyBefore);
    syncUi();
    emitChange();
  }

  function moveFrame(direction) {
    const sequence = getSelectedSequence();
    const frame = getSelectedFrame();
    if (!sequence || !frame) return;
    const index = sequence.frames.findIndex((item) => item.id === frame.id);
    const target = direction === 'up' ? index - 1 : index + 1;
    if (target < 0 || target >= sequence.frames.length) return;
    const historyBefore = beginHistoryCapture();
    const [item] = sequence.frames.splice(index, 1);
    sequence.frames.splice(target, 0, item);
    setStatus(direction === 'up'
      ? tr('status.frameMovedUp', 'Frame moved up.')
      : tr('status.frameMovedDown', 'Frame moved down.'));
    finalizeHistoryCapture(historyBefore);
    syncUi();
    emitChange();
  }

  function createInstance() {
    const frame = getSelectedFrame();
    if (!frame) return;
    const historyBefore = beginHistoryCapture();
    const next = state.nextIds.instance;
    state.nextIds.instance += 1;
    const selected = getSelectedInstance();
    const x = selected ? snap(selected.x + 40) : DEFAULT_INSTANCE.x;
    const y = selected ? snap(selected.y + 40) : DEFAULT_INSTANCE.y;
    const z = frame.instances.length ? Math.max(...frame.instances.map((instance) => instance.z)) + 1 : 0;

    const instance = {
      id: `instance_${padId(next)}`,
      label: instanceLabel(next, ui),
      notes: '',
      x: clamp(x, 0, CANVAS_WIDTH - DEFAULT_INSTANCE.width),
      y: clamp(y, 0, CANVAS_HEIGHT - DEFAULT_INSTANCE.height),
      width: DEFAULT_INSTANCE.width,
      height: DEFAULT_INSTANCE.height,
      rotation: 0,
      z,
      color: DEFAULT_INSTANCE.color,
      _order: next,
    };

    frame.instances.push(instance);
    state.selectedId = instance.id;
    setStatus(fmt(tr('status.instanceCreated', 'Instance created: {id}'), { id: instance.id }));
    finalizeHistoryCapture(historyBefore);
    syncUi();
    emitChange();
  }

  function removeSelectedInstance() {
    const frame = getSelectedFrame();
    const selected = getSelectedInstance();
    if (!frame || !selected) return;
    const historyBefore = beginHistoryCapture();
    frame.instances = frame.instances.filter((instance) => instance.id !== selected.id);
    state.selectedId = frame.instances[0]?.id || null;
    setStatus(fmt(tr('status.instanceDeleted', 'Instance deleted: {id}'), { id: selected.id }));
    finalizeHistoryCapture(historyBefore);
    syncUi();
    emitChange();
  }

  function updateSelectedProperty(key, rawValue) {
    const selected = getSelectedInstance();
    if (!selected) return;
    const historyBefore = beginHistoryCapture();

    if (key === 'label') {
      selected.label = String(rawValue || '').trim() || selected.id;
      setStatus(fmt(tr('status.labelUpdated', 'Label updated for {id}'), { id: selected.id }));
      finalizeHistoryCapture(historyBefore);
      syncUi();
      emitChange();
      return;
    }

    if (key === 'notes') {
      selected.notes = String(rawValue || '').slice(0, 4000);
      setStatus(fmt(tr('status.notesUpdated', 'Notes updated for {id}'), { id: selected.id }));
      finalizeHistoryCapture(historyBefore);
      syncUi();
      emitChange();
      return;
    }

    if (key === 'color') {
      selected.color = String(rawValue || '').trim() || DEFAULT_INSTANCE.color;
      setStatus(fmt(tr('status.colorUpdated', 'Color updated for {id}'), { id: selected.id }));
      finalizeHistoryCapture(historyBefore);
      syncUi();
      emitChange();
      return;
    }

    const numeric = Number(rawValue);
    if (!Number.isFinite(numeric)) {
      updatePropertyInputs();
      return;
    }

    if (key === 'x') selected.x = clamp(snap(numeric), 0, CANVAS_WIDTH - selected.width);
    if (key === 'y') selected.y = clamp(snap(numeric), 0, CANVAS_HEIGHT - selected.height);
    if (key === 'width') selected.width = clamp(snap(numeric), MIN_SIZE, CANVAS_WIDTH - selected.x);
    if (key === 'height') selected.height = clamp(snap(numeric), MIN_SIZE, CANVAS_HEIGHT - selected.y);
    if (key === 'rotation') selected.rotation = toInt(numeric, 0);
    if (key === 'z') selected.z = toInt(numeric, 0);

    setStatus(fmt(tr('status.propertyUpdated', 'Property {key} updated.'), { key }));
    finalizeHistoryCapture(historyBefore);
    syncUi();
    emitChange();
  }

  function moveSelectedLayer(direction) {
    const selected = getSelectedInstance();
    if (!selected) return;
    const sorted = getSortedInstancesAsc();
    const index = sorted.findIndex((instance) => instance.id === selected.id);
    const targetIndex = direction === 'forward' ? index + 1 : index - 1;
    if (targetIndex < 0 || targetIndex >= sorted.length) return;
    const historyBefore = beginHistoryCapture();

    const target = sorted[targetIndex];
    const currentZ = selected.z;
    const targetZ = target.z;
    const currentOrder = selected._order;
    const targetOrder = target._order;

    selected.z = targetZ;
    target.z = currentZ;
    if (currentZ === targetZ) {
      selected._order = targetOrder;
      target._order = currentOrder;
    }

    setStatus(direction === 'forward'
      ? tr('status.layerUp', 'Instance moved up.')
      : tr('status.layerDown', 'Instance moved down.'));
    finalizeHistoryCapture(historyBefore);
    syncUi();
    emitChange();
  }

  function sortLayersAsc() {
    const historyBefore = beginHistoryCapture();
    getSortedInstancesAsc().forEach((instance, index) => {
      instance._order = index + 1;
    });
    setStatus(tr('status.ordered', 'Internal order updated.'));
    finalizeHistoryCapture(historyBefore);
    syncUi();
    emitChange();
  }

  function isLikelyAnimationDocument(doc) {
    return !!(
      doc &&
      typeof doc === 'object' &&
      !Array.isArray(doc) &&
      doc.canvas &&
      typeof doc.canvas === 'object' &&
      (Array.isArray(doc.sequences) || Array.isArray(doc.instances))
    );
  }

  function replaceDocumentFromImport(parsed, statusTextValue) {
    if (!isLikelyAnimationDocument(parsed)) {
      setStatus(tr('status.importWrongFormat', 'The JSON does not contain a valid animation document.'));
      return;
    }
    const historyBefore = beginHistoryCapture();
    loadDocument(parsed, {
      status: statusTextValue || tr('status.imported', 'JSON imported successfully.'),
      historyBefore,
      resetHistory: false,
    });
  }

  async function importJsonFile(file) {
    if (!file) {
      setStatus(tr('status.importCancelled', 'Import cancelled.'));
      return;
    }

    try {
      replaceDocumentFromImport(JSON.parse(await file.text()), tr('status.imported', 'JSON imported successfully.'));
    } catch {
      setStatus(tr('status.importInvalid', 'The JSON could not be imported.'));
    } finally {
      importFileInput.value = '';
    }
  }

  function requestImportFile() {
    const shouldReplace = window.confirm(tr(
      'confirm.replaceDocument',
      'Importing this JSON will replace the current animation in the open project. Continue?',
    ));
    if (!shouldReplace) {
      setStatus(tr('status.importCancelled', 'Import cancelled.'));
      return;
    }
    importFileInput.click();
  }

  function requestImportText() {
    const shouldReplace = window.confirm(tr(
      'confirm.replaceDocument',
      'Importing this JSON will replace the current animation in the open project. Continue?',
    ));
    if (!shouldReplace) {
      setStatus(tr('status.importCancelled', 'Import cancelled.'));
      return;
    }
    openImportTextModal();
  }

  function importJsonText() {
    try {
      replaceDocumentFromImport(JSON.parse(importTextArea.value), tr('status.importedText', 'JSON text imported successfully.'));
      closeImportTextModal();
    } catch {
      setStatus(tr('status.importInvalid', 'The JSON could not be imported.'));
    }
  }

  function downloadJson() {
    const data = JSON.stringify(exportDocument(), null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'animation-document.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setStatus(tr('status.exported', 'JSON exported as animation-document.json'));
  }

  async function copyJson() {
    try {
      await navigator.clipboard.writeText(JSON.stringify(exportDocument(), null, 2));
      setStatus(tr('status.copied', 'JSON copied to clipboard.'));
    } catch {
      setStatus(tr('status.copyFailed', 'Could not copy the JSON.'));
    }
  }

  function handlePointerDown(event) {
    const mouse = getMousePos(event);
    const hit = findTopmostInstanceAt(mouse);
    if (!hit) {
      state.selectedId = null;
      setStatus(tr('status.noSelection', 'No selection.'));
      syncUi();
      return;
    }

    state.selectedId = hit.instance.id;
    startDrag(hit.instance, hit.mode, hit.handle, mouse);
    setStatus(fmt(tr('status.selected', 'Selected {id}'), { id: hit.instance.id }));
    syncUi();
  }

  function handlePointerMove(event) {
    const mouse = getMousePos(event);
    updateCanvasCursor(mouse);
    if (!state.drag) return;
    updateDrag(mouse);
  }

  function handleGlobalKeydown(event) {
    if (event.key === 'Escape' && !importTextModal.classList.contains('is-hidden')) {
      closeImportTextModal();
      return;
    }

    const isUndoShortcut = (event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === 'z';
    const isRedoShortcut = (event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'z';
    const isImportModalOpen = !importTextModal.classList.contains('is-hidden');

    if (isImportModalOpen) return;

    if (isUndoShortcut) {
      event.preventDefault();
      undo();
      return;
    }

    if (isRedoShortcut) {
      event.preventDefault();
      redo();
    }
  }

  function bindEvents() {
    gridInput.addEventListener('input', () => {
      state.grid = Number(gridInput.value) || DEFAULT_GRID;
      draw();
    });

    transformModeBtn.addEventListener('click', () => setInteractionMode('transform'));
    rotateModeBtn.addEventListener('click', () => setInteractionMode('rotate'));
    undoBtn.addEventListener('click', undo);
    redoBtn.addEventListener('click', redo);
    createBtn.addEventListener('click', createInstance);
    deleteBtn.addEventListener('click', removeSelectedInstance);
    importBtn.addEventListener('click', requestImportFile);
    importTextBtn.addEventListener('click', requestImportText);
    exportBtn.addEventListener('click', downloadJson);
    copyBtn.addEventListener('click', copyJson);

    createSequenceBtn.addEventListener('click', createSequence);
    duplicateSequenceBtn.addEventListener('click', duplicateSequence);
    deleteSequenceBtn.addEventListener('click', deleteSequence);
    moveSequenceUpBtn.addEventListener('click', () => moveSequence('up'));
    moveSequenceDownBtn.addEventListener('click', () => moveSequence('down'));

    createFrameBtn.addEventListener('click', createFrame);
    duplicateFrameBtn.addEventListener('click', duplicateFrame);
    deleteFrameBtn.addEventListener('click', deleteFrame);
    moveFrameUpBtn.addEventListener('click', () => moveFrame('up'));
    moveFrameDownBtn.addEventListener('click', () => moveFrame('down'));

    bringForwardBtn.addEventListener('click', () => moveSelectedLayer('forward'));
    sendBackwardBtn.addEventListener('click', () => moveSelectedLayer('backward'));
    sortAscBtn.addEventListener('click', sortLayersAsc);

    labelInput.addEventListener('input', (event) => updateSelectedProperty('label', event.target.value));
    notesInput.addEventListener('input', (event) => updateSelectedProperty('notes', event.target.value));
    xInput.addEventListener('change', (event) => updateSelectedProperty('x', event.target.value));
    yInput.addEventListener('change', (event) => updateSelectedProperty('y', event.target.value));
    widthInput.addEventListener('change', (event) => updateSelectedProperty('width', event.target.value));
    heightInput.addEventListener('change', (event) => updateSelectedProperty('height', event.target.value));
    rotationInput.addEventListener('change', (event) => updateSelectedProperty('rotation', event.target.value));
    zInput.addEventListener('change', (event) => updateSelectedProperty('z', event.target.value));
    colorInput.addEventListener('input', (event) => updateSelectedProperty('color', event.target.value));

    importFileInput.addEventListener('change', (event) => {
      const [file] = event.target.files || [];
      importJsonFile(file);
    });

    importTextConfirmBtn.addEventListener('click', importJsonText);
    importTextCancelBtn.addEventListener('click', closeImportTextModal);
    importTextModal.addEventListener('click', (event) => {
      if (event.target?.dataset?.modalClose === 'true') {
        closeImportTextModal();
      }
    });

    canvas.addEventListener('mousedown', handlePointerDown);
    canvas.addEventListener('mousemove', handlePointerMove);
    canvas.addEventListener('mouseleave', () => {
      if (!state.drag) {
        canvas.style.cursor = 'default';
      }
    });
    window.addEventListener('mouseup', stopDrag);
    window.addEventListener('resize', resizeCanvas);
    window.addEventListener('keydown', handleGlobalKeydown);
  }

  function loadDocument(doc, options = {}) {
    state.document = normalizeAnimationDocument(doc, ui);
    updateNextIds();
    state.selectedSequenceId = state.document.sequences[0]?.id || null;
    state.selectedFrameId = state.document.sequences[0]?.frames[0]?.id || null;
    state.selectedId = state.document.sequences[0]?.frames[0]?.instances[0]?.id || null;
    state.interactionMode = 'transform';
    if (options.resetHistory !== false) {
      state.history.undoStack = [];
      state.history.redoStack = [];
    } else {
      finalizeHistoryCapture(options.historyBefore);
    }
    setStatus(options.status || tr('status.projectLoaded', 'Project loaded.'));
    resizeCanvas();
    syncUi();
    emitChange();
  }

  function init() {
    bindEvents();
    updateNextIds();
    resizeCanvas();
    setStatus(tr('status.ready', 'Editor ready.'));
    syncUi();
  }

  init();

  return {
    loadDocument,
    exportDocument,
    setLocale,
    resize: () => {
      resizeCanvas();
      syncUi();
    },
  };
}
