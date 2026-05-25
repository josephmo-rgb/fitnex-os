ensureLogin();

function getClientMembershipRecord(cliente) {
  return typeof buildMembershipRecordFromClient === 'function' ? buildMembershipRecordFromClient(cliente) : null;
}

function populateMembershipControls() {
  const durationSelect = document.getElementById('client-membership-duration');
  if (!durationSelect) return;

  const previous = durationSelect.value;
  durationSelect.innerHTML = '<option value="">Selecciona una vigencia</option>';

  MEMBERSHIP_DURATION_OPTIONS.forEach(option => {
    const opt = document.createElement('option');
    opt.value = String(option.months);
    opt.textContent = option.label;
    durationSelect.appendChild(opt);
  });

  if (previous) durationSelect.value = previous;
}

function getSelectedMembershipQuote() {
  const planId = document.getElementById('client-membership')?.value || '';
  const months = Number(document.getElementById('client-membership-duration')?.value || 0);
  if (!planId || !months) return null;
  return getMembershipQuote(planId, months);
}

function updateMembershipQuote() {
  const el = document.getElementById('client-membership-quote');
  if (!el) return;

  const planId = document.getElementById('client-membership')?.value || '';
  const months = Number(document.getElementById('client-membership-duration')?.value || 0);
  const plan = MEMBERSHIP_PLANS[planId] || null;
  const duration = MEMBERSHIP_DURATION_OPTIONS.find(option => option.months === months) || null;

  if (!plan && !duration) {
    el.textContent = 'Selecciona plan y vigencia para ver el precio.';
    return;
  }

  if (!plan) {
    el.textContent = 'Selecciona un plan para calcular el precio.';
    return;
  }

  if (!duration) {
    el.textContent = `${plan.code}: ${plan.benefits.join(' · ')}. Selecciona una vigencia para ver el precio.`;
    return;
  }

  const quote = getMembershipQuote(planId, months);
  if (!quote.total) {
    el.textContent = `${plan.code} · ${duration.label}.`;
    return;
  }

  const baseTotal = Number(getMembershipPrice(planId, 1)) * months;
  const savings = roundMoney(baseTotal - quote.total);
  el.textContent = `${plan.code} · ${duration.label} · ${money(quote.total)} total · ${money(quote.perMonth)}/mes. Ahorro: ${money(savings)}.`;
}

function cleanupClientesCamera() {
  if (typeof stopClientEnrollmentCamera === 'function') {
    stopClientEnrollmentCamera();
  } else {
    const video = document.getElementById('client-video');
    if (video && video.srcObject) {
      video.srcObject.getTracks().forEach(track => track.stop());
      video.srcObject = null;
    }
  }
  if (typeof clearEnrollmentCaptureData === 'function') {
    clearEnrollmentCaptureData();
  }
}

window.addEventListener('pagehide', cleanupClientesCamera, { once: true });
window.addEventListener('beforeunload', cleanupClientesCamera, { once: true });

document.addEventListener('DOMContentLoaded', () => {
  populateMembershipControls();
  updateMembershipQuote();
  renderClientes();
  renderClientesSummaryTop();
  renderClientFocusSelect();
  updateClientFocusPanel();
  if (typeof initClientEnrollment === 'function') {
    initClientEnrollment();
  }

  document.getElementById('client-membership')?.addEventListener('change', updateMembershipQuote);
  document.getElementById('client-membership-duration')?.addEventListener('change', updateMembershipQuote);
});

function getClientMembershipPresentation(cliente) {
  const record = getClientMembershipRecord(cliente);
  const faceReady = Boolean(cliente?.face?.descriptor?.length);
  return {
    name: cliente?.nombre || '—',
    code: cliente?.memberCode || '—',
    plan: record ? (record.planCode || record.planName || '—') : 'Sin membresía',
    duration: record ? `${record.durationMonths} ${record.durationMonths === 1 ? 'mes' : 'meses'}` : '—',
    status: record ? (safeDate(record.end) && safeDate(record.end) >= new Date().setHours(0, 0, 0, 0) ? 'Activa' : 'Vencida') : 'Sin membresía',
    statusClass: record ? (safeDate(record.end) && safeDate(record.end) >= new Date().setHours(0, 0, 0, 0) ? 'pill--active' : 'pill--inactive') : 'pill--pending',
    start: record ? formatDate(record.start) : '—',
    end: record ? formatDate(record.end) : '—',
    face: faceReady ? 'Listo' : 'Pendiente',
    faceFoot: faceReady ? 'Descriptor guardado' : 'Sin descriptor facial'
  };
}

function getTopClientSummary() {
  const clients = [...estadoGym.clients];
  const membershipRecords = clients
    .map(client => getClientMembershipRecord(client))
    .filter(Boolean);
  const activeCount = membershipRecords.filter(m => safeDate(m.end) && safeDate(m.end).getTime() >= new Date().setHours(0, 0, 0, 0)).length;
  const faceCount = clients.filter(c => Array.isArray(c?.face?.descriptor) && c.face.descriptor.length).length;
  const nextExpiring = [...membershipRecords]
    .filter(m => safeDate(m.end))
    .sort((a, b) => new Date(a.end) - new Date(b.end))[0];

  return {
    total: clients.length,
    active: activeCount,
    face: faceCount,
    nextExpiration: nextExpiring ? `${formatDate(nextExpiring.end)}` : '—'
  };
}

function renderClientesSummaryTop() {
  const summary = getTopClientSummary();
  const set = (id, value) => {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  };
  set('clientes-count-top', String(summary.total));
  set('clientes-active-count', String(summary.active));
  set('clientes-face-count', String(summary.face));
  set('clientes-next-expiration', summary.nextExpiration);
}

function renderClientFocusSelect() {
  const select = document.getElementById('client-focus-select');
  if (!select) return;

  const previous = select.value;
  select.innerHTML = '<option value="">Selecciona un cliente</option>';

  [...estadoGym.clients]
    .sort((a, b) => (a.nombre || '').localeCompare(b.nombre || ''))
    .forEach(cliente => {
      const opt = document.createElement('option');
      const summary = getClientMembershipPresentation(cliente);
      opt.value = cliente.id;
      opt.textContent = `${cliente.nombre} · ${cliente.memberCode || 'SIN-ID'} · ${summary.plan}`;
      select.appendChild(opt);
    });

  if (previous) select.value = previous;
}

function updateClientFocusPanel() {
  const select = document.getElementById('client-focus-select');
  const client = select?.value ? getClientById(select.value) : estadoGym.clients[0] || null;

  const summary = client ? getClientMembershipPresentation(client) : null;

  const set = (id, value) => {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  };

  if (!client) {
    set('client-focus-name', '—');
    set('client-focus-code', 'Sin clientes');
    set('client-focus-plan', '—');
    set('client-focus-status', 'Sin membresía');
    set('client-focus-end', '—');
    set('client-focus-start', 'Sin datos');
    set('client-focus-face', '—');
    set('client-focus-face-foot', 'Agrega un cliente para ver su estado');
    return;
  }

  set('client-focus-name', client.nombre || '—');
  set('client-focus-code', client.memberCode ? `ID ${client.memberCode}` : 'Sin código');
  set('client-focus-plan', summary.plan);
  set('client-focus-status', summary.status);
  set('client-focus-end', summary.end);
  set('client-focus-start', `Inicio: ${summary.start}`);
  set('client-focus-face', summary.face);
  set('client-focus-face-foot', summary.faceFoot);
}

function syncClientesDashboard() {
  renderClientesSummaryTop();
  renderClientFocusSelect();
  updateClientFocusPanel();
}

function renderClientes() {
  const list = document.getElementById('listaClientes');
  const count = document.getElementById('clientes-count');
  if (count) count.textContent = getClientCount();

  if (!list) return;
  list.innerHTML = '';

  const clientes = [...estadoGym.clients].sort((a, b) => (a.nombre || '').localeCompare(b.nombre || ''));

  if (!clientes.length) {
    list.innerHTML = '<li class="empty">Aún no hay clientes registrados.</li>';
    return;
  }

  clientes.forEach(cliente => {
    const li = document.createElement('li');
    li.className = 'list-item';
    const summary = getClientMembershipPresentation(cliente);
    li.innerHTML = `
      <div class="list-item__meta">
        <p class="list-item__title">${cliente.nombre}</p>
        <p class="list-item__sub">ID: ${cliente.memberCode || '—'} · Nacimiento: ${cliente.birthday ? formatDate(cliente.birthday) : '—'} · Teléfono: ${cliente.phone || '—'}</p>
        <p class="list-item__sub">Membresía: ${summary.plan} · Vigencia: ${summary.duration} · Vence: ${summary.end} · ${summary.status}</p>
        <p class="list-item__sub">Face ID: ${summary.faceFoot}</p>
      </div>
      <span class="badge neutral">Registro: ${formatDateTime(cliente.createdAt)}</span>
    `;
    list.appendChild(li);
  });

  renderClientesSummaryTop();
  renderClientFocusSelect();
  updateClientFocusPanel();
}

window.addEventListener('gym-state-changed', () => {
  populateMembershipControls();
  updateMembershipQuote();
  renderClientes();
  renderClientesSummaryTop();
  renderClientFocusSelect();
  updateClientFocusPanel();
});

document.addEventListener('change', (event) => {
  if (event.target && event.target.id === 'client-focus-select') {
    updateClientFocusPanel();
  }
});
