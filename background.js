var DEBUG = false;

var MAX_PRIMARY_DIMENSION = 15000 * 2;
var MAX_SECONDARY_DIMENSION = 4000 * 2;
var MAX_AREA = MAX_PRIMARY_DIMENSION * MAX_SECONDARY_DIMENSION;

chrome.runtime.onMessage.addListener(function(request, sender, sendResponse) {
    if (request.action === 'startCapture') {
        startCapture(request.tabId);
        sendResponse({ok: true});
    } else if (request.action === 'getCapture') {
        getCaptureData(request.id, sendResponse);
        return true;
    }
});

chrome.runtime.onInstalled.addListener(function() {
    chrome.contextMenus.create({
        id: 'captureFullPage',
        title: 'Capturar pagina inteira',
        contexts: ['page']
    });
});

chrome.contextMenus.onClicked.addListener(function(info, tab) {
    if (info.menuItemId === 'captureFullPage') {
        startCapture(tab.id);
    }
});

chrome.runtime.onConnect.addListener(function(port) {
    if (port.name === 'captureProgress') {
        port.onMessage.addListener(function(msg) {
            if (msg.action === 'startCapture') {
                startCapture(msg.tabId, port);
            }
        });
        port.onDisconnect.addListener(function() {
            // popup fechado, continuar captura sem progresso
        });
    }
});

function startCapture(tabId, port) {
    var sessionId = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
    var sourceUrl = '';
    var screenshots = [];

    chrome.tabs.get(tabId, function(tab) {
        sourceUrl = tab.url || '';
        injectAndCapture(tabId, sessionId, sourceUrl, screenshots, port);
    });
}

function sendPortMessage(port, msg) {
    if (port) {
        try { port.postMessage(msg); } catch(e) {}
    }
}

function injectAndCapture(tabId, sessionId, sourceUrl, screenshots, port) {
    chrome.tabs.executeScript(tabId, {file: 'page.js'}, function() {
        if (chrome.runtime.lastError) {
            DEBUG && console.log('[FPS] inject error:', chrome.runtime.lastError.message);
            sendPortMessage(port, {type: 'error', error: 'Erro ao injetar script: ' + chrome.runtime.lastError.message});
            return;
        }

        chrome.tabs.sendMessage(tabId, {action: 'hideScrollbars'});

        chrome.tabs.sendMessage(tabId, {action: 'getDimensions'}, function(dims) {
            if (!dims) {
                sendPortMessage(port, {type: 'error', error: 'Nao foi possivel obter as dimensoes da pagina.'});
                return;
            }

            chrome.tabs.get(tabId, function(tab) {
                var windowId = tab.windowId;
                DEBUG && console.log('[FPS] windowId:', windowId, 'dims:', dims.fullWidth, 'x', dims.fullHeight, 'viewport:', dims.windowWidth, 'x', dims.windowHeight);

                var scrollPad = 200;
                var yDelta = dims.windowHeight - (dims.windowHeight > scrollPad ? scrollPad : 0);
                var xDelta = dims.windowWidth;
                var fullWidth = dims.fullWidth;
                var fullHeight = dims.fullHeight;

                if (fullWidth <= xDelta + 1) fullWidth = xDelta;

                var arrangements = [];
                var yPos = fullHeight - dims.windowHeight;
                while (yPos > -yDelta) {
                    var xPos = 0;
                    while (xPos < fullWidth) {
                        arrangements.push([xPos, Math.max(0, yPos)]);
                        xPos += xDelta;
                    }
                    yPos -= yDelta;
                }

                DEBUG && console.log('[FPS] arrangements:', arrangements.length, 'total height:', fullHeight);

                var total = arrangements.length;
                var captured = 0;

                function nextCapture() {
                    if (!arrangements.length) {
                        DEBUG && console.log('[FPS] all done, screenshots captured:', screenshots.length);
                        chrome.tabs.sendMessage(tabId, {action: 'scrollTo', x: dims.scrollX, y: dims.scrollY});
                        chrome.tabs.sendMessage(tabId, {action: 'showScrollbars'});
                        finalizeCapture(sessionId, screenshots, sourceUrl, port);
                        return;
                    }

                    var pos = arrangements[0];
                    var x = pos[0], y = pos[1];

                    chrome.tabs.sendMessage(tabId, {action: 'scrollTo', x: x, y: y}, function(result) {
                        setTimeout(function() {
                            chrome.tabs.captureVisibleTab(windowId, {format: 'png'}, function(dataURI) {
                                if (!dataURI) {
                                    DEBUG && console.log('[FPS] capture FAILED, retrying', x, y);
                                    setTimeout(nextCapture, 1500);
                                    return;
                                }

                                arrangements.shift();
                                captured++;
                                sendPortMessage(port, {type: 'progress', current: captured, total: total});
                                DEBUG && console.log('[FPS] captured', captured, '/', total, 'pos:', x, y);

                                var image = new Image();
                                image.onload = function() {
                                    var data = {
                                        x: x,
                                        y: y,
                                        complete: captured / total,
                                        windowWidth: dims.windowWidth,
                                        totalWidth: fullWidth,
                                        totalHeight: fullHeight,
                                        devicePixelRatio: dims.devicePixelRatio,
                                        image: {width: image.width, height: image.height}
                                    };

                                    if (data.windowWidth !== image.width) {
                                        var scale = image.width / data.windowWidth;
                                        data.x *= scale;
                                        data.y *= scale;
                                        data.totalWidth *= scale;
                                        data.totalHeight *= scale;
                                    }

                                    if (!screenshots.length) {
                                        Array.prototype.push.apply(screenshots, initScreenshots(data.totalWidth, data.totalHeight));
                                        DEBUG && console.log('[FPS] initialized', screenshots.length, 'canvas(es)');
                                    }

                                    filterScreenshots(data.x, data.y, image.width, image.height, screenshots)
                                        .forEach(function(s) {
                                            s.ctx.drawImage(image, data.x - s.left, data.y - s.top);
                                        });

                                    nextCapture();
                                };
                                image.onerror = function() {
                                    DEBUG && console.log('[FPS] image decode error, skipping');
                                    nextCapture();
                                };
                                image.src = dataURI;
                            });
                        }, 300);
                    });
                }

                nextCapture();
            });
        });
    });
}

function initScreenshots(totalWidth, totalHeight) {
    var badSize = (totalHeight > MAX_PRIMARY_DIMENSION || totalWidth > MAX_PRIMARY_DIMENSION || totalHeight * totalWidth > MAX_AREA);
    var biggerWidth = totalWidth > totalHeight;
    var maxWidth = !badSize ? totalWidth : (biggerWidth ? MAX_PRIMARY_DIMENSION : MAX_SECONDARY_DIMENSION);
    var maxHeight = !badSize ? totalHeight : (biggerWidth ? MAX_SECONDARY_DIMENSION : MAX_PRIMARY_DIMENSION);
    var numCols = Math.ceil(totalWidth / maxWidth);
    var numRows = Math.ceil(totalHeight / maxHeight);
    var result = [];

    for (var row = 0; row < numRows; row++) {
        for (var col = 0; col < numCols; col++) {
            var canvas = document.createElement('canvas');
            canvas.width = (col === numCols - 1 ? totalWidth % maxWidth || maxWidth : maxWidth);
            canvas.height = (row === numRows - 1 ? totalHeight % maxHeight || maxHeight : maxHeight);
            result.push({
                canvas: canvas,
                ctx: canvas.getContext('2d'),
                left: col * maxWidth,
                top: row * maxHeight
            });
        }
    }
    return result;
}

function filterScreenshots(imgLeft, imgTop, imgWidth, imgHeight, screenshots) {
    var imgRight = imgLeft + imgWidth;
    var imgBottom = imgTop + imgHeight;
    return screenshots.filter(function(s) {
        return (imgLeft < s.left + s.canvas.width && imgRight > s.left && imgTop < s.top + s.canvas.height && imgBottom > s.top);
    });
}

function finalizeCapture(sessionId, screenshots, sourceUrl, port) {
    if (!screenshots.length) {
        sendPortMessage(port, {type: 'error', error: 'Nenhuma captura foi obtida.'});
        return;
    }

    var captures = screenshots.map(function(s) {
        return { dataUrl: s.canvas.toDataURL(), width: s.canvas.width, height: s.canvas.height };
    });

    saveCaptureData(sessionId, {
        captures: captures,
        sourceUrl: sourceUrl,
        timestamp: Date.now()
    }).then(function() {
        sendPortMessage(port, {type: 'complete'});
        chrome.tabs.create({ url: chrome.runtime.getURL('capture.html?id=' + sessionId) });
    });
}

function saveCaptureData(id, data) {
    return new Promise(function(resolve, reject) {
        var request = indexedDB.open('FullPageCaptures', 1);
        request.onupgradeneeded = function(e) {
            var db = e.target.result;
            if (!db.objectStoreNames.contains('captures')) db.createObjectStore('captures', {keyPath: 'id'});
        };
        request.onsuccess = function(e) {
            var db = e.target.result;
            var tx = db.transaction('captures', 'readwrite');
            var store = tx.objectStore('captures');
            store.put({id: id, data: data});
            tx.oncomplete = function() { db.close(); resolve(); };
            tx.onerror = function(e) { db.close(); reject(e.target.error); };
        };
        request.onerror = function(e) { reject(e.target.error); };
    });
}

function getCaptureData(id, callback) {
    var request = indexedDB.open('FullPageCaptures', 1);
    request.onsuccess = function(e) {
        var db = e.target.result;
        var tx = db.transaction('captures', 'readonly');
        var store = tx.objectStore('captures');
        var get = store.get(id);
        get.onsuccess = function() { db.close(); callback(get.result ? get.result.data : null); };
        get.onerror = function() { db.close(); callback(null); };
    };
    request.onerror = function() { callback(null); };
}
