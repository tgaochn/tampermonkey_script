// utils.js
// https://github.com/tgaochn/tampermonkey_script/raw/refs/heads/master/_utils/utils.js
// version: 0.5.1
// 0.5.1: createButtonFromCallback (and everything built on it - createButtonOpenUrl / createButtonCopyText / ...) now supports middle-click, running the same action; for URL buttons that means opening in a new tab
// 0.5.0: add showToast / copyToClipboard / legacyCopyText; all copy buttons (createButtonCopyText, copyHypertext) now show a 2s auto-dismiss toast of the copied content
// 0.4.0: add generic makeDraggable / createDraggableButton / createInputDialog helpers; makeDraggable supports drag handles / ignoreSelector; addBtn2AnyWebsite reuses it (single drag impl); copyHypertext uses navigator.clipboard; add createDraggableButtonGroup (floating draggable + foldable + multi-button toolbar)
(function (window) {
    "use strict";

    console.log("Utils script starting to load");
    const utils = {};
    console.log("utils object created");

    /* !! -------------------------------------------------------------------------- */
    /*                     !! Internal functions - not exposed                       */
    /* !! -------------------------------------------------------------------------- */
    function setSelection(input) {
        const range = document.createRange();
        range.selectNodeContents(input);
        range.collapse(false);
        const sel = window.getSelection();
        if (sel) {
            sel.removeAllRanges();
            sel.addRange(range);
        }
    }

    // claude need <p></p> tags to format the long string into multiple lines
    function claudeLongStringProcessor(longString) {
        let lines = longString.split("\n");
        let formattedLines = lines.map((line) => `<p>${line}</p>`);
        return formattedLines.join("");
    }

    // For Gemini, we'll assume for now it handles plain text with newlines.
    // This might need adjustment based on actual behavior.
    function geminiLongStringProcessor(longString) {
        return longString;
    }

    function sendEnterKey(element) {
        const enterKeyEvent = new KeyboardEvent("keydown", {
            bubbles: true,
            cancelable: true,
            key: "Enter",
            code: "Enter",
            keyCode: 13,
            which: 13,
        });
        element.focus();
        element.dispatchEvent(enterKeyEvent);
    }

    /* !! -------------------------------------------------------------------------- */
    /*                            !! Exposed functions - buttons related             */
    /* !! -------------------------------------------------------------------------- */
    // size: "normal" (default) or "sm" (compact inline buttons)
    utils.setBtnStyle = function (btn, size = "normal") {
        const FLASH_MS = 1000;
        let normalBg, hoverBg, clickedBg, setBg;

        if (size === "sm") {
            normalBg = "#607D8B";
            hoverBg = "#455A64";
            clickedBg = "#90A4AE";
            const smStyles = {
                "background": normalBg,
                "color": "white",
                "border": "none",
                "border-radius": "3px",
                "cursor": "pointer",
                "padding": "0 3px",
                "font-size": "10px",
                "line-height": "1.4",
            };
            Object.entries(smStyles).forEach(([prop, val]) => {
                btn.style.setProperty(prop, val, "important");
            });
            setBg = (val) => btn.style.setProperty("background", val, "important");
        } else {
            normalBg = "#009688";
            hoverBg = "#00796B";
            clickedBg = "#4DB6AC";
            btn.style.backgroundColor = normalBg;
            btn.style.color = "white";
            btn.style.padding = "0 5px";
            btn.style.fontSize = "14px";
            btn.style.border = "1px solid #ccc";
            btn.style.borderRadius = "4px";
            btn.style.cursor = "pointer";
            btn.style.outline = "none";
            btn.style.boxSizing = "border-box";
            setBg = (val) => { btn.style.backgroundColor = val; };
        }

        btn.addEventListener("mouseenter", () => { if (!btn.dataset.flashing) setBg(hoverBg); });
        btn.addEventListener("mouseleave", () => { if (!btn.dataset.flashing) setBg(normalBg); });
        btn.addEventListener("click", () => {
            btn.dataset.flashing = "1";
            setBg(clickedBg);
            setTimeout(() => { delete btn.dataset.flashing; setBg(normalBg); }, FLASH_MS);
        });

        return btn;
    };

    // ! toast notification: 右上角短暂提示, duration ms 后自动淡出消失 (默认 2000ms)。
    // 多个 toast 会在同一个容器里堆叠。message 支持多行 (保留换行)。
    utils.showToast = function (message, duration = 2000) {
        const CONTAINER_ID = "utils-toast-container";
        let container = document.getElementById(CONTAINER_ID);
        if (!container) {
            container = document.createElement("div");
            container.id = CONTAINER_ID;
            container.style.cssText =
                "position:fixed;top:16px;right:16px;z-index:2147483647;" +
                "display:flex;flex-direction:column;gap:8px;pointer-events:none;";
            document.body.appendChild(container);
        }

        const toast = document.createElement("div");
        toast.textContent = message;
        toast.style.cssText =
            "background:rgba(33,33,33,0.95);color:#fff;padding:10px 14px;border-radius:6px;" +
            "box-shadow:0 4px 12px rgba(0,0,0,0.3);font-family:Arial,sans-serif;font-size:13px;" +
            "max-width:420px;max-height:240px;overflow:auto;white-space:pre-wrap;word-break:break-all;" +
            "opacity:0;transform:translateX(30px);transition:opacity .2s ease,transform .2s ease;";
        container.appendChild(toast);

        // 下一帧触发进入动画
        requestAnimationFrame(() => {
            toast.style.opacity = "1";
            toast.style.transform = "translateX(0)";
        });

        setTimeout(() => {
            toast.style.opacity = "0";
            toast.style.transform = "translateX(30px)";
            setTimeout(() => {
                if (toast.parentNode) toast.parentNode.removeChild(toast);
                if (container && !container.childNodes.length && container.parentNode) {
                    container.parentNode.removeChild(container);
                }
            }, 200);
        }, duration);

        return toast;
    };

    // Legacy fallback: 用隐藏 textarea + execCommand("copy") 复制纯文本
    utils.legacyCopyText = function (str) {
        try {
            const ta = document.createElement("textarea");
            ta.value = str;
            ta.style.position = "fixed";
            ta.style.left = "-9999px";
            document.body.appendChild(ta);
            ta.focus();
            ta.select();
            document.execCommand("copy");
            document.body.removeChild(ta);
        } catch (e) {
            console.error("legacyCopyText failed:", e);
        }
    };

    // ! 复制纯文本到剪贴板, 复制后默认弹一个 toast 显示复制内容。
    // options: { toast=true 是否提示, label="Copied" 提示前缀, duration=2000 提示时长 }
    utils.copyToClipboard = function (text, options = {}) {
        const { toast = true, label = "Copied", duration = 2000 } = options;
        const str = String(text);
        const notify = () => {
            if (toast) utils.showToast(label + ":\n" + str, duration);
        };

        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(str).then(notify, (err) => {
                console.error("copyToClipboard writeText failed, trying legacy:", err);
                utils.legacyCopyText(str);
                notify(); // 仍然提示, 让用户看到内容
            });
        } else {
            utils.legacyCopyText(str);
            notify();
        }
    };

    // ! button behaviors
    // Copy a hyperlink as rich text so it pastes as a real link (e.g. into Docs/email).
    // Uses the async Clipboard API (writes both text/html and text/plain flavors) and
    // falls back to the legacy selection + execCommand("copy") path when unavailable.
    utils.copyHypertext = function (text, url, leftPart = "", rightPart = "") {
        // Build the fragment via DOM so `text`/`url` are safely escaped
        const hyperlinkElem = document.createElement("a");
        hyperlinkElem.textContent = text;
        hyperlinkElem.href = url;

        const containerElem = document.createElement("span");
        containerElem.appendChild(document.createTextNode(leftPart));
        containerElem.appendChild(hyperlinkElem);
        containerElem.appendChild(document.createTextNode(rightPart));

        const html = containerElem.innerHTML;
        const plain = containerElem.textContent;

        // 复制成功后提示复制的 (纯文本) 内容
        const toastPlain = () => utils.showToast("Copied:\n" + plain);

        // Legacy fallback: off-screen selection + execCommand
        const legacyCopy = () => {
            containerElem.style.position = "absolute";
            containerElem.style.left = "-9999px";
            document.body.appendChild(containerElem);

            const range = document.createRange();
            range.selectNode(containerElem);
            const selection = window.getSelection();
            selection.removeAllRanges();
            selection.addRange(range);
            try {
                document.execCommand("copy");
            } catch (e) {
                console.error("copyHypertext execCommand fallback failed:", e);
            }
            selection.removeAllRanges();
            document.body.removeChild(containerElem);
            toastPlain();
        };

        // Modern path: write rich (text/html) + plain (text/plain) flavors
        if (navigator.clipboard && typeof window.ClipboardItem === "function") {
            try {
                const item = new window.ClipboardItem({
                    "text/html": new Blob([html], { type: "text/html" }),
                    "text/plain": new Blob([plain], { type: "text/plain" }),
                });
                navigator.clipboard.write([item]).then(toastPlain, (err) => {
                    console.error("clipboard.write failed, falling back to execCommand:", err);
                    legacyCopy();
                });
                return;
            } catch (err) {
                console.error("ClipboardItem unavailable, falling back to execCommand:", err);
            }
        }
        legacyCopy();
    };

    // ! create buttons
    utils.createButtonFromCallback = function (btnText, callbackFunc, size = "normal") {
        let button = document.createElement("button");
        button = utils.setBtnStyle(button, size);
        button.innerHTML = btnText;
        if (size === "sm") {
            button.onclick = (e) => {
                e.preventDefault();
                e.stopPropagation();
                callbackFunc(e);
            };
        } else {
            button.onclick = callbackFunc;
        }
        // Middle-click support: run the same action. For URL buttons (createButtonOpenUrl)
        // the action is window.open, so middle-click opens in a new tab. preventDefault on
        // mousedown suppresses the browser's middle-click autoscroll.
        button.addEventListener("mousedown", (e) => {
            if (e.button === 1) {
                e.preventDefault();
                e.stopPropagation();
                callbackFunc(e);
            }
        });
        return button;
    };

    utils.createButtonFromPromptKey = function (
        inputBoxElement,
        prompts,
        promptKey,
        inputProcessorType = "claude",
        mode = "replace"
    ) {
        console.log(
            `[createButtonFromPromptKey] Called with: promptKey=${promptKey}, inputProcessorType=${inputProcessorType}, mode=${mode}`
        );

        const button = document.createElement("button");
        utils.setBtnStyle(button);
        button.textContent = prompts[promptKey].btnNm;
        button.onclick = () => {
            const inputNewCont = prompts[promptKey].prompt;
            if (inputBoxElement && inputBoxElement instanceof HTMLElement) {
                let processedInput = "";
                let useTextContent = false;

                if (inputProcessorType === "claude") {
                    processedInput = claudeLongStringProcessor(inputNewCont);
                } else if (inputProcessorType === "gemini") {
                    processedInput = geminiLongStringProcessor(inputNewCont);
                    useTextContent = true;
                } else {
                    processedInput = inputNewCont;
                }
                console.log(
                    `[createButtonFromPromptKey] processorType: ${inputProcessorType}, useTextContent: ${useTextContent}, processedInput: "${processedInput.substring(
                        0,
                        50
                    )}..."`
                );

                if (mode === "append") {
                    if (useTextContent) {
                        console.log("[createButtonFromPromptKey] Append mode: using textContent for Gemini");
                        const currentContent = inputBoxElement.textContent || "";
                        inputBoxElement.textContent = currentContent + processedInput;
                    } else {
                        console.log("[createButtonFromPromptKey] Append mode: using innerHTML for Claude/default");
                        const currentContent = inputBoxElement.innerHTML;
                        inputBoxElement.innerHTML = currentContent + processedInput;
                    }
                } else {
                    // Replace existing content
                    if (useTextContent) {
                        console.log("[createButtonFromPromptKey] Replace mode: using textContent for Gemini");
                        inputBoxElement.textContent = processedInput;
                    } else {
                        console.log("[createButtonFromPromptKey] Replace mode: using innerHTML for Claude/default");
                        inputBoxElement.innerHTML = processedInput;
                    }
                }
                setSelection(inputBoxElement);
            }

            if (prompts[promptKey].sendOutPrompt) {
                setTimeout(() => {
                    sendEnterKey(inputBoxElement);
                }, 1000);
            }
        };
        return button;
    };

    utils.createTextNode = function (btnText, options = {}) {
        // Handle null/undefined options
        if (!options) {
            options = {};
        }

        // Handle backward compatibility: if second parameter is a string, treat it as color
        if (typeof options === "string") {
            options = { color: options };
        }

        const { color, fontSize, fontWeight, fontStyle, textDecoration } = options;

        // If no styling options provided, return plain text node
        if (!color && !fontSize && !fontWeight && !fontStyle && !textDecoration) {
            return document.createTextNode(btnText);
        }

        // Create a span element to apply styling
        const span = document.createElement("span");
        span.textContent = btnText;

        // Apply styling options
        if (color) span.style.color = color;
        if (fontSize) span.style.fontSize = fontSize;
        if (fontWeight) span.style.fontWeight = fontWeight;
        if (fontStyle) span.style.fontStyle = fontStyle;
        if (textDecoration) span.style.textDecoration = textDecoration;

        return span;
    };

    utils.createButtonCopyText = function (btnText, copyText, size = "normal") {
        return utils.createButtonFromCallback(btnText, () => {
            utils.copyToClipboard(copyText);
        }, size);
    };

    utils.createButtonCopyHypertext = function (btnText, pageTitle, curURL, size = "normal") {
        return utils.createButtonFromCallback(btnText, () => {
            utils.copyHypertext(pageTitle, curURL);
        }, size);
    };

    utils.createButtonOpenUrl = function (btnText, targetUrl, size = "normal") {
        return utils.createButtonFromCallback(btnText, () => {
            window.open(targetUrl);
        }, size);
    };

    // ! create button containers
    utils.createButtonContainer = function () {
        const container = document.createElement("div");
        container.style.display = "flex";
        container.style.flexWrap = "wrap";
        container.style.justifyContent = "flex-start";
        container.style.marginTop = "10px";
        container.style.gap = "5px";
        return container;
    };

    utils.createButtonContainerFromJson = function (
        inputBoxElement,
        prompts,
        inputProcessorType = "claude",
        mode = "replace"
    ) {
        const buttonContainer = utils.createButtonContainer();
        for (const promptKey in prompts) {
            buttonContainer.append(
                utils.createButtonFromPromptKey(inputBoxElement, prompts, promptKey, inputProcessorType, mode)
            );
        }
        return buttonContainer;
    };

    // ! add buttons and containers to the page
    utils.addFixedPosContainerToPage = function (container, { top, left }) {
        document.body.appendChild(container);
        container.style.position = "fixed";
        container.style.zIndex = "1000";
        container.style.top = top;
        container.style.left = left;
    };

    utils.addContainerNextToElement1 = function (container, element) {
        element.parentNode.insertBefore(container, element.parentNode.nextSibling);
    };

    utils.addContainerNextToElement2 = function (container, element) {
        element.parentNode.insertBefore(container, element.nextSibling);
    };

    // ! helper functions
    utils.findBestMatch = function (url, patterns) {
        for (const { pattern, title } of patterns) {
            if (pattern.test(url)) {
                return title;
            }
        }
        return "link";
    };

    utils.convertTextToLinks = function (node, patterns) {
        if (node.nodeType === Node.TEXT_NODE) {
            let shouldReplace = false;
            let html = node.textContent;

            patterns.forEach(({ regex, urlTemplate }) => {
                if (regex.test(html)) {
                    shouldReplace = true;
                    html = html.replace(regex, (match, p1) => {
                        const url = urlTemplate.replace("$1", p1);
                        return `<a href="${url}">${match}</a>`;
                    });
                }
            });

            if (shouldReplace) {
                const span = document.createElement("span");
                span.innerHTML = html;
                node.parentNode.replaceChild(span, node);
            }
        } else if (
            node.nodeType === Node.ELEMENT_NODE &&
            !["SCRIPT", "STYLE", "TEXTAREA", "A"].includes(node.tagName)
        ) {
            Array.from(node.childNodes).forEach((child) => utils.convertTextToLinks(child, patterns));
        }
    };

    /* !! -------------------------------------------------------------------------- */
    /*                   !! Exposed functions - draggable button & dialog            */
    /* !! -------------------------------------------------------------------------- */

    // Default localStorage-backed storage adapter for persisting position.
    // Values are JSON-serializable objects. Callers can pass a custom adapter
    // (e.g. one backed by GM_getValue/GM_setValue) via the `storage` option.
    const localStorageAdapter = {
        get(key) {
            try {
                const raw = localStorage.getItem(key);
                return raw ? JSON.parse(raw) : null;
            } catch (e) {
                console.error("localStorageAdapter.get failed:", e);
                return null;
            }
        },
        set(key, value) {
            try {
                localStorage.setItem(key, JSON.stringify(value));
            } catch (e) {
                console.error("localStorageAdapter.set failed:", e);
            }
        },
    };

    // Clamp {left, top} so an element stays fully inside the viewport
    utils.clampToViewport = function (left, top, el) {
        const maxLeft = Math.max(0, window.innerWidth - el.offsetWidth);
        const maxTop = Math.max(0, window.innerHeight - el.offsetHeight);
        return {
            left: Math.max(0, Math.min(left, maxLeft)),
            top: Math.max(0, Math.min(top, maxTop)),
        };
    };

    // Resolve a default-position spec into {left, top} px for an (already-rendered) element.
    // spec: "top-center" (default) | "center" | {left, top} | function(el) => {left, top}
    function resolveDefaultPosition(el, spec) {
        if (typeof spec === "function") return spec(el);
        if (spec && typeof spec === "object") return { left: spec.left, top: spec.top };
        const centerLeft = (window.innerWidth - el.offsetWidth) / 2;
        if (spec === "center") {
            return { left: centerLeft, top: (window.innerHeight - el.offsetHeight) / 2 };
        }
        return { left: centerLeft, top: 10 }; // "top-center"
    }

    // Make an existing element draggable via the mouse.
    // options:
    //   handle:         element that receives the mousedown listener (default: el itself)
    //   threshold:      px moved before it counts as a drag, not a click (default 4)
    //   clamp:          keep the element inside the viewport while dragging (default true)
    //   onDragEnd:      ({left, top}) => void, called once after a real drag ends
    //   suppressClick:  swallow the click that ends a drag so it won't trigger onclick (default true)
    //   ignoreSelector: CSS selector; a mousedown on a matching element does NOT start a
    //                   drag (so clicks on real buttons/links still work), UNLESS that element
    //                   is flagged as a drag handle via dragHandleProp
    //   dragHandleProp: property name marking an element as a drag handle (default "_isDragHandle")
    // returns { wasDragged: () => boolean }
    utils.makeDraggable = function (el, options = {}) {
        const {
            handle = el,
            threshold = 4,
            clamp = true,
            onDragEnd = null,
            suppressClick = true,
            ignoreSelector = null,
            dragHandleProp = "_isDragHandle",
        } = options;

        let dragging = false;
        let moved = false;
        let startX = 0;
        let startY = 0;
        let startLeft = 0;
        let startTop = 0;

        handle.addEventListener("mousedown", (e) => {
            if (e.button !== 0) return;
            // Don't hijack mousedowns on interactive elements unless they're drag handles
            if (ignoreSelector) {
                const interactive = e.target.closest(ignoreSelector);
                if (interactive && !interactive[dragHandleProp]) return;
            }
            dragging = true;
            moved = false;
            startX = e.clientX;
            startY = e.clientY;
            const rect = el.getBoundingClientRect();
            startLeft = rect.left;
            startTop = rect.top;
            e.preventDefault();
        });

        document.addEventListener("mousemove", (e) => {
            if (!dragging) return;
            const dx = e.clientX - startX;
            const dy = e.clientY - startY;
            if (!moved && Math.abs(dx) < threshold && Math.abs(dy) < threshold) return;
            moved = true;
            let left = startLeft + dx;
            let top = startTop + dy;
            if (clamp) {
                const c = utils.clampToViewport(left, top, el);
                left = c.left;
                top = c.top;
            }
            el.style.left = left + "px";
            el.style.top = top + "px";
        });

        document.addEventListener("mouseup", () => {
            if (!dragging) return;
            dragging = false;
            if (moved && onDragEnd) {
                onDragEnd({ left: parseFloat(el.style.left), top: parseFloat(el.style.top) });
            }
        });

        if (suppressClick) {
            el.addEventListener(
                "click",
                (e) => {
                    if (moved) {
                        e.stopPropagation();
                        e.preventDefault();
                        moved = false;
                    }
                },
                true
            );
        }

        return { wasDragged: () => moved };
    };

    // Create a floating, draggable button. Appends it to <body>, positions it
    // (persisted position if available, else `defaultPosition`), and wires up dragging.
    // options:
    //   id:               element id; if a button with this id already exists it is returned as-is
    //   text:             button label
    //   onClick:          click handler (not fired at the end of a drag)
    //   storageKey:       key under which to persist {left, top}; omit to disable persistence
    //   storage:          storage adapter { get(key), set(key, value) } (default: localStorage)
    //   defaultPosition:  "top-center" (default) | "center" | {left, top} | fn(el)
    //   threshold:        drag threshold px (default 4)
    //   background/hoverBackground: colors (default teal)
    //   styleOverrides:   object of camelCase style props applied after the defaults
    // returns the button element
    utils.createDraggableButton = function (options = {}) {
        const {
            id,
            text = "Button",
            onClick = null,
            storageKey = null,
            storage = localStorageAdapter,
            defaultPosition = "top-center",
            threshold = 4,
            background = "#009688",
            hoverBackground = "#00796b",
            styleOverrides = {},
        } = options;

        if (id) {
            const existing = document.getElementById(id);
            if (existing) return existing;
        }

        const button = document.createElement("button");
        if (id) button.id = id;
        button.textContent = text;
        button.style.cssText = `
            position: fixed;
            z-index: 9999;
            padding: 10px 16px;
            background: ${background};
            color: white;
            border: none;
            border-radius: 4px;
            cursor: move;
            font-size: 14px;
            font-weight: bold;
            box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
            user-select: none;
        `;
        Object.assign(button.style, styleOverrides);

        button.addEventListener("mouseenter", () => { button.style.background = hoverBackground; });
        button.addEventListener("mouseleave", () => { button.style.background = background; });
        if (onClick) button.onclick = onClick;

        document.body.appendChild(button);

        // Position: persisted (if valid) else default, both clamped to the viewport.
        // Must run after append so offsetWidth/offsetHeight are measurable.
        const saved = storageKey ? storage.get(storageKey) : null;
        const target =
            saved && Number.isFinite(saved.left) && Number.isFinite(saved.top)
                ? saved
                : resolveDefaultPosition(button, defaultPosition);
        const initial = utils.clampToViewport(target.left, target.top, button);
        button.style.left = initial.left + "px";
        button.style.top = initial.top + "px";

        utils.makeDraggable(button, {
            threshold,
            onDragEnd: storageKey ? (pos) => storage.set(storageKey, pos) : null,
        });

        return button;
    };

    // Generic modal input dialog: a title, description, single-line input, error
    // line, optional extra content, and a configurable row of buttons. Fire-and-forget;
    // each button defines its own behavior via onClick(api, btn).
    // options:
    //   title, description, placeholder, initialValue
    //   width:            dialog width (default "600px")
    //   extraContent:     optional DOM node inserted between the error line and the buttons
    //   escToCancel:      close on Esc (default true)
    //   backdropToCancel: close on backdrop click (default true)
    //   enterButton:      label of the button clicked on Enter (default: the last button)
    //   buttons: [{ label, kind, background, color, onClick(api, btn) }]
    //       kind: "primary"(teal) | "accent"(blue) | "secondary"(orange) | "cancel"(grey)
    //   styleOverrides:   { modal, dialog, input, error, title, description, buttonRow } (cssText strings)
    // api passed to onClick: { value(), rawValue(), input, showError(msg), clearError(), close(), modal, dialog }
    // returns { modal, dialog, input, close }
    utils.createInputDialog = function (options = {}) {
        const {
            title = "",
            description = "",
            placeholder = "",
            initialValue = "",
            width = "600px",
            extraContent = null,
            escToCancel = true,
            backdropToCancel = true,
            enterButton = null,
            buttons = [],
            styleOverrides = {},
        } = options;

        const KIND_BG = { primary: "#009688", accent: "#2196F3", secondary: "#FF9800", cancel: "#e0e0e0" };
        const KIND_COLOR = { primary: "white", accent: "white", secondary: "white", cancel: "#333" };

        const modal = document.createElement("div");
        modal.style.cssText =
            styleOverrides.modal ||
            `
                position: fixed;
                top: 0;
                left: 0;
                width: 100%;
                height: 100%;
                background: rgba(0, 0, 0, 0.5);
                display: flex;
                justify-content: center;
                align-items: center;
                z-index: 10000;
            `;

        const dialog = document.createElement("div");
        dialog.style.cssText =
            styleOverrides.dialog ||
            `
                background: white;
                padding: 20px;
                border-radius: 8px;
                width: ${width};
                max-width: 90%;
            `;

        const titleEl = document.createElement("h3");
        titleEl.textContent = title;
        titleEl.style.cssText = styleOverrides.title || "margin-bottom:15px;";

        const descEl = document.createElement("p");
        descEl.textContent = description;
        descEl.style.cssText = styleOverrides.description || "margin-bottom:15px;color:#666;font-size:14px;";

        const input = document.createElement("input");
        input.type = "text";
        input.placeholder = placeholder;
        input.value = initialValue;
        input.style.cssText =
            styleOverrides.input ||
            `
                width: 100%;
                padding: 8px;
                margin-bottom: 15px;
                border: 1px solid #ccc;
                border-radius: 4px;
                font-family: monospace;
                font-size: 14px;
                box-sizing: border-box;
            `;

        const errorEl = document.createElement("div");
        errorEl.style.cssText =
            styleOverrides.error || "color:red;font-size:12px;margin-bottom:15px;min-height:20px;display:none;";

        const buttonRow = document.createElement("div");
        buttonRow.style.cssText = styleOverrides.buttonRow || "display:flex;justify-content:flex-end;gap:10px;";

        function close() {
            modal.remove();
        }

        const api = {
            value: () => input.value.trim(),
            rawValue: () => input.value,
            input,
            showError: (msg) => {
                errorEl.textContent = msg;
                errorEl.style.display = "block";
            },
            clearError: () => {
                errorEl.style.display = "none";
            },
            close,
            modal,
            dialog,
        };

        let enterBtnEl = null;
        buttons.forEach((cfg) => {
            const btn = document.createElement("button");
            btn.textContent = cfg.label;
            const bg = cfg.background || KIND_BG[cfg.kind] || KIND_BG.primary;
            const color = cfg.color || KIND_COLOR[cfg.kind] || "white";
            btn.style.cssText = `
                padding: 8px 16px;
                background: ${bg};
                color: ${color};
                border: none;
                border-radius: 4px;
                cursor: pointer;
                font-size: 14px;
            `;
            btn.onclick = () => {
                if (cfg.onClick) cfg.onClick(api, btn);
            };
            if (enterButton && cfg.label === enterButton) enterBtnEl = btn;
            buttonRow.appendChild(btn);
        });
        if (!enterBtnEl) enterBtnEl = buttonRow.lastElementChild; // default Enter target

        input.addEventListener("keydown", (e) => {
            if (e.key === "Enter") {
                if (enterBtnEl) enterBtnEl.click();
            } else if (e.key === "Escape" && escToCancel) {
                close();
            }
        });

        if (backdropToCancel) {
            modal.onclick = (e) => {
                if (e.target === modal) close();
            };
        }

        dialog.appendChild(titleEl);
        if (description) dialog.appendChild(descEl);
        dialog.appendChild(input);
        dialog.appendChild(errorEl);
        if (extraContent) dialog.appendChild(extraContent);
        dialog.appendChild(buttonRow);
        modal.appendChild(dialog);
        document.body.appendChild(modal);

        input.focus();

        return { modal, dialog, input, close };
    };

    // Create a floating, draggable, optionally-foldable button group (a small toolbar).
    // A toggle on the left folds/unfolds the row of buttons; both the position and the
    // fold state are persisted through the storage adapter. Reuses makeDraggable, so
    // dragging works from the toggle (a drag handle) or empty space, while clicks on the
    // real buttons pass through.
    // options:
    //   id:              container element id (dedupe: returns existing if present)
    //   buttons:         array of HTMLElement, or {label, onClick, title, background, hoverBackground}
    //   foldable:        show the fold toggle (default true)
    //   folded:          initial fold state when nothing is persisted (default false)
    //   orientation:     "row" (default) or "column" for the button area
    //   gap:             gap between buttons (default "4px")
    //   storageKey:      key to persist {left, top}
    //   foldStorageKey:  key to persist fold state (default `${storageKey||id}_folded`)
    //   storage:         adapter { get(key), set(key, value) } (default localStorage)
    //   defaultPosition: "top-center" (default) | "center" | {left, top} | fn(el)
    //   threshold, clamp: forwarded to makeDraggable
    //   background/hoverBackground: default colors for {label, onClick} button descriptors
    // returns { container, toggle, setFolded }
    utils.createDraggableButtonGroup = function (options = {}) {
        const {
            id,
            buttons = [],
            foldable = true,
            folded = false,
            orientation = "row",
            gap = "4px",
            storageKey = null,
            foldStorageKey = storageKey ? `${storageKey}_folded` : (id ? `${id}_folded` : null),
            storage = localStorageAdapter,
            defaultPosition = "top-center",
            threshold = 4,
            clamp = true,
            background = "#009688",
            hoverBackground = "#00796b",
        } = options;

        if (id) {
            const existing = document.getElementById(id);
            if (existing) return { container: existing, toggle: null, setFolded: () => {} };
        }

        // Outer floating container: [toggle][button area]
        const container = document.createElement("div");
        if (id) container.id = id;
        container.style.cssText = `
            position: fixed;
            z-index: 9999;
            display: flex;
            flex-direction: row;
            align-items: flex-start;
            gap: 4px;
        `;

        // Button area
        const area = document.createElement("div");
        area.style.cssText = `
            display: flex;
            flex-direction: ${orientation};
            flex-wrap: wrap;
            gap: ${gap};
        `;

        // Build a button from a plain descriptor (or pass through an existing element)
        const buildBtn = (b) => {
            if (b instanceof HTMLElement) return b;
            const btn = document.createElement("button");
            btn.textContent = b.label;
            if (b.title) btn.title = b.title;
            const bg = b.background || background;
            const hbg = b.hoverBackground || hoverBackground;
            btn.style.cssText = `
                padding: 10px 16px;
                background: ${bg};
                color: white;
                border: none;
                border-radius: 4px;
                cursor: pointer;
                font-size: 14px;
                font-weight: bold;
                box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
                user-select: none;
                white-space: nowrap;
            `;
            btn.addEventListener("mouseenter", () => { btn.style.background = hbg; });
            btn.addEventListener("mouseleave", () => { btn.style.background = bg; });
            if (b.onClick) btn.onclick = b.onClick;
            return btn;
        };

        buttons.forEach((b) => area.appendChild(buildBtn(b)));

        // Fold toggle (also acts as a drag handle)
        let toggle = null;
        const applyFold = (isFolded) => {
            area.style.display = isFolded ? "none" : "flex";
            if (toggle) {
                toggle.textContent = isFolded ? "▶" : "▼";
                toggle.title = isFolded ? "Show" : "Hide";
            }
        };
        const setFolded = (isFolded) => {
            applyFold(isFolded);
            if (foldStorageKey) storage.set(foldStorageKey, isFolded);
        };

        if (foldable) {
            toggle = document.createElement("button");
            toggle._isDragHandle = true; // allow dragging the toolbar by its toggle
            toggle.style.cssText = `
                background: #607D8B;
                color: white;
                border: none;
                border-radius: 4px;
                cursor: move;
                padding: 10px 8px;
                font-size: 12px;
                line-height: 1;
                flex-shrink: 0;
                box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
                user-select: none;
            `;
            // makeDraggable's suppressClick swallows the click that ends a drag,
            // so dragging by the toggle won't also toggle the fold state.
            toggle.addEventListener("click", () => {
                setFolded(area.style.display !== "none");
            });
            container.appendChild(toggle);
        }

        container.appendChild(area);
        document.body.appendChild(container);

        // Initial fold state (persisted value overrides the `folded` default)
        const savedFold = foldStorageKey ? storage.get(foldStorageKey) : null;
        applyFold(typeof savedFold === "boolean" ? savedFold : folded);

        // Position: persisted (if valid) else default, clamped to the viewport.
        // Must run after append so offsetWidth/offsetHeight are measurable.
        const savedPos = storageKey ? storage.get(storageKey) : null;
        const target =
            savedPos && Number.isFinite(savedPos.left) && Number.isFinite(savedPos.top)
                ? savedPos
                : resolveDefaultPosition(container, defaultPosition);
        const initial = utils.clampToViewport(target.left, target.top, container);
        container.style.left = initial.left + "px";
        container.style.top = initial.top + "px";

        // Drag from toggle (handle) or empty space; clicks on real buttons pass through
        utils.makeDraggable(container, {
            threshold,
            clamp,
            ignoreSelector: "button, a, input, select, textarea",
            onDragEnd: storageKey ? (pos) => storage.set(storageKey, pos) : null,
        });

        return { container, toggle, setFolded };
    };

    /* !! -------------------------------------------------------------------------- */
    /*                            !! Exposed functions - storage related             */
    /* !! -------------------------------------------------------------------------- */

    // ! 脚本外部存储变量的编辑框: 支持多行文本
    utils.createMultilineDialog = function (title, currentData, placeholder, dataType = "array") {
        return new Promise((resolve) => {
            // Create modal container
            const modal = document.createElement("div");
            modal.style.cssText = `
                position: fixed;
                top: 0;
                left: 0;
                width: 100%;
                height: 100%;
                background: rgba(0, 0, 0, 0.5);
                display: flex;
                justify-content: center;
                align-items: center;
                z-index: 10000;
            `;

            // Create dialog box
            const dialog = document.createElement("div");
            dialog.style.cssText = `
                background: white;
                padding: 20px;
                border-radius: 8px;
                width: 500px;
                max-width: 90%;
            `;

            // Add title
            const titleElement = document.createElement("h3");
            titleElement.textContent = title;
            titleElement.style.marginBottom = "15px";

            // Add textarea
            const textarea = document.createElement("textarea");
            textarea.placeholder = placeholder;
            textarea.style.cssText = `
                width: 100%;
                height: 200px;
                margin-bottom: 15px;
                padding: 8px;
                border: 1px solid #ccc;
                border-radius: 4px;
                resize: vertical;
                font-family: monospace;
            `;

            // Format the initial content based on data type
            if (dataType === "array") {
                textarea.value = Array.isArray(currentData)
                    ? currentData.map((item) => JSON.stringify(item)).join("\n")
                    : String(currentData);
            } else if (dataType === "object") {
                textarea.value = JSON.stringify(currentData, null, 2);
            } else {
                textarea.value = String(currentData);
            }

            // Add buttons
            const buttonContainer = document.createElement("div");
            buttonContainer.style.cssText = `
                display: flex;
                justify-content: flex-end;
                gap: 10px;
            `;

            const saveButton = document.createElement("button");
            saveButton.textContent = "Save";
            saveButton.style.cssText = `
                padding: 8px 16px;
                background: #fb7299;
                color: white;
                border: none;
                border-radius: 4px;
                cursor: pointer;
            `;

            const cancelButton = document.createElement("button");
            cancelButton.textContent = "Cancel";
            cancelButton.style.cssText = `
                padding: 8px 16px;
                background: #e0e0e0;
                border: none;
                border-radius: 4px;
                cursor: pointer;
            `;

            // Parse content based on data type
            function parseContent(content) {
                try {
                    if (dataType === "array") {
                        return content
                            .split("\n")
                            .map((line) => line.trim())
                            .filter((line) => line)
                            .map((line) => {
                                try {
                                    return JSON.parse(line);
                                } catch {
                                    return line;
                                }
                            });
                    } else if (dataType === "object") {
                        return JSON.parse(content);
                    }
                    return content;
                } catch (e) {
                    console.error("Parsing error:", e);
                    throw e;
                }
            }

            function handleSave() {
                try {
                    const value = parseContent(textarea.value);
                    modal.remove();
                    resolve(value);
                } catch (e) {
                    alert("Invalid format. Please check your input.");
                }
            }

            function handleCancel() {
                modal.remove();
                resolve(null);
            }

            saveButton.onclick = handleSave;
            cancelButton.onclick = handleCancel;

            // Close on background click
            modal.onclick = (e) => {
                if (e.target === modal) {
                    handleCancel();
                }
            };

            // Assemble and show dialog
            buttonContainer.appendChild(cancelButton);
            buttonContainer.appendChild(saveButton);
            dialog.appendChild(titleElement);
            dialog.appendChild(textarea);
            dialog.appendChild(buttonContainer);
            modal.appendChild(dialog);
            document.body.appendChild(modal);

            // Focus textarea
            textarea.focus();
        });
    };

    utils.editTitlePatterns = async function (blockedTitlePatterns, GM_setValue) {
        try {
            const currentPatterns = Array.from(blockedTitlePatterns);
            const newPatterns = await utils.createMultilineDialog(
                "编辑标题过滤规则",
                currentPatterns,
                '每行输入一个正则表达式\n例如：\n".*广告.*"\n".*赞助.*"\n".*合作.*"',
                "array"
            );

            if (newPatterns !== null) {
                blockedTitlePatterns.clear();
                newPatterns.forEach((pattern) => {
                    try {
                        new RegExp(pattern);
                        blockedTitlePatterns.add(pattern);
                    } catch (e) {
                        console.error(`Invalid regex pattern: ${pattern}`, e);
                    }
                });
                GM_setValue("blockedTitlePatterns", Array.from(blockedTitlePatterns));
                location.reload();
            }
        } catch (error) {
            console.error("Error in editTitlePatterns:", error);
        }
    };

    /* !! -------------------------------------------------------------------------- */
    /*                            !! Exposed functions - general page                */
    /* !! -------------------------------------------------------------------------- */
    utils.createPageObserver = function (targetId, callback, config = { childList: true, subtree: true }) {
        // ! targetId is the added element's id to avoid duplication (for example, the btnContainer on LLM pages)

        // Disconnect previous observer if exists
        if (window._pageObservers && window._pageObservers[targetId]) {
            window._pageObservers[targetId].disconnect();
        }

        // Initialize observers storage if doesn't exist
        window._pageObservers = window._pageObservers || {};

        const observer = new MutationObserver(async () => {
            const container = document.getElementById(targetId);
            if (container) return; // Exit if container exists

            await callback();
        });

        // Store observer reference for potential cleanup
        window._pageObservers[targetId] = observer;

        observer.observe(document.body, config);

        // Initial check
        if (!document.getElementById(targetId)) {
            callback();
        }

        return observer;
    };

    // For waiting on a single element with one selector
    utils.waitForElement = function (selector, maxAttempts = 10, interval = 500) {
        return new Promise((resolve, reject) => {
            let attempts = 0;

            const checkElement = () => {
                attempts++;
                const element = document.querySelector(selector);

                if (element) {
                    resolve(element);
                } else if (attempts >= maxAttempts) {
                    reject(new Error(`Element "${selector}" not found after ${maxAttempts} attempts`));
                } else {
                    setTimeout(checkElement, interval);
                }
            };

            checkElement();
        });
    };

    // For waiting on multiple different elements, all must exist
    utils.waitForElementList = async function (selectors, maxAttempts = 10, interval = 500) {
        try {
            const elements = await Promise.all(
                selectors.map((selector) => utils.waitForElement(selector, maxAttempts, interval))
            );
            return elements;
        } catch (error) {
            throw new Error(`Failed to find all elements: ${error.message}`);
        }
    };

    // For waiting on one element that might have different selectors in different contexts
    utils.waitForAliasedElement = async function (selectors, maxAttempts = 10, interval = 500) {
        for (let attempts = 0; attempts < maxAttempts; attempts++) {
            for (const selector of selectors) {
                try {
                    const element = await utils.waitForElement(selector, 1, 0); // Quick check
                    if (element) return element;
                } catch (e) {
                    continue; // Try next selector
                }
            }
            await new Promise((resolve) => setTimeout(resolve, interval));
        }
        throw new Error(
            `None of the aliased selectors "${selectors.join('", "')}" found after ${maxAttempts} attempts`
        );
    };

    // 节流函数，防止过于频繁的调用
    utils.throttle = function (func, delay) {
        let timer = null;
        return function () {
            if (timer) {
                return;
            }
            timer = setTimeout(() => {
                func.apply(this, arguments);
                timer = null;
            }, delay);
        };
    };

    // button 的 observeDOM
    utils.observeDOM = function (targetNode, onAddCallback, onRemoveCallback) {
        if (!targetNode || !(targetNode instanceof Node)) return;
        const MutationObserver = window.MutationObserver || window.WebKitMutationObserver;
        const eventListenerSupported = window.addEventListener;

        if (MutationObserver) {
            const mutationObserver = new MutationObserver(function (mutations, observer) {
                const hasAddedNodes = mutations.length > 0 && mutations.some((m) => m.addedNodes && m.addedNodes.length > 0);
                if (hasAddedNodes && onAddCallback) {
                    onAddCallback();
                }
            });

            mutationObserver.observe(targetNode, {
                childList: true,
                subtree: true,
            });
        } else if (eventListenerSupported) {
            targetNode.addEventListener("DOMNodeInserted", onAddCallback, { once: true });
        }
    };

    // 带节流函数的 observeDOM, 防止过于频繁的调用
    utils.observeDOMWithThrottle = function (
        targetNode,
        callback,
        config = {
            childList: true,
            subtree: true,
        },
        throttleDelay = 400
    ) {
        // Throttle the callback
        const throttledCallback = utils.throttle(callback, throttleDelay);

        // Create observer
        const observer = new MutationObserver(throttledCallback);

        // Start observing
        observer.observe(targetNode, config);

        // Return the observer for potential cleanup
        return observer;
    };

    // 监听 URL 变化并执行回调函数, 防止因为 URL 变化导致功能失效
    // (Legacy function using polling, prefer onUrlChange for better performance)
    utils.monitorUrlChanges = function (callback, interval = 500) {
        let lastUrl = window.location.href;

        // 返回清理函数，方便在需要时停止监听
        const intervalId = setInterval(() => {
            const currentUrl = window.location.href;
            if (lastUrl !== currentUrl) {
                console.log("URL changed from", lastUrl, "to", currentUrl);

                // 先保存旧URL，再更新lastUrl
                const oldUrl = lastUrl;
                lastUrl = currentUrl;

                // 执行回调，传递正确的新URL和旧URL
                callback(currentUrl, oldUrl);
            }
        }, interval);

        // 返回清理函数和当前 URL
        return {
            stop: () => clearInterval(intervalId),
            currentUrl: lastUrl,
        };
    };

    // Enhanced URL change detection for SPA navigation
    // Uses History API interception + popstate + MutationObserver for comprehensive detection
    utils.onUrlChange = function (callback, options = {}) {
        const {
            debounceDelay = 100,  // Delay before triggering callback (ms)
            debug = false,        // Enable debug logging
        } = options;

        let lastUrl = window.location.href;
        let debounceTimer = null;

        const debugLog = (emoji, message, ...args) => {
            if (debug) {
                console.log(`${emoji} [onUrlChange] ${message}`, ...args);
            }
        };

        // Debounced URL check and callback trigger
        const checkUrlChange = (source) => {
            if (debounceTimer) {
                clearTimeout(debounceTimer);
            }

            debounceTimer = setTimeout(() => {
                const currentUrl = window.location.href;
                if (currentUrl !== lastUrl) {
                    const oldUrl = lastUrl;
                    lastUrl = currentUrl;
                    debugLog("🔄", `URL changed (${source}):`, oldUrl, "→", currentUrl);
                    callback(currentUrl, oldUrl);
                }
            }, debounceDelay);
        };

        // 1. Listen for popstate events (browser back/forward buttons)
        const popstateHandler = () => {
            debugLog("🔙", "Popstate event detected");
            checkUrlChange("popstate");
        };
        window.addEventListener("popstate", popstateHandler);

        // 2. Intercept History API (pushState/replaceState) - only once globally
        if (!window._utilsHistoryIntercepted) {
            window._utilsHistoryIntercepted = true;
            window._utilsHistoryCallbacks = [];

            const originalPushState = history.pushState;
            const originalReplaceState = history.replaceState;

            history.pushState = function (...args) {
                originalPushState.apply(this, args);
                window._utilsHistoryCallbacks.forEach(cb => cb("pushState"));
            };

            history.replaceState = function (...args) {
                originalReplaceState.apply(this, args);
                window._utilsHistoryCallbacks.forEach(cb => cb("replaceState"));
            };
        }

        // Register this instance's callback for History API changes
        const historyCallback = (source) => {
            debugLog("➡️", `${source} detected`);
            checkUrlChange(source);
        };
        window._utilsHistoryCallbacks.push(historyCallback);

        // 3. MutationObserver as fallback for other SPA navigation methods
        const observer = new MutationObserver(() => {
            checkUrlChange("mutation");
        });
        observer.observe(document.body, { childList: true, subtree: true });

        debugLog("👀", "URL change listener started, initial URL:", lastUrl);

        // Return cleanup function
        return {
            stop: () => {
                window.removeEventListener("popstate", popstateHandler);
                
                // Remove from History callbacks
                const index = window._utilsHistoryCallbacks.indexOf(historyCallback);
                if (index > -1) {
                    window._utilsHistoryCallbacks.splice(index, 1);
                }
                
                observer.disconnect();
                
                if (debounceTimer) {
                    clearTimeout(debounceTimer);
                }
                
                debugLog("🛑", "URL change listener stopped");
            },
            getCurrentUrl: () => lastUrl,
        };
    };

    // decide whether to run the script based on inclusion and exclusion patterns
    utils.shouldRunScript = function (inclusionPatterns, exclusionPatterns, url) {
        if (inclusionPatterns.length > 0 && !inclusionPatterns.some((pattern) => pattern.test(url))) {
            return false;
        }
        if (exclusionPatterns.length > 0 && exclusionPatterns.some((pattern) => pattern.test(url))) {
            return false;
        }
        return true;
    };

    utils.debounce = function (func, wait) {
        let timeout;
        return function executedFunction(...args) {
            const later = () => {
                clearTimeout(timeout);
                func(...args);
            };
            clearTimeout(timeout);
            timeout = setTimeout(later, wait);
        };
    };

    /* !! -------------------------------------------------------------------------- */
    /*                   !! Exposed functions - text content changer                 */
    /* !! -------------------------------------------------------------------------- */
    
    // Helper function to check if node is already colored
    function isAlreadyColored(node) {
        return node.parentNode &&
            node.parentNode.tagName === 'SPAN' &&
            (node.parentNode.style.backgroundColor || node.parentNode.style.color);
    }

    // Main function to change text color/content based on patterns
    function changeTextColor(node, currentUrlPatterns) {
        if (!currentUrlPatterns) return;

        // Skip already processed nodes
        if (node.hasAttribute && node.hasAttribute('data-colored')) return;

        if (node.nodeType === 3 && !isAlreadyColored(node)) { // Text node and not already colored
            let content = node.textContent.trim();
            if (!content) return; // Skip empty text nodes

            for (const pattern of currentUrlPatterns.textPatterns) {
                pattern.regex.lastIndex = 0;

                // Check if pattern matches
                const match = pattern.regex.exec(content);
                if (match) {
                    // Reset regex lastIndex for global patterns
                    pattern.regex.lastIndex = 0;
                    
                    // Check if need replacement or coloring
                    const needsReplacement = !!pattern.replacement;
                    const needsColoring = !!pattern.textColor || !!pattern.backColor;

                    if (needsReplacement || needsColoring) {
                        // Set content, use replacement text if available
                        if (pattern.replacement) {
                            // Call replacement function or use string replacement
                            let replacedContent;
                            if (typeof pattern.replacement === 'function') {
                                replacedContent = pattern.replacement.apply(null, match);
                            } else {
                                replacedContent = content.replace(pattern.regex, pattern.replacement);
                            }
                            
                            // Check if replacement function returned a structured multi-part object
                            if (typeof replacedContent === 'object' && replacedContent.isMultiPart) {
                                // Handle multi-part replacement with individual styling
                                const container = document.createElement("span");
                                container.setAttribute('data-colored', 'true');
                                
                                replacedContent.parts.forEach(part => {
                                    if (part.textColor || part.backColor) {
                                        // Create styled span for this part
                                        const partSpan = document.createElement("span");
                                        if (part.textColor) {
                                            partSpan.style.color = part.textColor;
                                        }
                                        if (part.backColor) {
                                            partSpan.style.backgroundColor = part.backColor;
                                        }
                                        partSpan.textContent = part.text;
                                        container.appendChild(partSpan);
                                    } else {
                                        // Add unstyled text node
                                        container.appendChild(document.createTextNode(part.text));
                                    }
                                });
                                
                                node.parentNode.replaceChild(container, node);
                            } else {
                                // Regular string replacement with pattern-level styling
                                const span = document.createElement("span");
                                span.textContent = replacedContent;
                                
                                // Apply pattern-level styling
                                if (pattern.textColor) {
                                    span.style.color = pattern.textColor;
                                }
                                if (pattern.backColor) {
                                    span.style.backgroundColor = pattern.backColor;
                                }
                                
                                span.setAttribute('data-colored', 'true');
                                node.parentNode.replaceChild(span, node);
                            }
                        } else {
                            // No replacement, just apply pattern-level styling
                            const span = document.createElement("span");
                            span.textContent = content;
                            
                            // Apply pattern-level styling
                            if (pattern.textColor) {
                                span.style.color = pattern.textColor;
                            }
                            if (pattern.backColor) {
                                span.style.backgroundColor = pattern.backColor;
                            }
                            
                            span.setAttribute('data-colored', 'true');
                            node.parentNode.replaceChild(span, node);
                        }
                    }
                    break;
                }
            }
        } else if (node.nodeType === 1) { // Element node
            // Skip certain elements
            const skipTags = ['SCRIPT', 'STYLE', 'NOSCRIPT', 'IFRAME', 'OBJECT'];
            if (skipTags.includes(node.tagName)) return;

            // Process child nodes
            Array.from(node.childNodes).forEach(child => {
                changeTextColor(child, currentUrlPatterns);
            });
        }
    }

    // Initialize text content changer with URL patterns
    // Automatically handles SPA navigation (URL changes without page reload)
    utils.initTextContentChanger = async function(urlPatterns, options = {}) {
        // Support both array and object formats for backward compatibility
        const patternsArray = Array.isArray(urlPatterns) ? urlPatterns : Object.values(urlPatterns);
        
        // Helper to check if urlRegex matches (supports both single regex and array of regexes)
        const isUrlMatch = (urlRegex, url) => {
            if (Array.isArray(urlRegex)) {
                return urlRegex.some((regex) => regex.test(url));
            }
            return urlRegex.test(url);
        };

        // Store the current observer for cleanup
        let currentObserver = null;
        let urlChangeWatcher = null;

        // Function to apply text changes for current URL
        const applyTextChanges = (url) => {
            try {
                const observeTarget = document.body;
                if (!observeTarget) return;

                // Find matching patterns for current URL
                const matchedPatterns = patternsArray.filter((urlPattern) =>
                    isUrlMatch(urlPattern.urlRegex, url)
                );

                if (matchedPatterns.length === 0) return;

                const debouncedColorChange = utils.debounce(() => {
                    matchedPatterns.forEach((pattern) => {
                        changeTextColor(observeTarget, pattern);
                    });
                }, 300);

                // Apply immediately
                debouncedColorChange();

                // Delayed retries for dynamically loaded content (e.g. igg-games.com loads links via JS)
                [1000, 3000, 6000, 10000].forEach((delay) => {
                    setTimeout(debouncedColorChange, delay);
                });
                // Also run on load event (handles cached/bfcache page restore)
                window.addEventListener("load", debouncedColorChange, { once: true });
                window.addEventListener("pageshow", (e) => {
                    if (e.persisted) debouncedColorChange(); // bfcache restore
                });
                
                // Observe DOM for dynamic content
                utils.observeDOM(document.body, debouncedColorChange);
            } catch (error) {
                console.error("Failed to apply text changes:", error);
            }
        };

        // Apply text changes - wait for document.body (script may run before DOM ready)
        const runWhenReady = () => {
            if (document.body) {
                applyTextChanges(window.location.href);
            } else {
                if (document.readyState === "loading") {
                    document.addEventListener("DOMContentLoaded", runWhenReady, { once: true });
                } else {
                    setTimeout(runWhenReady, 100);
                }
            }
        };
        runWhenReady();

        // Set up URL change detection for SPA navigation
        urlChangeWatcher = utils.onUrlChange((newUrl) => applyTextChanges(newUrl));

        return {
            stop: () => {
                if (urlChangeWatcher) urlChangeWatcher.stop();
            }
        };
    };

    /* !! -------------------------------------------------------------------------- */
    /*                   !! Exposed functions - AddBtn2AnyWebsite                    */
    /* !! -------------------------------------------------------------------------- */
    
    // Function to apply path segment mappings
    function applyPathSegmentMapping(pathSegment, pathSegmentMappings) {
        if (!pathSegment || !pathSegmentMappings) return pathSegment;

        for (const mapping of pathSegmentMappings) {
            if (mapping.regex.test(pathSegment)) {
                return mapping.replacement;
            }
        }

        return pathSegment; // Return original if no mapping found
    }

    // Function to extract path segment from URL (last segment before query params)
    function extractPathSegment(url, pathSegmentMappings) {
        try {
            const urlObj = new URL(url);
            const pathSegments = urlObj.pathname.split("/").filter((segment) => segment.length > 0);
            const lastSegment = pathSegments.length > 0 ? pathSegments[pathSegments.length - 1] : null;
            return applyPathSegmentMapping(lastSegment, pathSegmentMappings);
        } catch (error) {
            console.error("Error parsing URL:", error);
            return null;
        }
    }

    // Function to generate dynamic title based on URL
    function generateDynamicTitle(url, baseTitle, customParser, pathSegmentMappings) {
        if (customParser && typeof customParser === "function") {
            const customResult = customParser(url);
            if (customResult) {
                // Handle both string and object returns from custom parsers
                if (typeof customResult === "object" && customResult.displayTitle) {
                    return customResult.displayTitle;
                } else if (typeof customResult === "string") {
                    return customResult;
                } else {
                    return `${customResult}`;
                }
            }
            return baseTitle;
        }

        const pathSegment = extractPathSegment(url, pathSegmentMappings);
        return pathSegment ? `${pathSegment}` : baseTitle;
    }

    // Helper function to create default button set for a given URL and config
    function createDefaultButtons(url, config, matchedConfig, pathSegmentMappings, jumpButtonMappings) {
        const buttonElements = [
            // Button: copy url
            utils.createButtonCopyText("url", url),
        ];

        if (!matchedConfig) {
            return buttonElements;
        }

        let pageTitle = config.DEFAULT_TITLE;
        let fixedTitle = matchedConfig.title || config.DEFAULT_TITLE;
        let dynamicTitle = config.DEFAULT_TITLE;
        let testName = null; // Store the original segment for jump buttons

        if (matchedConfig.showDynamicTitle) {
            // Get the full result from custom parser or default logic
            let fullResult = null;
            if (matchedConfig.customParser && typeof matchedConfig.customParser === "function") {
                fullResult = matchedConfig.customParser(url);
            }

            if (fullResult && typeof fullResult === "object" && fullResult.displayTitle) {
                // New format: { displayTitle, rawSegment }
                dynamicTitle = fullResult.displayTitle;
                testName = fullResult.rawSegment;
            } else {
                // Fall back to generateDynamicTitle for string results or default logic
                dynamicTitle = generateDynamicTitle(url, matchedConfig.title, matchedConfig.customParser, pathSegmentMappings);
            }
            pageTitle = dynamicTitle; // Default to dynamic title
        } else {
            pageTitle = fixedTitle;
            dynamicTitle = fixedTitle; // Fallback to fixed title
        }

        // Get text color for this URL
        const textColor = matchedConfig.textColor || null;

        // Check if titles are too long for display (but keep full title for copying)
        const dynamicDisplayTitle =
            dynamicTitle && dynamicTitle.length <= config.MAX_DISPLAY_LENGTH ? dynamicTitle : "{title}";
        const rawDisplayTitle = testName && testName.length <= config.MAX_DISPLAY_LENGTH
            ? testName
            : testName ? `{${testName.substring(0, config.MAX_DISPLAY_LENGTH / 2)}...}` : null;

        // ! Add title-based buttons
        // Three independent toggles: showFixedTitle (default true), showRawSegment (default false), showDynamicTitle (default false)
        const showFixedTitle = matchedConfig.showFixedTitle ?? true;
        const showRawSegment = matchedConfig.showRawSegment ?? false;

        // href section
        buttonElements.push(utils.createTextNode("\thref: ", textColor));
        if (showFixedTitle) {
            buttonElements.push(utils.createButtonCopyHypertext(`${fixedTitle}`, fixedTitle, url));
        }
        if (showRawSegment && testName) {
            buttonElements.push(utils.createButtonCopyHypertext(`${rawDisplayTitle}`, testName, url));
        }
        if (matchedConfig.showDynamicTitle && (!showFixedTitle || dynamicTitle !== fixedTitle)) {
            buttonElements.push(utils.createButtonCopyHypertext(`${dynamicDisplayTitle}`, dynamicTitle, url));
        }

        // md section
        buttonElements.push(utils.createTextNode("\tmd: ", textColor));
        if (showFixedTitle) {
            buttonElements.push(utils.createButtonCopyText(`[${fixedTitle}](url)`, `[${fixedTitle}](${url})`));
        }
        if (showRawSegment && testName) {
            buttonElements.push(utils.createButtonCopyText(`[${rawDisplayTitle}](url)`, `[${testName}](${url})`));
        }
        if (matchedConfig.showDynamicTitle && (!showFixedTitle || dynamicTitle !== fixedTitle)) {
            buttonElements.push(utils.createButtonCopyText(`[${dynamicDisplayTitle}](url)`, `[${dynamicTitle}](${url})`));
        }

        // ! add jump button
        const jumpButtons = [utils.createTextNode("\tjump: ", textColor)];

        // Check for jump button mapping and add corresponding buttons
        if (jumpButtonMappings) {
            const jumpMapping = jumpButtonMappings.find((mapping) => mapping.pattern.test(url));
            if (jumpMapping) {
                // Use testName if available, otherwise fall back to dynamicTitle
                const segmentForJump = testName || dynamicTitle;
                const additionalJumpButtons = jumpMapping.jumpButtons(url, utils, textColor, segmentForJump);
                jumpButtons.push(...additionalJumpButtons);
            }
        }

        // Add jump buttons to the main button elements if any jump buttons exist
        if (jumpButtons.length > 1) {
            // More than just the text node
            buttonElements.push(...jumpButtons);
        }

        return buttonElements;
    }

    // Main function for AddBtn2AnyWebsite
    async function addBtn2AnyWebsiteMain(config, customButtonMappings, url2title, pathSegmentMappings, jumpButtonMappings) {
        const curURL = window.location.href;
        const btnContainer = utils.createButtonContainer();
        const btnSubContainer1 = utils.createButtonContainer();

        btnContainer.id = config.CONTAINER_ID;
        btnContainer.appendChild(btnSubContainer1);
        btnContainer.style.display = "flex";
        btnContainer.style.flexDirection = "column"; // container arranged vertically

        // Check for custom button mapping first
        const customMapping = customButtonMappings ? customButtonMappings.find((mapping) => mapping.pattern.test(curURL)) : null;

        let buttonElements = [];
        let buttonPosition = config.BUTTON_POSITION;

        if (customMapping) {
            // Use custom buttons for this URL pattern
            console.log("Using custom button mapping for URL:", curURL);
            buttonElements = customMapping.customButtons(curURL, utils);
            buttonPosition = customMapping.buttonPosition || config.BUTTON_POSITION;
        } else {
            // Use default button logic
            console.log("Using default button logic for URL:", curURL);

            // Get matched URL config and generate titles
            const matchedConfig = url2title.find((config) => config.pattern.test(curURL));

            // Create default button elements
            buttonElements = createDefaultButtons(curURL, config, matchedConfig, pathSegmentMappings, jumpButtonMappings);

            // Use custom position if specified in matchedConfig, otherwise use default position
            buttonPosition =
                matchedConfig && matchedConfig.buttonPosition ? matchedConfig.buttonPosition : config.BUTTON_POSITION;
        }

        // ! add buttons in the containers
        // Support nested array: [[btn, btn], [btn, btn]] = two rows; flat array = single row (backward compatible)
        const isNested =
            buttonElements.length > 0 &&
            Array.isArray(buttonElements[0]) &&
            buttonElements.every((item) => Array.isArray(item));
        if (isNested) {
            for (const row of buttonElements) {
                const rowContainer = utils.createButtonContainer();
                rowContainer.style.flexBasis = "100%"; // full width so rows stack vertically
                rowContainer.style.marginTop = "0"; // reduce row spacing in nested layout
                rowContainer.append(...row);
                btnSubContainer1.appendChild(rowContainer);
            }
        } else {
            btnSubContainer1.append(...buttonElements);
        }

        // Add fold/collapse toggle button if enabled (only when config.FOLDED is explicitly defined)
        if (config.FOLDED !== undefined) {
            // Place toggle button to the left of the button container
            btnContainer.style.flexDirection = "row";
            btnContainer.style.alignItems = "flex-start";

            const storageKey = `btnFolded_${config.CONTAINER_ID}`;
            const savedState = localStorage.getItem(storageKey);
            const isFolded = savedState !== null ? savedState === "true" : !!config.FOLDED;

            const toggleBtn = document.createElement("button");
            toggleBtn._isDragHandle = true; // Allow drag from this button
            toggleBtn.style.cssText = `
                background: #607D8B;
                color: white;
                border: 1px solid #ccc;
                border-radius: 4px;
                cursor: pointer;
                padding: 1px 4px;
                font-size: 10px;
                line-height: 1;
                margin-top: 6px;
                margin-right: 2px;
                flex-shrink: 0;
            `;

            const applyFoldState = (folded) => {
                btnSubContainer1.style.display = folded ? "none" : "flex";
                toggleBtn.textContent = folded ? "▶" : "▼";
                toggleBtn.title = folded ? "Show buttons" : "Hide buttons";
            };

            applyFoldState(isFolded);

            // Toggle fold state on click. When DRAGGABLE, makeDraggable's suppressClick
            // swallows the click that ends a drag, so dragging the handle won't fold.
            toggleBtn.addEventListener("click", () => {
                const newFolded = btnSubContainer1.style.display !== "none";
                applyFoldState(newFolded);
                localStorage.setItem(storageKey, String(newFolded));
            });

            btnContainer.insertBefore(toggleBtn, btnSubContainer1);
        }

        // Apply the determined button position
        utils.addFixedPosContainerToPage(btnContainer, buttonPosition);

        // Add drag support if enabled (only when config.DRAGGABLE is explicitly defined and truthy)
        if (config.DRAGGABLE) {
            const posStorageKey = `btnPos_${config.CONTAINER_ID}`;
            const savedPos = localStorage.getItem(posStorageKey);

            // Restore saved position if available (overrides configured BUTTON_POSITION)
            if (savedPos) {
                try {
                    const { top, left } = JSON.parse(savedPos);
                    btnContainer.style.top = top;
                    btnContainer.style.left = left;
                } catch (e) { /* ignore corrupted data */ }
            }

            // Reuse the shared drag helper (single drag implementation). Drag starts
            // from empty space or from elements flagged as a drag handle (e.g. the fold
            // toggle); mousedowns on real buttons/links are left alone. clamp:false keeps
            // the original free-positioning behavior for this multi-row container.
            utils.makeDraggable(btnContainer, {
                threshold: 3,
                clamp: false,
                ignoreSelector: "button, a, input, select, textarea",
                onDragEnd: () => {
                    localStorage.setItem(posStorageKey, JSON.stringify({
                        top: btnContainer.style.top,
                        left: btnContainer.style.left,
                    }));
                },
            });
        }
    }

    // Initialize AddBtn2AnyWebsite with configuration
    utils.initAddBtn2AnyWebsite = async function(config) {
        try {
            const {
                CONFIG,
                customButtonMappings,
                url2title,
                pathSegmentMappings,
                jumpButtonMappings,
                inclusionPatterns,
                exclusionPatterns,
            } = config;

            if (!utils.shouldRunScript(inclusionPatterns || [], exclusionPatterns || [], window.location.href)) {
                return;
            }

            const targetElementId = CONFIG.CONTAINER_ID;

            const removeExistingContainer = () => {
                const existing = document.getElementById(targetElementId);
                if (existing) existing.remove();
            };

            const createButtonsIfNeeded = () => {
                if (!document.getElementById(targetElementId)) {
                    addBtn2AnyWebsiteMain(CONFIG, customButtonMappings, url2title, pathSegmentMappings, jumpButtonMappings);
                }
            };

            // Initial check - create buttons immediately if container doesn't exist
            createButtonsIfNeeded();

            // Set up observer for future DOM changes
            utils.observeDOM(document.body, createButtonsIfNeeded);

            // Start periodic check to handle cases where container disappears after page load
            // Some websites (e.g., AWS console) re-render after initial load, removing the button container
            const checkInterval = CONFIG.PERIODIC_CHECK_INTERVAL || 2000;
            setInterval(createButtonsIfNeeded, checkInterval);

            // Detect SPA navigation: remove old buttons and recreate with new URL
            utils.onUrlChange((newUrl) => {
                if (!utils.shouldRunScript(inclusionPatterns || [], exclusionPatterns || [], newUrl)) {
                    removeExistingContainer();
                    return;
                }
                removeExistingContainer();
                setTimeout(createButtonsIfNeeded, 300);
            });
        } catch (error) {
            console.error("Failed to initialize AddBtn2AnyWebsite:", error);
        }
    };

    /* !! -------------------------------------------------------------------------- */
    /*                            !! Expose all the functions and log                */
    /* !! -------------------------------------------------------------------------- */

    window.utils = utils;
})(window);
