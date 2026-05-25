const STORAGE_KEY = 'gymSystemState_v3';
const LEGACY_KEYS = ['clientes', 'membresias', 'ventas', 'visitas', 'productos', 'gastos', 'login', 'gymSystemEnterprise', 'gymSystemState_v2'];
const FACE_MATCH_THRESHOLD = 0.58;
const FACE_MODEL_PATHS = ['./models', 'https://justadudewhohacks.github.io/face-api.js/models'];


const MEMBERSHIP_PLANS = {
  GOLD: {
    id: 'gold',
    code: 'GOLD',
    label: 'Plan GOLD',
    storeDiscountRate: 0,
    benefits: ['Acceso al gym', 'Uso de regaderas']
  },
  DIAMOND: {
    id: 'diamond',
    code: 'DIAMOND',
    label: 'Plan DIAMOND',
    storeDiscountRate: 0.05,
    benefits: ['Acceso al gym', 'Uso de regaderas', 'Spa de masajes', 'Cortes de pelo', '5% de descuento en mercancía']
  }
};

const MEMBERSHIP_DURATION_OPTIONS = [
  { months: 1, days: 30, label: '1 mes' },
  { months: 3, days: 90, label: '3 meses' },
  { months: 6, days: 180, label: '6 meses' },
  { months: 12, days: 365, label: '12 meses' }
];

const MEMBERSHIP_PRICING = {
  GOLD: { 1: 1390, 3: 3690, 6: 6490, 12: 11990 },
  DIAMOND: { 1: 1990, 3: 5490, 6: 9990, 12: 17990 }
};

const MEMBER_CODE_PREFIX = {
  GOLD: 'GLD',
  DIAMOND: 'DMD'
};


const DEFAULT_PRODUCTS = [
  { id: crypto.randomUUID(), nombre: 'Proteína', compra: 0, venta: 0, stock: 0, categoria: 'Suplemento', creadoEn: new Date().toISOString() },
  { id: crypto.randomUUID(), nombre: 'Creatina', compra: 0, venta: 0, stock: 0, categoria: 'Suplemento', creadoEn: new Date().toISOString() },
  { id: crypto.randomUUID(), nombre: 'Agua', compra: 0, venta: 0, stock: 0, categoria: 'Bebida', creadoEn: new Date().toISOString() },
  { id: crypto.randomUUID(), nombre: 'Ropa deportiva', compra: 0, venta: 0, stock: 0, categoria: 'Textil', creadoEn: new Date().toISOString() },
  { id: crypto.randomUUID(), nombre: 'Accesorios', compra: 0, venta: 0, stock: 0, categoria: 'Accesorio', creadoEn: new Date().toISOString() }
];

function normalizeDescriptor(descriptor) {
  if (!descriptor) return null;
  if (Array.isArray(descriptor)) return descriptor.map(Number).filter(n => Number.isFinite(n));
  if (typeof descriptor === 'string') {
    try {
      const parsed = JSON.parse(descriptor);
      return Array.isArray(parsed) ? parsed.map(Number).filter(n => Number.isFinite(n)) : null;
    } catch (_) {
      return null;
    }
  }
  if (descriptor instanceof Float32Array || descriptor instanceof Float64Array) {
    return Array.from(descriptor).map(Number).filter(n => Number.isFinite(n));
  }
  return null;
}

function normalizeFaceData(face) {
  if (!face || typeof face !== 'object') return null;
  return {
    image: face.image || face.preview || face.photo || '',
    descriptor: normalizeDescriptor(face.descriptor),
    capturedAt: face.capturedAt || face.createdAt || new Date().toISOString(),
    source: face.source || 'webcam'
  };
}

function createEmptyState() {
  return {
    clients: [],
    memberships: [],
    visits: [],
    faceAccessLogs: [],
    sales: [],
    expenses: [],
    deletedProducts: [],
    products: DEFAULT_PRODUCTS.map(p => ({ ...p }))
  };
}

function getMembershipDurationByMonths(months) {
  return MEMBERSHIP_DURATION_OPTIONS.find(option => option.months === Number(months)) || null;
}

function buildMembershipRecordFromClient(client) {
  if (!client || !client.id) return null;

  const plan = normalizeMembershipPlan(client.membershipType || client.membershipPlan || client.planId || client.planCode || client.planName);
  const duration = getMembershipDurationByMonths(client.membershipDurationMonths || client.durationMonths || client.meses);
  if (!plan || !duration) return null;

  const startDate = safeDate(client.membershipStart || client.start || client.createdAt) || new Date();
  const endDate = safeDate(client.membershipEnd || client.end) || (() => {
    const computed = new Date(startDate);
    computed.setDate(startDate.getDate() + Number(duration.days));
    return computed;
  })();

  return {
    id: client.membershipRecordId || client.membershipId || client.id,
    nombre: client.nombre || '',
    clientId: client.id,
    clientMemberCode: client.memberCode || '',
    start: startDate.toISOString(),
    end: endDate.toISOString(),
    createdAt: client.membershipStart || client.createdAt || startDate.toISOString(),
    planId: plan.id,
    planCode: plan.code,
    planName: plan.label || plan.code,
    planPrice: Number(client.membershipAmount ?? client.membershipPrice ?? getMembershipPrice(plan.id, duration.months)) || 0,
    amount: Number(client.membershipAmount ?? client.membershipPrice ?? getMembershipPrice(plan.id, duration.months)) || 0,
    durationMonths: duration.months,
    durationDays: duration.days,
    storeDiscountRate: Number(client.membershipStoreDiscountRate ?? plan.storeDiscountRate) || 0,
    benefits: Array.isArray(client.membershipBenefits) && client.membershipBenefits.length ? [...client.membershipBenefits] : [...plan.benefits],
    source: 'client'
  };
}

function syncMembershipRecords(state) {
  const records = [];
  const seen = new Set();

  (Array.isArray(state.clients) ? state.clients : []).forEach(client => {
    const record = buildMembershipRecordFromClient(client);
    if (!record) return;
    const key = `client:${record.clientId}`;
    if (seen.has(key)) return;
    seen.add(key);
    records.push(record);
  });

  (Array.isArray(state.memberships) ? state.memberships : []).forEach(m => {
    const normalizedClientId = m.clientId ? `client:${m.clientId}` : '';
    const normalizedName = `name:${normalizeName(m.nombre)}:${String(m.start || '')}`;
    const key = normalizedClientId || normalizedName;
    if (seen.has(key)) return;

    const start = m.start || m.createdAt || new Date().toISOString();
    const duration = normalizeMembershipDuration(m);
    const plan = normalizeMembershipPlan(m.planId || m.planCode || m.planName || m.plan);
    const amount = Number(m.amount ?? m.price ?? m.planPrice ?? getMembershipPrice(plan?.id || plan?.code || m.planId || m.plan, duration.months)) || 0;

    records.push({
      id: m.id || crypto.randomUUID(),
      nombre: m.nombre || '',
      clientId: m.clientId || '',
      clientMemberCode: m.clientMemberCode || '',
      start,
      end: m.end || m.vencimiento || m.expiry || null,
      createdAt: m.createdAt || start,
      planId: plan?.id || (m.planId ? String(m.planId).toLowerCase() : ''),
      planCode: plan?.code || m.planCode || '',
      planName: plan?.code || m.planName || m.plan || (m.planId ? String(m.planId).toUpperCase() : ''),
      planPrice: Number(m.planPrice ?? amount) || 0,
      amount,
      durationMonths: Number(m.durationMonths ?? duration.months) || duration.months,
      durationDays: Number(m.durationDays ?? duration.days) || duration.days,
      storeDiscountRate: Number(m.storeDiscountRate ?? plan?.storeDiscountRate ?? 0) || 0,
      benefits: Array.isArray(m.benefits) && m.benefits.length ? m.benefits : (plan?.benefits || []),
      source: m.source || 'legacy'
    });
    seen.add(key);
  });

  return records;
}

function normalizeMembershipPlan(planId) {
  const normalizedId = String(planId || '').trim().toLowerCase();
  return Object.values(MEMBERSHIP_PLANS).find(plan => plan.id === normalizedId) || null;
}


function sanitizeMembershipType(value) {
  const normalized = String(value || '').trim().toUpperCase();
  if (!normalized) return '';
  if (normalized === 'DIAMOND') return 'DIAMOND';
  if (normalized === 'GOLD') return 'GOLD';
  return '';
}

function memberCodePrefixFor(type) {
  return MEMBER_CODE_PREFIX[sanitizeMembershipType(type)] || 'GLD';
}

function parseMemberCodeSequence(code, type) {
  const prefix = memberCodePrefixFor(type);
  const value = String(code || '').trim().toUpperCase();
  const match = value.match(new RegExp(`^${prefix}-(\d+)$`, 'i'));
  if (!match) return null;
  return Number(match[1]) || null;
}

function generateMemberCode(type, existingClients = []) {
  const normalizedType = sanitizeMembershipType(type);
  const prefix = memberCodePrefixFor(normalizedType);
  const used = new Set();

  existingClients.forEach(client => {
    if (sanitizeMembershipType(client?.membershipType) !== normalizedType) return;
    const seq = parseMemberCodeSequence(client?.memberCode, normalizedType);
    if (Number.isFinite(seq) && seq > 0) used.add(seq);
  });

  let next = 1;
  while (used.has(next)) next += 1;
  return `${prefix}-${String(next).padStart(3, '0')}`;
}

function normalizeMemberCode(code, type) {
  const normalized = String(code || '').trim().toUpperCase();
  if (!normalized) return '';
  const prefix = memberCodePrefixFor(type);
  const seq = parseMemberCodeSequence(normalized, type);
  if (!seq) return normalized.startsWith(prefix) ? normalized : `${prefix}-${normalized.replace(/[^0-9]/g, '') || '001'}`;
  return `${prefix}-${String(seq).padStart(3, '0')}`;
}

function getMembershipPrice(planId, months) {
  const plan = normalizeMembershipPlan(planId);
  const duration = MEMBERSHIP_DURATION_OPTIONS.find(option => option.months === Number(months));
  if (!plan || !duration) return 0;
  return Number(MEMBERSHIP_PRICING[plan.code]?.[duration.months]) || 0;
}

function getMembershipQuote(planId, months) {
  const plan = normalizeMembershipPlan(planId);
  const duration = MEMBERSHIP_DURATION_OPTIONS.find(option => option.months === Number(months));
  const total = getMembershipPrice(planId, months);
  return {
    plan,
    duration,
    total,
    perMonth: duration && total ? roundMoney(total / duration.months) : 0
  };
}

function inferDurationMonths(value) {
  const days = Number(value) || 0;
  if (days >= 340) return 12;
  if (days >= 150) return 6;
  if (days >= 75) return 3;
  if (days >= 20) return 1;
  return 1;
}

function normalizeMembershipDuration(membership) {
  const months = Number(membership?.durationMonths ?? membership?.months ?? inferDurationMonths(membership?.durationDays ?? membership?.dias ?? membership?.days));
  const duration = MEMBERSHIP_DURATION_OPTIONS.find(option => option.months === months) || MEMBERSHIP_DURATION_OPTIONS[0];
  return {
    months: duration.months,
    days: duration.days,
    label: duration.label
  };
}

function getClientByName(nombre) {
  const target = normalizeName(nombre);
  if (!target) return null;
  return estadoGym.clients.find(client => normalizeName(client.nombre) === target) || null;
}

function getClientByMemberCode(memberCode) {
  const target = String(memberCode || '').trim().toUpperCase();
  if (!target) return null;
  return estadoGym.clients.find(client => String(client.memberCode || '').trim().toUpperCase() === target) || null;
}

function getClientByIdentifier(identifier) {
  const direct = getClientByMemberCode(identifier) || getClientByName(identifier);
  if (direct) return direct;

  const target = String(identifier || '').trim().toUpperCase();
  if (!target) return null;

  const membership = [...estadoGym.memberships]
    .slice()
    .reverse()
    .find(m => String(m.clientMemberCode || '').trim().toUpperCase() === target);

  if (!membership) return null;

  const linkedClient = membership.clientId ? getClientById(membership.clientId) : null;
  if (linkedClient) return linkedClient;

  return {
    id: membership.clientId || membership.id || target,
    nombre: membership.nombre || '',
    membershipType: sanitizeMembershipType(membership.planCode || membership.planName || membership.membershipType || ''),
    memberCode: normalizeMemberCode(membership.clientMemberCode || target, membership.planCode || membership.planName || membership.membershipType || '')
  };
}

function getClientDisplayLabel(client) {
  if (!client) return '—';
  const code = client.memberCode ? ` · ${client.memberCode}` : '';
  const plan = client.membershipType ? ` · ${client.membershipType}` : '';
  return `${client.nombre || 'Sin nombre'}${code}${plan}`;
}



function normalizeState(input) {
  const base = createEmptyState();
  const state = input && typeof input === 'object' ? input : {};

  let clients = Array.isArray(state.clients)
    ? state.clients.map(c => ({
        id: c.id || crypto.randomUUID(),
        nombre: c.nombre || '',
        birthday: c.birthday || c.cumpleanos || '',
        phone: c.phone || c.telefono || '',
        membershipType: sanitizeMembershipType(c.membershipType || c.plan || c.planName || c.membershipPlan || ''),
        membershipDurationMonths: Number(c.membershipDurationMonths || c.durationMonths || c.meses || 0),
        membershipStart: c.membershipStart || c.start || '',
        membershipEnd: c.membershipEnd || c.end || '',
        membershipAmount: Number(c.membershipAmount || c.membershipPrice || c.amount || 0) || 0,
        membershipStoreDiscountRate: Number(c.membershipStoreDiscountRate || c.storeDiscountRate || 0) || 0,
        membershipBenefits: Array.isArray(c.membershipBenefits) ? c.membershipBenefits : [],
        membershipPlan: c.membershipPlan || c.planCode || c.plan || c.planName || '',
        memberCode: normalizeMemberCode(c.memberCode || c.memberId || '', c.membershipType || c.plan || c.planName || c.membershipPlan || ''),
        face: normalizeFaceData(c.face || c.faceData || c.faceCapture),
        createdAt: c.createdAt || new Date().toISOString(),
        updatedAt: c.updatedAt || c.createdAt || new Date().toISOString()
      }))
    : [];

  const usedCodes = {
    GOLD: new Set(),
    DIAMOND: new Set()
  };

  clients.forEach(client => {
    const type = sanitizeMembershipType(client.membershipType);
    const seq = parseMemberCodeSequence(client.memberCode, type);
    if (Number.isFinite(seq) && seq > 0) usedCodes[type].add(seq);
  });

  clients = clients.map(client => {
    const type = sanitizeMembershipType(client.membershipType);
    if (client.memberCode) {
      return { ...client, membershipType: type, memberCode: normalizeMemberCode(client.memberCode, type) };
    }
    let next = 1;
    while (usedCodes[type].has(next)) next += 1;
    usedCodes[type].add(next);
    return {
      ...client,
      membershipType: type,
      memberCode: `${memberCodePrefixFor(type)}-${String(next).padStart(3, '0')}`
    };
  });

  base.clients = clients;

  base.memberships = syncMembershipRecords({
    clients: base.clients,
    memberships: Array.isArray(state.memberships)
      ? state.memberships.map(m => {
          const start = m.start || m.createdAt || new Date().toISOString();
          const duration = normalizeMembershipDuration(m);
          const plan = normalizeMembershipPlan(m.planId || m.plan || m.planName);
          const legacyAmount = Number(m.amount ?? m.price ?? m.planPrice ?? 0) || 0;
          const amount = legacyAmount || getMembershipPrice(plan?.id || plan?.code || m.planId || m.plan, duration.months);

          return {
            id: m.id || crypto.randomUUID(),
            nombre: m.nombre || '',
            clientId: m.clientId || '',
            clientMemberCode: m.clientMemberCode || '',
            start,
            end: m.end || m.vencimiento || m.expiry || null,
            createdAt: m.createdAt || start,
            planId: plan?.id || (m.planId ? String(m.planId).toLowerCase() : ''),
            planCode: plan?.code || m.planCode || '',
            planName: plan?.code || m.planName || m.plan || (m.planId ? String(m.planId).toUpperCase() : ''),
            planPrice: Number(m.planPrice ?? amount) || 0,
            amount: Number(amount) || 0,
            durationMonths: Number(m.durationMonths ?? duration.months) || duration.months,
            durationDays: Number(m.durationDays ?? duration.days) || duration.days,
            storeDiscountRate: Number(m.storeDiscountRate ?? plan?.storeDiscountRate ?? 0) || 0,
            benefits: Array.isArray(m.benefits) && m.benefits.length ? m.benefits : (plan?.benefits || []),
            source: m.source || 'legacy'
          };
        })
      : []
  });

  base.visits = Array.isArray(state.visits)
    ? state.visits.map(v => ({
        id: v.id || crypto.randomUUID(),
        nombre: v.nombre || '',
        clientId: v.clientId || '',
        method: v.method || 'manual',
        accessGranted: Boolean(v.accessGranted ?? true),
        verified: Boolean(v.verified ?? v.method === 'face'),
        membershipPlan: v.membershipPlan || '',
        reason: v.reason || '',
        createdAt: v.createdAt || new Date().toISOString()
      }))
    : [];

  base.faceAccessLogs = Array.isArray(state.faceAccessLogs)
    ? state.faceAccessLogs.map(v => ({
        id: v.id || crypto.randomUUID(),
        clientId: v.clientId || '',
        nombre: v.nombre || '',
        status: v.status || 'pending',
        note: v.note || '',
        method: v.method || 'face',
        createdAt: v.createdAt || new Date().toISOString()
      }))
    : [];

  base.sales = Array.isArray(state.sales)
    ? state.sales.map(s => ({
      id: s.id || crypto.randomUUID(),
      productId: s.productId || '',
      productName: s.productName || '',
      quantity: Number(s.quantity) || 0,
      unitPrice: Number(s.unitPrice ?? s.grossUnitPrice ?? s.price ?? 0) || 0,
      grossTotal: Number(s.grossTotal ?? s.total ?? 0) || 0,
      discountRate: Number(s.discountRate ?? 0) || 0,
      discountAmount: Number(s.discountAmount ?? 0) || 0,
      total: Number(s.total ?? 0) || 0,
      purchaseUnitPrice: Number(s.purchaseUnitPrice ?? s.costUnitPrice ?? 0) || 0,
      costTotal: Number(s.costTotal ?? 0) || 0,
      profit: Number(s.profit ?? 0) || 0,
      clientId: s.clientId || '',
      clientName: s.clientName || '',
      clientMemberCode: s.clientMemberCode || '',
      clientMembershipType: sanitizeMembershipType(s.clientMembershipType || ''),
      clientMembershipPlan: s.clientMembershipPlan || '',
      diamondSale: Boolean(s.diamondSale ?? (Number(s.discountRate ?? 0) > 0)),
      discountLabel: s.discountLabel || (Number(s.discountRate ?? 0) > 0 ? `${Math.round((Number(s.discountRate) || 0) * 100)}% Descuento Aplicado` : ''),
      createdAt: s.createdAt || new Date().toISOString(),
      type: s.type || 'stock'
    }))
    : [];

  base.expenses = Array.isArray(state.expenses)
    ? state.expenses.map(e => ({
      id: e.id || crypto.randomUUID(),
      category: e.category || '',
      amount: Number(e.amount) || 0,
      note: e.note || '',
      createdAt: e.createdAt || new Date().toISOString()
    }))
    : [];

  base.deletedProducts = Array.isArray(state.deletedProducts)
    ? state.deletedProducts.map(p => ({
      ...p,
      deletedAt: p.deletedAt || p.createdAt || new Date().toISOString()
    }))
    : [];

  base.products = Array.isArray(state.products) && state.products.length ? state.products : createEmptyState().products;

  return base;
}

function clearLegacyData() {
  LEGACY_KEYS.forEach(key => {
    try { localStorage.removeItem(key); } catch (_) {}
  });
}

function loadGymState() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    clearLegacyData();
    const fresh = createEmptyState();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
    return fresh;
  }

  try {
    return normalizeState(JSON.parse(raw));
  } catch (error) {
    console.error('No se pudo leer el estado del sistema', error);
    const fresh = createEmptyState();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
    return fresh;
  }
}

let estadoGym = loadGymState();

function saveGymState(nextState = estadoGym) {
  estadoGym = normalizeState(nextState);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(estadoGym));
  window.dispatchEvent(new CustomEvent('gym-state-changed', { detail: estadoGym }));
  return estadoGym;
}

function updateGymState(mutator) {
  const draft = normalizeState(typeof structuredClone === 'function' ? structuredClone(estadoGym) : JSON.parse(JSON.stringify(estadoGym)));
  const result = mutator(draft) || draft;
  return saveGymState(result);
}

function money(value) {
  const number = Number(value) || 0;
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
  }).format(number);
}

function roundMoney(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function safeDate(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatDate(value) {
  const d = safeDate(value);
  return d ? d.toLocaleDateString('es-MX', { year: 'numeric', month: 'short', day: '2-digit' }) : '—';
}

function formatDateTime(value) {
  const d = safeDate(value);
  return d ? d.toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' }) : '—';
}

function daysUntil(value) {
  const d = safeDate(value);
  if (!d) return 0;
  const diff = d.setHours(0,0,0,0) - new Date().setHours(0,0,0,0);
  return Math.ceil(diff / 86400000);
}

function sameMonth(value, ref = new Date()) {
  const d = safeDate(value);
  if (!d) return false;
  return d.getFullYear() === ref.getFullYear() && d.getMonth() === ref.getMonth();
}

function isSameDay(value, ref = new Date()) {
  const d = safeDate(value);
  if (!d) return false;
  return d.toDateString() === ref.toDateString();
}

function animateNumber(el, target, duration = 450, prefix = '', suffix = '') {
  if (!el) return;
  const start = Number(el.dataset.current || 0);
  const end = Number(target) || 0;
  const steps = 18;
  const delta = (end - start) / steps;
  let current = start;
  let frame = 0;

  const tick = () => {
    frame += 1;
    current += delta;
    if (frame >= steps) current = end;
    el.textContent = `${prefix}${Math.round(current).toLocaleString('es-MX')}${suffix}`;
    el.dataset.current = current.toString();
    if (frame < steps) requestAnimationFrame(tick);
  };

  if (duration === 0) {
    el.textContent = `${prefix}${Math.round(end).toLocaleString('es-MX')}${suffix}`;
    el.dataset.current = end.toString();
    return;
  }

  requestAnimationFrame(tick);
}

function setActiveNav() {
  const current = location.pathname.split('/').pop();
  document.querySelectorAll('.nav a').forEach(a => {
    const href = a.getAttribute('href');
    if (href && href.split('/').pop() === current) a.classList.add('is-active');
  });
}

function ensureDashboard() {
  if (localStorage.getItem('gymSystemAuth') !== 'true') {
    window.location.href = 'index.html';
  }
}

function ensureLogin() {
  return ensureDashboard();
}

function logout() {
  localStorage.removeItem('gymSystemAuth');
  window.location.href = 'index.html';
}

function normalizeName(value) {
  return String(value || '').trim().toLowerCase();
}


function addClient(payload) {
  const data = typeof payload === 'object' && payload !== null ? payload : { nombre: payload };
  const nombre = String(data.nombre || '').trim();
  if (!nombre) return false;

  const membershipType = sanitizeMembershipType(data.membershipType || data.plan || data.planName || data.membershipPlan || '');
  const membershipDurationMonths = Number(data.membershipDurationMonths || data.durationMonths || data.meses || 0);
  const membershipStart = String(data.membershipStart || data.start || '').trim();
  const startDate = safeDate(membershipStart) || (membershipDurationMonths ? new Date() : null);
  const resolvedStart = startDate ? startDate.toISOString() : '';
  const plan = normalizeMembershipPlan(membershipType);
  const duration = getMembershipDurationByMonths(membershipDurationMonths);
  const membershipAmount = Number(data.membershipAmount || data.membershipPrice || (plan && duration ? getMembershipPrice(plan.id, duration.months) : 0)) || 0;
  const membershipStoreDiscountRate = Number(data.membershipStoreDiscountRate || (plan ? plan.storeDiscountRate : 0)) || 0;
  const membershipEnd = String(data.membershipEnd || data.end || '').trim() || (resolvedStart && duration ? (() => {
    const end = new Date(resolvedStart);
    end.setDate(new Date(resolvedStart).getDate() + Number(duration.days));
    return end.toISOString();
  })() : '');
  const memberCode = generateMemberCode(membershipType || '', estadoGym.clients);

  const client = {
    id: crypto.randomUUID(),
    nombre,
    birthday: String(data.birthday || data.cumpleanos || '').trim(),
    phone: String(data.phone || data.telefono || '').trim(),
    membershipType,
    membershipPlan: data.membershipPlan || data.planCode || data.planName || membershipType,
    membershipDurationMonths,
    membershipStart: resolvedStart,
    membershipEnd,
    membershipAmount,
    membershipStoreDiscountRate,
    membershipBenefits: Array.isArray(data.membershipBenefits) ? data.membershipBenefits : (plan?.benefits || []),
    memberCode,
    face: normalizeFaceData(data.face || data.faceData || data.faceCapture),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  updateGymState(state => {
    state.clients.push(client);
    state.memberships = syncMembershipRecords(state);
  });

  return client;
}
function updateClientFace(clientId, faceData) {
  if (!clientId) return false;
  const face = normalizeFaceData(faceData);
  if (!face) return false;

  let updated = false;
  updateGymState(state => {
    const client = state.clients.find(c => c.id === clientId);
    if (!client) return;
    client.face = face;
    client.updatedAt = new Date().toISOString();
    updated = true;
  });
  return updated;
}

function getClientById(clientId) {
  return estadoGym.clients.find(c => c.id === clientId) || null;
}

function getClientByFaceDescriptor(descriptor) {
  const target = normalizeDescriptor(descriptor);
  if (!target || !target.length) return null;

  let bestClient = null;
  let bestDistance = Infinity;

  estadoGym.clients.forEach(client => {
    const stored = normalizeDescriptor(client?.face?.descriptor);
    if (!stored || stored.length !== target.length) return;

    const distance = stored.reduce((sum, value, idx) => {
      const diff = value - target[idx];
      return sum + (diff * diff);
    }, 0);
    const euclidean = Math.sqrt(distance);
    if (euclidean < bestDistance) {
      bestDistance = euclidean;
      bestClient = client;
    }
  });

  return bestClient && bestDistance <= FACE_MATCH_THRESHOLD ? { client: bestClient, distance: bestDistance } : null;
}

function recordFaceAccess({ client, status, note = '', method = 'face' }) {
  if (!client) return false;
  updateGymState(state => {
    state.faceAccessLogs.push({
      id: crypto.randomUUID(),
      clientId: client.id,
      nombre: client.nombre,
      status,
      note,
      method,
      createdAt: new Date().toISOString()
    });

    if (status === 'granted') {
      state.visits.push({
        id: crypto.randomUUID(),
        nombre: client.nombre,
        clientId: client.id,
        method,
        accessGranted: true,
        verified: method === 'face',
        membershipPlan: client.membershipType || getClientMembershipPlan(client.nombre) || '',
        reason: note,
        createdAt: new Date().toISOString()
      });
    }
  });
  return true;
}

function validateFaceAccess(client) {
  if (!client) {
    return { ok: false, reason: 'Cliente no encontrado.' };
  }
  const membership = getActiveMembershipByClientName(client.nombre);
  if (!membership) {
    return { ok: false, reason: 'Membresía vencida o inexistente.' };
  }
  return { ok: true, membership };
}

function compareFaceDescriptors(a, b) {
  const left = normalizeDescriptor(a);
  const right = normalizeDescriptor(b);
  if (!left || !right || left.length !== right.length) return Infinity;
  const sum = left.reduce((acc, value, idx) => {
    const diff = value - right[idx];
    return acc + (diff * diff);
  }, 0);
  return Math.sqrt(sum);
}



function addMembership({ nombre, months, planId }) {
  const plan = normalizeMembershipPlan(planId);
  const duration = MEMBERSHIP_DURATION_OPTIONS.find(option => option.months === Number(months));
  if (!nombre || !duration || !plan) return false;

  const start = new Date();
  const end = new Date(start);
  end.setDate(start.getDate() + Number(duration.days));

  const client = getClientByName(nombre);
  const price = getMembershipPrice(plan.id, duration.months);

  updateGymState(state => {
    let existingClient = state.clients.find(c => c.id === client?.id || normalizeName(c.nombre) === normalizeName(nombre.trim()));

    if (!existingClient) {
      return;
    }

    let memberCode = existingClient.memberCode || client?.memberCode || '';
    if (!memberCode) {
      memberCode = generateMemberCode(plan.code, state.clients);
    }

    existingClient.memberCode = normalizeMemberCode(memberCode, plan.code);
    existingClient.membershipType = plan.code;
    existingClient.membershipPlan = plan.code;
    existingClient.membershipDurationMonths = duration.months;
    existingClient.membershipStart = start.toISOString();
    existingClient.membershipEnd = end.toISOString();
    existingClient.membershipAmount = Number(price) || 0;
    existingClient.membershipStoreDiscountRate = Number(plan.storeDiscountRate) || 0;
    existingClient.membershipBenefits = [...plan.benefits];
    existingClient.updatedAt = new Date().toISOString();

    state.memberships = syncMembershipRecords(state);
  });
  return true;
}

function addVisit(nombre, meta = {}) {
  if (!nombre) return false;
  updateGymState(state => {
    state.visits.push({
      id: crypto.randomUUID(),
      nombre: nombre.trim(),
      clientId: meta.clientId || '',
      method: meta.method || 'manual',
      accessGranted: Boolean(meta.accessGranted ?? true),
      verified: Boolean(meta.verified ?? meta.method === 'face'),
      membershipPlan: meta.membershipPlan || '',
      reason: meta.reason || '',
      createdAt: new Date().toISOString()
    });
  });
  return true;
}

function addProduct({ nombre, compra, venta, stock, categoria = 'General' }) {
  if (!nombre) return false;
  updateGymState(state => {
    state.products.push({
      id: crypto.randomUUID(),
      nombre: nombre.trim(),
      compra: Number(compra) || 0,
      venta: Number(venta) || 0,
      stock: Number(stock) || 0,
      categoria,
      creadoEn: new Date().toISOString()
    });
  });
  return true;
}

function editProduct(id, changes = {}) {
  updateGymState(state => {
    const product = state.products.find(p => p.id === id);
    if (!product) return;
    Object.assign(product, {
      nombre: changes.nombre ?? product.nombre,
      compra: changes.compra !== undefined ? Number(changes.compra) || 0 : product.compra,
      venta: changes.venta !== undefined ? Number(changes.venta) || 0 : product.venta,
      stock: changes.stock !== undefined ? Number(changes.stock) || 0 : product.stock,
      categoria: changes.categoria ?? product.categoria
    });
  });
}

function removeProduct(id) {
  let removed = null;
  updateGymState(state => {
    const index = state.products.findIndex(p => p.id === id);
    if (index === -1) return;
    removed = state.products.splice(index, 1)[0];
    state.deletedProducts = Array.isArray(state.deletedProducts) ? state.deletedProducts : [];
    state.deletedProducts.push({
      ...removed,
      deletedAt: new Date().toISOString()
    });
  });
  return removed;
}

function getMembershipByClientName(nombre) {
  const target = normalizeName(nombre);
  if (!target) return null;

  const client = getClientByName(nombre);
  const clientRecord = buildMembershipRecordFromClient(client);
  if (clientRecord) return clientRecord;

  return [...estadoGym.memberships]
    .slice()
    .reverse()
    .find(m => normalizeName(m.nombre) === target) || null;
}

function getActiveMembershipByClientName(nombre) {
  const membership = getMembershipByClientName(nombre);
  const end = safeDate(membership?.end);
  if (!membership || !end || end < new Date()) return null;
  return membership;
}

function getClientStoreDiscountRate(nombre) {
  const membership = getActiveMembershipByClientName(nombre);
  return Number(membership?.storeDiscountRate) || 0;
}

function getClientMembershipPlan(nombre) {
  const membership = getActiveMembershipByClientName(nombre);
  return membership?.planCode || membership?.planName || '';
}

function getMembershipSummaryForClient(identifier) {
  const client = getClientByIdentifier(identifier) || getClientByName(identifier) || null;
  const membership = client
    ? (buildMembershipRecordFromClient(client) || getMembershipByClientName(client.nombre))
    : getMembershipByClientName(identifier);

  if (!membership) {
    return {
      client,
      membership: null,
      active: false,
      statusLabel: 'Sin membresía',
      statusClass: 'pill--pending',
      start: null,
      end: null,
      planLabel: '—',
      planCode: '',
      amount: 0
    };
  }

  const start = safeDate(membership.start);
  const end = safeDate(membership.end);
  const active = Boolean(end && end >= new Date().setHours(0, 0, 0, 0));

  return {
    client,
    membership,
    active,
    statusLabel: active ? 'Activa' : 'Vencida',
    statusClass: active ? 'pill--active' : 'pill--inactive',
    start,
    end,
    planLabel: membership.planName || membership.planCode || '—',
    planCode: membership.planCode || '',
    amount: Number(membership.amount) || 0
  };
}


function sellProduct(productId, quantity = 1, options = {}) {
  quantity = Number(quantity) || 0;
  if (quantity <= 0) return { ok: false, reason: 'quantity' };

  let result = { ok: false, reason: 'not_found' };

  updateGymState(state => {
    const product = state.products.find(p => p.id === productId);
    if (!product) return;
    if (product.stock < quantity) {
      result = { ok: false, reason: 'stock' };
      return;
    }

    const memberId = String(options.memberId || options.memberCode || options.clientId || '').trim();
    if (!memberId) {
      result = { ok: false, reason: 'member_required' };
      return;
    }

    const client = getClientByIdentifier(memberId);
    if (!client) {
      result = { ok: false, reason: 'member_not_found' };
      return;
    }

    const clientMembershipType = sanitizeMembershipType(client?.membershipType || options.clientMembershipType || '');
    const clientName = client?.nombre || '';
    const memberCode = client?.memberCode || memberId || '';
    const discountRate = clientMembershipType === 'DIAMOND' ? 0.05 : 0;
    const unitPrice = Number(product.venta) || 0;
    const purchaseUnitPrice = Number(product.compra) || 0;

    const grossTotal = roundMoney(unitPrice * quantity);
    const discountAmount = roundMoney(grossTotal * discountRate);
    const total = roundMoney(grossTotal - discountAmount);
    const costTotal = roundMoney(purchaseUnitPrice * quantity);
    const profit = roundMoney(total - costTotal);

    product.stock -= quantity;
    state.sales.push({
      id: crypto.randomUUID(),
      productId: product.id,
      productName: product.nombre,
      quantity,
      unitPrice,
      grossTotal,
      discountRate,
      discountAmount,
      total,
      purchaseUnitPrice,
      costTotal,
      profit,
      clientId: client?.id || '',
      clientName,
      clientMemberCode: memberCode,
      clientMembershipType,
      clientMembershipPlan: clientMembershipType,
      diamondSale: discountRate > 0,
      discountLabel: discountRate > 0 ? '5% Descuento Aplicado' : '',
      createdAt: new Date().toISOString(),
      type: 'stock'
    });
    result = { ok: true, total, discountAmount, discountRate, costTotal, profit, client };
  });

  return result;
}

function addExpense({ category, amount, note }) {
  if (!category || !amount) return false;
  updateGymState(state => {
    state.expenses.push({
      id: crypto.randomUUID(),
      category,
      amount: Number(amount) || 0,
      note: note?.trim() || '',
      createdAt: new Date().toISOString()
    });
  });
  return true;
}

/* STATS */
function getClientCount() { return estadoGym.clients.length; }
function getMembershipCount() { return estadoGym.memberships.length; }
function getVisitCount() { return estadoGym.visits.length; }
function getSalesCount() { return estadoGym.sales.length; }
function getSalesTodayCount() { return estadoGym.sales.filter(v => isSameDay(v.createdAt)).length; }
function getVisitsTodayCount() { return estadoGym.visits.filter(v => isSameDay(v.createdAt)).length; }
function getDailyAfluencia() { return getVisitsTodayCount(); }
function getInventoryUnits() { return estadoGym.products.reduce((sum, p) => sum + (Number(p.stock) || 0), 0); }
function getInventoryProducts() { return estadoGym.products.length; }
function getLowStockCount() { return estadoGym.products.filter(p => Number(p.stock) <= 5).length; }
function getActiveMembershipsCount() {
  return estadoGym.memberships.filter(m => {
    const end = safeDate(m.end);
    return end && end.getTime() >= new Date().setHours(0,0,0,0);
  }).length;
}
function getMonthlyMembershipIncome() {
  return estadoGym.memberships
    .filter(m => sameMonth(m.createdAt || m.start))
    .reduce((sum, m) => sum + (Number(m.amount) || 0), 0);
}
function getMonthlySalesIncome() {
  return estadoGym.sales
    .filter(s => sameMonth(s.createdAt))
    .reduce((sum, s) => sum + (Number(s.total) || 0), 0);
}
function getMonthlySalesCost() {
  return estadoGym.sales
    .filter(s => sameMonth(s.createdAt))
    .reduce((sum, s) => sum + (Number(s.costTotal) || 0), 0);
}
function getMonthlyManualExpenses() {
  return estadoGym.expenses
    .filter(e => sameMonth(e.createdAt))
    .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
}
function getMonthlyIncome() {
  return roundMoney(getMonthlyMembershipIncome() + getMonthlySalesIncome());
}
function getMonthlyExpenses() {
  return roundMoney(getMonthlySalesCost() + getMonthlyManualExpenses());
}
function getNetProfit() { return roundMoney(getMonthlyIncome() - getMonthlyExpenses()); }
function getProfitMargin() {
  const income = getMonthlyIncome();
  return income > 0 ? (getNetProfit() / income) * 100 : 0;
}


function ensureAppDialog() {
  let root = document.getElementById('app-dialog-root');
  if (root) return root;

  root = document.createElement('div');
  root.id = 'app-dialog-root';
  root.className = 'app-dialog';
  root.setAttribute('aria-hidden', 'true');
  root.innerHTML = `
    <div class="app-dialog__backdrop" data-dialog-close></div>
    <div class="app-dialog__panel" role="dialog" aria-modal="true" aria-labelledby="app-dialog-title">
      <div class="app-dialog__header">
        <div class="app-dialog__icon" id="app-dialog-icon">⚠</div>
        <div>
          <h3 id="app-dialog-title">Título</h3>
          <p id="app-dialog-message">Mensaje</p>
        </div>
      </div>
      <div class="app-dialog__body" id="app-dialog-body"></div>
      <div class="app-dialog__actions">
        <button type="button" class="btn btn-secondary" id="app-dialog-cancel">Cancelar</button>
        <button type="button" class="btn btn-danger" id="app-dialog-confirm">Confirmar</button>
      </div>
    </div>
  `;
  document.body.appendChild(root);
  root.addEventListener('click', e => {
    if (e.target?.matches('[data-dialog-close]')) {
      const cancel = root.querySelector('#app-dialog-cancel');
      cancel?.click();
    }
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && root.classList.contains('is-open')) {
      const cancel = root.querySelector('#app-dialog-cancel');
      cancel?.click();
    }
  });
  return root;
}

function openAppDialog({
  title,
  message = '',
  icon = '⚠',
  tone = 'warning',
  confirmText = 'Aceptar',
  cancelText = 'Cancelar',
  destructive = false,
  inputLabel = '',
  inputPlaceholder = '',
  inputValue = '',
  helpText = ''
} = {}) {
  return new Promise(resolve => {
    const root = ensureAppDialog();
    const titleEl = root.querySelector('#app-dialog-title');
    const messageEl = root.querySelector('#app-dialog-message');
    const iconEl = root.querySelector('#app-dialog-icon');
    const bodyEl = root.querySelector('#app-dialog-body');
    const cancelBtn = root.querySelector('#app-dialog-cancel');
    const confirmBtn = root.querySelector('#app-dialog-confirm');

    titleEl.textContent = title || 'Confirmación';
    messageEl.textContent = message || '';
    iconEl.textContent = icon;
    iconEl.dataset.tone = tone;
    bodyEl.innerHTML = '';

    let input = null;
    if (inputLabel) {
      const field = document.createElement('label');
      field.className = 'dialog-field';
      field.innerHTML = `
        <span>${inputLabel}</span>
        <input class="input" type="text" placeholder="${inputPlaceholder || ''}" value="${String(inputValue || '').replace(/"/g, '&quot;')}">
      `;
      input = field.querySelector('input');
      bodyEl.appendChild(field);
      if (helpText) {
        const hint = document.createElement('p');
        hint.className = 'dialog-help';
        hint.textContent = helpText;
        bodyEl.appendChild(hint);
      }
    }

    cancelBtn.textContent = cancelText || 'Cancelar';
    cancelBtn.style.display = cancelText === '' ? 'none' : '';
    confirmBtn.textContent = confirmText || 'Aceptar';
    confirmBtn.className = destructive ? 'btn btn-danger' : 'btn';

    const cleanup = () => {
      root.classList.remove('is-open');
      root.setAttribute('aria-hidden', 'true');
      confirmBtn.replaceWith(confirmBtn.cloneNode(true));
      cancelBtn.replaceWith(cancelBtn.cloneNode(true));
    };

    const onCancel = () => { cleanup(); resolve({ confirmed: false, value: null }); };
    const onConfirm = () => {
      const value = input ? input.value.trim() : true;
      cleanup();
      resolve({ confirmed: true, value });
    };

    const freshConfirm = root.querySelector('#app-dialog-confirm');
    const freshCancel = root.querySelector('#app-dialog-cancel');
    freshConfirm.addEventListener('click', onConfirm, { once: true });
    freshCancel.addEventListener('click', onCancel, { once: true });

    root.classList.add('is-open');
    root.setAttribute('aria-hidden', 'false');
    window.requestAnimationFrame(() => input?.focus());
  });
}

document.addEventListener('DOMContentLoaded', () => {
  if (typeof setActiveNav === 'function') setActiveNav();
  estadoGym = loadGymState();
});

window.addEventListener('gym-state-changed', () => {
  estadoGym = loadGymState();
});
