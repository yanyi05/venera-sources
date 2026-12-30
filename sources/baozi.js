/** @type {import('./_venera_.js')} */

class BaozimhWww extends ComicSource {
  name = "包子漫画 (yyya)";

  // 保留已有 key，更新后继续使用原来的历史、收藏和设置
  key = "baozi";

  version = "1.8.2";

  minAppVersion = "1.6.0";

  url = "";

  // ---------------------------------------------------------------------------
  // 设置
  // ---------------------------------------------------------------------------
  settings = {
    host: {
      title: "站点域名",
      type: "select",
      options: [
        { value: "www.baozimh.com" },
        { value: "cn.baozimh.com" },
        { value: "tw.baozimh.com" },
      ],
      default: "www.baozimh.com",
    },
    language: {
      title: "简繁切换 (接口参数)",
      type: "select",
      options: [
        { value: "cn", text: "简体" },
        { value: "tw", text: "繁體" },
      ],
      default: "cn",
    },
    cdn_domains: {
      title: "图片资源站域名",
      type: "select",
      options: [
        { value: "as-rsa1-usla.baozicdn.com" },
        { value: "ascn-a3.bzcdn.net" },
        { value: "asgb-a3.bzcdn.net" },
        { value: "as.baozimh.com" },
        { value: "s1.baozicdn.com" },
        { value: "", text: "默认" },
      ],
      default: "",
    },
    cookie: {
      title: "备用 Cookie (手动粘贴)",
      type: "input",
      validator: null,
      default: "",
    },
    user_agent: {
      title: "User-Agent (留空按设备自动适配，可手动覆盖)",
      type: "input",
      validator: null,
      default: "",
    },
    image_quality: {
      title: "图片质量",
      type: "select",
      options: [
        { value: "/w640", text: "640p" },
        { value: "", text: "原图" },
      ],
      default: "/w640",
    },
    banner_cleanup: {
      title: "自动移除图片内横幅（已停用，避免 iOS 发热/耗电）",
      type: "switch",
      default: false,
    },
    bangumi_comments: {
      title: "显示 Bangumi 同名漫画短评（只读，跨站匹配）",
      type: "switch",
      default: true,
    },
    chapter_comments: {
      title: "显示漫画人跨站每话短评（只读，按章节匹配）",
      type: "switch",
      default: true,
    },
    banner_cleanup_help: {
      title: "横幅裁切说明",
      type: "callback",
      buttonText: "查看说明",
      callback: () => UI.showMessage(
        "开启后仅处理新加载的正文图片，不处理封面。通过白底、黄色标志与文字布局进行启发式检测，仍可能漏裁或误裁。旧图片请使用阅读器的“重新加载图片”；误裁可在裁切工具中选择“恢复原图”。需要安装 reader-tools-v1 阅读器更新；旧阅读器会保留原图。"),
    },
    open_verification_page: {
      title: "打开站点 / 验证信息",
      type: "callback",
      buttonText: "打开当前站点",
      callback: async () => {
        const url = `${this.baseUrl}/`;
        try {
          await UI.launchUrl(url);
          UI.showMessage("已打开当前选定的包子漫画站点。若需在应用网页登录并保存 Cookie，请使用页面底部的“重新登录”；F12 Network 请求头无法由源脚本自动读取，User-Agent 请手动复制填写。");
        } catch (e) {
          UI.showMessage(`无法打开验证网页：${String(e)}`);
        }
      },
    },
    connection_check: {
      title: "连接检查",
      type: "callback",
      buttonText: "检查当前域名",
      callback: async () => {
        const url = this.baseUrl;
        try {
          // 检查所选域名本身，不触发自动切换，结果才可用于判断当前设置。
          const res = await Network.get(url, { ...this.siteHeaders(url), "cache-time": "no", "prevent-parallel": "true" });
          try {
            log("info", "baozimh_www connection check",
              `GET ${url} -> ${res.status} cookieSource=${this.loadData("login_cookie") ? "loginWithCookies" : (this.loadSetting("cookie") ? "fallback-setting" : "none")} manualUA=${!!this.siteHeaders(url)["User-Agent"]}`);
          } catch (ignored) {}
          if (this.isChallenge(res)) {
            UI.showMessage("当前域名返回了网站验证页；请检查 Cookie 和 User-Agent 设置。");
            return;
          }
          if (res.status === 200) {
            const appCookies = (Network.getCookies(url) || []).map((item) => item.name).filter(Boolean);
            const cookie = appCookies.length ? "WebView Cookie（主）" : (this.loadData("login_cookie") ? "Cookie 表单备用" : (this.loadSetting("cookie") ? "手动 Cookie 备用" : "未设置 Cookie"));
            const ua = !!this.siteHeaders(url)["User-Agent"];
            const appCookieState = appCookies.length ? `应用 Cookie：已检测到 (${appCookies.join(", ")})` : "应用 Cookie：未检测到";
            UI.showMessage(`连接成功：${this.host} (HTTP 200)；${appCookieState}；当前 Cookie 来源：${cookie}；User-Agent：${ua ? "已启用" : "未启用"}`);
            return;
          }
          UI.showMessage(`${this.host}：${this.statusMessage(res.status, false)}`);
        } catch (e) {
          try { log("error", "baozimh_www connection check", String(e)); } catch (ignored) {}
          UI.showMessage(`连接失败：${String(e)}`);
        }
      },
    },
  };

  get host() {
    return this.loadSetting("host") || this.settings.host.default;
  }

  get lang() {
    return this.loadSetting("language") || this.settings.language.default;
  }

  get baseUrl() {
    return `https://${this.host}`;
  }

  // ---------------------------------------------------------------------------
  // 验证 (Cloudflare / 人机验证) 处理
  //
  // 思路:
  //   1. 所有请求都走 this.request,一旦识别到验证页就抛出明确的提示。
  //   2. 用户在 "账号 -> 网页登录" 里打开站点,在内置网页中完成验证,
  //      应用会自动保存 Cookie (含 cf_clearance 等),之后的 Network 请求会带上。
  //   3. 验证过期后重复第 2 步即可。
  // ---------------------------------------------------------------------------
  get challengeMessage() {
    return `需要通过网站验证:请优先使用“重新登录”在应用内完成网页验证；如 WebView Cookie 不可用，再使用 Cookie 登录入口或“备用 Cookie”设置。User-Agent 需在设置中填写。`;
  }

  /**
   * 判断响应是否为验证页。
   * 本站的验证形式 (来自实际日志):
   *   HTTP 403, content-type: application/json
   *   {"challenge_url":"/__gatekeeper_challenge/start?return=...","error":"challenge_required"}
   *
   * 注意:HTTP 200 的正常页面里可能也带有 gatekeeper 相关字样,
   * 所以 200 响应绝不能仅凭关键字判定为验证页。
   */
  isChallenge(res) {
    const body = typeof res.body === "string" ? res.body : "";
    const status = Number(res.status);
    // 只有响应包含站点明确的挑战信号时才提示验证；普通 403/429/503 保留为状态码错误。
    if (body.length < 20000 && /"error"\s*:\s*"challenge_required"/i.test(body)) {
      return true;
    }
    const head = body.slice(0, 10000);
    const challengeTitle = /<title[^>]*>\s*(Just a moment|Attention Required|请稍候|Checking your browser)/i.test(head);
    const cloudflareMarker = /(?:cf-chl-|challenge-platform|__cf_chl|cf-browser-verification)/i.test(head);
    return challengeTitle || (cloudflareMarker && [200, 403, 429, 503].includes(status));
  }

  /**
   * 站点请求头:仅对本站域名附带用户填写的 Cookie / User-Agent
   */
  requestHost(url) {
    const match = String(url || "").match(/^https?:\/\/([^/:?#]+)/i);
    return match ? match[1].toLowerCase().replace(/\.$/, "") : "";
  }

  isBaoziPageHost(host) {
    return /^(?:[a-z0-9-]+\.)*baozimh\.com$/i.test(host);
  }

  isBaoziImageHost(host) {
    return /^(?:[a-z0-9-]+\.)*(?:baozimh\.com|baozicdn\.com|bzcdn\.net)$/i.test(host);
  }

  mainRequestUrls(url) {
    const match = String(url || "").match(/^(https?:\/\/)([^/?#]+)([^?#]*)([?#].*)?$/i);
    if (!match) return [url];
    const host = match[2].toLowerCase();
    const allowedHosts = this.settings.host.options.map((option) => option.value);
    if (!allowedHosts.includes(host)) return [url];
    const pathAndQuery = (match[3] || "/") + (match[4] || "");
    return [host, ...allowedHosts.filter((candidate) => candidate !== host)]
      .map((candidate) => `${match[1]}${candidate}${pathAndQuery}`);
  }

  statusMessage(status, fallbackTried = true) {
    status = Number(status);
    if (status === 401 || status === 403) return `请求被拒绝 (HTTP ${status})；请检查 Cookie、User-Agent 或站点登录状态。`;
    if (status === 404) return "页面或作品不存在 (HTTP 404)；未切换域名。";
    if (status === 429) return "请求过于频繁 (HTTP 429)；请稍后再试，未切换域名。";
    if ([500, 502, 503, 504].includes(status)) return `站点暂时不可用 (HTTP ${status})；${fallbackTried ? "已尝试备用域名" : "检查按钮未切换域名"}。`;
    return `站点返回 HTTP ${status}`;
  }

  effectiveUserAgent() {
    const legacyWinDefault = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/155.0.0.0 Safari/537.36";
    const raw = String(this.loadSetting("user_agent") || "").replace(/[\r\n]+/g, "").trim().replace(/^user-agent:\s*/i, "");
    let platform = "";
    try {
      platform = typeof APP !== "undefined" && APP.platform ? String(APP.platform).toLowerCase() : "";
    } catch (_) {}
    if (raw && !(platform === "ios" && raw === legacyWinDefault)) {
      return raw;
    }
    if (platform === "ios") {
      // shortcut: VeneraNext SourceWebLoginPage does not expose WKWebView's exact iOS minor UA to JS yet; upgrade when host persists WebView UA.
      return "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
    }
    return legacyWinDefault;
  }

  webviewCookiesFor(url) {
    const seen = new Map();
    for (const target of [url, "https://www.baozimh.com/"]) {
      if (!target) continue;
      let list = [];
      try { list = Network.getCookies(target) || []; } catch (_) {}
      for (const item of list) {
        if (item && item.name && item.value != null && !seen.has(item.name)) {
          seen.set(item.name, item);
        }
      }
    }
    return Array.from(seen.values());
  }

  /** 手动 Cookie 只发往包子站点；图片 CDN 请求仅按需带 UA 与 Referer。 */
  siteHeaders(url, options = {}) {
    const h = {};
    const host = this.requestHost(url);
    const pageHost = this.isBaoziPageHost(host);
    const imageHost = options.forImage === true && this.isBaoziImageHost(host);
    if (!pageHost && !imageHost) return h;

    const clean = (value) => String(value || "").replace(/[\r\n]+/g, "").trim();
    // WebView 原生 Cookie jar 是首选；仅在 jar 里没有 Cookie 时供直连请求使用备用值。
    const appCookies = pageHost && !options.forImage && options.cookieMode !== "none"
      ? (Network.getCookies(url) || [])
      : [];
    const hasWebviewCookies = appCookies.some((item) => item && item.name && item.value != null);
    const primaryFallback = clean(this.loadData("login_cookie"));
    const manualFallback = clean(this.loadSetting("cookie")).replace(/^cookie:\s*/i, "");
    const fallbackCookie = primaryFallback || manualFallback;
    const ua = this.effectiveUserAgent();
    if (pageHost && !options.forImage && options.cookieMode !== "none" && !hasWebviewCookies && fallbackCookie) {
      h.Cookie = fallbackCookie;
    }
    if (ua) h["User-Agent"] = ua;
    return h;
  }

  /**
   * 缩略图配置必须保持同步（不能为 async），且不支持 modifyImage。
   * VeneraNext 1.20.0+ 支持最多 2 次有界 onLoadFailed 失败恢复。
   */
  thumbnailLoadConfig(url, candidateIndex = 0) {
    const targetUrl = String(url || "");
    const originalHost = this.requestHost(targetUrl);
    if (!this.isBaoziImageHost(originalHost)) return { url: targetUrl };
    const match = targetUrl.match(/^(https?:\/\/)([^/?#]+)([^?#]*)([?#].*)?$/i);
    const pathAndQuery = match ? (match[3] || "/") + (match[4] || "") : "";
    const candidates = [];
    const addHost = (host) => {
      host = String(host || "").trim().toLowerCase();
      if (!host || candidates.some((item) => item.host === host)) return;
      candidates.push({ host, url: match ? `${match[1]}${host}${pathAndQuery}` : targetUrl });
    };
    addHost(originalHost);
    for (const host of ["static-tw.baozimh.com", "as.baozimh.com", "as-rsa1-usla.baozicdn.com"]) {
      addHost(host);
    }
    const index = Math.max(0, Math.min(candidates.length - 1, candidateIndex || 0));
    const target = candidates[index];
    const headers = this.siteHeaders(target.url, { forImage: true });
    headers.Referer = this.baseUrl + "/";
    const config = { url: target.url, headers };
    if (index + 1 < candidates.length && index < 2) {
      config.onLoadFailed = () => this.thumbnailLoadConfig(url, index + 1);
    }
    return config;
  }

  imageLoadConfig(url, candidateIndex = 0) {
    const match = String(url || "").match(/^(https?:\/\/)([^/?#]+)([^?#]*)([?#].*)?$/i);
    const originalHost = match ? match[2].toLowerCase() : "";
    // 非包子图床（如 Bangumi 评论头像）不附带包子请求头，也不回退到包子 CDN。
    if (!this.isBaoziImageHost(originalHost)) return { url: String(url || "") };
    const pathAndQuery = match ? (match[3] || "/") + (match[4] || "") : "";
    const candidates = [];
    const addHost = (host) => {
      host = String(host || "").trim().toLowerCase();
      if (!host || candidates.some((item) => item.host === host)) return;
      candidates.push({ host: host, url: match ? `${match[1]}${host}${pathAndQuery}` : url });
    };

    // 优先使用当前图片地址（已遵从用户选择的 CDN），失败后依次尝试其他已知 CDN。
    addHost(originalHost);
    addHost(this.loadSetting("cdn_domains") || "");
    for (const host of [
      "as-rsa1-usla.baozicdn.com",
      "ascn-a3.bzcdn.net",
      "asgb-a3.bzcdn.net",
      "as.baozimh.com",
      "s1.baozicdn.com",
    ]) addHost(host);

    const index = Math.max(0, Math.min(candidates.length - 1, candidateIndex || 0));
    const target = candidates[index] || { host: originalHost, url: url };
    const headers = this.siteHeaders(target.url, { forImage: true });
    if (this.isBaoziImageHost(target.host)) headers.Referer = this.baseUrl + "/";

    const config = { url: target.url };
    // 已按用户要求停用自动横幅裁切脚本：旧版在 iOS 上会触发 QuickJS 逐像素跨桥导致严重发热和写盘。
    if (Object.keys(headers).length > 0) config.headers = headers;
    if (index + 1 < candidates.length) {
      config.onLoadFailed = () => {
        const nextIndex = index + 1;
        try {
          log("warning", "baozimh_www image", `图片请求失败，切换 CDN ${target.host} -> ${candidates[nextIndex].host}`);
        } catch (e) {}
        return this.imageLoadConfig(url, nextIndex);
      };
    } else {
      config.onLoadFailed = () => {
        try { log("error", "baozimh_www image", `所有备用 CDN 均失败，最后地址=${target.url}`); } catch (e) {}
        return null;
      };
    }
    return config;
  }

  /**
   * 统一 GET：先使用 Cookie 登录保存的 Cookie；遇到验证/拒绝时再尝试备用手动 Cookie。
   */
  async request(url, headers = {}) {
    const urls = this.mainRequestUrls(url);
    const cookieCandidates = [{ value: "", source: "webview-cookie-jar" }];
    const loginCookie = String(this.loadData("login_cookie") || "").trim();
    const manualCookie = String(this.loadSetting("cookie") || "").replace(/^cookie:\s*/i, "").trim();
    if (loginCookie) cookieCandidates.push({ value: loginCookie, source: "loginWithCookies-fallback" });
    if (manualCookie && manualCookie !== loginCookie) cookieCandidates.push({ value: manualCookie, source: "manual-fallback" });

    let lastError = null;
    for (let i = 0; i < urls.length; i++) {
      const targetUrl = urls[i];
      let res = null;
      let usedCookieSource = "app-cookie-jar";
      for (let c = 0; c < cookieCandidates.length; c++) {
        const candidate = cookieCandidates[c];
        const requestHeaders = { ...this.siteHeaders(targetUrl, { cookieMode: "none" }), ...headers };
        if (candidate.value && this.isBaoziPageHost(this.requestHost(targetUrl))) {
          requestHeaders.Cookie = candidate.value;
        }
        try {
          res = await Network.get(targetUrl, requestHeaders);
          usedCookieSource = candidate.source;
        } catch (e) {
          lastError = e;
          // Cookie 不会修复传输层故障；直接交给域名备用逻辑处理。
          break;
        }
        const denied = this.isChallenge(res) || [401, 403].includes(Number(res.status));
        if (denied && c + 1 < cookieCandidates.length) {
          try { log("warning", "baozimh_www", `Cookie ${candidate.source} 被拒绝，改试备用 Cookie: ${targetUrl}`); } catch (ignored) {}
          continue;
        }
        break;
      }

      if (!res) {
        try { log("warning", "baozimh_www", `网络请求失败，尝试备用域名 (${i + 1}/${urls.length}): ${targetUrl}`); } catch (ignored) {}
        if (i + 1 < urls.length) continue;
        throw `网络连接失败 (已尝试 ${i + 1} 个域名): ${String(lastError || "未知错误")}`;
      }

      try {
        log("info", "baozimh_www v" + this.version,
          `GET ${targetUrl} -> ${res.status} (len ${(res.body || "").length}) cookieSource=${usedCookieSource} manualUA=${!!this.siteHeaders(targetUrl)["User-Agent"]}`);
      } catch (e) {}

      if (this.isChallenge(res)) {
        try {
          const cookieNames = (Network.getCookies(targetUrl) || []).map((c) => c.name).filter(Boolean).join(",");
          const contentType = res.headers && (res.headers["content-type"] || res.headers["Content-Type"] || "unknown");
          log("error", "baozimh_www v" + this.version,
            `CHALLENGE url=${targetUrl} status=${res.status} contentType=${contentType} cookieNames=[${cookieNames}]`);
        } catch (e) {}
        // WebView 验证固定在 www.baozimh.com，切换到 cn/tw 遇验证时自动回退到 www 尝试复用验证 Cookie。
        if (this.requestHost(targetUrl) !== "www.baozimh.com") {
          const wwwIndex = urls.findIndex((u, idx) => idx > i && this.requestHost(u) === "www.baozimh.com");
          if (wwwIndex > i) {
            i = wwwIndex - 1;
            continue;
          }
        }
        throw this.challengeMessage;
      }
      if (res.status === 200) return res;

      // 仅网络异常及常见临时服务错误会切换域名；404、限流和其他 4xx 不切换。
      const retryableStatus = [500, 502, 503, 504].includes(Number(res.status));
      if (retryableStatus && i + 1 < urls.length) {
        try { log("warning", "baozimh_www", `HTTP ${res.status}，尝试备用域名 (${i + 2}/${urls.length})`); } catch (e) {}
        continue;
      }
      throw this.statusMessage(res.status);
    }
    throw `网络连接失败: ${String(lastError || "未知错误")}`;
  }

  /**
   * 解析 HTML 并保证释放文档
   */
  withDoc(html, fn) {
    const doc = new HtmlDocument(html);
    try {
      return fn(doc);
    } finally {
      doc.dispose();
    }
  }

  /** WebView 验证成功后保存站点 Cookie 作为备用；原生 WebView Cookie jar 仍是首选。 */
  logWebviewCookieState() {
    try {
      const cookies = this.webviewCookiesFor(this.baseUrl);
      const names = cookies.map((item) => item && item.name).filter(Boolean);
      const usable = cookies.filter((item) => item && item.name && item.value != null &&
        !/^_(?:ga|gid|gat)(?:_|$)/i.test(item.name));
      if (!names.length) {
        log("warning", "baozimh_www webview", "WebView 回调后 Cookie jar 暂无可见 Cookie");
      } else if (!usable.length) {
        log("warning", "baozimh_www webview",
          `WebView Cookie jar 仅看到统计 Cookie，未保存备用登录 Cookie；名称=[${names.join(", ")}]`);
      } else {
        const cookie = usable.map((item) => `${item.name}=${item.value}`).join("; ");
        this.saveData("login_cookie", cookie);
        log("info", "baozimh_www webview",
          `验证成功，已保存 ${usable.length} 个站点 Cookie 供后续请求复用`);
      }
    } catch (e) {
      try { log("warning", "baozimh_www webview", `读取或保存 WebView Cookie 失败: ${String(e)}`); } catch (ignored) {}
    }
  }  // ---------------------------------------------------------------------------
  // 账号:网页登录 (同时用于通过验证 / 登录站点账号以使用书架)
  // ---------------------------------------------------------------------------
  account = {
    // Cookie 表单为 WebView 会话的备用方式；校验通过后保存，仅在 WebView Cookie 被拒绝时尝试。
    // 不声明 account.login，确保不会让账号密码登录优先于 WebView/Cookie 验证流程。
    loginWithCookies: {
      fields: ["Cookie"],
      validate: async (values) => {
        const raw = Array.isArray(values) ? values[0] : (values && (values.Cookie || values.cookie));
        const cookie = String(raw || "").replace(/[\r\n]+/g, "").trim().replace(/^cookie:\s*/i, "");
        if (!cookie || !/^[^=;\s]+\s*=/.test(cookie)) return false;
        const url = `${this.baseUrl}/`;
        try {
          // 新版宿主会在调用 validate 前应用表单 Cookie;这里显式传入，确保当前验证请求使用刚填写的值。
          const res = await Network.get(url, {
            ...this.siteHeaders(url),
            Cookie: cookie,
            "cache-time": "no",
            "prevent-parallel": "true",
          });
          if (this.isChallenge(res) || Number(res.status) !== 200) return false;
          this.saveData("login_cookie", cookie);
          try { log("info", "baozimh_www cookie login", `Cookie 校验通过: host=${this.host}`); } catch (e) {}
          return true;
        } catch (e) {
          try { log("error", "baozimh_www cookie login", `Cookie 校验请求失败: ${String(e)}`); } catch (ignored) {}
          return false;
        }
      },
    },

    loginWithWebview: {
      // 注意:此处在安装/解析阶段就会被读取,不能调用 loadSetting,必须是固定值
      // 应用内重新登录时直接打开 www 首页;若触发验证,站点完成后会回到正常页面
      url: "https://www.baozimh.com/",
      /**
       * 判断验证是否完成。应用只有在这里返回 true 之后才会保存网页里的 Cookie,
       * 所以这个函数一直返回 false 的话,验证再通过也不会生效。
       * 日志会记录每次调用收到的 url 和 title,便于排查。
       */
      checkStatus: (url, title) => {
        try {
            log("info", "baozimh_www v" + this.version + " webview", `url=${url} title=${title}`);
        } catch (e) {}
        if (!url || !/^https?:\/\/(?:[a-z0-9-]+\.)?baozimh\.com(?:[:/]|$)/i.test(url)) {
          return false;
        }
        const t = (title || "").trim().toLowerCase();
        // 页面标题已显示验证通过
        if (t.includes("验证通过") || t.includes("verified")) {
          return true;
        }
        // 仍停留在验证路径中
        if (/\/__gatekeeper_challenge(?:\/|$)|\/cdn-cgi\//i.test(url)) {
          return false;
        }
        if (
          !t ||
          t === "www.baozimh.com" ||
          t === "cn.baozimh.com" ||
          t === "tw.baozimh.com" ||
          t.includes("just a moment") ||
          t.includes("attention required") ||
          t.includes("checking your browser") ||
          t.includes("security check") ||
          t.includes("human verification") ||
          t.includes("cloudflare") ||
          t.includes("gatekeeper") ||
          t.includes("forbidden") ||
          t.includes("403") ||
          t.includes("请稍候") ||
          t.includes("正在验证")
        ) {
          return false;
        }
        // 仅当页面标题明确显示包子站点正文或验证通过时才关闭 WebView，避免 403 JSON 或空白过渡页误触发。
        return (
          t.includes("包子") ||
          t.includes("baozi") ||
          t.includes("漫画") ||
          t.includes("漫畫")
        );
      },
      onLoginSuccess: () => this.logWebviewCookieState(),
    },

    // 注销只让 VeneraNext 重置账号显示状态，不清除站点 Cookie。
    // 下次点登录时会复用已通过验证的 WebView 会话，避免重复做验证。
    logout: () => {},
    registerWebsite: "https://www.baozimh.com/user/signup",
  };

  // ---------------------------------------------------------------------------
  // 解析工具
  // ---------------------------------------------------------------------------
  /**
   * 规范化图片地址:处理 srcset、协议相对地址、站内相对地址,过滤占位图
   */
  normalizeImg(u) {
    if (!u) return "";
    u = String(u).trim().replace(/&amp;/g, "&");
    if (!u || /^(?:data:|about:|javascript:)/i.test(u)) return "";
    if (/placeholder|loading|lazy|blank|default/i.test(u) && !/\/cover\//i.test(u)) return "";
    if (u.startsWith("//")) return "https:" + u;
    if (u.startsWith("/")) return this.baseUrl + u;
    return u;
  }

  /** 汇总节点的封面候选：优先真实懒加载字段，再按目标尺寸选择 srcset。 */
  coverCandidatesFromNode(node) {
    if (!node) return [];
    const attrs = node.attributes || {};
    const candidates = [];
    const add = (value, score, width = 0) => {
      const url = this.normalizeImg(value);
      if (url) candidates.push({ url: url, score: score, width: width });
    };
    const fields = [
      ["data-original", 110], ["data-original-src", 105], ["data-src", 100],
      ["data-lazy-src", 95], ["data-image", 90], ["data-cover", 85], ["src", 55]
    ];
    for (const [key, score] of fields) add(attrs[key], score);

    for (const key of ["data-srcset", "srcset"]) {
      const srcset = String(attrs[key] || "").replace(/&amp;/g, "&");
      for (const item of srcset.split(",")) {
        const match = item.trim().match(/^(\S+)(?:\s+(\d+(?:\.\d+)?)(w|x))?$/i);
        if (!match) continue;
        const descriptor = Number(match[2] || 0);
        const width = match[3] && match[3].toLowerCase() === "x" ? descriptor * 285 : descriptor;
        const score = 75 - Math.min(40, Math.abs((width || 285) - 285) / 30);
        add(match[1], score, width);
      }
    }

    const style = String(attrs.style || "");
    const bg = style.match(/url\(["']?(.*?)["']?\)/i);
    if (bg) add(bg[1], 35);
    return candidates;
  }

  coverFromNode(node) {
    const candidates = this.coverCandidatesFromNode(node);
    candidates.sort((a, b) => b.score - a.score || a.url.length - b.url.length);
    return candidates.length ? candidates[0].url : "";
  }

  coverUrl(value, id) {
    const raw = String(value || "").trim();
    if (raw) {
      if (/^https?:\/\//i.test(raw) || raw.startsWith("//")) return this.normalizeImg(raw);
      const path = raw.replace(/^\/+/, "");
      const coverPath = /^(?:[a-z0-9-]+\/)*cover\//i.test(path) ? path : "cover/" + path;
      const separator = coverPath.includes("?") ? "&" : "?";
      const resize = /[?&](?:w|h|q)=/i.test(coverPath) ? "" : separator + "w=285&h=375&q=80";
      return "https://static-tw.baozimh.com/" + coverPath + resize;
    }
    return this.coverFromId(id);
  }

  /** 汇总卡片中的所有候选并排序；没有有效图片时才按漫画 ID 推导。 */
  coverOf(e, id) {
    const candidates = [];
    for (const node of e.querySelectorAll("amp-img, img, [style]")) {
      candidates.push(...this.coverCandidatesFromNode(node));
    }
    const bestByUrl = {};
    for (const item of candidates) {
      if (!bestByUrl[item.url] || item.score > bestByUrl[item.url].score) bestByUrl[item.url] = item;
    }
    const ranked = Object.keys(bestByUrl).map((url) => bestByUrl[url]);
    ranked.sort((a, b) =>
      b.score - a.score ||
      Math.abs((a.width || 285) - 285) - Math.abs((b.width || 285) - 285)
    );
    if (ranked.length) return ranked[0].url;
    return this.coverFromId(id);
  }
  coverFromId(id) {
    if (!id) return "";
    const base = String(id).replace(/_[a-z0-9]{6}$/i, "");
    return `https://static-tw.baozimh.com/cover/${base}.jpg?w=285&h=375&q=80`;
  }

  parseComic(e) {
    let url = e.querySelector("a")?.attributes?.["href"] || "";
    let id = url.split("/").pop();
    let title = e.querySelector("h3")?.text.trim() || "";
    let cover = this.coverOf(e, id);
    let tags = e.querySelectorAll("div.tabs > span").map((x) => x.text.trim());
    let description = e.querySelector("small")?.text.trim() || "";
    return new Comic({
      id: id,
      title: title,
      cover: cover,
      tags: tags,
      description: description,
    });
  }

  parseJsonComic(e) {
    return new Comic({
      id: e.comic_id,
      title: e.name,
      subtitle: e.author,
      cover: this.coverUrl(e.topic_img, e.comic_id),
      tags: e.type_names || [],
    });
  }

  async loadExploreFallbackFromApi() {
    const fetchPart = async (title, param, region) => {
      const url =
        `${this.baseUrl}/api/bzmhq/amp_comic_list?type=all` +
        `&region=${region}&state=all&filter=%2a&page=1&limit=18` +
        `&language=${this.lang}&__amp_source_origin=${encodeURIComponent(this.baseUrl)}`;
      const res = await this.request(url);
      let json;
      try {
        json = JSON.parse(res.body);
      } catch (_) {
        return null;
      }
      const comics = (json.items || []).map((e) => this.parseJsonComic(e));
      if (comics.length === 0) return null;
      return {
        title,
        comics,
        viewMore: {
          page: "category",
          attributes: { category: title, param },
        },
      };
    };
    const parts = [];
    for (const [title, param, region] of [
      ["热门漫画", "__home_hot", "all"],
      ["推荐国漫", "__home_cn", "cn"],
    ]) {
      try {
        const part = await fetchPart(title, param, region);
        if (part) parts.push(part);
      } catch (e) {
        try { log("warning", "baozimh_www explore api fallback", `${title} 失败: ${String(e)}`); } catch (_) {}
      }
    }
    return parts;
  }

  // ---------------------------------------------------------------------------
  // 探索页
  // ---------------------------------------------------------------------------
  explore = [
    {
      title: "包子漫画",
      type: "multiPartPage",
      load: async () => {
        const res = await this.request(this.baseUrl);
        const result = this.withDoc(res.body, (document) => {
          const out = [];
          try {
            const first = document.querySelector("div.comics-card");
            log(
              "info",
              "baozimh_www v" + this.version,
              "first card html=" + (first ? first.innerHTML : "none").replace(/\s+/g, " ").slice(0, 500)
            );
          } catch (e) {}
          for (const part of document.querySelectorAll(
            "div.index-recommend-items"
          )) {
            const title = part.querySelector("div.catalog-title")?.text.trim();
            const comics = part
              .querySelectorAll("div.comics-card")
              .map((e) => this.parseComic(e));
            if (title && comics.length > 0) {
              const normalizedTitle = title.replace(/\s+/g, "");
              let viewMore = null;
              if (normalizedTitle.includes("热门漫画") || normalizedTitle.includes("熱門漫畫")) {
                viewMore = {
                  page: "category",
                  attributes: { category: "热门漫画", param: "__home_hot" },
                };
              } else if (normalizedTitle.includes("推荐国漫") || normalizedTitle.includes("推薦國漫")) {
                viewMore = {
                  page: "category",
                  attributes: { category: "推荐国漫", param: "__home_cn" },
                };
              }
              out.push({ title: title, comics: comics, ...(viewMore ? { viewMore } : {}) });
            }
          }
          if (out.length === 0) {
            const looseCards = document
              .querySelectorAll("div.comics-card")
              .map((e) => this.parseComic(e))
              .filter((c) => c && c.id && c.title);
            if (looseCards.length > 0) {
              out.push({ title: "推荐漫画", comics: looseCards });
            }
          }
          return out;
        });
        if (result.length > 0) return result;
        const apiParts = await this.loadExploreFallbackFromApi();
        if (apiParts.length > 0) return apiParts;
        const titleMatch = String(res.body || "").match(/<title[^>]*>([\s\S]*?)<\/title>/i);
        const pageTitle = titleMatch ? titleMatch[1].replace(/\s+/g, " ").trim() : "无";
        try {
          log(
            "error",
            "baozimh_www v" + this.version,
            `explore 解析为空 url=${this.baseUrl} len=${(res.body || "").length} title=${pageTitle} head=${String(res.body || "").replace(/\s+/g, " ").slice(0, 300)}`
          );
        } catch (_) {}
        throw `探索页未解析到漫画列表 (页面标题: ${pageTitle}, 长度 ${(res.body || "").length})；请点“网站验证”重新完成验证，或到设置查看日志。`;
      },
    },
  ];

  // ---------------------------------------------------------------------------
  // 分类
  // ---------------------------------------------------------------------------
  category = {
    title: "包子漫画",
    parts: [
      {
        name: "类型",
        type: "fixed",
        categories: [
          ["全部", "all"],
          ["恋爱", "lianai"],
          ["纯爱", "chunai"],
          ["古风", "gufeng"],
          ["异能", "yineng"],
          ["悬疑", "xuanyi"],
          ["剧情", "juqing"],
          ["科幻", "kehuan"],
          ["奇幻", "qihuan"],
          ["玄幻", "xuanhuan"],
          ["穿越", "chuanyue"],
          ["冒险", "mouxian"],
          ["推理", "tuili"],
          ["武侠", "wuxia"],
          ["格斗", "gedou"],
          ["战争", "zhanzheng"],
          ["热血", "rexie"],
          ["搞笑", "gaoxiao"],
          ["大女主", "danuzhu"],
          ["都市", "dushi"],
          ["总裁", "zongcai"],
          ["后宫", "hougong"],
          ["日常", "richang"],
          ["韩漫", "hanman"],
          ["少年", "shaonian"],
          ["其它", "qita"],
        ].map(([label, param]) => ({
          label: label,
          target: {
            page: "category",
            attributes: { category: label, param: param },
          },
        })),
      },
    ],
    enableRankingPage: false,
  };

  categoryComics = {
    load: async (category, param, options, page) => {
      const isHomeHot = param === "__home_hot";
      const isHomeCn = param === "__home_cn";
      const apiType = isHomeHot || isHomeCn ? "all" : param;
      const region = isHomeCn ? "cn" : (options[0] || "all");
      const state = options[1] || "all";
      const url =
        `${this.baseUrl}/api/bzmhq/amp_comic_list?type=${apiType}` +
        `&region=${region}&state=${state}&filter=%2a&page=${page}&limit=36` +
        `&language=${this.lang}&__amp_source_origin=${encodeURIComponent(this.baseUrl)}`;
      const res = await this.request(url);
      let json;
      try {
        json = JSON.parse(res.body);
      } catch (e) {
        throw "返回内容不是有效的 JSON,可能需要重新验证";
      }
      return {
        comics: (json.items || []).map((e) => this.parseJsonComic(e)),
        maxPage: json.next ? null : page,
      };
    },
    optionList: [
      {
        options: ["all-全部", "cn-国漫", "jp-日本", "kr-韩国", "en-欧美"],
      },
      {
        options: ["all-全部", "serial-连载中", "pub-已完结"],
      },
    ],
  };

  // ---------------------------------------------------------------------------
  // 搜索
  // ---------------------------------------------------------------------------
  search = {
    load: async (keyword, options, page) => {
      const res = await this.request(
        `${this.baseUrl}/search?q=${encodeURIComponent(keyword)}`
      );
      const comics = this.withDoc(res.body, (document) =>
        document
          .querySelectorAll("div.comics-card")
          .map((e) => this.parseComic(e))
      );
      return { comics: comics, maxPage: 1 };
    },
    optionList: [],
  };

  // ---------------------------------------------------------------------------
  // 收藏 (站点书架,需要先在网页登录里登录站点账号)
  // ---------------------------------------------------------------------------
  favorites = {
    multiFolder: false,
    addOrDelFavorite: async (comicId, folderId, isAdding) => {
      const url = isAdding
        ? `${this.baseUrl}/user/operation_v2?op=set_bookmark&comic_id=${comicId}&chapter_slot=0`
        : `${this.baseUrl}/user/operation_v2?op=del_bookmark&comic_id=${comicId}`;
      const res = await Network.post(url, this.siteHeaders(url));
      if (res.status === 401) {
        throw "Login expired";
      }
      if (this.isChallenge(res)) {
        throw this.challengeMessage;
      }
      if (!res.status || res.status >= 400) {
        throw this.statusMessage(res.status);
      }
      return "ok";
    },
    loadComics: async (page, folder) => {
      const res = await this.request(`${this.baseUrl}/user/my_bookshelf`);
      const comics = this.withDoc(res.body, (document) =>
        document.querySelectorAll("div.bookshelf-items").map((e) => {
          const a = e.querySelector("h4 > a");
          const id = (a?.attributes?.["href"] || "").split("/").pop();
          const ul = e.querySelector("div.info > ul");
          const author =
            ul?.children?.[1]?.text.split("：")[1]?.trim() || "";
          const description =
            ul?.children?.[4]?.children?.[0]?.text.trim() || "";
          return new Comic({
            id: id,
            title: a?.text.trim() || "",
            subtitle: author,
            description: description,
            cover: this.coverOf(e, id),
          });
        })
      );
      if (comics.length === 0 && /user\/signin|name="password"/i.test(res.body)) {
        throw "Login expired";
      }
      return { comics: comics, maxPage: 1 };
    },
  };

  // ---------------------------------------------------------------------------
  // 漫画详情与章节
  // ---------------------------------------------------------------------------
  comic = {
    // 正文图片与封面缩略图由应用单独下载，不会继承页面请求头；在此按目标主机配置。
    onImageLoad: (url) => this.imageLoadConfig(url),
    onThumbnailLoad: (url) => this.thumbnailLoadConfig(url),

    loadInfo: async (id) => {
      const res = await this.request(`${this.baseUrl}/comic/${id}`);
      const html = res.body;

      const decode = (t) =>
        (t || "")
          .replace(/&amp;/g, "&")
          .replace(/&quot;/g, '"')
          .replace(/&#39;|&#x27;/g, "'")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .trim();
      // 读取 <meta property|name="xxx" content="..."> (作为选择器失效时的后备)
      const meta = (name) => {
        const tag = html.match(
          new RegExp(`<meta[^>]*(?:property|name)=["']${name}["'][^>]*>`, "i")
        );
        const c = tag && tag[0].match(/content=["']([^"']*)["']/i);
        return c ? decode(c[1]) : "";
      };
      const pageTitle = decode(
        (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]
      );
      // 从链接中取章节序号: chapter_slot=12 或 /comic/chapter/xxx/0_12.html
      const slotOf = (href) => {
        const m =
          (href || "").match(/chapter_slot=(\d+)/) ||
          (href || "").match(/\/\d+_(\d+)\.html/);
        return m ? parseInt(m[1], 10) : null;
      };

      return this.withDoc(html, (document) => {
        const title =
          document.querySelector("h1.comics-detail__title")?.text.trim() ||
          document.querySelector("h1")?.text.trim() ||
          meta("og:title") ||
          pageTitle.split(/[-_|–—]/)[0].trim();

        const detailCoverNode = document.querySelector("div.l-content > div > div > amp-img") ||
          document.querySelector("div.l-content amp-img, div.l-content img");
        const cover =
          this.coverFromNode(detailCoverNode) ||
          this.normalizeImg(meta("og:image")) ||
          this.coverFromId(id);

        const author =
          document.querySelector("h2.comics-detail__author")?.text.trim() ||
          meta("og:novel:author") ||
          "";

        const tags = document
          .querySelectorAll("div.tag-list > span")
          .map((e) => e.text.trim())
          .filter((e) => e !== "");

        const description =
          document.querySelector("p.comics-detail__desc")?.text.trim() ||
          meta("og:description") ||
          meta("description") ||
          "";

        // 章节
        let list = document
          .querySelectorAll("div.comics-chapters > a")
          .map((a) => ({
            href: a.attributes?.["href"] || "",
            title: (a.querySelector("div > span")?.text || a.text || "").trim(),
          }));
        if (list.length === 0) {
          // 后备:页面里所有看起来像章节的链接
          list = document
            .querySelectorAll("a")
            .map((a) => ({
              href: a.attributes?.["href"] || "",
              title: (a.text || "").trim(),
            }))
            .filter((x) => /chapter_slot=|\/comic\/chapter\//.test(x.href));
        }
        const withSlot = list.map((x) => ({
          href: x.href,
          title: x.title,
          slot: slotOf(x.href),
        }));

        const chapters = {};
        if (withSlot.length > 0 && withSlot.every((x) => x.slot !== null)) {
          // 链接里有序号:去重后按序号升序(旧 -> 新),不依赖页面显示顺序
          const seen = new Set();
          withSlot
            .filter((x) => (seen.has(x.slot) ? false : (seen.add(x.slot), true)))
            .sort((x, y) => x.slot - y.slot)
            .forEach((x) => {
              chapters[`ep_${x.slot}`] = x.title || `第 ${x.slot} 话`;
            });
        } else {
          // 没有可解析的序号:按页面顺序编号
          withSlot.forEach((x, i) => {
            chapters[`ep_${i}`] = x.title || `第 ${i + 1} 话`;
          });
        }
        const chapterCount = Object.keys(chapters).length;

        // 解析结果完全为空时,明确报错并写日志,而不是显示一个空白详情页
        if (!title && chapterCount === 0) {
          const head = html.replace(/\s+/g, " ").slice(0, 400);
          try {
            log(
              "error",
              "baozimh_www",
              `loadInfo 解析为空 id=${id} len=${html.length} title=${pageTitle} head=${head}`
            );
          } catch (e) {}
          throw `无法解析漫画页面 (页面标题: ${pageTitle || "无"},长度 ${html.length})。可能需要重新验证,或站点页面结构已变化`;
        }
        if (chapterCount === 0) {
          try {
            log("warning", "baozimh_www", `loadInfo 未找到章节 id=${id}`);
          } catch (e) {}
        }

        // 更新时间
        let updateTime = document
          .querySelector("div.supporting-text > div > span > em")
          ?.text.trim()
          .replace("(", "")
          .replace(")", "");
        let updateDate = undefined;
        if (updateTime && /\d/.test(updateTime)) {
          updateDate = updateTime
            .replace(/年/g, "-")
            .replace(/月/g, "-")
            .replace(/日/g, "");
        }

        // 推荐
        const recommend = [];
        for (const c of document.querySelectorAll("div.recommend--item")) {
          if (c.querySelectorAll("div.tag-comic").length > 0) {
            const url = c.querySelector("a")?.attributes?.["href"] || "";
            recommend.push(
              new Comic({
                id: url.split("/").pop(),
                title: c.querySelector("span")?.text.trim() || "",
                cover: this.coverOf(c, url.split("/").pop()),
              })
            );
          }
        }

        if (chapterCount > 0 || title) {
          this.saveComicMetaForChapters(id, title, author, chapters);
        }

        return new ComicDetails({
          title: title,
          cover: cover,
          description: description,
          tags: {
            作者: author ? [author] : [],
            标签: tags,
          },
          chapters: chapterCount > 0 ? chapters : null,
          recommend: recommend,
          updateTime: updateDate,
          // 供 loadComments 读取作品标题匹配 Bangumi 同名公开短评（不在详情加载时联网）。
          subId: JSON.stringify({ title: title, author: author }),
        });
      });
    },

    loadComments: async (comicId, subId, page, replyTo) => {
      if (replyTo) return { comments: [], maxPage: 1 };
      const enabled = this.loadSetting("bangumi_comments");
      if (enabled === false || enabled === "false") {
        return { comments: [], maxPage: 1 };
      }
      const pageNum = Math.max(1, Number(page) || 1);
      const limit = 20;
      const offset = (pageNum - 1) * limit;
      let meta = {};
      try {
        if (typeof subId === "string" && subId.trim().startsWith("{")) {
          meta = JSON.parse(subId);
        }
      } catch (_) {}
      const rawTitle = String(meta.title || "").trim();
      const subject = await this.resolveBangumiSubject(comicId, rawTitle);
      if (!subject) {
        if (pageNum > 1) return { comments: [], maxPage: 1 };
        const text = rawTitle
          ? `未在 Bangumi 匹配到可靠的同名漫画「${rawTitle}」，暂不展示跨站短评。`
          : "请重新打开漫画详情页后再查看 Bangumi 跨站短评。";
        return { comments: [this.makeComment("Bangumi 跨站短评（只读）", text)], maxPage: 1 };
      }
      const headers = { "User-Agent": "yanyi05/venera-sources (baozi-source)" };
      const res = await Network.get(
        `https://next.bgm.tv/p1/subjects/${subject.id}/comments?limit=${limit}&offset=${offset}`,
        headers
      );
      if (Number(res.status) !== 200) {
        throw `Bangumi 短评请求失败 (HTTP ${res.status})`;
      }
      let json;
      try {
        json = JSON.parse(res.body);
      } catch (_) {
        throw "Bangumi 返回的数据不是有效的 JSON";
      }
      const total = Math.max(0, Number(json.total) || 0);
      const maxPage = Math.max(1, Math.ceil(total / limit));
      const comments = [];
      if (pageNum === 1) {
        const displayName = subject.name_cn || subject.name || rawTitle;
        const scorePart = subject.score ? ` · 评分 ${subject.score}` : "";
        const countPart = subject.total ? `（${subject.total} 人评分）` : "";
        const summary = `来自 Bangumi「${displayName}」${scorePart}${countPart} · 共 ${total} 条公开短评（只读，不支持站内发评）`;
        comments.push(this.makeComment(
          "Bangumi 跨站短评（只读）",
          summary,
          { link: `https://bgm.tv/subject/${subject.id}` }
        ));
      }
      for (const item of Array.isArray(json.data) ? json.data : []) {
        const body = String(item && item.comment || "").trim();
        if (!body) continue;
        const user = (item && item.user) || {};
        const name = String(user.nickname || user.username || "Bangumi 用户");
        const avatarRaw = user.avatar && (user.avatar.medium || user.avatar.small || user.avatar.large);
        const avatar = typeof avatarRaw === "string" && /^https?:\/\//i.test(avatarRaw) ? avatarRaw : null;
        const ts = Number(item.updatedAt);
        const dateStr = Number.isFinite(ts) && ts > 0
          ? new Date(ts * 1000).toISOString().slice(0, 10)
          : "";
        const rate = Number(item.rate);
        const time = [dateStr, rate > 0 ? `评分 ${rate}/10` : ""].filter(Boolean).join(" · ") || null;
        comments.push(this.makeComment(name, body, {
          id: item.id != null ? String(item.id) : null,
          avatar: avatar,
          time: time,
        }));
      }
      return { comments: comments, maxPage: maxPage };
    },

    loadChapterComments: async (comicId, epId, page, replyTo) => {
      const enabled = this.loadSetting("chapter_comments");
      if (enabled === false || enabled === "false") {
        return { comments: [], maxPage: 1 };
      }
      const pageNum = Math.max(1, Number(page) || 1);
      if (replyTo) {
        const parts = String(replyTo).split("//");
        const targetId = parts[0];
        const sourcePage = Math.max(1, parseInt(parts[1], 10) || 1);
        const cid = parts[2];
        if (!targetId || !cid) return { comments: [], maxPage: 1 };
        const rawList = await this.fetchManhuarenChapterComments(cid, sourcePage);
        const target = rawList.find((item) => item && String(item.Id) === targetId);
        const replies = target && Array.isArray(target.ToPostShowDataItems)
          ? target.ToPostShowDataItems
          : [];
        return {
          comments: replies.map((item) => this.formatManhuarenComment(item, cid, sourcePage, false)).filter(Boolean),
          maxPage: 1,
        };
      }

      const meta = this.loadData(`mhr_meta_${comicId}`);
      const rawTitle = meta && typeof meta === "object" ? String(meta.title || "").trim() : "";
      const epTitle = meta && meta.eps && meta.eps[epId] ? String(meta.eps[epId]).trim() : "";
      if (!rawTitle || !epTitle) {
        if (pageNum > 1) return { comments: [], maxPage: 1 };
        return {
          comments: [this.makeComment("漫画人每话短评（只读）", "请先重新打开一次漫画详情页，以便按标题和话数匹配每话评论。")],
          maxPage: 1,
        };
      }

      const matchedComic = await this.resolveManhuarenComic(comicId, rawTitle);
      if (!matchedComic) {
        if (pageNum > 1) return { comments: [], maxPage: 1 };
        return {
          comments: [this.makeComment("漫画人每话短评（只读）", `未在漫画人匹配到可靠的同名漫画「${rawTitle}」，暂不展示每话评论。`)],
          maxPage: 1,
        };
      }

      const chapters = await this.fetchManhuarenChapters(matchedComic.slug);
      const matchedChapter = this.matchManhuarenChapter(epTitle, chapters);
      if (!matchedChapter) {
        if (pageNum > 1) return { comments: [], maxPage: 1 };
        return {
          comments: [this.makeComment(
            "漫画人每话短评（只读）",
            `已在漫画人找到「${matchedComic.title}」，但未匹配到「${epTitle}」对应章节。`,
            { link: `https://www.manhuaren.com${matchedComic.slug}` }
          )],
          maxPage: 1,
        };
      }

      const rawList = await this.fetchManhuarenChapterComments(matchedChapter.cid, pageNum);
      const comments = [];
      if (pageNum === 1) {
        comments.push(this.makeComment(
          "漫画人每话短评（只读）",
          `来自漫画人「${matchedComic.title} · ${matchedChapter.title}」的章节评论（只读，不支持站内发评）`,
          { link: `https://www.manhuaren.com/showcomment/?cid=${matchedChapter.cid}` }
        ));
      }
      for (const item of rawList) {
        const formatted = this.formatManhuarenComment(item, matchedChapter.cid, pageNum, true);
        if (formatted) comments.push(formatted);
      }
      if (pageNum === 1 && rawList.length === 0) {
        comments.push(this.makeComment("漫画人每话短评（只读）", "本话在漫画人暂时还没有评论。"));
      }
      // 漫画人接口服务端按每页最多 10 条返回，少于 10 条即可结束翻页。
      return { comments: comments, maxPage: rawList.length < 10 ? pageNum : null };
    },

    loadEp: async (comicId, epId) => {
      // epId 形如 ep_3,站点章节序号为 3
      const slot = String(epId ?? "ep_0").replace(/^ep_/, "");
      const cdn = this.loadSetting("cdn_domains") ?? "";
      const quality = this.loadSetting("image_quality") ?? "/w640";

      // 图片地址改写:保留带签名的参数地址；无自定义 CDN 时避开易跳转失败的 s1/s2 节点。
      const rewrite = (imgUrl) => {
        if (/[?#]/.test(imgUrl)) return imgUrl;
        const match = imgUrl.match(
          /^(https?:\/\/)?([^/\s:]+)(:\d+)?(\/[a-z]comic\/.*)/
        );
        if (!match) return imgUrl;
        const rotatingCdn = /^s[12]\.(?:baozicdn\.com|bzcdn\.net)$/i.test(match[2]);
        const defaultDomain = rotatingCdn && match[4].startsWith("/scomic/")
          ? "as.baozimh.com"
          : match[2];
        const domain = cdn === "" ? defaultDomain : cdn;
        return `${match[1] || "https://"}${domain}${quality}${match[4]}`;
      };

      // 1) App 版页面 (一般无需验证,优先使用)
      let images = [];
      try {
        const res = await this.request(
          `https://appcn.baozimh.com/baozimhapp/comic/chapter/${comicId}/0_${slot}.html`
        );
        images = this.withDoc(res.body, (doc) => {
          const list = [];
          for (const node of doc.querySelectorAll(
            ".comic-contain > .chapter-img"
          )) {
            const src =
              node.querySelector(".comic-contain__item")?.attributes?.[
                "data-src"
              ];
            if (src) list.push(rewrite(src));
          }
          return list;
        });
      } catch (e) {
        // App 页失败时,回退到 Web 页;若是验证问题,Web 页同样会给出提示
        console.log("app chapter page failed: " + e);
      }

      // 2) 回退:Web 版阅读页
      if (images.length === 0) {
        const res = await this.request(
          `${this.baseUrl}/comic/chapter/${comicId}/0_${slot}.html`
        );
        images = this.withDoc(res.body, (doc) => {
          const list = [];
          for (const node of doc.querySelectorAll(
            ".comic-contain amp-img, .comic-contain img"
          )) {
            const src =
              node.attributes?.["src"] || node.attributes?.["data-src"];
            if (src) list.push(rewrite(src));
          }
          return list;
        });
      }

      if (images.length === 0) {
        throw "未获取到图片,章节可能不存在或需要重新验证";
      }
      return { images: images };
    },

    // 点击标签 -> 搜索
    onClickTag: (namespace, tag) => {
      return { page: "search", attributes: { text: tag, options: [] } };
    },

    // 链接识别
    link: {
      domains: [
        "baozimh.com",
        "www.baozimh.com",
        "cn.baozimh.com",
        "tw.baozimh.com",
      ],
      linkToId: (url) => {
        const m = url.match(/\/comic\/([^/?#]+)/);
        return m ? m[1] : null;
      },
    },
  };

  supportsStructuredComments() {
    try {
      const m = String((typeof APP !== "undefined" && APP.version) || "").match(/^(\d+)\.(\d+)/);
      return m ? (Number(m[1]) > 1 || (Number(m[1]) === 1 && Number(m[2]) >= 20)) : false;
    } catch (_) {
      return false;
    }
  }

  escapeCommentHtml(text) {
    return String(text || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  makeComment(userName, text, opts = {}) {
    const cleanText = String(text || "");
    const content = this.supportsStructuredComments()
      ? [opts.link ? { type: "text", text: cleanText, link: opts.link } : { type: "text", text: cleanText }]
      : (opts.link ? `${this.escapeCommentHtml(cleanText)} ${opts.link}` : this.escapeCommentHtml(cleanText));
    return new Comment({
      id: opts.id ?? null,
      userName: userName,
      avatar: opts.avatar ?? null,
      time: opts.time ?? null,
      replyCount: opts.replyCount ?? null,
      content: content,
    });
  }

  saveComicMetaForChapters(comicId, title, author, chapters) {
    try {
      const key = `mhr_meta_${comicId}`;
      this.saveData(key, { title: title || "", author: author || "", eps: chapters || {} });
      const idxRaw = this.loadData("mhr_meta_keys");
      const keys = Array.isArray(idxRaw) ? idxRaw.filter((k) => k && k !== comicId) : [];
      keys.push(comicId);
      while (keys.length > 40) {
        const old = keys.shift();
        if (typeof this.deleteData === "function") {
          this.deleteData(`mhr_meta_${old}`);
        }
      }
      this.saveData("mhr_meta_keys", keys);
    } catch (_) {}
  }

  manhuarenHeaders(referer) {
    return {
      "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
      Referer: referer || "https://www.manhuaren.com/",
      "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
    };
  }

  async resolveManhuarenComic(comicId, rawTitle) {
    const cacheKey = `mhr_map_${comicId}`;
    const cached = this.loadData(cacheKey);
    const now = Date.now();
    if (cached && typeof cached === "object" && cached.query === rawTitle) {
      if (cached.slug) return cached;
      if (now - Number(cached.checkedAt || 0) < 7 * 24 * 60 * 60 * 1000) return null;
    }
    const candidates = [];
    const pushCandidate = (value) => {
      const cleaned = String(value || "").replace(/[\(（\[【].*?[\)）\]】]/g, "").trim();
      if (cleaned && !candidates.includes(cleaned)) candidates.push(cleaned);
    };
    let bgmAsciiSlug = "";
    // 复用 Bangumi 映射获取官方简体译名与原名，解决包子繁体标题（如「咒術迴戰」「鬼滅之刃」「海賊王」）的跨站匹配。
    try {
      const bgm = await this.resolveBangumiSubject(comicId, rawTitle);
      if (bgm) {
        pushCandidate(bgm.name_cn);
        pushCandidate(bgm.name);
        const ascii = String(bgm.name || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
        if (ascii.length >= 5 && !/[\u4e00-\u9fff]/.test(String(bgm.name || ""))) {
          bgmAsciiSlug = ascii;
        }
      }
    } catch (_) {}
    pushCandidate(rawTitle);
    const targetNorms = new Set(candidates.map((c) => this.normalizeTitleForMatch(c)).filter(Boolean));
    const slugRe = bgmAsciiSlug ? new RegExp(`-${bgmAsciiSlug}/?$`, "i") : null;

    let anyHttp200 = false;
    let lastError = null;
    for (const q of candidates) {
      const url = `https://www.manhuaren.com/search?title=${encodeURIComponent(q)}&language=1&page=1`;
      let res;
      try {
        res = await Network.get(url, this.manhuarenHeaders("https://www.manhuaren.com/"));
      } catch (e) {
        lastError = e;
        continue;
      }
      if (Number(res.status) !== 200 || !res.body) continue;
      anyHttp200 = true;
      const hit = this.withDoc(res.body, (doc) => {
        const items = doc.querySelectorAll('div.book-list-info > a[href^="/manhua-"]').map((a) => ({
          slug: String(a.attributes?.["href"] || "").trim(),
          title: String(a.querySelector("p.book-list-info-title")?.text || "").trim(),
        })).filter((x) => x.slug && x.title);
        for (const item of items) {
          if (targetNorms.has(this.normalizeTitleForMatch(item.title))) return item;
        }
        if (slugRe) {
          for (const item of items) {
            if (slugRe.test(item.slug)) return item;
          }
        }
        return null;
      });
      if (hit) {
        const record = { slug: hit.slug, title: hit.title, query: rawTitle, checkedAt: now };
        this.saveData(cacheKey, record);
        return record;
      }
    }
    if (!anyHttp200 && lastError) {
      throw `漫画人搜索连接失败: ${String(lastError)}`;
    }
    if (anyHttp200) {
      this.saveData(cacheKey, { slug: null, query: rawTitle, checkedAt: now });
    }
    return null;
  }

  async fetchManhuarenChapters(slug) {
    if (!this._mhrChapterCache) this._mhrChapterCache = new Map();
    const cached = this._mhrChapterCache.get(slug);
    if (cached && Date.now() - cached.at < 30 * 60 * 1000) return cached.list;
    const url = `https://www.manhuaren.com${slug}`;
    const res = await Network.get(url, this.manhuarenHeaders("https://www.manhuaren.com/"));
    if (Number(res.status) !== 200) {
      throw `漫画人章节页请求失败 (HTTP ${res.status})`;
    }
    const list = this.withDoc(res.body, (doc) => {
      const seen = new Set();
      const out = [];
      for (const a of doc.querySelectorAll("a.chapteritem")) {
        const href = String(a.attributes?.["href"] || "");
        const m = href.match(/\/m(\d+)\/?$/);
        if (!m || seen.has(m[1])) continue;
        const title = String(a.text || a.attributes?.["title"] || "").trim();
        if (!title) continue;
        seen.add(m[1]);
        out.push({ cid: m[1], title: title });
      }
      return out;
    });
    if (this._mhrChapterCache.size >= 8) {
      const oldest = this._mhrChapterCache.keys().next().value;
      this._mhrChapterCache.delete(oldest);
    }
    this._mhrChapterCache.set(slug, { at: Date.now(), list: list });
    return list;
  }

  normalizeChapterForMatch(text) {
    return String(text || "")
      .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
      .toLowerCase()
      .replace(/外傳/g, "外传")
      .replace(/附錄/g, "附录")
      .replace(/單行本/g, "单行本")
      .replace(/特別篇/g, "特别篇")
      .replace(/預告/g, "预告")
      .replace(/後記/g, "后记")
      .replace(/最終/g, "最终")
      .replace(/[話回章]/g, "话")
      .replace(/[\s\-_:：·・、，,。.!！?？~～"'`’‘”“()（）\[\]【】]+/g, "")
      .replace(/(^|[^\d.])0+(\d)/g, "$1$2")
      .trim();
  }

  extractChapterKey(text) {
    const raw = String(text || "")
      .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
      .trim();
    if (!raw) return null;
    if (/番外/.test(raw)) {
      const m = raw.match(/番外\s*0*(\d+(?:\.\d+)?)/);
      return m ? `extra:${Number(m[1])}` : null;
    }
    if (/外[传傳]|附[录錄]|单行本|單行本|特别篇|特別篇|[预預]告|后[记記]|卷|\bsp\b|extra|omake|bonus/i.test(raw)) {
      return null;
    }
    const m = raw.match(/^第?\s*0*(\d+(?:\.\d+)?)\s*[话話回章]?(?=$|[\s:：\-_（(【\[])/i);
    return m ? `main:${Number(m[1])}` : null;
  }

  matchManhuarenChapter(epTitle, chapters) {
    if (!epTitle || !Array.isArray(chapters) || chapters.length === 0) return null;
    const targetNorm = this.normalizeChapterForMatch(epTitle);
    if (targetNorm) {
      const exact = chapters.find((ch) => this.normalizeChapterForMatch(ch.title) === targetNorm);
      if (exact) return exact;
    }
    const targetKey = this.extractChapterKey(epTitle);
    if (targetKey) {
      const byNum = chapters.find((ch) => this.extractChapterKey(ch.title) === targetKey);
      if (byNum) return byNum;
    }
    return null;
  }

  async fetchManhuarenChapterComments(cid, pageNum) {
    const url = `https://www.manhuaren.com/showcomment/pagerdata.ashx?d=${Date.now()}&pageindex=${pageNum}&pagesize=20&cid=${cid}&t=9`;
    const res = await Network.get(url, {
      ...this.manhuarenHeaders(`https://www.manhuaren.com/showcomment/?cid=${cid}`),
      "X-Requested-With": "XMLHttpRequest",
      Accept: "application/json, text/javascript, */*; q=0.01",
    });
    if (Number(res.status) !== 200) {
      throw `漫画人每话短评请求失败 (HTTP ${res.status})`;
    }
    let json;
    try {
      json = JSON.parse(res.body);
    } catch (_) {
      throw "漫画人评论接口返回的不是有效 JSON";
    }
    return Array.isArray(json) ? json : [];
  }

  formatManhuarenComment(item, cid, pageNum, allowReplies) {
    if (!item || typeof item !== "object") return null;
    const body = String(item.PostContent || "").trim();
    if (!body) return null;
    const userName = String(item.Poster || "漫画人用户");
    const avatarRaw = item.HeadUrl;
    const avatar = typeof avatarRaw === "string" && /^https?:\/\//i.test(avatarRaw) ? avatarRaw : null;
    const likes = Number(item.PraiseCount || item.Support || 0);
    const time = [
      String(item.PostTime || "").trim(),
      likes > 0 ? `👍 ${likes}` : "",
    ].filter(Boolean).join(" · ") || null;
    const replies = allowReplies && Array.isArray(item.ToPostShowDataItems)
      ? item.ToPostShowDataItems
      : [];
    const id = allowReplies && item.Id != null ? `${item.Id}//${pageNum}//${cid}` : (item.Id != null ? String(item.Id) : null);
    return this.makeComment(userName, body, {
      id: id,
      avatar: avatar,
      time: time,
      replyCount: allowReplies ? replies.length : null,
    });
  }

  normalizeTitleForMatch(text) {
    return String(text || "")
      .toLowerCase()
      .replace(/[\(（\[【].*?[\)）\]】]/g, "")
      .replace(/[\s\-_:：·・、，,。.!！?？~～"'`’‘”“]+/g, "")
      .trim();
  }

  async resolveBangumiSubject(comicId, rawTitle) {
    const cacheKey = `bgm_map_${comicId}`;
    const cached = this.loadData(cacheKey);
    const now = Date.now();
    if (cached && typeof cached === "object" && cached.query === rawTitle) {
      if (cached.id) return cached;
      if (now - Number(cached.checkedAt || 0) < 7 * 24 * 60 * 60 * 1000) return null;
    }
    if (!rawTitle) return null;
    const stripped = rawTitle.replace(/[\(（\[【].*?[\)）\]】]/g, "").trim() || rawTitle;
    const queryNorm = this.normalizeTitleForMatch(rawTitle);
    const searchCandidates = async (filter) => {
      const res = await Network.post(
        "https://api.bgm.tv/v0/search/subjects",
        {
          "Content-Type": "application/json",
          "User-Agent": "yanyi05/venera-sources (baozi-source)",
        },
        JSON.stringify({ keyword: stripped, sort: "match", filter })
      );
      if (Number(res.status) !== 200) {
        throw `Bangumi 搜索失败 (HTTP ${res.status})`;
      }
      let json;
      try {
        json = JSON.parse(res.body);
      } catch (_) {
        throw "Bangumi 搜索返回的不是有效的 JSON";
      }
      return (Array.isArray(json.data) ? json.data : []).filter((item) => {
        if (!item || !item.id) return false;
        const tags = Array.isArray(item.meta_tags) ? item.meta_tags : [];
        // 国漫主条目常无 meta_tags，优先信任 platform === "漫画" 以排除小说条目。
        return item.platform === "漫画" || (item.platform !== "小说" && tags.includes("漫画"));
      });
    };
    const pickBest = (list) => {
      const exact = list.filter((item) => {
        const cn = this.normalizeTitleForMatch(item.name_cn);
        const jp = this.normalizeTitleForMatch(item.name);
        return (cn && cn === queryNorm) || (jp && jp === queryNorm);
      });
      if (exact.length > 0) {
        exact.sort((a, b) => Number((b.rating && b.rating.total) || 0) - Number((a.rating && a.rating.total) || 0));
        return exact[0];
      }
      if (list.length === 0 || !queryNorm) return null;
      // 兼容简繁字形差异（如「鬼滅之刃」→「鬼灭之刃」「咒術迴戰」→「咒术回战」「鏈鋸人」→「链锯人」）：
      // 仅在高热度漫画条目中按长度接近度与字面重合度筛选，避免误配冷门同关键词作品或外传。
      const overlap = (a, b) => {
        if (!a || !b) return 0;
        const setB = new Set(b);
        let hit = 0;
        for (const ch of new Set(a)) if (setB.has(ch)) hit++;
        return hit / Math.max(a.length, b.length);
      };
      const scored = list
        .map((item, idx) => {
          const cn = this.normalizeTitleForMatch(item.name_cn);
          const jp = this.normalizeTitleForMatch(item.name);
          const total = Number((item.rating && item.rating.total) || 0);
          const score = Math.max(overlap(queryNorm, cn), overlap(queryNorm, jp));
          const lenDiff = cn ? Math.abs(cn.length - queryNorm.length) : 99;
          return { item, idx, total, score, lenDiff };
        })
        .filter((x) => x.total >= 50 && (
          x.score >= 0.5 ||
          (x.idx === 0 && x.total >= 100 && x.lenDiff <= 1 && x.score >= 0.3) ||
          (x.total >= 300 && x.lenDiff === 0 && x.score >= 0.25)
        ));
      scored.sort((a, b) => (b.score >= 0.5) - (a.score >= 0.5) || a.lenDiff - b.lenDiff || b.total - a.total);
      return scored.length > 0 ? scored[0].item : null;
    };
    // 先带「漫画」标签避免小说占满前排；若未命中（如部分国漫主条目缺标签），再回退仅限书籍并按 platform 过滤。
    let picked = pickBest(await searchCandidates({ type: [1], meta_tags: ["漫画"] }));
    if (!picked) {
      picked = pickBest(await searchCandidates({ type: [1] }));
    }
    const record = picked
      ? {
          id: picked.id,
          name: picked.name || "",
          name_cn: picked.name_cn || "",
          score: picked.rating && Number(picked.rating.score) > 0 ? Number(picked.rating.score) : 0,
          total: picked.rating ? Number(picked.rating.total) || 0 : 0,
          query: rawTitle,
          checkedAt: now,
        }
      : { id: null, query: rawTitle, checkedAt: now };
    this.saveData(cacheKey, record);
    return picked ? record : null;
  }
}

/** Source-owned heuristic. Runs inside modifyImage without source-instance access. */
function baoziBannerCleanup(image) {
  if (!image || typeof image.getPixel !== "function" ||
      typeof image.removeHorizontalBands !== "function") return image;
  const width = image.width, height = image.height;
  if (!Number.isInteger(width) || !Number.isInteger(height) ||
      width < 400 || height < 300 || width * height > 12000000) return image;

  // Bound JS/native calls even on very tall pages. No network or OCR is used.
  let remaining = 140000;
  const pixels = new Map();
  const pixel = (x, y) => {
    const key = y * width + x;
    if (pixels.has(key)) return pixels.get(key);
    if (--remaining < 0) throw new Error("Pixel sampling budget exceeded");
    const value = image.getPixel(x, y);
    if (!value || ![value.r, value.g, value.b, value.a].every(Number.isFinite)) {
      throw new Error("Invalid pixel");
    }
    pixels.set(key, value);
    return value;
  };
  const isWhite = (p) => p.a >= 240 && p.r > 232 && p.g > 232 && p.b > 232;
  const xStep = Math.max(1, Math.ceil(width / 96));
  const yStep = Math.max(1, Math.ceil(height / 900));
  const rowIsWhite = (y) => {
    let white = 0, count = 0;
    for (let x = 0; x < width; x += xStep) {
      if (isWhite(pixel(x, y))) white++;
      count++;
    }
    return white / count >= 0.60;
  };

  const hasLogoAndText = (top, bottom) => {
    const bandHeight = bottom - top;
    const step = Math.max(1, Math.ceil(Math.max(width / 240, bandHeight / 60)));
    let yellow = 0, dark = 0, darkRight = 0, count = 0;
    let minX = width, maxX = -1, minY = bottom, maxY = -1;
    for (let y = top; y < bottom; y += step) {
      for (let x = Math.floor(width * .32); x < width * .68; x += step) {
        const p = pixel(x, y);
        if (p.a < 240) continue;
        count++;
        if (x > width * .36 && x < width * .56 &&
            p.r > 160 && p.g > 100 && p.b < 150 && p.r > p.g * 1.03) {
          yellow++;
          minX = Math.min(minX, x); maxX = Math.max(maxX, x);
          minY = Math.min(minY, y); maxY = Math.max(maxY, y);
        }
        if (p.r < 90 && p.g < 90 && p.b < 90) {
          dark++;
          if (x > width * .53) darkRight++;
        }
      }
    }
    if (!count || yellow < Math.max(12, Math.ceil(count * .0015))) return false;
    const logoWidth = maxX - minX + 1, logoHeight = maxY - minY + 1;
    const center = (minX + maxX) / 2, aspect = logoWidth / logoHeight;
    return center > width * .37 && center < width * .53 &&
      logoWidth > width * .025 && logoWidth < width * .12 &&
      logoHeight > bandHeight * .15 && logoHeight < bandHeight * .9 &&
      aspect > .55 && aspect < 1.8 &&
      dark >= Math.max(12, Math.ceil(count * .012)) && darkRight >= 6;
  };

  try {
    const candidates = [];
    let start = null;
    for (let y = 0; y < height; y += yStep) {
      if (rowIsWhite(y)) {
        if (start === null) start = y;
      } else if (start !== null) {
        candidates.push([start, y]);
        start = null;
      }
    }
    if (start !== null) candidates.push([start, height]);
    const bands = [];
    const minHeight = Math.max(18, Math.min(height * .025, width * .05));
    const maxHeight = Math.min(height * .20, width * .6);
    for (const candidate of candidates) {
      let [top, bottom] = candidate;
      // Refine coarse boundaries; never extend into a non-white row.
      if (top > 0) {
        for (let y = top - 1; y >= Math.max(0, top - yStep); y--) {
          if (!rowIsWhite(y)) break;
          top = y;
        }
      }
      if (bottom < height) {
        let refined = bottom;
        for (let y = bottom - 1; y >= Math.max(top, bottom - yStep); y--) {
          if (!rowIsWhite(y)) refined = y;
          else break;
        }
        bottom = refined;
      }
      if (bottom - top < minHeight || bottom - top > maxHeight) continue;
      if (!hasLogoAndText(top, bottom)) continue;
      bands.push({top: top / height, bottom: bottom / height});
      if (bands.length > 3) return image;
    }
    const removed = bands.reduce((sum, b) => sum + b.bottom - b.top, 0);
    if (!bands.length || removed > .300000001) return image;
    return image.removeHorizontalBands(bands) || image;
  } catch (_) {
    // Unknown input, API failures or excessive work always preserve the page.
    return image;
  }
}
