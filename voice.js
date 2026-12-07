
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
  const text = message.trim();
  const app = window.JARVIS_APP;

  if (!app) return "Приложение JARVIS ещё не готово.";

  // Добавление цели
  const addGoalMatch = text.match(
    /^(?:добавь|добавить|создай|запиши)\s+цель\s+(.+)$/i
  );

  if (addGoalMatch) {
    const result = await app.addGoalConfirmed(addGoalMatch[1]);
    return result.message;
  }

  // Добавление события
  const addEventMatch = text.match(
    /^(?:добавь|добавить|создай|запиши)\s+событие\s+(.+?)\s+на\s+(\d{4}-\d{2}-\d{2})$/i
  );

  if (addEventMatch) {
    const result = await app.addEventConfirmed(
      addEventMatch[1],
      addEventMatch[2]
    );
    return result.message;
  }

  // Добавление задачи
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

