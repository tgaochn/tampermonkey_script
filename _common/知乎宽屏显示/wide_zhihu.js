// ==UserScript==
// @name         知乎宽屏显示与内容优化
// @namespace    http://tampermonkey.net/
// @version      0.3.0
// @description  Sets custom widths and hides specified elements on Zhihu
// @author       gtfish
// @match        http*://*.zhihu.com/*
// @grant        none
// @license MIT
// @run-at       document-start
// @updateURL       https://github.com/tgaochn/tampermonkey_script/raw/refs/heads/master/_common/%E7%9F%A5%E4%B9%8E%E5%AE%BD%E5%B1%8F%E6%98%BE%E7%A4%BA/wide_zhihu.js
// @downloadURL     https://github.com/tgaochn/tampermonkey_script/raw/refs/heads/master/_common/%E7%9F%A5%E4%B9%8E%E5%AE%BD%E5%B1%8F%E6%98%BE%E7%A4%BA/wide_zhihu.js
// ==/UserScript==
// 0.3.0: adapt to Zhihu new UI (left navigation layout): override layout CSS variables,
//        hide left navigation rail + new right sidebar, widen main column via variables
// 0.2.12: widen every ancestor container on question detail page (not just the immediate parent)
// 0.2.11: add console diagnostic + JS fallback for question detail page layout
// 0.2.10: apply centering/width to question detail page (its container is the parent of .Question-mainColumn)
// 0.2.9: set content to 60% width centered (≈20% blank on each side) instead of full width
// 0.2.8: fix homepage container selector (Topstory -> Topstory-container) so left-align/full-width actually applies
// 0.2.7: left-align content and use full width (remove centering) so content extends further left
// 0.2.6: hide homepage feed composer box (WriteArea)
// 0.2.5: hide profile page right sidebar (RightSideBar module: creator card, ads, analytics, hot list, salt membership)
// 0.2.3: center the entire content container on homepage
// 0.2.2: use percentage width with auto margins to fix content alignment
// 0.2.1: increase width to 1500px
// 0.2.0: fix: remove transform property that breaks fixed positioning of bottom action bar
// 0.1.2: disable overly broad CSS selectors that hide answer action bar
// 0.1.1: move to _common folder

// forked version from "https://greasyfork.org/zh-CN/scripts/529684-%E7%9F%A5%E4%B9%8E%E4%BC%98%E5%8C%96" by yz0812

(function() {
    'use strict';

    const NEW_UI_CLASS = 'zh-newui';

    // New UI (left navigation layout) uses header.LeanAppHeaderBar; old UI uses header.AppHeader.
    function isNewLayout() {
        if (document.querySelector('header.LeanAppHeaderBar')) return true;
        return !!document.querySelector('aside nav') && !document.querySelector('header.AppHeader');
    }

    function markLayout() {
        const isNew = isNewLayout();
        document.documentElement.classList.toggle(NEW_UI_CLASS, isNew);
        return isNew;
    }

    // Create stylesheet
    const style = document.createElement('style');
    style.id = 'zh-wide-style';
    style.textContent = `
        /* =====================================================================
           New UI (left navigation layout)
           Zhihu now sizes its columns through CSS variables on <html>, so
           overriding those variables is the most reliable way to widen pages.
           ===================================================================== */
        html.${NEW_UI_CLASS} {
            /* Target content width, matching the old 70% behaviour */
            --zh-wide-width: 70vw;
            /* Collapse the left navigation rail */
            --sidenav-width: 0px !important;
        }

        /* Hide the left navigation rail (new UI shell: aside > nav) */
        html.${NEW_UI_CLASS} aside:has(nav):not([data-za-detail-view-path-module]) {
            display: none !important;
        }

        /* Keep the top-left Zhihu logo clickable.
           The logo is absolutely positioned at left:40px above the left nav, while the
           header content area is offset by margin-left:var(--sidenav-width). Once that
           variable is 0 the header content overlaps the logo and swallows clicks. */
        html.${NEW_UI_CLASS} header.LeanAppHeaderBar a[aria-label="知乎"] {
            z-index: 100 !important;
            pointer-events: auto !important;
        }

        /* Override the official column variables on pages that have a main column */
        html.${NEW_UI_CLASS}:has(.Topstory-container),
        html.${NEW_UI_CLASS}:has(.Question-mainColumn),
        html.${NEW_UI_CLASS}:has(.Search-container),
        html.${NEW_UI_CLASS}:has(.CollectionsDetailPage),
        html.${NEW_UI_CLASS}:has(.Profile-mainColumn) {
            --container-width: var(--zh-wide-width) !important;
            --container-main-column-width: var(--zh-wide-width) !important;
            --container-main-column-padding-x: 0px !important;
            --right-sidebar-width: 0px !important;
            --container-gap: 0px !important;
        }

        /* Make the main column itself use the chosen width */
        html.${NEW_UI_CLASS} .Topstory-container,
        html.${NEW_UI_CLASS} .Topstory-mainColumn,
        html.${NEW_UI_CLASS} .Question-mainColumn,
        html.${NEW_UI_CLASS} .Search-container,
        html.${NEW_UI_CLASS} .SearchMain,
        html.${NEW_UI_CLASS} .CollectionsDetailPage,
        html.${NEW_UI_CLASS} .CollectionsDetailPage-mainColumn,
        html.${NEW_UI_CLASS} .Profile-main,
        html.${NEW_UI_CLASS} #ProfileHeader {
            width: var(--zh-wide-width) !important;
            max-width: none !important;
        }

        html.${NEW_UI_CLASS} .Topstory-mainColumnCard {
            width: 100% !important;
            max-width: none !important;
            margin: 0 !important;
        }

        /* Hide right sidebars on the new layout (new UI uses data-tshape-right-sidebar) */
        html.${NEW_UI_CLASS} [data-tshape-right-sidebar="true"],
        html.${NEW_UI_CLASS} [data-za-detail-view-path-module="RightSideBar"],
        html.${NEW_UI_CLASS} .Question-sideColumn,
        html.${NEW_UI_CLASS} .Topstory-sideColumn,
        html.${NEW_UI_CLASS} .SearchSideBar,
        html.${NEW_UI_CLASS} .SearchSideBar-fallback,
        html.${NEW_UI_CLASS} div:has(> aside):has(> div):not(:has(> div ~ div)) > aside {
            display: none !important;
        }

        /* =====================================================================
           Old UI (top navigation layout) - kept for backwards compatibility
           ===================================================================== */
        /* Center the content container at full width
           (homepage: .Topstory-container; question page: the parent of .Question-mainColumn) */
        html:not(.${NEW_UI_CLASS}) .Topstory,
        html:not(.${NEW_UI_CLASS}) .Topstory-container,
        html:not(.${NEW_UI_CLASS}) .App-main,
        html:not(.${NEW_UI_CLASS}) div:has(> .Question-mainColumn) {
            max-width: none !important;
            width: 100% !important;
            display: flex !important;
            justify-content: center !important;
            margin: 0 !important;
        }

        /* Main content column: ~70% width, centered (≈15% blank on each side) */
        html:not(.${NEW_UI_CLASS}) .Topstory-mainColumn,
        html:not(.${NEW_UI_CLASS}) .Question-mainColumn {
            width: 70% !important;
            max-width: none !important;
            min-width: 0 !important;
            margin-left: auto !important;
            margin-right: auto !important;
            flex: 0 0 auto !important;
        }

        /* Widen the homepage feed card wrapper to fill the column */
        html:not(.${NEW_UI_CLASS}) .Topstory-mainColumnCard {
            width: 100% !important;
            max-width: none !important;
            margin: 0 !important;
        }

        html:not(.${NEW_UI_CLASS}) .css-11p8nt5,
        html:not(.${NEW_UI_CLASS}) .css-1kjxdzv {
            max-width: 1800px !important;
            min-width: 950px !important;
            margin: 0 auto !important;
        }

        /* Hide right sidebar (both layouts) */
        .Question-sideColumn, .Topstory-sideColumn,
        [data-za-detail-view-path-module="RightSideBar"],
        [data-tshape-right-sidebar="true"] {
            display: none !important;
        }

        /* Hide homepage feed composer box (写想法/发内容) */
        .WriteArea {
            display: none !important;
        }
    `;

    // Inject styles at document start
    document.documentElement.appendChild(style);

    // --- Diagnostic + JS fallback for the old UI question detail page ---
    // The old question page's container is a hashed class (e.g. .css-6b8m40) with no
    // stable selector, so we also fix it via JS and log the ancestor chain for debugging.
    // On the new UI the layout is driven by CSS variables, which the stylesheet handles.
    function setImportant(el, prop, value) {
        el.style.setProperty(prop, value, 'important');
    }

    function inspectAndFix() {
        // New UI layout is handled by CSS variables; do not override its containers here.
        if (document.documentElement.classList.contains(NEW_UI_CLASS)) return;

        const qCol = document.querySelector('.Question-mainColumn');
        if (!qCol) return;

        // Log the ancestor chain once so we can see which element holds the max-width
        if (!inspectAndFix.didLog) {
            inspectAndFix.didLog = true;
            console.group('%c[知乎宽屏] 详情页布局诊断', 'color:#0af;font-weight:bold');
            let el = qCol;
            for (let i = 0; i <= 6 && el; i++, el = el.parentElement) {
                const cs = getComputedStyle(el);
                const cls = (typeof el.className === 'string')
                    ? el.className.trim().replace(/\s+/g, '.')
                    : '';
                console.log(
                    (i === 0 ? '主列  ' : '祖先' + i + ' ') +
                    '<' + el.tagName.toLowerCase() + (cls ? '.' + cls : '') + '>' +
                    ' maxWidth=' + cs.maxWidth +
                    ' width=' + cs.width +
                    ' display=' + cs.display +
                    ' justify=' + cs.justifyContent +
                    ' margin=' + cs.margin +
                    ' flex=' + cs.flex
                );
            }
            console.groupEnd();
        }

        // JS fallback: widen/center the container chain, then size the column.
        // The width constraint lives a few ancestors up (per log: .css-1gl8cva, ~1032px
        // centered), so force full width on every ancestor, then center the column itself.
        let ancestor = qCol.parentElement;
        for (let i = 0; i < 4 && ancestor; i++, ancestor = ancestor.parentElement) {
            setImportant(ancestor, 'max-width', 'none');
            setImportant(ancestor, 'width', '100%');
            setImportant(ancestor, 'margin-left', '0');
            setImportant(ancestor, 'margin-right', '0');
            if (i === 0) {
                setImportant(ancestor, 'display', 'flex');
                setImportant(ancestor, 'justify-content', 'center');
            }
        }
        setImportant(qCol, 'width', '70%');
        setImportant(qCol, 'max-width', 'none');
        setImportant(qCol, 'min-width', '0');
        setImportant(qCol, 'margin-left', 'auto');
        setImportant(qCol, 'margin-right', 'auto');
        setImportant(qCol, 'flex', '0 0 auto');
    }

    function onReady() {
        markLayout();
        inspectAndFix();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', onReady);
    } else {
        onReady();
    }
    window.addEventListener('load', onReady);
    setInterval(function() {
        markLayout();
        inspectAndFix();
    }, 1500); // keep re-applying across SPA navigation / React re-render
})();
