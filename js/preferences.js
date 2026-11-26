(() => {
  const root = document.documentElement;
  const choices = ["en", "fa", "ar"];
  function read(key, fallback) {
    try { return localStorage.getItem(key) || fallback; } catch { return fallback; }
  }
  function remember(key, value) {
    try { localStorage.setItem(key, value); } catch {}
  }
  let language = read("shotmarket.language", "en");
  if (!choices.includes(language)) language = "en";
  const catalog = new Map(window.shotmarketPhrases.trim().split("\n").map(line => {
    const [en, fa, ar] = line.split("|");
    return [en.toLowerCase(), {en, fa, ar}];
  }));
  const original = new WeakMap();
  function translate(value) {
    const key = value.trim().replace(/\s+/g, " ").toLowerCase();
    const count = key.match(/^(\d+) (photos?|selected)$/);
    if (count && language !== "en") {
      const numeral = Number(count[1]).toLocaleString(language);
      const noun = count[2] === "selected" ? (language === "fa" ? "انتخاب‌شده" : "محددة") : (language === "fa" ? "عکس" : "صور");
      return numeral + " " + noun;
    }
    return catalog.get(key)?.[language] || value;
  }
  window.shotmarketText = translate;
  function paint(node) {
    if (!node.parentElement || node.parentElement.closest("script,style,[data-preferences],textarea,[contenteditable],option[value],.album-main,.download-info,#downloadResults .download-item,.user-info strong,#albumTitle,#albumName,#profileDisplayName,#bankName,#accountName")) return;
    const prior = original.get(node);
    const source = prior && prior.output === node.data ? prior.source : node.data;
    const result = language === "en" ? source : translate(source);
    const output = result === source ? source : source.replace(/\S[\s\S]*\S|\S/, result);
    if (output !== node.data) node.data = output;
    original.set(node, {source, output});
  }
  function scan(el) {
    if (el.nodeType === Node.TEXT_NODE) return paint(el);
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) paint(walk.currentNode);
  }
  const bar = document.createElement("div");
  bar.dataset.preferences = "";
  bar.innerHTML = '<select aria-label="Language / زبان / اللغة"><option value="en">English</option><option value="fa">فارسی</option><option value="ar">العربية</option></select><button type="button"></button>';
  document.body.append(bar);
  const select = bar.querySelector("select");
  const toggle = bar.querySelector("button");
  select.value = language;
  root.dataset.theme = read("shotmarket.theme", "night") === "day" ? "day" : "night";
  function refresh() {
    root.lang = language;
    root.dir = language === "en" ? "ltr" : "rtl";
    const day = root.dataset.theme === "day";
    toggle.textContent = day ? "☾ " + translate("Night mode") : "☀ " + translate("Day mode");
    scan(document.body);
  }
  select.onchange = () => {
    language = select.value;
    remember("shotmarket.language", language);
    refresh();
  };
  toggle.onclick = () => {
    root.dataset.theme = root.dataset.theme === "day" ? "night" : "day";
    remember("shotmarket.theme", root.dataset.theme);
    refresh();
  };
  refresh();
  new MutationObserver(changes => {
    for (const change of changes) {
      if (change.type === "characterData") paint(change.target);
      else change.addedNodes.forEach(scan);
    }
  }).observe(document.body, {childList:true, subtree:true, characterData:true});
})();
