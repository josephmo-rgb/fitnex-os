ensureLogin();

function getSelectedClientName() {
  return document.getElementById('sale-client')?.value?.trim() || '';
}

function getSelectedClient() {
  const name = getSelectedClientName();
  if (!name) return null;
  return estadoGym.clients.find(client => client.nombre === name) || null;
}

function getClientMembershipMessage(name) {
  if (!name) return 'Ingresa un ID válido para registrar la venta.';
  const client = estadoGym.clients.find(c => c.nombre === name);
  if (!client) return 'El cliente seleccionado no existe en el sistema.';
  if (client.membershipType === 'DIAMOND') {
    return `${client.nombre} · ${client.memberCode} · DIAMOND · 5% de descuento automático.`;
  }
  return `${client.nombre} · ${client.memberCode} · GOLD · venta normal sin descuento.`;
}

function renderClientSelect() {
  const select = document.getElementById('sale-client');
  const info = document.getElementById('sale-client-info');
  if (!select) return;

  const previous = select.value;
  select.innerHTML = '';

  const general = document.createElement('option');
  general.value = '';
  general.textContent = 'Selecciona un miembro para prellenar el ID';
  select.appendChild(general);

  [...estadoGym.clients]
    .slice()
    .sort((a, b) => (a.nombre || '').localeCompare(b.nombre || ''))
    .forEach(client => {
      const option = document.createElement('option');
      option.value = client.nombre;
      option.textContent = `${client.nombre} · ${client.memberCode || 'SIN ID'} · ${client.membershipType || 'GOLD'}`;
      select.appendChild(option);
    });

  if (previous) select.value = previous;
  if (info) info.textContent = getClientMembershipMessage(select.value);
}

async function promptMemberId(defaultValue = '') {
  return openAppDialog({
    title: 'Validación por ID',
    message: 'Es obligatorio ingresar el ID del miembro antes de finalizar la venta.',
    icon: '🪪',
    tone: 'info',
    inputLabel: 'ID del miembro',
    inputPlaceholder: 'GLD-001 o DMD-001',
    inputValue: defaultValue,
    helpText: 'Si el ID pertenece a un miembro DIAMOND se aplicará automáticamente el 5% de descuento.',
    confirmText: 'Validar y vender',
    cancelText: 'Cancelar'
  });
}

async function showSaleError(message) {
  await openAppDialog({
    title: 'No se pudo completar la venta',
    message,
    icon: '⛔',
    tone: 'danger',
    confirmText: 'Entendido',
    cancelText: '',
    destructive: false
  });
}

function renderTienda() {
  renderClientSelect();

  const grid = document.getElementById('store-grid');
  const list = document.getElementById('listaVentas');
  const salesCount = document.getElementById('ventas-count');
  const incomeCount = document.getElementById('tienda-income');
  const stockLabel = document.getElementById('tienda-stock');

  if (salesCount) salesCount.textContent = getSalesTodayCount();
  if (incomeCount) incomeCount.textContent = money(getMonthlyIncome());
  if (stockLabel) stockLabel.textContent = `${getInventoryUnits()} unidades`;
  const productsCount = document.getElementById('tienda-products');
  if (productsCount) productsCount.textContent = getInventoryProducts();

  if (grid) {
    grid.innerHTML = '';
    if (!estadoGym.products.length) {
      grid.innerHTML = '<div class="empty">Aún no hay productos en catálogo.</div>';
    } else {
      [...estadoGym.products].forEach(product => {
        const card = document.createElement('article');
        card.className = 'store-card';
        const canSell = Number(product.stock) > 0 && Number(product.venta) > 0;
        card.innerHTML = `
          <div class="store-card__top">
            <div>
              <h3>${product.nombre}</h3>
              <p>${product.categoria || 'Producto'}</p>
            </div>
            <span class="badge ${product.stock > 0 ? 'success' : 'warning'}">Stock: ${product.stock}</span>
          </div>
          <div class="store-card__price">
            <span>Venta</span>
            <strong>${money(product.venta)}</strong>
          </div>
          <div class="store-card__price">
            <span>Compra</span>
            <strong>${money(product.compra)}</strong>
          </div>
          <div class="store-card__actions">
            <input class="input" type="number" min="1" value="1" data-qty="${product.id}">
            <button class="btn" data-buy="${product.id}" ${canSell ? '' : 'disabled'}>Vender</button>
          </div>
          ${!canSell ? '<p class="small">Configura stock y precio desde Stock.</p>' : ''}
        `;
        grid.appendChild(card);
      });

      grid.querySelectorAll('[data-buy]').forEach(button => {
        button.addEventListener('click', async () => {
          const id = button.getAttribute('data-buy');
          const input = grid.querySelector(`[data-qty="${id}"]`);
          const qty = Number(input?.value || 1);
          const client = getSelectedClient();
          const defaultId = client?.memberCode || '';
          const modal = await promptMemberId(defaultId);
          if (!modal.confirmed) return;

          const memberId = String(modal.value || '').trim();
          if (!memberId) {
            await showSaleError('Debes ingresar un ID válido antes de completar la venta.');
            return;
          }

          const result = sellProduct(id, qty, { memberId });
          if (!result.ok) {
            if (result.reason === 'stock') {
              await showSaleError('No hay stock suficiente para completar la venta.');
            } else if (result.reason === 'member_required') {
              await showSaleError('Debes ingresar un ID válido antes de completar la venta.');
            } else if (result.reason === 'member_not_found') {
              await showSaleError('ID no encontrado o no corresponde al rango de la venta.');
            } else {
              await showSaleError('La venta no pudo procesarse.');
            }
            return;
          }
          renderTienda();
        });
      });
    }
  }

  if (list) {
    list.innerHTML = '';
    const ventas = [...estadoGym.sales].reverse();
    if (!ventas.length) {
      list.innerHTML = '<li class="empty">No hay ventas registradas.</li>';
    } else {
      ventas.forEach(v => {
        const li = document.createElement('li');
        li.className = `list-item ${v.diamondSale || Number(v.discountRate) > 0 ? 'list-item--diamond' : ''}`;
        const discountLine = v.discountAmount
          ? `<p class="list-item__sub">${v.discountLabel || '5% Descuento Aplicado'} · Descuento: ${money(v.discountAmount)} · Costo: ${money(v.costTotal || 0)}</p>`
          : `<p class="list-item__sub">Costo: ${money(v.costTotal || 0)}</p>`;
        li.innerHTML = `
          <div class="list-item__meta">
            <p class="list-item__title">
              ${v.productName}${v.clientName ? ` · ${v.clientName}` : ''}
              ${(v.diamondSale || Number(v.discountRate) > 0) ? '<span class="sale-diamond-tag">DIAMOND</span>' : ''}
            </p>
            <p class="list-item__sub">${v.quantity} unidad(es) · ${formatDateTime(v.createdAt)}${v.clientMemberCode ? ` · ID: ${v.clientMemberCode}` : ''}${v.clientMembershipPlan ? ` · ${v.clientMembershipPlan}` : ''}</p>
            ${discountLine}
          </div>
          <span class="badge ${v.diamondSale || Number(v.discountRate) > 0 ? 'diamond' : 'success'}">${money(v.total)}</span>
        `;
        list.appendChild(li);
      });
    }
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const selector = document.getElementById('sale-client');
  if (selector) selector.addEventListener('change', () => {
    const info = document.getElementById('sale-client-info');
    if (info) info.textContent = getClientMembershipMessage(selector.value);
  });
  renderTienda();
});

window.addEventListener('gym-state-changed', renderTienda);
