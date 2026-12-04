/**
 * Finds the Home Assistant Lovelace root in the active page.
 *
 * @returns {HTMLElement|null}
 */
const findDashboardRoot = () => {
  const find = (root) => {
    if (!root?.querySelectorAll) {
      return null;
    }
    for (const element of root.querySelectorAll("*")) {
      if (element.localName === "hui-root") {
        return element;
      }
      if (element.shadowRoot) {
        const found = find(element.shadowRoot);
        if (found) {
          return found;
        }
      }
    }
    return null;
  };
  return find(document);
};

/**
 * Creates a script for in-page Lovelace navigation.
 *
 * @param {number|string} target - Direction to navigate, or 'default' for the first view.
 * @returns {string} A script that navigates the active page without reloading it.
 */
const createDashboardNavigationScript = (target) => {
  const targetIndex = target === "default" ? "0" : `(currentIndex + (${target}) + views.length) % views.length`;
  return `(() => {
    const findDashboardRoot = ${findDashboardRoot.toString()};
    const root = findDashboardRoot();
    const views = root?.lovelace?.config?.views;
    const currentIndex = Number(root?._curView);
    if (!Array.isArray(views) || views.length <= 1 || !Number.isInteger(currentIndex) || currentIndex < 0 || currentIndex >= views.length) {
      return false;
    }
    const nextIndex = ${targetIndex};
    if (nextIndex === currentIndex) {
      return "unchanged";
    }
    const currentPath = views[currentIndex]?.path || String(currentIndex);
    const nextPath = views[nextIndex]?.path || String(nextIndex);
    const pathname = window.location.pathname.replace(/\\/+$/, "");
    const suffix = "/" + encodeURIComponent(currentPath);
    const basePath = pathname.endsWith(suffix) ? pathname.slice(0, -suffix.length) : pathname;
    const target = new URL(window.location.href);
    target.pathname = (basePath + "/" + encodeURIComponent(nextPath)).replace(/\\/{2,}/g, "/");
    if (typeof root.hass?.navigate === "function") {
      try {
        root.hass.navigate(target.pathname + target.search + target.hash);
        return true;
      } catch {}
    }
    window.history.pushState(null, "", target.href);
    window.dispatchEvent(new Event("location-changed"));
    return true;
  })()`;
};

/**
 * Initializes the Home Assistant button for returning to the default dashboard view.
 *
 * @param {Object} options - The integration dependencies.
 * @returns {void}
 */
const initDefaultDashboardButton = ({ integration, disabled, publishConfig, removeConfig, hardware, events }) => {
  const root = `${integration.root}/page_default`;
  const config = {
    name: "Default Dashboard",
    unique_id: `${integration.node}_page_default`,
    command_topic: `${root}/execute`,
    icon: "mdi:home",
    device: integration.device,
  };
  if (disabled) {
    removeConfig("button", config, true);
    return;
  }
  publishConfig("button", config, true)
    .on("message", (topic) => {
      if (topic === config.command_topic) {
        console.verbose("Navigating to default dashboard view...");
        hardware.setDisplayStatus("ON", () => {
          events.emit("defaultView");
        });
      }
    })
    .subscribe(config.command_topic);
};

/**
 * Registers the dashboard navigation event handlers.
 *
 * @param {EventEmitter} events - The global event emitter.
 * @param {Object} handlers - The dashboard navigation handlers.
 * @returns {void}
 */
const registerDashboardEvents = (events, { previous, next, default: defaultDashboard }) => {
  events.on("previousView", previous);
  events.on("nextView", next);
  events.on("defaultView", defaultDashboard);
};

module.exports = {
  createDashboardNavigationScript,
  findDashboardRoot,
  initDefaultDashboardButton,
  registerDashboardEvents,
};