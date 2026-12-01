(() => {
  "use strict";

  const get = (id) => document.getElementById(id);
  const format = new Intl.NumberFormat("ko-KR");
  const week = [..."일월화수목금토"];
  const pageSize = 8;
  const mainProduct = "fukuoka-beppu-yufuin-4d";
  const state = { data: null, product: null, rows: {}, deltas: new Map(), view: "table", day: null, page: 0,
    calendarMonth: "", past: false, historyLimit: 5 };

  function element(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value !== undefined) node.textContent = value;
    return node;
  }
  function todayKST() {
    return new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10).replaceAll("-", "");
  }
  function dateOf(day) {
    return new Date(Date.UTC(+day.slice(0, 4), +day.slice(4, 6) - 1, +day.slice(6)));
  }
  const monthLabel = (month) => month.slice(0, 4) + "년 " + Number(month.slice(4)) + "월";
  const shortDay = (day) => Number(day.slice(4, 6)) + "월 " + Number(day.slice(6)) + "일";
  const fullDay = (day) => day.slice(0, 4) + "년 " + shortDay(day) + " (" + week[dateOf(day).getUTCDay()] + ")";
  const amount = (value) => Number.isFinite(value) ? format.format(value) + "원" : "가격 미표시";
  function button(label, action, className) {
    const item = element("button", className, label);
    item.type = "button";
    item.addEventListener("click", action);
    return item;
  }
  function addOption(select, value, label) {
    select.add(new Option(label, value));
  }
  function displayStatus(row) {
    if (row.archived) return ["과거 기록", "pending"];
    if (row.confirmed === true) return ["출발확정", "confirmed"];
    if (row.confirmed === false) return ["미확정", "pending"];
    return ["확인 필요", "pending"];
  }
  function currentDays() {
    const today = todayKST();
    return Object.keys(state.rows).filter(day => state.past || (day >= today && !state.rows[day].archived)).sort();
  }
  function updateMonths() {
    const select = get("monthFilter");
    const previous = select.value;
    select.replaceChildren();
    addOption(select, "", "전체 월");
    const months = [...new Set(currentDays().map(day => day.slice(0, 6)))];
    months.forEach(month => addOption(select, month, monthLabel(month)));
    if (months.includes(previous)) select.value = previous;
  }
  function filteredDays() {
    const month = get("monthFilter").value;
    const status = get("statusFilter").value;
    const rows = state.rows;
    const days = currentDays().filter(day => {
      const item = rows[day];
      return day.startsWith(month) && (status !== "confirmed" || (!item.archived && item.confirmed === true)) &&
        (status !== "available" || (!item.archived && item.remaining > 0)) &&
        (status !== "changed" || state.deltas.has(day));
    });
    const order = get("sortOrder").value;
    if (order !== "date" && state.view === "table") {
      const sign = order === "price-asc" ? 1 : -1;
      days.sort((a, b) => {
        const x = rows[a].adult, y = rows[b].adult;
        if (!Number.isFinite(x)) return Number.isFinite(y) ? 1 : a.localeCompare(b);
        if (!Number.isFinite(y)) return -1;
        return sign * (x - y) || a.localeCompare(b);
      });
    }
    return days;
  }
  function updateSummary() {
    const { data, product } = state;
    const dates = Object.keys(product.dates).filter(day => day >= todayKST()).sort();
    const priced = dates.filter(day => Number.isFinite(product.dates[day].adult))
      .sort((a, b) => product.dates[a].adult - product.dates[b].adult);
    const cheapest = priced[0];
    get("kpiMin").textContent = cheapest ? amount(product.dates[cheapest].adult) : "—";
    if (cheapest) {
      const same = priced.filter(day => product.dates[day].adult === product.dates[cheapest].adult).length;
      get("kpiMinNote").textContent = shortDay(cheapest) + " 출발" + (same > 1 ? " 외 " + (same - 1) + "일" : "");
    } else get("kpiMinNote").textContent = "예정된 출발일의 가격 정보 없음";
    get("kpiDates").textContent = dates.length + "개";
    get("kpiDatesNote").textContent = dates.length ? shortDay(dates[0]) + " ~ " + shortDay(dates.at(-1)) + " 출발 예정" : "오늘 이후 출발일 없음";
    const latest = data.runs.length - 1;
    const latestPrices = data.events.prices.filter(event =>
      event.product === product.id && event.run === latest && event.gap === 0);
    get("kpiChanges").textContent = latestPrices.length + "건";
    get("kpiChangesNote").textContent = latestPrices.length ?
      "인상 " + latestPrices.filter(event => event.new > event.old).length + "건 · 인하 " +
      latestPrices.filter(event => event.new < event.old).length + "건" : "직전 수집과 비교한 성인가";
  }
  function chooseDay(day, focusId) {
    state.day = day;
    renderListing();
    if (matchMedia("(max-width: 780px)").matches) {
      get("detailPanel").focus({ preventScroll: true });
      get("detailPanel").scrollIntoView({ block: "start" });
    } else if (focusId) get(focusId)?.focus({ preventScroll: true });
  }
  function renderTable(days) {
    const body = get("departureRows");
    const rows = days.map(day => {
      const row = state.rows[day], tr = element("tr");
      if (day === state.day) tr.classList.add("selected");
      const pickId = "list-" + day;
      const dayButton = button(shortDay(day) + " (" + week[dateOf(day).getUTCDay()] + ")",
        () => chooseDay(day, pickId), "row-pick");
      dayButton.id = pickId;
      dayButton.setAttribute("aria-label", fullDay(day) + " 상세");
      dayButton.setAttribute("aria-pressed", String(day === state.day));
      const dateCell = element("td"), statusCell = element("td");
      dateCell.append(dayButton);
      const [status, tone] = displayStatus(row);
      statusCell.append(element("span", "tag " + tone, status));
      const priceCell = element("td", "price", amount(row.adult));
      if (state.deltas.has(day)) {
        const delta = state.deltas.get(day);
        priceCell.append(element("small", "fare-change " + (delta > 0 ? "up" : "down"),
          (delta > 0 ? "인상 " : "인하 ") + format.format(Math.abs(delta)) + "원"));
      }
      tr.append(dateCell, priceCell,
        element("td", "seats", row.archived ? "—" : Number.isFinite(row.remaining) ? row.remaining + "석" : "미표시"), statusCell);
      tr.addEventListener("click", event => {
        if (!dayButton.contains(event.target)) chooseDay(day, pickId);
      });
      return tr;
    });
    body.replaceChildren(...rows);
  }
  function renderCalendar(days) {
    const host = get("calendarView");
    host.replaceChildren();
    if (!state.calendarMonth || !days.length) return;
    const month = state.calendarMonth;
    const panel = element("div", "calendar-month");
    panel.append(element("h3", "", monthLabel(month)));
    const grid = element("div", "calendar-grid");
    week.forEach(label => grid.append(element("span", "weekday", label)));
    const weekDay = dateOf(month + "01").getUTCDay();
    for (let i = 0; i < weekDay; i++) grid.append(element("span", "cal-blank"));
    const count = new Date(Date.UTC(+month.slice(0, 4), +month.slice(4), 0)).getUTCDate();
    const selectedDays = new Set(days);
    const prices = days.map(day => state.rows[day].adult).filter(Number.isFinite);
    const min = Math.min(...prices);
    for (let n = 1; n <= count; n++) {
      const day = month + String(n).padStart(2, "0");
      if (!selectedDays.has(day)) {
        grid.append(element("span", "calendar-day unavailable", String(n)));
        continue;
      }
      const row = state.rows[day], price = row.adult, id = "cal-" + day;
      const dayButton = button("", () => chooseDay(day, id), "calendar-day");
      dayButton.id = id;
      dayButton.classList.toggle("selected", day === state.day);
      dayButton.classList.toggle("low", price === min);
      dayButton.classList.toggle("archived", Boolean(row.archived));
      dayButton.setAttribute("aria-pressed", String(day === state.day));
      dayButton.setAttribute("aria-label", fullDay(day) + " " + amount(price) + (row.archived ? " · 과거 관측가" : "") + (price === min ? " · 표시된 출발일 중 월 최저가" : ""));
      dayButton.append(element("b", "", String(n)),
        element("span", "cal-price", Number.isFinite(price) ? format.format(price / 10000) : "—"));
      grid.append(dayButton);
    }
    panel.append(grid, element("p", "calendar-note", "성인 1인 · 만원 단위 · 밑줄은 표시된 출발일 중 월 최저가" +
      (days.some(day => state.rows[day].archived) ? " · 점선은 과거 기록" : "")));
    host.append(panel);
  }
  function pager(index, count, isCalendar, move) {
    const host = get("pagination");
    host.replaceChildren();
    if (count <= 1) return;
    const name = isCalendar ? "월" : "페이지";
    const navigate = (which, delta, target) => {
      const b = button(which, () => { move(index + delta); get(target)?.focus({ preventScroll: true }); }, "page-button");
      b.id = target;
      b.setAttribute("aria-label", which + " " + name);
      b.disabled = index + delta < 0 || index + delta >= count;
      return b;
    };
    host.append(navigate("이전", -1, "prevPage"), element("span", "page-current", (index + 1) + " / " + count),
      navigate("다음", 1, "nextPage"));
  }
  function renderListing() {
    const days = filteredDays(), isCalendar = state.view === "calendar";
    get("tableView").hidden = isCalendar || !days.length;
    get("calendarView").hidden = !isCalendar || !days.length;
    get("sortOrder").closest("label").hidden = isCalendar;
    get("noResults").hidden = Boolean(days.length);
    get("viewCalendar").setAttribute("aria-pressed", String(isCalendar));
    get("viewTable").setAttribute("aria-pressed", String(!isCalendar));
    let visible;
    if (isCalendar) {
      const months = [...new Set(days.map(day => day.slice(0, 6)))];
      if (!months.includes(state.calendarMonth)) state.calendarMonth = months[0] || "";
      visible = days.filter(day => day.startsWith(state.calendarMonth));
      pager(months.indexOf(state.calendarMonth), months.length, true, index => {
        state.calendarMonth = months[index]; renderListing();
      });
    } else {
      const pages = Math.ceil(days.length / pageSize);
      state.page = Math.max(0, Math.min(state.page, pages - 1));
      visible = days.slice(state.page * pageSize, (state.page + 1) * pageSize);
      pager(state.page, pages, false, index => { state.page = index; renderListing(); });
    }
    if (!visible.includes(state.day)) state.day = visible[0] || null;
    if (isCalendar) renderCalendar(visible); else renderTable(visible);
    get("resultCount").textContent = isCalendar && days.length ? "이달 " + visible.length + "개 출발일" : "출발일 " + days.length + "개";
    if (state.day) window.HanaDetail.render(state.data, state.product, state.day, state.rows[state.day]);
    else get("detailContent").replaceChildren(element("p", "empty", "표시할 출발일이 없습니다."));
  }
  function changeView(view) {
    if (state.view === view) return;
    state.view = view;
    if (view === "calendar") state.calendarMonth = state.day?.slice(0, 6) || "";
    else state.page = Math.max(0, Math.floor(filteredDays().indexOf(state.day) / pageSize));
    renderListing();
  }
  function showFreshness(runAt) {
    get("runTime").textContent = runAt.replaceAll("-", ".") + " KST";
    const hours = (Date.now() - Date.parse(runAt.replace(" ", "T") + ":00+09:00")) / 3600000;
    const stale = hours >= 24;
    get("sourceStatus").textContent = stale ? "수집 지연 · " + Math.floor(hours / 24) + "일 경과" : "최근 24시간 내 수집";
    get("sourceStatus").dataset.tone = stale ? "warn" : "ok";
  }
  function renderProduct(id) {
    state.product = state.data.products.find(p => p.id === id) || state.data.products[0];
    state.rows = { ...state.product.dates };
    for (const [day, series] of Object.entries(state.product.history)) {
      if (state.rows[day]) continue;
      const last = series.points.at(-1);
      state.rows[day] = { archived: true, asOf: state.data.runs[last[1]], adult: last[2], child: last[3],
        infant: last[4], remaining: last[5], seats: last[6], confirmed: last[7], code: last[8], booking: last[9] };
    }
    state.deltas = new Map(state.data.events.prices.filter(event =>
      event.product === state.product.id && event.run === state.data.runs.length - 1 && event.gap === 0
    ).map(event => [event.day, event.new - event.old]));
    state.historyLimit = 5;
    state.page = 0;
    if (state.product.id !== mainProduct) get("productName").textContent = state.product.label;
    else get("productName").textContent = "후쿠오카·벳부·유후인 4일";
    get("productMeta").hidden = state.product.id !== mainProduct;
    document.querySelector(".route-art").hidden = state.product.id !== mainProduct;
    document.querySelector(".route-origin").hidden = state.product.id !== mainProduct;
    updateMonths();
    updateSummary();
    renderListing();
    window.HanaDetail.history(state.data, state.product, state.historyLimit);
  }
  function load(data) {
    if (!data?.runs?.length || !data.products?.length || !data.runAt || !data.events?.prices) {
      throw new Error("저장된 수집본을 읽을 수 없습니다.");
    }
    const id = state.product?.id || data.products[0].id;
    state.data = data;
    const select = get("productSelect");
    select.replaceChildren();
    data.products.forEach(p => addOption(select, p.id, p.label));
    get("productPicker").hidden = data.products.length < 2;
    select.value = id;
    showFreshness(data.runAt);
    renderProduct(select.value);
    get("departures").inert = false;
    get("history").inert = false;
  }
  function message(value) {
    get("loadMessage").textContent = value;
    get("loadMessage").hidden = !value;
  }
  function reload() {
    const control = get("refreshBtn");
    control.disabled = true;
    message("저장된 수집본을 다시 확인하는 중입니다.");
    const oldData = state.data, script = document.createElement("script");
    const finish = () => { clearTimeout(timer); script.remove(); control.disabled = false; };
    const fail = () => {
      script.onload = script.onerror = null;
      finish();
      message(oldData ? "새 수집본을 불러오지 못해 기존 기록을 표시합니다." : "수집본을 불러오지 못했습니다. 연결을 확인하고 다시 불러오세요.");
    };
    const timer = setTimeout(fail, 12000);
    script.src = "data-source.js?refresh=" + Date.now();
    script.onerror = fail;
    script.onload = () => {
      try {
        load(window.HANA_DATA);
        message(oldData?.runAt === state.data.runAt ? "확인했습니다. 표시 중인 기록이 마지막 수집본입니다." : "새 수집본을 불러왔습니다.");
        finish();
      } catch { fail(); }
    };
    document.head.append(script);
  }
  const includePast = element("label", "past-filter");
  const checkbox = element("input"); checkbox.type = "checkbox";
  includePast.append(checkbox, "과거 기록 포함");
  get("resultCount").after(includePast);
  checkbox.addEventListener("change", () => {
    state.past = checkbox.checked; state.page = 0; updateMonths(); renderListing();
  });
  ["monthFilter", "statusFilter", "sortOrder"].forEach(id => get(id).addEventListener("change", () => {
    state.page = 0; state.calendarMonth = get("monthFilter").value; renderListing();
  }));
  get("viewCalendar").addEventListener("click", () => changeView("calendar"));
  get("viewTable").addEventListener("click", () => changeView("table"));
  get("refreshBtn").addEventListener("click", reload);
  get("exportCsv").addEventListener("click", () => window.HanaDetail.downloadCSV(state.data));
  get("productSelect").addEventListener("change", event => renderProduct(event.target.value));
  get("historyMore").addEventListener("click", () => {
    state.historyLimit += 15;
    window.HanaDetail.history(state.data, state.product, state.historyLimit);
  });
  try { load(window.HANA_DATA); message(""); }
  catch {
    get("departures").inert = true;
    get("history").inert = true;
    get("sourceStatus").textContent = "수집본 확인 필요";
    get("sourceStatus").dataset.tone = "warn";
    message("가격 기록을 열지 못했습니다. ‘다시 불러오기’를 눌러 주세요.");
  }
})();
