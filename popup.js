var statusText = document.getElementById('status-text');
var progressFill = document.getElementById('progress-fill');
var progressLabel = document.getElementById('progress-label');

var port = chrome.runtime.connect({name: 'captureProgress'});

chrome.tabs.query({active: true, currentWindow: true}, function(tabs) {
    port.postMessage({action: 'startCapture', tabId: tabs[0].id});
});

port.onMessage.addListener(function(msg) {
    if (msg.type === 'progress') {
        var pct = Math.round((msg.current / msg.total) * 100);
        statusText.textContent = 'Capturando ' + msg.current + ' de ' + msg.total;
        progressFill.style.width = pct + '%';
        progressLabel.textContent = pct + '%';
    } else if (msg.type === 'complete') {
        statusText.textContent = 'Captura concluida!';
        statusText.className = 'success';
        progressFill.style.width = '100%';
        progressLabel.textContent = '100%';
        setTimeout(function() { window.close(); }, 1500);
    } else if (msg.type === 'error') {
        statusText.textContent = 'Erro: ' + msg.error;
        statusText.className = 'error';
    }
});
