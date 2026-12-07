
(() => {
  const $ = id => document.getElementById(id);
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const API_URL = "https://misty-sun-2212.janbek96.workers.dev/";

  let mode = "push";
  let rec = null;
  let listening = false;
  let dialogActive = false;
  let voices = [];
  let busy = false;
  let dialogResumeTimer = null;
  let jarvisSpeaking = false;
  let requestTimeout = null;

  let previousInteractionId = localStorage.getItem(
    "jarvis_previous_interaction_id"
  );

  const micButton = $("micButton");
  const idleMicButtonHTML = micButton
    ? micButton.innerHTML
    : "🎙️ Начать говорить";

  function setMicListening(active) {
    if (!micButton) return;

    micButton.classList.toggle("is-listening", active);
    micButton.setAttribute("aria-pressed", active ? "true" : "false");
    micButton.innerHTML = active
      ? "🔴 Слушаю тебя…"
      : idleMicButtonHTML;
  }

  function status(text, state = "") {
    $("voiceStatus").textContent = text;
    $("voiceStatus").dataset.state = state;
  }

  function show(author, text, updateCurrentUserMessage = false) {
    const history = $("voiceTranscript");

    if (!history) {
      console.warn("Не найден элемент #voiceTranscript.");
      return;
    }

    if (!history.dataset.hasMessages) {
      history.textContent = "";
      history.dataset.hasMessages = "true";
    }

    const lastMessage = history.lastElementChild;

    if (
      updateCurrentUserMessage &&
      lastMessage &&
      lastMessage.classList.contains("message") &&
      lastMessage.classList.contains("user")
    ) {
      const existingText = lastMessage.querySelector(".message-text");

      if (existingText) {
        existingText.textContent = text;
        history.scrollTop = history.scrollHeight;
        return;
      }
    }

    const message = document.createElement("div");
    message.className = author === "Ты"
      ? "message user"
      : "message jarvis";

    const name = document.createElement("div");
    name.className = "message-author";
    name.textContent = author;

    const content = document.createElement("div");
    content.className = "message-text";
    content.textContent = text;

    message.append(name, content);
    history.appendChild(message);
    history.scrollTop = history.scrollHeight;
  }

  function unlockVoice() {
    if (!("speechSynthesis" in window)) return;

    try {
      speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance("");
      utterance.volume = 0;
      speechSynthesis.speak(utterance);
    } catch (error) {
      console.warn("Не удалось активировать голос:", error);
    }
  }

  function loadVoices() {
    if (!("speechSynthesis" in window)) return;

    voices = speechSynthesis.getVoices();

    const russianVoices = voices.filter(voice =>
      voice.lang && voice.lang.toLowerCase().startsWith("ru")
    );

    if (russianVoices.length) {
      const preferred =
        russianVoices.find(voice =>
          /female|жен|ирина|алена|милена/i.test(voice.name)
        ) || russianVoices[0];

      window.jarvisVoice = preferred;
    }
  }

  function scheduleDialogResume() {
    if (dialogResumeTimer) clearTimeout(dialogResumeTimer);

    if (mode !== "dialog" || !dialogActive) return;

    dialogResumeTimer = setTimeout(() => {
      dialogResumeTimer = null;

      if (
        mode === "dialog" &&
        dialogActive &&
        !busy &&
        !listening &&
        !jarvisSpeaking
      ) {
        startListening();
      }
    }, 600);
  }

  function say(text) {
    if (!("speechSynthesis" in window)) {
      jarvisSpeaking = false;
      scheduleDialogResume();
      return;
    }

    try {
      speechSynthesis.cancel();

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "ru-RU";
      utterance.rate = 1;
      utterance.pitch = 1;

      if (window.jarvisVoice) {
        utterance.voice = window.jarvisVoice;
      }

      jarvisSpeaking = true;

      utterance.onend = () => {
        jarvisSpeaking = false;

        if (mode === "dialog" && dialogActive) {
          status("Готов продолжить разговор");
          scheduleDialogResume();
        } else {
          status("Готов к команде");
        }
      };

      utterance.onerror = error => {
        console.warn("Ошибка озвучивания:", error);
        jarvisSpeaking = false;

        if (mode === "dialog" && dialogActive) {
          status("Готов продолжить разговор");
          scheduleDialogResume();
        }
      };

      speechSynthesis.speak(utterance);
    } catch (error) {
      console.error("Ошибка озвучивания:", error);
      jarvisSpeaking = false;
      scheduleDialogResume();
    }
  }

  async function handleTaskCommand(message) {
    const text = String(message || "").trim();
    const normalized = text
      .toLowerCase()
      .replace(/ё/g, "е")
      .replace(/[–—−]/g, "-")
      .replace(/\s*[-–—]\s*/g, "-")
      .replace(/^\s*(?:джарвис|jarvis)[,\s:.-]*/i, "")
      .replace(/\s+/g, " ")
      .trim();

    const app = window.JARVIS_APP;
    if (!app) return "Приложение JARVIS ещё не готово.";

    function validDate(year, month, day) {
      if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
      if (year < 1000 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) return null;

      const date = new Date(Date.UTC(year, month - 1, day));

      if (
        date.getUTCFullYear() !== year ||
        date.getUTCMonth() !== month - 1 ||
        date.getUTCDate() !== day
      ) return null;

      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }

    function parseEventDate(value) {
      const source = String(value || "")
        .toLowerCase()
        .replace(/ё/g, "е")
        .replace(/[–—−]/g, "-")
        .replace(/[,.]/g, " ")
        .replace(/\s+/g, " ")
        .trim();

      if (!source) return null;

      let match = source.match(/(?:^|\D)(\d{4})\s*[-/. ]\s*(\d{1,2})\s*[-/. ]\s*(\d{1,2})(?!\d)/);

      if (match) {
        return validDate(
          Number(match[1]),
          Number(match[2]),
          Number(match[3])
        );
      }

      match = source.match(/(?:^|\D)(\d{1,2})\s*-?\s*(?:е|го|ый|ое|ого)?\s*[\s./-]+\s*(\d{1,2})\s*-?\s*(?:е|го|ый|ое|ого)?\s*[\s./-]+\s*(\d{4})(?:\s*-?\s*(?:е|го|ый|ое|ого))?(?!\d)/);

      if (match) {
        return validDate(
          Number(match[3]),
          Number(match[2]),
          Number(match[1])
        );
      }

      const numberWords = {
        "первое":1,"первого":1,"первый":1,"один":1,"одного":1,
        "второе":2,"второго":2,"второй":2,"два":2,"две":2,
        "третье":3,"третьего":3,"третий":3,"три":3,
        "четвертое":4,"четвертого":4,"четвертый":4,"четыре":4,
        "пятое":5,"пятого":5,"пятый":5,"пять":5,
        "шестое":6,"шестого":6,"шестой":6,"шесть":6,
        "седьмое":7,"седьмого":7,"седьмой":7,"семь":7,
        "восьмое":8,"восьмого":8,"восьмой":8,"восемь":8,
        "девятое":9,"девятого":9,"девятый":9,"девять":9,
        "десятое":10,"десятого":10,"десятый":10,"десять":10,
        "одиннадцатое":11,"одиннадцатого":11,"одиннадцатый":11,"одиннадцать":11,
        "двенадцатое":12,"двенадцатого":12,"двенадцатый":12,"двенадцать":12,
        "тринадцатое":13,"тринадцатого":13,"тринадцатый":13,"тринадцать":13,
        "четырнадцатое":14,"четырнадцатого":14,"четырнадцатый":14,"четырнадцать":14,
        "пятнадцатое":15,"пятнадцатого":15,"пятнадцатый":15,"пятнадцать":15,
        "шестнадцатое":16,"шестнадцатого":16,"шестнадцатый":16,"шестнадцать":16,
        "семнадцатое":17,"семнадцатого":17,"семнадцатый":17,"семнадцать":17,
        "восемнадцатое":18,"восемнадцатого":18,"восемнадцатый":18,"восемнадцать":18,
        "девятнадцатое":19,"девятнадцатого":19,"девятнадцатый":19,"девятнадцать":19,
        "двадцатое":20,"двадцатого":20,"двадцатый":20,"двадцать":20,
        "двадцать первое":21,"двадцать первого":21,
        "двадцать второе":22,"двадцать второго":22,
        "двадцать третье":23,"двадцать третьего":23,
        "двадцать четвертое":24,"двадцать четвертого":24,
        "двадцать пятое":25,"двадцать пятого":25,
        "двадцать шестое":26,"двадцать шестого":26,
        "двадцать седьмое":27,"двадцать седьмого":27,
        "двадцать восьмое":28,"двадцать восьмого":28,
        "двадцать девятое":29,"двадцать девятого":29,
        "тридцатое":30,"тридцатого":30,"тридцатый":30,"тридцать":30,
        "тридцать первое":31,"тридцать первого":31
      };

      const months = {
        "января":1,"январь":1,"январе":1,
        "февраля":2,"февраль":2,"феврале":2,
        "марта":3,"март":3,"марте":3,
        "апреля":4,"апрель":4,"апреле":4,
        "мая":5,"май":5,
        "июня":6,"июнь":6,"июне":6,
        "июля":7,"июль":7,"июле":7,
        "августа":8,"август":8,"августе":8,
        "сентября":9,"сентябрь":9,"сентябре":9,
        "октября":10,"октябрь":10,"октябре":10,
        "ноября":11,"ноябрь":11,"ноябре":11,
        "декабря":12,"декабрь":12,"декабре":12
      };

      match = source.match(/(?:^|\s)(\d{1,2})\s+([а-я]+)\s+(\d{4})(?:\s*(?:года|год|г\.?))?/);

      if (match && months[match[2]]) {
        return validDate(
          Number(match[3]),
          months[match[2]],
          Number(match[1])
        );
      }

      const yearMatch = source.match(/две\s+тысячи\s+(двадцать|тридцать)\s+(перв[а-я]*|втор[а-я]*|треть[а-я]*|четверт[а-я]*|пят[а-я]*|шест[а-я]*|седьм[а-я]*|восьм[а-я]*|девят[а-я]*|десят[а-я]*)/);

      if (yearMatch) {
        const tens = yearMatch[1] === "двадцать" ? 20 : 30;
        const unit = numberWords[yearMatch[2]];
        const year = unit ? 2000 + tens + unit : null;

        const beforeYear = source
          .slice(0, yearMatch.index)
          .trim()
          .split(/\s+/)
          .filter(Boolean);

        if (year && beforeYear.length >= 2) {
          const dayToken = beforeYear[beforeYear.length - 2]
            .replace(/-?(?:е|го|ый|ое|ого)$/i, "");

          const monthToken = beforeYear[beforeYear.length - 1];

          const day =
            numberWords[beforeYear[beforeYear.length - 2]] ||
            numberWords[dayToken] ||
            Number(dayToken);

          const month = months[monthToken] || Number(monthToken);
          const parsed = validDate(year, month, day);

          if (parsed) return parsed;
        }
      }

      return null;
    }

    const addGoalMatch = normalized.match(/^(?:добавь|добавить|создай|запиши)\s+цель\s+(.+)$/i);

    if (addGoalMatch) {
      const result = await app.addGoalConfirmed(addGoalMatch[1]);
      return result.message;
    }

    const eventCommand = normalized.match(/^(?:(?:добавь|добавить|создай|запиши|запланируй)\s+)?(событие|мероприятие|встречу|встреча)(?=\s|$)\s*(.*)$/i);

    if (eventCommand) {
      const kind = eventCommand[1].toLowerCase();
      let rest = eventCommand[2].trim();

      if (kind === "встречу" || kind === "встреча") {
        rest = "встреча " + rest;
      }

      const onIndex = rest.lastIndexOf(" на ");
      let eventText = onIndex >= 0 ? rest.slice(0, onIndex).trim() : "";
      let dateText = onIndex >= 0 ? rest.slice(onIndex + 4).trim() : rest;

      const eventDate = parseEventDate(dateText);

      if (!eventDate) {
        return "Я поняла, что ты хочешь добавить событие, но не смогла распознать дату. Скажи, например: «10 декабря 2026 года».";
      }

      if (!eventText || eventText === "событие" || eventText === "мероприятие") {
        return `Дату поняла: ${eventDate}. Как назвать событие? Например: «встреча с друзьями».`;
      }

      const result = await app.addEventConfirmed(eventText, eventDate);
      return result.message;
    }

    if (/(?:^|\s)(?:событи[еяюе]|мероприятие|встреч[аеиу])(?:\s|$)/i.test(normalized)) {
      return "Похоже, ты хочешь добавить событие. Назови его и укажи дату, например: «встреча с друзьями на 10 декабря 2026 года».";
    }

    function extractTaskDueDate(value) {
      let taskText = String(value || "").trim();
      if (!taskText) return { text: taskText, dueDate: null };

      const today = new Date();
      today.setHours(12, 0, 0, 0);

      const toISO = date => {
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, "0");
        const day = String(date.getDate()).padStart(2, "0");
        return `${year}-${month}-${day}`;
      };

      const relative = taskText.match(
        /(^|[^а-я])(сегодня|завтра|послезавтра)(?=$|[^а-я])/i
      );

      if (relative) {
        const due = new Date(today);

        if (relative[2] === "завтра") due.setDate(due.getDate() + 1);
        if (relative[2] === "послезавтра") due.setDate(due.getDate() + 2);

        taskText = taskText.replace(relative[0], " ")
          .replace(/\s+/g, " ").trim();

        taskText = taskText.replace(/(?:^|\s)(?:на|к|до)\s*$/i, "").trim();

        return { text: taskText, dueDate: toISO(due) };
      }

      let match = taskText.match(
        /(^|[^0-9])(\d{1,2})[./-](\d{1,2})(?:[./-](\d{4}))?($|[^0-9])/
      );

      if (match) {
        const year = match[4]
          ? Number(match[4])
          : today.getFullYear();

        const dueDate = validDate(
          year,
          Number(match[3]),
          Number(match[2])
        );

        if (dueDate) {
          taskText = taskText.replace(match[0], " ")
            .replace(/\s+/g, " ").trim();

          taskText = taskText.replace(/(?:^|\s)(?:на|к|до)\s*$/i, "").trim();

          return { text: taskText, dueDate };
        }
      }

      const weekdayDueMap = {
        "воскресенье": 0, "воскресенья": 0,
        "понедельник": 1, "понедельника": 1,
        "вторник": 2, "вторника": 2,
        "среду": 3, "среда": 3, "среды": 3,
        "четверг": 4, "четверга": 4,
        "пятницу": 5, "пятница": 5, "пятницы": 5,
        "субботу": 6, "суббота": 6, "субботы": 6
      };

      const taskWeekdayMatch = taskText.match(
        /(?:^|[^а-я])(?:в|на)\s+(понедельник(?:а)?|вторник(?:а)?|среду|среда|среды|четверг(?:а)?|пятницу|пятница|пятницы|субботу|суббота|субботы|воскресенье|воскресенья)(?=$|[^а-я])/i
      );

      if (taskWeekdayMatch) {
        const targetDay = weekdayDueMap[taskWeekdayMatch[1].toLowerCase()];
        const due = new Date(today);
        let daysAhead = (targetDay - due.getDay() + 7) % 7;

        if (daysAhead === 0) daysAhead = 7;

        due.setDate(due.getDate() + daysAhead);

        taskText = taskText.replace(taskWeekdayMatch[0], " ")
          .replace(/\s+/g, " ").trim();

        taskText = taskText.replace(/(?:^|\s)(?:на|к|до)\s*$/i, "").trim();

        return { text: taskText, dueDate: toISO(due) };
      }

      const dayWords =
        "первое|первого|первый|второе|второго|второй|третье|третьего|третий|четвертое|четвертого|четвертый|пятое|пятого|пятый|шестое|шестого|шестой|седьмое|седьмого|седьмой|восьмое|восьмого|восьмой|девятое|девятого|девятый|десятое|десятого|десятый|одиннадцатое|одиннадцатого|двенадцатое|двенадцатого|тринадцатое|тринадцатого|четырнадцатое|четырнадцатого|пятнадцатое|пятнадцатого|шестнадцатое|шестнадцатого|семнадцатое|семнадцатого|восемнадцатое|восемнадцатого|девятнадцатое|девятнадцатого|двадцатое|двадцатого|двадцать|тридцатое|тридцатого|тридцать";

      const monthWords =
        "января|январь|январе|февраля|февраль|феврале|марта|март|марте|апреля|апрель|апреле|мая|май|июня|июнь|июне|июля|июль|июле|августа|август|августе|сентября|сентябрь|сентябре|октября|октябрь|октябре|ноября|ноябрь|ноябре|декабря|декабрь|декабре";

      match = taskText.match(
        new RegExp(
          "(^|[^а-я0-9])((?:\\d{1,2})|(?:" + dayWords +
          "))\\s+(" + monthWords +
          ")(?:\\s+(\\d{4})(?:\\s*(?:года|год))?)?(?=$|[^а-я])",
          "i"
        )
      );

      if (match) {
        const dateText =
          match[2] + " " + match[3] + " " +
          (match[4] || today.getFullYear());

        const dueDate = parseEventDate(dateText);

        if (dueDate) {
          taskText = taskText.replace(match[0], " ")
            .replace(/\s+/g, " ").trim();

          taskText = taskText.replace(/(?:^|\s)(?:на|к|до)\s*$/i, "").trim();

          return { text: taskText, dueDate };
        }
      }

      return { text: taskText, dueDate: null };
    }

    const reminderMatch = normalized.match(
      /^напомни\s+(?:мне\s+)?(.+)$/i
    );

    let freeTask = null;

    if (reminderMatch) {
      freeTask = extractTaskDueDate(reminderMatch[1]);
    } else {
      const hasExplicitTaskIntent =
        /^(?:мне\s+)?(?:сегодня|завтра|послезавтра)\s+(?:нужно|надо|необходимо)\s+/i.test(normalized) ||
        /^(?:(?:нужно|надо|необходимо)\s+)(?:сегодня|завтра|послезавтра)\s+/i.test(normalized);

      if (hasExplicitTaskIntent) {
        let freeTaskText = normalized
          .replace(/^(?:мне\s+)?/i, "")
          .replace(/^(?:нужно|надо|необходимо)\s+/i, "");

        freeTask = extractTaskDueDate(freeTaskText);
      }
    }

    if (/^на следующей неделе\s+/i.test(normalized)) {
      return "На следующей неделе — это пока слишком широкий срок. Назови, пожалуйста, конкретный день: например, в понедельник или в пятницу.";
    }

    if (freeTask !== null) {
      const cleanedText = freeTask.text
        .replace(/^(?:нужно|надо|необходимо)\s+/i, "")
        .replace(/^мне\s+/i, "")
        .trim();

      if (!freeTask.dueDate) {
        return "Я поняла, что нужно создать задачу, но не смогла определить срок. Назови день или дату.";
      }

      if (!cleanedText) {
        return "Я распознала срок, но не поняла название задачи.";
      }

      const result = await app.addTaskConfirmed(
        cleanedText,
        freeTask.dueDate
      );

      return result.message;
    }

    const addTaskMatch = normalized.match(
      /^(?:добавь|добавить|создай)\s+(?:задачу\s+)?(.+)$/i
    );

    if (addTaskMatch) {
      const parsedTask = extractTaskDueDate(addTaskMatch[1]);

      if (!parsedTask.text) {
        return "Я распознала срок, но не поняла название задачи.";
      }

      const result = await app.addTaskConfirmed(
        parsedTask.text,
        parsedTask.dueDate
      );

      return result.message;
    }

    if (/^(?:покажи|список|мои)\s+(?:все\s+)?задачи$/i.test(normalized)) {
      const result = await app.getSnapshot();
      if (!result.ok) return result.message;

      const tasks = result.data.tasks;
      if (!tasks.length) return "Пока задач нет.";

      return "Твои задачи:\n" + tasks.map((task, i) =>
        `${i + 1}. ${task.done ? "✓" : "○"} ${task.text}`
      ).join("\n");
    }

    const doneMatch = normalized.match(/^(?:выполнил|выполнена|заверши|отметь выполненной)\s+задачу\s+(.+)$/i);

    if (doneMatch) {
      const result = await app.completeTaskConfirmed(doneMatch[1]);
      return result.message;
    }

    if (/^(?:покажи|список|мои)\s+(?:все\s+)?цели$/i.test(normalized)) {
      const result = await app.getSnapshot();
      if (!result.ok) return result.message;

      const goals = result.data.goals;
      if (!goals.length) return "Пока записанных целей нет.";

      return "Твои цели:\n" + goals.map((goal, i) =>
        `${i + 1}. ${goal.text}`
      ).join("\n");
    }

    if (/^(?:покажи|список|мои)\s+(?:все\s+)?события$/i.test(normalized)) {
      const result = await app.getSnapshot();
      if (!result.ok) return result.message;

      const events = result.data.events;
      if (!events.length) return "Пока событий нет.";

      return "Твои события:\n" + events.map((event, i) =>
        `${i + 1}. ${event.date} — ${event.text}`
      ).join("\n");
    }

    return null;
  }

  async function askJarvis(message) {
    if (busy) {
      show("JARVIS", "Я ещё обрабатываю предыдущий запрос. Дай мне немного времени.");
      status("Обрабатываю предыдущий запрос");
      return;
    }

    busy = true;
    status("JARVIS думает…");

    try {
      const taskReply = await handleTaskCommand(message);

      if (taskReply) {
        show("JARVIS", taskReply);
        say(taskReply);
        return;
      }

      previousInteractionId = localStorage.getItem(
        "jarvis_previous_interaction_id"
      );

      const controller = new AbortController();

      requestTimeout = setTimeout(() => {
        controller.abort();
      }, 25000);

      let response;

      try {
        response = await fetch(API_URL, {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            message,
            ...(previousInteractionId
              ? { previousInteractionId }
              : {})
          }),
          signal: controller.signal
        });
      } catch (networkError) {
        if (networkError.name === "AbortError") {
          throw new Error(
            "Сервер не ответил за 25 секунд. Проверь соединение и попробуй ещё раз."
          );
        }
        throw networkError;
      } finally {
        if (requestTimeout) {
          clearTimeout(requestTimeout);
          requestTimeout = null;
        }
      }

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.details ||
          data.message ||
          data.error ||
          ("Ошибка сервера: " + response.status)
        );
      }

      if (!data.reply || typeof data.reply !== "string") {
        throw new Error("Сервер вернул пустой ответ. Проверь Worker.");
      }

      if (data.interactionId) {
        previousInteractionId = data.interactionId;

        localStorage.setItem(
          "jarvis_previous_interaction_id",
          data.interactionId
        );
      }

      show("JARVIS", data.reply);
      say(data.reply);

    } catch (error) {
      console.error("JARVIS API error:", error);

      const errorText =
        "Не удалось выполнить запрос. " +
        (error.message || "Проверь соединение.");

      show("JARVIS", errorText);
      say(errorText);

    } finally {
      busy = false;

      if (mode === "dialog" && dialogActive && !jarvisSpeaking) {
        scheduleDialogResume();
      }
    }
  }

  function startListening() {
    if (!SR) {
      status("Голосовой ввод недоступен");
      show(
        "JARVIS",
        "В этом браузере нет поддержки распознавания речи. Пока напиши сообщение ниже."
      );
      return;
    }

    if (listening) return;

    if (busy) {
      status("JARVIS ещё отвечает");
      show("JARVIS", "Подожди немного, я ещё обрабатываю предыдущий запрос.");
      return;
    }

    try {
      const recognition = new SR();
      rec = recognition;

      let finalTranscript = "";
      let submitted = false;

      recognition.lang = "ru-RU";
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.maxAlternatives = 3;

      recognition.onstart = () => {
        listening = true;
        setMicListening(true);
        status("Слушаю тебя…", "listen");
      };

      recognition.onresult = event => {
        let interimTranscript = "";
        let receivedFinal = false;

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const recognizedText = result[0].transcript.trim();

          if (!recognizedText) continue;

          if (result.isFinal) {
            finalTranscript += (finalTranscript ? " " : "") + recognizedText;
            receivedFinal = true;
          } else {
            interimTranscript += recognizedText + " ";
          }
        }

        const visibleText = (
          finalTranscript + " " + interimTranscript
        ).trim();

        if (visibleText) {
          show("Ты", visibleText, true);
        }

        if (receivedFinal && finalTranscript.trim() && !submitted) {
          submitted = true;
          askJarvis(finalTranscript.trim());
        }
      };

      recognition.onerror = event => {
        listening = false;
        setMicListening(false);

        if (rec === recognition) rec = null;

        if (event.error === "aborted") {
          status(
            mode === "dialog" && dialogActive
              ? "Готов продолжить разговор"
              : "Готов к команде"
          );

          if (mode === "dialog" && dialogActive && !submitted) {
            scheduleDialogResume();
          }

          return;
        }

        const errors = {
          "not-allowed": "Нет доступа к микрофону. Разреши его для сайта.",
          "no-speech": "Я не услышал речь. Попробуй ещё раз.",
          "network": "Ошибка сети при распознавании речи.",
          "audio-capture": "Не удалось получить звук с микрофона.",
          "service-not-allowed": "Сервис распознавания речи недоступен.",
          "language-not-supported": "Распознавание русского языка недоступно."
        };

        const message = errors[event.error] ||
          ("Не удалось распознать речь: " + event.error);

        show("JARVIS", message);
        status("Ошибка распознавания");

        if (mode === "dialog" && dialogActive) {
          scheduleDialogResume();
        }
      };

      recognition.onend = () => {
        listening = false;
        setMicListening(false);

        if (rec === recognition) rec = null;

        if (!submitted && finalTranscript.trim()) {
          submitted = true;
          askJarvis(finalTranscript.trim());
          return;
        }

        if ($("voiceStatus").textContent === "Слушаю тебя…") {
          status(mode === "dialog" && dialogActive
            ? "Готов продолжить разговор"
            : "Готов к команде");
        }

        if (mode === "dialog" && dialogActive && !jarvisSpeaking && !busy) {
          scheduleDialogResume();
        }
      };

      recognition.start();

    } catch (error) {
      listening = false;
      setMicListening(false);
      rec = null;

      console.error("Ошибка запуска микрофона:", error);

      status("Не удалось включить микрофон");
      show("JARVIS", "Не удалось запустить распознавание. Попробуй нажать кнопку ещё раз.");
    }
  }

  micButton.onclick = () => {
    if (listening && rec) {
      dialogActive = false;

      if (dialogResumeTimer) {
        clearTimeout(dialogResumeTimer);
        dialogResumeTimer = null;
      }

      rec.stop();
      status("Диалог остановлен");
    } else {
      dialogActive = mode === "dialog";
      unlockVoice();
      startListening();
    }
  };

  document.querySelectorAll(".voice-mode").forEach(button => {
    button.onclick = () => {
      mode = button.dataset.mode;
      dialogActive = false;

      if (dialogResumeTimer) {
        clearTimeout(dialogResumeTimer);
        dialogResumeTimer = null;
      }

      if (listening && rec) {
        rec.stop();
      }

      document.querySelectorAll(".voice-mode").forEach(item => {
        item.classList.toggle("active", item === button);
      });

      $("voiceHint").textContent = mode === "dialog"
        ? "Режим диалога: говорим по очереди. Нажми микрофон для начала разговора."
        : "Режим команд: нажми микрофон, произнеси команду и дождись ответа.";
    };
  });

  $("sendTextButton").onclick = () => {
    const input = $("voiceTextInput");
    const message = input.value.trim();

    if (message && !busy) {
      show("Ты", message);
      input.value = "";
      askJarvis(message);
    }
  };

  $("voiceTextInput").onkeydown = event => {
    if (event.key === "Enter") {
      event.preventDefault();
      $("sendTextButton").click();
    }
  };

  if ("speechSynthesis" in window) {
    loadVoices();
    speechSynthesis.onvoiceschanged = loadVoices;
  }

  if (!SR) {
    $("voiceHint").textContent =
      "Голосовой ввод зависит от поддержки браузера. Можно начать с текстового поля.";
  }
})();
