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
assert.ok(html.includes('async function printSupplierAccount(supplier)') && html.includes("await exportPrintAreaToPDF('كشف_حساب_المورد_"), 'Supplier statements must use the shared native PDF print flow.');
assert.ok(html.includes('async printStmt()') && html.includes("await exportPrintAreaToPDF('كشف_حساب_"), 'Workshop statements must await the shared native PDF print flow.');
assert.ok(html.includes("showToast('جارٍ تجهيز الحركة اليومية للطباعة...'"), 'Daily report printing must provide immediate user feedback.');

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
assert.ok(html.includes('async function printSupplierAccount(supplier)') && html.includes("await exportPrintAreaToPDF('كشف_حساب_المورد_"), 'Supplier statement must use the shared native PDF print flow.');

const buyerStart = html.indexOf('function printBuyerStatement(unitId) {');
const buyerEnd = html.indexOf('function printProjectSummary()', buyerStart);
const buyerCode = html.slice(buyerStart, buyerEnd);
assert.ok(buyerCode.includes('Array.isArray(u.sale.payments)'), 'Buyer statement must tolerate legacy sales without payments[].');

const partyStatementStart = html.indexOf('function partyStatement(partyId, currency)');
const partyStatementEnd = html.indexOf('function projectCosts(', partyStatementStart);
assert.ok(partyStatementStart >= 0 && partyStatementEnd > partyStatementStart, 'Accounting party statement boundaries are missing.');
const partyStatementCode = html.slice(partyStatementStart, partyStatementEnd);
assert.ok(partyStatementCode.includes('const orderedEntries=entries()') && partyStatementCode.indexOf('.sort(') < partyStatementCode.indexOf('orderedEntries.forEach('), 'Party balances must be accumulated in chronological order before returning the ledger.');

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
assert.equal((html.match(/function renderAll\(\)/g) || []).length, 1, 'The main app script must not be duplicated.');
assert.equal((html.match(/const REPORTS = \(\(\) => \{/g) || []).length, 1, 'The reports module must not be duplicated.');
assert.ok(workflow.includes('registerPlugin(HtmlPrintPlugin.class)'), 'Native print plugin must be registered by the Android build workflow.');

const homePrintStart = html.indexOf('const HM = (() => {');
const homePrintEnd = html.indexOf('function renderAll()', homePrintStart);
assert.ok(homePrintStart >= 0 && homePrintEnd > homePrintStart, 'Home print actions module boundaries are missing.');
const homePrintCode = html.slice(homePrintStart, homePrintEnd);
assert.ok(homePrintCode.includes('printStmt()') && homePrintCode.includes('printDaily()'), 'Home quick report actions must expose direct printer actions.');
assert.ok(homePrintCode.includes("exportPrintAreaToPDF('كشف_حساب_"), 'Workshop statement must export directly to PDF.');
assert.ok(homePrintCode.includes("exportPrintAreaToPDF('الحركة_اليومية_"), 'Daily movement must export directly to PDF.');
assert.ok(homePrintCode.includes('استحقاق فاتورة') && homePrintCode.includes('دفعة نقدية · صادر'), 'Daily movement PDF must distinguish invoice accruals from actual cash payments.');
assert.ok(homePrintCode.includes("'<tbody>' + (rows ||"), 'Daily movement PDF must include actual movement rows.');
assert.ok(!homePrintCode.includes("g('hs-out')") && !homePrintCode.includes('showStmt()') && !homePrintCode.includes('showDaily()'), 'Home quick reports must not render long in-app report previews.');

const supplierListStart = html.indexOf('function renderSupplierLedger() {');
const supplierListEnd = html.indexOf('function printSupplierAccount(supplier) {', supplierListStart);
assert.ok(supplierListStart >= 0 && supplierListEnd > supplierListStart, 'Supplier ledger boundaries are missing.');
const supplierListCode = html.slice(supplierListStart, supplierListEnd);
assert.ok(supplierListCode.includes('printSupplierAccountEncoded('), 'Each supplier must have a direct printer icon action.');
assert.ok(html.includes('function printSupplierAccountEncoded(value)'), 'Supplier printer action must decode the supplier label safely.');
assert.ok(html.includes('function printSupplierAccount(supplier)'), 'Supplier PDF renderer must remain available behind the icon.');
assert.ok(!supplierListCode.includes('openSupplierAccountEncoded('), 'Supplier list must not open the long in-app statement preview.');
assert.ok(!html.includes('function openSupplierAccount(supplier)'), 'Obsolete in-app supplier statement renderer must be removed.');

const dailyReportStart = html.indexOf('function dailyReportHtml()');
const dailyReportEnd = html.indexOf('function projects()', dailyReportStart);
assert.ok(dailyReportStart >= 0 && dailyReportEnd > dailyReportStart, 'Daily financial report boundaries are missing.');
const dailyReportCode = html.slice(dailyReportStart, dailyReportEnd);
assert.ok(html.includes('id="reports-daily-date"') && html.includes('onclick="REPORTS.printDaily()"'), 'Daily financial report must have a compact date selector and printer action in the reports menu.');
assert.ok(dailyReportCode.includes('daily-paper-currency') && dailyReportCode.includes("tableFor('USD')") && dailyReportCode.includes("tableFor('SYP')"), 'Daily report must render separate printable tables for USD and SYP.');
assert.ok(dailyReportCode.includes('الوارد') && dailyReportCode.includes('الصادر') && dailyReportCode.includes('صافي حركة اليوم'), 'Daily report must distinguish incoming, outgoing and net movement totals.');
assert.ok(!dailyReportCode.includes('ملخص الصناديق') && !dailyReportCode.includes('إعدادات الأرصدة التأسيسية') && !dailyReportCode.includes('balanceControls'), 'Daily report must stay limited to the two currency cashbox sections.');
assert.ok(!html.includes(".join('\\\\n')"), 'Print HTML must use real newline separators, not visible literal \\n markers.');

const dailyPrintStart = html.indexOf('async function printDaily()', dailyReportEnd);
const dailyPrintEnd = html.indexOf('async function print()', dailyPrintStart);
assert.ok(dailyPrintStart >= 0 && dailyPrintEnd > dailyPrintStart, 'Daily report PDF action boundaries are missing.');
const dailyPrintCode = html.slice(dailyPrintStart, dailyPrintEnd);
assert.ok(dailyPrintCode.includes('exportPrintAreaToPDF('), 'Daily financial report must print directly without showing a preview inside the section.');
assert.ok(dailyPrintCode.includes("holder.querySelectorAll('details')"), 'Full daily details should be expanded only in the print copy.');

assert.ok(html.includes('id="reports-menu"') && html.includes('id="reports-full-content"'), 'Reports section must keep the on-screen menu compact and the full report separate for printing.');
assert.ok(html.includes('onclick="HM.stmt()"') && html.includes('onclick="REPORTS.suppliers()"'), 'Workshop and supplier statements must be accessible from the reports menu.');
assert.ok(html.includes("source.querySelector('#reports-menu')?.remove()"), 'Comprehensive print must exclude the compact menu and reveal the full report copy.');
assert.ok(html.includes('title="طباعة التقرير الشامل PDF"'), 'Full reports page must use a compact printer icon.');
assert.ok(html.includes('title="طباعة التقرير المالي"'), 'Financial report must use a compact printer icon.');
assert.ok(html.includes('title="طباعة كشف حركة الصندوق"'), 'Cash statement must use a compact printer icon.');
assert.ok(html.includes('title="طباعة ملخص المشروع PDF"'), 'Project summary must use a compact printer icon.');
assert.equal((html.match(/function renderAll\(\)/g) || []).length, 1, 'The main app script must not be duplicated.');

console.log('Report validation passed: ' + inlineCount + ' inline JavaScript blocks parsed; native PDF routing, Arabic print bridge, supplier/buyer statements, and non-raster report checks passed.');
