ensureLogin();

const STOCK_MODAL_ID = 'stock-edit-modal';

function ensureStockModal() {
  let modal = document.getElementById(STOCK_MODAL_ID);
  if (modal) return modal;

  modal = document.createElement('div');
  modal.id = STOCK_MODAL_ID;
  modal.className = 'stock-modal';
  modal.setAttribute('aria-hidden', 'true');
  modal.innerHTML = `
    <div class="stock-modal__backdrop" data-close-stock-modal></div>
    <div class="stock-modal__dialog" role="dialog" aria-modal="true" aria-labelledby="stock-modal-title">
      <div class="stock-modal__header">
        <div>
          <p class="stock-modal__eyebrow">Editar producto</p>
          <h3 id="stock-modal-title">Producto</h3>
          <p id="stock-modal-subtitle">Actualiza la información del inventario con una interfaz limpia y profesional.</p>
        </div>
        <button type="button" class="icon-button" data-close-stock-modal aria-label="Cerrar edición">✕</button>
      </div>

      <div class="stock-modal__summary">
        <article class="stock-mini-card">
          <span class="stock-mini-card__label">Precio de compra</span>
          <strong id="stock-modal-preview-compra">$0</strong>
        </article>
        <article class="stock-mini-card">
          <span class="stock-mini-card__label">Precio de venta</span>
          <strong id="stock-modal-preview-venta">$0</strong>
        </article>
        <article class="stock-mini-card">
          <span class="stock-mini-card__label">Margen estimado</span>
          <strong id="stock-modal-preview-margin">—</strong>
        </article>
        <article class="stock-mini-card">
          <span class="stock-mini-card__label">Stock actual</span>
          <strong id="stock-modal-preview-stock">0 uds</strong>
        </article>
      </div>

      <form id="stock-edit-form" class="stock-modal__form">
        <input type="hidden" id="stock-edit-id">
        <div class="form-grid">
          <div class="field">
            <label for="stock-edit-nombre">Nombre del producto</label>
            <input id="stock-edit-nombre" class="input" type="text" placeholder="Ej. Proteína Whey">
          </div>

          <div class="field">
            <label for="stock-edit-categoria">Categoría</label>
            <input id="stock-edit-categoria" class="input" type="text" placeholder="Ej. Suplemento">
          </div>

          <div class="field">
            <label for="stock-edit-compra">Precio de compra</label>
            <input id="stock-edit-compra" class="input" type="number" min="0" step="1" placeholder="0">
          </div>

          <div class="field">
            <label for="stock-edit-venta">Precio de venta</label>
            <input id="stock-edit-venta" class="input" type="number" min="0" step="1" placeholder="0">
          </div>

          <div class="field span-2">
            <label for="stock-edit-stock">Unidades en stock</label>
            <input id="stock-edit-stock" class="input" type="number" min="0" step="1" placeholder="0">
          </div>
        </div>

        <div class="stock-modal__actions">
          <button type="button" class="btn btn-secondary" data-close-stock-modal>Cancelar</button>
          <button type="submit" class="btn">Guardar cambios</button>
        </div>
      </form>
    </div>
  `;

  document.body.appendChild(modal);

  modal.querySelectorAll('[data-close-stock-modal]').forEach(btn => btn.addEventListener('click', closeStockModal));
  modal.addEventListener('click', e => {
    if (e.target === modal) closeStockModal();
  });

  modal.querySelector('#stock-edit-form').addEventListener('submit', handleStockEditSubmit);
  ['stock-edit-compra', 'stock-edit-venta', 'stock-edit-stock'].forEach(id => {
    const el = modal.querySelector(`#${id}`);
    el?.addEventListener('input', updateStockModalPreview);
  });

  return modal;
}

function openStockModal(productId) {
  const product = estadoGym.products.find(p => p.id === productId);
  if (!product) return;

  const modal = ensureStockModal();
  modal.dataset.productId = productId;
  modal.classList.add('is-open');
  modal.setAttribute('aria-hidden', 'false');

  modal.querySelector('#stock-modal-title').textContent = product.nombre;
  modal.querySelector('#stock-modal-subtitle').textContent = `Edita la ficha del producto ${product.nombre} sin usar prompts del navegador.`;
  modal.querySelector('#stock-edit-id').value = product.id;
  modal.querySelector('#stock-edit-nombre').value = product.nombre || '';
  modal.querySelector('#stock-edit-categoria').value = product.categoria || '';
  modal.querySelector('#stock-edit-compra').value = Number(product.compra) || 0;
  modal.querySelector('#stock-edit-venta').value = Number(product.venta) || 0;
  modal.querySelector('#stock-edit-stock').value = Number(product.stock) || 0;

  updateStockModalPreview();
  window.requestAnimationFrame(() => modal.querySelector('#stock-edit-nombre')?.focus());
}

function closeStockModal() {
  const modal = document.getElementById(STOCK_MODAL_ID);
  if (!modal) return;
  modal.classList.remove('is-open');
  modal.setAttribute('aria-hidden', 'true');
}

function updateStockModalPreview() {
  const modal = document.getElementById(STOCK_MODAL_ID);
  if (!modal || !modal.classList.contains('is-open')) return;

  const compra = Number(modal.querySelector('#stock-edit-compra')?.value) || 0;
  const venta = Number(modal.querySelector('#stock-edit-venta')?.value) || 0;
  const stock = Number(modal.querySelector('#stock-edit-stock')?.value) || 0;
  const margin = venta > 0 ? ((venta - compra) / venta) * 100 : 0;

  const compraEl = modal.querySelector('#stock-modal-preview-compra');
  const ventaEl = modal.querySelector('#stock-modal-preview-venta');
  const marginEl = modal.querySelector('#stock-modal-preview-margin');
  const stockEl = modal.querySelector('#stock-modal-preview-stock');

  if (compraEl) compraEl.textContent = money(compra);
  if (ventaEl) ventaEl.textContent = money(venta);
  if (marginEl) marginEl.textContent = venta > 0 ? `${margin.toFixed(1)}%` : '—';
  if (stockEl) stockEl.textContent = `${stock} uds`;
}

function handleStockEditSubmit(event) {
  event.preventDefault();
  const modal = document.getElementById(STOCK_MODAL_ID);
  const id = modal?.querySelector('#stock-edit-id')?.value;
  if (!id) return;

  const nombre = modal.querySelector('#stock-edit-nombre')?.value.trim();
  const categoria = modal.querySelector('#stock-edit-categoria')?.value.trim();
  const compra = modal.querySelector('#stock-edit-compra')?.value;
  const venta = modal.querySelector('#stock-edit-venta')?.value;
  const stock = modal.querySelector('#stock-edit-stock')?.value;

  editProduct(id, { nombre, categoria, compra, venta, stock });
  closeStockModal();
  renderStock();
}

async function confirmDeleteProduct(productId) {
  const product = estadoGym.products.find(p => p.id === productId);
  if (!product) return;

  const response = await openAppDialog({
    title: '¿Estás seguro de eliminar este producto?',
    message: 'Esta acción es irreversible. El producto se borrará permanentemente de Stock y se actualizarán las métricas del Dashboard.',
    icon: '🗑️',
    tone: 'danger',
    confirmText: 'Sí, eliminar',
    cancelText: 'Cancelar',
    destructive: true
  });

  if (!response.confirmed) return;
  removeProduct(productId);
  renderStock();
}

function renderStock() {
  const list = document.getElementById('listaProductos');
  const count = document.getElementById('stock-count');
  const totalUnits = document.getElementById('stock-units');

  if (count) count.textContent = getInventoryProducts();
  if (totalUnits) totalUnits.textContent = getInventoryUnits();

  if (!list) return;
  list.innerHTML = '';

  if (!estadoGym.products.length) {
    list.innerHTML = '<li class="empty">Aún no hay productos en stock.</li>';
    return;
  }

  [...estadoGym.products].forEach(product => {
    const stock = Number(product.stock) || 0;
    const sale = Number(product.venta) || 0;
    const purchase = Number(product.compra) || 0;
    const hasPrices = sale > 0 || purchase > 0;
    const lowStock = stock <= 5;
    const margin = sale > 0 ? ((sale - purchase) / sale) * 100 : 0;

    const li = document.createElement('li');
    li.className = 'stock-card';
    li.innerHTML = `
      <div class="stock-card__top">
        <div class="stock-card__identity">
          <div class="stock-avatar">${(product.nombre || '?').trim().charAt(0).toUpperCase()}</div>
          <div>
            <p class="stock-card__title">${product.nombre}</p>
            <p class="stock-card__sub">${product.categoria || 'General'}</p>
          </div>
        </div>
        <span class="pill ${stock > 0 ? 'pill--active' : 'pill--inactive'}">
          ${stock > 0 ? 'Disponible' : 'Sin stock'}
        </span>
      </div>

      <div class="stock-card__stats">
        <div class="stock-stat">
          <span>Compra</span>
          <strong>${money(purchase)}</strong>
        </div>
        <div class="stock-stat">
          <span>Venta</span>
          <strong>${money(sale)}</strong>
        </div>
        <div class="stock-stat">
          <span>Margen</span>
          <strong>${hasPrices ? `${margin.toFixed(1)}%` : '—'}</strong>
        </div>
        <div class="stock-stat">
          <span>Stock</span>
          <strong class="${lowStock ? 'stock-warning' : ''}">${stock}</strong>
        </div>
      </div>

      <div class="stock-card__footer">
        <button type="button" class="btn btn-secondary" data-edit="${product.id}">Editar</button>
        <button type="button" class="btn btn-danger" data-delete="${product.id}">Borrar</button>
      </div>
    `;
    list.appendChild(li);
  });

  list.querySelectorAll('[data-edit]').forEach(btn => {
    btn.addEventListener('click', () => openStockModal(btn.getAttribute('data-edit')));
  });

  list.querySelectorAll('[data-delete]').forEach(btn => {
    btn.addEventListener('click', () => confirmDeleteProduct(btn.getAttribute('data-delete')));
  });
}

function agregarProducto() {
  const nombre = document.getElementById('producto')?.value.trim();
  const compra = document.getElementById('precioCompra')?.value;
  const venta = document.getElementById('precioVenta')?.value;
  const cantidad = document.getElementById('cantidad')?.value;
  if (!nombre) return;

  addProduct({ nombre, compra, venta, stock: cantidad });

  ['producto', 'precioCompra', 'precioVenta', 'cantidad'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  renderStock();
}

document.addEventListener('DOMContentLoaded', () => {
  ensureStockModal();
  renderStock();
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeStockModal();
  });
});

window.addEventListener('gym-state-changed', renderStock);
