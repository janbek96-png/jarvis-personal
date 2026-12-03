const $=id=>document.getElementById(id);const read=(k,f=[])=>{try{return JSON.parse(localStorage.getItem(k))??f}catch{return f}};const write=(k,v)=>localStorage.setItem(k,JSON.stringify(v));let tasks=read("jarvis_tasks"),goals=read("jarvis_goals"),events=read("jarvis_events");const now=new Date();$("todayLine").textContent=now.toLocaleDateString("ru-RU",{weekday:"long",day:"numeric",month:"long"});
function renderTasks(){let el=$("taskList");el.innerHTML="";if(!tasks.length){el.className="items empty";el.textContent="Пока задач нет. Добавь первую."}else{el.className="items";tasks.forEach((t,i)=>{let r=document.createElement("div");r.className="item"+(t.done?" done":"");let c=document.createElement("input");c.type="checkbox";c.checked=t.done;c.onchange=()=>{tasks[i].done=c.checked;write("jarvis_tasks",tasks);renderTasks()};let s=document.createElement("span");s.className="item-text";s.textContent=t.text;let d=document.createElement("button");d.className="delete";d.textContent="×";d.onclick=()=>{tasks.splice(i,1);write("jarvis_tasks",tasks);renderTasks()};r.append(c,s,d);el.append(r)})}$("taskCount").textContent=`${tasks.filter(t=>t.done).length} / ${tasks.length}`}
function renderGoals(){let el=$("goalList");el.innerHTML="";if(!goals.length){el.className="items empty";el.textContent="Пока целей нет. Запиши одну важную."}else{el.className="items";goals.forEach((g,i)=>{let r=document.createElement("div"),s=document.createElement("span"),d=document.createElement("button");r.className="item";s.className="item-text";s.textContent=g;d.className="delete";d.textContent="×";d.onclick=()=>{goals.splice(i,1);write("jarvis_goals",goals);renderGoals()};r.append(s,d);el.append(r)})}}
function renderEvents(){let el=$("eventList");el.innerHTML="";if(!events.length){el.className="items empty";el.textContent="Добавь важные даты, чтобы держать их в одном месте."}else{el.className="items";events.sort((a,b)=>a.date.localeCompare(b.date)).forEach((e,i)=>{let r=document.createElement("div"),s=document.createElement("span"),d=document.createElement("button");r.className="item";s.className="item-text";s.textContent=`${new Date(e.date+"T12:00:00").toLocaleDateString("ru-RU",{day:"numeric",month:"long",year:"numeric"})} — ${e.text}`;d.className="delete";d.textContent="×";d.onclick=()=>{events.splice(i,1);write("jarvis_events",events);renderEvents()};r.append(s,d);el.append(r)})}}
$("taskForm").onsubmit=e=>{e.preventDefault();tasks.push({text:$("taskInput").value.trim(),done:false});write("jarvis_tasks",tasks);$("taskInput").value="";renderTasks()};$("goalForm").onsubmit=e=>{e.preventDefault();goals.push($("goalInput").value.trim());write("jarvis_goals",goals);$("goalInput").value="";renderGoals()};$("eventForm").onsubmit=e=>{e.preventDefault();events.push({text:$("eventInput").value.trim(),date:$("eventDate").value});write("jarvis_events",events);$("eventInput").value="";$("eventDate").value="";renderEvents()};$("saveReflection").onclick=()=>{localStorage.setItem("jarvis_reflection",$("reflection").value);$("reflectionStatus").textContent="Заметка сохранена на этом устройстве."};$("reflection").value=localStorage.getItem("jarvis_reflection")||"";
$("briefBtn").onclick=()=>{let open=tasks.filter(t=>!t.done);$("briefText").textContent=tasks.length?`У тебя ${open.length} невыполненных задач и ${goals.length} записанных целей. ${open.length?"Ближайший фокус: "+open[0].text+".":"Все задачи отмечены выполненными — отличная работа."}`:"Пока задач нет. Добавь одну важную задачу, с которой стоит начать.";$("briefDialog").showModal()};$("closeBrief").onclick=()=>$("briefDialog").close();document.querySelectorAll(".tab").forEach(b=>b.onclick=()=>{document.querySelectorAll(".tab").forEach(x=>x.classList.toggle("active",x===b));document.querySelectorAll(".view").forEach(x=>x.classList.toggle("active",x.id===b.dataset.tab))});if ("serviceWorker" in navigator && location.protocol !== "file:") {
  let refreshing = false;
  // Если новая версия Service Worker активировалась, обновляем страницу один раз.
  if (navigator.serviceWorker.controller) {
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    });
  }

  navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" })
    .then(registration => {
      // Проверяем наличие новой версии при каждом открытии JARVIS.
      registration.update().catch(() => {});
      registration.addEventListener("updatefound", () => {
        const worker = registration.installing;
        if (!worker) return;
        worker.addEventListener("statechange", () => {
          // Новая версия активируется автоматически благодаря skipWaiting в sw.js.
        });
      });
    })
    .catch(() => {});
}renderTasks();renderGoals();renderEvents();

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
      return { ok: false, message: "Название задачи пустое или слишком длинное." };
    }

    tasks.push({ text, done: false });
    write("jarvis_tasks", tasks);
    renderTasks();

    return { ok: true, message: "Задача добавлена: " + text };
  },

  completeTask(searchText) {
    const query = String(searchText || "").trim().toLowerCase();
    if (!query) return { ok: false, message: "Укажи название задачи." };

    const task = tasks.find(item =>
      !item.done && item.text.toLowerCase().includes(query)
    );

    if (!task) {
      return { ok: false, message: "Не нашла такую невыполненную задачу." };
    }

    task.done = true;
    write("jarvis_tasks", tasks);
    renderTasks();

    return { ok: true, message: "Задача выполнена: " + task.text };
  }
};
