(function startDrawingQuestions() {
  "use strict";

  const SUPABASE_URL = "https://bdueapfwdncqpejzlrci.supabase.co";
  const SUPABASE_KEY = "sb_publishable_L4DAt1EY9SRfou1csSBnEg_Z1eZDvdn";
  const ADMIN_TOKEN_KEY = "drawing-questions-admin-token";
  const PROFILE_KEY = "drawing-questions-profile";
  const MAX_FILE_BYTES = 8 * 1024 * 1024;
  const MAX_TOTAL_BYTES = 24 * 1024 * 1024;

  const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  const state = {
    posts: [],
    filter: "all",
    query: "",
    adminToken: sessionStorage.getItem(ADMIN_TOKEN_KEY) || "",
    attachmentCache: new Map(),
    loading: false,
  };

  const elements = {
    connectionDot: document.querySelector("#connection-dot"),
    connectionText: document.querySelector("#connection-text"),
    postList: document.querySelector("#post-list"),
    emptyState: document.querySelector("#empty-state"),
    resultCount: document.querySelector("#result-count"),
    feedTitle: document.querySelector("#feed-title"),
    searchInput: document.querySelector("#search-input"),
    clearSearch: document.querySelector("#clear-search"),
    searchSummary: document.querySelector("#search-summary"),
    statTotal: document.querySelector("#stat-total"),
    statQuestions: document.querySelector("#stat-questions"),
    statFiles: document.querySelector("#stat-files"),
    openAdmin: document.querySelector("#open-admin"),
    adminModal: document.querySelector("#admin-modal"),
    adminLoginForm: document.querySelector("#admin-login-form"),
    adminName: document.querySelector("#admin-name"),
    adminPassword: document.querySelector("#admin-password"),
    adminMessage: document.querySelector("#admin-message"),
    adminLogin: document.querySelector("#admin-login"),
    uploadModal: document.querySelector("#upload-modal"),
    adminLogout: document.querySelector("#admin-logout"),
    uploadForm: document.querySelector("#upload-form"),
    uploadTitle: document.querySelector("#upload-title-input"),
    uploadDescription: document.querySelector("#upload-description"),
    uploadFiles: document.querySelector("#upload-files"),
    selectedFiles: document.querySelector("#selected-files"),
    uploadMessage: document.querySelector("#upload-message"),
    submitUpload: document.querySelector("#submit-upload"),
    openQuestion: document.querySelector("#open-question"),
    emptyQuestion: document.querySelector("#empty-question"),
    questionModal: document.querySelector("#question-modal"),
    questionForm: document.querySelector("#question-form"),
    questionName: document.querySelector("#question-name"),
    questionGroup: document.querySelector("#question-group"),
    questionSubject: document.querySelector("#question-subject"),
    questionContent: document.querySelector("#question-content"),
    questionMessage: document.querySelector("#question-message"),
    submitQuestion: document.querySelector("#submit-question"),
    toast: document.querySelector("#toast"),
  };

  let toastTimer = null;

  function normalize(value) {
    return String(value || "")
      .toLocaleLowerCase("zh-CN")
      .replace(/\s+/g, " ")
      .trim();
  }

  function showToast(message) {
    elements.toast.textContent = message;
    elements.toast.classList.add("visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      elements.toast.classList.remove("visible");
    }, 2600);
  }

  function setConnection(type, text) {
    elements.connectionDot.className = type;
    elements.connectionText.textContent = text;
  }

  function formatDate(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return new Intl.DateTimeFormat("zh-CN", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(date);
  }

  function formatBytes(value) {
    const bytes = Number(value || 0);
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function extensionLabel(name, mimeType) {
    const extension = String(name || "").split(".").pop()?.toUpperCase();
    if (extension && extension.length <= 5) return extension;
    if (mimeType?.includes("zip")) return "ZIP";
    if (mimeType?.startsWith("image/")) return "IMG";
    return "FILE";
  }

  function safeError(error, fallback = "操作失败，请稍后重试") {
    const message = String(error?.message || error || fallback);
    if (message.includes("drawing_posts") || message.includes("schema cache")) {
      return "数据库尚未初始化，请联系管理员。";
    }
    if (message.includes("Failed to fetch")) {
      return "网络连接失败，请检查网络后重试。";
    }
    return message || fallback;
  }

  function openModal(modal) {
    modal.hidden = false;
    document.body.style.overflow = "hidden";
    const focusTarget = modal.querySelector("input, textarea, button:not(.modal-close)");
    window.setTimeout(() => focusTarget?.focus(), 40);
  }

  function closeModal(modal) {
    modal.hidden = true;
    if (![...document.querySelectorAll(".modal-backdrop")].some((item) => !item.hidden)) {
      document.body.style.overflow = "";
    }
  }

  function setMessage(element, message, success = false) {
    element.textContent = message;
    element.classList.toggle("success", success);
  }

  function allAttachments() {
    return state.posts.flatMap((post) => post.drawing_attachments || []);
  }

  function updateStats() {
    elements.statTotal.textContent = String(state.posts.length);
    elements.statQuestions.textContent = String(
      state.posts.filter((post) => post.post_type === "question").length,
    );
    elements.statFiles.textContent = String(allAttachments().length);
  }

  function matchesQuery(post) {
    const query = normalize(state.query);
    if (!query) return true;
    const fileNames = (post.drawing_attachments || [])
      .map((attachment) => attachment.file_name)
      .join(" ");
    const haystack = normalize(
      [
        post.title,
        post.content,
        post.real_name,
        post.group_name,
        post.post_type === "question" ? "问题 提问 成员问题" : "上传 管理资料 文件",
        fileNames,
      ].join(" "),
    );
    return haystack.includes(query);
  }

  function filteredPosts() {
    return state.posts.filter((post) => {
      const typeMatches = state.filter === "all" || post.post_type === state.filter;
      return typeMatches && matchesQuery(post);
    });
  }

  async function getAttachmentData(attachmentId) {
    if (state.attachmentCache.has(attachmentId)) {
      return state.attachmentCache.get(attachmentId);
    }
    const { data, error } = await client.rpc("drawing_get_attachment_data", {
      p_attachment_id: attachmentId,
    });
    if (error) throw error;
    state.attachmentCache.set(attachmentId, data || "");
    return data || "";
  }

  function base64ToBlob(base64, mimeType) {
    const binary = window.atob(base64);
    const chunks = [];
    const chunkSize = 1024 * 128;
    for (let offset = 0; offset < binary.length; offset += chunkSize) {
      const slice = binary.slice(offset, offset + chunkSize);
      const bytes = new Uint8Array(slice.length);
      for (let index = 0; index < slice.length; index += 1) {
        bytes[index] = slice.charCodeAt(index);
      }
      chunks.push(bytes);
    }
    return new Blob(chunks, { type: mimeType || "application/octet-stream" });
  }

  async function downloadAttachment(attachment) {
    try {
      const base64 = await getAttachmentData(attachment.id);
      const blob = base64ToBlob(base64, attachment.mime_type);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = attachment.file_name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (error) {
      showToast(safeError(error, "文件下载失败"));
    }
  }

  function createAttachmentCard(attachment) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "attachment";

    const icon = document.createElement("span");
    icon.className = "attachment-icon";
    icon.textContent = extensionLabel(attachment.file_name, attachment.mime_type);

    const meta = document.createElement("span");
    meta.className = "attachment-meta";
    const name = document.createElement("span");
    name.className = "attachment-name";
    name.textContent = attachment.file_name;
    name.title = attachment.file_name;
    const size = document.createElement("span");
    size.className = "attachment-size";
    size.textContent = formatBytes(attachment.size_bytes);
    meta.append(name, size);

    button.append(icon, meta);
    button.addEventListener("click", () => downloadAttachment(attachment));
    return button;
  }

  function createImageCard(attachment) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "image-attachment";
    button.title = `下载 ${attachment.file_name}`;
    const image = document.createElement("img");
    image.alt = attachment.file_name;
    image.loading = "lazy";
    button.appendChild(image);

    getAttachmentData(attachment.id)
      .then((base64) => {
        image.src = `data:${attachment.mime_type};base64,${base64}`;
      })
      .catch(() => {
        button.replaceChildren(createAttachmentCard(attachment));
      });

    button.addEventListener("click", () => downloadAttachment(attachment));
    return button;
  }

  function renderAttachments(post) {
    const attachments = post.drawing_attachments || [];
    if (!attachments.length) return null;

    const section = document.createElement("div");
    section.className = "attachments";
    const images = attachments.filter((item) => item.mime_type?.startsWith("image/"));
    const files = attachments.filter((item) => !item.mime_type?.startsWith("image/"));

    if (images.length) {
      const grid = document.createElement("div");
      grid.className = "image-attachments";
      images.forEach((attachment) => grid.appendChild(createImageCard(attachment)));
      section.appendChild(grid);
    }

    if (files.length) {
      const grid = document.createElement("div");
      grid.className = "attachment-grid";
      files.forEach((attachment) => grid.appendChild(createAttachmentCard(attachment)));
      section.appendChild(grid);
    }
    return section;
  }

  function createPostCard(post) {
    const article = document.createElement("article");
    article.className = `post-card ${post.post_type === "question" ? "question" : "upload"}`;

    const header = document.createElement("div");
    header.className = "post-header";
    const kind = document.createElement("span");
    kind.className = "post-kind";
    kind.textContent = post.post_type === "question" ? "成员提问" : "管理员上传";
    const time = document.createElement("time");
    time.className = "post-time";
    time.dateTime = post.created_at;
    time.textContent = formatDate(post.created_at);
    header.append(kind, time);

    const title = document.createElement("h3");
    title.textContent =
      post.title || (post.post_type === "question" ? "施工图问题" : "共享资料");
    article.append(header, title);

    if (post.content) {
      const content = document.createElement("p");
      content.className = "post-content";
      content.textContent = post.content;
      article.appendChild(content);
    }

    if (post.post_type === "question") {
      const author = document.createElement("div");
      author.className = "author-row";
      const name = document.createElement("span");
      name.className = "author-chip";
      name.textContent = post.real_name || "未填写姓名";
      const group = document.createElement("span");
      group.className = "group-chip";
      group.textContent = post.group_name || "未填写所在组";
      author.append(name, group);
      article.appendChild(author);
    }

    const attachments = renderAttachments(post);
    if (attachments) article.appendChild(attachments);
    return article;
  }

  function renderPosts() {
    const posts = filteredPosts();
    const titles = {
      all: "最新共享内容",
      upload: "管理员上传资料",
      question: "大家的问题",
    };
    elements.feedTitle.textContent = titles[state.filter];
    elements.resultCount.textContent = `共 ${posts.length} 条`;
    elements.searchSummary.hidden = !state.query.trim();
    if (state.query.trim()) {
      elements.searchSummary.textContent = `包含“${state.query.trim()}”的内容已全部显示`;
    }
    elements.postList.replaceChildren(...posts.map(createPostCard));
    elements.emptyState.hidden = posts.length > 0;
    elements.postList.hidden = posts.length === 0;
    updateStats();
  }

  async function loadPosts() {
    if (state.loading) return;
    state.loading = true;
    setConnection("", "正在同步");
    const { data, error } = await client
      .from("drawing_posts")
      .select(
        "id,post_type,title,content,real_name,group_name,created_at,updated_at,drawing_attachments(id,file_name,mime_type,size_bytes,created_at)",
      )
      .order("created_at", { ascending: false });
    state.loading = false;

    if (error) {
      setConnection("offline", "连接失败");
      elements.resultCount.textContent = "加载失败";
      showToast(safeError(error, "共享内容加载失败"));
      return;
    }

    state.posts = data || [];
    renderPosts();
    setConnection("live", "实时同步");
  }

  function subscribeToChanges() {
    client
      .channel("drawing-questions-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "drawing_posts" },
        () => loadPosts(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "drawing_attachments" },
        () => loadPosts(),
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setConnection("live", "实时同步");
        } else if (["CHANNEL_ERROR", "TIMED_OUT"].includes(status)) {
          setConnection("offline", "正在重连");
        }
      });
  }

  function updateAdminUi() {
    if (state.adminToken) {
      elements.openAdmin.textContent = "上传资料";
      elements.openAdmin.classList.add("button-primary");
      elements.openAdmin.classList.remove("button-ghost");
    } else {
      elements.openAdmin.textContent = "管理员登录";
      elements.openAdmin.classList.remove("button-primary");
      elements.openAdmin.classList.add("button-ghost");
    }
  }

  function handleAdminEntry() {
    if (state.adminToken) {
      openModal(elements.uploadModal);
    } else {
      setMessage(elements.adminMessage, "");
      openModal(elements.adminModal);
    }
  }

  async function loginAdmin(event) {
    event.preventDefault();
    setMessage(elements.adminMessage, "");
    elements.adminLogin.disabled = true;
    const { data, error } = await client.rpc("drawing_admin_login", {
      p_admin_name: elements.adminName.value.trim(),
      p_password: elements.adminPassword.value,
    });
    elements.adminLogin.disabled = false;

    if (error) {
      setMessage(elements.adminMessage, safeError(error, "登录失败"));
      return;
    }
    state.adminToken = data;
    sessionStorage.setItem(ADMIN_TOKEN_KEY, data);
    elements.adminPassword.value = "";
    updateAdminUi();
    closeModal(elements.adminModal);
    openModal(elements.uploadModal);
    showToast("管理员登录成功");
  }

  function logoutAdmin() {
    state.adminToken = "";
    sessionStorage.removeItem(ADMIN_TOKEN_KEY);
    updateAdminUi();
    closeModal(elements.uploadModal);
    showToast("已退出管理员");
  }

  function readFileAsBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error(`无法读取文件：${file.name}`));
      reader.onload = () => {
        const result = String(reader.result || "");
        resolve(result.slice(result.indexOf(",") + 1));
      };
      reader.readAsDataURL(file);
    });
  }

  function renderSelectedFiles(files) {
    elements.selectedFiles.replaceChildren(
      ...files.map((file) => {
        const chip = document.createElement("span");
        chip.className = "selected-file";
        chip.textContent = `${file.name} · ${formatBytes(file.size)}`;
        return chip;
      }),
    );
  }

  function validateFiles(files) {
    if (!files.length) return "请至少选择一个文件、图片或压缩包。";
    for (const file of files) {
      if (file.size > MAX_FILE_BYTES) {
        return `文件“${file.name}”超过 8 MB。`;
      }
    }
    const total = files.reduce((sum, file) => sum + file.size, 0);
    if (total > MAX_TOTAL_BYTES) {
      return "本次选择的文件总大小超过 24 MB。";
    }
    return "";
  }

  async function submitUpload(event) {
    event.preventDefault();
    if (!state.adminToken) {
      openModal(elements.adminModal);
      return;
    }
    const files = [...(elements.uploadFiles.files || [])];
    const fileError = validateFiles(files);
    if (fileError) {
      setMessage(elements.uploadMessage, fileError);
      return;
    }

    setMessage(elements.uploadMessage, "");
    elements.submitUpload.disabled = true;
    elements.submitUpload.textContent = "正在发布…";

    try {
      const { data: postId, error: postError } = await client.rpc(
        "drawing_admin_create_update",
        {
          p_token: state.adminToken,
          p_title: elements.uploadTitle.value.trim(),
          p_content: elements.uploadDescription.value.trim(),
        },
      );
      if (postError) throw postError;

      for (let index = 0; index < files.length; index += 1) {
        const file = files[index];
        elements.uploadMessage.textContent = `正在上传 ${index + 1}/${files.length}：${file.name}`;
        const base64 = await readFileAsBase64(file);
        const { error } = await client.rpc("drawing_admin_add_attachment", {
          p_token: state.adminToken,
          p_post_id: postId,
          p_file_name: file.name,
          p_mime_type: file.type || "application/octet-stream",
          p_size_bytes: file.size,
          p_data_base64: base64,
        });
        if (error) throw error;
      }

      elements.uploadForm.reset();
      elements.selectedFiles.replaceChildren();
      setMessage(elements.uploadMessage, "发布成功，所有访问者都会实时看到。", true);
      showToast("共享资料已发布");
      closeModal(elements.uploadModal);
      await loadPosts();
    } catch (error) {
      setMessage(elements.uploadMessage, safeError(error, "上传失败"));
    } finally {
      elements.submitUpload.disabled = false;
      elements.submitUpload.textContent = "发布给所有人";
    }
  }

  async function submitQuestion(event) {
    event.preventDefault();
    setMessage(elements.questionMessage, "");
    elements.submitQuestion.disabled = true;
    elements.submitQuestion.textContent = "正在发布…";
    const profile = {
      name: elements.questionName.value.trim(),
      group: elements.questionGroup.value.trim(),
    };

    try {
      const { error } = await client.rpc("drawing_create_question", {
        p_real_name: profile.name,
        p_group_name: profile.group,
        p_title: elements.questionSubject.value.trim(),
        p_content: elements.questionContent.value.trim(),
      });
      if (error) throw error;
      localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
      elements.questionForm.reset();
      elements.questionName.value = profile.name;
      elements.questionGroup.value = profile.group;
      showToast("问题已发布，所有人都能看到");
      closeModal(elements.questionModal);
      await loadPosts();
    } catch (error) {
      setMessage(elements.questionMessage, safeError(error, "问题发布失败"));
    } finally {
      elements.submitQuestion.disabled = false;
      elements.submitQuestion.textContent = "发布给所有人";
    }
  }

  function initializeProfile() {
    try {
      const profile = JSON.parse(localStorage.getItem(PROFILE_KEY) || "{}");
      elements.questionName.value = profile.name || "";
      elements.questionGroup.value = profile.group || "";
    } catch {
      localStorage.removeItem(PROFILE_KEY);
    }
  }

  function bindEvents() {
    elements.openQuestion.addEventListener("click", () => openModal(elements.questionModal));
    elements.emptyQuestion.addEventListener("click", () => openModal(elements.questionModal));
    elements.openAdmin.addEventListener("click", handleAdminEntry);
    elements.adminLoginForm.addEventListener("submit", loginAdmin);
    elements.adminLogout.addEventListener("click", logoutAdmin);
    elements.uploadForm.addEventListener("submit", submitUpload);
    elements.questionForm.addEventListener("submit", submitQuestion);

    elements.searchInput.addEventListener("input", (event) => {
      state.query = event.target.value;
      elements.clearSearch.hidden = !state.query;
      renderPosts();
    });
    elements.clearSearch.addEventListener("click", () => {
      state.query = "";
      elements.searchInput.value = "";
      elements.clearSearch.hidden = true;
      renderPosts();
      elements.searchInput.focus();
    });

    document.querySelectorAll(".tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        document.querySelectorAll(".tab").forEach((item) => item.classList.remove("active"));
        tab.classList.add("active");
        state.filter = tab.dataset.filter;
        renderPosts();
      });
    });

    elements.uploadFiles.addEventListener("change", () => {
      renderSelectedFiles([...(elements.uploadFiles.files || [])]);
    });

    document.querySelectorAll("[data-close-modal]").forEach((button) => {
      button.addEventListener("click", () => {
        const modal = document.getElementById(button.dataset.closeModal);
        if (modal) closeModal(modal);
      });
    });

    document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
      backdrop.addEventListener("click", (event) => {
        if (event.target === backdrop) closeModal(backdrop);
      });
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        document.querySelectorAll(".modal-backdrop:not([hidden])").forEach(closeModal);
      }
    });

    window.addEventListener("online", () => {
      setConnection("", "正在重连");
      loadPosts();
    });
    window.addEventListener("offline", () => setConnection("offline", "网络已断开"));
  }

  async function boot() {
    initializeProfile();
    updateAdminUi();
    bindEvents();
    await loadPosts();
    subscribeToChanges();
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }
  }

  boot();
})();
