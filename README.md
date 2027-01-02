# StockWise

**[Open dashboard](https://aditya-kusale.github.io/StockWise-Inventory-Dashboard/)** · [Browse inventory](https://aditya-kusale.github.io/StockWise-Inventory-Dashboard/#inventory) · [Compare categories](https://aditya-kusale.github.io/StockWise-Inventory-Dashboard/#categories)

Select a category to see its products, or use the restock alert to show only items running low. Changes stay in the current browser. Export a CSV before switching devices.

Track products, stock levels and inventory value in Indian rupees. The dashboard runs in a browser with plain HTML, CSS and JavaScript. The icons, font and demo product illustrations are included, so it works offline.

![StockWise overview showing inventory value, a searchable product list, a category chart and restock alerts](assets/dashboard.png)

<details>
<summary>Category breakdown with product previews and restock alerts</summary>

![Category breakdown with product previews and restock alerts](assets/categories.png)

</details>

## Run locally

Open `index.html` in a modern browser. For a stable browser storage location, serve the same folder and port each time.

```sh
python -m http.server 8000 --bind 127.0.0.1
```

Visit [localhost:8000](http://localhost:8000).

## Explore the dashboard

- **Overview** starts with seven editable sample products. The totals and chart cover the whole inventory, even when the table is filtered. Select a category in the chart legend to see its products.
- **Inventory** shows unit price, quantity and total value per product. Press `/` to search by product, category or SKU. Use **Filters** to sort or narrow the list. On desktop, select a column heading to sort. On mobile, the product cards retain column labels for screen readers and sorting is available under **Filters**. Clearing an empty result returns focus to search. Switching views moves focus to the new heading. Switching views with browser Back or Forward closes open forms without saving edits, importing rows or confirming deletion. Changing table pages moves focus to the first product on the new page.
- **Categories** compares unit counts, inventory value or product counts. Each card shows its share of the selected total. Select the card to see its inventory or the restock notice to open only the products that need attention. Each restock button includes the category in its accessible name.
- **Restock alerts** include products with zero to five units left. Select an alert to update its quantity. Check the SKU in the alert, editor and deletion prompt to distinguish products with the same name. The bell opens the full list.
- Select a product or its three-dot button to edit it. Saving from **Add your first product** moves keyboard focus to the new product. Choose **Delete** and confirm to remove it. Each product's value equals its unit price multiplied by its quantity.

## Storage and CSV

StockWise keeps the existing `stockwise-products-v1` localStorage format. Data belongs to one browser profile and origin. Open tabs on the same origin pick up saved changes. Keyboard focus follows the same product, category or restock alert when it remains visible after a refresh. If a refresh hides or disables the focused page button, focus moves to the first visible product or the empty inventory action. If another tab adds the first product while that action has focus, focus follows the new product. If another tab changes the product you are editing, reopen it before saving. Re-select any pending CSV after a change so duplicate IDs can be checked again. If **Import products** had keyboard focus, focus returns to the file picker. Clearing site data removes the inventory. If storage fails, a warning appears and changes last only for the session. There is no account, server backup or multi-user synchronization.

**Export CSV** downloads the entire inventory, including products hidden by filters. To add products, go to **Inventory → Import CSV**. Download the template or select a previous export, review the new unit count, value and first three products, then confirm. The import skips existing IDs, so it cannot overwrite a product. Use positive whole numbers for IDs or leave ID blank to allocate a new one. Explicit IDs are reserved first.

- Use a UTF-8 CSV up to 2 MB with the six template headers in order. StockWise rejects files containing null bytes. Keep the final value column, which StockWise recalculates.
- Names and categories are limited to 70 and 40 characters. Enter a nonnegative price with up to two decimal places and a whole number of units. The editor checks the entered digits before rounding, so fractional paise and fractional units cannot slip through using scientific notation. The maximum unit price is ₹999,999,999.99 and the maximum quantity is 999,999,999. StockWise calculates inventory totals in whole paise so the preview, dashboard and exported values agree even at these limits.
- Enclose fields containing commas or line breaks in double quotes. Search and the product editor treat line breaks as spaces. Editing a price or quantity preserves the original line breaks in exported names and categories. Export protects spreadsheet formula prefixes with a leading apostrophe. Import reverses this escaping.
- An invalid new row stops the import before any products are added.

## Browser tests

The optional regression suite uses Node.js and Playwright. With the local server running, use a second terminal in the project folder.

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node tests/inventory.cjs
```

Set `STOCKWISE_URL` for a different server or `CHROMIUM_PATH` for an installed browser. Tests use isolated browser contexts at four widths and cover navigation, product changes, filtering, alerts, storage recovery and CSV round trips.

## Credits

[Aditya Kusale](https://github.com/Aditya-Kusale) · [MIT license](LICENSE) · [DM Sans font license](assets/DM-Sans-LICENSE.txt)
