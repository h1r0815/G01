
const days = ["月", "火", "水", "木", "金"];

let lectures = [
  { day: "月", period: 1, name: "情報工学" },
  { day: "月", period: 3, name: "プログラミング" },
  { day: "火", period: 2, name: "情報倫理" },
  { day: "水", period: 1, name: "データベース" },
  { day: "水", period: 3, name: "数学" },
  { day: "木", period: 2, name: "ネットワーク" },
  { day: "金", period: 1, name: "英語" },
  { day: "金", period: 3, name: "Web制作" }
];

let assignments = [];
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

      if (selectedDay !== null) {
        showLectureAssignments();
      }
    });

    li.appendChild(button);
    list.appendChild(li);
  });
}

// 初期表示
showTimetable();
showAllAssignments();
