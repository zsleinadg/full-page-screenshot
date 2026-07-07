chrome.tabs.query({active: true, currentWindow: true}, function(tabs) {
    var tab = tabs[0];
    chrome.runtime.sendMessage({action: 'startCapture', tabId: tab.id});
    window.close();
});
