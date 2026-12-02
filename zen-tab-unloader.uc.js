// ==UserScript==
// @name            Zen Tab Unloader
// @description     Keyboard shortcuts to manually unload (discard) tabs via gBrowser.discardBrowser.
// @include         main
// ==/UserScript==

(function zenTabUnloader() {
  "use strict";

  const LOG_TAG = "[zen-tab-unloader]";
  const PREF_ROOT = "mod.zen-tab-unloader.";

  // In-code defaults: Zen/Sine only writes a pref once the user touches it,
  // so every read must fall back to these.
  const DEFAULTS = {
    shortcut_unload: "Alt+Shift+U",
    enable_unload_others: true,
    shortcut_unload_others: "Alt+Shift+O",
    others_current_space_only: false,
    skip_playing_media: false,
    fade_unloaded: true,
    debug: false,
  };

  // ---------------------------------------------------------------- prefs --

  function getPref(name) {
    const def = DEFAULTS[name];
    const full = PREF_ROOT + name;
    try {
      if (typeof def === "boolean") {
        return Services.prefs.getBoolPref(full, def);
      }
      if (typeof def === "string") {
        return Services.prefs.getStringPref(full, def);
      }
    } catch (e) {
      // Wrong pref type stored; fall through to the default.
    }
    return def;
  }

  function debug(...args) {
    if (getPref("debug")) {
      console.log(LOG_TAG, ...args);
    }
  }

  // ------------------------------------------------------ shortcut parsing --

  const NAMED_CODES = new Map(
    [
      "Space", "Enter", "Tab", "Escape", "Backspace", "Delete", "Insert",
      "Home", "End", "PageUp", "PageDown",
      "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
      "Comma", "Period", "Slash", "Backslash", "Semicolon", "Quote",
      "Minus", "Equal", "BracketLeft", "BracketRight", "Backquote",
    ].map(n => [n.toLowerCase(), n])
  );

  function toCode(raw) {
    if (/^[a-z]$/i.test(raw)) {
      return "Key" + raw.toUpperCase();
    }
    if (/^[0-9]$/.test(raw)) {
      return "Digit" + raw;
    }
    if (/^f([1-9]|1[0-9]|2[0-4])$/i.test(raw)) {
      return raw.toUpperCase();
    }
    return NAMED_CODES.get(raw.toLowerCase()) || null;
  }

  // "Alt+Shift+U", "Accel+Shift+Comma", ... -> {ctrl, alt, shift, meta, accel, code}
  // Letters/digits are matched by physical key (event.code), so the shortcut
  // works regardless of keyboard layout or Option-key dead keys on macOS.
  function parseShortcut(str) {
    if (!str || !str.trim()) {
      return null;
    }
    const spec = { ctrl: false, alt: false, shift: false, meta: false, accel: false, code: null };
    for (const raw of str.split("+").map(s => s.trim()).filter(Boolean)) {
      switch (raw.toLowerCase()) {
        case "accel":
        case "cmdorctrl":
          spec.accel = true;
          break;
        case "ctrl":
        case "control":
          spec.ctrl = true;
          break;
        case "alt":
        case "option":
        case "opt":
          spec.alt = true;
          break;
        case "shift":
          spec.shift = true;
          break;
        case "meta":
        case "cmd":
        case "command":
        case "super":
        case "win":
          spec.meta = true;
          break;
        default: {
          const code = toCode(raw);
          if (!code || spec.code) {
            console.warn(LOG_TAG, `Invalid shortcut "${str}" (problem near "${raw}")`);
            return null;
          }
          spec.code = code;
        }
      }
    }
    if (!spec.code) {
      console.warn(LOG_TAG, `Shortcut "${str}" has no main key`);
      return null;
    }
    // Refuse bare or Shift-only shortcuts: they would hijack normal typing.
    if (!(spec.ctrl || spec.alt || spec.meta || spec.accel)) {
      console.warn(LOG_TAG, `Shortcut "${str}" needs Ctrl/Alt/Meta/Accel; ignoring it`);
      return null;
    }
    return spec;
  }

  const parseCache = new Map();
  function getShortcut(prefName) {
    const str = getPref(prefName);
    if (!parseCache.has(str)) {
      parseCache.set(str, parseShortcut(str));
    }
    return parseCache.get(str);
  }

  const IS_MAC = Services.appinfo.OS === "Darwin";

  function matches(event, spec) {
    if (!spec || event.code !== spec.code) {
      return false;
    }
    const wantCtrl = spec.ctrl || (spec.accel && !IS_MAC);
    const wantMeta = spec.meta || (spec.accel && IS_MAC);
    return (
      event.ctrlKey === wantCtrl &&
      event.metaKey === wantMeta &&
      event.altKey === spec.alt &&
      event.shiftKey === spec.shift
    );
  }

  // ------------------------------------------------------------ tab logic --

  // Zen-specific helpers. These attribute/property names come from Zen's
  // chrome code and are not part of Firefox's documented API, so every use
  // is defensive: if one is missing the check simply passes.

  function isZenPlaceholder(tab) {
    return tab.hasAttribute("zen-empty-tab") || tab.hasAttribute("zen-glance-tab");
  }

  function activeSpaceId() {
    try {
      const ws = window.gZenWorkspaces?.activeWorkspace;
      if (typeof ws === "string") {
        return ws;
      }
      return ws?.uuid ?? null;
    } catch (e) {
      return null;
    }
  }

  // Essentials are shared across spaces, so they count as "in" every space.
  function inActiveSpace(tab) {
    const id = activeSpaceId();
    if (!id) {
      return true; // can't tell -> don't filter
    }
    if (tab.hasAttribute("zen-essential")) {
      return true;
    }
    const tabSpace = tab.getAttribute("zen-workspace-id");
    return !tabSpace || tabSpace === id;
  }

  function isInSplitView(tab) {
    try {
      if (tab.hasAttribute("split-view")) {
        return true;
      }
      return !!gBrowser.splitViewBrowsers?.includes(tab.linkedBrowser);
    } catch (e) {
      return false;
    }
  }

  // A tab may be unloaded when it is a real, loaded, non-selected tab.
  // `linkedPanel` is null for lazy (already unloaded / never restored) tabs.
  function isEligible(tab, { allowSelected = false } = {}) {
    if (!tab || !tab.isConnected || tab.closing) {
      return false;
    }
    if (!allowSelected && (tab === gBrowser.selectedTab || tab.selected)) {
      return false;
    }
    if (!tab.linkedPanel) {
      return false;
    }
    if (isZenPlaceholder(tab) || isInSplitView(tab)) {
      return false;
    }
    if (getPref("skip_playing_media") && tab.hasAttribute("soundplaying")) {
      return false;
    }
    return true;
  }

  function lastAccessed(tab) {
    const v = tab.lastAccessed ?? tab._lastAccessed ?? 0;
    return Number.isFinite(v) ? v : 0;
  }

  // Previously active tab = most recently accessed OTHER tab that is still
  // loaded. Unloaded tabs are never picked, so spamming the shortcut never
  // wakes a tab we just unloaded. Returns null when nothing is left.
  function pickPreviousTab(current) {
    return (
      gBrowser.visibleTabs
        .filter(
          t =>
            t !== current &&
            t.isConnected &&
            !t.closing &&
            !!t.linkedPanel &&
            !isZenPlaceholder(t) &&
            inActiveSpace(t)
        )
        .sort((a, b) => lastAccessed(b) - lastAccessed(a))[0] ?? null
    );
  }

  // Zen's blank state: no real tab selected, empty page, address bar focused.
  // Prefers the space's own placeholder tab (zen-empty-tab); falls back to
  // Zen's selectEmptyTab() if it exists in this build.
  async function showEmptyState() {
    const id = activeSpaceId();
    const placeholder = Array.from(gBrowser.tabs).find(
      t =>
        t.hasAttribute("zen-empty-tab") &&
        t.isConnected &&
        !t.closing &&
        (!id || !t.getAttribute("zen-workspace-id") || t.getAttribute("zen-workspace-id") === id)
    );
    if (placeholder) {
      gBrowser.selectedTab = placeholder;
    } else if (typeof window.gZenWorkspaces?.selectEmptyTab === "function") {
      try {
        await window.gZenWorkspaces.selectEmptyTab();
      } catch (e) {
        console.warn(LOG_TAG, "selectEmptyTab failed", e);
        return false;
      }
    } else {
      return false;
    }
    try {
      window.gURLBar?.focus();
    } catch (e) {
      // cosmetic only
    }
    return true;
  }

  function waitUntilDeselected(tab, timeoutMs = 1500) {
    if (!tab.selected) {
      return Promise.resolve(true);
    }
    return new Promise(resolve => {
      let finished = false;
      const container = gBrowser.tabContainer;
      const finish = value => {
        if (finished) {
          return;
        }
        finished = true;
        container.removeEventListener("TabSelect", onSelect);
        clearTimeout(timer);
        resolve(value);
      };
      const onSelect = () => {
        if (!tab.selected) {
          finish(true);
        }
      };
      const timer = setTimeout(() => finish(!tab.selected), timeoutMs);
      container.addEventListener("TabSelect", onSelect);
    });
  }

  async function discardTab(tab) {
    try {
      // Flush the latest session data first (documented as safe even if the
      // discard is then refused).
      if (typeof gBrowser.prepareDiscardBrowser === "function") {
        await gBrowser.prepareDiscardBrowser(tab);
      }
    } catch (e) {
      console.warn(LOG_TAG, "prepareDiscardBrowser failed", e);
    }
    // State may have changed during the await; re-check before discarding.
    if (!tab.isConnected || tab.closing || tab.selected || !tab.linkedPanel) {
      return false;
    }
    return (
      gBrowser.discardBrowser(tab, {
        forceDiscard: false, // never dismiss dialogs / beforeunload prompts
        renderDiscarded: getPref("fade_unloaded"),
        skipOnClose: true,
      }) === true
    );
  }

  let busy = false;

  async function unloadCurrentTab() {
    const current = gBrowser.selectedTab;
    if (!isEligible(current, { allowSelected: true })) {
      debug("current tab is not eligible for unloading");
      return;
    }
    const previous = pickPreviousTab(current);
    if (previous) {
      gBrowser.selectedTab = previous;
    } else if (!(await showEmptyState())) {
      debug("no loaded tab and no empty state available; leaving the tab alone");
      return;
    }
    if (!(await waitUntilDeselected(current))) {
      console.warn(LOG_TAG, "tab switch did not complete; not unloading");
      return;
    }
    const ok = await discardTab(current);
    debug(ok ? "unloaded current tab" : "browser refused to unload the tab");
  }

  async function unloadOtherTabs() {
    if (!getPref("enable_unload_others")) {
      return;
    }
    const spaceOnly = getPref("others_current_space_only");
    const all = gBrowser.openTabs ?? gBrowser.tabs;
    const targets = Array.from(all).filter(
      t => isEligible(t) && (!spaceOnly || inActiveSpace(t))
    );

    let count = 0;
    for (const tab of targets) {
      // isEligible() re-checks "not selected" for each tab at discard time.
      if (isEligible(tab) && (await discardTab(tab))) {
        count++;
      }
    }
    debug(`unloaded ${count} of ${targets.length} candidate tab(s)`);
  }

  async function run(action) {
    if (busy) {
      return;
    }
    busy = true;
    try {
      await action();
    } catch (err) {
      console.error(LOG_TAG, err);
    } finally {
      busy = false;
    }
  }

  // ------------------------------------------------------------- wiring --

  function onKeyDown(event) {
    if (event.repeat || event.isComposing) {
      return;
    }
    let action = null;
    if (matches(event, getShortcut("shortcut_unload"))) {
      action = unloadCurrentTab;
    } else if (
      getPref("enable_unload_others") &&
      matches(event, getShortcut("shortcut_unload_others"))
    ) {
      action = unloadOtherTabs;
    }
    if (!action) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    run(action);
  }

  function destroy() {
    window.removeEventListener("keydown", onKeyDown, true);
    if (window.__zenTabUnloader?.destroy === destroy) {
      delete window.__zenTabUnloader;
    }
  }

  // Re-running the script (mod update, hot reload) must not stack listeners.
  window.__zenTabUnloader?.destroy();
  window.__zenTabUnloader = { destroy };

  window.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("unload", destroy, { once: true });
  // Sine calls this when the mod is disabled, so no restart is needed.
  if (typeof window.addUnloadListener === "function") {
    window.addUnloadListener(destroy);
  }

  debug("loaded");
})();
