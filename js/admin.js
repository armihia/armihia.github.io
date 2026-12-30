import { contentUrl, emailUrl, importedItems, introductionBody, itemsWithTitle, newEntries } from "./content.js";
import { featuredPhotos, photosWithImages } from "./photos.js";
import { groupPublications, publicationsPerGroup } from "./publications.js";
import { contentCopyFields, importSiteCopy, siteCopy } from "./site-copy.js?v=folio";

const repo = "armihia/armihia.github.io";
const branch = "main";
const path = "api/content.json";
const api = "https://api.github.com";
const repoApi = `/repos/${repo}`;
const $ = (id) => document.getElementById(id);
const form = $("content-form");
const fields = $("editor-fields");
const pendingFiles = new Map();
const imageExtensions = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif" };
const videoExtensions = { "video/mp4": "mp4", "video/webm": "webm" };
const avatarSize = 640;
const uploadLimitMiB = 50;
const uploadLimit = uploadLimitMiB * 1024 * 1024;
const fileId = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const uploadedAssetPath = new RegExp(`^(?:images/uploads/${fileId}\\.(?:jpg|png|webp|avif)|papers/uploads/${fileId}\\.pdf|demos/uploads/${fileId}\\.(?:mp4|webm)|portraits/uploads/${fileId}\\.json)$`);
const siteOrigin = "https://armihia.github.io/";
const publicationStatuses = [
  ["", "自动判断"], ["preprint", "预印本"], ["published", "已发表"], ["other", "其他"],
];
const publicationPlacements = [
  ["published", "最新发表"], ["preprint", "最新预印本"], ["other", "其他论文"],
];
const spotParts = { head: "头部 · Mind", eyes: "眼睛 · Perception", face: "面部 · Face", body: "身体 · Body", world: "环境 · World" };
const selectOptions = {
  "cover-layout": [["", "风景 · 边缘渐隐"], ["paper", "留白 · 适合浅色背景和下方主体"]],
  "spot-part": [["", "请选择位置"], ...Object.entries(spotParts)],
  "publication-status": publicationStatuses,
  "publication-placement": publicationPlacements,
  "portrait-motion": [["normal", "自然"], ["subtle", "轻微"], ["off", "关闭动态效果"]],
  "portrait-default": [["primary", "第一张头像"], ["secondary", "第二张头像"]],
};
const placementNames = Object.fromEntries(publicationPlacements);
const dialogueScenes = {
  explore: "进入全屏", intro: "点 Meet me", swap: "切换形象",
  pat: "摸头", restore: "安抚", wink: "眨眼", surprise: "戳脸", frown: "再戳同一侧",
  dodge: "躲开", nod: "拍肩", carryWary: "换位置后还在警惕", carryPat: "还记得摸头",
  carryTap: "还记得戳脸", aboutme: "个人介绍", interview: "动态", publication: "论文",
  Experience: "个人经历", mywork: "项目与视频", photos: "摄影", contactme: "联系方式",
};

let credential;
let base;
let draft;
let dirty = false;

const sections = [
  {
    label: "个人资料与首屏头像", key: "profile", open: true,
    hint: `上传的头像会等比居中取方形，调整到 ${avatarSize} × ${avatarSize} 后压缩保存。可给每张头像配一个映语角色。更换照片后，请同步更换或移除对应角色。发布后，角色贴图和控制点也会公开。`,
    fields: [
      ["name", "姓名", "text", true], ["field", "研究领域"], ["role", "身份"],
      ["institution", "学校或机构"], ["institutionUrl", "机构网址", "url"],
      ["supervisor", "导师"], ["supervisorUrl", "导师网址", "url"],
      ["location", "所在地"], ["email", "邮箱", "email"],
      ["image", "第一张头像", "avatar"], ["imageAlt", "第一张头像描述"],
      ["secondaryImage", "第二张头像", "avatar"], ["secondaryImageAlt", "第二张头像描述"],
      ["portraitModel", "第一张头像的角色", "portrait-model"],
      ["secondaryPortraitModel", "第二张头像的角色", "portrait-model"],
      ["portraitMotion", "动作幅度", "portrait-motion", false, "normal"],
      ["showCompanion", "滚动后显示插画桌宠", "checkbox", false, true],
      ["defaultPortrait", "默认显示的头像", "portrait-default", false, "primary"],
    ],
  },
  {
    label: "角色台词", key: "dialogue",
    hint: "每个场景填三句不同的短台词，每行一句，留空可关闭这个场景。每轮随机播放三句，轮与轮之间也不会连着说同一句。可用 {name}、{institution} 和 {supervisor} 引用个人资料。各项研究的台词在「全屏研究热点」里修改。",
    fields: [["language", "朗读语言（如 en-GB、zh-CN）", "text", false, "en-GB"],
      ...Object.entries(dialogueScenes).map(([key, title]) => [key, title, "dialogue-lines"])],
  },
  {
    label: "全屏研究热点", key: "researchSpots", item: "研究", removeLabel: "移除研究",
    hint: "同一位置的研究合并为一个气泡，默认展示第一项。访客点圆点固定气泡，点研究名切换配图，点图或按回车打开对应链接。配图可用论文原图或视频封面，也可上传静音循环播放的 MP4 或 WebM。圆点文字和操作提示可在界面文案 JSON 的 scene 分组修改。",
    note: (entry) => spotParts[entry.part],
    fields: [["title", "研究名称", "text", true], ["part", "位置", "spot-part", true],
      ["summary", "无障碍简介", "long"], ["url", "论文、项目或 B 站链接", "url", true],
      ["lines", "研究台词（三句不同的短介绍，每行一句，留空关闭）", "dialogue-lines"],
      ["image", "研究插图或视频封面", "image"], ["figureAlt", "配图描述"], ["video", "可选演示视频", "video"]],
  },
  {
    label: "个人介绍（About Me）", key: "research",
    hint: "正文用空行分段。学校和导师来自个人资料。补充文字支持 Markdown 写法，如 **粗体**、*斜体* 和 [链接文字](https://example.com)。",
    fields: [["heading", "介绍标题", "text", false, "About Me"],
      ["showAffiliation", "显示学校和导师", "checkbox", false, true],
      ["affiliationSuffix", "学校和导师后的补充文字"],
      ["body", "介绍正文", "long", false, introductionBody],
      ["image", "介绍区图片", "image"], ["imageAlt", "介绍区图片描述"],
      ["linksTitle", "相关论文链接标题", "text", false, "Related work"]],
  },
  { label: "相关论文链接", key: "research.papers", item: "链接", fields: [["label", "名称", "text", true], ["url", "网址", "url", true], ["note", "说明"]] },
  {
    label: "论文", key: "publications", item: "论文", removeLabel: "删除论文",
    hint: "用「首页展示位置」指定分区。最新发表和最新预印本各最多三篇，按此处顺序展示。",
    defaults: { placement: "other" },
    note: (entry) => placementNames[entry.placement],
    fields: [["title", "论文标题", "text", true], ["authors", "作者"], ["year", "年份", "year"],
      ["status", "发表状态", "publication-status"], ["date", "日期（YYYY-MM 或 YYYY-MM-DD）", "publication-date"],
      ["placement", "首页展示位置", "publication-placement"], ["venue", "期刊或会议"], ["url", "论文链接", "url"],
      ["pdf", "论文 PDF", "pdf"], ["summary", "摘要或内容说明", "long"],
      ["image", "首图", "image"], ["figureAlt", "首图描述"]],
  },
  {
    label: "项目与视频", key: "projects", item: "项目",
    fields: [["title", "项目或视频标题", "text", true], ["category", "类别"], ["url", "项目或视频链接", "url"],
      ["summary", "简介", "long"], ["image", "封面", "image"]],
  },
  {
    label: "摄影", key: "photos", item: "照片", removeLabel: "删除照片",
    hint: "首页封面按序号从小到大切换，留空的照片不参与。首页精选另取勾选的前三张。摄影页展示全部照片。",
    defaults: { featured: false },
    note: (entry) => [entry.coverOrder && `封面 ${entry.coverOrder}`, entry.featured && "首页精选"].filter(Boolean).join(" · "),
    fields: [["image", "图片", "image", true], ["alt", "图片描述", "text", true],
      ["caption", "图注"], ["featured", "首页精选", "checkbox"],
      ["coverOrder", "封面序号（从 1 开始）", "order"], ["coverLabel", "封面短标题（可选）"],
      ["coverLayout", "封面构图", "cover-layout"]],
  },
  {
    label: "轮播动态", key: "news", item: "动态", removeLabel: "删除动态",
    fields: [["title", "标题", "text", true], ["date", "日期（如 2026-11-21）"], ["outlet", "来源"],
      ["url", "链接", "url"], ["summary", "动态正文", "long"], ["image", "第一张配图", "image"],
      ["imageAlt", "第一张配图描述"], ["secondaryImage", "第二张配图", "image"], ["secondaryImageAlt", "第二张配图描述"]],
  },
  { label: "个人兴趣", key: "personal", fields: [["interests", "兴趣"], ["skills", "编程语言"], ["quote", "引用", "long"]] },
  {
    label: "荣誉与经历", key: "experience", item: "经历",
    fields: [["title", "名称", "text", true], ["detail", "说明"], ["year", "年份", "year"]],
  },
  { label: "其他个人链接", key: "links", item: "链接", fields: [["label", "名称", "text", true], ["url", "网址", "url", true]] },
  {
    label: "自动同步来源", key: "sources",
    hint: "Google Scholar 同步使用 SerpApi，也可使用 ORCID。填写 B 站空间链接或 UID 可启用该账号的同步。定时任务和仓库密钥的配置见 README。",
    fields: [
      ["scholarId", "Google Scholar 个人资料 ID", "scholar"], ["orcid", "ORCID", "orcid"],
      ["bilibiliUid", "B 站空间链接或 UID", "bilibili"],
      ["hiddenPublications", "隐藏的同步论文（每行一个标题或链接）", "lines"],
      ["hiddenVideos", "隐藏的同步视频（每行一个标题或链接）", "lines"],
    ],
  },
];

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function status(node, message, error = false) {
  node.textContent = message;
  node.toggleAttribute("data-error", error);
}

function setDirty() {
  dirty = true;
  $("save").disabled = false;
  status($("save-status"), "有未发布的修改。");
  updatePublicationCounts();
}

function updatePublicationCounts() {
  const counts = { published: 0, preprint: 0 };
  for (const paper of draft.publications || []) {
    if (paper?.placement === "published" || paper?.placement === "preprint") counts[paper.placement]++;
  }
  const limit = publicationsPerGroup;
  const overflow = counts.published > limit || counts.preprint > limit;
  const row = $("publication-counts");
  if (row) {
    const message = `最新发表 ${counts.published}/${limit} · 最新预印本 ${counts.preprint}/${limit}`
      + (overflow ? "。请将多出的论文移到其他论文。" : "");
    if (row.textContent !== message) status(row, message, overflow);
  }
  return overflow;
}

function bilibiliId(value) {
  return /^\d+$/.test(value) ? value : (value.match(/^https:\/\/space\.bilibili\.com\/(\d+)(?:[/?#]|$)/)?.[1] || "");
}

function splitLines(value) {
  return value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
}

function validate(value, type) {
  if (!value) return "";
  if (type === "dialogue-lines") {
    const lines = splitLines(value);
    if (lines.length !== 3 || new Set(lines).size !== 3) return "请填写三句不同的台词，每行一句，或清空此项。";
  }
  if (["image", "avatar", "pdf", "video", "url"].includes(type) && !contentUrl(value)) return "请填写 HTTPS 网址或站内文件路径。";
  if (type === "portrait-model" && (!contentUrl(value) || !value.startsWith("portraits/uploads/") || !uploadedAssetPath.test(value))) {
    return "请上传映语角色文件或保留已有的角色路径。";
  }
  if (type === "email" && !emailUrl(value)) return "请填写有效的邮箱地址。";
  if (type === "scholar" && !/^[\w-]+$/.test(value)) return "请填写 Google Scholar 网址中 user= 后的 ID。";
  if (type === "orcid" && !/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(value)) return "请填写格式如 0000-0001-9495-4996 的 ORCID。";
  if (type === "bilibili" && !bilibiliId(value)) return "请填写数字 UID 或有效的 B 站空间网址。";
  if (type === "publication-date" && !/^\d{4}-(?:0[1-9]|1[0-2])(?:-(?:0[1-9]|[12]\d|3[01]))?$/.test(value)) {
    return "请填写 YYYY-MM 或 YYYY-MM-DD 格式的日期。";
  }
  return "";
}

async function compressAvatar(file) {
  const source = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = source;
    await image.decode();
    const canvas = element("canvas");
    canvas.width = canvas.height = avatarSize;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not create an image canvas");
    const { naturalWidth: width, naturalHeight: height } = image;
    const square = Math.min(width, height);
    context.imageSmoothingQuality = "high";
    context.drawImage(image, (width - square) / 2, (height - square) / 2, square, square, 0, 0, avatarSize, avatarSize);

    const encode = (type) => new Promise((resolve) => canvas.toBlob(resolve, type, .84));
    const webp = await encode("image/webp");
    if (webp?.type === "image/webp") return webp;
    context.globalCompositeOperation = "destination-over";
    context.fillStyle = "#fff";
    context.fillRect(0, 0, avatarSize, avatarSize);
    const jpeg = await encode("image/jpeg");
    if (jpeg?.type !== "image/jpeg") throw new Error("Could not encode the avatar");
    return jpeg;
  } finally {
    URL.revokeObjectURL(source);
  }
}

function modelControl(wrapper, input, update) {
  const label = element("label", "upload-label", "上传映语角色 JSON");
  const upload = element("input");
  upload.type = "file";
  upload.accept = ".json,application/json";
  const remove = action("移除角色", () => {
    input.value = "";
    update();
  });
  input.readOnly = true;
  input.placeholder = "仅显示静态头像";
  label.append(upload);
  wrapper.append(label, remove);

  upload.addEventListener("change", async () => {
    const file = upload.files[0];
    upload.value = "";
    if (!file || fields.disabled) return;
    fields.disabled = true;
    $("save").disabled = true;
    status($("save-status"), "正在检查角色贴图…");
    try {
      if (!file.size || file.size > uploadLimit) throw new Error("角色文件大小无效。");
      const { packPortrait, decodePortrait } = await import("./portrait-model.js");
      const model = packPortrait(JSON.parse(await file.text()));
      await decodePortrait(model);
      const filePath = `portraits/uploads/${crypto.randomUUID()}.json`;
      const packed = new Blob([JSON.stringify(model)], { type: "application/json" });
      pendingFiles.set(filePath, { file: packed });
      input.value = filePath;
      update();
    } catch {
      status($("save-status"), "角色载入失败。请使用映语导出的分层角色 JSON，不能使用动作参数文件。", true);
    } finally {
      fields.disabled = false;
      $("save").disabled = !dirty;
    }
  });
}

function fileControl(wrapper, input, update, type) {
  const pdf = type === "pdf";
  const video = type === "video";
  const preview = pdf ? element("a", "editor-file-preview", "打开 PDF") : element(video ? "video" : "img", "editor-photo");
  const source = pdf ? "href" : "src";
  if (video) {
    preview.muted = preview.playsInline = preview.controls = true;
    preview.preload = "none";
  } else if (pdf) {
    preview.target = "_blank";
    preview.rel = "noopener noreferrer";
  } else {
    preview.alt = "图片预览";
    preview.loading = "lazy";
  }
  const formats = pdf ? "PDF" : video ? "MP4、WebM" : "JPG、PNG、WebP、AVIF";
  const extensions = video ? videoExtensions : imageExtensions;
  const uploadLabel = element("label", "upload-label", "上传 " + formats);
  const upload = element("input");
  upload.type = "file";
  upload.accept = pdf ? ".pdf,application/pdf" : Object.keys(extensions).join(",");
  uploadLabel.append(upload);
  wrapper.append(uploadLabel, preview);

  function showPreview() {
    const url = contentUrl(input.value);
    const pending = pendingFiles.get(url);
    if (!url) {
      preview.hidden = true;
      preview.removeAttribute(source);
      return;
    }
    preview.hidden = false;
    preview[source] = pending?.preview || (url.startsWith("https://") ? url : `../${url}`);
  }

  input.addEventListener("change", showPreview);
  upload.addEventListener("change", async () => {
    let file = upload.files[0];
    upload.value = "";
    if (!file || fields.disabled) return;
    let extension = pdf ? (/\.pdf$/i.test(file.name) || file.type === "application/pdf" ? "pdf" : "") : extensions[file.type];
    if (!extension || !file.size || file.size > uploadLimit) {
      status($("save-status"), `请选择有效且不超过 ${uploadLimitMiB} MiB 的 ${formats} 文件。`, true);
      return;
    }
    if (type === "avatar") {
      fields.disabled = true;
      $("save").disabled = true;
      status($("save-status"), "正在调整头像尺寸并压缩…");
      try {
        file = await compressAvatar(file);
        extension = imageExtensions[file.type];
      } catch {
        status($("save-status"), "头像处理失败，请选择另一张图片重试。", true);
        return;
      } finally {
        fields.disabled = false;
        $("save").disabled = !dirty;
      }
    }
    const directory = pdf ? "papers/uploads" : video ? "demos/uploads" : "images/uploads";
    const filePath = `${directory}/${crypto.randomUUID()}.${extension}`;
    pendingFiles.set(filePath, { file, preview: URL.createObjectURL(file) });
    input.value = filePath;
    update();
    showPreview();
  });
  showPreview();
}

function control(record, [key, title, type = "text", required = false, fallback], onInput) {
  const wrapper = element("div", "editor-control");
  const label = element("label", "", title);
  const list = type === "lines" || type === "dialogue-lines";
  const multiline = type === "long" || list;
  const checkbox = type === "checkbox";
  const options = selectOptions[type];
  const input = element(options ? "select" : multiline ? "textarea" : "input");
  input.dataset.contentField = key;
  if (options) {
    input.setAttribute("aria-label", title);
    input.append(...options.map(([value, name]) => new Option(name, value)));
  }
  if (multiline) wrapper.classList.add("editor-control-wide");
  if (input instanceof HTMLInputElement) input.type = { year: "number", email: "email", checkbox: "checkbox" }[type] || "text";
  if (type === "year" || type === "order") {
    input.type = "number";
    input.min = "1";
    input.max = "9999";
  }
  input.required = required;
  const initial = record[key] ?? (typeof fallback === "function" ? fallback(record) : fallback);
  if (checkbox) {
    input.checked = initial === true;
    label.className = "editor-checkbox";
    label.prepend(input);
  } else {
    input.value = list ? (initial || []).join("\n") : initial ?? "";
    label.append(input);
  }
  wrapper.append(label);
  input.setCustomValidity(validate(input.value.trim(), type));

  function update() {
    const value = input.value.trim();
    if (checkbox) {
      record[key] = input.checked;
    } else if (list) {
      record[key] = splitLines(value);
    } else if (type === "year" || type === "order") {
      if (value) record[key] = Number(value);
      else delete record[key];
    } else {
      record[key] = type === "bilibili" ? bilibiliId(value) || value : value;
    }
    input.setCustomValidity(validate(value, type) || (required && !value ? "请填写此项。" : ""));
    onInput?.();
    setDirty();
  }
  input.addEventListener("input", update);
  if (type === "portrait-model") modelControl(wrapper, input, update);
  if (["image", "avatar", "pdf", "video"].includes(type)) fileControl(wrapper, input, update, type);
  return wrapper;
}

function group(record, definitions, onInput) {
  const node = element("div", "editor-fields-group");
  node.append(...definitions.map((definition) => control(record, definition, onInput)));
  return node;
}

function action(label, handler) {
  const button = element("button", "", label);
  button.type = "button";
  button.addEventListener("click", handler);
  return button;
}

function collection(section, entries, { item, fields: definitions, removeLabel = "移除", defaults, note }) {
  const list = element("div", "editor-list");
  const add = action(`添加${item}`, () => appendEntry());
  section.append(list, add);

  function appendEntry(values) {
    const entry = { ...defaults, ...values };
    entries.push(entry);
    renderList(entry);
    list.lastElementChild.querySelector("input").focus();
    setDirty();
  }

  function renderList(focused) {
    const open = new Set([...list.children].filter((node) => node.open).map((node) => node.record));
    list.replaceChildren(...entries.map((entry, index) => {
      const card = element("details", "editor-entry");
      card.record = entry;
      card.open = entry === focused || open.has(entry);
      const summary = element("summary");
      const name = () => {
        summary.textContent = entry.title || entry.label || entry.caption || entry.alt || `新${item}`;
        const placement = note?.(entry);
        if (placement) summary.append(" ", element("span", "editor-entry-note", placement));
      };
      name();
      const buttons = element("div", "editor-entry-actions");
      function move(offset) {
        [entries[index + offset], entries[index]] = [entries[index], entries[index + offset]];
        renderList(entry);
        list.children[index + offset].querySelector("summary").focus();
        setDirty();
      }
      const up = action("上移", () => move(-1));
      const down = action("下移", () => move(1));
      up.disabled = index === 0;
      down.disabled = index === entries.length - 1;
      buttons.append(up, down, action(removeLabel, () => {
        entries.splice(index, 1);
        renderList();
        (list.children[index]?.querySelector("summary") || add).focus();
        setDirty();
      }));
      card.append(summary, group(entry, definitions, name), buttons);
      return card;
    }));
  }
  renderList();
  return appendEntry;
}

function syncedPublications(appendEntry) {
  const section = element("details", "editor-synced");
  const list = element("ul", "editor-synced-list");
  const note = element("p", "editor-status");
  note.setAttribute("role", "status");
  const load = action("读取同步论文", async () => {
    load.disabled = true;
    status(note, "正在读取同步论文…");
    list.replaceChildren();
    try {
      const snapshot = JSON.parse(await contentAt(branch, credential, "api/imports.json"));
      showPapers(snapshot.publications);
    } catch (error) {
      status(note, `读取同步论文失败。 ${error.message}`, true);
    } finally {
      load.disabled = false;
    }
  });
  section.append(element("summary", "", "自动同步的论文"), load, note, list);

  function showPapers(snapshot) {
    const papers = availablePapers(snapshot);
    status(note, papers.length ? "添加到编辑列表后，可以补充 PDF、首图并设置展示位置。" : "暂无可添加的同步论文。");
    list.replaceChildren(...papers.map((paper) => {
      const item = element("li");
      const title = [paper.title, paper.year].filter(Boolean).join(" · ");
      const add = action("添加到编辑列表", () => {
        if (availablePapers(snapshot).includes(paper)) appendEntry({ ...paper, placement: "other" });
        else load.focus();
        showPapers(snapshot);
      });
      add.setAttribute("aria-label", `添加到编辑列表 · ${paper.title}`);
      item.append(element("span", "", title), add);
      return item;
    }));
  }

  function availablePapers(snapshot) {
    return newEntries(itemsWithTitle(draft.publications), importedItems(snapshot, draft.sources));
  }
  return section;
}

function showEditor() {
  fields.replaceChildren(siteCopyEditor(), ...sections.map((definition) => {
    const { label, key, open, hint, item, fields: definitions } = definition;
    const [outer, inner] = key.split(".");
    const parent = inner ? (draft[outer] ??= {}) : draft;
    const recordKey = inner || outer;
    const value = parent[recordKey] ??= (item ? [] : {});
    const section = element("details", "editor-section");
    section.dataset.contentSection = key;
    section.open = Boolean(open);
    section.append(element("summary", "", label));
    if (hint) section.append(element("p", "editor-hint", hint));
    if (key === "publications") {
      section.id = "editor-publications";
      const counts = element("p", "editor-hint editor-status");
      counts.id = "publication-counts";
      section.append(counts);
    }
    if (item) {
      const appendEntry = collection(section, value, definition);
      if (key === "publications") section.append(syncedPublications(appendEntry));
    } else section.append(group(value, definitions));
    return section;
  }));
  updatePublicationCounts();
}

function siteCopyEditor() {
  const section = element("details", "editor-section");
  const controls = element("div", "editor-copy-controls");
  const upload = element("div", "editor-control");
  const label = element("label", "", "上传文案 JSON");
  const input = element("input");
  const message = element("p", "editor-status");
  message.setAttribute("role", "status");
  input.type = "file";
  input.accept = ".json,application/json";
  label.append(input);
  upload.append(label);
  const template = action("下载当前文案 JSON", () => {
    downloadJson("site-copy.json", JSON.stringify(siteCopy(draft), null, 2) + "\n");
  });
  controls.append(template, upload);
  section.append(
    element("summary", "", "界面文案 JSON"),
    element("p", "editor-hint", "下载当前文案，修改引号里的值，再上传。可以只上传要改的字段，最后点「发布修改」。"),
    controls,
    message,
  );

  input.addEventListener("change", async () => {
    const file = input.files[0];
    input.value = "";
    if (!file) return;
    fields.disabled = true;
    $("save").disabled = true;
    try {
      const changed = importSiteCopy(draft, JSON.parse(await file.text()));
      for (const path of changed) {
        const field = contentCopyFields[path];
        if (!field) continue;
        const [sectionKey, key] = field;
        const control = fields.querySelector(`[data-content-section="${sectionKey}"] [data-content-field="${key}"]`);
        control.value = draft[sectionKey][key];
      }
      if (changed.length) setDirty();
      status(message, changed.length
        ? `已将 ${changed.length} 项文案载入草稿。点击「发布修改」上线。`
        : "文件里的文案与当前草稿一致。");
    } catch (error) {
      status(message, error instanceof SyntaxError ? "JSON 格式有误。请检查引号、逗号和括号。" : error.message, true);
    } finally {
      fields.disabled = false;
      $("save").disabled = !dirty;
    }
  });
  return section;
}

async function request(endpoint, token, body) {
  const response = await fetch(api + endpoint, {
    method: body ? "POST" : "GET",
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      ...(body && { "Content-Type": "application/json" }),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout?.(body ? 180000 : 45000),
  });
  const result = await response.json();
  if (!response.ok || result.errors?.length) {
    throw new Error(result.errors?.[0]?.message || result.message || `GitHub HTTP ${response.status}`);
  }
  return result;
}

async function head(token) {
  const { object } = await request(`${repoApi}/git/ref/heads/${branch}`, token);
  return object.sha;
}

async function contentAt(commit, token, file = path) {
  const { content } = await request(`${repoApi}/contents/${file}?ref=${commit}`, token);
  return new TextDecoder().decode(Uint8Array.from(atob(content), (character) => character.charCodeAt(0)));
}

function base64File(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(",")[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function referencedUploads(json) {
  const uploads = new Set();
  JSON.parse(json, (_key, value) => {
    if (typeof value === "string") {
      const url = contentUrl(value);
      const path = url.startsWith(siteOrigin) ? new URL(url).pathname.slice(1) : url;
      if (uploadedAssetPath.test(path)) uploads.add(path);
    }
    return value;
  });
  return uploads;
}

async function deletedUploads(references, commit) {
  const removed = new Set([...referencedUploads(base.json)].filter((path) => !references.has(path)));
  if (!removed.size) return [];

  const { tree } = await request(`${repoApi}/git/commits/${commit}`, credential);
  const { tree: files } = await request(`${repoApi}/git/trees/${tree.sha}?recursive=1`, credential);
  return files.filter((file) => file.type === "blob" && removed.has(file.path))
    .map((file) => ({ path: file.path }));
}

async function publish(json) {
  const latest = await head(credential);
  if (latest !== base.head) {
    const latestJson = await contentAt(latest, credential);
    if (latestJson === json) {
      base = { head: latest, json };
      pendingFiles.clear();
      return;
    }
    if (latestJson !== base.json) {
      throw new Error("GitHub 上的主页内容已被其他会话修改。请下载当前草稿，刷新后再合并修改。");
    }
  }
  const references = referencedUploads(json);
  const files = [...pendingFiles.entries()].filter(([filePath]) => references.has(filePath));
  if (files.reduce((total, [, { file }]) => total + file.size, 0) > uploadLimit) {
    throw new Error(`本次上传的文件总大小超过 ${uploadLimitMiB} MiB。请压缩文件或分批发布。`);
  }
  const additions = await Promise.all(files.map(async ([filePath, { file }]) => ({
    path: filePath, contents: await base64File(file),
  })));
  const bytes = new TextEncoder().encode(json);
  additions.unshift({ path, contents: btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join("")) });
  const deletions = await deletedUploads(references, latest);

  const { data } = await request("/graphql", credential, {
    query: `mutation Publish($input: CreateCommitOnBranchInput!) {
      createCommitOnBranch(input: $input) { commit { oid } }
    }`,
    variables: {
      input: {
        branch: { repositoryNameWithOwner: repo, branchName: branch },
        expectedHeadOid: latest,
        message: { headline: "Update homepage content" },
        fileChanges: { additions, ...(deletions.length && { deletions }) },
      },
    },
  });
  base = { head: data.createCommitOnBranch.commit.oid, json };
  pendingFiles.clear();
}

function serialize() {
  return JSON.stringify(draft, null, 2) + "\n";
}

$("connect-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const input = $("token");
  const token = input.value.trim();
  if (!token) return;
  $("connect").disabled = true;
  status($("connection-status"), "正在连接 GitHub…");
  try {
    const commit = await head(token);
    const json = await contentAt(commit, token);
    draft = JSON.parse(json);
    const groups = groupPublications(itemsWithTitle(draft.publications));
    for (const [placement, papers] of Object.entries(groups)) {
      for (const paper of papers) {
        if (!Object.hasOwn(placementNames, paper.placement)) paper.placement = placement;
      }
    }
    const photos = photosWithImages(draft.photos);
    const selected = new Set(featuredPhotos(photos));
    for (const photo of photos) {
      if (typeof photo.featured !== "boolean") photo.featured = selected.has(photo);
    }
    showEditor();
    base = { head: commit, json };
    credential = token;
    input.value = "";
    $("connect-form").hidden = true;
    form.hidden = false;
    fields.querySelector("summary").focus();
  } catch (error) {
    status($("connection-status"), `连接失败。 ${error.message}`, true);
  } finally {
    $("connect").disabled = false;
  }
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!dirty || $("save").disabled) return;
  if (updatePublicationCounts()) {
    const section = $("editor-publications");
    section.open = true;
    section.querySelector("summary").focus();
    status($("save-status"), "最新发表和最新预印本各最多三篇。请先调整论文的展示位置。", true);
    return;
  }
  const invalid = Array.from(fields.querySelectorAll("input, textarea, select")).find((input) => !input.validity.valid);
  if (invalid) {
    for (let parent = invalid.parentElement; parent && parent !== fields; parent = parent.parentElement) {
      if (parent instanceof HTMLDetailsElement) parent.open = true;
    }
    invalid.reportValidity();
    return;
  }
  const json = serialize();
  if (json === base.json) {
    dirty = false;
    $("save").disabled = true;
    status($("save-status"), "内容已是最新。");
    return;
  }
  fields.disabled = true;
  $("save").disabled = true;
  status($("save-status"), "正在提交内容和文件…");
  try {
    await publish(json);
    dirty = false;
    status($("save-status"), "修改已提交。GitHub Pages 通常在几分钟内更新。");
  } catch (error) {
    status($("save-status"), `发布失败。 ${error.message}`, true);
  } finally {
    fields.disabled = false;
    $("save").disabled = !dirty;
  }
});

function downloadJson(filename, json) {
  const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  const link = element("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

$("download").addEventListener("click", () => downloadJson("homepage-content.json", serialize()));

window.addEventListener("beforeunload", (event) => {
  if (dirty) event.preventDefault();
});
