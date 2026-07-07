if (!window.__fpsLoaded) {
    window.__fpsLoaded = true;

    chrome.runtime.onMessage.addListener(function(msg, sender, sendResponse) {
        if (msg.action === 'getDimensions') {
            var body = document.body;
            var widths = [
                document.documentElement.clientWidth,
                body ? body.scrollWidth : 0,
                document.documentElement.scrollWidth,
                body ? body.offsetWidth : 0,
                document.documentElement.offsetWidth
            ];
            var heights = [
                document.documentElement.clientHeight,
                body ? body.scrollHeight : 0,
                document.documentElement.scrollHeight,
                body ? body.offsetHeight : 0,
                document.documentElement.offsetHeight
            ];
            sendResponse({
                fullWidth: Math.max.apply(Math, widths.filter(function(x) { return x; })),
                fullHeight: Math.max.apply(Math, heights.filter(function(x) { return x; })),
                windowWidth: window.innerWidth,
                windowHeight: window.innerHeight,
                devicePixelRatio: window.devicePixelRatio,
                scrollX: window.scrollX,
                scrollY: window.scrollY
            });
            return true;

        } else if (msg.action === 'scrollTo') {
            document.documentElement.style.overflow = 'auto';
            if (document.body) document.body.style.overflow = 'auto';
            document.documentElement.scrollTop = msg.y;
            if (document.body) document.body.scrollTop = msg.y;
            window.scrollTo(msg.x, msg.y);
            sendResponse({scrollX: window.scrollX, scrollY: window.scrollY});
            return true;

        } else if (msg.action === 'hideScrollbars') {
            var style = document.createElement('style');
            style.id = '__fpsScrollHide';
            style.textContent = 'html { overflow: auto !important; } body { overflow: auto !important; } ::-webkit-scrollbar { display: none !important; }';
            document.head.appendChild(style);
            sendResponse({ok: true});
            return true;

        } else if (msg.action === 'showScrollbars') {
            var el = document.getElementById('__fpsScrollHide');
            if (el) el.remove();
            sendResponse({ok: true});
            return true;
        }
    });
}
