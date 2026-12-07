const $ = id => document.getElementById(id);

const SUPABASE_URL = "https://tlhgppsopqdpbhavskfv.supabase.co";
const SUPABASE_KEY = "sb_publishable_UhFtHmCq3sL6TF4AcMaOvA_pjFRMpWc";

const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_KEY
);

let currentUser = null;
let tasks = [];
let goals = [];
let events = [];
let loadingVersion = 0;

const now = new Date();
$("todayLine").textContent = now.toLocaleDateString("ru-RU", {
  weekday: "long",
  day: "numeric",
  month: "long"
});

function showAuthStatus(message) {
  const el = $("authStatus");
  if (el) el.textContent = message;
}

function updateAuthInterface(session) {
  if ($("loginForm")) $("loginForm").hidden = !!session;
  if ($("logoutButton")) $("logoutButton").hidden = !session;

  if (session) {
    showAuthStatus(
      "JARVIS подключён к аккаунту: " +
      (session.user.email || "пользователь")
    );
  } else {
    showAuthStatus("Войди, чтобы подключить облачную память JARVIS.");
  }
}

function showCloudError(error) {
  console.error("JARVIS Supabase:", error);
  showAuthStatus("Ошибка облачной памяти: " + error.message);
}

// ========================================
// ЗАГРУЗКА ДАННЫХ ИЗ ОБЛАКА
// ========================================

async function loadCloudData() {
  if (!currentUser) return;

  const version = ++loadingVersion;
  showAuthStatus("Загружаю облачную память JARVIS...");

  const [taskResult, goalResult, eventResult] = await Promise.all([
    supabaseClient.from("tasks")
      .select("*")
      .order("created_at", { ascending: true }),

    supabaseClient.from("goals")
      .select("*")
      .order("created_at", { ascending: true }),

    supabaseClient.from("events")
      .select("*")
      .order("date", { ascending: true })
  ]);

  if (version !== loadingVersion) return;

  const error =
    taskResult.error || goalResult.error || eventResult.error;

  if (error) {
    showCloudError(error);
    return;
  }

  tasks = (taskResult.data || []).map(t => ({
    id: t.id,
    text: t.text,
    done: t.done,
    due_date: t.due_date || null
  }));

  goals = (goalResult.data || []).map(g => ({
    id: g.id,
    text: g.text
  }));

  events = (eventResult.data || []).map(e => ({
    id: e.id,
    text: e.text,
    date: e.date
  }));

  renderTasks();
  renderGoals();
  renderEvents();

  showAuthStatus("Облачная память JARVIS синхронизирована.");
}

// ========================================
// АВТОРИЗАЦИЯ
// ========================================

$("loginForm").addEventListener("submit", async e => {
  e.preventDefault();

  const email = $("loginEmail").value.trim();
  const password = $("loginPassword").value;
  const button = $("loginForm").querySelector('button[type="submit"]');

  button.disabled = true;
  showAuthStatus("Выполняю вход в JARVIS...");

  const { data, error } = await supabaseClient.auth.signInWithPassword({
    email,
    password
  });

  button.disabled = false;

  if (error) {
    showAuthStatus("Ошибка входа: " + error.message);
    return;
  }

  $("loginPassword").value = "";
  currentUser = data.user;
  updateAuthInterface(data.session);
  await loadCloudData();
});

$("logoutButton").addEventListener("click", async () => {
  showAuthStatus("Выполняю выход...");

  const { error } = await supabaseClient.auth.signOut();

  if (error) {
    showCloudError(error);
    return;
  }

  currentUser = null;
  loadingVersion++;
  tasks = [];
  goals = [];
  events = [];

  renderTasks();
  renderGoals();
  renderEvents();
  updateAuthInterface(null);
});

supabaseClient.auth.onAuthStateChange((event, session) => {
  if (event === "INITIAL_SESSION") {
    currentUser = session?.user || null;
    updateAuthInterface(session);

    if (currentUser) {
      loadCloudData();
    }
  }
});

// ========================================
// ЗАДАЧИ
// ========================================

function formatTaskDueDate(value) {
  if (!value) return "";

  const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return "";

  const date = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    12
  );

  return "Срок: " + date.toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric"
  });
}

function renderTasks() {
  const el = $("taskList");
  el.innerHTML = "";

  if (!tasks.length) {
    el.className = "items empty";
    el.textContent = "Пока задач нет. Добавь первую.";
  } else {
    el.className = "items";

    tasks.forEach(task => {
      const r = document.createElement("div");
      r.className = "item" + (task.done ? " done" : "");

      const c = document.createElement("input");
      c.type = "checkbox";
      c.checked = task.done;

      c.onchange = async () => {
        const previous = task.done;
        task.done = c.checked;
        renderTasks();

        const { error } = await supabaseClient
          .from("tasks")
          .update({ done: task.done })
          .eq("id", task.id);

        if (error) {
          task.done = previous;
          renderTasks();
          showCloudError(error);
        }
      };

      const s = document.createElement("span");
      s.className = "item-text";
      s.textContent = task.text;

      const dueDateText = formatTaskDueDate(task.due_date);
      if (dueDateText) {
        const dateLabel = document.createElement("small");
        dateLabel.className = "task-due-date";
        dateLabel.textContent = dueDateText;
        s.append(document.createElement("br"), dateLabel);
      }

      const d = document.createElement("button");
      d.className = "delete";
      d.textContent = "×";

      d.onclick = async () => {
        const { error } = await supabaseClient
          .from("tasks")
          .delete()
          .eq("id", task.id);

        if (error) {
          showCloudError(error);
          return;
        }

        tasks = tasks.filter(t => t.id !== task.id);
        renderTasks();
      };

      r.append(c, s, d);
      el.append(r);
    });
  }

  $("taskCount").textContent =
    `${tasks.filter(t => t.done).length} / ${tasks.length}`;
}

// ========================================
// ЦЕЛИ
// ========================================

function renderGoals() {
  const el = $("goalList");
  el.innerHTML = "";

  if (!goals.length) {
    el.className = "items empty";
    el.textContent = "Пока целей нет. Запиши одну важную.";
  } else {
    el.className = "items";

    goals.forEach(goal => {
      const r = document.createElement("div");
      const s = document.createElement("span");
      const d = document.createElement("button");

      r.className = "item";
      s.className = "item-text";
      s.textContent = goal.text;

      d.className = "delete";
      d.textContent = "×";

      d.onclick = async () => {
        const { error } = await supabaseClient
          .from("goals")
          .delete()
          .eq("id", goal.id);

        if (error) {
          showCloudError(error);
          return;
        }

        goals = goals.filter(g => g.id !== goal.id);
        renderGoals();
      };

      r.append(s, d);
      el.append(r);
    });
  }
}

// ========================================
// СОБЫТИЯ
// ========================================

function renderEvents() {
  const el = $("eventList");
  el.innerHTML = "";

  if (!events.length) {
    el.className = "items empty";
    el.textContent =
      "Добавь важные даты, чтобы держать их в одном месте.";
  } else {
    el.className = "items";

    [...events]
      .sort((a, b) => a.date.localeCompare(b.date))
      .forEach(event => {
        const r = document.createElement("div");
        const s = document.createElement("span");
        const d = document.createElement("button");

        r.className = "item";
        s.className = "item-text";

        s.textContent =
          `${new Date(event.date + "T12:00:00").toLocaleDateString(
            "ru-RU",
            { day: "numeric", month: "long", year: "numeric" }
          )} — ${event.text}`;

        d.className = "delete";
        d.textContent = "×";

        d.onclick = async () => {
          const { error } = await supabaseClient
            .from("events")
            .delete()
            .eq("id", event.id);

          if (error) {
            showCloudError(error);
            return;
          }

          events = events.filter(e => e.id !== event.id);
          renderEvents();
        };

        r.append(s, d);
        el.append(r);
      });
  }
}

// ========================================
// ДОБАВЛЕНИЕ ЗАДАЧ
// ========================================

$("taskForm").onsubmit = async e => {
  e.preventDefault();

  if (!currentUser) {
    showAuthStatus("Сначала войди в аккаунт JARVIS.");
    return;
  }

  const text = $("taskInput").value.trim();
  if (!text) return;

  const button = $("taskForm").querySelector('button[type="submit"]');
  if (button) button.disabled = true;

  const { data, error } = await supabaseClient
    .from("tasks")
    .insert({ text, done: false, due_date: null })
    .select()
    .single();

  if (button) button.disabled = false;

  if (error) {
    showCloudError(error);
    return;
  }

  tasks.push({
    id: data.id,
    text: data.text,
    done: data.done,
    due_date: data.due_date || null
  });

  $("taskInput").value = "";
  renderTasks();
};

// ========================================
// ДОБАВЛЕНИЕ ЦЕЛЕЙ
// ========================================

$("goalForm").onsubmit = async e => {
  e.preventDefault();

  if (!currentUser) {
    showAuthStatus("Сначала войди в аккаунт JARVIS.");
    return;
  }

  const text = $("goalInput").value.trim();
  if (!text) return;

  const { data, error } = await supabaseClient
    .from("goals")
    .insert({ text })
    .select()
    .single();

  if (error) {
    showCloudError(error);
    return;
  }

  goals.push({
    id: data.id,
    text: data.text
  });

  $("goalInput").value = "";
  renderGoals();
};

// ========================================
// ДОБАВЛЕНИЕ СОБЫТИЙ
// ========================================

$("eventForm").onsubmit = async e => {
  e.preventDefault();

  if (!currentUser) {
    showAuthStatus("Сначала войди в аккаунт JARVIS.");
    return;
  }

  const text = $("eventInput").value.trim();
  const date = $("eventDate").value;

  if (!text || !date) return;

  const { data, error } = await supabaseClient
    .from("events")
    .insert({ text, date })
    .select()
    .single();

  if (error) {
    showCloudError(error);
    return;
  }

  events.push({
    id: data.id,
    text: data.text,
    date: data.date
  });

  $("eventInput").value = "";
  $("eventDate").value = "";
  renderEvents();
};

// ========================================
// ЛИЧНАЯ ЗАМЕТКА
// ========================================

$("saveReflection").onclick = () => {
  localStorage.setItem("jarvis_reflection", $("reflection").value);
  $("reflectionStatus").textContent =
    "Заметка сохранена на этом устройстве.";
};

$("reflection").value =
  localStorage.getItem("jarvis_reflection") || "";

// ========================================
// БРИФИНГ
// ========================================

$("briefBtn").onclick = () => {
  const open = tasks.filter(t => !t.done);

  $("briefText").textContent = tasks.length
    ? `У тебя ${open.length} невыполненных задач и ${goals.length} записанных целей. ${
        open.length
          ? "Ближайший фокус: " + open[0].text + "."
          : "Все задачи отмечены выполненными — отличная работа."
      }`
    : "Пока задач нет. Добавь одну важную задачу, с которой стоит начать.";

  $("briefDialog").showModal();
};

$("closeBrief").onclick = () => $("briefDialog").close();

// ========================================
// ВКЛАДКИ
// ========================================

document.querySelectorAll(".tab").forEach(b => {
  b.onclick = () => {
    document.querySelectorAll(".tab").forEach(x =>
      x.classList.toggle("active", x === b)
    );

    document.querySelectorAll(".view").forEach(x =>
      x.classList.toggle("active", x.id === b.dataset.tab)
    );
  };
});

// ========================================
// SERVICE WORKER
// ========================================

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  let refreshing = false;

  if (navigator.serviceWorker.controller) {
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    });
  }

  navigator.serviceWorker.register("./sw.js", {
    updateViaCache: "none"
  }).then(registration => {
    registration.update().catch(() => {});
  }).catch(() => {});
}

// ========================================
// ГОЛОСОВОЙ API JARVIS
// ========================================

async function refreshAssistantData() {
  if (!currentUser) {
    throw new Error("Сначала войди в аккаунт JARVIS.");
  }

  const [taskResult, goalResult, eventResult] = await Promise.all([
    supabaseClient.from("tasks")
      .select("id, text, done, due_date")
      .order("created_at", { ascending: true }),

    supabaseClient.from("goals")
      .select("id, text")
      .order("created_at", { ascending: true }),

    supabaseClient.from("events")
      .select("id, text, date")
      .order("date", { ascending: true })
  ]);

  const error = taskResult.error || goalResult.error || eventResult.error;
  if (error) throw error;

  tasks = (taskResult.data || []).map(item => ({
    id: item.id,
    text: item.text,
    done: item.done,
    due_date: item.due_date || null
  }));

  goals = (goalResult.data || []).map(item => ({
    id: item.id,
    text: item.text
  }));

  events = (eventResult.data || []).map(item => ({
    id: item.id,
    text: item.text,
    date: item.date
  }));

  renderTasks();
  renderGoals();
  renderEvents();

  return {
    tasks: tasks.map(item => ({ ...item })),
    goals: goals.map(item => ({ ...item })),
    events: events.map(item => ({ ...item }))
  };
}

function assistantError(error) {
  console.error("JARVIS assistant action:", error);

  return {
    ok: false,
    message: error?.message || "Не удалось выполнить действие в облаке."
  };
}

window.JARVIS_APP = {
  // Старый интерфейс оставлен для совместимости с текущим voice.js.

  getTasks() {
    return tasks.map(task => ({
      text: task.text,
      done: task.done,
      due_date: task.due_date || null
    }));
  },

  addTask(text) {
    text = String(text || "").trim();

    if (!text || text.length > 120) {
      return {
        ok: false,
        message: "Название задачи пустое или слишком длинное."
      };
    }

    if (!currentUser) {
      return {
        ok: false,
        message: "Сначала войди в аккаунт JARVIS."
      };
    }

    supabaseClient.from("tasks")
      .insert({ text, done: false, due_date: null })
      .select()
      .single()
      .then(({ data, error }) => {
        if (error) {
          showCloudError(error);
          return;
        }

        tasks.push({
          id: data.id,
          text: data.text,
          done: data.done,
          due_date: data.due_date || null
        });

        renderTasks();
      });

    return {
      ok: true,
      message: "Отправляю задачу в облако: " + text
    };
  },

  completeTask(searchText) {
    const query = String(searchText || "").trim().toLowerCase();

    if (!query) {
      return {
        ok: false,
        message: "Укажи название задачи."
      };
    }

    const task = tasks.find(item =>
      !item.done && item.text.toLowerCase().includes(query)
    );

    if (!task) {
      return {
        ok: false,
        message: "Не нашла такую невыполненную задачу."
      };
    }

    if (!currentUser) {
      return {
        ok: false,
        message: "Сначала войди в аккаунт JARVIS."
      };
    }

    task.done = true;
    renderTasks();

    supabaseClient.from("tasks")
      .update({ done: true })
      .eq("id", task.id)
      .then(({ error }) => {
        if (error) {
          task.done = false;
          renderTasks();
          showCloudError(error);
        }
      });

    return {
      ok: true,
      message: "Задача выполнена: " + task.text
    };
  },

  // Новый API с подтверждением результата от Supabase.

  async getSnapshot() {
    try {
      const data = await refreshAssistantData();
      return { ok: true, data };
    } catch (error) {
      return assistantError(error);
    }
  },

  async addTaskConfirmed(text, dueDate = null) {
    text = String(text || "").trim();
    dueDate = dueDate ? String(dueDate).trim() : null;

    if (!text || text.length > 120) {
      return {
        ok: false,
        message: "Название задачи должно содержать от 1 до 120 символов."
      };
    }

    if (dueDate) {
      const dateMatch = dueDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);

      if (!dateMatch) {
        return {
          ok: false,
          message: "Не удалось сохранить срок: дата должна быть в формате ГГГГ-ММ-ДД."
        };
      }

      const year = Number(dateMatch[1]);
      const month = Number(dateMatch[2]);
      const day = Number(dateMatch[3]);

      const leap =
        year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);

      const monthDays = [
        31,
        leap ? 29 : 28,
        31, 30, 31, 30, 31, 31, 30, 31, 30, 31
      ];

      if (
        year < 1 ||
        month < 1 ||
        month > 12 ||
        day < 1 ||
        day > monthDays[month - 1]
      ) {
        return {
          ok: false,
          message: "Такой даты выполнения нет в календаре."
        };
      }
    }

    if (!currentUser) {
      return {
        ok: false,
        message: "Сначала войди в аккаунт JARVIS."
      };
    }

    try {
      const { data, error } = await supabaseClient
        .from("tasks")
        .insert({ text, done: false, due_date: dueDate })
        .select("id, text, done, due_date")
        .single();

      if (error) throw error;

      tasks.push({
        id: data.id,
        text: data.text,
        done: data.done,
        due_date: data.due_date || null
      });

      renderTasks();

      return {
        ok: true,
        message: data.due_date
          ? "Задача добавлена и сохранена со сроком."
          : "Задача добавлена и сохранена.",
        data: { ...data }
      };
    } catch (error) {
      return assistantError(error);
    }
  },

  async completeTaskConfirmed(searchText) {
    const query = String(searchText || "")
      .trim()
      .toLocaleLowerCase("ru-RU");

    if (!query) {
      return {
        ok: false,
        message: "Укажи название задачи."
      };
    }

    if (!currentUser) {
      return {
        ok: false,
        message: "Сначала войди в аккаунт JARVIS."
      };
    }

    try {
      await refreshAssistantData();

      const matches = tasks.filter(item =>
        !item.done &&
        item.text.toLocaleLowerCase("ru-RU").includes(query)
      );

      if (matches.length === 0) {
        return {
          ok: false,
          message: "Не нашла такую невыполненную задачу."
        };
      }

      if (matches.length > 1) {
        return {
          ok: false,
          message: "Нашла несколько похожих задач. Уточни название."
        };
      }

      const task = matches[0];

      const { data, error } = await supabaseClient
        .from("tasks")
        .update({ done: true })
        .eq("id", task.id)
        .select("id, text, done")
        .single();

      if (error) throw error;

      task.done = data.done;
      renderTasks();

      return {
        ok: true,
        message: "Задача выполнена и сохранена.",
        data: { ...data }
      };
    } catch (error) {
      return assistantError(error);
    }
  },

  // Добавление цели с подтверждением Supabase

  async addGoalConfirmed(text) {
    text = String(text || "").trim();

    if (!text || text.length > 240) {
      return {
        ok: false,
        message: "Название цели должно содержать от 1 до 240 символов."
      };
    }

    if (!currentUser) {
      return {
        ok: false,
        message: "Сначала войди в аккаунт JARVIS."
      };
    }

    try {
      const { data, error } = await supabaseClient
        .from("goals")
        .insert({ text })
        .select("id, text")
        .single();

      if (error) throw error;

      goals.push({ id: data.id, text: data.text });
      renderGoals();

      return {
        ok: true,
        message: "Цель сохранена.",
        data: { ...data }
      };
    } catch (error) {
      return assistantError(error);
    }
  },

  // Добавление события с подтверждением Supabase

  async addEventConfirmed(text, date) {
    text = String(text || "").trim();
    date = String(date || "").trim();

    if (!text || text.length > 240) {
      return {
        ok: false,
        message: "Название события должно содержать от 1 до 240 символов."
      };
    }

    const dateMatch = date.match(/^(\d{4})-(\d{2})-(\d{2})$/);

    if (!dateMatch) {
      return {
        ok: false,
        message: "Укажи корректную дату в формате ГГГГ-ММ-ДД."
      };
    }

    const year = Number(dateMatch[1]);
    const month = Number(dateMatch[2]);
    const day = Number(dateMatch[3]);

    const isLeapYear =
      year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);

    const daysInMonth = [
      31,
      isLeapYear ? 29 : 28,
      31, 30, 31, 30, 31, 31, 30, 31, 30, 31
    ];

    if (
      year < 1 ||
      month < 1 ||
      month > 12 ||
      day < 1 ||
      day > daysInMonth[month - 1]
    ) {
      return {
        ok: false,
        message: "Такой даты в календаре нет. Проверь дату и повтори."
      };
    }

    if (!currentUser) {
      return {
        ok: false,
        message: "Сначала войди в аккаунт JARVIS."
      };
    }

    try {
      const { data, error } = await supabaseClient
        .from("events")
        .insert({ text, date })
        .select("id, text, date")
        .single();

      if (error) throw error;

      events.push({
        id: data.id,
        text: data.text,
        date: data.date
      });

      renderEvents();

      return {
        ok: true,
        message: "Событие сохранено.",
        data: { ...data }
      };
    } catch (error) {
      return assistantError(error);
    }
  },

  // Удаление задачи

  async deleteTaskConfirmed(id) {
    if (!currentUser) {
      return { ok: false, message: "Сначала войди в аккаунт JARVIS." };
    }

    try {
      const { data, error } = await supabaseClient
        .from("tasks")
        .delete()
        .eq("id", id)
        .select("id")
        .maybeSingle();

      if (error) throw error;
      if (!data) {
        return {
          ok: false,
          message: "Задача не найдена или нет доступа к её удалению."
        };
      }

      tasks = tasks.filter(item => String(item.id) !== String(id));
      renderTasks();

      return { ok: true, message: "Задача удалена." };
    } catch (error) {
      return assistantError(error);
    }
  },

  // Удаление цели

  async deleteGoalConfirmed(id) {
    if (!currentUser) {
      return { ok: false, message: "Сначала войди в аккаунт JARVIS." };
    }

    try {
      const { data, error } = await supabaseClient
        .from("goals")
        .delete()
        .eq("id", id)
        .select("id")
        .maybeSingle();

      if (error) throw error;
      if (!data) {
        return {
          ok: false,
          message: "Цель не найдена или нет доступа к её удалению."
        };
      }

      goals = goals.filter(item => String(item.id) !== String(id));
      renderGoals();

      return { ok: true, message: "Цель удалена." };
    } catch (error) {
      return assistantError(error);
    }
  },

  // Удаление события

  async deleteEventConfirmed(id) {
    if (!currentUser) {
      return { ok: false, message: "Сначала войди в аккаунт JARVIS." };
    }

    try {
      const { data, error } = await supabaseClient
        .from("events")
        .delete()
        .eq("id", id)
        .select("id")
        .maybeSingle();

      if (error) throw error;
      if (!data) {
        return {
          ok: false,
          message: "Событие не найдено или нет доступа к его удалению."
        };
      }

      events = events.filter(item => String(item.id) !== String(id));
      renderEvents();

      return { ok: true, message: "Событие удалено." };
    } catch (error) {
      return assistantError(error);
    }
  }
};

// ========================================
// ПЕРВЫЙ ЗАПУСК
// ========================================

renderTasks();
renderGoals();
renderEvents();

supabaseClient.auth.getSession().then(({ data, error }) => {
  if (error) {
    showAuthStatus("Не удалось проверить вход: " + error.message);
    return;
  }

  if (data.session) {
    currentUser = data.session.user;
    updateAuthInterface(data.session);
    loadCloudData();
  } else {
    currentUser = null;
    updateAuthInterface(null);
  }
});
