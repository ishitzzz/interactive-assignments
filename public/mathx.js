// One maths renderer for every surface that shows a stem, an option or an explanation.
// Repairs doubled backslashes stored by older lessons, then renders $ $, $$ $$, \( \) and \[ \].
(function () {
  function fixText(root) {
    if (!root || !document.createTreeWalker) return;
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null), n, nodes = [];
    while ((n = w.nextNode())) nodes.push(n);
    for (var i = 0; i < nodes.length; i++) {
      var x = nodes[i], pe = x.parentElement;
      if (pe && pe.closest && pe.closest('.katex,script,style,textarea')) continue;
      if (x.nodeValue && x.nodeValue.indexOf('\\\\') >= 0) x.nodeValue = x.nodeValue.replace(/\\\\/g, '\\').replace(/\\\$/g, '\$');
    }
  }
  function render(root) {
    if (!window.renderMathInElement || !root) return;
    try {
      fixText(root);
      window.renderMathInElement(root, {
        delimiters: [
          { left: '$$', right: '$$', display: true },
          { left: '\\[', right: '\\]', display: true },
          { left: '\\(', right: '\\)', display: false },
          { left: '$', right: '$', display: false }
        ],
        throwOnError: false,
        ignoredClasses: ['katex']
      });
    } catch (e) {}
  }
  window.iaMath = { render: render };
  function boot() {
    render(document.body);
    var t = null;
    new MutationObserver(function () { if (t) return; t = setTimeout(function () { t = null; render(document.body); }, 120); })
      .observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', boot); else boot();
})();
