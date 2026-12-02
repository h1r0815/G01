(() => {
  "use strict";

  const NOTICE_TIME_STORAGE_KEY = "timetable_notice_time_v1";
  const CHECK_INTERVAL_MS = 30000;
  const DEFAULT_SETTINGS = {
    daysBefore: 1,
    notifyTime: "09:00",
    notifiedKeys: {}
  };

  let noticeSettings = structuredClone(DEFAULT_SETTINGS);
  let checkTimerId = null;
  let lastLoadedEmail = null;

  const appContent = document.getElementById("app-content");
  const deadlineCheckbox = document.getElementById("deadline-notice");
  const notificationPanel = document.querySelector("#notification-page .panel");
  const allAssignmentList = document.getElementById("all-assignment-list");

  if (!appContent || !deadlineCheckbox || !notificationPanel) {
    return;
  }

  /* 通知時間設定UIの構築 */
  const timePanel = document.createElement("section");
  timePanel.id = "deadline-time-panel";
  timePanel.className = "notice-time-panel";
  timePanel.innerHTML = `
    <h3>提出物の通知時間設定</h3>
    <p>提出期限の何日前の何時に通知するかを設定できます。</p>
    <div class="notice-time-controls">
      <div class="notice-time-field">
        <label for="deadline-days-before">通知する日</label>
        <select id="deadline-days-before">
          <option value="0">当日（提出期限日）</option>
          <option value="1">1日前</option>
          <option value="2">2日前</option>
          <option value="3">3日前</option>
          <option value="5">5日前</option>
          <option value="7">1週間前（7日前）</option>
        </select>
      </div>
      <div class="notice-time-field">
        <label for="deadline-notify-time">通知時刻</label>
        <input type="time" id="deadline-notify-time" value="09:00">
      </div>
    </div>
    <div class="notice-time-actions">
      <button type="button" id="request-browser-notice">ブラウザ通知を許可</button>
      <button type="button" id="test-deadline-notice" class="notice-secondary-button">テスト通知を送信</button>
      <span id="browser-notice-status" class="note"></span>
    </div>
    <p id="notice-time-status" class="note"></p>
    <div class="notice-schedule-box">
      <h4>通知予定の提出物</h4>
      <ul id="notice-schedule-list" class="setting-list"></ul>
    </div>
  `;

  const deadlineOption = deadlineCheckbox.closest(".notification-option");
  if (deadlineOption && deadlineOption.parentNode === notificationPanel) {
    deadlineOption.insertAdjacentElement("afterend", timePanel);
  } else {
    notificationPanel.appendChild(timePanel);
  }

  const toastContainer = document.createElement("div");
  toastContainer.id = "notice-toast-container";
  toastContainer.className = "notice-toast-container";
  toastContainer.setAttribute("aria-live", "polite");
  document.body.appendChild(toastContainer);

  const daysSelect = document.getElementById("deadline-days-before");
  const timeInput = document.getElementById("deadline-notify-time");
  const requestNoticeBtn = document.getElementById("request-browser-notice");
  const testNoticeBtn = document.getElementById("test-deadline-notice");
  const browserStatusEl = document.getElementById("browser-notice-status");
  const saveStatusEl = document.getElementById("notice-time-status");
  const scheduleListEl = document.getElementById("notice-schedule-list");

  function getActiveEmail() {
    return typeof currentEmail !== "undefined" ? currentEmail : null;
  }

  function getActiveKey() {
    return typeof currentKey !== "undefined" ? currentKey : null;
  }

  function getAssignmentsList() {
    return typeof assignments !== "undefined" && Array.isArray(assignments)
      ? assignments
      : [];
  }

  function readStoredMap() {
    try {
      return JSON.parse(localStorage.getItem(NOTICE_TIME_STORAGE_KEY) || "{}");
    } catch {
      return {};
    }
  }

  function writeStoredMap(map) {
    localStorage.setItem(NOTICE_TIME_STORAGE_KEY, JSON.stringify(map));
  }

  function sanitizeSettings(raw) {
    const days = Number(raw && raw.daysBefore);
    const validDays = Number.isInteger(days) && days >= 0 && days <= 30 ? days : 1;
    const rawTime = raw && typeof raw.notifyTime === "string" ? raw.notifyTime : "09:00";
    const validTime = /^\d{2}:\d{2}$/.test(rawTime) ? rawTime : "09:00";
    const notifiedKeys =
      raw && raw.notifiedKeys && typeof raw.notifiedKeys === "object"
        ? raw.notifiedKeys
        : {};

    return {
      daysBefore: validDays,
      notifyTime: validTime,
      notifiedKeys: notifiedKeys
    };
  }

  function pruneNotifiedKeys() {
    const activeIds = new Set(getAssignmentsList().map(item => String(item.id)));
    const nextKeys = {};

    Object.keys(noticeSettings.notifiedKeys).forEach(key => {
      const idPart = key.split(":")[0];
      if (activeIds.has(idPart)) {
        nextKeys[key] = noticeSettings.notifiedKeys[key];
      }
    });

    noticeSettings.notifiedKeys = nextKeys;
  }

  async function saveNoticeSettings(statusMessage) {
    const email = getActiveEmail();
    const key = getActiveKey();

    if (!email || !key || typeof encryptData !== "function") {
      return;
    }

    try {
      pruneNotifiedKeys();
      const map = readStoredMap();
      map[email] = await encryptData(noticeSettings, key);
      writeStoredMap(map);

      if (statusMessage) {
        saveStatusEl.textContent = statusMessage;
      }
    } catch (error) {
      console.error(error);
      saveStatusEl.textContent = "通知時間設定の保存に失敗しました。";
    }
  }

  async function loadNoticeSettingsForCurrentUser() {
    const email = getActiveEmail();
    const key = getActiveKey();

    noticeSettings = structuredClone(DEFAULT_SETTINGS);

    if (email && key && typeof decryptData === "function") {
      const map = readStoredMap();
      const encrypted = map[email];

      if (encrypted) {
        try {
          const decrypted = await decryptData(encrypted, key);
          noticeSettings = sanitizeSettings(decrypted);
        } catch (error) {
          console.error(error);
          noticeSettings = structuredClone(DEFAULT_SETTINGS);
        }
      }
    }

    lastLoadedEmail = email;
    applySettingsToUI();
    renderScheduleList();
    checkDueAssignments();
  }

  function formatDaysLabel(daysBefore) {
    if (daysBefore === 0) return "当日";
    if (daysBefore === 7) return "1週間前（7日前）";
    return `${daysBefore}日前`;
  }

  function computeNotifyDate(deadlineStr, daysBefore, notifyTime) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(deadlineStr)) return null;
    if (!/^\d{2}:\d{2}$/.test(notifyTime)) return null;

    const [year, month, day] = deadlineStr.split("-").map(Number);
    const [hour, minute] = notifyTime.split(":").map(Number);

    return new Date(year, month - 1, day - daysBefore, hour, minute, 0, 0);
  }

  function formatDateTime(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    const hh = String(date.getHours()).padStart(2, "0");
    const mm = String(date.getMinutes()).padStart(2, "0");
    return `${y}-${m}-${d} ${hh}:${mm}`;
  }

  function getScheduleKey(item) {
    return `${item.id}:${item.deadline}:${noticeSettings.daysBefore}:${noticeSettings.notifyTime}`;
  }

  function updateBrowserNoticeStatus() {
    if (!("Notification" in window)) {
      browserStatusEl.textContent = "この環境ではブラウザ通知に非対応のため、アプリ内バナーで通知します。";
      requestNoticeBtn.disabled = true;
      return;
    }

    if (Notification.permission === "granted") {
      browserStatusEl.textContent = "ブラウザ通知：許可済み";
      requestNoticeBtn.disabled = true;
    } else if (Notification.permission === "denied") {
      browserStatusEl.textContent = "ブラウザ通知がブロックされています（アプリ内バナーで通知します）。";
      requestNoticeBtn.disabled = true;
    } else {
      browserStatusEl.textContent = "未許可（許可するとデスクトップにも通知されます）";
      requestNoticeBtn.disabled = false;
    }
  }

  function applySettingsToUI() {
    daysSelect.value = String(noticeSettings.daysBefore);
    timeInput.value = noticeSettings.notifyTime;

    const enabled = deadlineCheckbox.checked;
    daysSelect.disabled = !enabled;
    timeInput.disabled = !enabled;
    testNoticeBtn.disabled = !enabled;

    saveStatusEl.textContent = enabled
      ? `現在の設定：提出期限の${formatDaysLabel(noticeSettings.daysBefore)} ${noticeSettings.notifyTime} に通知`
      : "「提出期限の通知」がオフのため、通知は停止中です。";

    updateBrowserNoticeStatus();
  }

  function showToast(title, body) {
    const toast = document.createElement("div");
    toast.className = "notice-toast";

    const header = document.createElement("div");
    header.className = "notice-toast-header";

    const strong = document.createElement("strong");
    strong.textContent = title;

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "notice-toast-close";
    closeBtn.textContent = "×";
    closeBtn.setAttribute("aria-label", "通知を閉じる");
    closeBtn.addEventListener("click", () => {
      toast.remove();
    });

    header.appendChild(strong);
    header.appendChild(closeBtn);

    const messageEl = document.createElement("p");
    messageEl.className = "notice-toast-body";
    messageEl.textContent = body;

    toast.appendChild(header);
    toast.appendChild(messageEl);
    toastContainer.appendChild(toast);

    setTimeout(() => {
      if (toast.parentNode) {
        toast.remove();
      }
    }, 10000);
  }

  function dispatchNotification(title, body) {
    showToast(title, body);

    if ("Notification" in window && Notification.permission === "granted") {
      try {
        new Notification(title, { body });
      } catch (error) {
        console.error(error);
      }
    }
  }

  function renderScheduleList() {
    scheduleListEl.innerHTML = "";
    const items = getAssignmentsList();

    if (items.length === 0) {
      const li = document.createElement("li");
      li.textContent = "登録されている提出物はありません。";
      scheduleListEl.appendChild(li);
      return;
    }

    if (!deadlineCheckbox.checked) {
      const li = document.createElement("li");
      li.textContent = "提出期限の通知がオフになっています。";
      scheduleListEl.appendChild(li);
      return;
    }

    const now = new Date();
    const sorted = [...items].sort((a, b) => a.deadline.localeCompare(b.deadline));

    sorted.forEach(item => {
      const li = document.createElement("li");
      const notifyAt = computeNotifyDate(
        item.deadline,
        noticeSettings.daysBefore,
        noticeSettings.notifyTime
      );
      const deadlineEnd = computeNotifyDate(item.deadline, 0, "23:59");

      if (!notifyAt || !deadlineEnd) {
        li.textContent = `${item.title}（期限：${item.deadline}）`;
        scheduleListEl.appendChild(li);
        return;
      }

      const scheduleKey = getScheduleKey(item);
      const isSent = Boolean(noticeSettings.notifiedKeys[scheduleKey]);
      const baseText = `${item.title}（期限：${item.deadline}）→ 通知予定：${formatDateTime(notifyAt)}`;

      if (isSent) {
        li.textContent = `${baseText} `;
        const badge = document.createElement("span");
        badge.className = "notice-schedule-sent";
        badge.textContent = "[通知済み]";
        li.appendChild(badge);
      } else if (now > deadlineEnd) {
        li.className = "notice-schedule-past";
        li.textContent = `${baseText} [期限経過]`;
      } else {
        li.textContent = baseText;
      }

      scheduleListEl.appendChild(li);
    });
  }

  async function checkDueAssignments() {
    if (appContent.hidden || !getActiveEmail() || !getActiveKey()) {
      return;
    }

    if (!deadlineCheckbox.checked) {
      return;
    }

    const now = new Date();
    const items = getAssignmentsList();
    let updated = false;

    items.forEach(item => {
      const notifyAt = computeNotifyDate(
        item.deadline,
        noticeSettings.daysBefore,
        noticeSettings.notifyTime
      );
      const deadlineEnd = computeNotifyDate(item.deadline, 0, "23:59");

      if (!notifyAt || !deadlineEnd) return;

      if (now >= notifyAt && now <= deadlineEnd) {
        const key = getScheduleKey(item);
        if (!noticeSettings.notifiedKeys[key]) {
          noticeSettings.notifiedKeys[key] = now.getTime();
          updated = true;

          dispatchNotification(
            "提出物の期限通知",
            `${item.title}（${item.day}曜日${item.period}限／提出期限：${item.deadline}）`
          );
        }
      }
    });

    if (updated) {
      await saveNoticeSettings();
      renderScheduleList();
    }
  }

  function startCheckTimer() {
    if (checkTimerId !== null) return;
    checkTimerId = setInterval(checkDueAssignments, CHECK_INTERVAL_MS);
  }

  function stopCheckTimer() {
    if (checkTimerId !== null) {
      clearInterval(checkTimerId);
      checkTimerId = null;
    }
  }

  async function handleSettingsChange() {
    noticeSettings.daysBefore = Number(daysSelect.value);
    noticeSettings.notifyTime = timeInput.value || "09:00";

    applySettingsToUI();
    renderScheduleList();
    await saveNoticeSettings(
      `設定を保存しました：提出期限の${formatDaysLabel(noticeSettings.daysBefore)} ${noticeSettings.notifyTime} に通知`
    );
    await checkDueAssignments();
  }

  daysSelect.addEventListener("change", handleSettingsChange);
  timeInput.addEventListener("change", handleSettingsChange);

  deadlineCheckbox.addEventListener("change", () => {
    applySettingsToUI();
    renderScheduleList();
    if (deadlineCheckbox.checked) {
      checkDueAssignments();
    }
  });

  requestNoticeBtn.addEventListener("click", async () => {
    if (!("Notification" in window)) {
      updateBrowserNoticeStatus();
      return;
    }

    try {
      await Notification.requestPermission();
    } catch (error) {
      console.error(error);
    }

    updateBrowserNoticeStatus();
  });

  testNoticeBtn.addEventListener("click", () => {
    const label = formatDaysLabel(noticeSettings.daysBefore);
    dispatchNotification(
      "提出物通知（テスト）",
      `提出期限の${label} ${noticeSettings.notifyTime} にこのような通知が届きます。`
    );
  });

  /* 通知タブ選択時に予定一覧を更新 */
  document.querySelectorAll(".nav-button").forEach(button => {
    button.addEventListener("click", () => {
      if (button.dataset.page === "notification-page") {
        updateBrowserNoticeStatus();
        renderScheduleList();
      }
    });
  });

  /* ログイン・ログアウト状態を監視 */
  function syncAuthVisibility() {
    const isLoggedIn = !appContent.hidden && Boolean(getActiveEmail()) && Boolean(getActiveKey());

    if (isLoggedIn) {
      startCheckTimer();
      if (lastLoadedEmail !== getActiveEmail()) {
        loadNoticeSettingsForCurrentUser();
      }
    } else {
      stopCheckTimer();
      lastLoadedEmail = null;
      noticeSettings = structuredClone(DEFAULT_SETTINGS);
      toastContainer.innerHTML = "";
      applySettingsToUI();
      renderScheduleList();
    }
  }

  const authObserver = new MutationObserver(syncAuthVisibility);
  authObserver.observe(appContent, { attributes: true, attributeFilter: ["hidden"] });

  /* 提出物一覧の更新を検知して通知予定を再描画 */
  if (allAssignmentList) {
    const assignmentObserver = new MutationObserver(() => {
      if (!appContent.hidden) {
        renderScheduleList();
        checkDueAssignments();
      }
    });
    assignmentObserver.observe(allAssignmentList, { childList: true });
  }

  applySettingsToUI();
  renderScheduleList();
  syncAuthVisibility();
})();
