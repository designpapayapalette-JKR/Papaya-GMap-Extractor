// Universal Cross-Browser Polyfill for Chrome, Firefox, Edge, Safari, Brave, Opera, Vivaldi, Arc
(function() {
  if (typeof globalThis.browser === "undefined" && typeof globalThis.chrome !== "undefined") {
    globalThis.browser = globalThis.chrome;
  }
  if (typeof globalThis.chrome === "undefined" && typeof globalThis.browser !== "undefined") {
    globalThis.chrome = globalThis.browser;
  }
})();
