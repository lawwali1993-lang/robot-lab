// Robot Lab — app shell & services
import { h, $, toast, closeTopSheet, anySheet } from './ui/dom.js';
import { ic } from './ui/icons.js';
import { kv, files as fileStore } from './core/store.js';
import { listSymbols, loadSymbol } from './core/data.js';
import { SeriesSet } from './engine/series.js';
import { makeBase, DEFAULT_SPEC, DEFAULT_ACCOUNT } from './engine/tester.js';
import { compileFile, indicatorLibrary, suggestName, detectKind } from './core/compile.js';
import { Runner } from './core/runner.js';
import { SAMPLES } from './core/samples.js';
import { ChartView } from './ui/chart-view.js';
import { LibraryView, EditorView } from './ui/library-view.js';
import { TesterView } from './ui/tester-view.js';
import { ResultsView } from './ui/results-view.js';
import { MoreView } from './ui/more-view.js';

const DEFAULT_STATE = {
  tab: 'lib',
  chart: { symbol: 'XAUUSD', tf: 15, indicators: [], showTrades: true, rail: false, type: 'candles' },
  tester: { fileId: null, symbol: 'XAUUSD', period: 15, preset: '3m', from: '', to: '', model: 'ohlc', deposit: 10000, currency: 'USD', leverage: 2000, spreadMode: 'fixed', spread: 20, commission: 0, visual: false, inputs: {}, opt: { enabled: false, criterion: 'net', algo: 'full', ranges: {} } },
  account: { stopOut: 0, marginCall: 60, hedgedMarginPct: 0, hedging: true, limitOrders: 0 },
  specs: {},
  settings: { serverOffset: 0, logTrades: true, everyCap: 60 },
  drawings: {},
};
const TABS = [['chart', 'الشارت', 'chart'], ['lib', 'المكتبة', 'lib'], ['test', 'المختبر', 'lab'], ['res', 'النتائج', 'results'], ['more', 'المزيد', 'more']];

class App {
  async boot() {
    const status = (t) => { const e = $('#splashStatus'); if (e) e.textContent = t; };
    status('تحميل الإعدادات...');
    const saved = await kv.get('state', null);
    this.state = merge(structuredClone(DEFAULT_STATE), saved || {});
    this.files = await fileStore.all();
    if (!this.files.length && !(await kv.get('seeded', false))) {
      status('تجهيز الأمثلة...');
      for (const s of SAMPLES) await this.createFile(s.name, s.source, s.kind, true);
      await kv.set('seeded', true);
    }
    this.runner = new Runner();
    this.seriesCache = new Map();
    this.lastResult = await kv.get('lastResult', null);
    // views
    this.views = { chart: new ChartView(this), lib: new LibraryView(this), test: new TesterView(this), res: new ResultsView(this), more: new MoreView(this) };
    this.editor = new EditorView(this);
    const vbox = $('#views');
    for (const v of Object.values(this.views)) vbox.append(v.el);
    vbox.append(this.editor.el);
    // tabbar
    const bar = $('#tabbar');
    this.tabBtns = {};
    for (const [k, label, icon] of TABS) {
      const b = h('button', { onclick: () => this.go(k) }, h('span', { html: ic(icon) }), label);
      this.tabBtns[k] = b;
      bar.append(b);
    }
    window.rlBack = () => this.back();
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.back(); });
    status('تحميل بيانات الذهب...');
    try { await this.getSeries(this.state.chart.symbol, status); } catch (e) { console.warn(e); }
    this.go(this.state.tab || 'lib');
    window.rlIncoming = () => this.takeIncoming();
    setTimeout(() => this.takeIncoming(), 300);
    const sp = $('#splash');
    sp.classList.add('out');
    setTimeout(() => sp.remove(), 500);
  }

  // ---------------------------------------------------------------- navigation
  go(tab) {
    if (this.editor.isOpen()) this.editor.close();
    this.state.tab = tab;
    for (const [k, v] of Object.entries(this.views)) v.el.classList.toggle('hidden', k !== tab);
    for (const [k, b] of Object.entries(this.tabBtns)) b.classList.toggle('on', k === tab);
    this.views[tab].show();
    this.saveState();
  }
  back() {
    if (closeTopSheet()) return true;
    if (this.editor.isOpen()) { this.editor.close(); return true; }
    if (this.state.tab !== 'lib') { this.go('lib'); return true; }
    return false;
  }
  // a file / text shared to the app from another app (Android share sheet)
  async takeIncoming() {
    let name, text;
    try {
      if (!(window.RL && window.RL.hasIncoming && window.RL.hasIncoming())) return;
      name = window.RL.incomingName() || 'shared.mq5';
      text = window.RL.incomingText() || '';
    } catch (e) { return; }
    if (!text.trim()) { toast('الملف المستلم فارغ'); return; }
    const file = { name, size: text.length, text: async () => text };
    const head = text.slice(0, 600);
    if (/\.(csv)$/i.test(name) || /<DATE>|<OPEN>/i.test(head) || /^\s*\d{4}[.\-/]\d\d[.\-/]\d\d[ ,\t]/.test(head)) {
      this.go('more');
      this.views.more.importData(file);
      return;
    }
    if (!/\.(mq5|mqh|pine|mq4)$/i.test(name)) file.name = suggestName(text, detectKind(text, name));
    this.go('lib');
    await this.views.lib.importFile(file);
  }

  setRunning(on) {
    const b = this.tabBtns.test;
    let badge = b.querySelector('.badge');
    if (on && !badge) { badge = h('span', { class: 'badge run' }); b.append(badge); }
    if (!on && badge) badge.remove();
    try { if (window.RL && window.RL.keepScreenOn) window.RL.keepScreenOn(!!on); } catch (e) { /* */ }
  }

  // ---------------------------------------------------------------- persistence
  saveState() {
    clearTimeout(this._st);
    this._st = setTimeout(() => kv.set('state', this.state), 300);
  }
  async createFile(name, source, kind, silent) {
    const f = { id: fileStore.newId(), name, source, kind, status: null };
    await fileStore.put(f);
    this.files.push(f);
    void silent;
    return f;
  }
  async saveFile(f) { await fileStore.put(f); }
  async deleteFile(id) { await fileStore.del(id); this.files = this.files.filter((f) => f.id !== id); }
  compile(f) {
    const r = compileFile(f, this.files);
    const st = r.ok ? 'ok' : 'err';
    if (f.status !== st) { f.status = st; this.saveFile(f); }
    return r;
  }
  openEditor(id) { this.editor.open(id); }
  async openEditorAt(id, line, col) { await this.editor.open(id); setTimeout(() => this.editor.ed && this.editor.ed.goto(line, col), 50); }
  testFile(id) { this.state.tester.fileId = id; this.saveState(); this.go('test'); }
  addIndicatorToChart(id) {
    const f = this.files.find((x) => x.id === id);
    if (!f) return;
    if (f.kind === 'ind') { const r = this.compile(f); if (!r.ok) { toast('المؤشر فيه أخطاء ترجمة'); this.openEditor(id); return; } }
    this.go('chart');
    this.views.chart.addIndicator({ src: f.kind === 'pine' ? 'pine' : 'mql', fileId: id, inputs: {} });
  }

  // ---------------------------------------------------------------- data
  async symbols() { if (!this._syms || Date.now() - this._symsT > 3000) { this._syms = await listSymbols(); this._symsT = Date.now(); } return this._syms; }
  specOf(sym) {
    const base = { ...DEFAULT_SPEC, name: sym };
    const syms = this._syms || [];
    const s = syms.find((x) => x.name === sym);
    if (s && s.digits) { base.digits = s.digits; base.point = Math.pow(10, -s.digits); }
    if (!/XAU|GOLD/i.test(sym)) { base.description = sym; base.base = sym.slice(0, 3); }
    return { ...base, ...(this.state.specs[sym] || {}) };
  }
  offsetFor(rec) { return rec.serverTime ? 0 : (this.state.settings.serverOffset || 0); }
  async getSeries(sym, onProgress) {
    if (this.seriesCache.has(sym)) return this.seriesCache.get(sym);
    await this.symbols();
    const rec = await loadSymbol(sym, onProgress);
    onProgress && onProgress('تجهيز الفريمات...');
    const base = makeBase(rec.bars, this.offsetFor(rec));
    const ss = new SeriesSet(base, base.n);
    this.seriesCache.set(sym, ss);
    return ss;
  }
  dropSeries(sym) { this.seriesCache.delete(sym); this._syms = null; if (this.views.chart.st.symbol === sym) this.views.chart.loaded = false; }
  dropAllSeries() { this.seriesCache.clear(); this.views.chart.loaded = false; }
  async dataset(sym) {
    await this.symbols();
    const rec = await loadSymbol(sym);
    const off = this.offsetFor(rec);
    return { key: sym + '|' + rec.bars.length + '|' + (rec.meta.imported || 'b') + '|' + off, bars: rec.bars, serverOffset: off };
  }
  testConfig(file, comp, range) {
    const st = this.state.tester;
    const A = this.state.account;
    const meta = comp.meta;
    const vals = (st.inputs || {})[file.id] || {};
    const inputs = {};
    for (const p of meta.inputs) inputs[p.name] = p.name in vals ? vals[p.name] : p.def;
    return {
      program: { code: comp.code, meta: comp.meta }, name: file.name, period: st.period, from: range.from, to: range.to,
      model: st.model, spread: st.spread, spreadMode: st.spreadMode, inputs,
      spec: this.specOf(st.symbol),
      account: { ...DEFAULT_ACCOUNT, deposit: st.deposit, currency: st.currency, leverage: st.leverage, commission: st.commission, stopOut: A.stopOut, marginCall: A.marginCall, hedgedMargin: (A.hedgedMarginPct || 0) / 100, hedging: A.hedging !== false, limitOrders: A.limitOrders || 0, logTrades: this.state.settings.logTrades !== false },
      everyCap: this.state.settings.everyCap || 60,
      indicators: indicatorLibrary(this.files),
      symbol: st.symbol,
    };
  }
  onTestDone(result, cfg) {
    const st = this.state.tester;
    const fmt = (t) => new Date(t * 1000).toISOString().slice(0, 10);
    const file = this.files.find((f) => f.name === cfg.name);
    this.lastResult = { result, ea: cfg.name, fileId: file ? file.id : null, symbol: cfg.symbol || st.symbol, period: cfg.period, from: fmt(cfg.from), to: fmt(cfg.to), model: cfg.model, currency: cfg.account.currency, inputs: cfg.inputs, ticks: result.ticks, at: Date.now() };
    // keep the stored copy small
    const slim = { ...this.lastResult, result: { ...result, journal: (result.journal || []).slice(-3000) } };
    kv.set('lastResult', slim);
    this.views.res.tab = 'sum';
    this.go('res');
    if (result.error) toast(result.initFailed ? 'فشلت تهيئة الروبوت (OnInit)' : 'توقف الاختبار بسبب خطأ في الروبوت');
    else toast('اكتمل الاختبار ✓');
  }
  showResultOnChart(t) {
    const R = this.lastResult;
    if (!R) return;
    const cv = this.views.chart;
    if (cv.st.symbol !== R.symbol || cv.st.tf !== R.period) { cv.st.symbol = R.symbol; cv.st.tf = R.period; cv.loaded = false; cv.renderTfBar(); }
    this.go('chart');
    const go = () => { cv.applyResult(); if (t) cv.goTo(t); else if (R.result.deals && R.result.deals.length > 1) cv.goTo(R.result.deals[1].time); };
    if (cv.loaded) go(); else setTimeout(function wait() { if (cv.loaded) go(); else setTimeout(wait, 100); }, 100);
  }
}

function merge(a, b) {
  for (const k of Object.keys(b)) {
    if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k])) merge(a[k], b[k]);
    else a[k] = b[k];
  }
  return a;
}

const app = new App();
window.robotLab = app;
app.boot().catch((e) => { console.error(e); const s = $('#splashStatus'); if (s) s.textContent = 'خطأ: ' + e.message; });
