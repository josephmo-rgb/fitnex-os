ensureLogin();

let financeChart = null;

function membershipLabel() {
  return `${getActiveMembershipsCount()} activas`;
}

function renderMembersTable() {
  const body = document.getElementById('members-body');
  if (!body) return;
  body.innerHTML = '';

  if (!estadoGym.memberships.length) {
    body.innerHTML = '<tr><td colspan="5" class="empty">No hay membresías registradas.</td></tr>';
    return;
  }

  [...estadoGym.memberships].slice().reverse().forEach(m => {
    const end = safeDate(m.end);
    const active = end && end >= new Date();
    const status = active ? 'Activa' : 'Inactiva';
    const pill = active ? 'pill--active' : 'pill--inactive';
    const lastVisit = [...estadoGym.visits].reverse().find(v => (v.nombre || '').toLowerCase() === (m.nombre || '').toLowerCase());

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${m.nombre}${m.clientMemberCode ? ` <span class="sale-diamond-tag">${m.clientMemberCode}</span>` : ''}</td>
      <td><span class="pill ${pill}">${status}</span></td>
      <td>${m.planCode || m.planName || 'Plan antiguo'} · ${money(m.amount || 0)} · ${m.durationMonths || normalizeMembershipDuration(m).label}</td>
      <td>${formatDate(m.end)}</td>
      <td>${lastVisit ? formatDateTime(lastVisit.createdAt) : 'Sin registros'}</td>
    `;
    body.appendChild(tr);
  });
}

function buildAccountingMovements() {
  const movements = [];

  [...estadoGym.memberships].forEach(m => {
    movements.push({
      kind: 'income',
      title: `Membresía ${m.planCode || m.planName || 'Plan'}`,
      note: `${m.nombre} · ${formatDate(m.start)} → ${formatDate(m.end)}`,
      amount: Number(m.amount) || 0,
      createdAt: m.createdAt || m.start
    });
  });

  [...estadoGym.sales].forEach(s => {
    movements.push({
      kind: 'expense',
      title: `Costo de venta · ${s.productName}`,
      note: `${s.clientName ? `${s.clientName} · ` : ''}${s.quantity} unidad(es) · venta ${money(s.total)}`,
      amount: Number(s.costTotal) || 0,
      createdAt: s.createdAt
    });
  });

  [...estadoGym.expenses].forEach(e => {
    movements.push({
      kind: 'expense',
      title: e.category,
      note: e.note || 'Sin descripción',
      amount: Number(e.amount) || 0,
      createdAt: e.createdAt
    });
  });

  return movements.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

function buildRecentActivity() {
  const items = [];

  [...estadoGym.faceAccessLogs].forEach(log => {
    items.push({
      kind: 'access',
      title: log.status === 'granted' ? 'Acceso Face ID' : 'Acceso denegado',
      name: log.nombre || 'Sin nombre',
      note: log.note || (log.status === 'granted' ? 'Validación exitosa' : 'Intento bloqueado'),
      verified: log.status === 'granted',
      createdAt: log.createdAt
    });
  });

  [...estadoGym.visits].forEach(v => {
    items.push({
      kind: 'visit',
      title: 'Visita registrada',
      name: v.nombre || 'Sin nombre',
      note: `${v.method === 'face' ? 'Face ID' : 'Manual'} · ${v.reason || 'Entrada guardada'}`,
      verified: Boolean(v.verified ?? v.method === 'face'),
      createdAt: v.createdAt
    });
  });

  [...estadoGym.memberships].forEach(m => {
    items.push({
      kind: 'income',
      title: `Membresía ${m.planCode || m.planName || 'Plan'}`,
      name: m.nombre || 'Sin nombre',
      note: `${formatDate(m.start)} → ${formatDate(m.end)}`,
      amount: Number(m.amount) || 0,
      createdAt: m.createdAt || m.start
    });
  });

  [...estadoGym.sales].forEach(s => {
    const diamond = Boolean(s.diamondSale || Number(s.discountRate) > 0);
    items.push({
      kind: 'sale',
      title: diamond ? 'Venta DIAMOND' : 'Venta general',
      name: s.clientName || '',
      note: diamond
        ? `${s.quantity} unidad(es) · ${s.discountLabel || '5% Descuento Aplicado'} · ${s.clientMemberCode ? `ID ${s.clientMemberCode} · ` : ''}${money(s.total)}`
        : `${s.quantity} unidad(es) · sin descuento · ${money(s.total)}`,
      amount: Number(s.total) || 0,
      diamond,
      createdAt: s.createdAt
    });
  });

  [...estadoGym.expenses].forEach(e => {
    items.push({
      kind: 'expense',
      title: e.category,
      name: '',
      note: e.note || 'Sin descripción',
      amount: Number(e.amount) || 0,
      createdAt: e.createdAt
    });
  });

  return items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

function renderRecentActivity() {
  const list = document.getElementById('expense-list');
  if (!list) return;

  list.innerHTML = '';
  const movements = buildRecentActivity();

  if (!movements.length) {
    list.innerHTML = '<div class="empty">Aún no hay actividad registrada.</div>';
    return;
  }

  movements.slice(0, 20).forEach(item => {
    const row = document.createElement('div');
    row.className = `expense-item expense-item--activity ${item.diamond ? 'expense-item--diamond' : ''}`;

    const hasAmount = Number.isFinite(Number(item.amount)) && Number(item.amount) !== 0;
    const sign = item.kind === 'expense' ? '-' : '+';
    const verifiedTag = item.verified ? '<span class="visit-verified-inline">✓ Verificado</span>' : '';
    const statusBadge = item.kind === 'access'
      ? `<span class="badge ${item.verified ? 'success' : 'danger'}">${item.verified ? 'Permitido' : 'Bloqueado'}</span>`
      : item.kind === 'sale' && item.diamond
        ? `<span class="badge diamond">5% Descuento Aplicado</span>`
        : hasAmount
          ? `<div class="expense-amount">${sign} ${money(item.amount)}</div>`
          : `<span class="badge neutral">Registro</span>`;

    row.innerHTML = `
      <div class="expense-left">
        <span class="expense-category">${item.title}${item.name ? ` · ${item.name}${verifiedTag}` : ''}</span>
        <span class="expense-note">${item.note} · ${formatDateTime(item.createdAt)}</span>
      </div>
      ${statusBadge}
    `;
    list.appendChild(row);
  });
}

function updateChart() {
  if (!financeChart) return;
  const income = getMonthlyIncome();
  const expenses = getMonthlyExpenses();
  const profit = getNetProfit();

  financeChart.data.datasets[0].data = [income, expenses, profit];
  financeChart.update();
}

function renderFinancialSummary() {
  const incomeEl = document.getElementById('income-total');
  const expensesEl = document.getElementById('expenses-total');
  const profitEl = document.getElementById('profit-total');
  const marginEl = document.getElementById('margin-total');
  const netStatus = document.getElementById('net-status');

  const income = getMonthlyIncome();
  const expenses = getMonthlyExpenses();
  const profit = getNetProfit();
  const margin = getProfitMargin();

  if (incomeEl) incomeEl.textContent = money(income);
  if (expensesEl) expensesEl.textContent = money(expenses);
  if (profitEl) profitEl.textContent = money(profit);
  if (marginEl) marginEl.textContent = `${margin.toFixed(1)}% margen neto`;

  if (netStatus) {
    if (profit >= 0) {
      netStatus.textContent = 'Sistema rentable';
      netStatus.className = 'badge success';
    } else {
      netStatus.textContent = 'Sistema en pérdida';
      netStatus.className = 'badge warning';
    }
  }
}

function renderDashboardMetrics() {
  const map = [
    ['metric-clients', getClientCount()],
    ['metric-visits', getVisitsTodayCount()],
    ['metric-daily-afluence', getDailyAfluencia()],
    ['metric-sales', getSalesTodayCount()],
    ['metric-income', getMonthlyIncome()],
    ['metric-stock', getInventoryUnits()],
    ['metric-memberships', getActiveMembershipsCount()]
  ];

  map.forEach(([id, value]) => {
    const el = document.getElementById(id);
    if (!el) return;
    if (id === 'metric-income') animateNumber(el, value, 0, '$');
    else animateNumber(el, value, 0, '');
  });

  const capacity = document.getElementById('capacity-label');
  if (capacity) capacity.textContent = `${getInventoryProducts()} productos · ${getLowStockCount()} con stock bajo`;

  const visitLabel = document.getElementById('visit-label');
  if (visitLabel) {
    visitLabel.textContent = `${getVisitsTodayCount()} entradas hoy · ${getDailyAfluencia()} afluencia diaria`;
  }
}

function renderAll() {
  renderDashboardMetrics();
  renderMembersTable();
  renderRecentActivity();
  renderFinancialSummary();
  updateChart();
}

document.addEventListener('DOMContentLoaded', () => {
  const canvas = document.getElementById('finance-chart');
  if (canvas && typeof Chart !== 'undefined') {
    financeChart = new Chart(canvas, {
      type: 'bar',
      data: {
        labels: ['Ingresos', 'Egresos', 'Utilidad'],
        datasets: [{
          label: 'MXN',
          data: [0, 0, 0],
          borderRadius: 14
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          y: { beginAtZero: false }
        }
      }
    });
  }

  const expenseForm = document.getElementById('expense-form');
  if (expenseForm) {
    expenseForm.addEventListener('submit', e => {
      e.preventDefault();
      const category = document.getElementById('expense-category')?.value;
      const amount = document.getElementById('expense-amount')?.value;
      const note = document.getElementById('expense-note')?.value;
      if (!category || !amount) return;
      addExpense({ category, amount, note });
      expenseForm.reset();
      renderAll();
    });
  }

  renderAll();
});

window.addEventListener('gym-state-changed', renderAll);
