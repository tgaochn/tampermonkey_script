// ==UserScript==
// @name                monarch advanced
// @version             0.5.4
// @description         改进 monarch 的脚本
// @author              gtfish
// @license             MIT
// @match               https://app.monarch.com/*
// @match               https://app.monarchmoney.com/*
// @grant               none
// @run-at              document-idle
// @require             https://raw.githubusercontent.com/tgaochn/tampermonkey_script/master/_utils/utils.js
// @updateURL           https://raw.githubusercontent.com/tgaochn/tampermonkey_script/master/_common/monarch_adv.js
// @downloadURL         https://raw.githubusercontent.com/tgaochn/tampermonkey_script/master/_common/monarch_adv.js

// ==/UserScript==
// 0.5.4: 修复 2026-11-28 站点改版后账户页失效 (复选框/按钮/总金额全部消失):
//        分组标题的 CardTitle__DEPRECATEDCardTitle 类名被删掉, 变成普通 span[data-mds="text"],
//        旧选择器 [class*="CardTitle"] 取不到标题, addAccountOverviewTotal 直接 continue 掉整张卡片。
//        -> 新增 getAccountGroupTitle(): 先试旧类名, 再按 "卡片内第一个非金额叶子文本节点" 定位标题。
//        按钮改插到标题**后面** (同一行内), 不再插到标题所在布局容器的外面。
//        账户行新增 data-account-id, getAccountKey 优先用它 (和旧的 href 里那段 id 完全相同, 老记录不丢)。
// 0.5.3: 账户页第二次改版: 账户行由 <a class="group/account-row"> 变成 <div class="group/account-row" data-mds="link-overlay">,
//        href 移到了行内 <a data-mds="link-overlay-overlay"> 上。行选择器去掉 "a" 限制, getAccountKey 改为从行内链接取 id。
// 0.5.2: 修复 2026-10-09 站点改版后账户页失效 (复选框/总金额消失):
//        账户行选择器 AccountListItem__Root -> a[class*="group/account-row"]
//        余额选择器 AccountListItem__StatusSubText.previousElementSibling -> span.fs-mask[data-mds="text"]
// 0.5.1: 账户复选框状态持久化 (localStorage), 刷新页面后保持选中/未选中
// 0.5.0: Account Overview 页面添加账户分组多选框/全选/清空/反选 + 选中账户总金额
// 0.4.1: 修复总金额消失: 页面改版后金额选择器由 CashFlowCurrency__Root 变为 BreakdownItem__Price
// 0.4.0: 修复切换月份时偶发的 React removeChild 报错 (不再移动/改写 React 管理的 DOM 节点)
// 0.3.2: Sankey Diagram 节点支持中键/Ctrl+点击在新标签页打开
// 0.3.1: Income 部分也支持多选框/总金额/中键Ctrl+点击
// 0.3.0: 支持中键/Ctrl+点击类别在新标签页打开详情
// 0.2.0: 每个类别前添加多选框, 标题显示选中金额/总金额/百分比
// 0.1.0: init, 在 Expenses 标题旁显示总金额

(function () {
    "use strict";

    let debounceTimer = null;

    // ! 拦截 history.pushState, 支持中键/Ctrl+点击在新标签页打开
    let openInNewTab = false;
    const originalPushState = history.pushState.bind(history);
    history.pushState = function (...args) {
        if (openInNewTab) {
            openInNewTab = false;
            const url = args[2];
            if (url) {
                window.open(new URL(url, location.origin).href, "_blank");
            }
            return;
        }
        return originalPushState(...args);
    };

    const SUPPORTED_SECTIONS = ["Expenses", "Income"];

    const CHECKBOX_BASE_STYLE = `
        width: 16px;
        height: 16px;
        cursor: pointer;
        flex-shrink: 0;
        margin: 0;
        position: absolute;
        left: 0;
        top: 50%;
        transform: translateY(-50%);
        z-index: 10;
    `;

    const ACCENT_COLORS = {
        Expenses: "#e74c3c",
        Income: "#27ae60",
    };

    const BTN_STYLE = `
        cursor: pointer;
        border: 1px solid #ccc;
        border-radius: 4px;
        background: #fff;
        padding: 2px 8px;
        font-size: 12px;
        color: #555;
        margin-right: 4px;
    `;

    const ACCOUNT_ACCENT_COLOR = "#4a90e2";

    // ! Monarch 账户页结构 (2026-11-28 改版后)
    // 分组: <div data-external-id="account-group-card" class="AccountGroupCard__Root-...">   ← 一直没变
    //   └─ <div data-external-id="card" class="Card__CardRoot-...">                       ← 一直没变
    //        ├─ 分组头部 div.group/account-group
    //        │    ├─ 标题 <span class="text-lg font-medium text-content-primary ..." data-mds="text">Investments</span>
    //        │    │     ↑ 2026-11 起 CardTitle__DEPRECATEDCardTitle 类名没了, 也没有任何 data-external-id,
    //        │    │       只能靠 "卡片里第一个非金额的叶子文本节点" 认人 (见 getAccountGroupTitle)
    //        │    └─ 分组总额 <span data-external-id="deprecated-currency" class="fs-mask ...">$528,658.05</span>
    //        └─ 账户行 div.group/account-row[data-mds="link-overlay"][data-account-id="<id>"]
    //             ├─ <a data-mds="link-overlay-overlay" href="/accounts/details/<id>">   整行点击层 (没有 group/account-row 类名)
    //             ├─ <a data-external-id="account-details-link" href="/accounts/details/<id>">  sparkline 链接
    //             └─ <span class="... fs-mask" data-mds="text">$146,799.04</span>   余额 (每行恰好一个)
    // 注意: 行本身**已经不是 <a>**, 所以选择器不能再限定 a。账户 id 现在直接挂在行上 (data-account-id), 优先用它。
    // 最后更新 <span data-external-id="last-updated-text"> 被多包了两层 div, 不再是余额的兄弟节点。
    // 旧类名保留做兜底, querySelectorAll 对同一元素会自动去重。
    const ACCOUNT_ROW_SELECTOR = '[class*="group/account-row"], [class*="AccountListItem__Root"]';
    const ACCOUNT_AMOUNT_SELECTOR = 'span.fs-mask[data-mds="text"]';
    const ACCOUNT_STATUS_SELECTOR = '[data-external-id="last-updated-text"], [class*="AccountListItem__StatusSubText"]';

    // ! 是不是 "金额/百分比" 之类的文本 (用来在标题兜底逻辑里排除干扰项)
    function isAmountLike(text) {
        return /[$€£¥]/.test(text) || /^[-+(]?[\d,]*\d[\d,.]*\s*%?\)?$/.test(text);
    }

    // ! 取标题自己的文字, 排除脚本自己追加进去的总金额 span
    // (否则第二次运行时 "$528,658.05" 会被 isAmountLike 判成金额, 标题被跳过, 总金额会挂到隔壁节点上)
    function getTitleOwnText(el) {
        let text = "";
        el.childNodes.forEach((n) => {
            if (n.nodeType === 1 && n.classList && n.classList.contains("monarch-adv-account-total")) return;
            text += n.textContent;
        });
        return text.trim();
    }

    // ! 定位分组卡片里的标题节点
    //   ≤2026-10: <span class="CardTitle__DEPRECATEDCardTitle-...">
    //   2026-11+: 标题退化成普通 <span data-mds="text">, 只剩 tailwind 类名, 没有稳定标识。
    //             它在卡片里的位置永远是 "第一个非金额的叶子文本节点" (排在 trend/分组总额/账户名之前),
    //             所以按文档顺序找第一个符合条件且不在账户行里的 [data-mds="text"]。
    function getAccountGroupTitle(card) {
        const legacy = card.querySelector('[class*="CardTitle"]');
        if (legacy) return legacy;

        for (const el of card.querySelectorAll('[data-mds="text"]')) {
            // 跳过账户行里的文本 (账户名/余额/最后更新)
            if (el.closest(ACCOUNT_ROW_SELECTOR)) continue;
            // 只要叶子节点, 跳过套着别的文本节点的容器
            if (el.querySelector('[data-mds="text"]')) continue;
            const text = getTitleOwnText(el);
            if (!text || isAmountLike(text)) continue;
            return el;
        }
        return null;
    }

    // ! 为元素添加中键/Ctrl+点击在新标签页打开的功能
    function addNewTabClickHandlers(el) {
        if (el.dataset.monarchNewTab) return;
        el.dataset.monarchNewTab = "1";

        // Ctrl+点击: 拦截 pushState, 在新标签页打开
        el.addEventListener("click", (e) => {
            if (e.ctrlKey || e.metaKey) {
                openInNewTab = true;
            }
        }, true);

        // 中键按下: 阻止默认的自动滚动行为
        el.addEventListener("mousedown", (e) => {
            if (e.button === 1) {
                e.preventDefault();
            }
        });

        // 中键释放: 模拟带 ctrl 的点击, 通过 pushState 拦截在新标签页打开
        el.addEventListener("mouseup", (e) => {
            if (e.button === 1) {
                e.preventDefault();
                e.stopPropagation();
                openInNewTab = true;
                setTimeout(() => (openInNewTab = false), 500);
                const clickEvent = new MouseEvent("click", {
                    bubbles: true,
                    cancelable: true,
                    view: window,
                    ctrlKey: true,
                });
                el.dispatchEvent(clickEvent);
            }
        });
    }

    function formatMoney(amount) {
        return "$" + amount.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    }

    // ! 获取每个分类行的金额
    function getAmountFromItem(item) {
        const priceEl = item.querySelector('[class*="BreakdownItem__Price"], [class*="CashFlowCurrency__Root"]');
        if (!priceEl) return 0;
        const amount = parseFloat(priceEl.textContent.replace(/[$,]/g, ""));
        return isNaN(amount) ? 0 : amount;
    }

    // ! 更新标题显示: 选中金额 / 总金额 (百分比)
    // 不改写 React 管理的标题文本, 而是在标题内追加我们自己的 span, 避免触发 React 的 removeChild 报错
    function updateTitle(card) {
        const title = card.querySelector('[class*="CardHeader__Title"]');
        if (!title) return;

        const items = card.querySelectorAll('[class*="BreakdownItem__Container"]');
        let total = 0;
        let selected = 0;
        let checkedCount = 0;

        items.forEach((item) => {
            const amount = getAmountFromItem(item);
            total += amount;
            const cb = item.querySelector(".monarch-adv-checkbox");
            if (cb && cb.checked) {
                selected += amount;
                checkedCount++;
            }
        });

        if (total > 0) {
            let suffix;
            const allChecked = checkedCount === items.length;
            const noneChecked = checkedCount === 0;
            if (allChecked || noneChecked) {
                suffix = ` (${formatMoney(total)})`;
            } else {
                const pct = ((selected / total) * 100).toFixed(1);
                suffix = ` (${formatMoney(selected)} / ${formatMoney(total)} = ${pct}%)`;
            }

            let span = title.querySelector(".monarch-adv-total");
            if (!span) {
                span = document.createElement("span");
                span.className = "monarch-adv-total";
                title.appendChild(span);
            }
            if (span.textContent !== suffix) {
                span.textContent = suffix;
            }
        }
    }

    // ! 在每个分类行前添加多选框, 并计算总金额
    function addExpenseTotal() {
        const titleElements = document.querySelectorAll('[class*="CardHeader__Title"]');
        for (const title of titleElements) {
            const text = title.textContent.trim();
            const sectionName = SUPPORTED_SECTIONS.find((s) => text.startsWith(s));
            if (!sectionName) continue;

            const card = title.closest('[class*="Card__CardRoot"]');
            if (!card) continue;

            const accentColor = ACCENT_COLORS[sectionName] || "#e74c3c";

            // 在标题前添加 全选/清空 按钮
            if (!card.querySelector(".monarch-adv-select-all")) {
                const btnContainer = document.createElement("span");
                btnContainer.style.cssText = "margin-right: 8px; white-space: nowrap;";

                const selectAllBtn = document.createElement("button");
                selectAllBtn.textContent = "All";
                selectAllBtn.className = "monarch-adv-select-all";
                selectAllBtn.style.cssText = BTN_STYLE;
                selectAllBtn.addEventListener("click", (e) => {
                    e.stopPropagation();
                    card.querySelectorAll(".monarch-adv-checkbox").forEach((cb) => (cb.checked = true));
                    updateTitle(card);
                });

                const clearBtn = document.createElement("button");
                clearBtn.textContent = "Clear";
                clearBtn.className = "monarch-adv-clear";
                clearBtn.style.cssText = BTN_STYLE;
                clearBtn.addEventListener("click", (e) => {
                    e.stopPropagation();
                    card.querySelectorAll(".monarch-adv-checkbox").forEach((cb) => (cb.checked = false));
                    updateTitle(card);
                });

                const invertBtn = document.createElement("button");
                invertBtn.textContent = "Invert";
                invertBtn.className = "monarch-adv-invert";
                invertBtn.style.cssText = BTN_STYLE;
                invertBtn.addEventListener("click", (e) => {
                    e.stopPropagation();
                    card.querySelectorAll(".monarch-adv-checkbox").forEach((cb) => (cb.checked = !cb.checked));
                    updateTitle(card);
                });

                btnContainer.appendChild(selectAllBtn);
                btnContainer.appendChild(clearBtn);
                btnContainer.appendChild(invertBtn);
                title.parentNode.insertBefore(btnContainer, title);
            }

            // 为每个分类行添加 checkbox
            // 注意: 不再创建 wrapper 把 item 搬家 (那会改变 React 管理节点的父子关系,
            // 切换月份 React 重渲染时会抛 removeChild NotFoundError 导致整页崩溃)。
            // 改为把 checkbox 作为 item 的子节点用绝对定位放在左侧, item 被卸载时 checkbox 随之消失, React 无感。
            const items = card.querySelectorAll('[class*="BreakdownItem__Container"]');
            items.forEach((item) => {
                addNewTabClickHandlers(item);

                // 已经添加过则跳过
                if (item.querySelector(":scope > .monarch-adv-checkbox")) return;

                const cb = document.createElement("input");
                cb.type = "checkbox";
                cb.className = "monarch-adv-checkbox";
                cb.checked = true; // 默认全部选中
                cb.style.cssText = CHECKBOX_BASE_STYLE + `accent-color: ${accentColor};`;
                // 阻止点击事件冒泡, 防止触发类别详情导航
                cb.addEventListener("click", (e) => e.stopPropagation());
                cb.addEventListener("change", () => updateTitle(card));

                // 给 item 留出左侧空间并作为定位上下文, checkbox 绝对定位在最左
                item.style.position = "relative";
                item.style.paddingLeft = "24px";
                item.insertBefore(cb, item.firstChild);
            });

            updateTitle(card);
        }
    }

    // ! 获取账户行的余额
    // 旧结构: 余额是 "最后更新" StatusSubText 的前一个兄弟节点
    // 新结构 (2026-10): 余额是 span.fs-mask[data-mds="text"], "最后更新" 被多包了两层 div, 不再是兄弟节点
    function getAccountAmount(item) {
        let priceEl = item.querySelector(ACCOUNT_AMOUNT_SELECTOR);
        if (!priceEl) {
            const status = item.querySelector(ACCOUNT_STATUS_SELECTOR);
            priceEl = status ? status.previousElementSibling : null;
        }
        if (!priceEl) return 0;
        const amount = parseFloat(priceEl.textContent.replace(/[$,]/g, ""));
        return isNaN(amount) ? 0 : amount;
    }

    const ACCOUNT_CHECK_STORAGE_KEY = "monarch_adv_account_checks";

    // ! 从 localStorage 读取账户复选框状态
    function loadAccountCheckMap() {
        try {
            const raw = localStorage.getItem(ACCOUNT_CHECK_STORAGE_KEY);
            const parsed = raw ? JSON.parse(raw) : {};
            return parsed && typeof parsed === "object" ? parsed : {};
        } catch (e) {
            return {};
        }
    }

    // ! 保存账户复选框状态到 localStorage
    function saveAccountCheckMap(map) {
        try {
            localStorage.setItem(ACCOUNT_CHECK_STORAGE_KEY, JSON.stringify(map));
        } catch (e) {}
    }

    // ! 从账户行里提取账户 id 作为持久化的 key
    // 2026-11 起: 账户行上直接有 data-account-id="<id>" (最稳)
    // 旧结构: 账户行本身就是 <a href="/accounts/details/<id>">
    // 2026-10: 账户行是 <div class="group/account-row">, href 在内层 <a data-mds="link-overlay-overlay"> 上
    // 三种来源取到的都是同一个 id, 所以 0.5.1 存的复选框状态不会丢。
    function getAccountKey(item) {
        const direct = item.getAttribute("data-account-id");
        if (direct) return direct;

        let href = item.getAttribute("href") || "";
        if (!href) {
            const link =
                item.querySelector('a[data-mds="link-overlay-overlay"]') ||
                item.querySelector('a[href*="/accounts/details/"]');
            href = (link && link.getAttribute("href")) || "";
        }
        // 只取 /accounts/details/ 后面那一段, 免受 "/edit?xxx" 之类后缀影响
        const m = href.match(/\/accounts\/details\/([^/?#]+)/);
        return m ? m[1] : "";
    }

    // ! 更新账户分组标题: 选中金额 / 总金额 (百分比)
    function updateAccountGroupTotal(card) {
        const title = getAccountGroupTitle(card);
        if (!title) return;

        const items = card.querySelectorAll(ACCOUNT_ROW_SELECTOR);
        let total = 0;
        let selected = 0;
        let checkedCount = 0;

        items.forEach((item) => {
            const amount = getAccountAmount(item);
            total += amount;
            const cb = item.querySelector(".monarch-adv-account-checkbox");
            if (cb && cb.checked) {
                selected += amount;
                checkedCount++;
            }
        });

        if (items.length > 0 && total !== 0) {
            let suffix;
            const allChecked = checkedCount === items.length;
            const noneChecked = checkedCount === 0;
            if (allChecked || noneChecked) {
                suffix = ` (${formatMoney(total)})`;
            } else {
                const pct = ((selected / total) * 100).toFixed(1);
                suffix = ` (${formatMoney(selected)} / ${formatMoney(total)} = ${pct}%)`;
            }

            let span = title.querySelector(".monarch-adv-account-total");
            if (!span) {
                span = document.createElement("span");
                span.className = "monarch-adv-account-total";
                title.appendChild(span);
            }
            if (span.textContent !== suffix) {
                span.textContent = suffix;
            }
        }
    }

    // ! Account Overview 页面: 每个账户分组添加多选框/全选/清空/反选 + 选中账户总金额
    function addAccountOverviewTotal() {
        const checkMap = loadAccountCheckMap();
        const groupCards = document.querySelectorAll('[class*="AccountGroupCard__Root"]');
        for (const card of groupCards) {
            const title = getAccountGroupTitle(card);
            if (!title) continue;

            // 在标题后添加 全选/清空/反选 按钮
            if (!card.querySelector(".monarch-adv-account-select-all")) {
                const btnContainer = document.createElement("span");
                btnContainer.style.cssText = "margin-right: 8px; white-space: nowrap;";

                const selectAllBtn = document.createElement("button");
                selectAllBtn.textContent = "All";
                selectAllBtn.className = "monarch-adv-account-select-all";
                selectAllBtn.style.cssText = BTN_STYLE;
                selectAllBtn.addEventListener("click", (e) => {
                    e.stopPropagation();
                    card.querySelectorAll(".monarch-adv-account-checkbox").forEach((cb) => (cb.checked = true));
                    card.querySelectorAll(ACCOUNT_ROW_SELECTOR).forEach((item) => {
                        const key = getAccountKey(item);
                        if (key) checkMap[key] = true;
                    });
                    saveAccountCheckMap(checkMap);
                    updateAccountGroupTotal(card);
                });

                const clearBtn = document.createElement("button");
                clearBtn.textContent = "Clear";
                clearBtn.className = "monarch-adv-account-clear";
                clearBtn.style.cssText = BTN_STYLE;
                clearBtn.addEventListener("click", (e) => {
                    e.stopPropagation();
                    card.querySelectorAll(".monarch-adv-account-checkbox").forEach((cb) => (cb.checked = false));
                    card.querySelectorAll(ACCOUNT_ROW_SELECTOR).forEach((item) => {
                        const key = getAccountKey(item);
                        if (key) checkMap[key] = false;
                    });
                    saveAccountCheckMap(checkMap);
                    updateAccountGroupTotal(card);
                });

                const invertBtn = document.createElement("button");
                invertBtn.textContent = "Invert";
                invertBtn.className = "monarch-adv-account-invert";
                invertBtn.style.cssText = BTN_STYLE;
                invertBtn.addEventListener("click", (e) => {
                    e.stopPropagation();
                    card.querySelectorAll(".monarch-adv-account-checkbox").forEach((cb) => (cb.checked = !cb.checked));
                    card.querySelectorAll(ACCOUNT_ROW_SELECTOR).forEach((item) => {
                        const key = getAccountKey(item);
                        const cb = item.querySelector(".monarch-adv-account-checkbox");
                        if (key && cb) checkMap[key] = cb.checked;
                    });
                    saveAccountCheckMap(checkMap);
                    updateAccountGroupTotal(card);
                });

                btnContainer.appendChild(selectAllBtn);
                btnContainer.appendChild(clearBtn);
                btnContainer.appendChild(invertBtn);

                // 插到标题**后面** (仍然在标题所在的那一行/同一个父节点里)
                // 2026-11 改版后标题的父节点在窄屏下是 display:contents, 直接被当成 grid 的一格;
                // 插到它外面会把 Monarch 自带的总额挤到下一行, 插到标题前也会顶掉标题那一格。
                title.parentNode.insertBefore(btnContainer, title.nextSibling);
            }

            // 为每个账户行添加 checkbox
            const items = card.querySelectorAll(ACCOUNT_ROW_SELECTOR);
            items.forEach((item) => {
                // 已经添加过则跳过
                if (item.querySelector(":scope > .monarch-adv-account-checkbox")) return;

                const key = getAccountKey(item);
                const cb = document.createElement("input");
                cb.type = "checkbox";
                cb.className = "monarch-adv-account-checkbox";
                const saved = checkMap[key];
                cb.checked = saved === undefined ? true : !!saved; // 有记录按记录, 否则默认选中
                cb.style.cssText = CHECKBOX_BASE_STYLE + `accent-color: ${ACCOUNT_ACCENT_COLOR};`;
                // 阻止点击冒泡, 避免触发账户行本身的行为
                cb.addEventListener("click", (e) => e.stopPropagation());
                cb.addEventListener("change", () => {
                    if (key) checkMap[key] = cb.checked;
                    saveAccountCheckMap(checkMap);
                    updateAccountGroupTotal(card);
                });

                item.style.position = "relative";
                item.style.paddingLeft = "24px";
                item.insertBefore(cb, item.firstChild);
            });

            updateAccountGroupTotal(card);
        }
    }

    // ! Sankey Diagram 节点: 添加中键/Ctrl+点击在新标签页打开
    function addSankeyNewTabSupport() {
        const sankeyNodes = document.querySelectorAll('g.node.is-clickable');
        sankeyNodes.forEach((node) => addNewTabClickHandlers(node));
    }

    function debouncedUpdate() {
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
            addExpenseTotal();
            addAccountOverviewTotal();
            addSankeyNewTabSupport();
        }, 300);
    }

    function initScript() {
        addExpenseTotal();
        addAccountOverviewTotal();
        addSankeyNewTabSupport();

        const observer = new MutationObserver(debouncedUpdate);
        observer.observe(document.body, {
            childList: true,
            subtree: true,
        });
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initScript);
    } else {
        initScript();
    }
})();
