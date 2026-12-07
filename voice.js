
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

  let previousInteractionId = localStorage.getItem(
    "jarvis_previous_interaction_id"
  );

  function status(text, state = "") {
    $("voiceStatus").textContent = text;
    $("voiceOrb").classList.toggle("listening", state === "listen");
    $("voiceOrb").classList.toggle("speaking", state === "speak");
    $("micButton").classList.toggle("listening", state === "listen");
    $("micButton").textContent = state === "listen"
      ? "■ Остановить"
      : "🎙 Начать говорить";
  }

  function show(who, text) {
    $("voiceTranscript").textContent = who + ": " + text;
  }

  function loadVoices() {
    if (!("speechSynthesis" in window)) return;

    voices = speechSynthesis.getVoices();

    const select = $("voiceSelect");
    if (!select) return;

    const old = select.value;

    select.innerHTML =
      '<option value="auto">Женский голос (автовыбор)</option>';

    voices.forEach((voice, index) => {
      if (voice.lang && voice.lang.toLowerCase().startsWith("ru")) {
        const option = document.createElement("option");
        option.value = String(index);
        option.textContent = voice.name + " — " + voice.lang;
        select.append(option);
      }
    });

    if ([...select.options].some(option => option.value === old)) {
      select.value = old;
    }
  }

  function unlockVoice() {
    if (!("speechSynthesis" in window)) return;

    try {
      speechSynthesis.cancel();
      speechSynthesis.resume();

      const unlock = new SpeechSynthesisUtterance(" ");
      unlock.lang = "ru-RU";
      unlock.volume = 0;
      unlock.rate = 1;

      speechSynthesis.speak(unlock);
    } catch (error) {
      console.error("Не удалось активировать голос:", error);
    }
  }

  function continueDialog() {
    if (mode !== "dialog" || !dialogActive) return;

    if (dialogResumeTimer) {
      clearTimeout(dialogResumeTimer);
    }

    status("Готов слушать…");

    dialogResumeTimer = setTimeout(() => {
      if (
        mode === "dialog" &&
        dialogActive &&
        !listening &&
        !busy &&
        !rec
      ) {
        startListening();
      }
    }, 1000);
  }

  function say(text) {
    if (!$("speakToggle").checked || !("speechSynthesis" in window)) {
      status("Ответ готов");
      continueDialog();
      return;
    }

    try {
      loadVoices();

      speechSynthesis.cancel();
      speechSynthesis.resume();

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "ru-RU";

      const russian = voices.filter(v =>
        v.lang && v.lang.toLowerCase().startsWith("ru")
      );

      const selected = $("voiceSelect").value;

      utterance.voice = selected === "auto"
        ? (
            russian.find(v =>
              /female|woman|anna|alena|milena|katya|irina/i.test(v.name)
            ) || russian[0] || null
          )
        : (voices[Number(selected)] || null);

      utterance.rate = 0.96;
      utterance.pitch = 1.05;

      utterance.onstart = () => {
        status("JARVIS отвечает…", "speak");
      };

      utterance.onend = () => {
        continueDialog();
        if (mode !== "dialog" || !dialogActive) {
          status(mode === "dialog" ? "Твой ход" : "Готов к команде");
        }
      };

      utterance.onerror = event => {
        console.error("Ошибка озвучивания:", event.error);
        status("Не удалось озвучить ответ");
        continueDialog();
      };

      speechSynthesis.speak(utterance);

    } catch (error) {
      console.error("Ошибка голосового движка:", error);
      status("Ошибка озвучивания");
      continueDialog();
    }
  }

  async function handleTaskCommand(message) {
    const text = message.trim()
      .replace(/^(?:эй\s+)?джарвис[\s,:.!?—-]*/i, "")
      .trim();

    const normalized = text
      .toLowerCase()
      .replace(/ё/g, "е")
      .replace(/[–—−]/g, "-")
      .replace(/\s*-\s*/g, "-")
      .trim();

    const app = window.JARVIS_APP;

    if (!app) return "Приложение JARVIS ещё не готово.";

    function checkDate(year, month, day) {
      if (
        year < 1000 || year > 9999 ||
        month < 1 || month > 12 ||
        day < 1 || day > 31
      ) {
        return null;
      }

      const date = new Date(Date.UTC(year, month - 1, day));

      if (
        date.getUTCFullYear() !== year ||
        date.getUTCMonth() !== month - 1 ||
        date.getUTCDate() !== day
      ) {
        return null;
      }

      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }

    function parseEventDate(value) {
      const source = value
        .toLowerCase()
        .replace(/ё/g, "е")
        .replace(/[–—−]/g, "-")
        .replace(/[,.]/g, " ")
        .replace(/\s+/g, " ")
        .trim();

      let match;

      // Формат ГГГГ-ММ-ДД
      match = source.match(
        /(?:^|\D)(\d{4})\s*-\s*(\d{1,2})\s*-\s*(\d{1,2})(?!\d)/
      );

      if (match) {
        return checkDate(+match[1], +match[2], +match[3]);
      }

      // Форматы ДД.ММ.ГГГГ, ДД-ММ-ГГГГ, ДД ММ ГГГГ.
      // Учитываем окончания, которые часто добавляет распознавание речи.
      match = source.match(
        /(?:^|\D)(\d{1,2})(?:-?(?:е|го|ый|ое|ого))?\s*[./ -]\s*(\d{1,2})(?:-?(?:е|го|ый|ое|ого))?\s*[./ -]\s*(\d{4})(?:-?(?:е|го|ый|ое|ого))?(?!\d)/
      );

      if (match) {
        return checkDate(+match[3], +match[2], +match[1]);
      }

      // Цифры без разделителей: 10 12 2026.
      match = source.match(
        /(?:^|\D)(\d{1,2})\s+(\d{1,2})\s+(\d{4})(?!\d)/
      );

      if (match) {
        return checkDate(+match[3], +match[2], +match[1]);
      }

      // Числа, распознанные голосом с окончаниями.
      match = source.match(
        /(?:^|\D)(\d{1,2})(?:-?(?:е|го|ый|ое|ого))?\s+(\d{1,2})(?:-?(?:е|го|ый|ое|ого))?\s+(\d{4})(?:-?(?:е|го|ый|ое|ого))?(?!\d)/
      );

      if (match) {
        return checkDate(+match[3], +match[2], +match[1]);
      }

      // Числительные на русском языке.
      const numbers = {
        "первое": 1, "первого": 1, "первый": 1,
        "второе": 2, "второго": 2, "второй": 2,
        "третье": 3, "третьего": 3, "третий": 3,
        "четвертое": 4, "четвертого": 4, "четвертый": 4,
        "пятое": 5, "пятого": 5, "пятый": 5,
        "шестое": 6, "шестого": 6, "шестой": 6,
        "седьмое": 7, "седьмого": 7, "седьмой": 7,
        "восьмое": 8, "восьмого": 8, "восьмой": 8,
        "девятое": 9, "девятого": 9, "девятый": 9,
        "десятое": 10, "десятого": 10, "десятый": 10,
        "одиннадцатое": 11, "одиннадцатого": 11,
        "двенадцатое": 12, "двенадцатого": 12,
        "тринадцатое": 13, "тринадцатого": 13,
        "четырнадцатое": 14, "четырнадцатого": 14,
        "пятнадцатое": 15, "пятнадцатого": 15,
        "шестнадцатое": 16, "шестнадцатого": 16,
        "семнадцатое": 17, "семнадцатого": 17,
        "восемнадцатое": 18, "восемнадцатого": 18,
        "девятнадцатое": 19, "девятнадцатого": 19,
        "двадцатое": 20, "двадцатого": 20,
        "двадцать": 20,
        "двадцать первое": 21,
        "двадцать второе": 22,
        "двадцать третье": 23,
        "двадцать четвертое": 24,
        "двадцать пятое": 25,
        "двадцать шестое": 26,
        "двадцать седьмое": 27,
        "двадцать восьмое": 28,
        "двадцать девятое": 29,
        "тридцатое": 30, "тридцатого": 30,
        "тридцать первое": 31
      };

      const months = {
        "января": 1, "январь": 1,
        "февраля": 2, "февраль": 2,
        "марта": 3, "март": 3,
        "апреля": 4, "апрель": 4,
        "мая": 5, "май": 5,
        "июня": 6, "июнь": 6,
        "июля": 7, "июль": 7,
        "августа": 8, "август": 8,
        "сентября": 9, "сентябрь": 9,
        "октября": 10, "октябрь": 10,
        "ноября": 11, "ноябрь": 11,
        "декабря": 12, "декабрь": 12
      };

      const wordValues = {
        "ноль": 0,
        "один": 1, "одна": 1, "два": 2, "две": 2,
        "три": 3, "четыре": 4, "пять": 5,
        "шесть": 6, "семь": 7, "восемь": 8,
        "девять": 9, "десять": 10,
        "одиннадцать": 11, "двенадцать": 12,
        "тринадцать": 13, "четырнадцать": 14,
        "пятнадцать": 15, "шестнадцать": 16,
        "семнадцать": 17, "восемнадцать": 18,
        "девятнадцать": 19,
        "двадцать": 20, "тридцать": 30
      };

      function wordNumber(words) {
        const phrase = words.trim();

        if (numbers[phrase] !== undefined) return numbers[phrase];
        if (wordValues[phrase] !== undefined) return wordValues[phrase];

        const parts = phrase.split(/\s+/);

        if (parts.length === 2) {
          const first = wordValues[parts[0]];
          const second = wordValues[parts[1]];

          if (first !== undefined && second !== undefined) {
            return first + second;
          }
        }

        return null;
      }

      // Вариант: «десятое декабря две тысячи двадцать шестого года».
      const monthWordPattern =
        "(января|январь|февраля|февраль|марта|март|апреля|апрель|мая|май|июня|июнь|июля|июль|августа|август|сентября|сентябрь|октября|октябрь|ноября|ноябрь|декабря|декабрь)";

      const dayWordPattern =
        "(первое|первого|первый|второе|второго|второй|третье|третьего|третий|четвертое|четвертого|четвертый|пятое|пятого|пятый|шестое|шестого|шестой|седьмое|седьмого|седьмой|восьмое|восьмого|восьмой|девятое|девятого|девятый|десятое|десятого|десятый|одиннадцатое|одиннадцатого|двенадцатое|двенадцатого|тринадцатое|тринадцатого|четырнадцатое|четырнадцатого|пятнадцатое|пятнадцатого|шестнадцатое|шестнадцатого|семнадцатое|семнадцатого|восемнадцатое|восемнадцатого|девятнадцатое|девятнадцатого|двадцатое|двадцатого|двадцать первое|двадцать второе|двадцать третье|двадцать четвертое|двадцать пятое|двадцать шестое|двадцать седьмое|двадцать восьмое|двадцать девятое|тридцатое|тридцатого|тридцать первое)";

      match = source.match(
        new RegExp(
          "\\b" + dayWordPattern + "\\s+" +
          monthWordPattern +
          "\\s+(?:две\\s+тысячи\\s+)?([а-я]+)(?:\\s+([а-я]+))?(?:\\s+года?)?\\b"
        )
      );

      if (match) {
        const day = wordNumber(match[1]);
        const month = months[match[2]];
        const yearWords = match[3] + (match[4] ? " " + match[4] : "");

        let year = null;

        const yearDigits = yearWords.match(/\d{4}/);
        if (yearDigits) {
          year = Number(yearDigits[0]);
        } else {
          const yearNumber = wordNumber(yearWords);
          if (yearNumber !== null) year = 2000 + yearNumber;
        }

        if (day && month && year) {
          return checkDate(year, month, day);
        }
      }

      // Вариант: «десятое двенадцатое две тысячи двадцать шестого».
      const yearMatch = source.match(
        /две\s+тысячи\s+(двадцать|тридцать)\s+(первое|первого|второе|второго|третье|третьего|четвертое|четвертого|пятое|пятого|шестое|шестого|седьмое|седьмого|восьмое|восьмого|девятое|девятого|десятое|десятого)/
      );

      if (yearMatch) {
        const tens = yearMatch[1] === "двадцать" ? 20 : 30;
        const yearUnit = numbers[yearMatch[2]];
        const year = 2000 + tens + yearUnit;

        const beforeYear = source.slice(0, yearMatch.index).trim();
        const parts = beforeYear.split(/\s+/);

        if (parts.length >= 2) {
          const day = wordNumber(parts[0]);
          const month = wordNumber(parts[1]);

          if (day !== null && month !== null) {
            return checkDate(year, month, day);
          }
        }
      }

      // Вариант: «десятое двенадцатое 2026».
      match = source.match(
        /\b([а-я]+)\s+([а-я]+)\s+(\d{4})\b/
      );

      if (match) {
        const day = wordNumber(match[1]);
        const month = wordNumber(match[2]);

        if (day !== null && month !== null) {
          return checkDate(+match[3], month, day);
        }
      }

      return null;
    }

    // Добавление цели
    const addGoalMatch = text.match(
      /^(?:добавь|добавить|создай|запиши)\s+цель\s+(.+)$/i
    );

    if (addGoalMatch) {
      const result = await app.addGoalConfirmed(addGoalMatch[1]);
      return result.message;
    }

    // Добавление события
    const eventIntent =
      /^(?:(?:добавь|добавить|создай|запиши|запланируй)\s+)?(?:событие|встречу|встреча|мероприятие)(?=\s|$)/i.test(normalized);

    if (eventIntent) {
      const eventMatch = normalized.match(
        /^(?:(?:добавь|добавить|создай|запиши|запланируй)\s+)?(?:событие|встречу|встреча|мероприятие)(?:\s+(.+?))?\s+на\s+(.+)$/i
      );

      if (!eventMatch) {
        return "Я поняла, что ты хочешь добавить событие, но не нашла дату. Назови её, например: 10 12 2026.";
      }

      const eventText = (eventMatch[1] || "").trim();
      const eventDate = parseEventDate(eventMatch[2]);

      if (!eventText) {
        return "Дату я распознала. Теперь назови, пожалуйста, само событие, например: встреча с друзьями.";
      }

      if (!eventDate) {
        return "Я поняла, что это событие, но не смогла распознать дату. Попробуй сказать: десятое декабря две тысячи двадцать шестого года.";
      }

      const result = await app.addEventConfirmed(eventText, eventDate);
      return result.message;
    }

    // Не превращаем нераспознанное событие в задачу.
    if (/(?:^|\s)событи[еяюе](?:\s|$)/i.test(normalized)) {
      return "Похоже, ты хочешь добавить событие. Укажи его название и дату, например: добавь событие встреча с друзьями на десятое декабря две тысячи двадцать шестого года.";
    }

    // Добавление обычной задачи
    const addTaskMatch = text.match(
      /^(?:добавь|добавить|создай)\s+(?:задачу\s+)?(.+)$/i
    );

    if (addTaskMatch) {
      const result = await app.addTaskConfirmed(addTaskMatch[1]);
      return result.message;
    }

    // Показать задачи
    if (/^(?:покажи|список|мои)\s+(?:все\s+)?задачи$/i.test(text)) {
      const result = await app.getSnapshot();
      if (!result.ok) return result.message;

      const tasks = result.data.tasks;

      if (!tasks.length) return "Пока задач нет.";

      return "Твои задачи:\n" + tasks.map((task, i) =>
        `${i + 1}. ${task.done ? "✓" : "○"} ${task.text}`
      ).join("\n");
    }

    // Завершить задачу
    const doneMatch = text.match(
      /^(?:выполнил|выполнена|заверши|отметь выполненной)\s+задачу\s+(.+)$/i
    );

    if (doneMatch) {
      const result = await app.completeTaskConfirmed(doneMatch[1]);
      return result.message;
    }

    // Показать цели
    if (/^(?:покажи|список|мои)\s+(?:все\s+)?цели$/i.test(text)) {
      const result = await app.getSnapshot();
      if (!result.ok) return result.message;

      const goals = result.data.goals;

      if (!goals.length) return "Пока записанных целей нет.";

      return "Твои цели:\n" + goals.map((goal, i) =>
        `${i + 1}. ${goal.text}`
      ).join("\n");
    }

    // Показать события
    if (/^(?:покажи|список|мои)\s+(?:все\s+)?события$/i.test(text)) {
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

      const response = await fetch(API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          message,
          ...(previousInteractionId
            ? { previousInteractionId }
            : {})
        })
      });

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
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        listening = true;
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
          show("Ты", visibleText);
        }

        if (receivedFinal && finalTranscript.trim() && !submitted) {
          submitted = true;
          askJarvis(finalTranscript.trim());
        }
      };

      recognition.onerror = event => {
        listening = false;

        if (rec === recognition) rec = null;

        if (event.error === "aborted") {
          status(
            mode === "dialog" && dialogActive
              ? "Готов продолжить разговор"
              : "Готов к команде"
          );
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
      };

      recognition.onend = () => {
        listening = false;

        if (rec === recognition) rec = null;

        if (!submitted && finalTranscript.trim()) {
          submitted = true;
          askJarvis(finalTranscript.trim());
          return;
        }

        if ($("voiceStatus").textContent === "Слушаю тебя…") {
          status(mode === "dialog" ? "Твой ход" : "Готов к команде");
        }
      };

      recognition.start();

    } catch (error) {
      listening = false;
      rec = null;

      console.error("Ошибка запуска микрофона:", error);

      status("Не удалось включить микрофон");
      show("JARVIS", "Не удалось запустить распознавание. Попробуй нажать кнопку ещё раз.");
    }
  }

  $("micButton").onclick = () => {
    if (listening && rec) {
      dialogActive = false;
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
