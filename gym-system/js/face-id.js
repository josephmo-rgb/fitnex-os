
let faceApiModelsLoaded = false;
let faceEnrollmentCamera = null;
let faceAccessCamera = null;
let faceAccessTimer = null;
let faceCaptureData = null;
let activeFaceAccessClientId = null;
let faceAccessBusy = false;

function stopFaceAccessScanner() {
  if (faceAccessTimer) {
    clearInterval(faceAccessTimer);
    faceAccessTimer = null;
  }
  const video = document.getElementById('face-access-video');
  stopCamera(video);
  faceAccessBusy = false;
  activeFaceAccessClientId = null;
}

function stopClientEnrollmentCamera() {
  const video = document.getElementById('client-video');
  stopCamera(video);
  faceCaptureData = null;
}

function registerFaceLifecycleCleanup() {
  if (window.__faceLifecycleCleanupRegistered) return;
  window.__faceLifecycleCleanupRegistered = true;

  const cleanup = () => {
    stopFaceAccessScanner();
    stopClientEnrollmentCamera();
  };

  window.addEventListener('pagehide', cleanup, { once: true });
  window.addEventListener('beforeunload', cleanup, { once: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cleanup();
  });
}

function faceStatus(el, message, tone = 'info') {
  if (!el) return;
  el.classList.remove('success', 'warning', 'danger');
  if (tone === 'success') el.classList.add('success');
  if (tone === 'warning') el.classList.add('warning');
  if (tone === 'danger') el.classList.add('danger');
  el.textContent = message;
}

function mapCameraError(error) {
  const name = error?.name || '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Error: Acceso a cámara denegado o no encontrada';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'Error: Acceso a cámara denegado o no encontrada';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
    return 'Error: Acceso a cámara denegado o no encontrada';
  }
  if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
    return 'Error: la cámara no cumple con los requisitos del sistema.';
  }
  return error?.message || 'Error: Acceso a cámara denegado o no encontrada';
}

async function loadFaceModels() {
  if (!window.faceapi) return false;
  if (faceApiModelsLoaded) return true;

  for (const basePath of FACE_MODEL_PATHS) {
    try {
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(basePath),
        faceapi.nets.faceLandmark68Net.loadFromUri(basePath),
        faceapi.nets.faceRecognitionNet.loadFromUri(basePath)
      ]);
      faceApiModelsLoaded = true;
      return true;
    } catch (error) {
      console.warn('No se pudieron cargar modelos desde', basePath, error);
    }
  }

  return false;
}

async function startCamera(videoEl) {
  if (!videoEl) throw new Error('No se encontró el elemento de video.');
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('La webcam no está disponible en este navegador.');

  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: 'user',
        width: { ideal: 640 },
        height: { ideal: 480 }
      },
      audio: false
    });
  } catch (error) {
    throw new Error(mapCameraError(error));
  }

  videoEl.srcObject = stream;
  videoEl.setAttribute('playsinline', 'true');
  await videoEl.play().catch(() => {});
  return stream;
}

function stopCamera(videoEl) {
  const stream = videoEl?.srcObject;
  if (!stream) return;
  stream.getTracks().forEach(track => track.stop());
  videoEl.srcObject = null;
}

async function captureFaceSnapshot(videoEl, canvasEl) {
  if (!videoEl || !canvasEl) {
    return { ok: false, reason: 'camera' };
  }

  canvasEl.width = videoEl.videoWidth || 640;
  canvasEl.height = videoEl.videoHeight || 480;
  const ctx = canvasEl.getContext('2d');
  ctx.drawImage(videoEl, 0, 0, canvasEl.width, canvasEl.height);

  const image = canvasEl.toDataURL('image/jpeg', 0.92);

  if (!window.faceapi) {
    return { ok: true, image, descriptor: null, warning: 'Reconocimiento facial pendiente de librerías/modelos.' };
  }

  const loaded = await loadFaceModels();
  if (!loaded) {
    return { ok: true, image, descriptor: null, warning: 'Modelos faciales no cargados; la captura queda guardada sin descriptor.' };
  }

  const detection = await faceapi
    .detectSingleFace(videoEl, new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.4 }))
    .withFaceLandmarks()
    .withFaceDescriptor();

  if (!detection) {
    return { ok: false, reason: 'face-not-found', message: 'No se detectó un rostro claro frente a la cámara.' };
  }

  return {
    ok: true,
    image,
    descriptor: Array.from(detection.descriptor),
    box: detection.detection.box,
    warning: ''
  };
}

function setEnrollmentCaptureData(data) {
  faceCaptureData = data;
}

function getEnrollmentCaptureData() {
  return faceCaptureData;
}

function clearEnrollmentCaptureData() {
  faceCaptureData = null;
}

function descriptorDistance(a, b) {
  if (!a || !b || a.length !== b.length) return Infinity;
  const sum = a.reduce((acc, value, idx) => {
    const diff = Number(value) - Number(b[idx]);
    return acc + (diff * diff);
  }, 0);
  return Math.sqrt(sum);
}

function findBestFaceMatch(descriptor) {
  const target = Array.isArray(descriptor) ? descriptor : null;
  if (!target) return null;

  let best = null;
  let bestDistance = Infinity;

  estadoGym.clients.forEach(client => {
    const stored = client?.face?.descriptor;
    if (!Array.isArray(stored) || stored.length !== target.length) return;
    const distance = descriptorDistance(target, stored);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = client;
    }
  });

  if (!best || bestDistance > FACE_MATCH_THRESHOLD) return null;
  return { client: best, distance: bestDistance };
}

async function ensureRecognitionReady() {
  if (!window.faceapi) return false;
  return loadFaceModels();
}

async function initClientEnrollment() {
  if (window.__clientEnrollmentInitialized) return;
  window.__clientEnrollmentInitialized = true;
  const video = document.getElementById('client-video');
  const canvas = document.getElementById('client-canvas');
  const preview = document.getElementById('client-preview');
  const startBtn = document.getElementById('start-camera');
  const captureBtn = document.getElementById('capture-face');
  const form = document.getElementById('client-form');
  const status = document.getElementById('client-status');
  const overlay = document.querySelector('.camera-frame .camera-overlay');

  if (!video || !canvas || !preview || !startBtn || !captureBtn || !form) return;

  registerFaceLifecycleCleanup();

  const setOverlay = (message) => {
    if (overlay) overlay.textContent = message;
  };

  setOverlay('Cargando modelos faciales...');
  faceStatus(status, 'Cargando modelos faciales para dejar listo el reconocimiento.', 'warning');
  loadFaceModels().then(loaded => {
    if (loaded) {
      faceStatus(status, 'Modelos faciales listos. Puedes activar la cámara.', 'success');
      setOverlay('Rostro en cámara');
    } else {
      faceStatus(status, 'Los modelos no se pudieron cargar. La cámara funcionará, pero no habrá descriptor facial.', 'warning');
      setOverlay('Modelos no disponibles');
    }
  });

  startBtn.addEventListener('click', async () => {
    try {
      stopClientEnrollmentCamera();
      setOverlay('Solicitando acceso a la cámara...');
      faceEnrollmentCamera = await startCamera(video);
      faceStatus(status, 'Cámara activada. Posiciónate frente al lente y captura el rostro.', 'success');
      setOverlay('Rostro en cámara');
    } catch (error) {
      const message = error.message || 'No se pudo activar la cámara.';
      faceStatus(status, message, 'danger');
      setOverlay(message);
    }
  });

  captureBtn.addEventListener('click', async () => {
    try {
      if (!video.srcObject) {
        faceStatus(status, 'Activa primero la cámara.', 'warning');
        setOverlay('Activa la cámara para continuar');
        return;
      }

      const snapshot = await captureFaceSnapshot(video, canvas);
      if (!snapshot.ok) {
        faceStatus(status, snapshot.message || 'No se pudo capturar el rostro.', 'danger');
        setOverlay(snapshot.message || 'No se detectó el rostro');
        return;
      }

      setEnrollmentCaptureData(snapshot);
      preview.src = snapshot.image;
      preview.alt = 'Captura facial del cliente';
      if (snapshot.warning) {
        faceStatus(status, snapshot.warning, 'warning');
        setOverlay(snapshot.warning);
      } else {
        faceStatus(status, 'Captura facial lista para guardar.', 'success');
        setOverlay('Rostro capturado');
      }
    } catch (error) {
      const message = error.message || 'Error al capturar el rostro.';
      faceStatus(status, message, 'danger');
      setOverlay(message);
    }
  });

  form.addEventListener('submit', e => {
    e.preventDefault();
    const nombre = document.getElementById('client-name')?.value.trim();
    const birthday = document.getElementById('client-birthday')?.value;
    const phone = document.getElementById('client-phone')?.value.trim();
    const membershipType = document.getElementById('client-membership')?.value;
    const membershipDurationMonths = Number(document.getElementById('client-membership-duration')?.value || 0);
    const face = getEnrollmentCaptureData();

    if (!nombre || !birthday || !phone || !membershipType) {
      faceStatus(status, 'Completa todos los campos obligatorios.', 'danger');
      setOverlay('Faltan datos obligatorios');
      return;
    }

    if (!face?.image || !Array.isArray(face?.descriptor) || !face.descriptor.length) {
      faceStatus(status, 'Primero captura la foto y genera el descriptor facial.', 'danger');
      setOverlay('Falta la captura facial');
      return;
    }

    const client = addClient({
      nombre,
      birthday,
      phone,
      membershipType,
      membershipDurationMonths,
      face
    });

    if (!client) {
      faceStatus(status, 'No se pudo guardar el cliente.', 'danger');
      setOverlay('No se pudo guardar');
      return;
    }

    faceStatus(status, `Cliente ${nombre} guardado con estructura facial lista para acceso.`, 'success');
    setOverlay('Cliente guardado');
    form.reset();
    preview.removeAttribute('src');
    preview.alt = 'Vista previa';
    clearEnrollmentCaptureData();
    renderClientes();
  });
}

async function initFaceAccessScanner() {
  const video = document.getElementById('face-access-video');
  const canvas = document.getElementById('face-access-canvas');
  const status = document.getElementById('face-access-status');
  const welcome = document.getElementById('face-access-welcome');
  const list = document.getElementById('face-access-list');
  const toggleBtn = document.getElementById('toggle-face-access');

  if (!video || !canvas || !status) return;

  registerFaceLifecycleCleanup();

  const setWelcome = (title, subtitle = '', tone = 'info') => {
    if (!welcome) return;
    welcome.innerHTML = `
      <strong>${title}</strong>
      <span>${subtitle}</span>
    `;
    welcome.className = `face-message ${tone}`;
  };

  const renderLog = () => {
    if (!list) return;
    list.innerHTML = '';
    const logs = [...estadoGym.faceAccessLogs].reverse().slice(0, 10);
    if (!logs.length) {
      list.innerHTML = '<li class="empty">Aún no hay accesos por Face ID.</li>';
      return;
    }

    logs.forEach(log => {
      const li = document.createElement('li');
      li.className = 'list-item';
      li.innerHTML = `
        <div class="list-item__meta">
          <p class="list-item__title">${log.nombre}</p>
          <p class="list-item__sub">${log.note || 'Acceso validado'} · ${formatDateTime(log.createdAt)}</p>
        </div>
        <span class="badge ${log.status === 'granted' ? 'success' : 'danger'}">${log.status === 'granted' ? 'Permitido' : 'Denegado'}</span>
      `;
      list.appendChild(li);
    });
  };

  const scan = async () => {
    if (faceAccessBusy) return;
    faceAccessBusy = true;

    try {
      const loaded = await ensureRecognitionReady();
      if (!loaded) {
        faceStatus(status, 'Reconocimiento facial pendiente. Se muestra la cámara y la estructura de acceso.', 'warning');
        setWelcome('Face ID listo', 'Faltan los modelos de reconocimiento para validar automáticamente.', 'warning');
        return;
      }

      const detection = await faceapi
        .detectSingleFace(video, new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.4 }))
        .withFaceLandmarks()
        .withFaceDescriptor();

      if (!detection) {
        faceStatus(status, 'Buscando rostro...', 'warning');
        return;
      }

      const match = findBestFaceMatch(Array.from(detection.descriptor));
      if (!match) {
        faceStatus(status, 'ID facial no reconocido.', 'danger');
        setWelcome('Acceso denegado', 'No se encontró coincidencia con la base registrada.', 'danger');
        return;
      }

      if (activeFaceAccessClientId === match.client.id) {
        return;
      }

      const validation = validateFaceAccess(match.client);
      if (!validation.ok) {
        recordFaceAccess({ client: match.client, status: 'denied', note: validation.reason, method: 'face' });
        faceStatus(status, 'Membresía vencida o inexistente.', 'danger');
        setWelcome('Acceso bloqueado', `${match.client.nombre} · ${validation.reason}`, 'danger');
        renderLog();
        return;
      }

      activeFaceAccessClientId = match.client.id;
      recordFaceAccess({ client: match.client, status: 'granted', note: `Bienvenido ${match.client.nombre} · ${validation.membership.planCode || validation.membership.planName || 'activo'}`, method: 'face' });
      faceStatus(status, `Bienvenido ${match.client.nombre}.`, 'success');
      setWelcome('Acceso permitido', `${match.client.nombre} · ${validation.membership.planCode || validation.membership.planName || 'membresía activa'}`, 'success');
      renderLog();
      setTimeout(() => { activeFaceAccessClientId = null; }, 3500);
    } catch (error) {
      faceStatus(status, error.message || 'Error en el escaneo facial.', 'danger');
      setWelcome('Error', 'No fue posible ejecutar el reconocimiento.', 'danger');
    } finally {
      faceAccessBusy = false;
    }
  };

  const start = async () => {
    try {
      stopFaceAccessScanner();
      await startCamera(video);
      faceStatus(status, 'Cámara de recepción activa. Esperando reconocimiento.', 'success');
      if (toggleBtn) toggleBtn.textContent = 'Detener escaneo';
      if (!faceAccessTimer) {
        faceAccessTimer = window.setInterval(scan, 1400);
      }
    } catch (error) {
      faceStatus(status, error.message || 'No se pudo activar la cámara.', 'danger');
    }
  };

  const stop = () => {
    stopFaceAccessScanner();
    if (toggleBtn) toggleBtn.textContent = 'Iniciar escaneo';
    faceStatus(status, 'Escaneo detenido.', 'warning');
  };

  if (toggleBtn) {
    toggleBtn.addEventListener('click', () => {
      if (faceAccessTimer) stop(); else start();
    });
  }

  await start();
  renderLog();
}

window.initClientEnrollment = initClientEnrollment;
window.initFaceAccessScanner = initFaceAccessScanner;
window.loadFaceModels = loadFaceModels;
window.startCamera = startCamera;
window.stopCamera = stopCamera;
window.captureFaceSnapshot = captureFaceSnapshot;
window.stopFaceAccessScanner = stopFaceAccessScanner;
window.stopClientEnrollmentCamera = stopClientEnrollmentCamera;
window.registerFaceLifecycleCleanup = registerFaceLifecycleCleanup;
window.validateFaceAccess = validateFaceAccess;
window.recordFaceAccess = recordFaceAccess;
window.findBestFaceMatch = findBestFaceMatch;
window.descriptorDistance = descriptorDistance;
window.setEnrollmentCaptureData = setEnrollmentCaptureData;
window.getEnrollmentCaptureData = getEnrollmentCaptureData;
