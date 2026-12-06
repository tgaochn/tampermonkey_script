// ==UserScript==
// @name         AddBtn2AnyWebsite_work
// @namespace    AddBtn2AnyWebsite_work
// @version      1.4.0
// @description  任意网站加入相关链接 (work-related sites)
// @author       gtfish
// @match        https://teststats.sandbox.indeed.net/*
// @match        https://butterfly.sandbox.indeed.net/*
// @match        https://proctor.sandbox.indeed.net/*
// @match        https://proctor-v2.sandbox.indeed.net/*
// @match        https://code.corp.indeed.com/*
// @match        https://app.datadoghq.com/*
// @match        https://indeed.atlassian.net/wiki/*
// @match        https://us-east-2.console.aws.amazon.com/*
// @match        https://hub.qa.indeed.tech/ai-foundry/infsp/deployments/*
// @match        https://hub.indeed.tech/ai-foundry/infsp/deployments/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @require      https://raw.githubusercontent.com/tgaochn/tampermonkey_script/master/_utils/utils.js
// @updateURL    https://raw.githubusercontent.com/tgaochn/tampermonkey_script/master/_work/AddBtn2AnyWebsite_work.js
// @downloadURL  https://raw.githubusercontent.com/tgaochn/tampermonkey_script/master/_work/AddBtn2AnyWebsite_work.js

// ==/UserScript==
// 1.4.0: add INFSP deployment group nav (hub.indeed.tech / hub.qa.indeed.tech): row1 switches QA/PROD for the same group, row2 jumps to other configurable groups in the same env; group list stored via GM_getValue/GM_setValue, editable from a ⚙ button and the Tampermonkey menu
// 1.3.0: add S3 bucket URL buttons (copy current url + copy s3:// path derived from bucket + prefix)
// 1.2.0: gate verbose logging behind CONFIG.DEBUG (waitForUtils polling + [AWS Debug] + 3s setInterval)
// 1.1.4: add AWS console jump button for sagemaker and cloudwatch
// 1.1.3: add AWS console jump button
// 1.1.2: add preapply/postapply shadow url pattern
// 1.1.1: bug fixed
// 1.1.0: added jump button for DNH doc and DNH tool; support showFixedTitle, showRawSegment, showDynamicTitle for all url2title patterns
// 1.0.18: fix bug for preapply/postapply shadow buttons
// 1.0.17: bug fixed
// 1.0.16: support SPA navigation - buttons now update when URL changes without page reload
// 1.0.15: bug fixed
// 1.0.14: add teststats URL modification buttons (migrated from url_formatter)
// 1.0.13: added jump button for sagemaker studio, fix bug
// 1.0.9: added jump button for sagemaker studio
// 1.0.8: adjusted button positions for proctor-v2
// 1.0.7: adjusted max display length for button display text
// 1.0.6: adjusted button positions for butterfly proctor/testStats/proctor
// 1.0.5: fixed butterfly proctor parser to support non-hash URLs
// 1.0.4: fixed butterfly proctor parser to support non-hash URLs
// 1.0.3: refactored jump buttons to use rawSegment from customParser; fixed butterfly proctor parser to support non-hash URLs
// 1.0.2: bug fixed
// 1.0.1: added jump button for butterfly proctor/testStats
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

(async function () {
    "use strict";

    // Configuration constants
    const CONFIG = {
        DEBUG: false, // set true to enable verbose console logging
        UTILS_TIMEOUT: 10000,
        CONTAINER_ID: "container_id_work",
        BUTTON_POSITION: { top: "-10px", left: "1200px" },
        FOLDED: false, // Initial fold state (runtime state persisted in localStorage)
        DRAGGABLE: true, // Enable drag to reposition (position persisted in localStorage)
        PERIODIC_CHECK_INTERVAL: 2000, // Interval to check if button container still exists (ms)
        REQUIRED_UTILS: [
            "observeDOM",
            "shouldRunScript",
            "createButtonContainer",
            "createButtonCopyText",
            "createTextNode",
            "createButtonCopyHypertext",
            "createButtonOpenUrl",
            "addFixedPosContainerToPage",
            "createButtonFromCallback",
            "initAddBtn2AnyWebsite",
        ],
        DEFAULT_TITLE: "link",
        MAX_DISPLAY_LENGTH: 15, // Maximum length for button display text
        WIKI_SELECTORS: {
            PAGE_TITLE: '[data-testid="title-text"] > span',
            CREATE_BTN: '[data-testid="app-navigation-create"]',
        },
    };

    // !! -------- INFSP deployment group nav (hub.indeed.tech / hub.qa.indeed.tech) --------
    // Group list is user-editable and stored in GM (shared across QA/PROD origins, unlike
    // localStorage which is per-origin). Used by the customButtonMappings entry below.
    const INFSP_HOSTS = { QA: "hub.qa.indeed.tech", PROD: "hub.indeed.tech" };
    const INFSP_GROUPS_KEY = "infsp_deployment_groups";
    // Each entry is { group, alias }. alias is the short label shown on the button;
    // when empty, the full group name is shown instead.
    const INFSP_DEFAULT_GROUPS = [
        { group: "genserve-triton-rnr-preapply-us", alias: "preapply-us" },
        { group: "genserve-triton-rnr-preapply-row", alias: "preapply-row" },
        { group: "genserve-triton-rnr-postapply", alias: "postapply" },
    ];

    // Normalize a stored entry to { group, alias } — tolerates the old string-only format.
    function normalizeInfspEntry(e) {
        if (typeof e === "string") return { group: e.trim(), alias: "" };
        if (e && typeof e === "object") {
            return { group: String(e.group || "").trim(), alias: String(e.alias || "").trim() };
        }
        return { group: "", alias: "" };
    }

    function getInfspGroups() {
        try {
            const raw = GM_getValue(INFSP_GROUPS_KEY, null);
            const arr = raw ? JSON.parse(raw) : INFSP_DEFAULT_GROUPS;
            if (!Array.isArray(arr) || !arr.length) return INFSP_DEFAULT_GROUPS.map(normalizeInfspEntry);
            const normalized = arr.map(normalizeInfspEntry).filter((e) => e.group);
            return normalized.length ? normalized : INFSP_DEFAULT_GROUPS.map(normalizeInfspEntry);
        } catch (error) {
            console.error("Error reading INFSP groups, using defaults:", error);
            return INFSP_DEFAULT_GROUPS.map(normalizeInfspEntry);
        }
    }

    function saveInfspGroups(groups) {
        GM_setValue(INFSP_GROUPS_KEY, JSON.stringify(groups));
    }

    // Button label for a group entry: alias if set, else the full group name.
    function displayInfspName(entry) {
        return entry.alias ? entry.alias : entry.group;
    }

    function getInfspEnv(url) {
        try {
            return new URL(url).hostname.includes(".qa.") ? "QA" : "PROD";
        } catch (error) {
            return "PROD";
        }
    }

    function getInfspGroup(url) {
        try {
            const m = new URL(url).pathname.match(/\/ai-foundry\/infsp\/deployments\/([^/?#]+)/);
            return m ? m[1] : null;
        } catch (error) {
            return null;
        }
    }

    function buildInfspUrl(env, group) {
        return `https://${INFSP_HOSTS[env]}/ai-foundry/infsp/deployments/${group}`;
    }

    // Edit the group list via a multiline dialog, persist to GM, then reload to re-render.
    // One entry per line as `group, alias` (alias optional; comma separates the two).
    async function editInfspGroups() {
        const current = getInfspGroups()
            .map((e) => (e.alias ? `${e.group}, ${e.alias}` : e.group))
            .join("\n");
        const result = await window.utils.createMultilineDialog(
            "配置 INFSP deployment groups",
            current,
            "每行一个: group, alias (alias 可选, 逗号分隔, 留空则显示全名)\n例如:\ngenserve-triton-rnr-preapply-us, preapply-us",
            "text"
        );
        if (result === null) return; // cancelled
        const groups = String(result)
            .split("\n")
            .map((line) => line.trim())
            .filter(Boolean)
            .map((line) => {
                const idx = line.indexOf(",");
                if (idx === -1) return { group: line, alias: "" };
                return { group: line.slice(0, idx).trim(), alias: line.slice(idx + 1).trim() };
            })
            .filter((e) => e.group);
        saveInfspGroups(groups);
        window.utils.showToast(`已保存 ${groups.length} 个 group, 即将刷新`);
        setTimeout(() => location.reload(), 600);
    }

    // !! custom button config for specific URL patterns
    // When a URL matches a pattern here, these custom buttons will be used instead of the default ones
    const customButtonMappings = [
        // ! aws s3 bucket - copy current url + copy s3 path
        {
            pattern: /^https:\/\/[^/]*console\.aws\.amazon\.com\/s3\/buckets\/.*$/,
            buttonPosition: { top: "60px", left: "500px" },
            customButtons: (url, utils) => {
                // Convert an AWS S3 console URL to an s3:// path.
                // e.g. https://us-east-2.console.aws.amazon.com/s3/buckets/online-rankers?region=us-east-2&prefix=RJQ-5665/_raw/&showversions=false
                //   -> s3://online-rankers/RJQ-5665/_raw/
                const s3Path = (() => {
                    try {
                        const urlObj = new URL(url);
                        const pathSegments = urlObj.pathname.split("/").filter((segment) => segment.length > 0);
                        const bucketIndex = pathSegments.indexOf("buckets");
                        if (bucketIndex < 0 || bucketIndex + 1 >= pathSegments.length) return null;
                        const bucket = pathSegments[bucketIndex + 1];
                        const prefix = urlObj.searchParams.get("prefix") || "";
                        return `s3://${bucket}/${prefix}`;
                    } catch (error) {
                        console.error("Error building s3 path from url:", error);
                        return null;
                    }
                })();

                const buttonElements = [
                    utils.createButtonCopyText("copy url", url),
                ];

                if (s3Path) {
                    buttonElements.push(
                        utils.createButtonCopyText(`copy current S3 path`, s3Path)
                    );
                }

                return buttonElements;
            },
        },

        // ! aws console - only show jump button
        {
            pattern: /^https:\/\/us-east-2\.console\.aws\.amazon\.com\/((console)|(sagemaker)|(cloudwatch))\/home\?region=us-east-2.*$/,
            buttonPosition: { top: "60px", left: "500px" },
            customButtons: (url, utils) => {
                dbg("[AWS Debug] customButtons called with URL:", url);
                return [
                    // ! sagemaker jobs
                    [
                        // utils.createButtonOpenUrl(
                        // "Sagemaker Studio Trigger",
                        // "https://us-east-2.console.aws.amazon.com/sagemaker/home?region=us-east-2#/studio/open/d-s540s2kkemmj/tgao"
                        // ),
                        utils.createTextNode("Sagemaker Jobs: "),

                        utils.createButtonOpenUrl(
                            "SM jobs (regular)",
                            "https://us-east-2.console.aws.amazon.com/sagemaker/home?region=us-east-2#/processing-jobs"
                        ),
                        utils.createButtonOpenUrl(
                            "SM jobs (model training)",
                            "https://us-east-2.console.aws.amazon.com/sagemaker/home?region=us-east-2#/jobs"
                        ),
                        utils.createButtonOpenUrl(
                            "SM job logs (cloudwatch)",
                            "https://us-east-2.console.aws.amazon.com/cloudwatch/home?region=us-east-2#logsV2:log-groups"
                        ),
                    ],

                    // ! S3 buckets
                    [
                        utils.createTextNode("S3 Buckets: "),
                        utils.createButtonOpenUrl(
                            "S3 online-rankers tmp data",
                            "https://us-east-2.console.aws.amazon.com/s3/buckets/online-rankers?region=us-east-2"
                        ),
                        utils.createButtonOpenUrl(
                            "S3 Bloom skills data",
                            "https://us-east-2.console.aws.amazon.com/s3/buckets/sagemaker-us-east-2-532975549164?region=us-east-2"
                        ),
                    ]
                ];
            },
        },

        // ! indeed wiki
        {
            pattern: /^https:\/\/indeed\.atlassian\.net\/wiki.*$/,
            buttonPosition: { top: "20px", left: "750px" }, // Custom position to avoid blocking content
            customButtons: (url, utils) => {
                // Get the matched config for wiki to reuse default logic
                const matchedConfig = url2title.find((config) => config.pattern.test(url));

                // Create default buttons first - need to pass required parameters
                const buttonElements = [
                    utils.createButtonCopyText("url", url),
                ];

                if (matchedConfig) {
                    buttonElements.push(
                        utils.createTextNode("\thref: ", null),
                        utils.createButtonCopyHypertext(`${matchedConfig.title}`, matchedConfig.title, url),
                        utils.createTextNode("\tmd: ", null),
                        utils.createButtonCopyText(`[${matchedConfig.title}](url)`, `[${matchedConfig.title}](${url})`)
                    );
                }

                // Add formatted title button for wiki pages
                try {
                    const pageTitleElement = document.querySelector(CONFIG.WIKI_SELECTORS.PAGE_TITLE);
                    if (pageTitleElement && pageTitleElement.firstChild) {
                        const rawPageTitle = pageTitleElement.firstChild.textContent.trim();
                        const formattedTitle = rawPageTitle.replace(/\s+/g, "-");

                        // Apply cut off logic for display title (but keep full title for copying)
                        const displayTitle =
                            formattedTitle.length > CONFIG.MAX_DISPLAY_LENGTH
                                ? `{${formattedTitle.substring(0, CONFIG.MAX_DISPLAY_LENGTH / 2)}...}`
                                : formattedTitle;

                        buttonElements.push(
                            utils.createButtonCopyText(`[${displayTitle}](url)`, `[${formattedTitle}](${url})`)
                        );
                    }
                } catch (error) {
                    console.error("Error adding formatted wiki title button:", error);
                }

                return buttonElements;
            },
        },

        // ! INFSP deployment group nav — two rows: env switch + other groups
        {
            pattern: /^https:\/\/hub(\.qa)?\.indeed\.tech\/ai-foundry\/infsp\/deployments\/[^/?#]+.*$/,
            customButtons: (url, utils) => {
                const env = getInfspEnv(url);
                const group = getInfspGroup(url);
                if (!group) return [];

                // Row 1: switch env for the SAME group; current env shown as a label.
                const row1 = [];
                // row1.push(utils.createTextNode("环境: ", null));
                ["QA", "PROD"].forEach((e) => {
                    if (e === env) {
                        row1.push(utils.createTextNode(`[${e}]`, null));
                    } else {
                        row1.push(utils.createButtonOpenUrl(e, buildInfspUrl(e, group)));
                    }
                });
                row1.push(utils.createButtonOpenUrl("wiki", "https://indeed.atlassian.net/wiki/spaces/RnR/pages/2561409095/Loading+and+Testing+Butterfly+2.0+Model+in+INFSP"));

                // Row 2: jump to OTHER groups in the SAME env; the current group is skipped.
                // Label shows the alias when set, else the full group name.
                const row2 = [];
                row2.push(utils.createTextNode("groups: ", null));
                getInfspGroups().forEach((entry) => {
                    if (entry.group === group) {
                        // current group — non-clickable chip (marks "you are here", also shows its alias)
                        row2.push(utils.createTextNode(`[${displayInfspName(entry)}] `, null));
                    } else {
                        row2.push(utils.createButtonOpenUrl(displayInfspName(entry), buildInfspUrl(env, entry.group)));
                    }
                });

                // Row 3: edit the group list.
                const row3 = [utils.createButtonFromCallback("⚙ group setup", editInfspGroups)];

                return [row1, row2, row3];
            },
        },
    ];

    // !! Jump button mappings for specific URL patterns
    // When a URL matches a pattern here, these jump buttons will be added to the default buttons
    const jumpButtonMappings = [
        // ! teststats analyze: URL modification buttons (Clean & Reorder, Force Recalculation)
        {
            pattern: /^https:\/\/teststats\.sandbox\.indeed\.net\/analyze\/.*/,
            jumpButtons: (url, utils, textColor, testNameParam) => {
                const cleanUrl = (() => {
                    const urlObj = new URL(url);
                    const allParams = new Map();
                    for (const [key, value] of urlObj.searchParams) {
                        allParams.set(key, value);
                    }
                    allParams.delete('dateRangeTo');
                    allParams.delete('cacheTimeoutOverrideMs');
                    for (const [key, value] of allParams) {
                        if (value === '') allParams.delete(key);
                    }
                    urlObj.search = '';
                    const priorityParams = ['allocationId', 'dateRangeFrom'];
                    for (const param of priorityParams) {
                        if (allParams.has(param)) {
                            urlObj.searchParams.append(param, allParams.get(param));
                            allParams.delete(param);
                        }
                    }
                    for (const [key, value] of allParams) {
                        urlObj.searchParams.append(key, value);
                    }
                    return decodeURIComponent(urlObj.toString());
                })();

                const forceRecalUrl = (() => {
                    const urlObj = new URL(url);
                    urlObj.searchParams.set('cacheTimeoutOverrideMs', '0');
                    return decodeURIComponent(urlObj.toString());
                })();

                return [
                    utils.createButtonFromCallback('Clean & Reorder', () => {
                        window.location.href = cleanUrl;
                    }),
                    utils.createButtonFromCallback('Force Recalculation', () => {
                        window.location.href = forceRecalUrl;
                    }),
                    utils.createButtonOpenUrl(
                        "BF Proctor",
                        `${BASE_URLS.BUTTERFLY_PROCTOR}/${testNameParam}`
                    ),
                    utils.createButtonOpenUrl(
                        "proctor",
                        `${BASE_URLS.PROCTOR}/${testNameParam}`
                    ),
                    utils.createButtonOpenUrl(
                        "testStats",
                        `${BASE_URLS.TESTSTATS}/${testNameParam}`
                    ),
                    utils.createButtonOpenUrl(
                        "PreApply Shadow",
                        `${BASE_URLS.PREAPPLY_SHADOW}`
                    ),
                    utils.createButtonOpenUrl(
                        "PostApply Shadow",
                        `${BASE_URLS.POSTAPPLY_SHADOW}`
                    ),
                    utils.createButtonOpenUrl(
                        "DNH doc",
                        `https://docs.google.com/document/d/1pe1N4ahQFlOpISk42MqVRwrozKwXKvmChk92ycIOfEo/edit?tab=t.0#heading=h.aau7sivwwngd`
                    ),
                    utils.createButtonOpenUrl(
                        "DNH tool",
                        `https://me-core-metrics.sandbox.indeed.net/`
                    ),

                ];
            },
        },

        // ! indeed websites: jump to related indeed pages
        {
            pattern: /^https:\/\/((proctor)|(teststats)|(butterfly))(-v2)?\.sandbox\.indeed\.net.*$/,
            jumpButtons: (url, utils, textColor, testNameParam) => {
                // testNameParam is passed from customParser's rawSegment, or dynamic title as fallback
                // It should contain the raw test name (e.g., idxbutterflylightweightapplymodeltst)

                if (!testNameParam) {
                    return []; // Return empty array if no test name available
                }

                return [
                    utils.createButtonOpenUrl(
                        "BF Proctor",
                        `${BASE_URLS.BUTTERFLY_PROCTOR}/${testNameParam}`
                    ),
                    utils.createButtonOpenUrl(
                        "proctor",
                        `${BASE_URLS.PROCTOR}/${testNameParam}`
                    ),
                    utils.createButtonOpenUrl(
                        "testStats",
                        `${BASE_URLS.TESTSTATS}/${testNameParam}`
                    ),
                    utils.createButtonOpenUrl(
                        "PreApply Shadow",
                        `https://proctor.sandbox.indeed.net/proctor/toggles/view/onlineranking_preapply_shadow_tst`
                    ),
                    utils.createButtonOpenUrl(
                        "PostApply Shadow",
                        `https://proctor.sandbox.indeed.net/proctor/toggles/view/onlineranking_postapply_shadow_tst`
                    ),
                    utils.createButtonOpenUrl(
                        "DNH doc",
                        `https://docs.google.com/document/d/1pe1N4ahQFlOpISk42MqVRwrozKwXKvmChk92ycIOfEo/edit?tab=t.0#heading=h.aau7sivwwngd`
                    ),
                    utils.createButtonOpenUrl(
                        "DNH tool",
                        `https://me-core-metrics.sandbox.indeed.net/`
                    ),
                ];
            },
        },
    ];

    // !! Path segment mapping rules for easy understanding
    const PATH_SEGMENT_MAPPINGS = [
        {
            regex: /^(onlineranking_preapply_shadow_tst)$/,
            replacement: "PreApply",
        },
        {
            regex: /^((idxbutterflyapplymodeltst)|(isbutterflyapplymodeltst))$/,
            replacement: "AsPerSeen",
        },
        {
            regex: /^((idxsjbutterflyctrmodeltst)|(isbutterflyctrmodeltst))$/,
            replacement: "CTR",
        },
        {
            regex: /^((idxsjbutterflyapplycompletemodeltst)|(issjbutterflyapplycompletemodeltst))$/,
            replacement: "AcPerClick",
        },
        {
            regex: /^((idxsjbutterflyapplyperclickedmodeltst)|(issjbutterflyapplyperclickedmodeltst))$/,
            replacement: "AsPerClick",
        },
        {
            regex: /^((idxorgbutterflyqualifiedmodeltst)|(isorgbutterflyqualifiedmodeltst))$/,
            replacement: "Attainability",
        },
        {
            regex: /^((idxbutterflyqualifiedmodeltst)|(isbpbutterflyqualifiedmodeltst))$/,
            replacement: "eQualified",
        },
    ];

    // Base URLs for jump buttons
    const BASE_URLS = {
        BUTTERFLY_PROCTOR: "https://butterfly.sandbox.indeed.net/proctor/jobsearch",
        PROCTOR: "https://proctor.sandbox.indeed.net/proctor/toggles/view",
        TESTSTATS: "https://teststats.sandbox.indeed.net/analyze",
        PREAPPLY_SHADOW: "https://proctor.sandbox.indeed.net/proctor/toggles/view/onlineranking_preapply_shadow_tst",
        POSTAPPLY_SHADOW: "https://proctor.sandbox.indeed.net/proctor/toggles/view/onlineranking_postapply_shadow_tst",
    };

    const inclusionPatterns = [];

    // https://indeed.atlassian.net/browse
    const exclusionPatterns = [
        /^https:\/\/butterfly\.sandbox\.indeed\.net\/(#\/)?model.*$/,
        /^https:\/\/indeed\.atlassian\.net\/browse.*$/,
    ];

    // !! custom url to title mapping
    const url2title = [
        // ! static title
        { pattern: /^https:\/\/code\.corp\.indeed\.com.*$/, title: "code" },
        { pattern: /^https:\/\/app\.datadoghq\.com.*$/, title: "datadog" },

        // ! dynamic title with both fixed and dynamic options
        // ruleSet
        {
            pattern: /^https:\/\/butterfly\.sandbox\.indeed\.net\/(#\/)?ruleSet.*$/,
            title: "RuleSet",
            showFixedTitle: true,
            showDynamicTitle: true,
            customParser: (url) => {
                // Extract rule name from butterfly ruleSet URL
                try {
                    // For URLs like: #/ruleSet/MODEL_CONFIG/JSS_RELEVANT_JOBS/
                    const hashPart = url.split("#")[1] || "";
                    const pathSegments = hashPart.split("/").filter((segment) => segment.length > 0);

                    // Look for the segment after 'ruleSet' and 'MODEL_CONFIG'
                    const ruleSetIndex = pathSegments.indexOf("ruleSet");
                    if (ruleSetIndex >= 0 && ruleSetIndex + 2 < pathSegments.length) {
                        const ruleSegment = pathSegments[ruleSetIndex + 2].split("?")[0]; // Remove query params
                        return ruleSegment; // Don't apply mapping for rule names, return as-is
                    }

                    return null;
                } catch (error) {
                    console.error("Error in butterfly ruleSet custom parser:", error);
                    return null;
                }
            },
        },

        // butterfly proctor
        {
            pattern: /^https:\/\/butterfly\.sandbox\.indeed\.net\/(#\/)?proctor.*$/,
            title: "Butterfly traffic",
            showFixedTitle: false,
            showRawSegment: true,
            showDynamicTitle: true,
            buttonPosition: { top: "-10px", left: "1050px" }, // Custom position to avoid blocking content
            customParser: (url) => {
                // Extract model name from butterfly proctor URL
                const testName = extractTestNameFromButterflyProctor(url);
                return createParserResult(testName);
            },
        },

        // testStats
        {
            pattern: /^https:\/\/teststats\.sandbox\.indeed\.net.*$/,
            title: "testStats",
            showFixedTitle: true,
            showRawSegment: true,
            showDynamicTitle: true,
            customParser: (url) => {
                // Extract model name from teststats URL
                const testName = extractTestNameFromPath(url);
                return createParserResult(testName);
            },
        },

        // proctor
        {
            pattern: /^https:\/\/proctor(-v2)?\.sandbox\.indeed\.net.*$/,
            title: "proctor",
            showFixedTitle: true,
            showRawSegment: true,
            showDynamicTitle: true,
            textColor: "#000000", // black color for proctor
            buttonPosition: { top: "-10px", left: "600px" }, // Custom position to avoid blocking content
            customParser: (url) => {
                // Extract model name from proctor URL
                const testName = extractTestNameFromPath(url);
                return createParserResult(testName);
            },
        },

        // wiki
        {
            pattern: /^https:\/\/indeed\.atlassian\.net\/wiki.*$/,
            title: "wiki",
            showFixedTitle: true,
            showDynamicTitle: true,
            // Note: buttonPosition is defined in customButtonMappings for wiki
            customParser: (url) => {
                // Extract page title from wiki page DOM
                try {
                    const pageTitleElement = document.querySelector(CONFIG.WIKI_SELECTORS.PAGE_TITLE);
                    return pageTitleElement ? pageTitleElement.firstChild.textContent.trim() : null;
                } catch (error) {
                    console.error("Error in wiki custom parser:", error);
                    return null;
                }
            },
        },
    ];

    // Helper function to apply path segment mappings (used in customParser functions)
    function applyPathSegmentMapping(pathSegment) {
        if (!pathSegment) return pathSegment;

        for (const mapping of PATH_SEGMENT_MAPPINGS) {
            if (mapping.regex.test(pathSegment)) {
                return mapping.replacement;
            }
        }

        return pathSegment; // Return original if no mapping found
    }

    // Helper function to extract test name from URL path (last segment)
    function extractTestNameFromPath(url) {
        try {
            const urlObj = new URL(url);
            const pathSegments = urlObj.pathname.split("/").filter((segment) => segment.length > 0);
            return pathSegments.length > 0 ? pathSegments[pathSegments.length - 1].split("?")[0] : null;
        } catch (error) {
            console.error("Error extracting test name from path:", error);
            return null;
        }
    }

    // Helper function to extract test name from butterfly proctor URL (supports hash-based URLs)
    function extractTestNameFromButterflyProctor(url) {
        try {
            // Support both hash-based URLs (#/proctor/...) and regular path URLs (/proctor/...)
            let pathSegments;

            if (url.includes("#")) {
                // For URLs like: #/proctor/jobsearch/idxbutterflyapplymodeltst?q=...
                const hashPart = url.split("#")[1] || "";
                pathSegments = hashPart.split("/").filter((segment) => segment.length > 0);
            } else {
                // For URLs like: /proctor/jobsearch/idxbutterflyapplymodeltst
                const urlObj = new URL(url);
                pathSegments = urlObj.pathname.split("/").filter((segment) => segment.length > 0);
            }

            // Look for the segment after 'proctor'
            const proctorIndex = pathSegments.indexOf("proctor");
            if (proctorIndex >= 0 && proctorIndex + 2 < pathSegments.length) {
                return pathSegments[proctorIndex + 2].split("?")[0]; // Remove query params
            }

            return null;
        } catch (error) {
            console.error("Error extracting test name from butterfly proctor URL:", error);
            return null;
        }
    }

    // Helper function to create parser result with mapped and raw segments
    function createParserResult(testName) {
        if (!testName) return null;
        const mappedSegment = applyPathSegmentMapping(testName);
        return {
            displayTitle: mappedSegment,
            rawSegment: testName,
        };
    }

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
                pathSegmentMappings: PATH_SEGMENT_MAPPINGS,
                jumpButtonMappings,
                inclusionPatterns,
                exclusionPatterns,
            };

            utils.initAddBtn2AnyWebsite(scriptConfig);

            // INFSP hub pages: also expose the group-list editor in the Tampermonkey menu
            if (
                typeof GM_registerMenuCommand === "function" &&
                /hub(\.qa)?\.indeed\.tech/.test(window.location.hostname)
            ) {
                GM_registerMenuCommand("配置 INFSP deployment groups", editInfspGroups);
            }

            // Verbose debugging: log URL/pattern status and periodically re-check the container.
            // Only runs (and only creates the interval) when CONFIG.DEBUG is enabled.
            if (CONFIG.DEBUG) {
                const awsPattern = /^https:\/\/us-east-2\.console\.aws\.amazon\.com\/console\/home\?region=us-east-2.*$/;
                dbg("[AWS Debug] Current URL:", window.location.href);
                dbg("[AWS Debug] AWS pattern matches:", awsPattern.test(window.location.href));
                setInterval(() => {
                    const newUrl = window.location.href;
                    const containerExists = document.getElementById(CONFIG.CONTAINER_ID);
                    dbg("[AWS Debug] Periodic check - URL:", newUrl, "| Pattern matches:", awsPattern.test(newUrl), "| Container exists:", !!containerExists);
                }, 3000);
            }
        } catch (error) {
            console.error("Failed to initialize:", error);
        }
    }

    initScript();
})();

