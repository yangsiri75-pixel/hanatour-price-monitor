(() => {
  "use strict";

  const format = new Intl.NumberFormat("ko-KR");
  const weekdays = "일월화수목금토";
  const sourcePage = "https://hope.hanatour.com/trp/pkg/CHPC0PKG0200M200?pkgCd={code}";
  const historyFilters = new Map();

  function safe(value) {
    const escaped = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
    return String(value ?? "").replace(/[&<>"']/g, character => escaped[character]);
  }

  function won(value) {
    return Number.isFinite(value) ? format.format(value) + "원" : "미제공";
  }

  function dateText(day) {
    if (!/^\d{8}$/.test(day)) return "날짜 미제공";
    const year = day.slice(0, 4);
    const month = Number(day.slice(4, 6));
    const date = Number(day.slice(6, 8));
    const weekday = weekdays[new Date(Date.UTC(Number(year), month - 1, date)).getUTCDay()];
    return year + ". " + month + ". " + date + ". (" + weekday + ")";
  }

  function clockText(value) {
    return /^\d{4}$/.test(value) ? value.slice(0, 2) + ":" + value.slice(2) : "";
  }

  function status(value) {
    return value === true || value === "Y" ? "출발확정" :
      value === false || value === "N" ? "미확정" : "미제공";
  }

  function seats(remaining, total) {
    if (!Number.isFinite(remaining)) return "미제공";
    return format.format(remaining) + (Number.isFinite(total) ? " / " + format.format(total) + "석" : "석");
  }

  function expand(data, series) {
    const samples = [];
    for (const [start, end, adult, child, infant, remaining, total, confirmed, code] of series?.points ?? []) {
      for (let index = start; index <= end; index++) {
        const run = data.runs[index];
        const time = Date.parse(run.replace(" ", "T") + "+09:00");
        samples.push({ index, run, time, adult, child, infant, remaining, total, confirmed, code });
      }
    }
    return samples;
  }

  function trend(samples) {
    const values = samples.filter(sample => Number.isFinite(sample.adult) && Number.isFinite(sample.time));
    if (!values.length) return '<p class="muted">성인가 수집 기록이 없습니다.</p>';
    const min = Math.min(...values.map(sample => sample.adult));
    const max = Math.max(...values.map(sample => sample.adult));
    const first = values[0], last = values[values.length - 1];
    const width = 380, left = 5, right = width - 8, top = 10, bottom = 58;
    const x = sample => first.time === last.time ? (left + right) / 2 :
      left + (sample.time - first.time) / (last.time - first.time) * (right - left);
    const y = value => min === max ? (top + bottom) / 2 : bottom - (value - min) / (max - min) * (bottom - top);
    let previous = null;
    const lines = [];
    for (const sample of values) {
      const newSegment = !previous || sample.index !== previous.index + 1 || sample.time - previous.time > 2 * 86400000;
      if (newSegment) lines.push([]);
      const line = lines[lines.length - 1];
      // A fare changes when it is observed. A step avoids implying intermediate prices.
      if (line.length) line.push([x(sample), y(previous.adult)]);
      line.push([x(sample), y(sample.adult)]);
      previous = sample;
    }
    const marks = lines.map(line => {
      if (line.length === 1) {
        return '<circle cx="' + line[0][0].toFixed(2) + '" cy="' + line[0][1].toFixed(2) + '" r="3.5" fill="currentColor"/>';
      }
      const coords = line.map(([px, py]) => px.toFixed(2) + "," + py.toFixed(2)).join(" ");
      return '<polyline points="' + coords + '" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/>';
    }).join("");
    const range = min === max ? "전 기간 " + won(min) : "최저 " + won(min) + " · 최고 " + won(max);
    const description = first.run + "부터 " + last.run + "까지, " + range + ". 수집별 값은 아래 표에서 확인할 수 있습니다.";
    const interval = first.run.slice(0, 10) + " ~ " + last.run.slice(0, 10);
    const gap = lines.length > 1 ? '<small class="muted">수집 기록이 끊긴 구간은 선을 비워 두었습니다.</small>' : "";
    return '<figure class="detail-chart"><figcaption><strong>성인가 추이</strong><small>' + range + '</small></figcaption>' +
      '<svg viewBox="0 0 380 68" width="100%" role="img" aria-label="' + safe(description) + '">' +
      '<path d="M5 10 H372 M5 34 H372 M5 58 H372" stroke="currentColor" opacity=".14" fill="none"/>' +
      marks + '</svg><small class="chart-range">' + safe(interval) + '</small>' + gap + '</figure>';
  }

  function officialLink(data, code) {
    if (!code) return "";
    try {
      const link = new URL((data.productPageUrl || sourcePage).replace("{code}", encodeURIComponent(code)));
      if (link.protocol !== "https:" || !/(^|\.)hanatour\.com$/i.test(link.hostname)) return "";
      return '<a class="detail-link" href="' + safe(link.href) + '" target="_blank" rel="noopener noreferrer">하나투어 상품 보기<span class="sr-only"> (새 창)</span></a>';
    } catch {
      return "";
    }
  }

  function render(data, product, day, selectedRow) {
    const target = document.getElementById("detailContent");
    const current = product?.dates?.[day];
    const series = product?.history?.[day];
    if (!current && !series && !selectedRow) {
      target.innerHTML = '<p class="muted">목록에서 출발일을 선택하세요.</p>';
      return;
    }
    const samples = expand(data, series);
    const lastSample = samples[samples.length - 1];
    const record = selectedRow || current || lastSample;
    const archived = record.archived === true || !current;
    const asOf = record.asOf || lastSample?.run;
    const lastSeen = archived ? '<p class="detail-meta"><strong>마지막 확인 ' +
      (asOf ? safe(asOf) + ' KST' : '시각 미제공') +
      '</strong><br>가격과 좌석은 이 출발일이 마지막으로 조회됐을 때의 기록입니다.</p>' : "";
    const fields = [
      ["아동가", won(record.child)], ["유아가", won(record.infant)],
      ["잔여 / 전체 좌석", seats(record.remaining, record.seats ?? record.total)],
      ["출발 상태", status(record.confirmed)]
    ];
    const departTime = clockText(current?.departTime), arriveTime = clockText(current?.arriveTime);
    if (departTime) fields.push(["출발 시각", departTime]);
    if (current?.arriveDay) fields.push(["귀착 일정", dateText(current.arriveDay) + (arriveTime ? " " + arriveTime : "")]);
    target.innerHTML = '<h3 class="detail-date">' + safe(dateText(day)) + '</h3>' + lastSeen +
      '<p class="detail-price"><small>' + (archived ? "당시 성인 1인" : "성인 1인") + '</small> <strong>' +
      won(record.adult) + '</strong></p><dl class="detail-grid">' +
      fields.map(([label, value]) => '<div><dt>' + label + '</dt><dd>' + safe(value) + '</dd></div>').join("") + '</dl>' +
      trend(samples) + (samples.length ? '<details class="detail-observations"><summary>수집 기록 ' +
      format.format(samples.length) + '회 보기</summary><div class="observation-scroll"></div></details>' : "") +
      (archived ? "" : officialLink(data, record.code));
    const disclosure = target.querySelector(".detail-observations");
    disclosure?.addEventListener("toggle", () => {
      const container = disclosure.querySelector(".observation-scroll");
      if (!disclosure.open || container.firstChild) return;
      const rows = samples.slice().reverse().map(sample =>
        '<tr><th scope="row">' + safe(sample.run) + '</th><td>' + won(sample.adult) + '</td><td>' +
        seats(sample.remaining, sample.total) + '</td><td>' + status(sample.confirmed) + '</td></tr>').join("");
      container.innerHTML = '<table><caption class="sr-only">출발일별 수집 관측값. 수집 시각은 한국시간입니다.</caption>' +
        '<thead><tr><th scope="col">수집 시각 (KST)</th><th scope="col">성인가</th><th scope="col">잔여석</th><th scope="col">출발 상태</th></tr></thead><tbody>' +
        rows + '</tbody></table>';
    });
  }

  function movement(old, value) {
    if (!Number.isFinite(old) || !Number.isFinite(value)) return safe(won(old) + " → " + won(value));
    const delta = value - old;
    const tone = delta < 0 ? "price-down" : "price-up";
    return safe(won(old)) + ' → <b>' + safe(won(value)) + '</b> <small class="' + tone + '">' +
      (delta < 0 ? "인하 " : "인상 ") + safe(won(Math.abs(delta))) + '</small>';
  }

  function infoText(event) {
    if (event.field === "depFixYn") return "출발 상태 " + status(event.old) + " → " + status(event.new);
    if (event.field === "remaSeatCnt") {
      const seatCount = value => Number.isFinite(value) ? format.format(value) + "석" : "미제공";
      return "잔여석 " + seatCount(event.old) + " → " + seatCount(event.new);
    }
    return safe(event.field) + " " + safe(event.old ?? "미제공") + " → " + safe(event.new ?? "미제공");
  }

  function recentForProduct(data, product) {
    const source = data.latestChanges;
    const latestProducts = Object.keys(source.products || {});
    const groups = {};
    const lastIndex = data.runs.length - 1;
    for (const type of ["price_changes", "new_dates", "removed_dates", "info_changes"]) {
      const rows = source[type] || [];
      if (latestProducts.length === 1) {
        groups[type] = latestProducts[0] === product.id ? rows : [];
        continue;
      }
      if (rows.every(row => row.product)) {
        groups[type] = rows.filter(row => row.product === product.id);
        continue;
      }
      // Earlier collector versions dropped product IDs from the latest summary.
      // Rebuild those entries from the selected product's two actual observations.
      if (type !== "info_changes") {
        const key = {price_changes: "prices", new_dates: "added", removed_dates: "removed"}[type];
        groups[type] = data.events[key].filter(e => e.product === product.id && e.run === lastIndex && !e.gap)
          .map(e => ({depDay: e.day, old: e.old, new: e.new, adtAmt: e.adult}));
        continue;
      }
      groups[type] = [];
      for (const day of Object.keys(product.dates)) {
        const spans = product.history[day]?.points || [];
        const before = spans.find(p => p[0] <= lastIndex - 1 && p[1] >= lastIndex - 1);
        const after = spans[spans.length - 1];
        if (!before || !after) continue;
        for (const [field, column] of [["remaSeatCnt", 5], ["depFixYn", 7]]) {
          if (before[column] !== after[column]) {
            groups[type].push({depDay: day, field, old: before[column], new: after[column]});
          }
        }
      }
    }
    return groups;
  }

  function latestSummary(data, product) {
    const groups = recentForProduct(data, product);
    const labels = {price_changes: "성인가 변동", new_dates: "출발일 추가", removed_dates: "출발일 제외", info_changes: "좌석·상태 변경"};
    const prior = data.runs[data.runs.length - 2];
    const period = (prior ? "직전 수집 " + prior + " / " : "") + "이번 수집 " + data.runAt + " (한국시간)";
    return '<p class="history-period">' + safe(period) + '</p>' + Object.entries(labels).map(([key, label]) => {
      const entries = groups[key];
      const head = '<span>' + label + '</span> <strong>' + format.format(entries.length) + '건</strong>';
      if (!entries.length) return '<div class="change-group change-zero">' + head + '</div>';
      const rows = entries.map(event => {
        const value = key === "info_changes" ? infoText(event) :
          key === "price_changes" ? movement(event.old, event.new) : won(event.adtAmt);
        return '<li><b>' + safe(dateText(event.depDay)) + '</b> ' + value + '</li>';
      }).join("");
      return '<details class="change-group"><summary>' + head + '</summary><ul>' + rows + '</ul></details>';
    }).join("");
  }

  function cumulative(data, product, limit) {
    const target = document.getElementById("historyList");
    const active = historyFilters.get(product.id) || "prices";
    const categories = {prices: "성인가 변동", added: "출발일 추가", removed: "출발일 제외"};
    const entries = data.events[active].filter(event => event.product === product.id)
      .sort((a, b) => b.run - a.run || a.day.localeCompare(b.day));
    const shown = entries.slice(0, limit);
    target.innerHTML = '<div class="history-filter"><label>변동 종류 <select>' +
      Object.entries(categories).map(([key, name]) => '<option value="' + key + '"' +
        (key === active ? ' selected' : '') + '>' + name + '</option>').join("") +
      '</select></label><span aria-live="polite">총 ' + format.format(entries.length) + '건 중 ' +
      format.format(shown.length) + '건</span></div><div class="history-records">' +
      (shown.length ? shown.map(event => {
        const detail = active === "prices" ? movement(event.old, event.new) : "성인가 " + won(event.adult);
        const gap = event.gap ? '<small>직전 관측과 비교 · 중간 ' + format.format(event.gap) + '회 미관측</small>' : "";
        return '<article class="change-record"><span class="change-when">' + safe(data.runs[event.run]) +
          ' KST</span><strong class="change-day">' + safe(dateText(event.day)) + ' 출발</strong>' +
          '<span class="change-values">' + detail + gap + '</span></article>';
      }).join("") : '<p class="history-empty">기록된 ' + categories[active] + '이 없습니다.</p>') + '</div>';
    target.querySelector("select").addEventListener("change", event => {
      historyFilters.set(product.id, event.target.value);
      cumulative(data, product, limit);
      target.querySelector("select").focus({ preventScroll: true });
    });
    const more = document.getElementById("historyMore");
    more.hidden = shown.length >= entries.length;
    more.setAttribute("aria-label", "이전 " + categories[active] + " 더 보기");
  }

  function history(data, product, limit = 12) {
    const target = document.getElementById("lastChanges");
    if (!product) {
      target.textContent = "선택한 상품이 없습니다.";
      delete target.dataset.lastResult;
      document.getElementById("historyList").replaceChildren();
      document.getElementById("historyMore").hidden = true;
      return;
    }
    const lastResult = JSON.stringify([product.id, data.runAt]);
    if (target.dataset.lastResult !== lastResult) {
      target.innerHTML = latestSummary(data, product);
      target.dataset.lastResult = lastResult;
    }
    cumulative(data, product, limit);
  }

  function csvCell(value) {
    if (value === null || value === undefined) return "";
    let cell = String(value);
    if (typeof value === "string" && /^[=+\-@\t\r\n]/.test(cell)) cell = "'" + cell;
    return /[",\r\n]/.test(cell) ? '"' + cell.replace(/"/g, '""') + '"' : cell;
  }

  function downloadCSV(data) {
    const header = "run_at,product_id,depDay,saleProdCd,adtAmt,chdAmt,infAmt,remaSeatCnt,seatCnt,depFixYn,bkngStatCd";
    const byRun = data.runs.map(() => []);
    for (const product of data.products) {
      for (const day of Object.keys(product.history).sort()) {
        for (const [first, last, adult, child, infant, remaining, total, confirmed, code, booking] of product.history[day].points) {
          const flag = confirmed === true ? "Y" : confirmed === false ? "N" : "";
          const columns = [product.id, day, code, adult, child, infant, remaining, total, flag, booking];
          const suffix = columns.map(csvCell).join(",");
          for (let run = first; run <= last; run++) {
            byRun[run].push(csvCell(data.runs[run]) + "," + suffix);
          }
        }
      }
    }
    const csv = [header, ...byRun.map(lines => lines.join("\r\n"))].join("\r\n") + "\r\n";
    const blob = new Blob(["\uFEFF", csv], {type: "text/csv;charset=utf-8"});
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const stamp = String(data.runAt).replace(/[^0-9]/g, "").slice(0, 12);
    link.href = objectUrl;
    link.download = "hanatour-history" + (stamp ? "-" + stamp : "") + ".csv";
    document.body.append(link);
    try {
      link.click();
    } finally {
      link.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    }
  }

  window.HanaDetail = {render, history, downloadCSV};
})();
