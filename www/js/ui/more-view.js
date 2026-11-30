// More: data manager, symbol specification, account rules, settings, help
import { h, sheet, toast, confirmBox, pickFile, menu, readText } from './dom.js';
import { ic } from './icons.js';
import { importSymbol, removeSymbol } from '../core/data.js';

export class MoreView {
  constructor(app) {
    this.app = app;
    this.el = h('section', { class: 'view hidden', id: 'v-more' });
    this.body = h('div', { class: 'vbody' });
    this.el.append(h('header', { class: 'vhead' }, h('div', { style: { flex: 1 } }, h('h1', {}, 'المزيد'), h('div', { class: 'sub' }, 'البيانات والإعدادات والمساعدة'))), this.body);
  }
  async show() { await this.render(); }
  async render() {
    const a = this.app, b = this.body;
    b.innerHTML = '';
    const syms = await a.symbols();
    // ---- data
    const dcard = h('div', { class: 'card' }, h('h3', { html: ic('data') + 'البيانات التاريخية' }));
    for (const s of syms) {
      dcard.append(h('div', { class: 'lrow' },
        h('div', { class: 'ficon ' + (s.source === 'imported' ? 'inc' : 'ea'), html: ic('gold') }),
        h('div', { class: 't' }, h('b', {}, s.name + (s.source === 'imported' ? '  · MT5' : '')),
          h('span', {}, `${(s.count || 0).toLocaleString()} شمعة M1 · من `, h('bdi', { dir: 'ltr' }, String(s.from || '').slice(0, 10)), ' إلى ', h('bdi', { dir: 'ltr' }, String(s.to || '').slice(0, 10)), `${s.hasSpread ? ' · سبريد' : ''}${s.hasTickVol ? ' · فوليوم تيك' : ''}`)),
        s.source === 'imported' ? h('button', { class: 'ib sm', html: ic('trash'), onclick: async () => { if (await confirmBox('حذف بيانات ' + s.name + ' المستوردة؟', 'حذف', true)) { await removeSymbol(s.name); a.dropSeries(s.name); this.render(); } } }) : h('span', { class: 'badge-t b-ok' }, 'مدمج')));
    }
    dcard.append(h('div', { class: 'row wrap', style: { marginTop: '12px' } },
      h('button', { class: 'btn pri sm', onclick: () => this.importData() }, h('span', { html: ic('upload') }), 'استيراد بيانات MT5'),
      h('button', { class: 'btn sm', onclick: () => this.howToExport() }, h('span', { html: ic('info') }), 'كيف أصدّر من MT5؟')));
    b.append(dcard);
    // ---- symbol spec
    b.append(this.specCard());
    // ---- account rules
    b.append(this.accountCard());
    // ---- settings
    const S = a.state.settings;
    b.append(h('div', { class: 'card' }, h('h3', { html: ic('cog') + 'إعدادات' }),
      h('div', { class: 'field' }, h('label', {}, 'توقيت سيرفر الوسيط مقارنة بـ UTC (للبيانات المدمجة)'),
        h('select', { onchange: (e) => { S.serverOffset = +e.target.value; a.saveState(); a.dropAllSeries(); toast('سيُعاد بناء البيانات بالتوقيت الجديد'); } },
          [-5, -4, 0, 1, 2, 3].map((o) => h('option', { value: o * 60, selected: S.serverOffset === o * 60 }, (o >= 0 ? 'GMT+' : 'GMT') + o + (o === 0 ? ' (Exness)' : o === 2 ? ' (أغلب الوسطاء شتاءً)' : o === 3 ? ' (أغلب الوسطاء صيفاً)' : ''))))),
      h('div', { class: 'note', style: { marginTop: '8px' } }, 'سيرفر Exness يعمل على GMT+0 لذا تبقى القيمة 0. البيانات المستوردة من MT5 تُستخدم بتوقيت السيرفر كما هي.'),
      h('div', { class: 'row', style: { marginTop: '12px' } }, h('div', { style: { flex: 1 } }, h('b', {}, 'تسجيل كل عمليات التداول في السجل'), h('div', { class: 'note' }, 'إيقافه يسرّع الاختبارات الطويلة جداً')), h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: S.logTrades !== false, onchange: (e) => { S.logTrades = e.target.checked; a.saveState(); } }), h('span'))),
      h('div', { class: 'row', style: { marginTop: '12px' } }, h('div', { style: { flex: 1 } }, h('b', {}, 'عدد التيكات القصوى لكل دقيقة (Every tick)'), h('div', { class: 'note' }, 'أعلى = أدق وأبطأ')), h('input', { type: 'number', value: S.everyCap || 60, style: { width: '90px' }, onchange: (e) => { S.everyCap = Math.max(4, Math.min(250, +e.target.value | 0)); a.saveState(); } }))));
    // ---- help
    b.append(h('div', { class: 'card' }, h('h3', { html: ic('shield') + 'مدى المطابقة مع MT5' }), h('div', { class: 'note', html: FIDELITY })));
    b.append(h('div', { class: 'card' }, h('h3', { html: ic('info') + 'حول التطبيق' }), h('div', { class: 'note' }, `مختبر الروبوتات — مترجم MQL5 ومختبر استراتيجيات يعمل بالكامل على الهاتف بدون إنترنت. الإصدار ${(window.RL && window.RL.version && window.RL.version()) || window.RL_BUILD || 'dev'}`)));
  }

  specCard() {
    const a = this.app;
    const sym = a.state.tester.symbol || 'XAUUSD';
    const spec = a.specOf(sym);
    const card = h('div', { class: 'card' }, h('h3', { html: ic('gold') + 'مواصفات الرمز ' + `<span class="dim" style="font-weight:500">${sym}</span>` }));
    const fields = [
      ['digits', 'عدد الأرقام العشرية', 'int'], ['contract', 'حجم العقد (أونصة/لوت)', 'num'], ['volMin', 'أقل لوت', 'num'], ['volMax', 'أكبر لوت', 'num'], ['volStep', 'خطوة اللوت', 'num'],
      ['stopsLevel', 'مستوى الإيقاف (نقاط)', 'int'], ['freezeLevel', 'مستوى التجميد (نقاط)', 'int'], ['swapLong', 'سواب الشراء (نقاط/لوت)', 'num'], ['swapShort', 'سواب البيع (نقاط/لوت)', 'num'],
    ];
    const grid = h('div', { class: 'grid2' });
    for (const [k, l, t] of fields) {
      grid.append(h('div', { class: 'field' }, h('label', {}, l), h('input', { type: 'number', value: spec[k], step: t === 'int' ? 1 : 'any', onchange: (e) => {
        const ov = a.state.specs[sym] = a.state.specs[sym] || {};
        ov[k] = t === 'int' ? Math.trunc(+e.target.value) : +e.target.value;
        if (k === 'digits') ov.point = Math.pow(10, -ov.digits);
        a.saveState(); a.dropSeries(sym);
      } })));
    }
    card.append(grid,
      h('div', { class: 'note', style: { marginTop: '8px' } }, `النقطة (Point) = ${spec.point} · قيمة التيك للوت = ${(spec.contract * spec.point).toFixed(2)} ${a.state.tester.currency}. افتراضياً مثل ذهب Exness: رقمان عشريان، العقد 100 أونصة، أقل لوت 0.01.`),
      h('button', { class: 'btn sm ghost', style: { marginTop: '6px' }, onclick: () => { delete a.state.specs[sym]; a.saveState(); this.render(); } }, 'استعادة الافتراضي'));
    return card;
  }
  accountCard() {
    const a = this.app;
    const A = a.state.account;
    const n = (k, l, step = 'any') => h('div', { class: 'field' }, h('label', {}, l), h('input', { type: 'number', value: A[k], step, onchange: (e) => { A[k] = +e.target.value; a.saveState(); } }));
    return h('div', { class: 'card' }, h('h3', { html: ic('wallet') + 'قواعد الحساب' }),
      h('div', { class: 'grid2' }, n('stopOut', 'مستوى Stop Out %'), n('marginCall', 'مستوى Margin Call %'), n('hedgedMarginPct', 'هامش الصفقات المتحوطة %'), n('limitOrders', 'حد الأوامر المعلقة (0=بدون)', 1)),
      h('div', { class: 'field', style: { marginTop: '10px' } }, h('label', {}, 'نوع الحساب'),
        h('select', { onchange: (e) => { A.hedging = e.target.value === 'hedge'; a.saveState(); } }, h('option', { value: 'hedge', selected: A.hedging !== false }, 'Hedging (تحوط — مثل Exness)'), h('option', { value: 'net', selected: A.hedging === false }, 'Netting (صافي)'))),
      h('div', { class: 'note', style: { marginTop: '8px' } }, 'Exness: Stop Out عند 0% وهامش الصفقات المتحوطة بالكامل صفر. غيّرها إن كان وسيطك مختلفاً.'));
  }
  async importData(given) {
    const file = given || await pickFile('.csv,.txt,text/csv,text/plain,*/*');
    if (!file) return;
    const guess = (file.name.match(/^([A-Za-z0-9._#]+?)(?:_M1|_\d|\.csv|\.txt)/) || [])[1] || 'XAUUSD';
    const nameInp = h('input', { type: 'text', value: guess.toUpperCase() });
    const s = sheet({
      title: 'استيراد بيانات', body: h('div', { class: 'col' }, h('div', { class: 'note' }, `الملف: ${file.name} (${(file.size / 1048576).toFixed(1)} MB)`), h('div', { class: 'field' }, h('label', {}, 'اسم الرمز (استخدم نفس الاسم في الروبوت)'), nameInp),
        h('div', { class: 'callout gold' }, 'إذا استوردت باسم XAUUSD ستحل البيانات المستوردة محل البيانات المدمجة لهذا الرمز.')),
      footer: [h('button', { class: 'btn pri', style: { flex: 1 }, onclick: async () => {
        const name = nameInp.value.trim();
        if (!name) return;
        s.close();
        toast('جارِ قراءة الملف...', 60000);
        try {
          const text = await readText(file);
          const meta = await importSymbol(name, text);
          this.app.dropSeries(name);
          toast(`تم استيراد ${meta.count.toLocaleString()} شمعة ${meta.hasSpread ? 'مع السبريد' : ''} ✓`, 3500);
          this.render();
        } catch (e) { toast('فشل الاستيراد: ' + e.message, 5000); }
      } }, 'استيراد'), h('button', { class: 'btn', onclick: () => s.close() }, 'إلغاء')],
    });
  }
  howToExport() {
    sheet({ title: 'تصدير بيانات Exness من MT5', body: h('div', { class: 'note', html: HOWTO }) });
  }
}

const HOWTO = `<ol style="padding-inline-start:18px;line-height:2">
<li>في MT5 على اللابتوب افتح <b>View ← Symbols</b> (أو Ctrl+U).</li>
<li>اختر تبويب <b>Bars</b> ثم اختر الرمز (مثل XAUUSD أو XAUUSDc) والفريم <b>M1</b>.</li>
<li>حدد التاريخ من <b>2025.01.01</b> إلى اليوم واضغط <b>Request</b>.</li>
<li>اضغط <b>Export Bars</b> واحفظ ملف CSV.</li>
<li>انقل الملف إلى الهاتف (تيليجرام، واتساب، كابل...) ثم من هنا اضغط <b>استيراد بيانات MT5</b>.</li>
</ol>
الملف يحتوي على عمود <b>SPREAD</b> لكل دقيقة وعلى <b>TICKVOL</b>، فيستخدم المختبر سبريد وسيطك الحقيقي وعدد التيكات الحقيقي — وهذا ما يجعل النتيجة أقرب ما يمكن لنتيجة MT5 عندك.`;

const FIDELITY = `<b>ما يطابق MT5:</b> لغة MQL5 (كلاسات، هياكل، مصفوفات، مؤشرات، مكتبة Trade.mqh)، قواعد التنفيذ في حساب Hedging (الأوامر المعلقة، SL/TP، مستوى الإيقاف، الهامش و Stop Out)، أنماط المحاكاة <b>1 minute OHLC</b> و <b>Open prices only</b>، معادلات مؤشرات MT5 المدمجة، وتقرير الاختبار.<br><br>
<b>ما قد يختلف:</b> (1) البيانات المدمجة من Dukascopy وأسعارها تختلف عن Exness ببضع سنتات أحياناً — استورد بيانات MT5 للمطابقة. (2) نمط <b>Every tick</b> يولّد التيكات بخوارزمية قريبة من MT5 وليست مطابقة حرفياً، وMT5 «Every tick based on real ticks» يحتاج تيكات حقيقية. (3) دوال DLL والإنترنت (WebRequest) غير متاحة كما في مختبر MT5.<br><br>
<b>نصيحة:</b> بعد نجاح الروبوت هنا، أكّد النتيجة في MT5 على اللابتوب بنفس التواريخ ونمط 1 minute OHLC.`;
