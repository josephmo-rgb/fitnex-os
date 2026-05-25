ensureLogin();

function getMembershipClients() {
  return [...estadoGym.clients]
    .map(client => ({ client, membership: typeof buildMembershipRecordFromClient === 'function' ? buildMembershipRecordFromClient(client) : null }))
    .filter(entry => Boolean(entry.membership));
}

function membershipStatus(membership) {
  const end = safeDate(membership.end);
  if (!end) return { label: 'Pendiente', className: 'pill--pending' };
  if (end < new Date()) return { label: 'Vencida', className: 'pill--inactive' };
  return { label: 'Activa', className: 'pill--active' };
}

function renderMembershipSummary() {
  const members = getMembershipClients();
  const activeCount = members.filter(({ membership }) => safeDate(membership.end) && safeDate(membership.end).getTime() >= new Date().setHours(0, 0, 0, 0)).length;
  const goldCount = members.filter(({ membership }) => String(membership.planCode || '').toUpperCase() === 'GOLD').length;
  const diamondCount = members.filter(({ membership }) => String(membership.planCode || '').toUpperCase() === 'DIAMOND').length;

  const set = (id, value) => {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  };

  set('membresias-count', String(members.length));
  set('membresias-active-count', String(activeCount));
  set('membresias-gold-count', String(goldCount));
  set('membresias-diamond-count', String(diamondCount));
}

function renderMembresias() {
  const list = document.getElementById('listaMembresias');
  if (!list) return;

  const members = getMembershipClients();
  list.innerHTML = '';

  if (!members.length) {
    list.innerHTML = '<li class="empty">Todavía no hay clientes con membresía registrada.</li>';
    return;
  }

  members
    .slice()
    .sort((a, b) => (a.client.nombre || '').localeCompare(b.client.nombre || ''))
    .forEach(({ client, membership }) => {
      const status = membershipStatus(membership);
      const li = document.createElement('li');
      li.className = 'list-item';
      li.innerHTML = `
        <div class="list-item__meta">
          <p class="list-item__title">${client.nombre}</p>
          <p class="list-item__sub">ID: ${client.memberCode || '—'} · Plan: ${membership.planCode || membership.planName || '—'} · Vigencia: ${membership.durationMonths || '—'} meses</p>
          <p class="list-item__sub">Inicio: ${formatDate(membership.start)} · Vence: ${formatDate(membership.end)} · Precio: ${money(membership.amount || 0)}</p>
        </div>
        <span class="pill ${status.className}">${status.label}</span>
      `;
      list.appendChild(li);
    });

  renderMembershipSummary();
}

document.addEventListener('DOMContentLoaded', () => {
  renderMembershipSummary();
  renderMembresias();
});

window.addEventListener('gym-state-changed', () => {
  renderMembershipSummary();
  renderMembresias();
});
