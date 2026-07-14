/*
  Парсер пакетов SIGame (content.xml).
  Читает распакованный пакет и превращает его в структуру ROUNDS,
  которую использует движок игры.

  Путь до пакета настраивается ниже. По умолчанию — соседняя папка
  "dota 2022" рядом с папкой игры.
*/
const SIGAME_CONFIG = {
  packagePath: "../dota 2022/", // относительно index.html
  imagesDir: "Images",
  audioDir: "Audio",
  videoDir: "Video"
};

// Человекочитаемые подписи спец-типов вопросов
const SIGAME_SPECIAL_LABELS = {
  cat: "Кот в мешке",
  auction: "Аукцион",
  sponsored: "Вопрос со звёздочкой (без риска)"
};

// Возвращает только дочерние элементы с нужным локальным именем
// (надёжно работает с XML, где задано пространство имён).
function siChildren(el, tag) {
  return Array.from(el.children).filter((c) => c.localName === tag);
}

function siFirstChild(el, tag) {
  return siChildren(el, tag)[0] || null;
}

// Строит URL до медиафайла по ссылке вида "@filename.jpg"
function siMediaUrl(kind, ref) {
  const name = String(ref || "").replace(/^@/, "");
  let dir = SIGAME_CONFIG.imagesDir;
  if (kind === "audio") dir = SIGAME_CONFIG.audioDir;
  else if (kind === "video") dir = SIGAME_CONFIG.videoDir;
  // encodeURI сохраняет '/', но кодирует пробелы и кириллицу в именах файлов
  return encodeURI(SIGAME_CONFIG.packagePath + dir + "/" + name);
}

function siAtomKind(atomEl) {
  const t = (atomEl.getAttribute("type") || "text").toLowerCase();
  if (t === "image") return "image";
  if (t === "voice" || t === "audio") return "audio";
  if (t === "video") return "video";
  if (t === "marker") return "marker";
  return "text";
}

function siParseQuestion(qEl) {
  const value = parseInt(qEl.getAttribute("price"), 10) || 0;

  const typeEl = siFirstChild(qEl, "type");
  const special = typeEl ? typeEl.getAttribute("name") || null : null;

  const questionAtoms = [];
  const answerAtoms = [];
  let afterMarker = false;

  const scenario = siFirstChild(qEl, "scenario");
  if (scenario) {
    siChildren(scenario, "atom").forEach((atomEl) => {
      const kind = siAtomKind(atomEl);
      if (kind === "marker") {
        afterMarker = true; // всё, что после маркера — часть ответа
        return;
      }
      const raw = (atomEl.textContent || "").trim();
      const atom =
        kind === "text"
          ? { type: "text", text: raw }
          : { type: kind, src: siMediaUrl(kind, raw) };
      (afterMarker ? answerAtoms : questionAtoms).push(atom);
    });
  }

  const answers = [];
  const rightEl = siFirstChild(qEl, "right");
  if (rightEl) {
    siChildren(rightEl, "answer").forEach((a) =>
      answers.push((a.textContent || "").trim())
    );
  }

  return {
    value,
    special,
    questionAtoms,
    answerAtoms,
    answerText: answers.filter(Boolean).join("; ")
  };
}

function siParsePackage(xml) {
  const pkg = xml.documentElement; // <package>
  const name = pkg.getAttribute("name") || "SIGame пакет";
  const rounds = [];

  const roundsEl = siFirstChild(pkg, "rounds");
  if (roundsEl) {
    siChildren(roundsEl, "round").forEach((roundEl) => {
      const round = {
        name: roundEl.getAttribute("name") || "Раунд",
        isFinal: (roundEl.getAttribute("type") || "") === "final",
        categories: []
      };
      const themesEl = siFirstChild(roundEl, "themes");
      if (themesEl) {
        siChildren(themesEl, "theme").forEach((themeEl) => {
          const cat = {
            category: themeEl.getAttribute("name") || "Тема",
            questions: []
          };
          const questionsEl = siFirstChild(themeEl, "questions");
          if (questionsEl) {
            siChildren(questionsEl, "question").forEach((qEl) =>
              cat.questions.push(siParseQuestion(qEl))
            );
          }
          round.categories.push(cat);
        });
      }
      rounds.push(round);
    });
  }

  return { name, rounds };
}

// Загружает и разбирает content.xml. Возвращает { name, rounds }.
async function loadSiGamePackage() {
  const url = encodeURI(SIGAME_CONFIG.packagePath + "content.xml");
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error("content.xml не загружен (HTTP " + res.status + ")");
  }
  const text = await res.text();
  const xml = new DOMParser().parseFromString(text, "application/xml");
  if (xml.querySelector("parsererror")) {
    throw new Error("Ошибка разбора XML");
  }
  return siParsePackage(xml);
}