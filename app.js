/* =========================================================
   3.3% 환급 10초 계산기 — app.js
   순수 브라우저 계산. 서버 전송·개인정보 수집 없음.
   기준(2026-12-31 확인, 2026년 귀속 · 2027년 5월 신고):
   · 소득세법 제55조 세율(1,400만 6% ~ 10억 초과 45%), 지방소득세 10%
   · 소득세법 제59조의4 표준세액공제 7만 원
   · 소득세법 제129조 원천징수 3%(+지방소득세 0.3% = 3.3%)
   · 소득세법 시행령 제143조·제208조 단순경비율 기준
     - 인적용역(940***): 직전 연도 3,600만 원 미만, 올해 7,500만 원 미만
     - 일반 서비스업: 직전 연도 2,400만 원 미만, 올해 7,500만 원 미만
   · 국세청고시 제2026-14호 2025년 귀속 경비율 고시(최신 공시)
   ========================================================= */
(function () {
  'use strict';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  var SITE_URL = 'https://ss08089787-netizen.github.io/freelance-tax-check-2027/';
  var STORE_KEY = 'freelance33-theme';

  var OVER_LIMIT = 40000000;          // 인적용역 초과율 구간 (수입 4,000만 원)
  var STD_DEDUCTION_PER_PERSON = 1500000;
  var STD_TAX_CREDIT = 70000;
  var PREPAID_RATE = 0.033;           // 2026년 귀속 인적용역 원천징수 3% + 지방소득세 0.3%

  /* 업종 프리셋 — 국세청고시 제2026-14호(2025년 귀속 경비율) 그대로 */
  var PRESETS = {
    it:          { name: '소프트웨어프리랜서', code: '940926', group: 'human',   base: 64.4, over: 50.2, std: 20.9 },
    design:      { name: '시각디자인', code: '749910', group: 'service', base: 78.8, over: null, std: 19.1 },
    writer:      { name: '작가', code: '940100', group: 'human',   base: 58.7, over: 42.2, std: 7.2 },
    instructor:  { name: '학원강사·과외', code: '940903', group: 'human',   base: 61.7, over: 46.4, std: 15.4 },
    afterschool: { name: '방과후강사', code: '940925', group: 'human',   base: 69.3, over: 57.0, std: 19.3 },
    delivery:    { name: '퀵서비스배달원', code: '940918', group: 'human',   base: 79.4, over: 71.2, std: 19.8 },
    helper:      { name: '행사도우미', code: '940916', group: 'human',   base: 69.8, over: 57.7, std: 15.5 },
    general:     { name: '기타 인적용역(프리랜서)', code: '940909', group: 'human',   base: 64.1, over: 49.7, std: 17.4 },
    creator:     { name: '1인미디어콘텐츠창작자', code: '940306', group: 'human',   base: 64.1, over: 49.7, std: 12.1 }
  };

  var GROUPS = {
    human:   { priorLimit: 36000000, bookLimit: 75000000, simpleCap: 75000000 },
    service: { priorLimit: 24000000, bookLimit: 75000000, simpleCap: 75000000 }
  };

  /* 2026년 귀속 종합소득세 세율 (소득세법 제55조, 시행 2027.1.1. 법률 제22151호) */
  var BRACKETS = [
    { upTo: 14000000,   rate: 0.06, sub: 0 },
    { upTo: 50000000,   rate: 0.15, sub: 1260000 },
    { upTo: 88000000,   rate: 0.24, sub: 5760000 },
    { upTo: 150000000,  rate: 0.35, sub: 15440000 },
    { upTo: 300000000,  rate: 0.38, sub: 19940000 },
    { upTo: 500000000,  rate: 0.40, sub: 25940000 },
    { upTo: 1000000000, rate: 0.42, sub: 35940000 },
    { upTo: Infinity,   rate: 0.45, sub: 65940000 }
  ];

  /* ---------- formatting ---------- */
  function fmt(n) { return Math.round(n).toLocaleString('ko-KR'); }
  function won(n) { return fmt(n) + '원'; }
  function fmtPct(v) { return String(v) + '%'; }

  /* ---------- amount inputs ---------- */
  function formatAmountInput(input) {
    var raw = input.value;
    var caret = input.selectionStart;
    if (caret === null || caret === undefined) caret = raw.length;
    var digitsBefore = raw.slice(0, caret).replace(/[^\d]/g, '').length;

    var digits = raw.replace(/[^\d]/g, '').replace(/^0+(?=\d)/, '').slice(0, 11);
    input.dataset.value = digits;
    var formatted = digits ? Number(digits).toLocaleString('ko-KR') : '';
    input.value = formatted;

    if (document.activeElement === input) {
      var seen = 0, pos = formatted.length;
      if (digitsBefore === 0) {
        pos = 0;
      } else {
        for (var i = 0; i < formatted.length; i++) {
          if (formatted.charCodeAt(i) >= 48 && formatted.charCodeAt(i) <= 57) seen++;
          if (seen >= digitsBefore) { pos = i + 1; break; }
        }
      }
      try { input.setSelectionRange(pos, pos); } catch (e) { /* noop */ }
    }
  }

  function setupAmount(input) {
    if (!input) return;
    input.dataset.value = '';
    input.addEventListener('input', function () { formatAmountInput(input); });
    input.addEventListener('blur', function () { formatAmountInput(input); });
    input.setAmount = function (n) {
      var v = Math.max(0, Math.round(Number(n) || 0));
      var digits = v ? String(v).slice(0, 11) : '';
      input.dataset.value = digits;
      input.value = digits ? v.toLocaleString('ko-KR') : '';
    };
    input.getAmount = function () { return Number(input.dataset.value || 0); };
  }

  /* ---------- theme ---------- */
  var themeToggle = $('#themeToggle');
  function updateThemeBtn() {
    if (!themeToggle) return;
    var dark = document.documentElement.dataset.theme === 'dark';
    themeToggle.setAttribute('aria-label', dark ? '라이트 모드로 바꾸기' : '다크 모드로 바꾸기');
    themeToggle.setAttribute('title', dark ? '라이트 모드로 바꾸기' : '다크 모드로 바꾸기');
  }
  function initTheme() {
    var saved = null;
    try { saved = localStorage.getItem(STORE_KEY); } catch (e) { saved = null; }
    var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    var theme = (saved === 'dark' || saved === 'light') ? saved : (prefersDark ? 'dark' : 'light');
    document.documentElement.dataset.theme = theme;
    updateThemeBtn();
    if (themeToggle) {
      themeToggle.addEventListener('click', function () {
        var next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
        document.documentElement.dataset.theme = next;
        try { localStorage.setItem(STORE_KEY, next); } catch (e) { /* noop */ }
        updateThemeBtn();
      });
    }
  }

  /* ---------- tabs ---------- */
  var tabCalc = $('#tab-calc');
  var tabCheck = $('#tab-check');
  var panelCalc = $('#panel-calc');
  var panelCheck = $('#panel-check');
  function selectTab(index) {
    var tabs = [tabCalc, tabCheck];
    var panels = [panelCalc, panelCheck];
    tabs.forEach(function (t, i) {
      if (!t) return;
      var on = i === index;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
      if (panels[i]) panels[i].hidden = !on;
    });
  }
  function initTabs() {
    var tabs = [tabCalc, tabCheck];
    tabs.forEach(function (t, i) {
      if (!t) return;
      t.addEventListener('click', function () { selectTab(i); });
      t.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          var next = (i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length;
          selectTab(next);
          tabs[next].focus();
        }
      });
    });
  }

  /* =========================================================
     TAB 1 — 3.3% 환급 계산
     ========================================================= */
  var els = {
    revenue: $('#revenue'),
    preset: $('#preset'),
    prior: $('#prior'),
    isNew: $('#isNew'),
    major: $('#major'),
    dependents: $('#dependents'),
    otherDeduction: $('#otherDeduction'),
    otherTaxCredit: $('#otherTaxCredit'),
    prepaid: $('#prepaid'),
    verdictBadge: $('#verdictBadge'),
    yearPill: $('#yearPill'),
    resultLabel: $('#resultLabel'),
    refundAmount: $('#refundAmount'),
    resultSub: $('#resultSub'),
    pillRow: $('#pillRow'),
    bRevenue: $('#bRevenue'),
    bExpenseLabel: $('#bExpenseLabel'),
    bExpense: $('#bExpense'),
    rMajor: $('#rMajor'),
    bMajor: $('#bMajor'),
    bIncome: $('#bIncome'),
    bDeductLabel: $('#bDeductLabel'),
    bDeduct: $('#bDeduct'),
    bTaxable: $('#bTaxable'),
    bGrossLabel: $('#bGrossLabel'),
    bGross: $('#bGross'),
    bCreditLabel: $('#bCreditLabel'),
    bCredit: $('#bCredit'),
    bDecided: $('#bDecided'),
    bLocal: $('#bLocal'),
    bTotal: $('#bTotal'),
    bPrepaidLabel: $('#bPrepaidLabel'),
    bPrepaid: $('#bPrepaid'),
    bFinalLabel: $('#bFinalLabel'),
    bFinal: $('#bFinal'),
    calcHint: $('#calcHint'),
    copyBtn: $('#copyBtn'),
    copyMsg: $('#copyMsg')
  };

  var lastCalc = null;

  function simpleExpense(revenue, p) {
    if (p.over === null || p.over === undefined) return revenue * p.base / 100;
    var upTo = Math.min(revenue, OVER_LIMIT);
    var over = Math.max(0, revenue - OVER_LIMIT);
    return upTo * p.base / 100 + over * p.over / 100;
  }

  function bracketOf(taxable) {
    for (var i = 0; i < BRACKETS.length; i++) {
      if (taxable <= BRACKETS[i].upTo) return BRACKETS[i];
    }
    return BRACKETS[BRACKETS.length - 1];
  }

  function calcIncomeTax(taxable) {
    if (taxable <= 0) return 0;
    var b = bracketOf(taxable);
    return Math.max(0, Math.round(taxable * b.rate - b.sub));
  }

  function computeAll(revenue, preset, o) {
    var g = GROUPS[preset.group] || GROUPS.human;
    var isNew = !!o.isNew;
    var prior = isNew ? 0 : Math.max(0, o.prior || 0);
    var bookObligated = !isNew && prior >= g.bookLimit;
    var simpleByPrior = isNew || prior < g.priorLimit;
    var simpleByThisYear = revenue < g.simpleCap;
    var simpleEligible = simpleByPrior && simpleByThisYear && !bookObligated;
    var forceSimple = !!o.forceSimple;

    var simpleExp = Math.round(simpleExpense(revenue, preset));
    var method, expense, majorUsed = 0, stdRate = 0, stdBase = 0, cap = 0, reason;
    if (simpleEligible || forceSimple) {
      method = 'simple';
      expense = simpleExp;
      reason = 'simple';
    } else {
      method = 'standard';
      majorUsed = Math.min(Math.max(0, o.major || 0), revenue);
      stdRate = preset.std / 100 * (bookObligated ? 0.5 : 1);
      var mult = bookObligated ? 3.4 : 2.8;
      stdBase = Math.max(0, revenue - majorUsed - revenue * stdRate);
      cap = (revenue - simpleExp) * mult;
      var incStd = Math.min(stdBase, cap);
      expense = Math.max(0, Math.round(revenue - incStd));
      if (bookObligated) reason = 'book';
      else if (!simpleByPrior) reason = 'prior';
      else reason = 'year';
    }

    var income = Math.max(0, revenue - expense);
    var dependents = Math.max(1, o.dependents || 1);
    var basicDeduction = STD_DEDUCTION_PER_PERSON * dependents;
    var otherDed = Math.max(0, Math.round(o.otherDeduction || 0));
    var deductionRaw = basicDeduction + otherDed;
    var deduction = Math.min(deductionRaw, income);
    var taxable = Math.max(0, income - deduction);
    var bracket = bracketOf(taxable);
    var gross = calcIncomeTax(taxable);

    var otherCredit = Math.max(0, Math.round(o.otherTaxCredit || 0));
    var creditRaw = otherCredit > 0 ? otherCredit : STD_TAX_CREDIT;
    var credit = Math.min(creditRaw, gross);
    var decided = Math.max(0, gross - credit);
    var localTax = Math.floor(decided * 0.1);
    var totalDecided = decided + localTax;

    var autoPrepaid = Math.round(revenue * PREPAID_RATE);
    var prepaidIsAuto = !(o.prepaid && o.prepaid > 0);
    var prepaidTotal = prepaidIsAuto ? autoPrepaid : Math.round(o.prepaid);
    var prepaidIncome = Math.round(prepaidTotal * 10 / 11);
    var prepaidLocal = prepaidTotal - prepaidIncome;

    var diff = prepaidTotal - totalDecided;

    return {
      revenue: revenue, preset: preset, group: g, isNew: isNew, prior: prior,
      dependents: dependents, major: majorUsed, otherDeduction: otherDed, otherTaxCredit: otherCredit,
      bookObligated: bookObligated, simpleByPrior: simpleByPrior, simpleByThisYear: simpleByThisYear,
      simpleEligible: simpleEligible, method: method, reason: reason,
      simpleExp: simpleExp, expense: expense, majorUsed: majorUsed, stdRate: stdRate,
      stdBase: stdBase, cap: cap, income: income,
      basicDeduction: basicDeduction, deductionRaw: deductionRaw, deduction: deduction,
      taxable: taxable, bracket: bracket, gross: gross, credit: credit, decided: decided,
      localTax: localTax, totalDecided: totalDecided, prepaidIsAuto: prepaidIsAuto,
      prepaidTotal: prepaidTotal, prepaidIncome: prepaidIncome, prepaidLocal: prepaidLocal,
      diff: diff
    };
  }

  function resetCalc() {
    if (!els.verdictBadge) return;
    els.verdictBadge.textContent = '입력 대기';
    els.verdictBadge.className = 'badge badge-idle';
    els.resultLabel.textContent = '예상 환급액';
    els.refundAmount.textContent = '—';
    els.refundAmount.className = 'result-amount is-idle';
    els.resultSub.textContent = '연간 수입을 입력하면 바로 계산돼요.';
    els.pillRow.hidden = true;
    els.pillRow.innerHTML = '';
    els.rMajor.hidden = true;
    ['bRevenue', 'bExpense', 'bMajor', 'bIncome', 'bDeduct', 'bTaxable', 'bGross', 'bCredit',
      'bDecided', 'bLocal', 'bTotal', 'bPrepaid', 'bFinal'].forEach(function (id) {
      if (els[id]) els[id].textContent = '—';
    });
    els.bExpenseLabel.textContent = '필요경비 (단순경비율)';
    els.bDeductLabel.textContent = '종합소득공제 (기본공제 150만 × 1명)';
    els.bGrossLabel.textContent = '산출세액';
    els.bCreditLabel.textContent = '세액공제 (표준세액공제 7만 원)';
    els.bPrepaidLabel.textContent = '기납부 3.3% (소득세 3% + 지방세 0.3%)';
    els.bFinalLabel.textContent = '예상 환급액';
    els.calcHint.hidden = true;
    lastCalc = null;
  }

  function setHint(tone, text) {
    if (!els.calcHint) return;
    if (!tone || !text) { els.calcHint.hidden = true; return; }
    els.calcHint.hidden = false;
    els.calcHint.className = 'hintbox ' + tone;
    els.calcHint.textContent = text;
  }

  function readCalcOpts() {
    return {
      isNew: els.isNew.checked,
      prior: els.prior.getAmount(),
      major: els.major.getAmount(),
      dependents: Number(els.dependents.value) || 1,
      otherDeduction: els.otherDeduction.getAmount(),
      otherTaxCredit: els.otherTaxCredit.getAmount(),
      prepaid: els.prepaid.getAmount()
    };
  }

  function altNote(alt) {
    if (!alt) return '';
    if (alt.diff > 0) return ' 만약 단순경비율을 쓸 수 있었다면 ' + won(alt.diff) + ' 환급이었어요.';
    if (alt.diff < 0) return ' 단순경비율이었다면 ' + won(-alt.diff) + ' 추가 납부였어요.';
    return ' 단순경비율이었다면 정산 차액은 0원이었어요.';
  }

  function recalcCalc() {
    if (!els.revenue) return;
    var revenue = els.revenue.getAmount();
    var preset = PRESETS[els.preset.value] || PRESETS.it;
    var opts = readCalcOpts();

    if (!revenue) { resetCalc(); return; }

    var c = computeAll(revenue, preset, opts);
    lastCalc = c;
    var diff = c.diff;
    var amt = Math.abs(diff);

    /* --- badge / amount / sub --- */
    els.refundAmount.className = 'result-amount';
    if (diff > 0) {
      els.verdictBadge.textContent = '환급 예상';
      els.verdictBadge.className = 'badge badge-good';
      els.resultLabel.textContent = '예상 환급액';
      els.refundAmount.textContent = won(amt);
      els.refundAmount.classList.add('is-refund');
      els.resultSub.innerHTML = '총 결정세액 ' + won(c.totalDecided) + ' vs 기납부 ' + won(c.prepaidTotal) + ' → 차액 <strong>' + won(amt) + ' 환급</strong> 예상';
    } else if (diff < 0) {
      els.verdictBadge.textContent = '추가 납부 예상';
      els.verdictBadge.className = 'badge badge-warn';
      els.resultLabel.textContent = '예상 추가 납부액';
      els.refundAmount.textContent = won(amt);
      els.refundAmount.classList.add('is-warn');
      els.resultSub.innerHTML = '총 결정세액 ' + won(c.totalDecided) + '이 기납부 ' + won(c.prepaidTotal) + '보다 <strong>' + won(amt) + ' 커요</strong>. 2027년 5월 31일까지 신고·납부하세요.';
    } else {
      els.verdictBadge.textContent = '정산 0원';
      els.verdictBadge.className = 'badge badge-normal';
      els.resultLabel.textContent = '정산 차액';
      els.refundAmount.textContent = '0원';
      els.resultSub.textContent = '총 결정세액과 기납부 3.3%가 같아요. 2027년 5월 신고만 하면 추가 납부·환급이 없어요.';
    }

    /* --- pills --- */
    var pills = [];
    if (c.method === 'simple') {
      pills.push({ text: '단순경비율 ' + fmtPct(preset.base) + (preset.over !== null ? ' / 초과 ' + fmtPct(preset.over) : ''), cls: '' });
    } else {
      pills.push({ text: '기준경비율 ' + fmtPct(preset.std) + (c.bookObligated ? ' ÷ 2' : ''), cls: 'is-warn' });
    }
    if (c.bookObligated) pills.push({ text: '복식부기 의무', cls: 'is-bad' });
    if (c.taxable > 0) pills.push({ text: '과세표준 ' + Math.round(c.bracket.rate * 100) + '% 구간', cls: '' });
    else pills.push({ text: '과세표준 0원', cls: 'is-good' });
    pills.push({ text: '지방소득세 포함', cls: '' });
    if (diff > 0) pills.push({ text: '환급', cls: 'is-good' });
    else if (diff < 0) pills.push({ text: '추가 납부', cls: 'is-warn' });
    els.pillRow.hidden = false;
    els.pillRow.innerHTML = pills.map(function (p) {
      return '<span class="pill ' + p.cls + '">' + p.text + '</span>';
    }).join('');

    /* --- breakdown --- */
    els.bRevenue.textContent = won(revenue);
    if (c.method === 'simple') {
      els.bExpenseLabel.textContent = '필요경비 (단순경비율 ' + fmtPct(preset.base) +
        (preset.over !== null && revenue > OVER_LIMIT ? ' · 초과 ' + fmtPct(preset.over) : '') + ')';
    } else {
      els.bExpenseLabel.textContent = '필요경비 (기준경비율 ' + fmtPct(preset.std) + (c.bookObligated ? '의 1/2' : '') +
        ' · 상한 ' + (c.bookObligated ? '3.4' : '2.8') + '배)';
    }
    els.bExpense.textContent = c.expense > 0 ? '−' + won(c.expense) : '0원';
    els.rMajor.hidden = !(c.method === 'standard' && c.majorUsed > 0);
    els.bMajor.textContent = c.majorUsed > 0 ? '−' + won(c.majorUsed) : '0원';
    els.bIncome.textContent = won(c.income);
    els.bDeductLabel.textContent = '종합소득공제 (기본공제 150만 × ' + c.dependents + '명' +
      (c.otherDeduction > 0 ? ' + 기타 ' + fmt(c.otherDeduction) : '') + ')';
    els.bDeduct.textContent = c.deduction > 0 ? '−' + won(c.deduction) : '0원';
    els.bTaxable.textContent = won(c.taxable);
    els.bGrossLabel.textContent = c.taxable > 0
      ? '산출세액 (' + Math.round(c.bracket.rate * 100) + '% 구간 − 누진공제 ' + fmt(c.bracket.sub) + ')'
      : '산출세액';
    els.bGross.textContent = won(c.gross);
    els.bCreditLabel.textContent = c.otherTaxCredit > 0 ? '세액공제 (기타 세액공제 입력값)' : '세액공제 (표준세액공제 7만 원)';
    els.bCredit.textContent = c.credit > 0 ? '−' + won(c.credit) : '0원';
    els.bDecided.textContent = won(c.decided);
    els.bLocal.textContent = won(c.localTax);
    els.bTotal.textContent = won(c.totalDecided);
    els.bPrepaidLabel.textContent = c.prepaidIsAuto ? '기납부 3.3% (소득세 3% + 지방세 0.3%)' : '기납부 세액 (입력값)';
    els.bPrepaid.textContent = '−' + won(c.prepaidTotal);
    els.bFinalLabel.textContent = diff > 0 ? '예상 환급액' : diff < 0 ? '예상 추가 납부액' : '정산 차액';
    els.bFinal.textContent = won(amt);

    /* --- hint --- */
    var alt = null;
    if (c.method === 'standard' && c.simpleByThisYear && !c.bookObligated) {
      var altOpts = readCalcOpts();
      altOpts.forceSimple = true;
      alt = computeAll(revenue, preset, altOpts);
    }
    var hintTone = null, hintText = null;
    if (c.method === 'standard') {
      if (c.reason === 'book') {
        hintTone = 'bad';
        hintText = '직전 연도 수입이 7,500만 원 이상이라 복식부기 의무자예요. 장부를 작성해야 하고, 장부 없이 추계하면 기준경비율의 1/2·3.4배 상한이 적용돼요(계산에 반영).' + altNote(alt);
      } else if (c.reason === 'prior') {
        var lim = preset.group === 'human' ? '3,600만 원' : '2,400만 원';
        hintTone = 'warn';
        hintText = '직전 연도(2025년) 수입이 ' + lim + ' 이상이라 단순경비율을 쓸 수 없어 기준경비율로 계산했어요. 주요경비 증빙을 넣으면 소득금액이 줄어요.' + altNote(alt);
      } else {
        hintTone = 'warn';
        hintText = '올해 수입이 7,500만 원 이상이라 단순경비율 대상이 아니에요. 기준경비율(또는 장부)로 신고해야 해요.';
      }
    } else if (!opts.isNew && opts.prior === 0) {
      hintTone = 'warn';
      hintText = '직전 연도(2025년) 수입을 비워 0원으로 보고 단순경비율로 계산했어요. 실제 2025년 수입이 기준(인적용역 3,600만 원) 이상이면 기준경비율로 바뀌어요.';
    } else if (c.taxable <= 0) {
      hintTone = 'good';
      hintText = '과세표준이 0원이에요. 낼 세금이 없어 미리 낸 3.3% 전액(' + won(c.prepaidTotal) + ')이 환급 대상이에요.';
    } else if (diff < 0) {
      hintTone = 'warn';
      hintText = '미리 낸 3.3%보다 결정세액이 커서 추가 납부 예상이에요. 주요경비 증빙·노란우산공제·국민연금 보험료 같은 소득공제를 챙기면 줄어들 수 있어요.';
    }
    setHint(hintTone, hintText);
  }

  /* ---------- copy result ---------- */
  function buildCopyText() {
    if (!lastCalc) return null;
    var c = lastCalc;
    var p = c.preset;
    var verdict = c.diff > 0 ? '환급 ' + won(c.diff) : (c.diff < 0 ? '추가 납부 ' + won(-c.diff) : '정산 차액 0원');
    var methodText = c.method === 'simple'
      ? '단순경비율 ' + fmtPct(p.base) + (p.over !== null ? ' (초과분 ' + fmtPct(p.over) + ')' : '')
      : '기준경비율 ' + fmtPct(p.std) + (c.bookObligated ? '의 1/2 (복식부기 의무자)' : '');
    var lines = [
      '[2026년 귀속 3.3% 환급 10초 계산기]',
      '· 연간 수입(3.3% 떼기 전): ' + won(c.revenue),
      '· 업종: ' + p.name + ' (' + p.code + ')',
      '· 경비율: ' + methodText,
      '· 필요경비: ' + won(c.expense) + (c.majorUsed > 0 ? ' (주요경비 증빙 ' + won(c.majorUsed) + ' 포함)' : ''),
      '· 소득금액: ' + won(c.income),
      '· 종합소득공제: ' + won(c.deduction),
      '· 과세표준: ' + won(c.taxable),
      '· 산출세액: ' + won(c.gross),
      '· 세액공제: ' + won(c.credit),
      '· 결정세액(소득세): ' + won(c.decided),
      '· 지방소득세: ' + won(c.localTax),
      '· 총 결정세액: ' + won(c.totalDecided),
      '· 기납부 3.3%: ' + won(c.prepaidTotal),
      '· 결과: ' + verdict,
      '· 참고용 추정 · 세무 자문 아님 · 2027년 5월 31일까지 신고',
      SITE_URL
    ];
    return lines.join('\n');
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }
  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.top = '-1000px'; ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }

  /* =========================================================
     TAB 2 — 수입 구간·경비 체크
     ========================================================= */
  var CHECK_META = {
    k1: { title: '3.3% 떼인 수입도 5월 종합소득세 신고 대상', text: '3.3%는 미리 낸 세금이에요. 2027년 5월 1일~31일 안에 신고해야 차액을 환급받을 수 있어요. 신고하지 않으면 환급금도 없어요.' },
    k2: { title: '단순경비율 대상 여부 확인', text: '직전 연도(2025년) 수입이 인적용역 3,600만 원(일반 서비스 2,400만 원) 미만인지, 신규는 올해 7,500만 원 미만인지 확인하세요.' },
    k3: { title: '노란우산공제 소득공제 누락', text: '사업소득금액 4,000만 원 이하면 연 500만 원, 4,000만~1억은 300만 원, 1억 초과는 200만 원까지 소득공제돼요.' },
    k4: { title: '국민연금 보험료 소득공제 누락', text: '지역가입자로 낸 국민연금 보험료는 전액 소득공제 대상이에요.' },
    k5: { title: '경비 증빙 부족', text: '사업용 카드·계좌로 결제하고 세금계산서·카드전표·현금영수증을 모아두세요. 개인 경비는 안 돼요.' },
    k6: { title: '주요경비 증빙 누락', text: '기준경비율 대상이면 매입비용·사업용 자산 임차료·종업원 급여(주요경비) 증빙만큼 소득금액이 직접 줄어요.' },
    k7: { title: '간편장부 미작성 가산세 위험', text: '간편장부 대상자인데 장부가 없으면 산출세액의 20% 가산세가 붙을 수 있어요(직전 연도 수입 4,800만 원 미만 소규모사업자 등 예외).' },
    k8: { title: '부양가족 기본공제 누락', text: '부양가족 1인당 150만 원. 연 소득금액 100만 원 이하(근로소득만 있으면 총급여 500만 원 이하)와 나이 요건을 확인하세요.' },
    k9: { title: '다른 소득 합산 여부', text: '근로소득·기타소득 등이 있으면 합산 과세로 세율 구간이 올라가 추가 납부가 생길 수 있어요.' }
  };
  var CHECK_KEYS = ['k1', 'k2', 'k3', 'k4', 'k5', 'k6', 'k7', 'k8', 'k9'];

  var chk = {
    group: $('#chkGroup'),
    revenue: $('#chkRevenue'),
    prior: $('#chkPrior'),
    isNew: $('#isNew2'),
    badge: $('#checkBadge'),
    scoreRing: $('#scoreRing'),
    scoreNum: $('#scoreNum'),
    title: $('#checkTitle'),
    sub: $('#checkSub'),
    comp: $('#checkComp'),
    banner: $('#checkBanner'),
    diag: $('#checkDiag'),
    cRevenue: $('#cRevenue'),
    cPrior: $('#cPrior'),
    cMethod: $('#cMethod'),
    cBook: $('#cBook'),
    cLimit: $('#cLimit'),
    sendToCalc: $('#sendToCalc'),
    riskList: $('#riskList'),
    riskCount: $('#riskCount')
  };

  var lastCheck = null;

  function renderRiskList(items, goodItems) {
    var html = '';
    items.forEach(function (it, i) {
      html += '<li class="risk-item risk-' + it.level + '"><span class="risk-no" aria-hidden="true">' + (i + 1) + '</span><div><strong>' + it.title + '</strong><p>' + it.text + '</p></div></li>';
    });
    if (!items.length) {
      if (goodItems && goodItems.length) {
        goodItems.forEach(function (it) {
          html += '<li class="risk-item risk-good"><span class="risk-no" aria-hidden="true">✓</span><div><strong>' + it.title + '</strong><p>' + it.text + '</p></div></li>';
        });
      } else {
        html += '<li class="risk-empty">수입을 넣거나 체크리스트를 확인하면 항목이 여기에 표시돼요.</li>';
      }
    }
    chk.riskList.innerHTML = html;
  }

  function resetCheck() {
    if (!chk.badge) return;
    chk.badge.textContent = '입력 대기';
    chk.badge.className = 'badge badge-idle';
    chk.scoreRing.style.setProperty('--p', 0);
    chk.scoreRing.className = 'score-ring';
    chk.scoreNum.textContent = '—';
    chk.title.textContent = '수입을 넣으면 구간 판정이 시작돼요';
    chk.sub.textContent = '올해·직전 연도 수입과 업종군으로 단순경비율·기장의무를 판정해요.';
    chk.comp.textContent = '';
    chk.banner.hidden = true;
    chk.diag.hidden = true;
    chk.sendToCalc.hidden = true;
    chk.riskCount.textContent = '';
    chk.riskList.innerHTML = '<li class="risk-empty">수입을 넣거나 체크리스트를 확인하면 항목이 여기에 표시돼요.</li>';
    lastCheck = null;
  }

  function recalcCheck() {
    if (!chk.revenue) return;
    var R = chk.revenue.getAmount();
    var prior = chk.prior.getAmount();
    var isNew = chk.isNew.checked;
    var g = GROUPS[chk.group.value] || GROUPS.human;
    var checked = $$('input[name="ck"]:checked').map(function (i) { return i.value; });
    var checkedCount = checked.length;
    var any = R > 0 || prior > 0 || checkedCount > 0 || isNew;

    if (!any) { resetCheck(); return; }

    var verdict = null, reason = null;
    if (R > 0) {
      var book = !isNew && prior >= g.bookLimit;
      var byPrior = isNew || prior < g.priorLimit;
      var byYear = R < g.simpleCap;
      if (book) { verdict = 'book'; reason = 'book'; }
      else if (byPrior && byYear) { verdict = 'simple'; reason = 'simple'; }
      else { verdict = 'standard'; reason = byPrior ? 'year' : 'prior'; }
    }

    var bookLabel = isNew ? '간편장부 대상자 (신규)' : (prior >= g.bookLimit ? '복식부기 의무자' : '간편장부 대상자');

    /* --- badge --- */
    if (verdict === 'simple') {
      chk.badge.textContent = '단순경비율 대상';
      chk.badge.className = 'badge badge-good';
      chk.title.textContent = '단순경비율로 신고할 수 있어요';
    } else if (verdict === 'standard') {
      chk.badge.textContent = '기준경비율 대상';
      chk.badge.className = 'badge badge-warn';
      chk.title.textContent = reason === 'year'
        ? '기준경비율 대상 — 올해 수입 7,500만 원 이상'
        : '기준경비율 대상 — 증빙이 관건이에요';
    } else if (verdict === 'book') {
      chk.badge.textContent = '복식부기 의무자';
      chk.badge.className = 'badge badge-bad';
      chk.title.textContent = '복식부기 의무자 — 장부가 필요해요';
    } else {
      chk.badge.textContent = '체크리스트';
      chk.badge.className = 'badge badge-normal';
      chk.title.textContent = '올해 수입을 넣으면 구간을 판정해요';
    }

    /* --- score ring (절세 준비도) --- */
    var pct = Math.round(checkedCount / CHECK_KEYS.length * 100);
    chk.scoreRing.style.setProperty('--p', pct);
    chk.scoreRing.className = 'score-ring' + (pct >= 70 ? ' good' : (pct >= 40 ? ' mid' : ' bad'));
    chk.scoreNum.textContent = String(pct);
    chk.comp.textContent = '체크리스트 ' + checkedCount + '/' + CHECK_KEYS.length + ' 완료';

    if (R > 0) {
      chk.sub.textContent = (isNew ? '신규 사업자' : '2025년 수입 ' + won(prior)) + ' → 2026년 수입 ' + won(R) + ' · 기장의무: ' + bookLabel;
    } else {
      chk.sub.textContent = '체크리스트를 준비 중이에요 — 올해 수입을 넣으면 경비율 방식을 판정해요.';
    }

    /* --- banner --- */
    if (verdict) {
      chk.banner.hidden = false;
      if (verdict === 'simple') {
        chk.banner.className = 'verdict-banner good';
        chk.banner.innerHTML = '<strong>단순경비율 대상</strong>이에요. 장부 없이 수입 × 경비율로 신고할 수 있어요. 탭 1에서 업종을 골라 환급액을 확인하세요.';
      } else if (verdict === 'standard') {
        chk.banner.className = 'verdict-banner warn';
        if (reason === 'year') {
          chk.banner.innerHTML = '<strong>기준경비율 대상</strong>이에요. 올해 수입이 7,500만 원 이상이라 단순경비율을 쓸 수 없어요. 매입·임차료·인건비 증빙을 챙기거나 장부를 작성하세요.';
        } else {
          var limText = g.priorLimit === 36000000 ? '3,600만 원' : '2,400만 원';
          chk.banner.innerHTML = '<strong>기준경비율 대상</strong>이에요. 직전 연도(2025년) 수입이 ' + limText + ' 이상이라 단순경비율을 쓸 수 없어요. 매입·임차료·인건비 증빙을 챙기세요.';
        }
      } else {
        chk.banner.className = 'verdict-banner bad';
        chk.banner.innerHTML = '<strong>복식부기 의무자</strong>예요. 직전 연도 수입이 7,500만 원 이상이라 장부 작성이 필요하고, 장부 없이 추계하면 기준경비율의 1/2만 인정돼요.';
      }
    } else {
      chk.banner.hidden = true;
    }

    /* --- diag --- */
    if (verdict) {
      chk.diag.hidden = false;
      chk.cRevenue.textContent = won(R);
      chk.cPrior.textContent = isNew ? '신규 사업자' : (prior > 0 ? won(prior) : '입력 없음(0원)');
      chk.cMethod.textContent = verdict === 'simple' ? '단순경비율 가능' : '기준경비율 (또는 장부)';
      chk.cBook.textContent = bookLabel;
      chk.cLimit.textContent = g.priorLimit === 36000000
        ? '직전 3,600만 원 미만 · 올해 7,500만 원 미만'
        : '직전 2,400만 원 미만 · 올해 7,500만 원 미만';
      chk.sendToCalc.hidden = false;
    } else {
      chk.diag.hidden = true;
      chk.sendToCalc.hidden = true;
    }

    /* --- risk list --- */
    var items = [], goodItems = [];
    if (verdict === 'standard') {
      items.push({ level: 'warn', title: '단순경비율 대상이 아니에요', text: '기준경비율(또는 장부)로 신고해야 해요. 주요경비 증빙을 챙기세요.' });
    } else if (verdict === 'book') {
      items.push({ level: 'bad', title: '복식부기 의무자 — 장부 필요', text: '직전 연도 수입이 7,500만 원 이상이에요. 장부 작성이 필요하고, 장부 없이 추계하면 기준경비율의 1/2만 인정돼요.' });
    } else if (verdict === 'simple') {
      goodItems.push({ level: 'good', title: '단순경비율 대상', text: '장부 없이 수입 × 경비율로 신고할 수 있어요. 탭 1에서 업종을 골라 환급액을 확인하세요.' });
    }
    CHECK_KEYS.forEach(function (k) {
      if (checked.indexOf(k) !== -1) {
        goodItems.push({ level: 'good', title: CHECK_META[k].title + ' ✓', text: CHECK_META[k].text });
      } else {
        items.push({ level: 'warn', title: CHECK_META[k].title, text: CHECK_META[k].text });
      }
    });

    renderRiskList(items, goodItems);
    chk.riskCount.textContent = items.length ? '남은 항목 ' + items.length + '개' : (goodItems.length ? '모두 완료' : '');

    lastCheck = { revenue: R, prior: prior, isNew: isNew, verdict: verdict, checkedCount: checkedCount };
  }

  /* =========================================================
     INIT
     ========================================================= */
  function applyQuery() {
    if (!window.URLSearchParams) return;
    var q = new URLSearchParams(window.location.search);
    if (q.get('tab') === 'check') selectTab(1);

    if (q.get('rev') !== null) els.revenue.setAmount(q.get('rev'));
    if (q.get('preset') && PRESETS[q.get('preset')]) els.preset.value = q.get('preset');
    if (q.get('prior') !== null) els.prior.setAmount(q.get('prior'));
    if (q.get('new') === '1') { els.isNew.checked = true; els.prior.disabled = true; }
    if (q.get('dep')) els.dependents.value = String(Math.max(1, Math.min(6, Number(q.get('dep')) || 1)));
    if (q.get('major') !== null) els.major.setAmount(q.get('major'));
    if (q.get('otherded') !== null) els.otherDeduction.setAmount(q.get('otherded'));
    if (q.get('othercredit') !== null) els.otherTaxCredit.setAmount(q.get('othercredit'));
    if (q.get('prepaid') !== null) els.prepaid.setAmount(q.get('prepaid'));

    if (q.get('crev') !== null) chk.revenue.setAmount(q.get('crev'));
    if (q.get('cprior') !== null) chk.prior.setAmount(q.get('cprior'));
    if (q.get('cgroup') && GROUPS[q.get('cgroup')]) chk.group.value = q.get('cgroup');
    if (q.get('cnew') === '1') { chk.isNew.checked = true; chk.prior.disabled = true; }
    if (q.get('ck')) {
      q.get('ck').split(',').forEach(function (k) {
        var box = document.querySelector('input[name="ck"][value="' + k.trim() + '"]');
        if (box) box.checked = true;
      });
    }

    recalcCalc();
    recalcCheck();
  }

  function init() {
    initTheme();
    initTabs();

    setupAmount(els.revenue);
    setupAmount(els.prior);
    setupAmount(els.major);
    setupAmount(els.otherDeduction);
    setupAmount(els.otherTaxCredit);
    setupAmount(els.prepaid);
    setupAmount(chk.revenue);
    setupAmount(chk.prior);

    // chips
    $$('.chip').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var target = $('#' + btn.dataset.target);
        if (!target || !target.setAmount) return;
        target.setAmount(Number(btn.dataset.value));
        if (btn.dataset.target === 'revenue') recalcCalc();
        if (btn.dataset.target === 'chkRevenue') recalcCheck();
      });
    });

    // tab1 listeners
    ['revenue', 'prior', 'major', 'otherDeduction', 'otherTaxCredit', 'prepaid'].forEach(function (key) {
      els[key].addEventListener('input', recalcCalc);
    });
    els.preset.addEventListener('change', recalcCalc);
    els.dependents.addEventListener('change', recalcCalc);
    els.isNew.addEventListener('change', function () {
      els.prior.disabled = els.isNew.checked;
      recalcCalc();
    });

    // tab2 listeners
    ['revenue', 'prior'].forEach(function (key) {
      chk[key].addEventListener('input', recalcCheck);
    });
    chk.group.addEventListener('change', recalcCheck);
    chk.isNew.addEventListener('change', function () {
      chk.prior.disabled = chk.isNew.checked;
      recalcCheck();
    });
    $$('input[name="ck"]').forEach(function (c) { c.addEventListener('change', recalcCheck); });

    // copy
    if (els.copyBtn) {
      els.copyBtn.addEventListener('click', function () {
        var text = buildCopyText();
        if (!text) {
          els.copyMsg.style.color = 'var(--muted)';
          els.copyMsg.textContent = '먼저 연간 수입을 입력해 주세요.';
          return;
        }
        copyText(text).then(function (ok) {
          if (ok) {
            els.copyMsg.style.color = 'var(--good)';
            els.copyMsg.textContent = '복사됐어요. 카카오톡·메모장에 붙여넣기 하세요.';
            var prev = els.copyBtn.textContent;
            els.copyBtn.textContent = '복사됨 ✓';
            setTimeout(function () { els.copyBtn.textContent = prev; }, 1800);
          } else {
            els.copyMsg.style.color = 'var(--bad)';
            els.copyMsg.textContent = '복사가 안 됐어요. 결과를 길게 눌러 직접 복사해 주세요.';
          }
        });
      });
    }

    // send to calc
    if (chk.sendToCalc) {
      chk.sendToCalc.addEventListener('click', function () {
        if (!lastCheck || !(lastCheck.revenue > 0)) return;
        els.revenue.setAmount(lastCheck.revenue);
        els.isNew.checked = lastCheck.isNew;
        els.prior.disabled = lastCheck.isNew;
        if (!lastCheck.isNew) els.prior.setAmount(lastCheck.prior);
        selectTab(0);
        recalcCalc();
        var tabEl = $('#tab-calc');
        if (tabEl && tabEl.scrollIntoView) tabEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }

    resetCalc();
    resetCheck();
    applyQuery();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
