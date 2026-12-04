
const $ = id => document.getElementById(id);

const read = (k, f = []) => {
  try {
    return JSON.parse(localStorage.getItem(k)) ?? f;
  } catch {
    return f;
  }
};

const write = (k, v) =>
  localStorage.setItem(k, JSON.stringify(v));

let tasks = read("jarvis_tasks");
let goals = read("jarvis_goals");
let events = read("jarvis_events");

const now = new Date();
$("todayLine").textContent = now.toLocaleDateString("ru-RU", {
  weekday: "long",
  day: "numeric",
  month: "long"
});

// ========================================
// SUPABASE — авторизация
// ========================================

const SUPABASE_URL = "https://tlhgppsopqdpbhavskfv.supabase.co";
const SUPABASE_KEY = "sb_publishable_UhFtHmCq3sL6TF4AcMaOvA_pjFRMpWc";

let supabaseClient = null;

const authStatus = $("authStatus");
const loginForm = $("loginForm");
const logoutButton = $("logoutButton");

function showAuthStatus(message) {
  if (authStatus) authStatus.textContent = message;
}

function updateAuthInterface(session) {
  if (loginForm) loginForm.hidden = !!session;
  if (logoutButton) logoutButton.hidden = !session;

  if (session) {
    showAuthStatus("JARVIS подключён к аккаунту: " +
      (session.user.email || "пользователь"));
  } else {
    showAuthStatus("Войди, чтобы подключить аккаунт JARVIS.");
  }
}

if (window.supabase?.createClient) {
  supabaseClient = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_KEY
  );

  supabaseClient.auth.getSession().then(({ data, error }) => {
    if (error) {
      showAuthStatus("Не удалось проверить вход: " + error.message);
      return;
    }
    updateAuthInterface(data.session);
  });

  supabaseClient.auth.onAuthStateChange((_event, session) => {
    updateAuthInterface(session);
  });

  if (loginForm) {
    loginForm.addEventListener("submit", async e => {
      e.preventDefault();

      const email = $("loginEmail").value.trim();
      const password = $("loginPassword").value;

      const submitButton = loginForm.querySelector('button[type="submit"]');
      if (submitButton) submitButton.disabled = true;

      showAuthStatus("Выполняю вход в JARVIS...");

      const { data, error } =
        await supabaseClient.auth.signInWithPassword({
          email,
          password
        });

      if (submitButton) submitButton.disabled = false;

      if (error) {
        showAuthStatus("Ошибка входа: " + error.message);
        return;
      }

      updateAuthInterface(data.session);
      $("loginPassword").value = "";
    });
  }

  if (logoutButton) {
    logoutButton.addEventListener("click", async () => {
      showAuthStatus("Выполняю выход...");

      const { error } = await supabaseClient.auth.signOut();

      if (error) {
        showAuthStatus("Ошибка выхода: " + error.message);
        return;
      }

      updateAuthInterface(null);
    });
  }

} else {
  showAuthStatus("Не удалось загрузить библиотеку Supabase. Проверь подключение к интернету.");
}

// ========================================
// ЗАДАЧИ
// ========================================

function renderTasks() {
  let el = $("taskList");
  el.innerHTML = "";

  if (!tasks.length) {
    el.className = "items empty";
    el.textContent = "Пока задач нет. Добавь первую.";
  } else {
    el.className = "items";

    tasks.forEach((t, i) => {
      let r = document.createElement("div");
      r.className = "item" + (t.done ? " done" : "");

      let c = document.createElement("input");
      c.type = "checkbox";
      c.checked = t.done;

      c.onchange = () => {
        tasks[i].done = c.checked;
        write("jarvis_tasks", tasks);
        renderTasks();
      };

      let s = document.createElement("span");
      s.className = "item-text";
      s.textContent = t.text;

      let d = document.createElement("button");
      d.className = "delete";
      d.textContent = "×";

      d.onclick = () => {
        tasks.splice(i, 1);
        write("jarvis_tasks", tasks);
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
  let el = $("goalList");
  el.innerHTML = "";

  if (!goals.length) {
    el.className = "items empty";
    el.textContent = "Пока целей нет. Запиши одну важную.";
  } else {
    el.className = "items";

    goals.forEach((g, i) => {
      let r = document.createElement("div");
      let s = document.createElement("span");
      let d = document.createElement("button");

      r.className = "item";
      s.className = "item-text";
      s.textContent = g;

      d.className = "delete";
      d.textContent = "×";

      d.onclick = () => {
        goals.splice(i, 1);
        write("jarvis_goals", goals);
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
  let el = $("eventList");
  el.innerHTML = "";

  if (!events.length) {
    el.className = "items empty";
    el.textContent =
      "Добавь важные даты, чтобы держать их в одном месте.";
  } else {
    el.className = "items";

    events.sort((a, b) => a.date.localeCompare(b.date));

    events.forEach((e, i) => {
      let r = document.createElement("div");
      let s = document.createElement("span");
      let d = document.createElement("button");

      r.className = "item";
      s.className = "item-text";

      s.textContent =
        `${new Date(e.date + "T12:00:00").toLocaleDateString("ru-RU", {
          day: "numeric",
          month: "long",
          year: "numeric"
        })} — ${e.text}`;

      d.className = "delete";
      d.textContent = "×";

      d.onclick = () => {
        events.splice(i, 1);
        write("jarvis_events", events);
        renderEvents();
      };

      r.append(s, d);
      el.append(r);
    });
  }
}

// ========================================
// ФОРМЫ ДОБАВЛЕНИЯ
// ========================================

$("taskForm").onsubmit = e => {
  e.preventDefault();

  tasks.push({
    text: $("taskInput").value.trim(),
    done: false
  });

  write("jarvis_tasks", tasks);
  $("taskInput").value = "";
  renderTasks();
};

$("goalForm").onsubmit = e => {
  e.preventDefault();

  goals.push($("goalInput").value.trim());

  write("jarvis_goals", goals);
  $("goalInput").value = "";
  renderGoals();
};

$("eventForm").onsubmit = e => {
  e.preventDefault();

  events.push({
    text: $("eventInput").value.trim(),
    date: $("eventDate").value
  });

  write("jarvis_events", events);
  $("eventInput").value = "";
  $("eventDate").value = "";
  renderEvents();
};

// ========================================
// ЗАМЕТКИ
// ========================================

$("saveReflection").onclick = () => {
  localStorage.setItem(
    "jarvis_reflection",
    $("reflection").value
  );

  $("reflectionStatus").textContent =
    "Заметка сохранена на этом устройстве.";
};

$("reflection").value =
  localStorage.getItem("jarvis_reflection") || "";

// ========================================
// УТРЕННИЙ БРИФИНГ
// ========================================

$("briefBtn").onclick = () => {
  let open = tasks.filter(t => !t.done);

  $("briefText").textContent = tasks.length
    ? `У тебя ${open.length} невыполненных задач и ${goals.length} записанных целей. ${
        open.length
          ? "Ближайший фокус: " + open[0].text + "."
          : "Все задачи отмечены выполненными — отличная работа."
      }`
    : "Пока задач нет. Добавь одну важную задачу, с которой стоит начать.";

  $("briefDialog").showModal();
};

$("closeBrief").onclick = () =>
  $("briefDialog").close();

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
  })
    .then(registration => {
      registration.update().catch(() => {});

      registration.addEventListener("updatefound", () => {
        const worker = registration.installing;
        if (!worker) return;

        worker.addEventListener("statechange", () => {});
      });
    })
    .catch(() => {});
}

// ========================================
// ЗАПУСК
// ========================================

renderTasks();
renderGoals();
renderEvents();

// ========================================
// API ДЛЯ ГОЛОСОВОГО JARVIS
// ========================================

window.JARVIS_APP = {
  getTasks() {
    return tasks.map(task => ({
      text: task.text,
      done: task.done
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

    tasks.push({
      text,
      done: false
    });

    write("jarvis_tasks", tasks);
    renderTasks();

    return {
      ok: true,
      message: "Задача добавлена: " + text
    };
  },

  completeTask(searchText) {
    const query = String(searchText || "")
      .trim()
      .toLowerCase();

    if (!query) {
      return {
        ok: false,
        message: "Укажи название задачи."
      };
    }

    const task = tasks.find(item =>
      !item.done &&
      item.text.toLowerCase().includes(query)
    );

    if (!task) {
      return {
        ok: false,
        message: "Не нашла такую невыполненную задачу."
      };
    }

    task.done = true;
    write("jarvis_tasks", tasks);
    renderTasks();

    return {
      ok: true,
      message: "Задача выполнена: " + task.text
    };
  }
};
