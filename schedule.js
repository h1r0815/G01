
const days = ["月", "火", "水", "木", "金"];

const STORAGE_KEY = "g01-timetable-v2";
const defaultLectures = [
  { day: "月", period: 1, name: "情報工学" },
  { day: "月", period: 3, name: "プログラミング" },
  { day: "火", period: 2, name: "情報倫理" },
  { day: "水", period: 1, name: "データベース" },
  { day: "水", period: 3, name: "数学" },
  { day: "木", period: 2, name: "ネットワーク" },
  { day: "金", period: 1, name: "英語" },
  { day: "金", period: 3, name: "Web制作" }
];
let state;
try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
  state = saved && saved.lecturesBySemester && saved.assignmentsBySemester ? saved : null;
} catch (_) { state = null; }
state ||= { semester: "後期", lecturesBySemester: { "前期": [], "後期": defaultLectures }, assignmentsBySemester: { "前期": [], "後期": [] } };
let semester = ["前期", "後期"].includes(state.semester) ? state.semester : "後期";
let lectures = state.lecturesBySemester[semester] || [];
let assignments = state.assignmentsBySemester[semester] || [];
function saveState() {
  state.semester = semester;
  state.lecturesBySemester[semester] = lectures;
  state.assignmentsBySemester[semester] = assignments;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}
function switchSemester(value) {
  saveState();
  semester = value;
  lectures = state.lecturesBySemester[value] || [];
  assignments = state.assignmentsBySemester[value] || [];
  selectedDay = null;
  selectedPeriod = null;
  document.getElementById("semester-select").value = value;
  showTimetable();
  showAllAssignments();
  showPage("timetable-page");
  saveState();
}

let selectedDay = null;
let selectedPeriod = null;

const timetable = document.getElementById("timetable");

// 画面切り替え
function showPage(pageId) {
  document.querySelectorAll(".page").forEach(page => {
    page.classList.remove("active");
  });

  document.getElementById(pageId).classList.add("active");

  document.querySelectorAll(".nav-button").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.page === pageId
    );
  });

  window.scrollTo({ top: 0, behavior: "smooth" });
}

// 下部タブの操作
document.querySelectorAll(".nav-button").forEach(button => {
  button.addEventListener("click", () => {
    showPage(button.dataset.page);
    if (button.dataset.page === "assignment-page") {
      showAllAssignments();
    }
  });
});

// 時間割表示
function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[ch]));
}
function showTimetable() {
  let html = "<table><tr><th>時限</th>";

  days.forEach(day => {
    html += `<th>${day}</th>`;
  });

  html += "</tr>";

  for (let period = 1; period <= 10; period++) {
    html += `<tr><th>${period}限</th>`;

    days.forEach(day => {
      const lecture = lectures.find(
        item => item.day === day && item.period === period
      );

      html += `
        <td>
          <div class="lecture">
            <span>${lecture ? escapeHTML(lecture.name) : ""}</span>
            <button type="button"
              class="lecture-plus"
              data-day="${day}"
              data-period="${period}">＋</button>
          </div>
        </td>`;
    });

    html += "</tr>";
  }

  html += "</table>";
  timetable.innerHTML = html;
}

// ＋ボタンで講義設定画面へ
timetable.addEventListener("click", event => {
  const button = event.target.closest(".lecture-plus");
  if (!button) return;

  selectedDay = button.dataset.day;
  selectedPeriod = Number(button.dataset.period);

  const lecture = lectures.find(
    item => item.day === selectedDay &&
            item.period === selectedPeriod
  );

  document.getElementById("lecture-name").textContent =
    `${selectedDay}曜日 ${selectedPeriod}限`;

  document.getElementById("lecture-edit").hidden = false;

  document.getElementById("lecture-title").value =
    lecture ? lecture.name : "";

  showLectureAssignments();
  showPage("detail-page");
});

// 時間割へ戻る
document.getElementById("back-button").addEventListener("click", () => {
  showPage("timetable-page");
});

// 講義名を登録・変更
document.getElementById("lecture-save").addEventListener("click", () => {
  if (selectedDay === null) return;

  const name = document.getElementById("lecture-title").value.trim();

  if (!name) {
    alert("講義名を入力してください。");
    return;
  }

  let lecture = lectures.find(
    item => item.day === selectedDay &&
            item.period === selectedPeriod
  );

  if (lecture) {
    lecture.name = name;
  } else {
    lectures.push({
      day: selectedDay,
      period: selectedPeriod,
      name: name
    });
  }

  document.getElementById("lecture-name").textContent =
    `${selectedDay}曜日 ${selectedPeriod}限：${name}`;

  showTimetable();
  saveState();
  alert("講義名を登録しました。");
});

// 講義削除
document.getElementById("lecture-delete").addEventListener("click", () => {
  if (selectedDay === null) return;

  lectures = lectures.filter(
    item => !(item.day === selectedDay &&
              item.period === selectedPeriod)
  );

  assignments = assignments.filter(
    item => !(item.day === selectedDay &&
              item.period === selectedPeriod)
  );

  document.getElementById("lecture-title").value = "";
  document.getElementById("lecture-name").textContent =
    "講義を削除しました。";

  showTimetable();
  showLectureAssignments();
  showAllAssignments();
  saveState();
});

// 提出物を追加
document.getElementById("assignment-form").addEventListener("submit", event => {
  event.preventDefault();

  if (selectedDay === null) {
    alert("先に講義を選択してください。");
    return;
  }

  const title = document.getElementById("assignment-title").value.trim();
  const deadline = document.getElementById("assignment-deadline").value;

  if (!title || !deadline) return;

  assignments.push({
    id: Date.now(),
    day: selectedDay,
    period: selectedPeriod,
    title: title,
    deadline: deadline
  });

  event.target.reset();

  showLectureAssignments();
  showAllAssignments();
  saveState();
});

// 選択中の講義の提出物
function showLectureAssignments() {
  const list = document.getElementById("lecture-assignment-list");

  const items = assignments.filter(
    item => item.day === selectedDay &&
            item.period === selectedPeriod
  );

  list.innerHTML = "";

  items.forEach(item => {
    const li = document.createElement("li");
    li.textContent = `${item.title}（期限：${item.deadline}）`;

    const button = document.createElement("button");
    button.textContent = "削除";
    button.className = "delete-button";
    button.type = "button";

    button.addEventListener("click", () => {
      assignments = assignments.filter(a => a.id !== item.id);
      showLectureAssignments();
      showAllAssignments();
      saveState();
    });

    li.appendChild(button);
    list.appendChild(li);
  });
}

// 全提出物一覧
function showAllAssignments() {
  const list = document.getElementById("all-assignment-list");
  list.innerHTML = "";

  if (assignments.length === 0) {
    list.innerHTML = "<li>登録されている提出物はありません。</li>";
    return;
  }

  assignments.forEach(item => {
    const li = document.createElement("li");

    li.textContent =
      `${item.title} ／ ${item.day}曜日${item.period}限 ／ 期限：${item.deadline}`;

    const button = document.createElement("button");
    button.textContent = "削除";
    button.type = "button";
    button.className = "delete-button";

    button.addEventListener("click", () => {
      assignments = assignments.filter(a => a.id !== item.id);
      showAllAssignments();
      saveState();

      if (selectedDay !== null) {
        showLectureAssignments();
      }
    });

    li.appendChild(button);
    list.appendChild(li);
  });
}

// 学校のExcel時間割（各学期が複数シートに分かれる形式）を読み込む。
// 曜日は8行目の見出し、時限はC列、授業は各曜日の先頭列を使用する。
const excelInput = document.getElementById("excel-file");
const importMessage = document.getElementById("import-message");
const importPreview = document.getElementById("import-preview");
let pendingImport = null;
const dayNames = { "月曜日": "月", "火曜日": "火", "水曜日": "水", "木曜日": "木", "金曜日": "金" };

// 学校の時間割: Sheet1/2 = 前期、Sheet4/5 = 後期。
// C列は時限、D/J/P/V/AB列は月～金曜日。1時限は複数行で構成される。
function excelCell(sheet, row, col) {
  const cell = sheet[XLSX.utils.encode_cell({ r: row, c: col })];
  return String(cell?.w ?? cell?.v ?? "").trim();
}

function cleanCourseTitle(value) {
  return String(value)
    .replace(/[\s　]*高度[\s　]*[０-９0-9]*年?.*$/u, "")
    .replace(/[\s　]*※.*$/u, "")
    .replace(/[\s　]*[［\[].*$/u, "")
    .replace(/[\s　]+$/u, "")
    .trim();
}

function lectureNameFromPeriod(sheet, startRow, endRow, col, period) {
  // 学校の原本では5限と9限の一部の授業が、時限番号より1行上から始まる。
  let titleRow = startRow;
  if ((period === 5 || period === 9) && startRow > 0 && excelCell(sheet, startRow - 1, col)) {
    titleRow = startRow - 1;
  }
  const first = excelCell(sheet, titleRow, col);
  if (!first) return "";
  let title = cleanCourseTitle(first);
  if (/高度|※|[［\[]/.test(first)) return title;
  // 「ＩｏＴシステム 高」＋「度3年」の分割にも対応する。
  if (/高$/.test(title) && /^度[０-９0-9]*年/.test(excelCell(sheet, titleRow + 1, col))) {
    return title.slice(0, -1).trim();
  }

  // 長い科目名は次の行まで続き、「高度」「※」等で終わる。
  // 教員名や教室・キャンパス名を講義名に混ぜない。
  for (let r = titleRow + 1; r < Math.min(endRow, titleRow + 4); r++) {
    const next = excelCell(sheet, r, col);
    if (!next) break;
    if (/^(?:[［\[]|[0-9０-９]+単位|講義室|演習室)/u.test(next)) break;
    if (/講義室|演習室|キャンパス|単位|複数回|定員有/u.test(next)) break;
    if (/高度|※/u.test(next)) {
      // 例: 「ソフトコンピュー」＋「ティング 高度3年」
      title += cleanCourseTitle(next);
    }
    // 「高度」表記がなければ2行目は教員名の可能性が高いため加えない。
    break;
  }
  return title.replace(/[\s　]+/gu, " ").trim();
}

function extractTimetable(workbook) {
  const found = { "前期": new Map(), "後期": new Map() };
  const sheetSettings = [
    { index: 0, term: "前期", min: 1, max: 5 },
    { index: 1, term: "前期", min: 6, max: 10 },
    { index: 3, term: "後期", min: 1, max: 5 },
    { index: 4, term: "後期", min: 6, max: 10 }
  ];
  const dayCols = [
    { day: "月", col: 3 }, { day: "火", col: 9 },
    { day: "水", col: 15 }, { day: "木", col: 21 },
    { day: "金", col: 27 }
  ];
  for (const { index, term, min, max } of sheetSettings) {
    const sheetName = workbook.SheetNames[index];
    const sheet = workbook.Sheets[sheetName];
    if (!sheet?.["!ref"]) continue;
    const heading = excelCell(sheet, 6, 2); // C7
    if (!heading.includes(term)) continue;
    if (excelCell(sheet, 7, 3) !== "月曜日" || excelCell(sheet, 7, 9) !== "火曜日") continue;
    const range = XLSX.utils.decode_range(sheet["!ref"]);
    const periods = [];
    for (let r = 8; r <= range.e.r; r++) {
      const value = excelCell(sheet, r, 2);
      if (/^(?:10|[1-9])$/.test(value)) {
        const period = Number(value);
        if (period >= min && period <= max) periods.push({ row: r, period });
      }
    }
    for (let i = 0; i < periods.length; i++) {
      const { row, period } = periods[i];
      const endRow = periods[i + 1]?.row ?? range.e.r + 1;
      for (const { day, col } of dayCols) {
        const name = lectureNameFromPeriod(sheet, row, endRow, col, period);
        // 「2単位」などの単位数だけのセルは授業ではない。
        if (name && !/^[0-9０-９]+\s*単位$/u.test(name)) {
          found[term].set(`${day}-${period}`, { day, period, name });
        }
      }
    }
  }
  return Object.fromEntries(Object.entries(found).map(([term, map]) => [term, [...map.values()]]));
}
excelInput.addEventListener("change", async () => {
  pendingImport = null;
  importPreview.hidden = true;
  const file = excelInput.files?.[0];
  if (!file) return;
  if (typeof XLSX === "undefined") {
    importMessage.textContent = "Excel解析ライブラリを読み込めませんでした。インターネット接続を確認してください。";
    return;
  }
  try {
    const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
    const result = extractTimetable(workbook);
    const total = result["前期"].length + result["後期"].length;
    if (!result["前期"].length || !result["後期"].length) throw new Error("前期または後期の時間割を読み取れませんでした。Excelのシート構成を確認してください。");
    if (!total) throw new Error("曜日・時限を読み取れませんでした。学校の時間割形式を確認してください。");
    pendingImport = result;
    document.getElementById("preview-summary").textContent = `前期：${result["前期"].length}件 ／ 後期：${result["後期"].length}件。既存の講義設定は置き換わりますが、提出物は保持します。`;
    importMessage.textContent = "読み込みに成功しました。反映前に件数を確認してください。";
    importPreview.hidden = false;
  } catch (error) {
    importMessage.textContent = `読み込み失敗：${error.message}`;
  }
});
document.getElementById("import-apply").addEventListener("click", () => {
  if (!pendingImport) return;
  for (const term of ["前期", "後期"]) {
    state.lecturesBySemester[term] = pendingImport[term];
  }
  lectures = state.lecturesBySemester[semester] || [];
  saveState();
  showTimetable();
  showAllAssignments();
  importMessage.textContent = "インポートを反映しました。前期・後期を切り替えて確認できます。";
  importPreview.hidden = true;
  excelInput.value = "";
  pendingImport = null;
});
document.getElementById("import-cancel").addEventListener("click", () => {
  pendingImport = null;
  importPreview.hidden = true;
  excelInput.value = "";
  importMessage.textContent = "インポートをキャンセルしました。";
});
document.getElementById("semester-select").addEventListener("change", event => switchSemester(event.target.value));
document.getElementById("semester-select").value = semester;

// 初期表示
showTimetable();
showAllAssignments();
