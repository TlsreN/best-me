/* 最好的我 — 界面 v3：按顿记营养，按总运动量记训练 */
(function () {
  'use strict';

  var S = window.Store;
  var state = S.load();
  var view = 'today';
  var cursor = S.todayKey();
  var range = 'day';
  var burnView = 'total';   /* total | lift | cardio */
  var calMonth = S.parseKey(cursor);
  var selDate = cursor;
  var editingMeal = 'breakfast';
  var app = document.getElementById('app');
  var modal = document.getElementById('modal-root');

  /* ---- 禁止缩放：viewport 之外再拦一道（iOS 会忽略 user-scalable=no） ---- */
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(function (name) {
    document.addEventListener(name, function (e) { e.preventDefault(); }, { passive: false });
  });
  document.addEventListener('touchmove', function (e) {
    if (e.touches && e.touches.length > 1) e.preventDefault();   /* 双指捏合 */
  }, { passive: false });

  var ICON = {
    coffee: '<path d="M5 8h11v6a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5V8z"/><path d="M16 9h2a2.5 2.5 0 0 1 0 5h-2"/><path d="M8 5V3M11 5V3"/>',
    bolt:   '<path d="M13 2 6 13h5l-1 9 7-11h-5l1-9z"/>',
    bowl:   '<path d="M3 11h18a9 9 0 0 1-18 0z"/><path d="M8 7c0-1.6 1.2-2.6 2.6-2.6"/>',
    moon:   '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>',
    cookie: '<circle cx="12" cy="12" r="7.2"/><circle cx="9.6" cy="10" r="1"/><circle cx="13.4" cy="9.4" r="1"/><circle cx="12" cy="13.8" r="1"/>',
    dumb:   '<path d="M7 8v8M17 8v8M4 10.5v3M20 10.5v3M7 12h10"/>'
  };

  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function f1(n) { var v = Math.round((Number(n) || 0) * 10) / 10; return v % 1 === 0 ? String(v) : v.toFixed(1); }
  function n0(n) { return String(Math.round(Number(n) || 0)); }
  function q(sel) { return document.querySelector(sel); }
  function num(v) { if (v === null || v === undefined || String(v).trim() === '') return null; var n = Number(v); return isNaN(n) ? null : n; }

  function dayOf(key, create) {
    if (!state.days[key] && create) state.days[key] = S.newDay();
    return state.days[key] || S.newDay();
  }
  function persist() { S.save(state); render(); }

  /* ---------------- 折线 ---------------- */
  function plot(vals, color, opts) {
    opts = opts || {};
    var w = 300, h = opts.h || 56, pad = 6;
    var raw = opts.raw || [];
    var all = [];
    vals.concat(raw).forEach(function (v) { if (v !== null && v !== undefined) all.push(v); });
    if (!all.length) return '<div class="empty-mini">还没有数据</div>';
    var min = Math.min.apply(null, all), max = Math.max.apply(null, all);
    if (max - min < 1) { var m = (max + min) / 2; min = m - 1; max = m + 1; }
    var span = max - min;
    function X(i) { return pad + (w - 2 * pad) * (vals.length <= 1 ? 0.5 : i / (vals.length - 1)); }
    function Y(v) { return h - pad - (h - 2 * pad) * (v - min) / span; }

    var d = '', started = false, dots = '';
    vals.forEach(function (v, i) {
      if (v === null || v === undefined) { started = false; return; }
      d += (started ? ' L' : ' M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1);
      started = true;
    });
    raw.forEach(function (v, i) {
      if (v === null || v === undefined) return;
      dots += '<circle cx="' + X(i).toFixed(1) + '" cy="' + Y(v).toFixed(1) + '" r="2" fill="' + color + '" opacity=".3"/>';
    });
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none">' +
      '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
      dots + '</svg>';
  }

  function deltaLabel(vals) {
    var nums = vals.filter(function (v) { return v !== null && v !== undefined; });
    if (nums.length < 2) return '';
    var d = Math.round((nums[nums.length - 1] - nums[0]) * 10) / 10;
    if (!d) return '';
    return (d > 0 ? '+' : '') + f1(d);
  }

  /* ---------------- 今天 ---------------- */
  function viewToday() {
    var day = state.days[cursor] || S.newDay();
    var t = S.dayTotals(day);
    var tg = S.targets(state.plan, day);
    var m = tg.macros;
    var isToday = cursor === S.todayKey();
    var tr = S.trend(state, range, cursor);

    var isDay = range === 'day';
    var weights = tr.map(function (p) { return isDay ? p.ma : p.weight; });
    var raws = isDay ? tr.map(function (p) { return p.weight; }) : [];
    var burns = tr.map(function (p) {
      return burnView === 'lift' ? p.lift : burnView === 'cardio' ? p.cardio : p.burn;
    });
    var burnName = { total: '训练消耗', lift: '力量消耗', cardio: '有氧消耗' }[burnView];

    var lastW = null, lastB = null;
    for (var i = tr.length - 1; i >= 0; i--) {
      if (lastW === null && weights[i] !== null) lastW = weights[i];
      if (lastB === null && burns[i] !== null) lastB = burns[i];
    }
    var rangeLabel = { day: '近 30 天', week: '近 12 周', month: '近 12 月' }[range];

    /* 快捷入口上色：这一餐记过没有 */
    var filledMeals = {};
    S.MEALS.forEach(function (m) {
      filledMeals[m.id] = S.hasMealData(day.meals && day.meals[m.id]);
    });

    return '<div class="page today">' +
      '<div class="head">' +
        '<h1 class="m-date"><button class="date-btn" data-act="cal-open" title="选择日期">' +
          S.dayLabel(cursor) + '<em class="' + (isToday ? 'on' : 'off') + '">' + (isToday ? '· 今天' : '· 非今天') + '</em>' +
        '</button></h1>' +
        '<div class="right">' +
          '<button class="refresh" data-act="reload" title="刷新">↻</button>' +
          '<button class="pill ' + (day.train ? 'on' : 'rest') + '" data-act="toggle-train">' + (day.train ? '力训日' : '休息日') + '</button>' +
        '</div>' +
      '</div>' +

      '<section class="card energy">' +
        '<div class="energy-top">' +
          '<div class="num">' + n0(t.kcal) + '<i>/</i><span class="unit">目标 ' + n0(tg.kcal) + ' 大卡</span></div>' +
          '<button class="chip tap" data-act="toggle-dir">' + (state.plan.direction === 'bulk' ? '增肌 ⇄' : '减脂 ⇄') + '</button>' +
        '</div>' +
        '<div class="rings">' +
          ring('蛋白 (g)', t.protein, m.protein, 'var(--orange)') +
          ring('碳水 (g)', t.carbs, m.carbs, 'var(--blue)') +
          ring('脂肪 (g)', t.fat, m.fat, 'var(--red)') +
          ring('饮水 (ml)', t.water, tg.water, 'var(--teal)', 'data-act="water"') +
        '</div>' +
        '<div class="quick-sep"></div>' +
        '<div class="quick">' +
          quick('breakfast', ICON.coffee, '早饭', filledMeals.breakfast) +
          quick('pre', ICON.bolt, '练前', filledMeals.pre) +
          quick('lunch', ICON.bowl, '午饭', filledMeals.lunch) +
          quick('dinner', ICON.moon, '晚饭', filledMeals.dinner) +
          quick('snack', ICON.cookie, '加餐', filledMeals.snack) +
          '<button class="q" data-act="workout"><span class="qi"><svg viewBox="0 0 24 24">' + ICON.dumb + '</svg></span><em>训练</em></button>' +
        '</div>' +
      '</section>' +

      '<section class="card trend">' +
        '<div class="card-t"><b>趋势</b>' +
          '<div class="seg">' +
            '<button class="' + (range === 'day' ? 'on' : '') + '" data-act="range" data-range="day">日</button>' +
            '<button class="' + (range === 'week' ? 'on' : '') + '" data-act="range" data-range="week">周</button>' +
            '<button class="' + (range === 'month' ? 'on' : '') + '" data-act="range" data-range="month">月</button>' +
          '</div>' +
        '</div>' +
        '<div class="chart-row">' +
          '<div class="cr-top"><span class="n">体重 · ' + rangeLabel + '</span>' +
            '<span class="v">' + (lastW === null ? '--' : f1(lastW)) + '<small>kg</small>' +
            '<span class="d">' + deltaLabel(weights) + '</span></span></div>' +
          '<div class="plot">' + plot(weights, '#0F766E', { raw: raws }) + '</div>' +
        '</div>' +
        '<div class="chart-row">' +
          '<div class="cr-top"><span class="n">' + burnName + ' · ' + rangeLabel + '</span>' +
            '<div class="seg seg-xs">' +
              '<button class="' + (burnView === 'total' ? 'on' : '') + '" data-act="burn-view" data-bv="total">合计</button>' +
              '<button class="' + (burnView === 'lift' ? 'on' : '') + '" data-act="burn-view" data-bv="lift">力量</button>' +
              '<button class="' + (burnView === 'cardio' ? 'on' : '') + '" data-act="burn-view" data-bv="cardio">有氧</button>' +
            '</div>' +
            '<span class="v">' + (lastB === null ? '--' : n0(lastB)) + '<small>kcal</small>' +
            '<span class="d">' + deltaLabel(burns) + '</span></span></div>' +
          '<div class="plot">' + plot(burns, burnView === 'lift' ? '#7C5CD6' : burnView === 'cardio' ? '#5B8DEF' : '#C2861F') + '</div>' +
        '</div>' +
      '</section>' +
    '</div>';
  }

  /* ---- 首页月历：直接选历史日期 ---- */
  var pickMonth = null;

  function openHomeCalendar() {
    pickMonth = S.parseKey(cursor);
    renderHomeCalendar();
  }

  function renderHomeCalendar() {
    var y = pickMonth.getFullYear(), mo = pickMonth.getMonth();
    var first = new Date(y, mo, 1);
    var startDow = (first.getDay() + 6) % 7;
    var dim = new Date(y, mo + 1, 0).getDate();
    var todayK = S.todayKey();
    var cells = '';
    for (var i = 0; i < startDow; i++) cells += '<div class="d out"></div>';
    for (var d = 1; d <= dim; d++) {
      var key = y + '-' + (mo + 1 < 10 ? '0' : '') + (mo + 1) + '-' + (d < 10 ? '0' : '') + d;
      var future = key > todayK;
      var st = future ? 'out' : S.statusOf(state, key);
      cells += '<button class="d ' + st + (key === todayK ? ' today' : '') + (key === cursor ? ' sel' : '') + '"' +
        (future ? ' disabled' : ' data-act="pick-day" data-date="' + key + '"') + '>' +
        '<span>' + d + '</span>' + (future ? '' : '<i class="dot"></i>') + '</button>';
    }
    openSheet('选择日期', '<div class="fields">' +
      '<div class="cal-head">' +
        '<button class="circle" data-act="pick-prev">‹</button>' +
        '<b>' + y + ' 年 ' + (mo + 1) + ' 月</b>' +
        '<button class="circle" data-act="pick-next">›</button>' +
      '</div>' +
      '<div class="cal">' +
        '<div class="dw">一</div><div class="dw">二</div><div class="dw">三</div><div class="dw">四</div><div class="dw">五</div><div class="dw">六</div><div class="dw">日</div>' +
        cells +
      '</div>' +
      (cursor !== todayK ? '<button class="ghost" data-act="pick-today">回到今天</button>' : '') +
      '<div class="hint">点某天，首页整页切到那天（四环、趋势、快捷输入都记那天）。未来日期不可选。</div>' +
    '</div>');
  }

  function quick(meal, icon, label, filled) {
    return '<button class="q' + (filled ? ' filled' : '') + '" data-act="meal" data-meal="' + meal + '"' +
      (filled ? ' title="已记录"' : '') + '>' +
      '<span class="qi"><svg viewBox="0 0 24 24">' + icon + '</svg></span><em>' + label + '</em></button>';
  }

  /* 从正上方起、顺时针画到比例处；0 与 100% 都在上方 */
  function arcD(pct) {
    var p = Math.max(0, Math.min(1, pct));
    if (p <= 0) return '';
    if (p >= 1) return 'M50 8 A42 42 0 1 1 50 92 A42 42 0 1 1 50 8';
    var end = S.ringDot(p);
    return 'M50 8 A42 42 0 ' + (p > 0.5 ? 1 : 0) + ' 1 ' + end.x + ' ' + end.y;
  }

  function ring(label, value, goal, color, extra) {
    var pct = goal > 0 ? Math.min(value / goal, 1) : 0;
    var d = arcD(pct);
    var m90 = S.ringDot(0.9), m100 = S.ringDot(1);
    var withGoal = label.indexOf('饮水') < 0;
    return '<div class="ring-item' + (value > goal ? ' over' : '') + '" ' + (extra || '') + '>' +
      '<div class="ring"><svg viewBox="0 0 100 100" aria-hidden="true">' +
        '<circle class="track" cx="50" cy="50" r="42" stroke="' + color + '"/>' +
        (d ? '<path class="arc" d="' + d + '" stroke="' + color + '"/>' : '') +
        (withGoal ? '<circle class="mark mark90" cx="' + m90.x + '" cy="' + m90.y + '" r="3.4" stroke="' + color + '"><title>90% 达标下限</title></circle>' : '') +
        '<circle class="mark mark100" cx="' + m100.x + '" cy="' + m100.y + '" r="3.8" fill="' + color + '"><title>100% 目标</title></circle>' +
      '</svg><div class="val">' + n0(value) + '</div></div>' +
      '<div><div class="ring-l">' + label + '</div><div class="ring-p">' + n0(value) + ' / ' + n0(goal) + '</div></div>' +
    '</div>';
  }

  /* ---------------- 数据 ---------------- */
  /* ---- 缺口文案与柱状图 ---- */
  function deficitText(kcal) {
    if (kcal === null || kcal === undefined) return '—';
    return kcal >= 0 ? '缺口 ' + n0(kcal) + ' kcal/天' : '盈余 ' + n0(-kcal) + ' kcal/天';
  }

  function deficitTotalText(kcal) {
    if (kcal === null || kcal === undefined) return '—';
    return kcal >= 0 ? '缺口 ' + n0(kcal) + ' kcal' : '盈余 ' + n0(-kcal) + ' kcal';
  }

  function deficitBars(series) {
    var H = 56, W = 300, gap = 2;
    var bw = (W - gap * (series.length - 1)) / series.length;
    var maxAbs = 1;
    series.forEach(function (p) { if (p.kcal !== null) maxAbs = Math.max(maxAbs, Math.abs(p.kcal)); });
    var base = Math.round(H * 0.62);
    var bars = '';
    series.forEach(function (p, i) {
      if (p.kcal === null) return;
      var h = Math.max(1, Math.round(Math.abs(p.kcal) / maxAbs * (p.kcal >= 0 ? base - 2 : H - base - 2)));
      var y = p.kcal >= 0 ? base - h : base;
      var x = i * (bw + gap);
      bars += '<rect x="' + x.toFixed(1) + '" y="' + y + '" width="' + bw.toFixed(1) + '" height="' + h + '" rx="1.5" fill="' +
        (p.kcal >= 0 ? '#2F855A' : '#C2861F') + '" data-act="deficit-day" data-date="' + p.key + '">' +
        '<title>' + p.key + ' ' + (p.kcal >= 0 ? '缺口 ' : '盈余 ') + Math.abs(p.kcal) + ' kcal</title></rect>';
    });
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none">' +
      '<line x1="0" y1="' + base + '" x2="' + W + '" y2="' + base + '" stroke="#E4E4E8" stroke-width="1"/>' + bars + '</svg>';
  }

  /* ---- 每日结余明细 ---- */
  function balanceText(kcal, perDay) {
    if (kcal === null || kcal === undefined) return '—';
    var unit = perDay ? ' kcal/天' : ' kcal';
    if (kcal === 0) return '持平';
    return kcal > 0 ? '盈余 +' + n0(kcal) + unit : '缺口 ' + n0(-kcal) + unit;
  }

  function openDeficitDetail() {
    var d7 = S.deficitSummary(state, S.todayKey(), 7);
    var d30 = S.deficitSummary(state, S.todayKey(), 30);
    var rows = '';
    for (var i = 0; i < 30; i++) {
      var k = S.addDays(S.todayKey(), -i);
      var b = S.dayBalance(state.days[k], state.plan);
      var dt = S.parseKey(k);
      var w = '日一二三四五六'[dt.getDay()];
      var lab = (dt.getMonth() + 1) + '/' + dt.getDate() + ' 周' + w;
      var amt, cls;
      if (b) {
        var v = b.balance;
        amt = (v > 0 ? '+' : (v < 0 ? '−' : '')) + n0(Math.abs(v));
        cls = v > 0 ? 'pos' : (v < 0 ? 'neg' : '');
      } else {
        amt = '—';
        cls = 'none';
      }
      rows += '<div class="list-item bet-item" data-act="def-day" data-date="' + k + '">' +
        '<div class="nm">' + lab + '<small>' + (b ? '摄入 ' + n0(b.intake) + ' · 消耗 ' + n0(b.burn) : '没有记录') + '</small></div>' +
        '<div class="amt ' + cls + '">' + amt + '<small>kcal</small></div>' +
      '</div>';
    }
    openSheet('每日结余', '<div class="fields">' +
      '<div class="def-sum">' +
        '<div><b>近 7 天平均</b><span>' + balanceText(d7.avg === null ? null : -d7.avg, true) + '</span></div>' +
        '<div><b>近 30 天累计</b><span>' + balanceText(d30.total === null ? null : -d30.total, false) + '</span></div>' +
      '</div>' +
      '<div class="bet-list">' + rows + '</div>' +
      '<div class="hint">结余 = 摄入 − 消耗；绿色是缺口、橙色是盈余。点某天跳到那天。</div>' +
    '</div>');
  }

  function viewData() {
    var y = calMonth.getFullYear(), mo = calMonth.getMonth();
    var first = new Date(y, mo, 1);
    var startDow = (first.getDay() + 6) % 7;
    var dim = new Date(y, mo + 1, 0).getDate();
    var todayK = S.todayKey();

    var cells = '';
    for (var i = 0; i < startDow; i++) cells += '<div class="d out"></div>';
    for (var d = 1; d <= dim; d++) {
      var key = y + '-' + (mo + 1 < 10 ? '0' : '') + (mo + 1) + '-' + (d < 10 ? '0' : '') + d;
      var day = state.days[key];
      var st = day ? S.statusOf(state, key) : 'empty';
      cells += '<button class="d ' + st + (day && day.train ? ' train' : '') +
        (key === todayK ? ' today' : '') + (key === selDate ? ' sel' : '') +
        '" data-act="cal-day" data-date="' + key + '"><span>' + d + '</span><i class="dot"></i></button>';
    }

    var sel = state.days[selDate];
    var selSt = S.statusOf(state, selDate);
    var stText = { good: '达标', warm: '不达标', over: '超量', empty: '未记录' }[selSt] || '未记录';
    var stCls = 'st-' + selSt;
    var selT = S.dayTotals(sel);
    var selGoal = S.targets(state.plan, sel || S.newDay());

    var bars = [
      ['热量', selT.kcal, selGoal.kcal],
      ['蛋白', selT.protein, selGoal.macros.protein],
      ['碳水', selT.carbs, selGoal.macros.carbs],
      ['脂肪', selT.fat, selGoal.macros.fat],
      ['饮水', selT.water, selGoal.water]
    ].map(function (b) {
      var pct = b[2] > 0 ? Math.min(b[1] / b[2] * 100, 100) : 0;
      var cls = b[1] > b[2] * 1.15 ? 'over' : b[1] > b[2] * 1.02 ? 'warm' : '';
      return '<div class="daybar"><span class="k">' + b[0] + '</span>' +
        '<span class="t"><i class="' + cls + '" style="width:' + pct.toFixed(1) + '%"></i></span>' +
        '<span class="v">' + n0(b[1]) + ' / ' + n0(b[2]) + '</span></div>';
    }).join('');

    var burnInfo = S.burnTotalOf(sel, state.plan);
    var balance = Math.round(selT.kcal - burnInfo.total);
    var def7 = S.deficitSummary(state, selDate, 7);
    var def30 = S.deficitSummary(state, selDate, 30);
    var defSeries = S.deficitSeries(state, selDate, 30);
    var impAge = S.healthImportAge(state);
    var needImport = impAge === null || impAge >= 3;
    var noticeHtml = needImport
      ? '<div class="notice tap" data-act="health"><b>健康数据' + (impAge === null ? '还没导入过' : '已 ' + impAge + ' 天没导') + '</b><span>点此补齐 ›</span></div>'
      : '';
    var burnCardHtml = '<section class="card">' +
      '<div class="card-t"><b>消耗与结余</b><div class="card-t-r">' +
        '<span class="more">' + (burnInfo.source === 'health' ? '来自健康' : '按方案估算') + '</span>' +
        '<button class="link" data-act="def-detail">明细 ›</button>' +
      '</div></div>' +
      '<div class="rows">' +
        '<div class="row"><span class="k">摄入</span><span class="v"><b>' + n0(selT.kcal) + '</b> kcal</span></div>' +
        '<div class="row"><span class="k">消耗</span><span class="v"><b>' + n0(burnInfo.total) + '</b> kcal</span></div>' +
        '<div class="row"><span class="k">结余</span><span class="v"><b>' + (balance >= 0 ? '+' : '') + n0(balance) + '</b> kcal</span></div>' +
        '<div class="row"><span class="k">近 7 天平均</span><span class="v"><b>' + deficitText(def7.avg) + '</b></span></div>' +
      '</div>' +
      (sel && sel.health
        ? '<div class="hint">活动 ' + n0(sel.health.active) + ' · 静息 ' + n0(sel.health.resting) + ' · 步数 ' + n0(sel.health.steps) + ' · 运动 ' + n0(sel.health.workoutMin) + ' 分钟</div>'
        : '<div class="hint">这一天还没有健康数据。去「身体 → 设置 → 健康数据导入」。</div>') +
      '</section>';

    var deficitCardHtml = '<section class="card">' +
      '<div class="card-t"><b>缺口趋势 · 近 30 天</b><span class="more">绿=缺口 · 橙=盈余</span></div>' +
      '<div class="def-plot">' + deficitBars(defSeries) + '</div>' +
      '<div class="rows" style="margin-top:8px">' +
        '<div class="row"><span class="k">近 7 天平均</span><span class="v"><b>' + deficitText(def7.avg) + '</b></span></div>' +
        '<div class="row"><span class="k">近 30 天累计</span><span class="v"><b>' + deficitTotalText(def30.total) + '</b></span></div>' +
      '</div>' +
      '<div class="hint">只统计有吃饭记录的天；没健康数据的天按方案估算。点柱子可跳到那天。</div>' +
      '</section>';

    var mealRows = S.MEALS.map(function (m) {
      var x = sel && sel.meals && sel.meals[m.id];
      var mt = S.mealTotals(x);
      return '<div class="row"><span class="k">' + m.name + '</span>' +
        '<span class="v">' + (mt.kcal ? n0(mt.kcal) + ' 大卡 · 碳' + n0(mt.carbs) + ' 蛋' + n0(mt.protein) + ' 脂' + n0(mt.fat) : '—') + '</span></div>';
    }).join('');

    return '<div class="page">' +
      '<div class="head"><div><h1>数据</h1><div class="sub">每日达标 · 当天明细</div></div></div>' +
      noticeHtml +

      '<section class="card">' +
        '<div class="card-t"><b>' + y + ' 年 ' + (mo + 1) + ' 月</b>' +
          '<div style="display:flex;gap:2px">' +
            '<button class="circle" style="width:30px;height:30px;font-size:14px" data-act="cal-prev">‹</button>' +
            '<button class="circle" style="width:30px;height:30px;font-size:14px" data-act="cal-next">›</button>' +
          '</div>' +
        '</div>' +
        '<div class="cal">' +
          '<div class="dw">一</div><div class="dw">二</div><div class="dw">三</div><div class="dw">四</div><div class="dw">五</div><div class="dw">六</div><div class="dw">日</div>' +
          cells +
        '</div>' +
        '<div class="hint">绿点 碳水蛋白都达标 · 黄点 有一项没达标 · 红点 超出太多 · 灰底 = 力训日</div>' +
      '</section>' +

      '<section class="card">' +
        '<div class="card-t"><span class="card-t-l"><b>' + S.dayLabel(selDate) + '</b>' +
          '<span class="tag ' + stCls + '">' + stText + '</span></span>' +
          '<button class="pill" data-act="open-day">打开 ›</button></div>' +
        bars +
      '</section>' +

      burnCardHtml +
      deficitCardHtml +
      '<section class="card">' +
        '<div class="card-t"><b>' + S.dayLabel(selDate) + ' · 吃了什么</b></div>' +
        '<div class="rows">' + mealRows + '</div>' +
      '</section>' +

      foodCardHtml() +

      '<section class="card">' +
        '<div class="card-t"><b>能量换算</b><span class="more">1 kcal = 4.184 kJ</span></div>' +
        '<div class="conv">' +
          '<div class="box"><div class="lb">千卡</div><input type="number" inputmode="decimal" id="conv-kcal" placeholder="0"><div class="lb" style="margin-top:2px">kcal</div></div>' +
          '<div class="eq">=</div>' +
          '<div class="box"><div class="lb">千焦</div><input type="number" inputmode="decimal" id="conv-kj" placeholder="0"><div class="lb" style="margin-top:2px">kJ</div></div>' +
        '</div>' +
      '</section>' +
    '</div>';
  }

  /* ---------------- 身体 ---------------- */
  function viewBody() {
    var p = state.plan;
    var allKeys = Object.keys(state.days).filter(function (k) {
      var d = state.days[k];
      return d.weightKg !== null && d.weightKg !== undefined && d.weightKg !== '';
    }).sort().reverse();
    var recent = allKeys.slice(0, 3).map(function (k) {
      var fat = state.days[k].bodyFatPct;
      return '<div class="row"><span class="k">' + S.dayLabel(k) + '</span><span class="v"><b>' + f1(state.days[k].weightKg) + '</b> kg' +
        (fat !== null && fat !== undefined && fat !== '' ? ' · 体脂 ' + f1(fat) + '%' : '') + '</span></div>';
    }).join('');
    var ma = S.ma7(state, S.todayKey());
    var fatKeys = Object.keys(state.days).filter(function (k) {
      var v = state.days[k].bodyFatPct;
      return v !== null && v !== undefined && v !== '';
    }).sort();
    var lastFatKey = fatKeys.length ? fatKeys[fatKeys.length - 1] : null;

    return '<div class="page">' +
      '<div class="head"><div><h1>身体</h1><div class="sub">档案 · 体重 · 设置</div></div>' +
        '<button class="circle" data-act="plan">✎</button></div>' +

      '<section class="card">' +
        '<div class="card-t"><b>身体档案</b><span class="more">' + (p.direction === 'bulk' ? '增肌' : '减脂') + '</span></div>' +
        '<div class="rows">' +
          '<div class="row"><span class="k">身高</span><span class="v"><b>' + n0(p.heightCm) + '</b> cm</span></div>' +
          '<div class="row"><span class="k">年龄</span><span class="v"><b>' + n0(p.age) + '</b> 岁</span></div>' +
          '<div class="row"><span class="k">性别</span><span class="v">' + (p.sex === 'male' ? '男' : '女') + '</span></div>' +
          '<div class="row"><span class="k">方案体重</span><span class="v"><b>' + f1(p.weightKg) + '</b> kg</span></div>' +
          '<div class="row"><span class="k">体脂</span><span class="v">' +
            (lastFatKey
              ? '<b>' + f1(state.days[lastFatKey].bodyFatPct) + '</b> % · ' + lastFatKey.slice(5).replace('-', '/')
              : '—') +
          '</span></div>' +
          '<div class="row"><span class="k">基础代谢</span><span class="v"><b>' + n0(S.bmr(p)) + '</b> kcal</span></div>' +
          '<div class="row"><span class="k">力训日应吃</span><span class="v"><b>' + n0(S.targetKcal(p, { train: true })) + '</b> kcal</span></div>' +
        '</div>' +
      '</section>' +

      '<section class="card">' +
        '<div class="card-t"><b>记录体重</b><span class="more">7 日均值 ' + (ma === null ? '--' : f1(ma)) + '</span></div>' +
        '<div class="winput">' +
          '<input type="number" inputmode="decimal" step="0.1" id="w-input" placeholder="输入今天体重">' +
          '<span class="u">kg</span>' +
          '<button class="wbtn" data-act="save-weight">记录</button>' +
        '</div>' +
        '<div class="rows" style="margin-top:10px">' + (recent || '<div class="hint">还没有体重记录</div>') + '</div>' +
        '<button class="addbtn" data-act="weight-sheet">补记其他日期 · 记体脂</button>' +
      '</section>' +

      '<section class="card">' +
        '<div class="card-t"><b>设置</b></div>' +
        '<div class="rows">' +
          '<div class="row tap" data-act="plan"><span class="k">训练与饮食方案</span><span class="v">' + (p.direction === 'bulk' ? '增肌' : '减脂') + ' <span class="go">›</span></span></div>' +
          '<div class="row tap" data-act="health"><span class="k">健康数据导入</span><span class="v">' + (hasHealth() ? '已导入' : '未导入') + ' <span class="go">›</span></span></div>' +
          '<div class="row tap" data-act="backup"><span class="k">数据备份与恢复</span><span class="v">' + backupLabel() + ' <span class="go">›</span></span></div>' +
          '<div class="row tap" data-act="about"><span class="k">关于</span><span class="v">v' + S.VERSION + ' <span class="go">›</span></span></div>' +
        '</div>' +
      '</section>' +
    '</div>';
  }

  function backupLabel() {
    if (!state.lastBackupAt) return '未备份';
    var days = Math.floor((Date.now() - new Date(state.lastBackupAt).getTime()) / 86400000);
    return days <= 0 ? '今天已备份' : days + ' 天前';
  }

  /* ---------------- 渲染 ---------------- */
  function render() {
    var keep = app.scrollTop;
    app.classList.toggle('locked', view === 'today');
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (t) {
      t.classList.toggle('on', t.dataset.view === view);
    });
    app.innerHTML = view === 'today' ? viewToday() : view === 'data' ? viewData() : viewBody();
    app.scrollTop = keep;
  }

  /* ---------------- 弹层 ---------------- */
  function openSheet(title, body) {
    modal.innerHTML = '<div class="mask"><div class="sheet">' +
      '<div class="sheet-h"><b>' + title + '</b><button class="x" data-act="close">×</button></div>' +
      '<div class="sheet-b">' + body + '</div></div></div>';
  }
  function closeSheet() { modal.innerHTML = ''; }

  /* ---- 记一餐：一餐多条「食物 + 克数」，合计自动算 ---- */
  function openMeal(mealId) {
    editingMeal = mealId;
    var day = dayOf(cursor, true);
    var meal = S.MEALS.filter(function (m) { return m.id === mealId; })[0] || S.MEALS[0];
    var cur = (day.meals && day.meals[meal.id]) || { items: [], note: '' };
    var items = cur.items || [];
    var t = S.mealTotals(cur);

    var rows = items.map(function (it, idx) {
      return '<div class="list-item">' +
        '<div class="nm">' + esc(it.name || '整餐') +
          '<small>' + (it.grams !== null && it.grams !== undefined ? f1(it.grams) + ' ' + (it.unit || 'g') + ' · ' : '') +
          '碳' + f1(it.carbs) + ' 蛋' + f1(it.protein) + ' 脂' + f1(it.fat) + ' · ' + n0(it.kcal) + ' kcal</small></div>' +
        '<button class="del" data-act="item-edit" data-meal="' + meal.id + '" data-idx="' + idx + '" title="修改">✎</button>' +
        '<button class="del" data-act="item-del" data-meal="' + meal.id + '" data-idx="' + idx + '" title="删除">×</button>' +
      '</div>';
    }).join('');

    openSheet('记' + meal.name, '' +
      '<div class="fields">' +
        '<div class="meal-sum">' +
          '<div><b>' + n0(t.carbs) + '</b><span>碳水 g</span></div>' +
          '<div><b>' + n0(t.protein) + '</b><span>蛋白 g</span></div>' +
          '<div><b>' + n0(t.fat) + '</b><span>脂肪 g</span></div>' +
          '<div><b>' + n0(t.kcal) + '</b><span>kcal</span></div>' +
        '</div>' +
        (items.length ? '<div class="items-box">' + rows + '</div>' : '') +
        '<div class="three-actions">' +
          '<button class="ghost" data-act="item-add" data-meal="' + meal.id + '">＋ 食物库</button>' +
          '<button class="ghost" data-act="item-temp" data-meal="' + meal.id + '">＋ 临时营养</button>' +
          '<button class="ghost" data-act="item-manual" data-meal="' + meal.id + '">＋ 手写</button>' +
        '</div>' +
        '<div class="hint">合计按条目自动算；点 ✎ 修改（食物条目可切「直接填营养」），点 × 删除。</div>' +
      '</div>');
  }

  /* ---- 加一条：先选食物，再填克数 ---- */
  function openFoodPicker(mealId) {
    var foods = S.sortFoods(state.foods);
    if (!foods.length) {
      openSheet('加一条食物', '<div class="fields">' +
        '<div class="hint">还没有食物档案。先按包装上的「每 100 g」建一个，之后每次只填克数。</div>' +
        '<button class="primary" data-act="food-new">去新建食物</button>' +
        '<button class="ghost" data-act="back-meal" data-meal="' + mealId + '">返回这一餐</button>' +
      '</div>');
      return;
    }
    openSheet('加一条食物', '<div class="fields">' +
      '<input id="fp-q" placeholder="搜索食物" autocomplete="off">' +
      '<div class="rows" id="fp-rows">' + foods.map(function (f) { return pickRow(f, mealId); }).join('') + '</div>' +
      '<button class="ghost" data-act="back-meal" data-meal="' + mealId + '">返回这一餐</button>' +
    '</div>');
  }

  function pickRow(f, mealId) {
    var p = S.per100Of(f);
    return '<div class="row tap" data-act="item-pick" data-meal="' + mealId + '" data-id="' + f.id + '">' +
      '<span class="k">' + esc(f.name) + '</span>' +
      '<span class="v">' + n0(p.kcal) + ' kcal · 蛋' + n0(p.protein) + ' / 100g</span></div>';
  }

  function filterPickRows() {
    var inp = q('#fp-q'), box = q('#fp-rows');
    if (!inp || !box) return;
    var needle = inp.value.trim().toLowerCase();
    var list = S.sortFoods(state.foods).filter(function (f) {
      return !needle || String(f.name || '').toLowerCase().indexOf(needle) >= 0;
    });
    box.innerHTML = list.length ? list.map(function (f) { return pickRow(f, editingMeal); }).join('') : '<div class="hint">没有匹配的食物</div>';
  }

  /* 共享给「填克数」预览的每 100 g 数据 */
  var gramsPer100 = null;
  var editorMode = 'grams';

  function openItemEditor(mealId, foodId, idx, forceManual) {
    var day = dayOf(cursor, true);
    var meal = day.meals[mealId] || (day.meals[mealId] = { items: [], note: '' });
    var item = (idx === undefined || idx === null || idx === '') ? null : meal.items[Number(idx)];
    if (forceManual) { item = null; foodId = null; }
    var food = foodId ? state.foods.filter(function (x) { return x.id === foodId; })[0]
      : (item && item.foodId ? state.foods.filter(function (x) { return x.id === item.foodId; })[0] : null);
    if (!item && !food && !forceManual) return;

    var per100 = item ? item.per100 : (food ? S.per100Of(food) : null);
    gramsPer100 = per100;
    var unit = (item && item.unit) || 'g';       /* 临时营养表可能是 ml */
    var showSeg = !!(item && per100);           /* 食物条目才能切「直接填营养」 */
    editorMode = per100 ? 'grams' : 'manual';
    var name = item ? (item.name || '整餐') : (food ? food.name : '手写一条');
    var hasScoop = food && food.scoopG > 0;
    var grams = item
      ? (item.grams !== null && item.grams !== undefined ? item.grams : '')
      : (hasScoop ? food.scoopG : '');

    var mC = item ? item.carbs : (food ? S.per100Of(food).carbs : 0);
    var mP = item ? item.protein : (food ? S.per100Of(food).protein : 0);
    var mF = item ? item.fat : (food ? S.per100Of(food).fat : 0);
    var mK = item ? item.kcal : (food ? S.per100Of(food).kcal : 0);

    openSheet(name === '手写一条' ? '手写一条' : name, '' +
      '<div class="fields">' +
        (showSeg
          ? '<div class="seg" id="it-seg">' +
              '<button data-act="item-mode" data-mode="grams" class="' + (editorMode === 'grams' ? 'on' : '') + '">按克数</button>' +
              '<button data-act="item-mode" data-mode="manual" class="' + (editorMode === 'manual' ? 'on' : '') + '">直接填营养</button>' +
            '</div>'
          : '') +
        (per100
          ? '<div class="hint">每 100 ' + unit + '：碳 ' + f1(per100.carbs) + ' · 蛋 ' + f1(per100.protein) + ' · 脂 ' + f1(per100.fat) + ' · ' + n0(per100.kcal) + ' kcal</div>'
          : '') +

        '<div id="g-block" class="editor-block" style="display:' + (editorMode === 'grams' ? 'flex' : 'none') + '">' +
          '<label class="field">这次吃了多少 ' + unit + '<input type="number" step="1" id="g-grams" value="' + (grams === '' ? '' : f1(grams)) + '" placeholder="30"></label>' +
          (hasScoop ? '<button class="ghost" data-act="g-scoop" data-g="' + food.scoopG + '">一' + esc(food.scoopLabel || '勺') + ' = ' + f1(food.scoopG) + ' g</button>' : '') +
          '<div class="hint" id="g-prev"></div>' +
        '</div>' +

        '<div id="m-block" class="editor-block" style="display:' + (editorMode === 'manual' ? 'flex' : 'none') + '">' +
          '<label class="field">名称（选填）<input id="m-name" value="' + esc(item ? (item.name || '') : '') + '" placeholder="如 食堂红烧肉" autocomplete="off"></label>' +
          '<div class="frow">' +
            '<label class="field">碳水 g<input type="number" step="1" id="m-carb" value="' + (mC ? f1(mC) : '') + '"></label>' +
            '<label class="field">蛋白 g<input type="number" step="1" id="m-pro" value="' + (mP ? f1(mP) : '') + '"></label>' +
          '</div>' +
          '<div class="frow">' +
            '<label class="field">脂肪 g<input type="number" step="1" id="m-fat" value="' + (mF ? f1(mF) : '') + '"></label>' +
            '<label class="field">热量 kcal<input type="number" step="1" id="m-kcal" value="' + (mK ? f1(mK) : '') + '" placeholder="留空自动算"></label>' +
          '</div>' +
          '<div class="hint" id="m-prev"></div>' +
        '</div>' +

        '<button class="primary" data-act="item-save" data-meal="' + mealId + '" data-idx="' + (item ? idx : '') + '"' +
          (food ? ' data-food="' + food.id + '"' : '') + '>保存</button>' +
        '<button class="ghost" data-act="back-meal" data-meal="' + mealId + '">返回这一餐</button>' +
        (item ? '<button class="ghost danger" data-act="item-del" data-meal="' + mealId + '" data-idx="' + idx + '">删除这一条</button>' : '') +
      '</div>');

    previewGrams();
    previewManual(false);
    if (q('#g-grams')) q('#g-grams').addEventListener('input', previewGrams);
  }

  function previewGrams() {
    var box = q('#g-prev');
    if (!box || !gramsPer100) return;
    var g = num(q('#g-grams') && q('#g-grams').value) || 0;
    if (!g) { box.textContent = '填克数后自动算碳蛋脂'; return; }
    var k = g / 100;
    box.textContent = '≈ 碳 ' + f1(gramsPer100.carbs * k) + ' · 蛋 ' + f1(gramsPer100.protein * k) +
      ' · 脂 ' + f1(gramsPer100.fat * k) + ' · ' + n0(gramsPer100.kcal * k) + ' kcal';
  }

  function previewManual(sync) {
    var box = q('#m-prev');
    if (!box) return;
    var c = num(q('#m-carb') && q('#m-carb').value) || 0;
    var p = num(q('#m-pro') && q('#m-pro').value) || 0;
    var f = num(q('#m-fat') && q('#m-fat').value) || 0;
    var auto = Math.round(c * 4 + p * 4 + f * 9);
    var kcalEl = q('#m-kcal');
    var dirty = kcalEl && kcalEl.dataset.dirty === '1';
    /* 用户没手动改过热量时，改碳蛋脂会让热量跟着重算 */
    if (sync && kcalEl && !dirty) kcalEl.value = auto ? String(auto) : '';
    var k = dirty ? (num(kcalEl && kcalEl.value) || 0) : auto;
    box.textContent = '≈ ' + n0(k) + ' kcal' + (dirty ? '（手填）' : '（按 4/4/9 自动算）');
  }

  /* ---- 临时营养表：现场填每 100，不建档案 ---- */
  function openTempEditor(mealId) {
    openSheet('临时营养', '' +
      '<div class="fields">' +
        '<div class="hint">照包装上的营养成分表填「每 100」，再填这次吃了多少；不存食物库。</div>' +
        '<label class="field">名称（选填）<input id="tp-name" placeholder="如 矿泉水" autocomplete="off"></label>' +
        '<div class="frow">' +
          '<label class="field">单位<select id="tp-unit"><option value="g">克 g</option><option value="ml">毫升 ml</option></select></label>' +
          '<label class="field"><span>这次吃了多少 <em id="tp-amt-txt" style="font-style:normal">g</em></span><input type="number" step="1" id="tp-amount" placeholder="500"></label>' +
        '</div>' +
        '<div class="hint" id="tp-per-label">每 100 g 的营养</div>' +
        '<div class="frow">' +
          '<label class="field">热量 kcal<input type="number" step="0.1" id="tp-kcal" placeholder="0"></label>' +
          '<label class="field">碳水 g<input type="number" step="0.1" id="tp-carb"></label>' +
        '</div>' +
        '<div class="frow">' +
          '<label class="field">蛋白 g<input type="number" step="0.1" id="tp-pro"></label>' +
          '<label class="field">脂肪 g<input type="number" step="0.1" id="tp-fat"></label>' +
        '</div>' +
        '<div class="hint" id="tp-prev"></div>' +
        '<label class="tp-check"><input type="checkbox" id="tp-save"><span>存进食物库（下次直接选）</span></label>' +
        '<button class="primary" data-act="temp-save" data-meal="' + mealId + '">保存</button>' +
        '<button class="ghost" data-act="back-meal" data-meal="' + mealId + '">返回这一餐</button>' +
      '</div>');

    function unitOf() { return q('#tp-unit') ? q('#tp-unit').value : 'g'; }
    function upd() {
      var u = unitOf();
      q('#tp-amt-txt').textContent = u;
      q('#tp-per-label').textContent = '每 100 ' + u + ' 的营养';
      previewTemp();
    }
    function previewTemp() {
      var box = q('#tp-prev');
      if (!box) return;
      var amount = num(q('#tp-amount') && q('#tp-amount').value) || 0;
      if (!amount) { box.textContent = '填「这次吃了多少」后自动算'; return; }
      var k = amount / 100;
      var kc = (num(q('#tp-kcal').value) || 0) * k;
      var c = (num(q('#tp-carb').value) || 0) * k;
      var p = (num(q('#tp-pro').value) || 0) * k;
      var f = (num(q('#tp-fat').value) || 0) * k;
      box.textContent = '≈ 碳 ' + f1(c) + ' · 蛋 ' + f1(p) + ' · 脂 ' + f1(f) + ' · ' + n0(kc) + ' kcal';
    }
    q('#tp-unit').addEventListener('change', upd);
    ['#tp-amount', '#tp-kcal', '#tp-carb', '#tp-pro', '#tp-fat'].forEach(function (sel) {
      q(sel).addEventListener('input', previewTemp);
    });
    upd();
  }

  /* ---- 自定义食物：卡片与编辑 ---- */
  function foodRow(f) {
    var p = S.per100Of(f);
    return '<div class="row tap food-row" data-act="food-edit" data-id="' + f.id + '">' +
      '<span class="k">' + esc(f.name || '未命名') + '</span>' +
      '<span class="v">碳' + n0(p.carbs) + ' 蛋' + n0(p.protein) + ' 脂' + n0(p.fat) + ' · ' + n0(p.kcal) + ' kcal' +
      (f.scoopG ? ' · 一' + esc(f.scoopLabel || '勺') + n0(f.scoopG) + 'g' : '') + '</span></div>';
  }

  function foodCardHtml() {
    var foods = S.sortFoods(state.foods);
    return '<section class="card">' +
      '<div class="card-t"><b>自定义食物</b><span class="more">' + foods.length + ' 个 · 按最近使用</span></div>' +
      (foods.length ? '<input id="food-q" placeholder="搜索食物" autocomplete="off">' : '') +
      '<div class="rows" id="food-rows">' +
        (foods.length ? foods.map(foodRow).join('') : '<div class="hint">还没有食物。先按包装上的「每 100 g」建一个，之后记一餐只要填克数。</div>') +
      '</div>' +
      '<button class="addbtn" data-act="food-new">+ 新建食物</button>' +
    '</section>';
  }

  function filterFoodRows() {
    var inp = q('#food-q'), box = q('#food-rows');
    if (!inp || !box) return;
    var needle = inp.value.trim().toLowerCase();
    var list = S.sortFoods(state.foods).filter(function (f) {
      return !needle || String(f.name || '').toLowerCase().indexOf(needle) >= 0;
    });
    box.innerHTML = list.length ? list.map(foodRow).join('') : '<div class="hint">没有匹配的食物</div>';
  }

  function openFood(id) {
    var f = id ? state.foods.filter(function (x) { return x.id === id; })[0] : null;
    var isNew = !f;
    if (!f) f = S.newFood();
    openSheet(isNew ? '新建食物' : '编辑食物', '' +
      '<div class="fields">' +
        '<label class="field">名称<input id="fd-name" value="' + esc(f.name) + '" placeholder="乳清蛋白粉" autocomplete="off"></label>' +
        '<label class="field">热量（每 100 g）<div class="frow">' +
          '<input type="number" step="0.1" id="fd-energy" value="' + (f.kcal100 ? f1(f.kcal100) : '') + '" placeholder="留空自动算">' +
          '<select id="fd-unit" style="max-width:96px"><option value="kcal">kcal</option><option value="kj">kJ</option></select>' +
        '</div></label>' +
        '<div class="hint" id="fd-hint"></div>' +
        '<div class="frow">' +
          '<label class="field">碳水 g / 100 g<input type="number" step="0.1" id="fd-carb" value="' + (f.carbs100 ? f1(f.carbs100) : '') + '"></label>' +
          '<label class="field">蛋白 g / 100 g<input type="number" step="0.1" id="fd-pro" value="' + (f.protein100 ? f1(f.protein100) : '') + '"></label>' +
        '</div>' +
        '<div class="frow">' +
          '<label class="field">脂肪 g / 100 g<input type="number" step="0.1" id="fd-fat" value="' + (f.fat100 ? f1(f.fat100) : '') + '"></label>' +
          '<label class="field">一勺 ≈ g<input type="number" step="0.1" id="fd-scoop" value="' + (f.scoopG ? f1(f.scoopG) : '') + '" placeholder="30"></label>' +
        '</div>' +
        '<label class="field">一勺叫法<input id="fd-scoopl" value="' + esc(f.scoopLabel || '勺') + '" placeholder="勺"></label>' +
        '<button class="primary" data-act="food-save" data-id="' + (isNew ? '' : f.id) + '">保存</button>' +
        (isNew ? '' : '<button class="ghost danger" data-act="food-del" data-id="' + f.id + '">删除这个食物</button>') +
        '<div class="hint">按包装营养成分表填「每 100 g」。热量可填 kcal 或 kJ；留空按 碳×4 + 蛋×4 + 脂×9 算。</div>' +
      '</div>');

    function upd() {
      var v = num(q('#fd-energy').value);
      var unit = q('#fd-unit').value;
      var box = q('#fd-hint');
      if (v === null) { box.textContent = ''; return; }
      box.textContent = unit === 'kj'
        ? '≈ ' + f1(S.kjToKcal(v)) + ' kcal（按 1 kcal = 4.184 kJ 存）'
        : '≈ ' + f1(S.kcalToKj(v)) + ' kJ';
    }
    ['#fd-energy', '#fd-unit'].forEach(function (sel) {
      q(sel).addEventListener('input', upd);
      q(sel).addEventListener('change', upd);
    });
    upd();
  }

  /* ---- 记训练：力量一条、有氧一条，都是总数 ---- */
  function openWorkout() {
    var day = dayOf(cursor, true);
    var lift = day.lift || { kcal: state.plan.liftKcal, volume: 0 };
    var cardio = day.cardio || { act: 'walk', minutes: 0, kcal: 0 };

    openSheet('记训练', '' +
      '<div class="fields">' +
        '<div class="hint">力量和有氧分开，各填一个总数，不用记每个动作。</div>' +
        '<div style="font-size:12px;color:var(--muted)">力量训练</div>' +
        '<div class="frow">' +
          '<label class="field">总消耗 kcal<input type="number" step="1" id="t-lift" value="' + n0(lift.kcal) + '"></label>' +
          '<label class="field">总容量 kg（选填）<input type="number" step="10" id="t-vol" value="' + (lift.volume ? n0(lift.volume) : '') + '" placeholder="如 8600"></label>' +
        '</div>' +
        '<div style="font-size:12px;color:var(--muted);margin-top:6px">有氧</div>' +
        '<div class="frow">' +
          '<label class="field">项目<select id="t-act">' + S.ACTIVITIES.map(function (a) {
            return '<option value="' + a.id + '"' + (a.id === cardio.act ? ' selected' : '') + '>' + a.name + '</option>';
          }).join('') + '</select></label>' +
          '<label class="field">时长 分钟<input type="number" step="5" id="t-min" value="' + (cardio.minutes ? n0(cardio.minutes) : '') + '" placeholder="不填就是没做"></label>' +
        '</div>' +
        '<div class="hint" id="t-prev"></div>' +
        '<button class="primary" data-act="workout-save">保存</button>' +
        ((day.lift || day.cardio) ? '<button class="ghost danger" data-act="workout-clear">清掉今天的训练</button>' : '') +
      '</div>');

    function upd() {
      var a = S.ACTIVITIES.filter(function (x) { return x.id === q('#t-act').value; })[0] || S.ACTIVITIES[0];
      var min = num(q('#t-min').value) || 0;
      var kc = Math.round(a.rate * Number(state.plan.weightKg) * (min / 60));
      q('#t-prev').textContent = min ? '有氧约 ' + kc + ' 大卡（按 ' + f1(state.plan.weightKg) + ' kg）' : '没填时长就不记有氧';
    }
    q('#t-min').addEventListener('input', upd);
    q('#t-act').addEventListener('change', upd);
    upd();
  }

  /* ---- 饮水 ---- */
  function openWater() {
    var day = dayOf(cursor, true);
    openSheet('记饮水', '' +
      '<div class="fields">' +
        '<div class="hint">今天已喝 ' + n0(day.waterMl) + ' ml，目标 ' + n0(state.plan.waterMl) + ' ml</div>' +
        '<div class="frow">' +
          '<button class="ghost" data-act="water-add" data-ml="250">+250 ml</button>' +
          '<button class="ghost" data-act="water-add" data-ml="500">+500 ml</button>' +
        '</div>' +
        '<label class="field">自定义 ml<input type="number" id="water-ml" placeholder="300"></label>' +
        '<button class="primary" data-act="water-custom">添加</button>' +
        '<button class="ghost danger" data-act="water-reset">清零</button>' +
      '</div>');
  }

  /* ---- 记录体重（可补记、可记体脂） ---- */
  function openWeightSheet() {
    var today = S.todayKey();
    var d = state.days[today] || S.newDay();
    openSheet('记录体重', '' +
      '<div class="fields">' +
        '<div class="hint">默认今天；可以补记最近 30 天。补记不会改「方案体重」。</div>' +
        '<label class="field">日期<input type="date" id="wt-date" value="' + today + '" min="' + S.addDays(today, -30) + '" max="' + today + '"></label>' +
        '<div class="frow">' +
          '<label class="field">体重 kg<input type="number" step="0.1" id="wt-kg" value="' + (d.weightKg !== null && d.weightKg !== undefined ? f1(d.weightKg) : '') + '" placeholder="63.0"></label>' +
          '<label class="field">体脂 %（选填）<input type="number" step="0.1" id="wt-fat" value="' + (d.bodyFatPct !== null && d.bodyFatPct !== undefined ? f1(d.bodyFatPct) : '') + '" placeholder="18.5"></label>' +
        '</div>' +
        '<div class="hint" id="wt-prev"></div>' +
        '<button class="primary" data-act="weight-save">保存</button>' +
      '</div>');

    function upd() {
      var dk = q('#wt-date').value;
      var el = q('#wt-prev');
      if (!S.canBackfill(dk, S.todayKey())) { el.textContent = '只能选最近 30 天，不能选未来'; return; }
      var day = state.days[dk];
      if (!day || (day.weightKg === null && day.bodyFatPct === null)) { el.textContent = '这天还没有记录，保存会新建'; return; }
      el.textContent = '这天已有：' +
        (day.weightKg !== null && day.weightKg !== undefined ? f1(day.weightKg) + ' kg' : '无体重') +
        (day.bodyFatPct !== null && day.bodyFatPct !== undefined ? ' · 体脂 ' + f1(day.bodyFatPct) + '%' : '');
    }
    q('#wt-date').addEventListener('input', upd);
    q('#wt-date').addEventListener('change', upd);
    upd();
  }

  /* ---- 方案 ---- */
  function openPlan() {
    var p = state.plan;
    var d = p[p.direction];
    openSheet('训练与饮食方案', '' +
      '<div class="fields">' +
        '<div class="mode-seg" id="pl-dir">' +
          '<button class="' + (p.direction === 'bulk' ? 'on' : '') + '" data-d="bulk">增肌</button>' +
          '<button class="' + (p.direction === 'cut' ? 'on' : '') + '" data-d="cut">减脂</button>' +
        '</div>' +
        '<div class="frow">' +
          '<label class="field">年龄<input type="number" id="pl-age" value="' + n0(p.age) + '"></label>' +
          '<label class="field">身高 cm<input type="number" id="pl-h" value="' + n0(p.heightCm) + '"></label>' +
        '</div>' +
        '<div class="frow">' +
          '<label class="field">体重 kg<input type="number" step="0.1" id="pl-w" value="' + f1(p.weightKg) + '"></label>' +
          '<label class="field">性别<select id="pl-sex"><option value="male"' + (p.sex === 'male' ? ' selected' : '') + '>男</option><option value="female"' + (p.sex === 'female' ? ' selected' : '') + '>女</option></select></label>' +
        '</div>' +
        '<div class="frow">' +
          '<label class="field">力训日消耗<input type="number" id="pl-lift" value="' + n0(p.liftKcal) + '"></label>' +
          '<label class="field">有氧日均<input type="number" id="pl-cardio" value="' + n0(p.cardioKcal) + '"></label>' +
        '</div>' +
        '<div class="frow">' +
          '<label class="field">蛋白质 g/kg<input type="number" step="0.1" id="pl-pro" value="' + f1(p.proteinPerKg) + '"></label>' +
          '<label class="field">饮水目标 ml<input type="number" id="pl-water" value="' + n0(p.waterMl) + '"></label>' +
        '</div>' +
        '<div class="frow">' +
          '<label class="field">脂肪 g<input type="number" id="pl-fat" value="' + n0(d.fatG) + '"></label>' +
          '<label class="field">碳水 g/kg 力训<input type="number" step="0.1" id="pl-ct" value="' + f1(d.carbTrain) + '"></label>' +
        '</div>' +
        '<label class="field">碳水 g/kg 休息<input type="number" step="0.1" id="pl-cr" value="' + f1(d.carbRest) + '"></label>' +
        '<button class="primary" data-act="plan-save">保存</button>' +
        '<div class="hint">改完立即重算目标。口径见 PRD §5，与 Excel 表 11 一致。</div>' +
      '</div>');

    Array.prototype.forEach.call(document.querySelectorAll('#pl-dir button'), function (b) {
      b.addEventListener('click', function () {
        p.direction = b.dataset.d;
        persist();
        openPlan();
      });
    });
  }

  /* ---- 备份 / 关于 ---- */

  function hasHealth() {
    return Object.keys(state.days).some(function (k) { return !!state.days[k].health; });
  }

  function openHealth() {
    var age = S.healthImportAge(state);
    var last = age === null ? '还没导入过'
      : (age <= 0 ? '今天导过' : age + ' 天前导过');
    openSheet('健康数据导入', '' +
      '<div class="fields">' +
        '<div class="hint">上次导入：<b>' + last + '</b>。' +
        '快捷指令每天往 iCloud Drive 的 <code>health.csv</code> 追加一行；想起来时选这个文件，一次补齐全部日期。' +
        '格式：<code>日期,活动能量,静息能量,步数,运动分钟</code></div>' +
        '<label class="primary file-btn">选择 CSV 文件（可多选）' +
          '<input type="file" id="h-file" multiple>' +
        '</label>' +
        '<label class="field">或粘贴文本<textarea id="h-text" rows="4" style="font:12px/1.5 ui-monospace,Menlo,monospace" placeholder="2026-11-13,412,1480,8342,35"></textarea></label>' +
        '<button class="ghost" data-act="health-import">导入粘贴的内容</button>' +
        '<div class="hint">按日期覆盖，重复导入不叠加；导入后这些天用「活动+静息」作为总消耗。</div>' +
      '</div>');

    /* 原生文件输入：iOS 上不能在页面外 new 一个 input 再 click，必须用页面里真实存在的 */
    var fi = q('#h-file');
    if (fi) {
      fi.addEventListener('change', function () {
        var files = Array.prototype.slice.call(fi.files || []);
        if (!files.length) return;
        var texts = new Array(files.length);
        var left = files.length;
        files.forEach(function (f, i) {
          var reader = new FileReader();
          reader.onload = function () {
            texts[i] = String(reader.result);
            if (--left === 0) importHealthText(texts.join('\n'));
          };
          reader.onerror = function () {
            if (--left === 0) importHealthText(texts.filter(Boolean).join('\n'));
          };
          reader.readAsText(f);
        });
      });
    }
  }

  function importHealthText(text) {
    var rows = S.parseHealth(text);
    if (!rows.length) { alert('没认出有效数据，检查格式'); return; }
    var lines = String(text).split(/\r?\n/).filter(function (l) {
      l = l.trim();
      return l && !/^date/i.test(l) && l.charAt(0) !== '#';
    }).length;
    var skipped = Math.max(0, lines - rows.length);
    var stats = S.importHealth(state, rows);
    var dates = rows.map(function (r) { return r.date; }).sort();
    persist();
    closeSheet();
    alert('新增 ' + stats.added + ' 天 · 更新 ' + stats.updated + ' 天' +
      (skipped ? ' · 跳过 ' + skipped + ' 行' : '') +
      '\n覆盖 ' + dates[0] + ' ~ ' + dates[dates.length - 1]);
  }

  function openBackup() {
    openSheet('数据备份与恢复', '' +
      '<div class="fields">' +
        '<div class="hint">上次备份：' + backupLabel() + '。数据存在本机浏览器里，换地址或清缓存会丢，建议每周导一次。</div>' +
        '<button class="primary" data-act="export-json">导出备份（JSON）</button>' +
        '<button class="ghost" data-act="export-csv">导出表格（CSV）</button>' +
        '<button class="ghost" data-act="import">从备份恢复（整份替换）</button>' +
        '<button class="ghost" data-act="merge">合并导入（只覆盖同一天）</button>' +
        '<button class="ghost danger" data-act="reset">清空全部数据</button>' +
      '</div>');
  }

  function openAbout() {
    var days = Object.keys(state.days).filter(function (k) { return !S.isEmptyDay(state.days[k]); }).length;
    var healthDays = Object.keys(state.days).filter(function (k) { return !!state.days[k].health; }).length;
    var lastHealth = Object.keys(state.days).filter(function (k) { return !!state.days[k].health; }).sort().pop();
    openSheet('关于', '' +
      '<div class="rows">' +
        '<div class="row"><span class="k">版本</span><span class="v">v' + S.VERSION + '</span></div>' +
        '<div class="row"><span class="k">有记录的天数</span><span class="v">' + days + ' 天</span></div>' +
        '<div class="row"><span class="k">食物档案</span><span class="v">' + (state.foods.length || 0) + ' 个</span></div>' +
        '<div class="row"><span class="k">健康数据</span><span class="v">' + (healthDays ? healthDays + ' 天 · 最近 ' + (lastHealth || '--') : '未导入') + '</span></div>' +
        '<div class="row"><span class="k">方案</span><span class="v">' + (state.plan.direction === 'bulk' ? '增肌' : '减脂') + ' · 午饭前练</span></div>' +
      '</div>' +
      '<div class="hint">按顿记营养、按总运动量记训练。计算口径与《健身饮食.xlsx》表 11 一致。</div>');
  }

  /* ---------------- 导出导入 ---------------- */
  function download(name, text, type) {
    var blob = new Blob([text], { type: type || 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 400);
  }
  function stamp() { return S.todayKey().replace(/-/g, ''); }

  function importFile(mergeMode) {
    var input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.addEventListener('change', function () {
      var file = input.files && input.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var data = JSON.parse(String(reader.result));
          state = mergeMode ? S.mergeState(state, data) : S.normalize(data);
          persist();
          closeSheet();
          alert((mergeMode ? '合并导入成功：' : '导入成功：') + Object.keys(data.days || {}).length + ' 天');
        } catch (e) { alert('导入失败：文件格式不对'); }
      };
      reader.readAsText(file);
    });
    input.click();
  }

  /* ---------------- 事件 ---------------- */
  document.addEventListener('click', function (e) {
    var tab = e.target.closest && e.target.closest('.tab');
    if (tab) { view = tab.dataset.view; render(); return; }

    if (e.target.classList && e.target.classList.contains('mask')) { closeSheet(); return; }

    var el = e.target.closest ? e.target.closest('[data-act]') : null;
    if (!el) return;
    var act = el.dataset.act;
    /* 只在真要写入时才创建当天记录，浏览历史日期不产生空记录 */
    var dayCache = null;
    function curDay() { if (!dayCache) dayCache = dayOf(cursor, true); return dayCache; }

    switch (act) {
      case 'close': closeSheet(); break;
      case 'toggle-train': curDay().train = !curDay().train; persist(); break;
      case 'reload': location.reload(); break;
      case 'cal-open': openHomeCalendar(); break;
      case 'pick-prev': pickMonth = new Date(pickMonth.getFullYear(), pickMonth.getMonth() - 1, 1); renderHomeCalendar(); break;
      case 'pick-next': pickMonth = new Date(pickMonth.getFullYear(), pickMonth.getMonth() + 1, 1); renderHomeCalendar(); break;
      case 'pick-day': {
        cursor = el.dataset.date;
        selDate = cursor;
        calMonth = S.parseKey(cursor);
        closeSheet(); render();
        break;
      }
      case 'pick-today': {
        cursor = S.todayKey();
        selDate = cursor;
        calMonth = S.parseKey(cursor);
        closeSheet(); render();
        break;
      }
      case 'toggle-dir': {
        state.plan.direction = state.plan.direction === 'bulk' ? 'cut' : 'bulk';
        persist();
        break;
      }
      case 'range': range = el.dataset.range; render(); break;
      case 'burn-view': burnView = el.dataset.bv; render(); break;
      case 'meal': openMeal(el.dataset.meal); break;
      case 'workout': openWorkout(); break;
      case 'water': openWater(); break;

      case 'meal-save':
        /* v4 起一餐由条目组成，不再有整餐手填 */
        break;

      case 'item-add': openFoodPicker(el.dataset.meal); break;
      case 'item-temp': openTempEditor(el.dataset.meal); break;
      case 'item-manual': openItemEditor(el.dataset.meal, null, null, true); break;
      case 'item-pick': openItemEditor(el.dataset.meal, el.dataset.id); break;
      case 'item-edit': openItemEditor(el.dataset.meal, null, el.dataset.idx); break;
      case 'back-meal': openMeal(el.dataset.meal); break;

      case 'item-mode': {
        editorMode = el.dataset.mode;
        Array.prototype.forEach.call(document.querySelectorAll('#it-seg button'), function (b) {
          b.classList.toggle('on', b.dataset.mode === editorMode);
        });
        if (q('#g-block')) q('#g-block').style.display = editorMode === 'grams' ? 'flex' : 'none';
        if (q('#m-block')) q('#m-block').style.display = editorMode === 'manual' ? 'flex' : 'none';
        break;
      }

      case 'g-scoop': {
        if (q('#g-grams')) { q('#g-grams').value = el.dataset.g; previewGrams(); }
        break;
      }
      case 'item-save': {
        var mid = el.dataset.meal;
        var idxAttr = el.dataset.idx;
        var dm = dayOf(cursor, true);
        var mm = dm.meals[mid] || (dm.meals[mid] = { items: [], note: '' });
        var isEdit = idxAttr !== '' && idxAttr !== undefined && idxAttr !== null;

        if (editorMode === 'manual') {
          var payload = {
            name: (q('#m-name') ? q('#m-name').value.trim() : ''),
            carbs: num(q('#m-carb') ? q('#m-carb').value : null) || 0,
            protein: num(q('#m-pro') ? q('#m-pro').value : null) || 0,
            fat: num(q('#m-fat') ? q('#m-fat').value : null) || 0,
            kcal: num(q('#m-kcal') ? q('#m-kcal').value : null)
          };
          if (isEdit) {
            var itm = mm.items[Number(idxAttr)];
            if (itm) S.setManualItem(itm, payload);
          } else {
            mm.items.push(S.manualItem(payload.name, payload));
          }
        } else {
          var grams = num(q('#g-grams') && q('#g-grams').value);
          if (grams === null || grams <= 0) { alert('先填这次吃了多少克'); break; }
          if (isEdit) {
            var it0 = mm.items[Number(idxAttr)];
            if (it0) S.recalcItem(it0, grams);
          } else {
            var fid = el.dataset.food;
            var fo = state.foods.filter(function (x) { return x.id === fid; })[0];
            if (!fo) { alert('这个食物已被删除'); break; }
            mm.items.push(S.makeItem(fo, grams));
            fo.lastUsedAt = new Date().toISOString();
          }
        }
        S.save(state); render(); openMeal(mid);
        break;
      }
      case 'temp-save': {
        var tmid = el.dataset.meal;
        var amount = num(q('#tp-amount') && q('#tp-amount').value);
        if (amount === null || amount <= 0) { alert('先填这次吃了多少'); break; }
        var tunit = (q('#tp-unit') && q('#tp-unit').value) === 'ml' ? 'ml' : 'g';
        var tname = ((q('#tp-name') && q('#tp-name').value) || '').trim();
        var tItem = S.tempItem(tname, {
          kcal: num(q('#tp-kcal').value) || 0,
          carbs: num(q('#tp-carb').value) || 0,
          protein: num(q('#tp-pro').value) || 0,
          fat: num(q('#tp-fat').value) || 0
        }, amount, tunit);
        if (q('#tp-save') && q('#tp-save').checked) {
          var nf = S.foodFromItem(tItem, tname || '临时');
          nf.lastUsedAt = new Date().toISOString();
          state.foods.push(nf);
          tItem.foodId = nf.id;
        }
        var tday = dayOf(cursor, true);
        var tmeal = tday.meals[tmid] || (tday.meals[tmid] = { items: [], note: '' });
        tmeal.items.push(tItem);
        S.save(state); render(); openMeal(tmid);
        break;
      }
      case 'item-del': {
        var dme = dayOf(cursor, true);
        var mm2 = dme.meals[el.dataset.meal];
        var delIdx = Number(el.dataset.idx);
        if (mm2 && mm2.items && mm2.items[delIdx]) {
          if (!confirm('删除「' + (mm2.items[delIdx].name || '这条记录') + '」？')) break;
          mm2.items.splice(delIdx, 1);
          S.save(state); render(); openMeal(el.dataset.meal);
        }
        break;
      }

      case 'food-new': openFood(); break;
      case 'food-edit': openFood(el.dataset.id); break;
      case 'food-save': {
        var fname = (q('#fd-name').value || '').trim();
        if (!fname) { alert('先填食物名称'); break; }
        var unit = q('#fd-unit').value;
        var energy = num(q('#fd-energy').value);
        var data = {
          name: fname,
          kcal100: energy === null ? 0 : (unit === 'kj' ? S.kjToKcal(energy) : energy),
          carbs100: num(q('#fd-carb').value) || 0,
          protein100: num(q('#fd-pro').value) || 0,
          fat100: num(q('#fd-fat').value) || 0,
          scoopG: num(q('#fd-scoop').value) || 0,
          scoopLabel: (q('#fd-scoopl').value || '勺').trim() || '勺'
        };
        var fid2 = el.dataset.id;
        if (fid2) {
          var fExist = state.foods.filter(function (x) { return x.id === fid2; })[0];
          if (fExist) Object.assign(fExist, data);
        } else {
          state.foods.push(Object.assign(S.newFood(), data));
        }
        persist(); closeSheet();
        break;
      }
      case 'food-del': {
        if (!confirm('删除这个食物？已经记过的历史不受影响。')) break;
        var fdel = el.dataset.id;
        state.foods = state.foods.filter(function (x) { return x.id !== fdel; });
        persist(); closeSheet();
        break;
      }

      case 'workout-save': {
        var a = S.ACTIVITIES.filter(function (x) { return x.id === q('#t-act').value; })[0] || S.ACTIVITIES[0];
        var min = num(q('#t-min').value) || 0;
        curDay().lift = { kcal: num(q('#t-lift').value) || 0, volume: num(q('#t-vol').value) || 0, note: '' };
        curDay().cardio = min ? { act: a.id, minutes: min, kcal: Math.round(a.rate * Number(state.plan.weightKg) * (min / 60)) } : null;
        persist(); closeSheet();
        break;
      }
      case 'workout-clear': curDay().lift = null; curDay().cardio = null; persist(); closeSheet(); break;

      case 'water-add': curDay().waterMl = (curDay().waterMl || 0) + Number(el.dataset.ml); persist(); closeSheet(); break;
      case 'water-custom': {
        var ml = num(q('#water-ml') && q('#water-ml').value);
        if (ml) { curDay().waterMl = (curDay().waterMl || 0) + ml; persist(); closeSheet(); }
        break;
      }
      case 'water-reset': curDay().waterMl = 0; persist(); closeSheet(); break;

      case 'save-weight': {
        var kg = num(q('#w-input') && q('#w-input').value);
        if (kg !== null) { curDay().weightKg = kg; state.plan.weightKg = kg; persist(); }
        break;
      }
      case 'weight-sheet': openWeightSheet(); break;
      case 'weight-save': {
        var wk = q('#wt-date').value;
        if (!S.canBackfill(wk, S.todayKey())) { alert('日期只能选最近 30 天'); break; }
        var wkg = num(q('#wt-kg').value);
        var wfat = num(q('#wt-fat').value);
        var wday = dayOf(wk, true);
        if (wkg !== null) wday.weightKg = wkg;
        if (wfat !== null) wday.bodyFatPct = wfat;
        if (wk === S.todayKey() && wkg !== null) state.plan.weightKg = wkg;
        persist(); closeSheet();
        break;
      }

      case 'cal-prev': calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() - 1, 1); render(); break;
      case 'cal-next': calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1); render(); break;
      case 'cal-day': selDate = el.dataset.date; cursor = selDate; render(); break;
      case 'deficit-day': {
        selDate = el.dataset.date;
        cursor = selDate;
        calMonth = S.parseKey(selDate);
        render();
        break;
      }
      case 'def-detail': openDeficitDetail(); break;
      case 'def-day': {
        selDate = el.dataset.date;
        cursor = selDate;
        calMonth = S.parseKey(selDate);
        closeSheet(); render();
        break;
      }
      case 'open-day': view = 'today'; cursor = selDate; render(); break;

      case 'plan': openPlan(); break;
      case 'plan-save': {
        var p = state.plan;
        p.age = num(q('#pl-age').value) || p.age;
        p.heightCm = num(q('#pl-h').value) || p.heightCm;
        p.weightKg = num(q('#pl-w').value) || p.weightKg;
        p.sex = q('#pl-sex').value;
        p.liftKcal = num(q('#pl-lift').value) || 0;
        p.cardioKcal = num(q('#pl-cardio').value) || 0;
        p.proteinPerKg = num(q('#pl-pro').value) || 1.9;
        p.waterMl = num(q('#pl-water').value) || 2000;
        var dd = p[p.direction];
        dd.fatG = num(q('#pl-fat').value) || dd.fatG;
        dd.carbTrain = num(q('#pl-ct').value) || dd.carbTrain;
        dd.carbRest = num(q('#pl-cr').value) || dd.carbRest;
        persist(); closeSheet();
        break;
      }

      case 'health': openHealth(); break;
      case 'health-import': importHealthText(q('#h-text').value || ''); break;
      case 'backup': openBackup(); break;
      case 'about': openAbout(); break;

      case 'export-json':
        state.lastBackupAt = new Date().toISOString();
        S.save(state);
        download('最好的我-备份-' + stamp() + '.json', JSON.stringify(state, null, 2));
        render();
        break;
      case 'export-csv':
        download('最好的我-' + stamp() + '.csv', '\ufeff' + S.toCsv(state), 'text/csv');
        break;
      case 'import': importFile(false); break;
      case 'merge': importFile(true); break;
      case 'reset':
        if (confirm('确定清空全部数据？建议先导出备份。')) { state = S.emptyState(); persist(); closeSheet(); }
        break;
    }
  });

  document.addEventListener('input', function (e) {
    if (e.target.id === 'conv-kcal') {
      var v = Number(e.target.value);
      q('#conv-kj').value = v ? (v * 4.184).toFixed(0) : '';
    } else if (e.target.id === 'conv-kj') {
      var v2 = Number(e.target.value);
      q('#conv-kcal').value = v2 ? (v2 / 4.184).toFixed(0) : '';
    } else if (e.target.id === 'food-q') {
      filterFoodRows();
    } else if (e.target.id === 'fp-q') {
      filterPickRows();
    } else if (e.target.id === 'm-kcal') {
      e.target.dataset.dirty = '1';
      previewManual(true);
    } else if (['m-carb', 'm-pro', 'm-fat'].indexOf(e.target.id) >= 0) {
      previewManual(true);
    }
  });

  window.ZGHDBug = {
    getState: function () { return state; },
    setState: function (s) { state = s; S.save(state); render(); },
    go: function (v, key) { if (key) cursor = key; view = v; render(); }
  };

  render();
})();
