window.Testosaurus = window.Testosaurus || { q: [] };
window.Testosaurus.init = function (o) { this.q.push(o); };
(() => {
  var token = new URLSearchParams(window.location.search).get('token');
  if (!token) {
    document.getElementById('token-hint').hidden = false;
    return;
  }
  window.Testosaurus.init({ endpoint: window.location.origin, apiKey: token });
})();
