ensureLogin();

let visitScannerTimer = null;
let visitScanBusy = false;
let activeVisitClientId = null;

function renderVisitas() {
  const list = document.getElementById('listaVisitas');
  const count = document.getElementById('visitas-count');
  if (count) count.textContent = getVisitsTodayCount();

  if (!list) return;
  list.innerHTML = '';

  if (!estadoGym.visits.length) {
    list.innerHTML = '<li class="empty">Aún no hay entradas registradas.</li>';
    return;
  }

  [...estadoGym.visits].reverse().forEach(v => {
    const li = document.createElement('li');
    li.className = 'list-item';
    const verified = Boolean(v.verified ?? v.method === 'face');
    const methodLabel = v.method === 'face' ? 'Face ID' : 'Manual';
    const statusLabel = v.accessGranted === false ? 'Denegado' : 'Entrada';
    const badgeClass = v.accessGranted === false ? 'danger' : (verified ? 'success' : 'neutral');
    li.innerHTML = `
      <div class="list-item__meta">
        <p class="list-item__title">
          ${v.nombre}
          ${verified ? '<span class="visit-verified-inline">✓ Verificado</span>' : ''}
        </p>
        <p class="list-item__sub">${formatDateTime(v.createdAt)} · ${methodLabel} · ${statusLabel}</p>
      </div>
      <span class="badge ${badgeClass}">${v.accessGranted === false ? 'Bloqueado' : 'Registrado'}</span>
    `;
    list.appendChild(li);
  });
}

function setVisitMessage(title, subtitle = '', tone = 'info') {
  const box = document.getElementById('visit-face-message');
  if (!box) return;
  box.className = `face-message ${tone}`;
  box.innerHTML = `<strong>${title}</strong><span>${subtitle}</span>`;
}

function registrarVisita() {
  const input = document.getElementById('nombre');
  const mensaje = document.getElementById('visit-face-status');
  const nombre = input?.value.trim();

  if (!nombre) {
    if (mensaje) mensaje.textContent = 'Escribe el nombre solo si la cámara no pudo validar el rostro.';
    setVisitMessage('Registro manual', 'Escribe el nombre del cliente como respaldo.', 'warning');
    return;
  }

  const membership = getActiveMembershipByClientName(nombre);
  if (!membership) {
    if (mensaje) mensaje.textContent = '❌ No tiene membresía vigente.';
    setVisitMessage('Acceso bloqueado', 'No existe una membresía activa para ese nombre.', 'danger');
    return;
  }

  addVisit(nombre, {
    method: 'manual',
    accessGranted: true,
    verified: false,
    clientId: membership.clientId || '',
    membershipPlan: membership.planCode || membership.planName || '',
    reason: 'Registro manual de respaldo'
  });

  if (mensaje) mensaje.textContent = '✅ Entrada registrada manualmente.';
  setVisitMessage('Visita registrada', `${nombre} · Respaldo manual aceptado.`, 'success');
  if (input) input.value = '';
  renderVisitas();
}

async function startHybridVisitScanner() {
  const video = document.getElementById('visit-face-video');
  const status = document.getElementById('visit-face-status');
  if (!video || !status) return;

  const stopAndCleanup = () => {
    if (visitScannerTimer) {
      clearInterval(visitScannerTimer);
      visitScannerTimer = null;
    }
    if (video.srcObject) {
      stopCamera(video);
    }
    visitScanBusy = false;
    activeVisitClientId = null;
  };

  const handleVisibility = () => {
    if (document.hidden) stopAndCleanup();
  };

  window.addEventListener('pagehide', stopAndCleanup, { once: true });
  window.addEventListener('beforeunload', stopAndCleanup, { once: true });
  document.addEventListener('visibilitychange', handleVisibility);

  const startScanLoop = () => {
    if (visitScannerTimer) return;
    visitScannerTimer = window.setInterval(scanFaceForVisit, 1400);
  };

  async function scanFaceForVisit() {
    if (visitScanBusy) return;
    if (!video.srcObject) return;

    visitScanBusy = true;
    try {
      const ready = await loadFaceModels();
      if (!ready) {
        faceStatus(status, 'Modelos faciales no disponibles. Usa el respaldo manual.', 'warning');
        setVisitMessage('Face ID no disponible', 'La cámara está activa, pero faltan los modelos para comparar rostros.', 'warning');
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
        faceStatus(status, 'Rostro no reconocido. Usa el respaldo manual si lo necesitas.', 'danger');
        setVisitMessage('Sin coincidencia', 'No se encontró un cliente registrado con ese rostro.', 'danger');
        return;
      }

      if (activeVisitClientId === match.client.id) return;

      const validation = validateFaceAccess(match.client);
      if (!validation.ok) {
        recordFaceAccess({
          client: match.client,
          status: 'denied',
          note: validation.reason,
          method: 'face'
        });
        faceStatus(status, 'Membresía vencida o inexistente.', 'danger');
        setVisitMessage('Acceso bloqueado', `${match.client.nombre} · ${validation.reason}`, 'danger');
        renderVisitas();
        return;
      }

      activeVisitClientId = match.client.id;
      const note = `Identidad Confirmada: ${match.client.nombre}`;
      recordFaceAccess({
        client: match.client,
        status: 'granted',
        note,
        method: 'face'
      });

      faceStatus(status, `Identidad Confirmada: ${match.client.nombre}`, 'success');
      setVisitMessage('Identidad Confirmada', `${match.client.nombre} · ${validation.membership.planCode || validation.membership.planName || 'Membresía vigente'}`, 'success');
      renderVisitas();

      window.setTimeout(() => {
        activeVisitClientId = null;
      }, 3500);
    } catch (error) {
      faceStatus(status, error.message || 'Error en la validación facial.', 'danger');
      setVisitMessage('Error en Face ID', error.message || 'No fue posible comparar el rostro.', 'danger');
    } finally {
      visitScanBusy = false;
    }
  }

  try {
    stopAndCleanup();
    await startCamera(video);
    faceStatus(status, 'Cámara activa. El sistema está listo para validar visitas.', 'success');
    setVisitMessage('Face ID activo', 'La validación automática está en marcha.', 'info');
    startScanLoop();
  } catch (error) {
    const message = error.message || 'Error: Acceso a cámara denegado o no encontrada';
    faceStatus(status, message, 'danger');
    setVisitMessage('Cámara no disponible', 'Usa el nombre como respaldo mientras se resuelve el acceso a la webcam.', 'warning');
  }

}

document.addEventListener('DOMContentLoaded', () => {
  renderVisitas();
  startHybridVisitScanner();
});

window.addEventListener('gym-state-changed', renderVisitas);
window.registrarVisita = registrarVisita;
window.startHybridVisitScanner = startHybridVisitScanner;
