import fs from 'node:fs';
import assert from 'node:assert/strict';
import { transform } from 'esbuild';

const read = path => fs.readFileSync(path, 'utf8');
const html = read('src/index.html');
const plugin = read('scripts/HtmlPrintPlugin.java');
const prepare = read('scripts/prepare.mjs');
const workflow = read('.github/workflows/build-apk.yml');
const pkg = JSON.parse(read('package.json'));

let inlineCount = 0;
const scriptTag = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
for (const match of html.matchAll(scriptTag)) {
  const attrs = match[1] || '';
  const code = match[2] || '';
  if (/\bsrc\s*=/.test(attrs) || !code.trim()) continue;
  const type = (attrs.match(/\btype\s*=\s*["']([^"']+)["']/i) || [])[1] || '';
  if (type && !/(javascript|ecmascript|module)/i.test(type)) continue;
  await transform(code, { loader: 'js', target: 'es2020', sourcefile: 'src/index.html:inline-' + (inlineCount + 1) + '.js' });
  inlineCount++;
}
assert.ok(inlineCount > 0, 'No inline application JavaScript blocks were validated.');

assert.ok(!/html2canvas|jspdf/i.test(html), 'Raster PDF library reference found in app source.');
assert.ok(!pkg.dependencies?.html2canvas, 'Remove unused html2canvas dependency.');
assert.ok(!pkg.dependencies?.jspdf, 'Remove unused jsPDF dependency.');

const reportStart = html.indexOf('const REPORTS = (() => {');
const reportEnd = html.indexOf('const PL = (() => {', reportStart);
assert.ok(reportStart >= 0 && reportEnd > reportStart, 'REPORTS module boundaries are missing.');
const reportCode = html.slice(reportStart, reportEnd);
assert.ok(!/html2canvas|jspdf|toDataURL|toBlob/i.test(reportCode), 'Reports module must not rasterize report content.');
assert.ok(reportCode.includes('printResult.started !== true'), 'Reports export must verify native print start.');
assert.ok(reportCode.includes('محرك PDF الأصلي غير متاح'), 'Android reports must fail closed instead of opening a browser.');

const exportStart = html.indexOf('async function exportPrintAreaToPDF(filename) {');
const exportEnd = html.indexOf('function inspectLocalData()', exportStart);
assert.ok(exportStart >= 0 && exportEnd > exportStart, 'Shared PDF export function boundaries are missing.');
const exportCode = html.slice(exportStart, exportEnd);
assert.ok(!/html2canvas|jspdf|toDataURL|toBlob/i.test(exportCode), 'Statement export must not rasterize text.');
assert.ok(exportCode.includes('printResult.started !== true'), 'Statement export must verify native print start.');

const supplierStart = html.indexOf('function openPaySupplierModal(id) {');
const supplierEnd = html.indexOf('function renderPurchasesTable()', supplierStart);
assert.ok(supplierStart >= 0 && supplierEnd > supplierStart, 'Supplier ledger section is missing.');
const supplierCode = html.slice(supplierStart, supplierEnd);
assert.ok(!supplierCode.includes('unitSaleCurrency(u)'), 'Supplier views must not reference the sales-only unit variable.');
assert.ok(!supplierCode.includes('$' + '{dailyBody}'), 'Supplier printing must not reference an out-of-scope dailyBody variable.');
assert.ok(supplierCode.includes('const dailyPayments = new Map()'), 'Supplier statement must build its own dated payment summary.');
assert.ok(supplierCode.includes('win.onload = () => { try { win.print(); }'), 'Supplier statement must trigger printing after its document is ready.');

const buyerStart = html.indexOf('function printBuyerStatement(unitId) {');
const buyerEnd = html.indexOf('function printProjectSummary()', buyerStart);
const buyerCode = html.slice(buyerStart, buyerEnd);
assert.ok(buyerCode.includes('Array.isArray(u.sale.payments)'), 'Buyer statement must tolerate legacy sales without payments[].');

const salesTotalsStart = html.indexOf('function getSalesCurrencyTotals(');
const salesTotalsEnd = html.indexOf('function formatSalesCurrencyBreakdown(', salesTotalsStart);
assert.ok(salesTotalsStart >= 0 && salesTotalsEnd > salesTotalsStart, 'Currency-aware sales totals helper is missing.');
const salesTotalsCode = html.slice(salesTotalsStart, salesTotalsEnd);
assert.ok(salesTotalsCode.includes("unitSaleCurrency(unit, settings)"), 'Sales currency must follow each contract currency.');
assert.ok(salesTotalsCode.includes('getUnitPaid(unit)'), 'Buyer collections must come from recorded contract payments.');
assert.ok(html.includes("formatSalesCurrencyBreakdown(salesTotals, 'contracts')"), 'Dashboard contracts must display currency-separated totals.');
assert.ok(html.includes("formatSalesCurrencyBreakdown(salesTotals, 'collected')"), 'Dashboard collections must display currency-separated totals.');
assert.ok(html.includes("formatSalesCurrencyBreakdown(salesTotals, 'receivables')"), 'Dashboard buyer receivables must display currency-separated totals.');
assert.ok(html.includes("formatSalesCollectionRates(salesTotals)"), 'Collection percentages must be calculated separately per currency.');
assert.ok(html.includes("formatSalesCurrencyBreakdown(getSalesCurrencyTotals(), 'receivables')"), 'Buyer balances in cash reports and alerts must be currency-separated.');
assert.ok(html.includes("WS.box('USD')") && html.includes("WS.box('SYP')"), 'Dashboard cash summary must display both journal cashboxes separately.');
assert.ok(html.includes('صافي حركات الصندوقين'), 'Dashboard must not label a derived estimate as actual cash balance.');
const salesHelperEnd = html.indexOf('function renderKPIsAndHeader()', salesTotalsStart);
const salesHelperSource = html.slice(salesTotalsStart, salesHelperEnd);
const salesHelpers = new Function(
  'unitSaleCurrency',
  'getUnitPaid',
  'state',
  salesHelperSource + '; return { getSalesCurrencyTotals, formatSalesCurrencyBreakdown, formatSalesCollectionRates };'
)(
  (unit, settings) => ['USD', 'SYP'].includes(unit.sale.currency)
    ? unit.sale.currency : (settings && settings.currency) === String.fromCharCode(36) ? 'USD' : 'SYP',
  unit => Number(unit.paid) || 0,
  { settings: { currency: String.fromCharCode(36) } }
);
const sampleSales = [
  { sale: { currency: 'USD', price: 100 }, paid: 40 },
  { sale: { currency: 'SYP', price: 2000 }, paid: 500 },
  { sale: { price: 50 }, paid: 10 }
];
const sampleTotals = salesHelpers.getSalesCurrencyTotals(sampleSales, { currency: String.fromCharCode(36) });
assert.deepEqual(sampleTotals.USD, { contracts: 150, collected: 50, receivables: 100 }, 'USD totals must be calculated independently.');
assert.deepEqual(sampleTotals.SYP, { contracts: 2000, collected: 500, receivables: 1500 }, 'SYP totals must be calculated independently.');
assert.equal(salesHelpers.formatSalesCollectionRates(sampleTotals), 'USD 33% · SYP 25%', 'Collection rates must never divide values from different currencies.');
assert.ok(salesHelpers.formatSalesCurrencyBreakdown(sampleTotals, 'receivables').includes('ل.س'), 'SYP debt must retain its currency label.');
const projectSummaryStart = html.indexOf('function printProjectSummary() {');
const projectSummaryEnd = html.indexOf('function renderCurrentView()', projectSummaryStart);
assert.ok(projectSummaryStart >= 0 && projectSummaryEnd > projectSummaryStart, 'Project summary PDF boundaries are missing.');
const projectSummaryCode = html.slice(projectSummaryStart, projectSummaryEnd);
assert.ok(projectSummaryCode.includes('const saleTotals = {'), 'Project summary must separate sales totals by contract currency.');
assert.ok(projectSummaryCode.includes("saleTotalText('contracts')"), 'Project PDF contract total must preserve contract currencies.');
assert.ok(projectSummaryCode.includes('const recentPurchases = [...state.purchases].sort'), 'Project PDF must sort purchases by date.');
assert.ok(projectSummaryCode.includes('recentPurchases.map(p =>'), 'Project PDF must render the sorted latest purchases.');

const hmStart = html.indexOf('const HM = (() => {');
const hmEnd = html.indexOf('function renderAll()', hmStart);
assert.ok(hmStart >= 0 && hmEnd > hmStart, 'Home dashboard module boundaries are missing.');
const homeCode = html.slice(hmStart, hmEnd);
assert.ok(homeCode.includes('const salesByCurrency = {};'), 'General dashboard must group sales by contract currency.');
assert.ok(homeCode.includes('D.salesLines(t => t.col)'), 'General dashboard sales totals must use currency-aware groups.');
assert.ok(homeCode.includes('getSalesCurrencyTotals(d.units, d.settings)'), 'Each project must use the currencies stored on its own sales contracts.');

assert.ok(html.includes('installAndroidPrintWindowBridge'), 'Android popup print bridge is missing.');
assert.ok(html.includes('محرك PDF الأصلي غير جاهز'), 'Android popup printing must fail closed.');
assert.ok(plugin.includes('PrintManager') && plugin.includes('createPrintDocumentAdapter'), 'Native Android PrintManager adapter is missing.');
assert.ok(plugin.includes('loadDataWithBaseURL'), 'Native print view must resolve local bundled assets.');
assert.ok(prepare.includes('print-runtime.js'), 'Native print bridge must be bundled into the web assets.');
assert.ok(html.includes('<script src="biometric-auth.js"></script>'), 'Biometric script tag must close before following scripts.');
assert.ok(html.includes('<script src="print-runtime.js"></script>'), 'Native PDF runtime must be loaded by the app HTML.');
assert.ok(html.indexOf('<script src="print-runtime.js"></script>') > html.indexOf('<script src="biometric-auth.js"></script>'), 'Native PDF runtime must load after Capacitor biometric runtime.');
assert.equal((html.match(/function renderAll\(\)/g) || []).length, 1, 'The main app script must not be duplicated.');
assert.equal((html.match(/const REPORTS = \(\(\) => \{/g) || []).length, 1, 'The reports module must not be duplicated.');
assert.ok(workflow.includes('registerPlugin(HtmlPrintPlugin.class)'), 'Native print plugin must be registered by the Android build workflow.');

console.log('Report validation passed: ' + inlineCount + ' inline JavaScript blocks parsed; native PDF routing, Arabic print bridge, supplier/buyer statements, and non-raster report checks passed.');
 ? 'USD' : 'SYP',
  unit => Number(unit.paid) || 0,
  { settings: { currency: '

const projectSummaryStart = html.indexOf('function printProjectSummary() {');
const projectSummaryEnd = html.indexOf('function renderCurrentView()', projectSummaryStart);
assert.ok(projectSummaryStart >= 0 && projectSummaryEnd > projectSummaryStart, 'Project summary PDF boundaries are missing.');
const projectSummaryCode = html.slice(projectSummaryStart, projectSummaryEnd);
assert.ok(projectSummaryCode.includes('const saleTotals = {'), 'Project summary must separate sales totals by contract currency.');
assert.ok(projectSummaryCode.includes("saleTotalText('contracts')"), 'Project PDF contract total must preserve contract currencies.');
assert.ok(projectSummaryCode.includes('const recentPurchases = [...state.purchases].sort'), 'Project PDF must sort purchases by date.');
assert.ok(projectSummaryCode.includes('recentPurchases.map(p =>'), 'Project PDF must render the sorted latest purchases.');

const hmStart = html.indexOf('const HM = (() => {');
const hmEnd = html.indexOf('function renderAll()', hmStart);
assert.ok(hmStart >= 0 && hmEnd > hmStart, 'Home dashboard module boundaries are missing.');
const homeCode = html.slice(hmStart, hmEnd);
assert.ok(homeCode.includes('const salesByCurrency = {};'), 'General dashboard must group sales by contract currency.');
assert.ok(homeCode.includes('D.salesLines(t => t.col)'), 'General dashboard sales totals must use currency-aware groups.');
assert.ok(homeCode.includes('getSalesCurrencyTotals(d.units, d.settings)'), 'Each project must use the currencies stored on its own sales contracts.');

assert.ok(html.includes('installAndroidPrintWindowBridge'), 'Android popup print bridge is missing.');
assert.ok(html.includes('محرك PDF الأصلي غير جاهز'), 'Android popup printing must fail closed.');
assert.ok(plugin.includes('PrintManager') && plugin.includes('createPrintDocumentAdapter'), 'Native Android PrintManager adapter is missing.');
assert.ok(plugin.includes('loadDataWithBaseURL'), 'Native print view must resolve local bundled assets.');
assert.ok(prepare.includes('print-runtime.js'), 'Native print bridge must be bundled into the web assets.');
assert.ok(html.includes('<script src="biometric-auth.js"></script>'), 'Biometric script tag must close before following scripts.');
assert.ok(html.includes('<script src="print-runtime.js"></script>'), 'Native PDF runtime must be loaded by the app HTML.');
assert.ok(html.indexOf('<script src="print-runtime.js"></script>') > html.indexOf('<script src="biometric-auth.js"></script>'), 'Native PDF runtime must load after Capacitor biometric runtime.');
assert.equal((html.match(/function renderAll\(\)/g) || []).length, 1, 'The main app script must not be duplicated.');
assert.equal((html.match(/const REPORTS = \(\(\) => \{/g) || []).length, 1, 'The reports module must not be duplicated.');
assert.ok(workflow.includes('registerPlugin(HtmlPrintPlugin.class)'), 'Native print plugin must be registered by the Android build workflow.');

console.log('Report validation passed: ' + inlineCount + ' inline JavaScript blocks parsed; native PDF routing, Arabic print bridge, supplier/buyer statements, and non-raster report checks passed.');
 } }
);
const sampleSales = [
  { sale: { currency: 'USD', price: 100 }, paid: 40 },
  { sale: { currency: 'SYP', price: 2000 }, paid: 500 },
  { sale: { price: 50 }, paid: 10 }
];
const sampleTotals = salesHelpers.getSalesCurrencyTotals(sampleSales, { currency: '

const projectSummaryStart = html.indexOf('function printProjectSummary() {');
const projectSummaryEnd = html.indexOf('function renderCurrentView()', projectSummaryStart);
assert.ok(projectSummaryStart >= 0 && projectSummaryEnd > projectSummaryStart, 'Project summary PDF boundaries are missing.');
const projectSummaryCode = html.slice(projectSummaryStart, projectSummaryEnd);
assert.ok(projectSummaryCode.includes('const saleTotals = {'), 'Project summary must separate sales totals by contract currency.');
assert.ok(projectSummaryCode.includes("saleTotalText('contracts')"), 'Project PDF contract total must preserve contract currencies.');
assert.ok(projectSummaryCode.includes('const recentPurchases = [...state.purchases].sort'), 'Project PDF must sort purchases by date.');
assert.ok(projectSummaryCode.includes('recentPurchases.map(p =>'), 'Project PDF must render the sorted latest purchases.');

const hmStart = html.indexOf('const HM = (() => {');
const hmEnd = html.indexOf('function renderAll()', hmStart);
assert.ok(hmStart >= 0 && hmEnd > hmStart, 'Home dashboard module boundaries are missing.');
const homeCode = html.slice(hmStart, hmEnd);
assert.ok(homeCode.includes('const salesByCurrency = {};'), 'General dashboard must group sales by contract currency.');
assert.ok(homeCode.includes('D.salesLines(t => t.col)'), 'General dashboard sales totals must use currency-aware groups.');
assert.ok(homeCode.includes('getSalesCurrencyTotals(d.units, d.settings)'), 'Each project must use the currencies stored on its own sales contracts.');

assert.ok(html.includes('installAndroidPrintWindowBridge'), 'Android popup print bridge is missing.');
assert.ok(html.includes('محرك PDF الأصلي غير جاهز'), 'Android popup printing must fail closed.');
assert.ok(plugin.includes('PrintManager') && plugin.includes('createPrintDocumentAdapter'), 'Native Android PrintManager adapter is missing.');
assert.ok(plugin.includes('loadDataWithBaseURL'), 'Native print view must resolve local bundled assets.');
assert.ok(prepare.includes('print-runtime.js'), 'Native print bridge must be bundled into the web assets.');
assert.ok(html.includes('<script src="biometric-auth.js"></script>'), 'Biometric script tag must close before following scripts.');
assert.ok(html.includes('<script src="print-runtime.js"></script>'), 'Native PDF runtime must be loaded by the app HTML.');
assert.ok(html.indexOf('<script src="print-runtime.js"></script>') > html.indexOf('<script src="biometric-auth.js"></script>'), 'Native PDF runtime must load after Capacitor biometric runtime.');
assert.equal((html.match(/function renderAll\(\)/g) || []).length, 1, 'The main app script must not be duplicated.');
assert.equal((html.match(/const REPORTS = \(\(\) => \{/g) || []).length, 1, 'The reports module must not be duplicated.');
assert.ok(workflow.includes('registerPlugin(HtmlPrintPlugin.class)'), 'Native print plugin must be registered by the Android build workflow.');

console.log('Report validation passed: ' + inlineCount + ' inline JavaScript blocks parsed; native PDF routing, Arabic print bridge, supplier/buyer statements, and non-raster report checks passed.');
 });
assert.deepEqual(sampleTotals.USD, { contracts: 150, collected: 50, receivables: 100 }, 'USD totals must be calculated independently.');
assert.deepEqual(sampleTotals.SYP, { contracts: 2000, collected: 500, receivables: 1500 }, 'SYP totals must be calculated independently.');
assert.equal(salesHelpers.formatSalesCollectionRates(sampleTotals), 'USD 33% · SYP 25%', 'Collection rates must never divide values from different currencies.');
assert.ok(salesHelpers.formatSalesCurrencyBreakdown(sampleTotals, 'receivables').includes('ل.س'), 'SYP debt must retain its currency label.');


const projectSummaryStart = html.indexOf('function printProjectSummary() {');
const projectSummaryEnd = html.indexOf('function renderCurrentView()', projectSummaryStart);
assert.ok(projectSummaryStart >= 0 && projectSummaryEnd > projectSummaryStart, 'Project summary PDF boundaries are missing.');
const projectSummaryCode = html.slice(projectSummaryStart, projectSummaryEnd);
assert.ok(projectSummaryCode.includes('const saleTotals = {'), 'Project summary must separate sales totals by contract currency.');
assert.ok(projectSummaryCode.includes("saleTotalText('contracts')"), 'Project PDF contract total must preserve contract currencies.');
assert.ok(projectSummaryCode.includes('const recentPurchases = [...state.purchases].sort'), 'Project PDF must sort purchases by date.');
assert.ok(projectSummaryCode.includes('recentPurchases.map(p =>'), 'Project PDF must render the sorted latest purchases.');

const hmStart = html.indexOf('const HM = (() => {');
const hmEnd = html.indexOf('function renderAll()', hmStart);
assert.ok(hmStart >= 0 && hmEnd > hmStart, 'Home dashboard module boundaries are missing.');
const homeCode = html.slice(hmStart, hmEnd);
assert.ok(homeCode.includes('const salesByCurrency = {};'), 'General dashboard must group sales by contract currency.');
assert.ok(homeCode.includes('D.salesLines(t => t.col)'), 'General dashboard sales totals must use currency-aware groups.');
assert.ok(homeCode.includes('getSalesCurrencyTotals(d.units, d.settings)'), 'Each project must use the currencies stored on its own sales contracts.');

assert.ok(html.includes('installAndroidPrintWindowBridge'), 'Android popup print bridge is missing.');
assert.ok(html.includes('محرك PDF الأصلي غير جاهز'), 'Android popup printing must fail closed.');
assert.ok(plugin.includes('PrintManager') && plugin.includes('createPrintDocumentAdapter'), 'Native Android PrintManager adapter is missing.');
assert.ok(plugin.includes('loadDataWithBaseURL'), 'Native print view must resolve local bundled assets.');
assert.ok(prepare.includes('print-runtime.js'), 'Native print bridge must be bundled into the web assets.');
assert.ok(html.includes('<script src="biometric-auth.js"></script>'), 'Biometric script tag must close before following scripts.');
assert.ok(html.includes('<script src="print-runtime.js"></script>'), 'Native PDF runtime must be loaded by the app HTML.');
assert.ok(html.indexOf('<script src="print-runtime.js"></script>') > html.indexOf('<script src="biometric-auth.js"></script>'), 'Native PDF runtime must load after Capacitor biometric runtime.');
assert.equal((html.match(/function renderAll\(\)/g) || []).length, 1, 'The main app script must not be duplicated.');
assert.equal((html.match(/const REPORTS = \(\(\) => \{/g) || []).length, 1, 'The reports module must not be duplicated.');
assert.ok(workflow.includes('registerPlugin(HtmlPrintPlugin.class)'), 'Native print plugin must be registered by the Android build workflow.');

console.log('Report validation passed: ' + inlineCount + ' inline JavaScript blocks parsed; native PDF routing, Arabic print bridge, supplier/buyer statements, and non-raster report checks passed.');
