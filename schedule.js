"use strict";

const days = ["月", "火", "水", "木", "金"];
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

let lectures = [];
let assignments = [];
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

/* アプリデータの保存 */
async function saveAppData() {
  if (!currentEmail || !currentKey) return;

  const accounts = getAccounts();
  const account = accounts[currentEmail];

  if (!account) return;

  const data = {
    lectures: lectures,
    assignments: assignments,
    deadlineNotice: document.getElementById("deadline-notice").checked,
    lectureNotice: document.getElementById("lecture-notice").checked
  };

  account.encryptedData = await encryptData(data, currentKey);
  saveAccounts(accounts);
}

/* 初期データ */
function resetAppData() {
  lectures = structuredClone(defaultLectures);
  assignments = [];

  document.getElementById("deadline-notice").checked = true;
  document.getElementById("lecture-notice").checked = false;
}

/* アプリデータ復元 */
function loadAppData(data) {
  lectures = data.lectures || [];
  assignments = data.assignments || [];

  document.getElementById("deadline-notice").checked =
    data.deadlineNotice !== false;

  document.getElementById("lecture-notice").checked =
    data.lectureNotice === true;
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
  });
});

/* 時間割表示 */
function showTimetable() {
  let html = "<table><tr><th>時限</th>";

  days.forEach(day => {
    html += `<th>${day}</th>`;
  });

  html += "</tr>";

  for (let period = 1; period <= 9; period++) {
    html += `<tr><th>${period}限</th>`;

    days.forEach(day => {
      const lecture = lectures.find(
        item => item.day === day && item.period === period
      );

      html += `
        <td>
          <div class="lecture">
            <span>${lecture ? lecture.name : ""}</span>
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

  document.getElementById("lecture-title").value = "";
  document.getElementById("lecture-name").textContent =
    "講義を削除しました。";

  showTimetable();
  showLectureAssignments();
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

/* 全提出物一覧 */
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

    const initialData = {
      lectures: structuredClone(defaultLectures),
      assignments: [],
      deadlineNotice: true,
      lectureNotice: false
    };

    accounts[email] = {
      salt: toBase64(salt),
      encryptedData: await encryptData(initialData, key)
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

  document.getElementById("login-form").reset();
  document.getElementById("register-form").reset();

  showAuth();
});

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