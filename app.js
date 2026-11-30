(function startCalendar() {
  "use strict";

  const SUPABASE_URL = "https://bdueapfwdncqpejzlrci.supabase.co";
  const SUPABASE_KEY = "sb_publishable_L4DAt1EY9SRfou1csSBnEg_Z1eZDvdn";
  const ADMIN_TOKEN_KEY = "drawing-calendar-admin-token";
  const LAST_NAME_KEY = "drawing-calendar-name";

  const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  const isWidgetMode = document.documentElement.classList.contains("widget-mode");
  const today = new Date();
  let viewYear = today.getFullYear();
  let viewMonth = today.getMonth();
  let people = [];
  let editingOriginalName = "";
  let adminEditingId = null;
  let adminToken = sessionStorage.getItem(ADMIN_TOKEN_KEY) || "";
  let toastTimer = null;
  let renderedDayPeople = new Map();
  let popoverHideTimer = null;
  let popoverPinned = false;
  let hoveredCell = null;

  const calendarGrid = document.querySelector("#calendar-grid");
  const calendarTitle = document.querySelector("#calendar-title");
  const clockTime = document.querySelector("#clock-time");
  const clockDate = document.querySelector("#clock-date");
  const connectionDot = document.querySelector("#connection-dot");
  const connectionText = document.querySelector("#connection-text");
  const personName = document.querySelector("#person-name");
  const personDate = document.querySelector("#person-date");
  const personHint = document.querySelector("#person-hint");
  const formMessage = document.querySelector("#form-message");
  const savePerson = document.querySelector("#save-person");
  const newPerson = document.querySelector("#new-person");
  const adminCard = document.querySelector("#admin-card");
  const adminPeople = document.querySelector("#admin-people");
  const adminDialog = document.querySelector("#admin-dialog");
  const adminName = document.querySelector("#admin-name");
  const adminPassword = document.querySelector("#admin-password");
  const adminMessage = document.querySelector("#admin-message");
  const openAdmin = document.querySelector("#open-admin");
  const adminLogout = document.querySelector("#admin-logout");
  const toast = document.querySelector("#toast");
  const dayPopover = document.querySelector("#day-popover");

  function localIsoDate(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function parseIsoDate(value) {
    const [year, month, day] = value.split("-").map(Number);
    return new Date(year, month - 1, day);
  }

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add("visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toast.classList.remove("visible");
    }, 2200);
  }

  function setConnection(state, message) {
    connectionDot.className = `connection-dot ${state}`;
    connectionText.textContent = message;
  }

  function updateClock() {
    const now = new Date();
    clockTime.textContent = new Intl.DateTimeFormat("zh-CN", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(now);
    clockDate.textContent = new Intl.DateTimeFormat("zh-CN", {
      year: "numeric",
      month: "long",
      day: "numeric",
      weekday: "long",
    }).format(now);
  }

  function selectedRole() {
    return document.querySelector('input[name="person-role"]:checked')?.value || "";
  }

  function setRole(role) {
    document
      .querySelectorAll('input[name="person-role"]')
      .forEach((input) => {
        input.checked = input.value === role;
      });
  }

  function findPerson(name) {
    const normalized = String(name || "").trim().toLocaleLowerCase("zh-CN");
    return people.find(
      (person) => person.name.toLocaleLowerCase("zh-CN") === normalized,
    );
  }

  function displayError(error) {
    const message = error?.message || String(error || "操作失败");
    if (message.includes("duplicate") || error?.code === "23505") {
      return "该姓名已存在，请直接输入原姓名进行编辑。";
    }
    return message;
  }

  function renderCalendar() {
    const monthLabel = new Intl.DateTimeFormat("zh-CN", {
      year: "numeric",
      month: "long",
    }).format(new Date(viewYear, viewMonth, 1));
    calendarTitle.textContent = `${monthLabel} · 共享月历`;
    calendarGrid.replaceChildren();
    renderedDayPeople = new Map();

    const firstDay = new Date(viewYear, viewMonth, 1);
    const mondayOffset = (firstDay.getDay() + 6) % 7;
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const todayIso = localIsoDate(new Date());

    for (let index = 0; index < 42; index += 1) {
      const dayNumber = index - mondayOffset + 1;
      const cell = document.createElement("div");
      cell.className = "day-cell";

      if (dayNumber < 1 || dayNumber > daysInMonth) {
        cell.classList.add("blank");
        calendarGrid.appendChild(cell);
        continue;
      }

      const date = new Date(viewYear, viewMonth, dayNumber);
      const isoDate = localIsoDate(date);
      if (isoDate === todayIso) {
        cell.classList.add("today");
      }

      const number = document.createElement("span");
      number.className = "day-number";
      number.textContent = String(dayNumber);

      const dayPeople = people
        .filter((person) => person.calendar_date === isoDate)
        .sort((left, right) => left.name.localeCompare(right.name, "zh-CN"));
      cell.dataset.date = isoDate;
      renderedDayPeople.set(isoDate, { date, people: dayPeople });
      const names = document.createElement("div");
      names.className = "day-people";
      dayPeople.forEach((person) => {
          const tag = document.createElement("span");
          tag.className = `person-tag ${person.role}`;
          tag.textContent = person.name;
          tag.title =
            `${person.name} · ${person.role === "construction" ? "施工图" : "效果图"}`;
          names.appendChild(tag);
      });

      cell.append(number, names);
      if (dayPeople.length > 0) {
        cell.classList.add("has-people");
        cell.tabIndex = 0;
        cell.addEventListener("mouseenter", (event) => {
          hoveredCell = cell;
          showDayPopover(dayPeople, date, event.clientX, event.clientY);
        });
        cell.addEventListener("focus", () => {
          const rect = cell.getBoundingClientRect();
          showDayPopover(dayPeople, date, rect.right - 10, rect.top + 20);
        });
        cell.addEventListener("blur", () => {
          if (!popoverPinned) {
            hideDayPopover();
          }
        });
        cell.addEventListener("keydown", (event) => {
          if (event.key === "Escape") {
            hideDayPopover();
          }
        });
      }
      cell.addEventListener("click", (event) => {
        if (isWidgetMode) {
          if (dayPeople.length > 0) {
            popoverPinned = true;
            showDayPopover(dayPeople, date, event.clientX, event.clientY);
          }
          return;
        }
        personDate.value = isoDate;
        personDate.focus();
      });
      calendarGrid.appendChild(cell);
    }
  }

  function hideDayPopover() {
    window.clearTimeout(popoverHideTimer);
    popoverPinned = false;
    hoveredCell = null;
    dayPopover.classList.remove("pinned");
    dayPopover.classList.remove("visible");
    dayPopover.hidden = true;
  }

  function scheduleHideDayPopover() {
    if (!popoverPinned) {
      hideDayPopover();
    }
  }

  function showDayPopover(dayPeople, date, x, y) {
    if (!dayPeople.length) {
      hideDayPopover();
      return;
    }

    dayPopover.replaceChildren();
    dayPopover.classList.toggle("pinned", popoverPinned);
    const header = document.createElement("div");
    header.className = "day-popover-date";
    const title = document.createElement("strong");
    title.textContent = new Intl.DateTimeFormat("zh-CN", {
      month: "long",
      day: "numeric",
      weekday: "long",
    }).format(date);
    const count = document.createElement("span");
    count.textContent = `共 ${dayPeople.length} 人`;
    header.append(title, count);

    if (isWidgetMode) {
      const controls = document.createElement("div");
      controls.className = "popover-controls";
      const opacityLabel = document.createElement("label");
      opacityLabel.textContent = "显示不透明度";
      const opacityInput = document.createElement("input");
      opacityInput.type = "range";
      opacityInput.min = "0";
      opacityInput.max = "100";
      opacityInput.step = "1";
      const savedOpacity = Math.min(
        100,
        Math.max(
          0,
          Number(localStorage.getItem("calendar-widget-opacity")) || 94,
        ),
      );
      opacityInput.value = String(savedOpacity);
      const opacityValue = document.createElement("output");
      opacityValue.className = "popover-opacity-value";
      opacityValue.textContent = `${savedOpacity}%`;
      dayPopover.style.setProperty(
        "--overlay-alpha",
        String(savedOpacity / 100),
      );
      opacityInput.addEventListener("input", () => {
        const value = Number(opacityInput.value);
        dayPopover.style.setProperty("--overlay-alpha", String(value / 100));
        opacityValue.textContent = `${value}%`;
        localStorage.setItem("calendar-widget-opacity", String(value));
      });
      const close = document.createElement("button");
      close.type = "button";
      close.className = "popover-close";
      close.textContent = "返回月历";
      close.addEventListener("click", hideDayPopover);
      controls.append(opacityLabel, opacityInput, opacityValue, close);
      dayPopover.append(controls);
    }

    const list = document.createElement("div");
    list.className = "day-popover-list";
    dayPeople.forEach((person) => {
      const row = document.createElement("div");
      row.className = `day-popover-person ${person.role}`;
      const name = document.createElement("span");
      name.className = "day-popover-name";
      name.textContent = person.name;
      const role = document.createElement("span");
      role.className = "day-popover-role";
      role.textContent = person.role === "construction" ? "施工图" : "效果图";
      row.append(name, role);
      list.appendChild(row);
    });
    dayPopover.prepend(header);
    dayPopover.append(list);

    if (isWidgetMode) {
      dayPopover.style.left = "";
      dayPopover.style.top = "";
    } else {
      const estimatedHeight = 72 + dayPeople.length * 45;
      const popoverWidth = Math.min(430, window.innerWidth - 24);
      let left = x + 18;
      if (left + popoverWidth > window.innerWidth - 12) {
        left = x - popoverWidth - 18;
      }
      left = Math.max(12, left);
      let top = y + 14;
      if (top + estimatedHeight > window.innerHeight - 12) {
        top = Math.max(12, window.innerHeight - estimatedHeight - 12);
      }
      dayPopover.style.left = `${left}px`;
      dayPopover.style.top = `${top}px`;
    }
    dayPopover.hidden = false;
    requestAnimationFrame(() => dayPopover.classList.add("visible"));
  }

  function renderAdminPeople() {
    if (!adminToken) {
      adminCard.hidden = true;
      return;
    }
    adminCard.hidden = false;
    adminPeople.replaceChildren();

    if (people.length === 0) {
      const empty = document.createElement("p");
      empty.className = "helper";
      empty.textContent = "还没有人员记录。";
      adminPeople.appendChild(empty);
      return;
    }

    people
      .slice()
      .sort((left, right) => {
        const byDate = left.calendar_date.localeCompare(right.calendar_date);
        return byDate || left.name.localeCompare(right.name, "zh-CN");
      })
      .forEach((person) => {
        const row = document.createElement("div");
        row.className = "admin-person";

        const identity = document.createElement("div");
        const name = document.createElement("div");
        name.className = "admin-person-name";
        name.textContent = person.name;
        const meta = document.createElement("div");
        meta.className = "admin-person-meta";
        meta.textContent =
          `${person.calendar_date} · ${person.role === "construction" ? "施工图" : "效果图"}`;
        identity.append(name, meta);

        const edit = document.createElement("button");
        edit.type = "button";
        edit.textContent = "编辑";
        edit.addEventListener("click", () => {
          adminEditingId = person.id;
          editingOriginalName = person.name;
          personName.value = person.name;
          personDate.value = person.calendar_date;
          setRole(person.role);
          personHint.textContent = `管理员正在编辑：${person.name}`;
          personName.focus();
        });

        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "delete";
        remove.textContent = "删除";
        remove.addEventListener("click", async () => {
          if (!window.confirm(`确定删除人员“${person.name}”吗？`)) {
            return;
          }
          remove.disabled = true;
          const { error } = await client.rpc("calendar_admin_delete_person", {
            p_token: adminToken,
            p_id: person.id,
          });
          if (error) {
            remove.disabled = false;
            showToast(displayError(error));
            return;
          }
          showToast("人员已删除");
          await loadPeople();
        });

        row.append(identity, edit, remove);
        adminPeople.appendChild(row);
      });
  }

  async function loadPeople() {
    const { data, error } = await client
      .from("calendar_people")
      .select("id,name,role,calendar_date,updated_at")
      .order("calendar_date", { ascending: true });

    if (error) {
      setConnection("offline", `读取失败：${displayError(error)}`);
      return;
    }

    people = data || [];
    renderCalendar();
    renderAdminPeople();
    applySavedName();
    setConnection("online", `共享日历已连接 · ${people.length} 名人员`);
  }

  function applySavedName() {
    if (personName.value || editingOriginalName) {
      return;
    }
    const savedName = localStorage.getItem(LAST_NAME_KEY);
    const person = findPerson(savedName);
    if (person) {
      loadPersonIntoForm(person);
    }
  }

  function loadPersonIntoForm(person) {
    editingOriginalName = person.name;
    adminEditingId = adminToken ? person.id : null;
    personName.value = person.name;
    personDate.value = person.calendar_date;
    setRole(person.role);
    personHint.textContent = `已载入“${person.name}”，修改后保存即可。`;
  }

  function resetForm() {
    editingOriginalName = "";
    adminEditingId = null;
    personName.value = "";
    personDate.value = localIsoDate(new Date());
    setRole("");
    formMessage.textContent = "";
    formMessage.classList.remove("error");
    personHint.textContent = "输入已有姓名会载入此人；输入新姓名会创建人员。";
    personName.focus();
  }

  async function saveCurrentPerson() {
    const name = personName.value.trim();
    const role = selectedRole();
    const date = personDate.value;
    formMessage.classList.remove("error");

    if (!name || !role || !date) {
      formMessage.textContent = "请填写姓名，并选择人员类型和日期。";
      formMessage.classList.add("error");
      return;
    }

    savePerson.disabled = true;
    savePerson.textContent = "正在保存…";
    try {
      let result;
      if (adminToken && adminEditingId) {
        result = await client.rpc("calendar_admin_save_person", {
          p_token: adminToken,
          p_id: adminEditingId,
          p_name: name,
          p_role: role,
          p_calendar_date: date,
        });
      } else {
        result = await client.rpc("calendar_save_person", {
          p_original_name: editingOriginalName || null,
          p_name: name,
          p_role: role,
          p_calendar_date: date,
        });
      }

      if (result.error) {
        throw result.error;
      }

      const saved = Array.isArray(result.data) ? result.data[0] : result.data;
      localStorage.setItem(LAST_NAME_KEY, saved?.name || name);
      editingOriginalName = saved?.name || name;
      adminEditingId = saved?.id || adminEditingId;
      formMessage.textContent =
        `已保存：${saved?.name || name}，显示在 ${saved?.calendar_date || date}。`;
      personHint.textContent = "修改姓名、类型或日期后再次保存即可更新。";
      showToast("共享日历已更新");
      await loadPeople();
    } catch (error) {
      formMessage.textContent = displayError(error);
      formMessage.classList.add("error");
    } finally {
      savePerson.disabled = false;
      savePerson.textContent = "保存到共享日历";
    }
  }

  async function loginAdmin() {
    const name = adminName.value.trim();
    const password = adminPassword.value;
    adminMessage.classList.remove("error");
    if (!name || !password) {
      adminMessage.textContent = "请输入管理员姓名和密码。";
      adminMessage.classList.add("error");
      return;
    }

    const button = document.querySelector("#admin-login");
    button.disabled = true;
    try {
      const { data, error } = await client.rpc("calendar_admin_login", {
        p_admin_name: name,
        p_password: password,
      });
      if (error) {
        throw error;
      }
      adminToken = data;
      sessionStorage.setItem(ADMIN_TOKEN_KEY, adminToken);
      adminPassword.value = "";
      adminDialog.close();
      renderAdminPeople();
      showToast("管理员登录成功");
    } catch (error) {
      adminMessage.textContent = displayError(error);
      adminMessage.classList.add("error");
    } finally {
      button.disabled = false;
    }
  }

  function subscribeRealtime() {
    client
      .channel("calendar-people-realtime")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "calendar_people",
        },
        () => loadPeople(),
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setConnection("online", "共享日历实时同步中");
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setConnection("offline", "实时连接异常，正在重试…");
        }
      });
  }

  personName.addEventListener("input", () => {
    const exact = findPerson(personName.value);
    if (exact) {
      editingOriginalName = exact.name;
      adminEditingId = adminToken ? exact.id : null;
      personDate.value = exact.calendar_date;
      setRole(exact.role);
      personHint.textContent = `已找到“${exact.name}”，可直接修改保存。`;
    } else if (!personName.value.trim()) {
      editingOriginalName = "";
      adminEditingId = null;
      personHint.textContent = "输入已有姓名会载入此人；输入新姓名会创建人员。";
    }
  });

  document.querySelector("#prev-month").addEventListener("click", () => {
    viewMonth -= 1;
    if (viewMonth < 0) {
      viewMonth = 11;
      viewYear -= 1;
    }
    renderCalendar();
  });

  document.querySelector("#next-month").addEventListener("click", () => {
    viewMonth += 1;
    if (viewMonth > 11) {
      viewMonth = 0;
      viewYear += 1;
    }
    renderCalendar();
  });

  document.querySelector("#today-button").addEventListener("click", () => {
    const now = new Date();
    viewYear = now.getFullYear();
    viewMonth = now.getMonth();
    personDate.value = localIsoDate(now);
    renderCalendar();
  });

  personDate.addEventListener("change", () => {
    if (personDate.value) {
      const selected = parseIsoDate(personDate.value);
      viewYear = selected.getFullYear();
      viewMonth = selected.getMonth();
      renderCalendar();
    }
  });

  savePerson.addEventListener("click", saveCurrentPerson);
  newPerson.addEventListener("click", resetForm);
  openAdmin.addEventListener("click", () => {
    adminMessage.textContent = "";
    adminDialog.showModal();
    adminPassword.focus();
  });
  document.querySelector("#admin-login").addEventListener("click", loginAdmin);
  adminPassword.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      loginAdmin();
    }
  });
  adminLogout.addEventListener("click", () => {
    adminToken = "";
    adminEditingId = null;
    sessionStorage.removeItem(ADMIN_TOKEN_KEY);
    adminCard.hidden = true;
    resetForm();
    showToast("已退出管理员");
  });

  personDate.value = localIsoDate(new Date());
  window.addEventListener("scroll", hideDayPopover, true);
  function handleCalendarHover(event) {
    const cell = event.target.closest(".day-cell.has-people");
    if (!cell || !calendarGrid.contains(cell)) {
      return;
    }
    const entry = renderedDayPeople.get(cell.dataset.date);
    if (entry) {
      hoveredCell = cell;
      showDayPopover(entry.people, entry.date, event.clientX, event.clientY);
    }
  }

  function handleCalendarLeave(event) {
    const cell = event.target.closest(".day-cell.has-people");
    if (!cell || cell.contains(event.relatedTarget)) {
      return;
    }
    scheduleHideDayPopover();
  }

  calendarGrid.addEventListener("pointerover", handleCalendarHover);
  calendarGrid.addEventListener("mouseover", handleCalendarHover);
  document.addEventListener("mousemove", (event) => {
    if (!hoveredCell || popoverPinned) {
      return;
    }
    const rect = hoveredCell.getBoundingClientRect();
    if (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    ) {
      hideDayPopover();
    }
  });
  dayPopover.addEventListener("mouseenter", () => {
    window.clearTimeout(popoverHideTimer);
  });
  dayPopover.addEventListener("mouseleave", () => {
    if (popoverPinned) {
      hideDayPopover();
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      hideDayPopover();
    }
  });
  updateClock();
  window.setInterval(updateClock, 1000);
  loadPeople();
  subscribeRealtime();
  window.setInterval(loadPeople, 15000);

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js?v=16").catch(() => {});
    });
  }
})();
