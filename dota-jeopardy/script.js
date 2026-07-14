// ---------- Состояние ----------
let ROUNDS = [];             // нормализованные раунды (из SIGame или fallback)
let teams = [];
let teamIdCounter = 0;
let currentCell = null;      // DOM-элемент открытой ячейки
let currentValue = 0;        // стоимость текущего вопроса
let currentRound = 0;        // индекс активного раунда
const doneQuestions = new Set(); // ключи пройденных вопросов: "round-cat-row"

// ---------- DOM ----------
const boardEl = document.getElementById("board");
const teamsEl = document.getElementById("teams");
const roundsEl = document.getElementById("rounds");
const packageNameEl = document.getElementById("packageName");
const loadStatusEl = document.getElementById("loadStatus");

const modal = document.getElementById("modal");
const modalCategory = document.getElementById("modalCategory");
const modalValue = document.getElementById("modalValue");
const modalBadge = document.getElementById("modalBadge");
const modalQuestion = document.getElementById("modalQuestion");
const modalAnswer = document.getElementById("modalAnswer");
const showAnswerBtn = document.getElementById("showAnswerBtn");
const awardArea = document.getElementById("awardArea");
const awardButtons = document.getElementById("awardButtons");
const noOneBtn = document.getElementById("noOneBtn");
const closeModalBtn = document.getElementById("closeModalBtn");

// ---------- Нормализация данных из data.js ----------
// Приводит старый формат {round, categories:[{category, questions:[{value,q,a}]}]}
// к внутреннему формату с атомами.
function normalizeFallback(data) {
  return data.map((round) => ({
    name: round.round,
    isFinal: false,
    categories: round.categories.map((cat) => ({
      category: cat.category,
      questions: cat.questions.map((q) => ({
        value: q.value,
        special: null,
        questionAtoms: [{ type: "text", text: q.q }],
        answerAtoms: [],
        answerText: q.a
      }))
    }))
  }));
}

// ---------- Вкладки раундов ----------
function renderRounds() {
  roundsEl.innerHTML = "";
  ROUNDS.forEach((round, index) => {
    const tab = document.createElement("button");
    tab.className = "round-tab" + (index === currentRound ? " active" : "");
    if (round.isFinal) tab.classList.add("final");
    tab.textContent = round.name;
    tab.addEventListener("click", () => {
      currentRound = index;
      renderRounds();
      buildBoard();
    });
    roundsEl.appendChild(tab);
  });
}

// ---------- Построение игрового поля (темы слева, стоимости в ряд) ----------
function buildBoard() {
  boardEl.innerHTML = "";
  const round = ROUNDS[currentRound];
  const categories = round.categories;

  // Число колонок со стоимостями = максимум вопросов среди тем
  const maxCols = Math.max(...categories.map((c) => c.questions.length));

  categories.forEach((cat, catIndex) => {
    const rowEl = document.createElement("div");
    rowEl.className = "board-row";

    // Название темы слева
    const catEl = document.createElement("div");
    catEl.className = "category";
    catEl.textContent = cat.category;
    rowEl.appendChild(catEl);

    // Ячейки со стоимостями справа
    const cellsEl = document.createElement("div");
    cellsEl.className = "row-cells";
    cellsEl.style.gridTemplateColumns = `repeat(${maxCols}, 1fr)`;

    for (let col = 0; col < maxCols; col++) {
      const question = cat.questions[col];
      const cell = document.createElement("div");

      if (question) {
        const key = `${currentRound}-${catIndex}-${col}`;
        const isDone = doneQuestions.has(key);
        cell.className = "cell" + (isDone ? " done" : "");
        if (question.special) cell.classList.add("special");
        // В финале стоимость 0 — показываем название темы уже слева,
        // а в ячейке просто отметку "?"
        const label = round.isFinal ? "?" : question.value;
        cell.textContent = isDone ? "✓" : label;
        if (!isDone) {
          cell.addEventListener("click", () => openQuestion(cell, catIndex, col));
        }
      } else {
        cell.className = "cell done";
        cell.textContent = "—";
      }
      cellsEl.appendChild(cell);
    }

    rowEl.appendChild(cellsEl);
    boardEl.appendChild(rowEl);
  });
}

// ---------- Рендер атомов (текст / картинка / аудио / видео) ----------
function renderAtoms(container, atoms) {
  container.innerHTML = "";
  atoms.forEach((atom) => {
    if (atom.type === "text") {
      const p = document.createElement("p");
      p.className = "atom-text";
      p.textContent = atom.text;
      container.appendChild(p);
    } else if (atom.type === "image") {
      const img = document.createElement("img");
      img.className = "atom-image";
      img.src = atom.src;
      img.alt = "";
      img.loading = "lazy";
      img.onerror = () => {
        img.replaceWith(mediaError("Изображение не найдено"));
      };
      container.appendChild(img);
    } else if (atom.type === "audio") {
      const audio = document.createElement("audio");
      audio.className = "atom-audio";
      audio.controls = true;
      audio.src = atom.src;
      audio.onerror = () => {
        audio.replaceWith(mediaError("Аудио не найдено"));
      };
      container.appendChild(audio);
    } else if (atom.type === "video") {
      const video = document.createElement("video");
      video.className = "atom-video";
      video.controls = true;
      video.src = atom.src;
      container.appendChild(video);
    }
  });
}

function mediaError(text) {
  const span = document.createElement("span");
  span.className = "media-error";
  span.textContent = "⚠ " + text;
  return span;
}

// Останавливает всё воспроизводимое медиа внутри модалки
function stopModalMedia() {
  modal.querySelectorAll("audio, video").forEach((m) => {
    m.pause();
    m.currentTime = 0;
  });
}

// ---------- Открытие вопроса ----------
function openQuestion(cell, catIndex, colIndex) {
  if (cell.classList.contains("done")) return;

  const round = ROUNDS[currentRound];
  const cat = round.categories[catIndex];
  const data = cat.questions[colIndex];
  currentCell = cell;
  currentValue = data.value;
  currentCell.dataset.key = `${currentRound}-${catIndex}-${colIndex}`;

  modalCategory.textContent = cat.category;
  modalValue.textContent = round.isFinal ? "ФИНАЛ" : data.value;

  // Плашка спец-типа вопроса (Кот в мешке / Аукцион / без риска)
  if (data.special && SIGAME_SPECIAL_LABELS[data.special]) {
    modalBadge.textContent = SIGAME_SPECIAL_LABELS[data.special];
    modalBadge.className = "modal-badge special-" + data.special;
  } else {
    modalBadge.className = "modal-badge hidden";
  }

  // Вопрос и ответ (ответ может содержать доп. картинку после маркера)
  renderAtoms(modalQuestion, data.questionAtoms);

  const answerAtoms = [];
  if (data.answerText) {
    answerAtoms.push({ type: "text", text: data.answerText });
  }
  data.answerAtoms.forEach((a) => answerAtoms.push(a));
  renderAtoms(modalAnswer, answerAtoms);

  // Сброс состояния окна
  modalAnswer.classList.add("hidden");
  awardArea.classList.add("hidden");
  showAnswerBtn.classList.remove("hidden");

  renderAwardButtons();
  modal.classList.remove("hidden");
}

// ---------- Кнопки начисления очков ----------
function renderAwardButtons() {
  awardButtons.innerHTML = "";
  if (teams.length === 0) {
    const hint = document.createElement("span");
    hint.style.color = "var(--text-dim)";
    hint.textContent = "Добавьте команды, чтобы начислять очки";
    awardButtons.appendChild(hint);
    return;
  }
  teams.forEach((team) => {
    const group = document.createElement("div");
    group.className = "award-group";

    const label = document.createElement("span");
    label.className = "award-team-name";
    label.textContent = team.name;
    group.appendChild(label);

    const plus = document.createElement("button");
    plus.className = "award-btn award-plus";
    plus.textContent = `+${currentValue}`;
    plus.title = "Верный ответ";
    plus.addEventListener("click", () => awardPoints(team.id, 1));
    group.appendChild(plus);

    const minus = document.createElement("button");
    minus.className = "award-btn award-minus";
    minus.textContent = `−${currentValue}`;
    minus.title = "Неверный ответ";
    minus.addEventListener("click", () => awardPoints(team.id, -1));
    group.appendChild(minus);

    awardButtons.appendChild(group);
  });
}

function awardPoints(teamId, sign) {
  const team = teams.find((t) => t.id === teamId);
  if (team) {
    team.score += currentValue * (sign || 1);
    renderTeams();
  }
  closeQuestion();
}

// ---------- Закрытие вопроса ----------
function closeQuestion(markDone = true) {
  stopModalMedia();
  if (markDone && currentCell) {
    doneQuestions.add(currentCell.dataset.key);
    currentCell.classList.add("done");
    currentCell.textContent = "✓";
  }
  currentCell = null;
  modal.classList.add("hidden");
}

// ---------- Команды ----------
function addTeam(name) {
  teamIdCounter++;
  teams.push({
    id: teamIdCounter,
    name: name || `Команда ${teamIdCounter}`,
    score: 0
  });
  renderTeams();
}

function renderTeams() {
  teamsEl.innerHTML = "";
  if (teams.length === 0) {
    teamsEl.innerHTML = `<p style="color:var(--text-dim);font-size:14px">Нажмите «+ Команда»</p>`;
    return;
  }

  teams.forEach((team) => {
    const wrap = document.createElement("div");
    wrap.className = "team";

    wrap.innerHTML = `
      <div class="team-top">
        <input class="team-name" value="${escapeHtml(team.name)}" />
        <span class="team-score">${team.score}</span>
        <button class="team-remove" title="Удалить">✕</button>
      </div>
      <div class="team-controls">
        <button data-act="minus">−100</button>
        <button data-act="plus">+100</button>
      </div>
    `;

    // Переименование
    wrap.querySelector(".team-name").addEventListener("input", (e) => {
      team.name = e.target.value;
    });

    // Ручная корректировка счёта
    wrap.querySelector('[data-act="plus"]').addEventListener("click", () => {
      team.score += 100;
      renderTeams();
    });
    wrap.querySelector('[data-act="minus"]').addEventListener("click", () => {
      team.score -= 100;
      renderTeams();
    });

    // Удаление
    wrap.querySelector(".team-remove").addEventListener("click", () => {
      teams = teams.filter((t) => t.id !== team.id);
      renderTeams();
    });

    teamsEl.appendChild(wrap);
  });
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// ---------- Сброс игры ----------
function resetGame() {
  if (!confirm("Сбросить все очки и открыть все вопросы заново?")) return;
  teams.forEach((t) => (t.score = 0));
  doneQuestions.clear();
  renderTeams();
  buildBoard();
}

// ---------- Слушатели окна ----------
showAnswerBtn.addEventListener("click", () => {
  modalAnswer.classList.remove("hidden");
  showAnswerBtn.classList.add("hidden");
  awardArea.classList.remove("hidden");
});

noOneBtn.addEventListener("click", () => closeQuestion(true));

// Закрытие без отметки "решено" — вопрос останется на поле
closeModalBtn.addEventListener("click", () => closeQuestion(false));

// Клик по фону закрывает окно (вопрос остаётся)
modal.addEventListener("click", (e) => {
  if (e.target === modal) closeQuestion(false);
});

// Esc закрывает окно
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !modal.classList.contains("hidden")) {
    closeQuestion(false);
  }
});

document.getElementById("addTeamBtn").addEventListener("click", () => addTeam());
document.getElementById("resetBtn").addEventListener("click", resetGame);

// ---------- Загрузка данных и старт ----------
function startGame() {
  currentRound = 0;
  renderRounds();
  buildBoard();
}

async function init() {
  addTeam("Radiant");
  addTeam("Dire");
  addTeam("Команда 3");
  addTeam("Команда 4");

  try {
    const pkg = await loadSiGamePackage();
    ROUNDS = pkg.rounds;
    packageNameEl.textContent = pkg.name;
    loadStatusEl.classList.add("hidden");
    startGame();
  } catch (err) {
    // Не удалось загрузить пакет (например, открыто как file:// без сервера).
    // Падаем на встроенные данные из data.js.
    console.warn("SIGame не загружен, использую data.js:", err);
    ROUNDS = normalizeFallback(GAME_DATA);
    packageNameEl.textContent = "Демо-данные (data.js)";
    loadStatusEl.className = "load-status warn";
    loadStatusEl.innerHTML =
      "Не удалось загрузить пакет SIGame. Запусти игру через локальный сервер, " +
      "чтобы подтянулись картинки и звук. Пока показаны демо-вопросы.";
    startGame();
  }
}

init();