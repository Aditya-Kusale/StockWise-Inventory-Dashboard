// Optional browser regression suite. Run with Node and Playwright from the project root.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');

const origin = process.env.STOCKWISE_URL || 'http://localhost:8000/';
const storageKey = 'stockwise-products-v1';

async function openInventory(page) {
  // Allow cold navigations and reloads more time than in-page interactions.
  page.setDefaultNavigationTimeout(15000);
  const response = await page.goto(origin);
  assert(response.ok(), 'Inventory page returned HTTP ' + response.status());
}

async function exercise(browser, width) {
  const page = await browser.newPage({ viewport: { width, height: 880 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(4000);
  const click = selector => page.locator(selector).click();
  const checkLayout = async () => {
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
  };
  const upload = text => page.setInputFiles('#csvFile', {
    name: 'inventory.csv', mimeType: 'text/csv', buffer: Buffer.from(text)
  });
  await openInventory(page);
  await checkLayout();
  const table = page.getByRole('table', {name: 'Product inventory'});
  const headers = table.getByRole('columnheader');
  assert.equal(await headers.count(), 6, 'Dashboard omits the value column');
  assert.equal(await headers.getByRole('button').count(), width <= 760 ? 0 : 4);
  assert.equal(await page.innerText('#inventoryValue'), '₹74,056');
  assert.equal(await page.innerText('#totalUnits'), '94');
  assert.equal(await page.innerText('#lowStockCount'), '3');
  await page.keyboard.press('/');
  await page.keyboard.type('sku-103');
  assert.equal(await page.locator('#productTable tr').count(), 1);
  assert.match(await page.innerText('#productTable'), /Desk Organizer/);
  await page.fill('#searchInput', 'missing!');
  await page.locator('#emptyState button').press('Enter');
  assert(await page.locator('#searchInput:focus').count(), 'Return to search after clearing an empty result');
  assert.equal(await page.locator('#productTable tr').count(), 7);
  await click('#notifications');
  await page.waitForSelector('body[data-page=inventory]');
  assert.equal(await page.locator('#productTable tr').count(), 3);
  await page.selectOption('#categoryFilter', 'Electronics');
  assert.equal(await page.locator('#productTable tr').count(), 2);
  assert.equal(await headers.count(), 7);
  for (const name of ['Product', 'Category', 'Unit price', 'Quantity', 'Value', 'Status', 'Actions']) {
    assert.equal(await table.getByRole('columnheader', {name, exact: true}).count(), 1, name);
  }
  await page.selectOption('#sortBy', 'quantity');
  assert.equal(await table.getByRole('columnheader', {name: 'Quantity'}).getAttribute('aria-sort'), 'ascending');
  assert.match(await page.innerText('#productTable tr:first-child'), /LED Desk Lamp/);
  await checkLayout();
  await click('#productTable tr:first-child .product-cell');
  await page.fill('#productQuantity', '8');
  await click('#productForm [type=submit]');
  assert(await page.locator('#productTable .product-cell:focus').count(), 'Keep keyboard focus in the filtered list after restocking');
  assert.equal(await page.locator('#productTable tr').count(), 1);
  await click('nav a[href="#dashboard"]');
  await page.waitForSelector('body[data-page=dashboard]');
  assert.equal(await page.innerText('#lowStockCount'), '2');
  await click('nav a[href="#inventory"]');
  await page.waitForSelector('body[data-page=inventory]');
  await click('[aria-label="Edit USB-C Hub"]');
  await click('#deleteProduct');
  await page.goBack();
  await page.waitForSelector('body[data-page=dashboard] h1:focus');
  assert.equal(await page.locator('dialog[open]').count(), 0);
  assert(await page.isVisible('[aria-label="Edit USB-C Hub"]'));
  await click('nav a[href="#categories"]');
  await page.waitForSelector('body[data-page=categories]');
  assert.equal(await page.locator('.category-card').count(), 3);
  // Both categories now have one alert. Each must be identifiable by name alone.
  const restock = category => page.getByRole('button', {
    name: '1 product needs restocking in ' + category, exact: true
  });
  assert.equal(await restock('Electronics').count(), 1);
  assert.equal(await restock('Office').count(), 1);
  await restock('Office').press('Enter');
  await page.waitForSelector('body[data-page=inventory] h1:focus');
  assert.equal(await page.locator('#productTable tr').count(), 1);
  assert.match(await page.innerText('#productTable'), /Notebook Set/);
  await click('nav a[href="#categories"]');
  await page.waitForSelector('body[data-page=categories]');
  await page.selectOption('#measure', 'value');
  assert.match(await page.innerText('.category-card:first-child .comparison-row'), /Electronics/);
  await click('.category-card:first-child .comparison-row');
  await page.waitForSelector('body[data-page=inventory]');
  assert.equal(await page.locator('#productTable tr').count(), 3);

  const sampleName = '=A1,"Office" <b>supplies</b>';
  await click('#addProductTop');
  await page.fill('#productName', sampleName);
  await page.fill('#productCategory', '__proto__');
  await page.fill('#productQuantity', '3');
  for (const price of ['1e-10', '9.99000000000000001']) {
    await page.fill('#productPrice', price);
    await click('#productForm [type=submit]');
    assert(await page.isVisible('#productDialog'));
    assert(await page.locator('#productPrice:invalid').count());
  }
  await page.fill('#productPrice', '999e-2');
  assert(await page.locator('#productPrice:valid').count());
  await page.fill('#productQuantity', '3.00000000000000001');
  await click('#productForm [type=submit]');
  assert(await page.locator('#productQuantity:invalid').count());
  await page.fill('#productQuantity', '3.7');
  await click('#productForm [type=submit]');
  assert(await page.isVisible('#productDialog'));
  await page.fill('#productQuantity', '3');
  await click('#productForm [type=submit]');
  await page.reload();
  assert.equal(await page.innerText('#productCount'), '8');
  assert((await page.innerText('#productTable')).includes(sampleName));
  assert.equal(await page.locator('#productTable b').count(), 0);
  await checkLayout();
  const file = page.waitForEvent('download');
  await click('#exportBtn');
  const csv = await readFile(await (await file).path(), 'utf8');
  assert(csv.includes('"9.99","3","29.97"'));
  assert(csv.includes(`"'=A1,""Office""`));
  await click('#productTable tr:first-child .product-cell');
  await click('#deleteProduct');
  await page.keyboard.press('Escape');
  assert(await page.isVisible('#productDialog'));
  await click('#deleteProduct');
  await click('#confirmDelete');
  assert.equal(await page.innerText('#productCount'), '7');
  assert(await page.locator('#productTable .product-cell:focus').count(), 'Focus the next product after deletion');
  await click('#importBtn');
  await upload('name,price\ninvalid,3');
  await page.waitForSelector('#importStatus.error');
  assert(await page.isDisabled('#confirmImport'));
  const header = csv.split('\r\n')[0];
  const longName = '=' + 'a'.repeat(69);
  await upload(header + "\n,\"'" + longName + '\",Test,2,1,');
  await page.waitForSelector('#confirmImport:enabled');
  assert((await page.innerText('#importPreview')).includes(longName));
  await upload(header + '\n,Green\0Tea,Food,1,2,');
  await page.locator('#importStatus.error').filter({hasText: 'null bytes'}).waitFor();
  assert(await page.isDisabled('#confirmImport'));
  assert(await page.isHidden('#importPreview'));
  await upload(header + '\n1e3,Invalid,Test,1,2,');
  await page.waitForSelector('#importStatus.error');
  assert(await page.isHidden('#importPreview'));
  await upload(csv + '\r\n,"Green\r\nTea","Food\nDrinks",4.50,10,');
  await page.waitForSelector('#confirmImport:enabled');
  assert.match(await page.innerText('#importStatus'), /2 new products. 7 duplicate/);
  assert.match(await page.innerText('#importPreview'), /13 units.*74.97/);
  assert.equal(await page.locator('#importPreview b').count(), 0);
  await checkLayout();
  await click('#confirmImport');
  assert.equal(await page.innerText('#productCount'), '9');
  assert((await page.innerText('#productTable')).includes(sampleName));
  await page.fill('#searchInput', 'green tea');
  assert.equal(await page.locator('#productTable tr').count(), 1);
  await click('#productTable .product-cell');
  assert.equal(await page.inputValue('#productName'), 'Green Tea');
  assert.equal(await page.inputValue('#productCategory'), 'Food Drinks');
  await page.fill('#productQuantity', '12');
  await click('#productForm [type=submit]');
  await page.fill('#searchInput', 'food drinks');
  assert.equal(await page.locator('#productTable tr').count(), 1);
  const updated = page.waitForEvent('download');
  await click('#exportBtn');
  const exported = await readFile(await (await updated).path(), 'utf8');
  assert(exported.includes('"Green\r\nTea","Food\nDrinks","4.5","12"'),
    'Quantity edits must preserve line breaks in imported labels');
  await page.fill('#searchInput', '');
  for (const [button, count] of [['#nextPage', 1], ['#previousPage', 8]]) {
    await page.locator(button).press('Enter');
    assert.equal(await page.locator('#productTable tr').count(), count);
    const first = page.locator('#productTable tr:first-child .product-cell');
    assert(await first.evaluate(el => el === document.activeElement), 'Focus the first product on the new page');
    const box = await first.boundingBox();
    assert(box.y >= 0 && box.y + box.height <= 880, 'Show the focused product in the viewport');
  }
  await page.evaluate(key => localStorage.setItem(key, '[]'), storageKey);
  await page.reload();
  assert.equal(await page.innerText('#productCount'), '0');
  await page.locator('#emptyState button').press('Enter');
  await page.fill('#productName', 'First product');
  await page.fill('#productCategory', 'Office');
  await page.fill('#productPrice', '10');
  await page.fill('#productQuantity', '3');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#productTable .product-cell:focus');
  await page.keyboard.press('Enter');
  await click('#deleteProduct');
  await click('#confirmDelete');
  await page.waitForSelector('#emptyState button:focus');
  // Nine-digit prices and quantities exceed the safe integer range in paise.
  await click('#importBtn');
  await upload(header + '\n,Large,Max,999999999.99,999999999,\n,Second,Max,999999998.77,999999999,');
  await page.waitForSelector('#confirmImport:enabled');
  const expected = '₹1999999996760000001.24';
  assert((await page.innerText('#importPreview')).replaceAll(',', '').includes(expected));
  await click('#confirmImport');
  await click('[aria-label="Edit Large"]');
  assert(await page.locator('#productPrice').evaluate(input => input.validity.valid));
  await click('#productForm [type=submit]');
  await page.waitForSelector('#productDialog', {state:'hidden'});
  await click('#filterToggle');
  await page.selectOption('#sortBy', 'value');
  assert.match(await page.innerText('#productTable tr:first-child'), /Second/);
  await page.selectOption('#sortBy', '-value');
  assert.match(await page.innerText('#productTable tr:first-child'), /Large/);
  const bigFile = page.waitForEvent('download');
  await click('#exportBtn');
  const exact = await readFile(await (await bigFile).path(), 'utf8');
  assert(exact.includes('"999999998990000000.01"'));
  assert(exact.includes('"999999997770000001.23"'));
  await click('nav a[href="#dashboard"]');
  await page.waitForSelector('body[data-page=dashboard]');
  assert.equal((await page.innerText('#inventoryValue')).replaceAll(',', ''), expected);
  await checkLayout();
  await click('nav a[href="#categories"]');
  await page.waitForSelector('body[data-page=categories]');
  await page.selectOption('#measure', 'value');
  assert.equal((await page.innerText('.category-metric b')).replaceAll(',', ''), expected);
  await checkLayout();
  // Same-name products must stay distinguishable all the way to confirmation.
  await page.evaluate(key => localStorage.setItem(key, JSON.stringify([101, 102].map(id =>
    ({id, name:'Adapter', category:'Office', quantity:2, price:10})))), storageKey);
  await openInventory(page);
  for (const id of [101, 102]) {
    const identifier = 'SKU-' + id;
    const alert = page.locator('#stockAlerts').getByRole('button', {name: new RegExp(identifier)});
    await alert.press('Enter');
    assert((await page.innerText('#dialogTitle')).includes(identifier));
    await page.locator('#deleteProduct').press('Enter');
    assert((await page.innerText('#deleteText')).includes(identifier));
    assert.equal(await page.getAttribute('#deleteDialog', 'aria-describedby'), 'deleteText');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await alert.evaluate(el => el.scrollIntoView());
    await checkLayout();
  }
  assert.equal(await page.locator('#stockAlerts .alert').count(), 2);
  await page.evaluate(key => localStorage.setItem(key, 'damaged'), storageKey);
  await page.reload();
  assert(await page.isVisible('#storageWarning'));
  assert.equal(await page.evaluate(key => localStorage.getItem(key), storageKey), 'damaged');
  assert.deepEqual(errors, []);
  await page.close();
  console.log('Passed at ' + width + 'px');
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    await focusAfterRestock(browser);
    await twoTabs(browser);
    for (const width of [1440, 390]) await categoryFocus(browser, width);
    for (const width of [1440, 768, 390, 320]) await exercise(browser, width);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

async function twoTabs(browser) {
  const context = await browser.newContext();
  try {
    const first = await context.newPage();
    const second = await context.newPage();
    for (const page of [first, second]) {
      page.setDefaultTimeout(5000);
      await openInventory(page);
    }
    const editHub = '[aria-label="Edit USB-C Hub"]';
    await first.focus(editHub);
    await second.click(editHub);
    await second.fill('#productQuantity', '11');
    await second.click('#productForm [type=submit]');
    await first.waitForFunction(() =>
      document.querySelector('#productTable [data-product-id="102"] td:nth-child(4)').textContent === '11');
    assert(await first.locator(editHub + ':focus').count(), 'Keep keyboard focus on the refreshed edit button');
    for (const page of [first, second]) {
      await page.click(editHub);
    }
    await first.fill('#productQuantity', '12');
    await first.click('#productForm [type=submit]');
    await second.fill('#productQuantity', '2');
    await second.click('#productForm [type=submit]');
    assert(await second.isVisible('#productDialog'), 'A stale edit must not overwrite a newer quantity');
    assert.match(await second.innerText('#formError'), /another tab/);
    await second.keyboard.press('Escape');
    await second.waitForSelector('[aria-label="Edit USB-C Hub"]:focus');
    await second.click('[aria-label="Edit USB-C Hub"]');
    assert.equal(await second.inputValue('#productQuantity'), '12');
    await second.click('#deleteProduct');
    await first.click('[aria-label="Edit USB-C Hub"]');
    await first.fill('#productQuantity', '18');
    await first.click('#productForm [type=submit]');
    await second.click('#confirmDelete');
    assert.match(await second.innerText('#formError'), /another tab/);
    await second.keyboard.press('Escape');
    await second.waitForSelector('[aria-label="Edit USB-C Hub"]:focus');
    await first.click('nav a[href="#inventory"]');
    await first.click('#importBtn');
    await first.setInputFiles('#csvFile', {
      name: 'items.csv', mimeType: 'text/csv',
      buffer: Buffer.from('ID,Product,Category,Unit Price INR,Quantity,Inventory Value INR\n,Tea,Food,5,1,')
    });
    await first.waitForSelector('#confirmImport:enabled');
    await first.focus('#confirmImport');
    await second.click('[aria-label="Edit USB-C Hub"]');
    await second.click('#deleteProduct');
    await second.click('#confirmDelete');
    await first.waitForSelector('#confirmImport:disabled');
    assert(await first.locator('#csvFile:focus').count(), 'Return focus to file selection when the preview expires');
    assert(await first.isHidden('#importPreview'));
    assert.match(await first.innerText('#importStatus'), /another tab/);
    await first.keyboard.press('Escape');
    await first.waitForSelector('[aria-label="Edit USB-C Hub"]', { state: 'detached' });
    assert.equal(await first.innerText('#totalProducts'), '6');
    // Simulate another tab growing and shrinking the inventory across page boundaries.
    async function resizeInventory(count) {
      await second.evaluate(([key, n]) => {
        const products = Array.from({ length: n }, (_, i) => ({
          id: i + 1, name: 'Item ' + i, category: 'Office', price: 10, quantity: 2
        }));
        localStorage.setItem(key, JSON.stringify(products));
      }, [storageKey, count]);
      await first.waitForFunction(n => document.querySelector('#totalProducts').textContent === String(n), count);
    }
    await first.click('nav [href="#inventory"]');
    for (const width of [1440, 320]) {
      await first.setViewportSize({ width, height: 850 });
      await resizeInventory(10);
      await first.focus('#nextPage');
      await resizeInventory(9);
      assert(await first.locator('#nextPage:focus').count());
      await resizeInventory(8);
      await first.waitForSelector('#productTable tr:first-child .product-cell:focus');
      await resizeInventory(9);
      await first.focus('#nextPage');
      await resizeInventory(0);
      await first.waitForSelector('#emptyState button:focus');
      await resizeInventory(1);
      await first.waitForSelector('#productTable .product-cell:focus');
    }
    console.log('Passed two-tab edit, delete and pagination focus checks');
  } finally {
    await context.close();
  }
}

async function focusAfterRestock(browser) {
  const page = await browser.newPage();
  page.setDefaultTimeout(4000);
  try {
    await openInventory(page);
    for (let i = 0; i < 3; i++) {
      await page.locator('#stockAlerts .alert').first().press('Enter');
      await page.fill('#productQuantity', '9');
      await page.keyboard.press('Enter');
      await page.waitForSelector(i < 2 ? '#stockAlerts .alert:focus' : '#allAlerts:focus');
    }
    await page.fill('#searchInput', 'sku-103');
    await page.locator('#productTable .icon-btn').press('Enter');
    await page.fill('#productQuantity', '12');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#productTable .icon-btn:focus');
    await page.keyboard.press('Enter');
    await page.click('#deleteProduct');
    await page.click('#confirmDelete');
    await page.waitForSelector('#emptyState button:focus');
    console.log('Passed alert, edit and empty-result keyboard checks');
  } finally {
    await page.close();
  }
}

async function categoryFocus(browser, width) {
  const context = await browser.newContext({ viewport: { width, height: 880 } });
  try {
    const first = await context.newPage();
    const second = await context.newPage();
    for (const page of [first, second]) {
      page.setDefaultTimeout(5000);
      await openInventory(page);
    }
    async function update(selector, quantity, target) {
      const control = first.locator(selector);
      await control.focus();
      const old = await control.elementHandle();
      await second.click('[aria-label="Edit Notebook Set"]');
      await second.fill('#productQuantity', quantity);
      await second.click('#productForm [type=submit]');
      await old.waitForElementState('hidden');
      assert(await first.locator(target + ':focus').count(), 'Expected focus on ' + target);
    }
    const legend = '.legend-row:has-text("Office")';
    await update(legend, '2', legend);
    await first.click('nav a[href="#categories"]');
    const office = '.category-card:has-text("Office") ';
    await update(office + '.comparison-row', '1', office + '.comparison-row');
    await update(office + '.category-alert', '30', office + '.comparison-row');
    console.log('Passed category focus at', width);
  } finally {
    await context.close();
  }
}
