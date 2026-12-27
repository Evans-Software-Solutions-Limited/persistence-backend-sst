const f = () => p;
const p = new Proxy(f, {
  get: (t, k) =>
    k === "__any"
      ? 1
      : k === "__esModule"
        ? true
        : k === "default"
          ? p
          : k === Symbol.toPrimitive
            ? () => ""
            : k === "then" ||
                k === "prototype" ||
                k === "getDerivedStateFromProps" ||
                k === "$$typeof" ||
                k === "contextType" ||
                k === "defaultProps" ||
                k === "childContextTypes"
              ? undefined
              : p,
  apply: (t, s, a) =>
    a[0] && typeof a[0] === "object" && "children" in a[0] ? a[0].children : p,
});
module.exports = p;
