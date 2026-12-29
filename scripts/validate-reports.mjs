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

const projectManagementStart = html.indexOf('const PR = (() => {');
const projectManagementEnd = html.indexOf('const REPORTS = (() => {', projectManagementStart);
assert.ok(projectManagementStart >= 0 && projectManagementEnd > projectManagementStart, 'Project management module boundaries are missing.');
const projectManagementCode = html.slice(projectManagementStart, projectManagementEnd);
assert.ok(projectManagementCode.includes('const stageTracker = generalView ?'), 'Project stage tracking must be limited to a selected project, not the general overview.');
assert.ok(projectManagementCode.includes('id="dashboard-stages-list"') && projectManagementCode.includes('id="dash-overall-pct"') && projectManagementCode.includes('id="dash-overall-bar"'), 'Project management must render the stage progress controls and overall progress.');
assert.ok(projectManagementCode.includes('id="dash-material-breakdown"') && projectManagementCode.includes('id="dash-recent-activity"') && projectManagementCode.includes('renderDashboard();'), 'Restored stage tracking must provide all dashboard targets before rendering.');
assert.ok(!html.includes('if (!document.getElementById(\'dashboard-stages-list\')) return; /* قسم الملخص والمراحل محذوف */'), 'The obsolete removed-dashboard guard must not return.');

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


const buyerPaidStart = html.indexOf('function getUnitPaid(unit) {');
const buyerPaidEnd = html.indexOf('function getUnitRemaining(unit)', buyerPaidStart);
assert.ok(buyerPaidStart >= 0 && buyerPaidEnd > buyerPaidStart, 'Buyer payment total helper is missing.');
const buyerPaidCode = html.slice(buyerPaidStart, buyerPaidEnd);
assert.ok(buyerPaidCode.includes('!p.void'), 'Voided buyer receipts must not remain in the paid total.');

const buyerCancelStart = html.indexOf('function confirmCancelUnitSale(unitId) {');
const buyerCancelEnd = html.indexOf('function openAddPaymentModal(unitId)', buyerCancelStart);
assert.ok(buyerCancelStart >= 0 && buyerCancelEnd > buyerCancelStart, 'Buyer contract cancellation boundaries are missing.');
const buyerCancelCode = html.slice(buyerCancelStart, buyerCancelEnd);
assert.ok(buyerCancelCode.includes('getUnitPaid(u) > 0.000001'), 'A buyer contract with received payments must not be deleted before settlement.');

const journalVoidStart = html.indexOf('vok() {');
const journalVoidEnd = html.indexOf('\n        },\n      };', journalVoidStart);
assert.ok(journalVoidStart >= 0 && journalVoidEnd > journalVoidStart, 'Workshop and cash voucher cancellation handler is missing.');
const journalVoidCode = html.slice(journalVoidStart, journalVoidEnd);
assert.ok(journalVoidCode.includes('linkedPayments') && journalVoidCode.includes('payment.void = true'), 'Voiding a buyer cash receipt must also void its linked contract payment.');
assert.ok(journalVoidCode.includes('cashTransactionId === first.id'), 'Buyer receipt cancellation must match the exact cash transaction ID.');
const journalProjectRead = html.indexOf('function getProjectStateForJournal(projectId)');
const journalProjectPersist = html.indexOf('function persistProjectStateForJournal(projectId, project)');
assert.ok(journalProjectRead >= 0 && journalProjectPersist > journalProjectRead, 'Journal must load and persist the project linked to a buyer receipt.');
const journalProjectCode = html.slice(journalProjectRead, html.indexOf('const WS = ((state, saveState) => {', journalProjectRead));
assert.ok(journalProjectCode.includes('projKey(id)') && journalProjectCode.includes('notifyCloudChange()'), 'Linked project persistence must support active and non-active projects and cloud change notification.');
const journalModuleStart = html.indexOf('const WS = ((state, saveState) => {');
const journalModuleEnd = html.indexOf('/* ===== صفحات الورشات والموردين', journalModuleStart);
assert.ok(journalModuleStart >= 0 && journalModuleEnd > journalModuleStart, 'Shared cash and journal module boundaries are missing.');
const journalModuleCode = html.slice(journalModuleStart, journalModuleEnd);
assert.ok(journalModuleCode.includes('getProjectStateForJournal(projectId)'), 'Buyer receipt must resolve its linked project before finding the unit.');
assert.ok(journalModuleCode.includes('persistProjectStateForJournal(projectId,projectData)'), 'Buyer receipt must persist the contract payment in its project.');
assert.ok(journalModuleCode.includes("first.projectId || projIndex.active"), 'Voiding a linked receipt must resolve the original project, not the currently displayed project.');
assert.ok(!journalModuleCode.includes('state.units.forEach'), 'Shared journal state must not be used as if it contained project units.');


const supplierPaymentStart = html.indexOf('function handlePaySupplierBalance(e) {');
const supplierPaymentEnd = html.indexOf('function getSupplierLedgerRows()', supplierPaymentStart);
assert.ok(supplierPaymentStart >= 0 && supplierPaymentEnd > supplierPaymentStart, 'Supplier payment handler boundaries are missing.');
const supplierPaymentCode = html.slice(supplierPaymentStart, supplierPaymentEnd);
assert.ok(supplierPaymentCode.includes('if (!cashTx)'), 'Supplier payment must stop when the cash transaction cannot be created.');
assert.ok(supplierPaymentCode.indexOf('if (!cashTx)') < supplierPaymentCode.indexOf('p.paid ='), 'Supplier invoice paid total must not change before the cash transaction is confirmed.');
assert.ok(supplierPaymentCode.includes('payment.cashTransactionId = cashTx.id'), 'Supplier payment must retain its cash transaction reference.');

assert.ok(html.includes('pay.void ?') && html.includes('ملغاة:'), 'Voided buyer payments must remain visibly marked in the contract payment history.');

const dashboardPulseStart = html.indexOf('id="dashboard-financial-pulse"');
assert.ok(dashboardPulseStart >= 0, 'The financial dashboard pulse must be present.');
assert.ok(html.includes('id="dash-usd-in"') && html.includes('id="dash-usd-out"') && html.includes('id="dash-usd-balance"'), 'USD daily dashboard metrics must be displayed separately.');
assert.ok(html.includes('id="dash-syp-in"') && html.includes('id="dash-syp-out"') && html.includes('id="dash-syp-balance"'), 'SYP daily dashboard metrics must be displayed separately.');
const pulseCalcStart = html.indexOf('// ملخص حركة اليوم لكل صندوق على حدة');
const pulseCalcEnd = html.indexOf("document.getElementById('badge-purchases-count')", pulseCalcStart);
assert.ok(pulseCalcStart >= 0 && pulseCalcEnd > pulseCalcStart, 'Daily financial dashboard calculation is missing.');
const pulseCalc = html.slice(pulseCalcStart, pulseCalcEnd);
assert.ok(pulseCalc.includes('move.date !== today'), 'Daily dashboard must include only current-day movements.');
assert.ok(pulseCalc.includes('move.void'), 'Voided movements must be excluded from daily dashboard totals.');
const dashboardKpiStart = html.indexOf("const cashEl = document.getElementById('kpi-cashbox')");
const dashboardKpiEnd = html.indexOf('// ملخص حركة اليوم لكل صندوق على حدة', dashboardKpiStart);
const dashboardKpi = html.slice(dashboardKpiStart, dashboardKpiEnd);
assert.ok(dashboardKpi.includes("WS.box('USD')") && dashboardKpi.includes("WS.box('SYP')"), 'Dashboard balances must come from the corresponding currency cashbox.');
assert.ok(pulseCalc.includes('dailyCash[move.box].out') && pulseCalc.includes('move.toAmt'), 'Transfers must be reflected as outgoing and incoming in their respective cashboxes.');
assert.ok(!pulseCalc.includes('formatMoney('), 'The dashboard must not format both currencies through the office default currency.');

console.log('Report validation passed: ' + inlineCount + ' inline JavaScript blocks parsed; native PDF routing, Arabic print bridge, supplier/buyer statements, and non-raster report checks passed.');
