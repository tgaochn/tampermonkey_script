// ==UserScript==
// @name         AddBtn2AnyWebsite_non-work - 任意网站加入链接按钮
// @namespace    AddBtn2AnyWebsite_non-work
// @version      1.3.7
// @description  任意网站加入相关链接 (non-work sites)
// @author       gtfish
// @match        https://visa.careerengine.us*
// @match        https://app.monarchmoney.com/*
// @match        https://app.monarch.com/*
// @match        https://allocommunications.smarthub.coop/*
// @match        https://frontier.com/*
// @match        https://www.atmosenergy.com/*
// @match        https://www.energyogre.com/*
// @match        https://www.amazon.com/gp/*
// @match        https://steamcommunity.com/workshop/browse/*
// @match        https://steamcommunity.com/workshop/filedetails/*
// @match        https://steamcommunity.com/sharedfiles/filedetails/*
// @match        https://ltxlib.dpdns.org/*
// @require      https://raw.githubusercontent.com/tgaochn/tampermonkey_script/master/_utils/utils.js
// @updateURL    https://raw.githubusercontent.com/tgaochn/tampermonkey_script/master/_common/AddBtn2AnyWebsite_non-work.js
// @downloadURL  https://raw.githubusercontent.com/tgaochn/tampermonkey_script/master/_common/AddBtn2AnyWebsite_non-work.js

// ==/UserScript==
// 1.3.6: steamcommunity workshop item page: search buttons stacked vertically; strip bracketed content from the title before searching
// 1.3.5: steamcommunity workshop item page: added "搜索中文" button (search <item title> + 中文 in the appid=294100 workshop)
// 1.3.4: ltxlib: added second clipboard button "missav 视频" (https://missav123.com/dm13/en/<content>), shared helper for both
// 1.3.3: added ltxlib.dpdns.org button (jump to missav search with clipboard content)
// 1.3.2: steamcommunity workshop: added "my subscriptions" button, buttons stacked vertically (one per row)
// 1.3.1: added steamcommunity workshop button (jump to items updated in the last 7 days)
// 1.3.0: gate verbose waitForUtils logging behind CONFIG.DEBUG
// 1.2.4: added visa.careerengine.us button
// 1.2.3: added HSA button
// 1.2.2: changed cash flow view to breakdown
// 1.2.1: added amazon gift card button
// 1.2.0: added draggable button container
// 1.1.0: added button container fold state persistence
// 1.0.10: added Amex button
// 1.0.9: adjusted button positions for monarchmoney
// 1.0.8: added frontier button
// 1.0.7: added US Bank button
// 1.0.6: added monarch cash flow button
// 1.0.5: adjusted button positions for monarchmoney
// 1.0.4: 修改脚本显示名称
// 1.0.2: adjusted button positions for amazon
// 1.0.1: added Citi button
// 1.0.0: init, split from AddBtn2AnyWebsite.js
// 0.4.7: added new url pattern for monarchmoney
// 0.4.6: added new url pattern for butterfly
// 0.4.5: added Bilt(Wells Fargo) button
// 0.4.4: added jump button
// 0.4.3: added US Bank button
// 0.4.2: refactored to use customButtonMappings for wiki with helper function - better separation of concerns
// 0.4.0: added custom button mapping system - allows defining completely custom buttons for specific URL patterns
// 0.3.1: merged wiki_btn functionality - added wiki page support with page title extraction and relative positioning
// 0.2.2: add dynamic title generation based on URL parsing
// 0.2.1: extract CONFIG constants for better maintainability
// 0.2.0: use @require to load external script
// 0.1.1: bug fixed
// 0.1.0: 重构代码, 使用外部函数
// 0.0.9: aligned with the new version of jira
// 0.0.8: bug fixed
// 0.0.7: added datadog, set default text to "link"
// 0.0.6: bug fixed
// 0.0.5: bug fixed
// 0.0.4: specify enabled sites for butterfly
// 0.0.2: adjust the btn position
// 0.0.1: init

// wiki page for debugging
// @match        https://indeed.atlassian.net/*

(async function () {
    "use strict";

    // Configuration constants
    const CONFIG = {
        DEBUG: false, // set true to enable verbose console logging
        UTILS_TIMEOUT: 10000,
        CONTAINER_ID: "container_id_non_work",
        BUTTON_POSITION: { top: "-10px", left: "1000px" },
        FOLDED: false, // Initial fold state for button container (runtime state persisted in localStorage)
        DRAGGABLE: true, // Enable drag to reposition button container (position persisted in localStorage)
        REQUIRED_UTILS: [
            "observeDOM",
            "shouldRunScript",
            "createButtonContainer",
            "createButtonCopyText",
            "createTextNode",
            "createButtonCopyHypertext",
            "createButtonOpenUrl",
            "createButtonFromCallback",
            "showToast",
            "addFixedPosContainerToPage",
            "initAddBtn2AnyWebsite",
        ],
        DEFAULT_TITLE: "link",
        MAX_DISPLAY_LENGTH: 25, // Maximum length for button display text
    };

    // !! custom button config for specific URL patterns
    // When a URL matches a pattern here, these custom buttons will be used instead of the default ones
    const customButtonMappings = [
        // ! visa.careerengine.us: 显示我的 DP
        // https://visa.careerengine.us
        {
            pattern: /^https:\/\/visa\.careerengine\.us.*$/,
            buttonPosition: { top: "100px", left: "0px" }, // Custom position
            customButtons: (url, utils) => {
                return [utils.createButtonOpenUrl("EB1a PD: 2023-09-25", "https://my.uscis.gov/account/applicant")];
            },
        },

        // ! amazon: 订单页面 -> 联系客服
        // https://www.amazon.com/gp/css/order-history
        {
            pattern: /^https:\/\/www\.amazon\.com\/gp\/css\/order-history.*$/,
            // buttonPosition: { top: "100px", left: "800px" }, // Custom position
            buttonPosition: { top: "100px", left: "0px" }, // Custom position
            customButtons: (url, utils) => {
                return [utils.createButtonOpenUrl("联系客服", "https://www.amazon.com/hz/contact-us")];
            },
        },

        // ! amazon: 取消所有订阅
        {
            pattern: /^https:\/\/www\.amazon\.com\/gp\/subscribe-and-save\/manager\/viewsubscriptions.*$/,
            // buttonPosition: { top: "100px", left: "800px" }, // Custom position
            buttonPosition: { top: "220px", left: "0px" }, // Custom position
            customButtons: (url, utils) => {
                return [utils.createButtonOpenUrl("管理页面<br>取消所有", "https://www.amazon.com/auto-deliveries/subscriptionList")];
            },
        },

        // ! allocommunications: 网费报销
        {
            pattern: /^https:\/\/allocommunications\.smarthub\.coop\/.*$/,
            buttonPosition: { top: "-10px", left: "1000px" }, // Custom position
            customButtons: (url, utils) => {
                return [utils.createButtonOpenUrl("US Bank", "https://www.usbank.com/index.html")];
            },
        },

        // ! frontier: 网费报销
        {
            pattern: /^https:\/\/frontier\.com\/.*$/,
            buttonPosition: { top: "-10px", left: "1000px" }, // Custom position
            customButtons: (url, utils) => {
                return [utils.createButtonOpenUrl("US Bank", "https://www.usbank.com/index.html")];
            },
        },

        // ! atmosenergy: 燃气费

        {
            pattern: /^https:\/\/www\.atmosenergy\.com\/.*$/,
            buttonPosition: { top: "-10px", left: "1000px" }, // Custom position
            customButtons: (url, utils) => {
                return [utils.createButtonOpenUrl("US Bank", "https://www.usbank.com/index.html")];
            },
        },

        // ! energyogre: 电费
        {
            pattern: /^https:\/\/www\.energyogre\.com\/.*$/,
            buttonPosition: { top: "-10px", left: "1000px" }, // Custom position
            customButtons: (url, utils) => {
                return [utils.createButtonOpenUrl("US Bank", "https://www.usbank.com/index.html")];
            },
        },

        // ! steamcommunity workshop: 最近 7 天更新的物品 / 我订阅的 mod (竖直排布, 每个按钮单独一行)
        // https://steamcommunity.com/workshop/browse/?appid=730
        {
            pattern: /^https:\/\/steamcommunity\.com\/workshop\/browse\/\?.*\bappid=\d+/,
            buttonPosition: { top: "-10px", left: "1000px" }, // Custom position
            customButtons: (url, utils) => {
                const STEAM_USERID = "76561198273583466"; // 我的 steam user id
                const FALLBACK_APPID = "4348910"; // 当前页面取不到 appid 时的兜底
                const appid = new URL(url).searchParams.get("appid") || FALLBACK_APPID;

                const recentUrl = `https://steamcommunity.com/workshop/browse/?appid=${appid}&browsesort=lastupdated&section=readytouseitems&p=1&num_per_page=50&days=7`;
                const subscribedUrl = `https://steamcommunity.com/profiles/${STEAM_USERID}/myworkshopfiles?appid=${appid}&browsefilter=mysubscriptions&numperpage=30`;

                // 嵌套数组 = 多行; 每行只放一个按钮 => 按钮竖直排列 (放在同一行才是横排)
                return [
                    [utils.createButtonOpenUrl("默认全mod", recentUrl)],
                    [utils.createButtonOpenUrl("我的订阅", subscribedUrl)],
                ];
            },
        },

        // ! steamcommunity workshop item page: 搜索 "标题 + 中文"
        // https://steamcommunity.com/sharedfiles/filedetails/?id=123456
        {
            pattern: /^https:\/\/steamcommunity\.com\/(sharedfiles|workshop)\/filedetails\/\?.*\bid=\d+/,
            buttonPosition: { top: "-10px", left: "1000px" }, // Custom position
            customButtons: (url, utils) => {
                const APPID = "294100"; // 工坊 appid (RimWorld)
                const SEARCH_SUFFIX = " 中文 汉化"; // 标题后追加的搜索关键词 (不想要空格就改成 "中文")

                // 标题在点击时再取, 避免页面异步渲染时取到空值 (元素见 .workshopItemTitle, 如 "Keyz' Allow Utilities")
                const getItemTitle = () => {
                    const el = document.querySelector(".workshopItemTitle");
                    const fromEl = el && el.textContent ? el.textContent.trim() : "";
                    if (fromEl) return fromEl.replace(/\s+/g, " ");
                    // 兜底 1: og:title
                    const og = document.querySelector('meta[property="og:title"]');
                    const fromOg = og && og.content ? og.content.trim() : "";
                    if (fromOg) return fromOg.replace(/\s+/g, " ");
                    // 兜底 2: document.title, 形如 "Steam 创意工坊::<title>"
                    return document.title.replace(/^[^:]*::\s*/, "").trim().replace(/\s+/g, " ");
                };

                // 标题优化 (仅用于搜索): 去掉括号里的内容
                // 例: "[LTE] Bunk Beds (Unofficial 1.7 Update)" -> "Bunk Beds"
                const optimizeTitle = (title) => {
                    const cleaned = title
                        .replace(/\[(?:[^\[\]]|\[[^\[\]]*\])*\]/g, " ") // [...]
                        .replace(/\((?:[^()]|\([^()]*\))*\)/g, " ") // (...)
                        .replace(/【[^】]*】/g, " ") // 【...】
                        .replace(/（[^）]*）/g, " ") // （...）
                        .replace(/［[^］]*］/g, " ") // ［...］
                        .replace(/\s+/g, " ")
                        .trim();
                    // 标题全是括号内容时退回原标题, 避免搜空
                    return cleaned || title;
                };

                const createSearchButton = (btnText, suffix) =>
                    utils.createButtonFromCallback(btnText, () => {
                        const rawTitle = getItemTitle();
                        if (!rawTitle) {
                            utils.showToast("未找到当前 mod 的标题");
                            return;
                        }
                        const keyword = optimizeTitle(rawTitle) + suffix;
                        const searchUrl = `https://steamcommunity.com/workshop/browse/?appid=${APPID}&searchtext=${encodeURIComponent(keyword)}`;
                        window.open(searchUrl, "_blank");
                    });

                // 嵌套数组 = 多行; 每行一个按钮 => 竖直排列 (放在同一行才是横排)
                return [
                    [createSearchButton("rimworld mod 搜索: {title} + 中文", SEARCH_SUFFIX)],
                    [createSearchButton("rimworld mod 搜索: {title}", "")],
                ];
            },
        },

        // ! ltxlib: 用剪切板内容跳转 missav 搜索 / missav 视频
        // https://ltxlib.dpdns.org/
        {
            pattern: /^https:\/\/ltxlib\.dpdns\.org\//,
            buttonPosition: { top: "-10px", left: "1000px" }, // Custom position
            customButtons: (url, utils) => {
                // 读剪切板并拼到 urlPrefix 后面打开; 两个按钮共用同一套逻辑, 只是前缀不同
                //   missav 搜索: https://missav123.com/en/search/[content]
                //   missav 视频: https://missav123.com/dm13/en/[content]
                const createClipboardJumpButton = (btnText, urlPrefix) => {
                    // 规范化剪切板内容 (去首尾空白 / 换行压成空格) 后跳转
                    const jumpByText = (text) => {
                        const keyword = String(text == null ? "" : text).trim().replace(/\s+/g, " ");
                        if (!keyword) {
                            utils.showToast("剪切板为空, 无法跳转");
                            return;
                        }
                        window.open(`${urlPrefix}${encodeURIComponent(keyword)}`, "_blank");
                    };

                    // 剪切板读不到时 (浏览器不支持 / 用户未授权) 退化成手动粘贴
                    const askManually = (reason) => {
                        const pasted = window.prompt(`${reason}\n请手动粘贴要跳转的内容:`, "");
                        if (pasted && pasted.trim()) jumpByText(pasted);
                    };

                    return utils.createButtonFromCallback(btnText, () => {
                        if (!navigator.clipboard || typeof navigator.clipboard.readText !== "function") {
                            askManually("当前浏览器不支持读取剪切板。");
                            return;
                        }
                        navigator.clipboard.readText().then(jumpByText, (err) => {
                            console.error("[ltxlib] failed to read clipboard:", err);
                            askManually("读取剪切板失败 (可能未授权)。");
                        });
                    });
                };

                // 嵌套数组 = 多行; 每行一个按钮 => 竖直排列 (放在同一行才是横排)
                return [
                    [createClipboardJumpButton("missav 搜索 (剪切板)", "https://missav123.com/ja/search/")],
                    [createClipboardJumpButton("missav 视频 (剪切板)", "https://missav123.com/dm13/ja/")],
                ];
            },
        },

        // ! monarchmoney: 资产管理 (two rows via nested array)
        {
            pattern: /^https:\/\/app\.(monarchmoney|monarch)\.com\/.*$/,
            buttonPosition: { top: "30px", left: "500px" }, // Custom position
            customButtons: (url, utils) => {
                const cashFlowUrl = `https://app.monarch.com/cash-flow?breakdown=category&date=${new Date().toLocaleDateString('en-CA')}&sankey=both&timeframe=month&view=breakdown`;
                return [
                    [
                        utils.createButtonOpenUrl("monarch cash flow", cashFlowUrl),
                        utils.createButtonOpenUrl("frontier 网费报销", "https://frontier.com/pages/login?redirect=%2Faccount%2Fdashboard"),
                        utils.createButtonOpenUrl("amazon 礼品卡", "https://www.amazon.com/dp/B0CHTVMXZJ?th=1"),
                    ],
                    [
                        utils.createButtonOpenUrl("BOA", "https://www.bankofamerica.com"),
                        utils.createButtonOpenUrl("Chase", "https://www.chase.com"),
                        utils.createButtonOpenUrl("US Bank", "https://www.usbank.com/index.html"),
                        utils.createButtonOpenUrl("Citi", "https://www.citi.com"),
                        utils.createButtonOpenUrl("Amex", "https://www.americanexpress.com/en-us/account/login"),
                        utils.createButtonOpenUrl("Bilt(Wells Fargo)", "https://www.wellsfargo.com"),
                        utils.createButtonOpenUrl("OnePay", "https://web.onepay.com/"),
                    ],
                    [
                        utils.createButtonOpenUrl("Fidelity", "https://digital.fidelity.com/prgw/digital/login/full-page"),
                        utils.createButtonOpenUrl("Merrill Lynch", "https://www.ml.com"),
                        utils.createButtonOpenUrl("HSA", "https://secure.optumfinancial.com"),
                        
                    ]
                ];
            },
        },
    ];

    const inclusionPatterns = [];
    const exclusionPatterns = [];

    // !! custom url to title mapping (empty for non-work, all use custom buttons)
    const url2title = [];

    // Verbose logger gated by CONFIG.DEBUG (errors still use console.error directly)
    function dbg(...args) {
        if (CONFIG.DEBUG) console.log(...args);
    }

    // Wait for utils to load
    function waitForUtils(timeout = CONFIG.UTILS_TIMEOUT) {
        dbg("Starting to wait for utils...");
        const requiredFunctions = CONFIG.REQUIRED_UTILS;

        return new Promise((resolve, reject) => {
            const startTime = Date.now();

            function checkUtils() {
                dbg("Checking utils:", window.utils);
                dbg("Available functions:", window.utils ? Object.keys(window.utils) : "none");

                if (
                    window.utils &&
                    requiredFunctions.every((func) => {
                        const hasFunc = typeof window.utils[func] === "function";
                        dbg(`Checking function ${func}:`, hasFunc);
                        return hasFunc;
                    })
                ) {
                    dbg("All required functions found");
                    resolve(window.utils);
                } else if (Date.now() - startTime >= timeout) {
                    const missingFunctions = requiredFunctions.filter(
                        (func) => !window.utils || typeof window.utils[func] !== "function"
                    );
                    dbg("Timeout reached. Missing functions:", missingFunctions);
                    reject(new Error(`Timeout waiting for utils. Missing functions: ${missingFunctions.join(", ")}`));
                } else {
                    dbg("Not all functions available yet, checking again in 100ms");
                    setTimeout(checkUtils, 100);
                }
            }

            checkUtils();
        });
    }

    async function initScript() {
        try {
            const utils = await waitForUtils();
            
            const scriptConfig = {
                CONFIG,
                customButtonMappings,
                url2title,
                pathSegmentMappings: null, // No path segment mappings for non-work
                jumpButtonMappings: null,  // No jump buttons for non-work
                inclusionPatterns,
                exclusionPatterns,
            };

            utils.initAddBtn2AnyWebsite(scriptConfig);
        } catch (error) {
            console.error("Failed to initialize:", error);
        }
    }

    initScript();
})();

