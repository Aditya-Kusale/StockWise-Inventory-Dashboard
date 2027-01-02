'use strict';

// StockWise demonstrates variables, arrays, objects, functions, loops,
// conditionals, DOM manipulation, events, filtering, and localStorage.

const STORAGE_KEY = 'stockwise-products-v1';
const starterProducts = [
  { id: 101, name: 'Wireless Keyboard', category: 'Electronics', price: 1499, quantity: 18 },
  { id: 102, name: 'USB-C Hub', category: 'Electronics', price: 2199, quantity: 4 },
  { id: 103, name: 'Desk Organizer', category: 'Office', price: 599, quantity: 26 },
  { id: 104, name: 'Notebook Set', category: 'Office', price: 249, quantity: 3 },
  { id: 105, name: 'Insulated Bottle', category: 'Lifestyle', price: 799, quantity: 12 },
  { id: 106, name: 'LED Desk Lamp', category: 'Electronics', price: 1899, quantity: 0 },
  { id: 107, name: 'Canvas Tote Bag', category: 'Lifestyle', price: 399, quantity: 31 }
];

const $ = (selector) => document.querySelector(selector);
const colors = ['#365ff5', '#14b9a1', '#ffa64b', '#9d74ea', '#ef6b8d', '#579eca'];
const titles = { dashboard: 'Inventory overview', inventory: 'Product inventory', categories: 'Categories' };
const pageSize = 8;
const dialog = $('#productDialog');
const form = $('#productForm');
const filters = $('#filters');
const categoryFilter = $('#categoryFilter');
const stockFilter = $('#stockFilter');
const sortBy = $('#sortBy');
const search = $('#searchInput');
const formatNumber = new Intl.NumberFormat('en-IN').format;
const formatCurrency = new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2
}).format;
// A valid price and quantity can multiply to more than Number.MAX_SAFE_INTEGER
// paise. Keep the stored unit price in rupees and use exact integers for totals.
const valuePaise = product => BigInt(Math.round(product.price * 100)) * BigInt(product.quantity);
const totalPaise = items => items.reduce((sum, product) => sum + valuePaise(product), 0n);

function formatPaise(paise, csv = false) {
  const rupees = paise / 100n;
  const fraction = String(paise % 100n).padStart(2, '0');
  if (csv) return rupees + '.' + fraction;
  const digits = fraction.replace(/0+$/, '');
  return formatCurrency(rupees) + (digits ? '.' + digits : '');
}
const sku = (id) => 'SKU-' + id;
let page = 1;
let editing = null;
let editOrigin = null;
let pendingImport = [];
let toastTimeout;
let storageBlocked = false;
let storedSnapshot;
let products = loadProducts();

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function icon(name, className) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS(svg.namespaceURI, 'use');
  use.setAttribute('href', '#' + name);
  svg.append(use);
  svg.setAttribute('aria-hidden', 'true');
  if (className) svg.setAttribute('class', className);
  return svg;
}

function thumbnail(product) {
  if (!starterProducts.some(item => item.id === product.id && item.name === product.name)) {
    return icon('cube', 'thumb');
  }
  const image = node('img', 'thumb');
  image.src = 'assets/products/' + product.id + '.svg';
  image.alt = '';
  return image;
}

function warnStorage(message) {
  $('#storageWarning').textContent = message;
  $('#storageWarning').hidden = false;
  $('#storage').textContent = 'Session only';
  $('#storage').title = message;
  $('#storage').classList.add('warning');
}

function isProduct(item) {
  return item && Number.isSafeInteger(item.id) && item.id > 0
    && typeof item.name === 'string' && item.name.trim()
    && typeof item.category === 'string' && item.category.trim()
    && Number.isFinite(item.price) && item.price >= 0 && Number.isFinite(item.price * 100)
    && Number.isSafeInteger(item.quantity) && item.quantity >= 0;
}

function loadProducts() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    storedSnapshot = saved;
    if (saved === null) return [...starterProducts];
    const parsed = JSON.parse(saved);
    if (Array.isArray(parsed) && parsed.every(isProduct)
        && new Set(parsed.map(p => p.id)).size === parsed.length) return parsed;
    throw new Error('Invalid inventory');
  } catch {
    // Do not overwrite an unreadable inventory with the example products.
    storageBlocked = true;
    warnStorage('Saved inventory unavailable. Changes only last for this tab. Export a CSV before leaving.');
    return [];
  }
}

// Read the current value even when another tab's storage event is still queued.
// Keep the draft open so users can copy their changes before reopening the row.
function syncInventory() {
  if (storageBlocked) return;
  try {
    if (localStorage.getItem(STORAGE_KEY) === storedSnapshot) return;
  } catch {
    storageBlocked = true;
    warnStorage('Storage unavailable. Export a CSV before leaving.');
    return;
  }
  const latest = loadProducts();
  if (storageBlocked) return;
  const tableButton = document.activeElement.closest('#pages button, #emptyState button');
  const activeRow = document.activeElement.closest('#productTable tr, #stockAlerts .alert');
  const focus = activeRow && productFocus(activeRow.dataset.productId, activeRow.matches('.alert'));
  const category = document.activeElement.closest('.legend-row, .category-card');
  const wasAlert = document.activeElement.matches('.category-alert');
  products = latest;
  renderAll();
  if (focus) restoreProductFocus(focus);
  if (tableButton && (tableButton.disabled || tableButton.closest('[hidden]'))) {
    ($('#productTable .product-cell') ?? $('#emptyState button')).focus();
  }
  if (category) {
    // Counts and ordering can change, so match by category rather than position.
    const legend = category.matches('.legend-row');
    const rows = document.querySelectorAll(legend ? '.legend-row' : '.category-card');
    const match = [...rows].find(row => row.dataset.category === category.dataset.category);
    if (legend) {
      (match ?? $('a[aria-label="View all categories"]')).focus();
    } else {
      const alert = wasAlert && match?.querySelector('.category-alert');
      (alert || match?.querySelector('.comparison-row') || $('#measure')).focus();
    }
  }
  if ($('#importDialog').open && csvFile.files.length) {
    csvFile.value = '';
    pendingImport = [];
    previewImport([]);
    if (document.activeElement === confirmImport) csvFile.focus();
    confirmImport.disabled = true;
    importStatus.textContent = 'Inventory changed in another tab. Select the file again to check for duplicates.';
  }
}

function editingConflict() {
  syncInventory();
  if (!editing) return false;
  const current = products.find(p => p.id === editing.id);
  if (current && ['name', 'category', 'price', 'quantity'].every(key => current[key] === editing[key])) {
    return false;
  }
  $('#formError').textContent = current
    ? 'This product changed in another tab. Close and reopen it to see the latest values.'
    : 'This product was removed in another tab. Close this form to return to inventory.';
  return true;
}

function saveProducts(message) {
  if (!storageBlocked) {
    try {
      const snapshot = JSON.stringify(products);
      localStorage.setItem(STORAGE_KEY, snapshot);
      storedSnapshot = snapshot;
    } catch {
      storageBlocked = true;
      warnStorage('Browser storage is full or unavailable. Export a CSV before leaving.');
    }
  }
  renderAll();
  showToast(message);
}

function showToast(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => toast.classList.remove('show'), 2600);
}

function statusFor(quantity) {
  if (!quantity) return { name: 'Out of stock', key: 'out' };
  return quantity <= 5 ? { name: 'Low stock', key: 'low' } : { name: 'In stock', key: 'healthy' };
}

// Text inputs strip line breaks. Keep the original CSV field unless the user edits it.
function singleLine(value) {
  return value.replace(/[ \t]*[\r\n]+[ \t]*/g, ' ');
}

function editedLabel(input, original) {
  const value = input.value.trim();
  return original && value === singleLine(original) ? original : value;
}

function filteredProducts() {
  const query = search.value.toLowerCase().trim();
  const stock = stockFilter.value;
  const category = categoryFilter.value;
  const matches = products.filter(p => {
    if (category && category !== p.category) return false;
    if (stock === 'restock' ? p.quantity > 5 : stock && stock !== statusFor(p.quantity).key) return false;
    return [p.name, p.category, sku(p.id)].some(text => singleLine(text).toLowerCase().includes(query));
  });
  if (sortBy.value) {
    const key = sortBy.value.replace(/^-/, '');
    const direction = sortBy.value.startsWith('-') ? -1 : 1;
    matches.sort((a, b) => {
      if (key === 'value') return direction * Number(valuePaise(a) - valuePaise(b));
      if (typeof a[key] === 'string') return direction * a[key].localeCompare(b[key]);
      return direction * (a[key] - b[key]);
    });
  }
  return matches;
}

function renderRow(product) {
  const row = node('tr');
  const name = node('button', 'product-cell');
  row.dataset.productId = product.id;
  const description = node('span', '', product.name);
  const identifier = node('small', '', sku(product.id));
  identifier.id = sku(product.id);
  description.append(identifier);
  name.append(thumbnail(product), description);
  name.addEventListener('click', () => openProduct(product));
  const status = statusFor(product.quantity);
  const edit = node('button', 'icon-btn');
  edit.title = 'Edit or delete ' + product.name + ' · ' + sku(product.id);
  edit.setAttribute('aria-describedby', identifier.id);
  edit.setAttribute('aria-label', 'Edit ' + product.name);
  edit.append(icon('dots'));
  edit.addEventListener('click', () => openProduct(product));
  const values = [
    name, product.category, formatCurrency(product.price), formatNumber(product.quantity),
    formatPaise(valuePaise(product)), node('span', 'stock-pill ' + status.key, status.name), edit
  ];
  values.forEach((value, index) => {
    const cell = node('td', index === 4 ? 'value' : '');
    cell.append(value);
    row.append(cell);
  });
  return row;
}

function renderTable() {
  const filtered = filteredProducts();
  const count = filtered.length;
  const pages = Math.ceil(count / pageSize);
  page = Math.max(1, Math.min(page, pages));
  const start = (page - 1) * pageSize;
  const end = Math.min(start + pageSize, count);
  $('#productTable').replaceChildren(...filtered.slice(start, end).map(renderRow));
  $('#productCount').textContent = formatNumber(count);
  $('#emptyState').hidden = !!count;
  $('#emptyState h3').textContent = products.length ? 'No matching products' : 'Your inventory is empty';
  $('#emptyState button').textContent = products.length ? 'Clear search and filters' : 'Add your first product';
  $('#pages').hidden = pages <= 1;
  $('#previousPage').disabled = page <= 1;
  $('#nextPage').disabled = page >= pages;
  $('#pageNumber').textContent = page + ' / ' + pages;
  $('#resultCount').textContent = count
    ? `Showing ${start + 1}–${end} of ${count} product${count === 1 ? '' : 's'}`
    : '0 products';
  $('#filterToggle').classList.toggle('applied', !!(categoryFilter.value || stockFilter.value || sortBy.value));
  for (const button of document.querySelectorAll('[data-sort]')) {
    const key = button.dataset.sort;
    button.parentElement.removeAttribute('aria-sort');
    if (sortBy.value === key) button.parentElement.setAttribute('aria-sort', 'ascending');
    if (sortBy.value === '-' + key) button.parentElement.setAttribute('aria-sort', 'descending');
  }
}

function renderAlerts() {
  const alerts = products.filter(p => p.quantity <= 5).sort((a, b) => a.quantity - b.quantity);
  $('#lowStockCount').textContent = formatNumber(alerts.length);
  $('#alertBadge').textContent = alerts.length;
  $('#notifications').classList.toggle('active', alerts.length > 0);
  $('#notifications').setAttribute('aria-label', 'View restock alerts (' + alerts.length + ')');
  const list = $('#stockAlerts');
  list.replaceChildren();
  if (!alerts.length) list.append(node('p', 'empty', 'No products need restocking.'));
  for (const item of alerts.slice(0, 3)) {
    const btn = node('button', 'alert');
    btn.dataset.productId = item.id;
    const status = statusFor(item.quantity);
    const label = node('span', '', item.name);
    label.append(node('small', '', sku(item.id)));
    btn.append(thumbnail(item), label,
      node('span', status.key, item.quantity ? item.quantity + ' left' : status.name));
    btn.title = 'Update stock for ' + item.name;
    btn.addEventListener('click', () => openProduct(item, true));
    list.append(btn);
  }
}

function categoryTotals() {
  const totals = new Map();
  for (const product of products) {
    const name = product.category;
    const row = totals.get(name) || { name, count: 0, units: 0, value: 0n, alerts: 0, preview: [] };
    if (row.preview.length < 4) row.preview.push(product);
    if (product.quantity <= 5) row.alerts++;
    row.count++;
    row.units += product.quantity;
    row.value += valuePaise(product);
    totals.set(name, row);
  }
  return [...totals.values()].sort((a, b) => b.units - a.units);
}

function renderChart(entries, total) {
  const chart = $('#categoryChart');
  const legend = $('#legend');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('aria-hidden', 'true');
  const center = node('div');
  center.append(node('strong', '', formatNumber(total)), 'Total units');
  chart.classList.toggle('long', total >= 10000);
  chart.replaceChildren(svg, center);
  legend.replaceChildren();
  // Group the long tail on the overview. The category report always shows every entry.
  const groups = entries.slice(0, 5);
  if (entries.length > 5) {
    groups.push({ name: 'Other categories', units: entries.slice(5).reduce((n, row) => n + row.units, 0), grouped: true });
  }
  const hasGaps = groups.filter(row => row.units).length > 1;
  let offset = 0;
  function segment(color, size) {
    const circle = document.createElementNS(svg.namespaceURI, 'circle');
    const gap = hasGaps ? Math.min(0.8, size * 0.25) : 0;
    const attrs = { cx: 50, cy: 50, r: 44, pathLength: 100, stroke: color, 'stroke-width': 11,
      'stroke-dasharray': (size - gap) + ' 100', 'stroke-dashoffset': -offset - gap / 2 };
    for (const [key, value] of Object.entries(attrs)) circle.setAttribute(key, value);
    svg.append(circle);
    offset += size;
  }
  if (!total) segment('#edf0f6', 100);
  groups.forEach((entry, i) => {
    const percentage = total ? entry.units * 100 / total : 0;
    if (percentage) segment(colors[i], percentage);
    const row = node('button', 'legend-row');
    if (!entry.grouped) row.dataset.category = entry.name;
    const dot = node('span', 'swatch');
    dot.style.backgroundColor = colors[i];
    row.append(dot, node('span', '', entry.name), node('strong', '', formatNumber(entry.units)),
      node('span', '', Math.round(percentage) + '%'));
    row.addEventListener('click', () => {
      if (entry.grouped) location.hash = 'categories';
      else viewInventory(entry.name);
    });
    legend.append(row);
  });
  if (!entries.length) legend.append(node('p', 'empty', 'Add a product to start a category.'));
}

function renderReport(entries) {
  const report = $('#comparison');
  report.replaceChildren();
  const measure = $('#measure').value;
  const sorted = entries.map((entry, i) => ({ ...entry, color: colors[i % colors.length] })).sort((a, b) => Number(b[measure] - a[measure]));
  const total = sorted.reduce((sum, item) => sum + item[measure], measure === 'value' ? 0n : 0);
  const labels = { units: 'Units in stock', value: 'Inventory value', count: 'Products' };
  if (!sorted.length) report.append(node('p', 'empty', 'Add a product to start a category.'));
  sorted.forEach(entry => {
    const card = node('article', 'panel category-card');
    card.dataset.category = entry.name;
    const btn = node('button', 'comparison-row');
    const heading = node('span', 'category-name');
    heading.append(node('strong', '', entry.name), icon('arrow'));
    const preview = node('span', 'shelf');
    for (const item of entry.preview) preview.append(thumbnail(item));
    if (entry.count > entry.preview.length) {
      preview.append(node('span', '', '+' + formatNumber(entry.count - entry.preview.length)));
    }
    const share = total ? Number(entry[measure]) / Number(total) * 100 : 0;
    const amount = key => (key === 'value' ? formatPaise : formatNumber)(entry[key]);
    const metric = node('span', 'category-metric');
    metric.append(node('b', '', amount(measure)), node('span', '', labels[measure]));
    const track = node('span', 'track');
    const bar = node('span', '');
    bar.style.width = share + '%';
    bar.style.backgroundColor = entry.color;
    track.append(bar);
    const details = node('span', 'category-details');
    for (const key of Object.keys(labels)) {
      if (key === measure) continue;
      const field = node('span', '', labels[key]);
      field.append(node('b', '', amount(key)));
      details.append(field);
    }
    const percent = share > 0 && share < 0.1 ? '<0.1' : formatNumber(Number(share.toFixed(1)));
    btn.append(heading, preview, metric, track, node('small', '', percent + '% of total'), details);
    btn.addEventListener('click', () => viewInventory(entry.name));
    card.append(btn);
    if (entry.alerts) {
      const alerts = node('button', 'category-alert', entry.alerts === 1
        ? '1 product needs restocking' : entry.alerts + ' products need restocking');
      alerts.setAttribute('aria-label', alerts.textContent + ' in ' + entry.name);
      alerts.prepend(icon('alert'));
      alerts.append(icon('next'));
      alerts.addEventListener('click', () => viewInventory(entry.name, 'restock'));
      card.append(alerts);
    } else {
      card.append(node('span', 'category-ok', 'All products in stock'));
    }
    report.append(card);
  });
}

function renderAll() {
  const entries = categoryTotals();
  const total = products.reduce((n, p) => n + p.quantity, 0);
  $('#inventoryValue').textContent = formatPaise(totalPaise(products));
  $('#totalProducts').textContent = formatNumber(products.length);
  $('#totalUnits').textContent = formatNumber(total);
  for (const field of document.querySelectorAll('.stats strong')) {
    field.closest('.panel').classList.toggle('long', field.textContent.length > 8);
  }

  const previous = categoryFilter.value;
  const categories = entries.map(row => row.name).sort((a, b) => a.localeCompare(b));
  categoryFilter.replaceChildren(new Option('All categories', ''));
  const options = document.createDocumentFragment();
  categories.forEach(name => options.append(new Option(name, name)));
  $('#categoryList').replaceChildren(options.cloneNode(true));
  categoryFilter.append(options);
  if (categories.includes(previous)) categoryFilter.value = previous;
  renderChart(entries, total);
  if (!$('#categoryReport').hidden) renderReport(entries);
  renderAlerts();
  renderTable();
}

function setFiltersOpen(open) {
  filters.hidden = !open;
  $('#filterToggle').setAttribute('aria-expanded', String(open));
}

function clearFilters() {
  search.value = categoryFilter.value = stockFilter.value = sortBy.value = '';
  page = 1;
  renderTable();
}

function viewInventory(category = '', stock = '') {
  clearFilters();
  categoryFilter.value = category;
  stockFilter.value = stock;
  setFiltersOpen(true);
  location.hash = 'inventory';
  renderTable();
  window.scrollTo(0, 0);
}

function route() {
  const hash = location.hash.slice(1);
  const current = Object.hasOwn(titles, hash) ? hash : 'dashboard';
  document.body.dataset.page = current;
  document.title = titles[current] + ' · StockWise';
  $('h1').textContent = titles[current];
  for (const link of document.querySelectorAll('nav a')) {
    if (link.hash === '#' + current) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  $('aside').hidden = $('#seeInventory').hidden = current !== 'dashboard';
  $('.stats').hidden = current === 'inventory';
  $('#categoryReport').hidden = current !== 'categories';
  $('.catalogue').hidden = current === 'categories';
  $('#importBtn').hidden = current !== 'inventory';
  if (current === 'categories') renderReport(categoryTotals());
  if (current === 'dashboard') {
    clearFilters();
    setFiltersOpen(false);
  }
  window.scrollTo(0, 0);
}

// Rebuilding the table or alerts replaces the focused control.
function productFocus(id, restock) {
  const selector = restock ? '#stockAlerts .alert' : '#productTable tr';
  const index = [...document.querySelectorAll(selector)].findIndex(
    row => row.dataset.productId === id
  );
  return { id, selector, index, restock, action: document.activeElement.matches('#productTable .icon-btn') };
}

function openProduct(product = null, restock = false) {
  editing = product;
  editOrigin = product && productFocus(String(product.id), restock);
  form.reset();
  $('#productPrice').setCustomValidity('');
  $('#productQuantity').setCustomValidity('');
  $('#dialogTitle').textContent = product ? 'Edit product · ' + sku(product.id) : 'Add product';
  $('#formError').textContent = '';
  $('#deleteProduct').hidden = !product;
  if (product) {
    $('#productName').value = singleLine(product.name);
    $('#productCategory').value = singleLine(product.category);
    $('#productPrice').value = product.price;
    $('#productQuantity').value = product.quantity;
  }
  dialog.showModal();
  if (restock) {
    $('#productQuantity').focus();
    $('#productQuantity').select();
  }
}

function restoreProductFocus(origin) {
  if (!origin) return;
  const { id, selector, index, restock, action } = origin;
  const rows = [...document.querySelectorAll(selector)];
  const row = rows.find(item => item.dataset.productId === id)
    ?? rows[Math.min(index, rows.length - 1)];
  if (restock) {
    (row ?? $('#allAlerts')).focus();
    return;
  }
  const control = row?.querySelector(action ? '.icon-btn' : '.product-cell');
  (control ?? $('#emptyState button')).focus();
}

// Native focus restoration cannot find an opener hidden by the first save
// or replaced when another tab refreshed the inventory during an edit.
dialog.addEventListener('close', () => {
  const active = document.activeElement;
  if (dialog.open || (active !== document.body && active.getClientRects().length)) return;
  if (editing) restoreProductFocus(editOrigin);
  else ($('#productTable .product-cell') ?? $('#addProductTop')).focus();
});

function nextId(taken) {
  let id = Date.now();
  while (taken.has(id)) id++;
  return id;
}

// Native number inputs tolerate tiny step mismatches. Check the entered
// digits before conversion to Number can round away a fraction of a paise or unit.
function checkPrecision(input, places, message) {
  input.addEventListener('input', () => {
    const [mantissa, exponent = '0'] = input.value.split(/e/i);
    const digits = mantissa.replace('-', '').replace('.', '').replace(/0+$/, '');
    const whole = mantissa.replace('-', '').split('.')[0];
    const valid = !digits || digits.length <= whole.length + Number(exponent) + places;
    input.setCustomValidity(valid ? '' : message);
  });
}

checkPrecision($('#productPrice'), 2, 'Enter a price with at most two decimal places.');
checkPrecision($('#productQuantity'), 0, 'Enter a whole number of units.');

form.addEventListener('submit', event => {
  event.preventDefault();
  if (editingConflict()) return;
  const product = {
    id: editing?.id ?? nextId(new Set(products.map(p => p.id))),
    name: editedLabel($('#productName'), editing?.name),
    category: editedLabel($('#productCategory'), editing?.category),
    price: $('#productPrice').valueAsNumber,
    quantity: $('#productQuantity').valueAsNumber
  };
  if (!isProduct(product)) {
    $('#formError').textContent = 'Enter a product name and category, a valid price and a whole quantity.';
    return;
  }
  dialog.close();
  if (editing) {
    products = products.map(p => p.id === product.id ? product : p);
  } else {
    clearFilters();
    products.unshift(product);
  }
  saveProducts(editing ? 'Product updated.' : 'Product added.');
  restoreProductFocus(editOrigin);
});

$('#deleteProduct').addEventListener('click', () => {
  $('#deleteText').textContent = 'Remove “' + editing.name + '” (' + sku(editing.id) + ') from inventory? This cannot be undone.';
  $('#deleteDialog').showModal();
});
$('#confirmDelete').addEventListener('click', () => {
  if (editingConflict()) {
    $('#deleteDialog').close();
    return;
  }
  products = products.filter(p => p.id !== editing.id);
  $('#deleteDialog').close();
  dialog.close();
  saveProducts('Product deleted.');
  restoreProductFocus(editOrigin);
});

// CSV uses the original export header, with product value always recalculated on import.
const headings = ['ID', 'Product', 'Category', 'Unit Price INR', 'Quantity', 'Inventory Value INR'];
function exportCSV(template = false) {
  const rows = template ? [] : products.map(p => [
    p.id, p.name, p.category, p.price, p.quantity, formatPaise(valuePaise(p), true)
  ]);
  function csvCell(value) {
    const text = String(value).replace(/^(?=[=+@'\-])/, "'");
    return '"' + text.replaceAll('"', '""') + '"';
  }
  const csv = [headings, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = node('a');
  link.href = url;
  link.download = template ? 'stockwise-template.csv' : 'stockwise-inventory.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Read quoted commas, escaped quotes and CRLF without a network dependency.
function parseCSV(text) {
  if (text.includes('\0')) throw new Error('The file contains null bytes. Export a UTF-8 CSV without binary data and try again.');
  const rows = [];
  let row = [], field = '', quoted = false, closed = false;
  text = text.replace(/^\uFEFF/, '') + '\n';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') { field += c; i++; }
      else { quoted = false; closed = true; }
    } else if (c === ',' || c === '\r' || c === '\n') {
      row.push(field.trim());
      field = '';
      closed = false;
      if (c !== ',') {
        if (row.some(Boolean)) rows.push(row);
        row = [];
        if (c === '\r' && text[i + 1] === '\n') i++;
      }
    } else if (closed || (c === '"' && field)) {
      throw new Error('Unexpected characters around a quoted field.');
    } else if (c === '"') quoted = true;
    else field += c;
  }
  if (quoted) throw new Error('An opening quote has no closing quote.');
  if (headings.some((title, i) => rows[0]?.[i] !== title) || rows[0].length !== headings.length) {
    throw new Error('Use the columns in the StockWise CSV template.');
  }
  const taken = new Set(products.map(p => p.id));
  const additions = [];
  // Reserve explicit IDs before allocating blanks, regardless of row order.
  const reserved = new Set(taken);
  for (const [id] of rows.slice(1)) {
    if (!id) continue;
    if (!/^\d+$/.test(id) || !Number.isSafeInteger(Number(id)) || Number(id) < 1)
      throw new Error('Use positive whole numbers for IDs or leave them blank.');
    reserved.add(Number(id));
  }
  let next = nextId(reserved);
  for (const [index, cells] of rows.entries()) {
    if (!index) continue;
    const [rawId, name, category, price, quantity] = cells;
    if (rawId && taken.has(Number(rawId))) continue;
    while (reserved.has(next)) next++;
    const unescapeText = value => value?.replace(/^'(?=[=+@'\-])/, '');
    const product = { id: rawId ? Number(rawId) : next++, name: unescapeText(name),
      category: unescapeText(category), price: Number(price), quantity: Number(quantity) };
    if (cells.length !== headings.length || !isProduct(product) || product.name.length > 70
        || product.category.length > 40 || !/^\d{1,9}(\.\d{1,2})?$/.test(price) || !/^\d{1,9}$/.test(quantity)) {
      throw new Error('Check the product fields in row ' + (index + 1) + '. No products imported.');
    }
    taken.add(product.id);
    additions.push(product);
  }
  return { additions, skipped: rows.length - 1 - additions.length };
}

function previewImport(items) {
  const preview = $('#importPreview');
  preview.replaceChildren();
  preview.hidden = !items.length;
  if (!items.length) return;
  const units = items.reduce((sum,p) => sum + p.quantity, 0);
  preview.append(node('strong', '', formatNumber(units) + ' units · ' + formatPaise(totalPaise(items))));
  for (const product of items.slice(0,3)) {
    const row = node('div');
    row.append(node('span', '', product.name), node('span', '', formatNumber(product.quantity) + ' × ' + formatCurrency(product.price)));
    preview.append(row);
  }
  if (items.length > 3) preview.append(node('small', '', 'And ' + (items.length - 3) + ' more products'));
}

const csvFile = $('#csvFile');
const importStatus = $('#importStatus');
const confirmImport = $('#confirmImport');
$('#importBtn').addEventListener('click', () => {
  csvFile.value = '';
  pendingImport = [];
  confirmImport.disabled = true;
  previewImport([]);
  importStatus.textContent = '';
  $('#importDialog').showModal();
});
csvFile.addEventListener('change', async () => {
  const file = csvFile.files[0];
  confirmImport.disabled = true;
  pendingImport = [];
  previewImport([]);
  importStatus.textContent = '';
  if (!file) return;
  try {
    if (file.size > 2_000_000) throw new Error('Choose a CSV file smaller than 2 MB.');
    let text;
    try {
      text = new TextDecoder('utf-8', {fatal:true}).decode(await file.arrayBuffer());
    } catch {
      throw new Error('Cannot read this file. Save a UTF-8 CSV and try again.');
    }
    const result = parseCSV(text);
    if (file !== csvFile.files[0]) return;
    pendingImport = result.additions;
    previewImport(pendingImport);
    confirmImport.disabled = !pendingImport.length;
    importStatus.classList.remove('error');
    importStatus.textContent = `${pendingImport.length} new products. ${result.skipped} duplicate IDs skipped.`;
  } catch (error) {
    if (file !== csvFile.files[0]) return;
    importStatus.classList.add('error');
    importStatus.textContent = error.message;
  }
});
confirmImport.addEventListener('click', () => {
  syncInventory();
  if (!pendingImport.length) return;
  $('#importDialog').close();
  products = [...pendingImport, ...products];
  clearFilters();
  saveProducts('Inventory imported.');
});

for (const btn of document.querySelectorAll('[data-close]')) {
  btn.addEventListener('click', () => btn.closest('dialog').close());
}
for (const btn of document.querySelectorAll('[data-sort]')) {
  btn.addEventListener('click', () => {
    const key = btn.dataset.sort;
    sortBy.value = sortBy.value === key ? '-' + key : key;
    page = 1;
    renderTable();
  });
}
for (const btn of document.querySelectorAll('#lowStock, #notifications, #allAlerts')) {
  btn.addEventListener('click', () => viewInventory('', 'restock'));
}
for (const input of [search, stockFilter, categoryFilter, sortBy]) {
  input.addEventListener('input', () => {
    page = 1;
    renderTable();
  });
}
function changePage(step) {
  page += step;
  renderTable();
  // The activated control may now be disabled, and the new rows above the viewport.
  const first = $('#productTable .product-cell');
  first.focus({ preventScroll: true });
  first.scrollIntoView({ block: 'nearest' });
}
$('#previousPage').addEventListener('click', () => changePage(-1));
$('#nextPage').addEventListener('click', () => changePage(1));
$('#addProductTop').addEventListener('click', () => openProduct());
$('#emptyState button').addEventListener('click', () => {
  if (!products.length) return openProduct();
  clearFilters();
  search.focus();
});
$('#filterToggle').addEventListener('click', () => setFiltersOpen(filters.hidden));
$('#reset').addEventListener('click', clearFilters);
$('#measure').addEventListener('change', () => renderReport(categoryTotals()));
$('#exportBtn').addEventListener('click', () => exportCSV());
$('#template').addEventListener('click', () => exportCSV(true));
document.addEventListener('keydown', event => {
  if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey
      || event.target.matches('input,select,textarea') || $('dialog[open]') || $('.catalogue').hidden) return;
  event.preventDefault();
  search.focus();
});
window.addEventListener('storage', event => {
  if (event.key === STORAGE_KEY || event.key === null) syncInventory();
});
window.addEventListener('pageshow', syncInventory);
window.addEventListener('hashchange', () => {
  const previous = document.body.dataset.page;
  route();
  if (previous !== document.body.dataset.page) {
    // The delete confirmation sits on top of the product editor.
    for (const modal of [...document.querySelectorAll('dialog[open]')].reverse()) modal.close('cancel');
    $('h1').focus({ preventScroll: true });
  }
});
renderAll();
route();
