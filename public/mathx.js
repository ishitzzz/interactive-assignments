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
      if (x.nodeValue && x.nodeValue.indexOf('\\n') >= 0) x.nodeValue = x.nodeValue.replace(/\\r\\n|\\n/g, '\n');
      // A real newline in a text node is invisible in HTML: turn it into a break so the text a
      // generator wrote as separate lines stays separate lines on the page.
      // Whitespace-only nodes are the layout's own newlines between tags. Turning those into <br>
      // adds breaks nobody wrote and extra grid items, which stacks a two-column page into one.
      // A dollar sign in front of a digit is money, not maths. "$100 and Bob has $100" otherwise
      // pairs into one maths span and the page reads "Alice has 100andBobhas100". Each currency
      // dollar gets its own text node, so no opening dollar can find a closing one in the same node.
      if (x.nodeValue && /\$(?=\d)/.test(x.nodeValue) && x.parentNode) {
        var bits = x.nodeValue.split(/(\$)(?=\d)/);
        var f2 = document.createDocumentFragment();
        for (var b2 = 0; b2 < bits.length; b2++) {
          if (!bits[b2]) continue;
          if (bits[b2] === '$') { var sp2 = document.createElement('span'); sp2.className = 'nomath'; sp2.textContent = '$'; f2.appendChild(sp2); }
          else f2.appendChild(document.createTextNode(bits[b2]));
        }
        x.parentNode.replaceChild(f2, x);
        continue;
      }
      if (x.nodeValue && x.nodeValue.trim() && x.nodeValue.indexOf('\n') >= 0) {
        var parts = x.nodeValue.split('\n'), frag = document.createDocumentFragment();
        for (var k = 0; k < parts.length; k++) {
          if (k) frag.appendChild(document.createElement('br'));
          if (parts[k]) frag.appendChild(document.createTextNode(parts[k]));
        }
        x.parentNode.replaceChild(frag, x);
      }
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
        ignoredClasses: ['katex', 'nomath']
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
