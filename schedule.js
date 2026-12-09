"use strict";

const days = ["月", "火", "水", "木", "金", "土"];
const STORAGE_KEY = "timetable_accounts_v2";
const REMEMBER_KEY = "timetable_remember_login";

const DOMAIN_REGEX = /^[^@\s]+@chibatech\.ac\.jp$/i;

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

let semester = "後期";
let state = null;
let lectures = [];
let assignments = [];
let items = [];
let selectedDay = null;
let selectedPeriod = null;
let currentEmail = null;
let currentKey = null;

const timetable = document.getElementById("timetable");

/* 保存アカウントの取得 */
function getAccounts() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
  } catch {
    return {};
  }
}

/* アカウント保存 */
function saveAccounts(accounts) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(accounts));
}

/* 文字列とバイト配列の変換 */
function toBase64(bytes) {
  let binary = "";
  bytes.forEach(byte => binary += String.fromCharCode(byte));
  return btoa(binary);
}

function fromBase64(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);

  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  return bytes;
}

/* 暗号鍵生成 */
async function deriveKey(password, salt) {
  const encoder = new TextEncoder();

  const passwordKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"]
  );

  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: salt,
      iterations: 310000,
      hash: "SHA-256"
    },
    passwordKey,
    {
      name: "AES-GCM",
      length: 256
    },
    true,
    ["encrypt", "decrypt"]
  );
}

/* データ暗号化 */
async function encryptData(data, key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoder = new TextEncoder();

  const encrypted = await crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv: iv
    },
    key,
    encoder.encode(JSON.stringify(data))
  );

  return {
    iv: toBase64(iv),
    data: toBase64(new Uint8Array(encrypted))
  };
}

/* データ復号 */
async function decryptData(encryptedData, key) {
  const iv = fromBase64(encryptedData.iv);
  const data = fromBase64(encryptedData.data);

  const decrypted = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: iv
    },
    key,
    data
  );

  return JSON.parse(new TextDecoder().decode(decrypted));
}

/* 学期別データとアカウント別暗号化保存 */
function initialData() {
  return { semester: "後期", lecturesBySemester: { "前期": [], "後期": structuredClone(defaultLectures) }, assignmentsBySemester: { "前期": [], "後期": [] }, itemsBySemester: { "前期": [], "後期": [] }, deadlineNotice: true, lectureNotice: false };
}

let saveQueue = Promise.resolve();

async function saveAppData() {
  if (!currentEmail || !currentKey || !state) return;

  state.semester = semester;
  state.lecturesBySemester[semester] = lectures;
  state.assignmentsBySemester[semester] = assignments;
  state.itemsBySemester[semester] = items;
  state.deadlineNotice = document.getElementById("deadline-notice").checked;
  state.lectureNotice = document.getElementById("lecture-notice").checked;

  const email = currentEmail;
  const key = currentKey;
  const data = structuredClone(state);

  const job = saveQueue.catch(() => {}).then(async () => {
    const encryptedData = await encryptData(data, key);
    const accounts = getAccounts();

    if (!accounts[email]) return;

    accounts[email].encryptedData = encryptedData;
    saveAccounts(accounts);
  });

  saveQueue = job;
  return job;
}
/* 初期データ */
function resetAppData() {
  lectures = structuredClone(defaultLectures);
  assignments = [];
  items = [];

  document.getElementById("deadline-notice").checked = true;
  document.getElementById("lecture-notice").checked = false;
}
function loadAppData(data) {
  // 旧形式のデータも読み込めるようにし、持ち物データ領域を追加する。
  state = data.lecturesBySemester && data.assignmentsBySemester ? data : {
    ...initialData(),
    lecturesBySemester: { "前期": [], "後期": data.lectures || [] },
    assignmentsBySemester: { "前期": [], "後期": data.assignments || [] },
    deadlineNotice: data.deadlineNotice,
    lectureNotice: data.lectureNotice
  };
  if (!state.itemsBySemester) state.itemsBySemester = { "前期": [], "後期": [] };
  semester = ["前期", "後期"].includes(state.semester) ? state.semester : "後期";
  lectures = state.lecturesBySemester[semester] || [];
  assignments = state.assignmentsBySemester[semester] || [];
  items = state.itemsBySemester[semester] || [];
  document.getElementById("semester-select").value = semester;
  document.getElementById("deadline-notice").checked = data.deadlineNotice !== false;
  document.getElementById("lecture-notice").checked = data.lectureNotice === true;
}
function switchSemester(value) {
  if (!state || !currentEmail || !["前期", "後期"].includes(value)) return;
  state.lecturesBySemester[semester] = lectures;
  state.assignmentsBySemester[semester] = assignments;
  state.itemsBySemester[semester] = items;
  semester = value;
  lectures = state.lecturesBySemester[value] || [];
  assignments = state.assignmentsBySemester[value] || [];
  items = state.itemsBySemester[value] || [];
  selectedDay = selectedPeriod = null;
  document.getElementById("semester-select").value = value;
  showTimetable();
  showAllAssignments();
  showAllItems();
  showPage("timetable-page");
  return saveAppData();
}

/* 認証画面表示 */
function showAuth() {
  document.getElementById("auth-page").hidden = false;
  document.getElementById("app-content").hidden = true;
  document.getElementById("auth-message").textContent = "";
}

/* アプリ表示 */
function showApp() {
  document.getElementById("auth-page").hidden = true;
  document.getElementById("app-content").hidden = false;

  showTimetable();
  showAllAssignments();
  showAllItems();
  showPage("timetable-page");
}

/* 画面切り替え */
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

/* 下部タブ */
document.querySelectorAll(".nav-button").forEach(button => {
  button.addEventListener("click", () => {
    showPage(button.dataset.page);

    if (button.dataset.page === "assignment-page") {
      showAllAssignments();
    }
    if (button.dataset.page === "item-page") {
      showAllItems();
    }
  });
});

/* 時間割表示 */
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

/* ＋ボタン */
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
  showLectureItems();
  showPage("detail-page");
});

/* 時間割へ戻る */
document.getElementById("back-button").addEventListener("click", () => {
  showPage("timetable-page");
});

/* 講義名登録 */
document.getElementById("lecture-save").addEventListener("click", async () => {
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
  await saveAppData();

  alert("講義名を登録しました。");
});

/* 講義削除 */
document.getElementById("lecture-delete").addEventListener("click", async () => {
  if (selectedDay === null) return;

  lectures = lectures.filter(
    item => !(item.day === selectedDay &&
              item.period === selectedPeriod)
  );

  assignments = assignments.filter(
    item => !(item.day === selectedDay &&
              item.period === selectedPeriod)
  );
  items = items.filter(
    item => !(item.day === selectedDay &&
              item.period === selectedPeriod)
  );

  document.getElementById("lecture-title").value = "";
  document.getElementById("lecture-name").textContent =
    "講義を削除しました。";

  showTimetable();
  showLectureAssignments();
  showLectureItems();
  showAllAssignments();

  await saveAppData();
});

/* 提出物追加 */
document.getElementById("assignment-form").addEventListener("submit", async event => {
  event.preventDefault();

  if (selectedDay === null) {
    alert("先に講義を選択してください。");
    return;
  }

  const lecture = lectures.find(
    item => item.day === selectedDay && item.period === selectedPeriod
  );
  if (!lecture) {
    alert("先にこの曜日・時限の授業を登録してください。");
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

  await saveAppData();
});

/* 持ち物の追加 */
document.getElementById("item-form").addEventListener("submit", async event => {
  event.preventDefault();
  if (selectedDay === null) return;
  const lecture = lectures.find(
    item => item.day === selectedDay && item.period === selectedPeriod
  );
  if (!lecture) {
    alert("先にこの曜日・時限の授業を登録してください。");
    return;
  }
  const input = document.getElementById("item-title");
  const title = input.value.trim();
  if (!title) return;
  items.push({
    id: `${Date.now()}-${Math.random()}`,
    day: selectedDay, period: selectedPeriod, title, checked: false
  });
  input.value = "";
  showLectureItems();
  showAllItems();
  await saveAppData();
});

/* 選択講義の持ち物一覧 */
function showLectureItems() {
  const list = document.getElementById("lecture-item-list");
  if (!list) return;
  list.replaceChildren();
  const lectureItems = items.filter(
    item => item.day === selectedDay && item.period === selectedPeriod
  );
  if (lectureItems.length === 0) {
    const empty = document.createElement("li");
    empty.textContent = "持ち物は登録されていません。";
    list.appendChild(empty);
    return;
  }
  lectureItems.forEach(item => {
    const li = document.createElement("li");
    li.className = "item-row";
    const label = document.createElement("label");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = item.checked === true;
    const name = document.createElement("span");
    name.textContent = item.title;
    if (item.checked) name.classList.add("item-checked");
    checkbox.addEventListener("change", async () => {
      item.checked = checkbox.checked;
      name.classList.toggle("item-checked", checkbox.checked);
      showAllItems();
      await saveAppData();
    });
    label.append(checkbox, name);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "delete-button";
    button.textContent = "削除";
    button.addEventListener("click", async () => {
      items = items.filter(entry => entry.id !== item.id);
      showLectureItems();
      showAllItems();
      await saveAppData();
    });
    li.append(label, button);
    list.appendChild(li);
  });
}

/* 選択講義の提出物 */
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

    button.addEventListener("click", async () => {
      assignments = assignments.filter(a => a.id !== item.id);

      showLectureAssignments();
      showAllAssignments();

      await saveAppData();
    });

    li.appendChild(button);
    list.appendChild(li);
  });
}

/* 曜日・時限から授業名を取得 */
function getLectureName(day, period) {
  const lecture = lectures.find(
    entry => entry.day === day && entry.period === period
  );
  return lecture?.name || "授業名未設定";
}

/* 全提出物一覧 */
function showAllAssignments() {
  const list = document.getElementById("all-assignment-list");
  list.innerHTML = "";

  if (assignments.length === 0) {
    list.innerHTML = "<li>登録されている提出物はありません。</li>";
    return;
  }

  // 提出期限が早いものから表示する（元の配列・保存データは変更しない）
  const sortedAssignments = [...assignments].sort((a, b) => {
    const dateA = String(a.deadline || "");
    const dateB = String(b.deadline || "");
    return dateA.localeCompare(dateB);
  });

  sortedAssignments.forEach(item => {
    const li = document.createElement("li");

    const lectureName = getLectureName(item.day, item.period);
    li.textContent =
      `${item.title} ／ 授業名：${lectureName} ／ 期限：${item.deadline}`;

    const button = document.createElement("button");
    button.textContent = "削除";
    button.type = "button";
    button.className = "delete-button";

    button.addEventListener("click", async () => {
      assignments = assignments.filter(a => a.id !== item.id);

      showAllAssignments();

      if (selectedDay !== null) {
        showLectureAssignments();
      }

      await saveAppData();
    });

    li.appendChild(button);
    list.appendChild(li);
  });
}

/* 全持ち物一覧 */
function showAllItems() {
  const list = document.getElementById("all-item-list");
  if (!list) return;
  list.replaceChildren();

  if (items.length === 0) {
    const empty = document.createElement("li");
    empty.textContent = "登録されている持ち物はありません。";
    list.appendChild(empty);
    return;
  }

  const dayOrder = ["月", "火", "水", "木", "金", "土"];
  const sortedItems = [...items].sort((a, b) =>
    dayOrder.indexOf(a.day) - dayOrder.indexOf(b.day) || a.period - b.period
  );

  sortedItems.forEach(item => {
    const li = document.createElement("li");
    li.className = "item-row all-item-row";

    const label = document.createElement("label");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = item.checked === true;
    const name = document.createElement("span");
    const lectureName = getLectureName(item.day, item.period);
    name.textContent = `${item.title} ／ 授業名：${lectureName}`;
    if (item.checked) name.classList.add("item-checked");

    checkbox.addEventListener("change", async () => {
      item.checked = checkbox.checked;
      name.classList.toggle("item-checked", checkbox.checked);
      await saveAppData();
      if (selectedDay !== null) showLectureItems();
    });

    label.append(checkbox, name);

    const button = document.createElement("button");
    button.type = "button";
    button.className = "delete-button";
    button.textContent = "削除";
    button.addEventListener("click", async () => {
      items = items.filter(entry => entry.id !== item.id);
      showAllItems();
      if (selectedDay !== null) showLectureItems();
      await saveAppData();
    });

    li.append(label, button);
    list.appendChild(li);
  });
}

/* 通知設定の保存 */
document.getElementById("deadline-notice").addEventListener("change", saveAppData);
document.getElementById("lecture-notice").addEventListener("change", saveAppData);

/* アカウント登録 */
document.getElementById("register-form").addEventListener("submit", async event => {
  event.preventDefault();

  const email = document.getElementById("register-email").value.trim().toLowerCase();
  const password = document.getElementById("register-password").value;
  const confirmPassword = document.getElementById("register-confirm").value;

  const message = document.getElementById("auth-message");

  if (!DOMAIN_REGEX.test(email)) {
    message.textContent = "大学メール（@chibatech.ac.jp）のみ登録できます。";
    return;
  }

  if (password.length < 12) {
    message.textContent = "パスワードは12文字以上にしてください。";
    return;
  }

  if (password !== confirmPassword) {
    message.textContent = "パスワードが一致しません。";
    return;
  }

  if (!crypto.subtle) {
    message.textContent = "暗号化機能が利用できません。対応ブラウザで開いてください。";
    return;
  }

  const accounts = getAccounts();

  if (accounts[email]) {
    message.textContent = "このアカウントはすでに登録されています。";
    return;
  }

  try {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const key = await deriveKey(password, salt);

    accounts[email] = {
      salt: toBase64(salt),
      encryptedData: await encryptData(initialData(), key)
    };

    saveAccounts(accounts);

    message.textContent = "登録しました。ログインしてください。";

    document.getElementById("register-form").reset();

  } catch (error) {
    console.error(error);
    message.textContent = "登録に失敗しました。";
  }
});

/* ログイン */
document.getElementById("login-form").addEventListener("submit", async event => {
  event.preventDefault();

  const email = document.getElementById("login-email").value.trim().toLowerCase();
  const password = document.getElementById("login-password").value;
  const message = document.getElementById("auth-message");
  const remember = document.getElementById("remember-login").checked;

  if (!DOMAIN_REGEX.test(email)) {
    message.textContent = "大学メール（@chibatech.ac.jp）のみログインできます。";
    return;
  }

  const accounts = getAccounts();
  const account = accounts[email];

  if (!account) {
    message.textContent = "アカウントが見つかりません。";
    return;
  }

  try {
    const salt = fromBase64(account.salt);
    const key = await deriveKey(password, salt);
    const data = await decryptData(account.encryptedData, key);

    currentEmail = email;
    currentKey = key;

    loadAppData(data);

    if (remember) {
      const rawKey = await crypto.subtle.exportKey("raw", key);

      localStorage.setItem(
        REMEMBER_KEY,
        JSON.stringify({
          email: email,
          key: toBase64(new Uint8Array(rawKey))
        })
      );
    } else {
      localStorage.removeItem(REMEMBER_KEY);
    }

    showApp();
    document.getElementById("login-form").reset();

  } catch (error) {
    console.error(error);
    message.textContent = "メールアドレスまたはパスワードが違います。";
  }
});

/* ログアウト */
document.getElementById("logout-button").addEventListener("click", async () => {
  await saveAppData();

  localStorage.removeItem(REMEMBER_KEY);

  currentEmail = null;
  currentKey = null;
  selectedDay = null;
  selectedPeriod = null;

  lectures = [];
  assignments = [];
  items = [];
  state = null;
  pendingImport = null;
  importGeneration++;
  importPreview.hidden = true;
  excelInput.value = "";
  importMessage.textContent = "";

  document.getElementById("login-form").reset();
  document.getElementById("register-form").reset();

  showAuth();
});

// 学校のExcel時間割（各学期が複数シートに分かれる形式）を読み込む。
// 曜日は8行目の見出し、時限はC列、授業は各曜日の先頭列を使用する。
const excelInput = document.getElementById("excel-file");
const importMessage = document.getElementById("import-message");
const importPreview = document.getElementById("import-preview");
let pendingImport = null;
let importGeneration = 0;
const dayNames = { "月曜日": "月", "火曜日": "火", "水曜日": "水", "木曜日": "木", "金曜日": "金", "土曜日": "土" };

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
    { day: "月", col: 3 },
    { day: "火", col: 9 },
    { day: "水", col: 15 },
    { day: "木", col: 21 },
    { day: "金", col: 27 },
    { day: "土", col: 33 }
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
  const generation = ++importGeneration;
  if (!currentEmail || !state) return;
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
    if (generation !== importGeneration || !currentEmail) return;
    const result = extractTimetable(workbook);
    const total = result["前期"].length + result["後期"].length;
    if (!result["前期"].length || !result["後期"].length) throw new Error("前期または後期の時間割を読み取れませんでした。Excelのシート構成を確認してください。");
    if (!total) throw new Error("曜日・時限を読み取れませんでした。学校の時間割形式を確認してください。");
    pendingImport = result;
    document.getElementById("preview-summary").textContent = `前期：${result["前期"].length}件 ／ 後期：${result["後期"].length}件。既存の講義設定は置き換わりますが、提出物は保持します。`;
    importMessage.textContent = "読み込みに成功しました。反映前に件数を確認してください。";
    importPreview.hidden = false;
  } catch (error) {
    if (generation !== importGeneration) return;
    importMessage.textContent = `読み込み失敗：${error.message}`;
  }
});
document.getElementById("import-apply").addEventListener("click", () => {
  if (!pendingImport || !currentEmail || !state) return;
  state.assignmentsBySemester[semester] = assignments;
  for (const term of ["前期", "後期"]) {
    state.lecturesBySemester[term] = pendingImport[term];
  }
  lectures = state.lecturesBySemester[semester] || [];
  saveAppData();
  showTimetable();
  showAllAssignments();
  importMessage.textContent = "インポートを反映しました。前期・後期を切り替えて確認できます。";
  importPreview.hidden = true;
  excelInput.value = "";
  pendingImport = null;
});
document.getElementById("import-cancel").addEventListener("click", () => {
  importGeneration++;
  pendingImport = null;
  importPreview.hidden = true;
  excelInput.value = "";
  importMessage.textContent = "インポートをキャンセルしました。";
});
document.getElementById("semester-select").addEventListener("change", event => switchSemester(event.target.value));

/* 自動ログイン・初期画面 */
async function initializeApp() {
  const savedLogin = localStorage.getItem(REMEMBER_KEY);

  if (savedLogin) {
    try {
      const login = JSON.parse(savedLogin);
      const accounts = getAccounts();
      const account = accounts[login.email];

      if (!account) {
        localStorage.removeItem(REMEMBER_KEY);
        showAuth();
        return;
      }

      const rawKey = fromBase64(login.key);

      const key = await crypto.subtle.importKey(
        "raw",
        rawKey,
        {
          name: "AES-GCM"
        },
        false,
        ["encrypt", "decrypt"]
      );

      const data = await decryptData(account.encryptedData, key);

      currentEmail = login.email;
      currentKey = key;

      loadAppData(data);
      showApp();
      return;

    } catch (error) {
      console.error(error);
      localStorage.removeItem(REMEMBER_KEY);
    }
  }

  showAuth();
}

initializeApp();
