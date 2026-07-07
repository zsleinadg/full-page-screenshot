var sessionId = new URLSearchParams(location.search).get('id');
var captureData = null;

chrome.runtime.sendMessage({action: 'getCapture', id: sessionId}, function(data) {
    if (!data || !data.captures || !data.captures.length) {
        document.getElementById('loading-msg').textContent = 'Erro: captura nao encontrada.';
        return;
    }
    captureData = data;
    displayCapture(data);
});


function displayCapture(data) {
    var img = document.getElementById('preview-img');
    var loading = document.getElementById('loading-msg');
    var multiInfo = document.getElementById('multi-info');

    if (data.sourceUrl) {
        document.getElementById('page-info').textContent = data.sourceUrl;
    }

    if (data.captures.length === 1) {
        img.src = data.captures[0].dataUrl;
        img.style.display = 'inline';
        loading.style.display = 'none';
    } else {
        multiInfo.style.display = 'block';
        multiInfo.textContent = 'Pagina dividida em ' + data.captures.length + ' partes.';

        compositeCaptures(data.captures, function(compositeDataUrl) {
            img.src = compositeDataUrl;
            img.style.display = 'inline';
            loading.style.display = 'none';
        });
    }
}


function compositeCaptures(captures, callback) {
    var totalWidth = 0;
    var totalHeight = 0;
    var gridCols = 0;
    var gridRows = 0;

    var broken = false;
    for (var i = 0; i < captures.length; i++) {
        totalWidth = Math.max(totalWidth, captures[i].width);
        totalHeight += captures[i].height;
        if (captures[i].width > 16384 || captures[i].height > 16384) broken = true;
    }
    if (totalHeight > 32768 || totalWidth > 32768) broken = true;

    if (broken || captures.length > 10) {
        callback(captures[0].dataUrl);
        return;
    }

    var canvas = document.createElement('canvas');
    canvas.width = totalWidth;
    canvas.height = totalHeight;
    var ctx = canvas.getContext('2d');

    var yOffset = 0;
    var loaded = 0;

    for (var j = 0; j < captures.length; j++) {
        (function(index, offset) {
            var img = new Image();
            img.onload = function() {
                ctx.drawImage(img, 0, offset);
                loaded++;
                if (loaded === captures.length) {
                    callback(canvas.toDataURL());
                }
            };
            img.onerror = function() {
                loaded++;
                if (loaded === captures.length) {
                    callback(canvas.toDataURL());
                }
            };
            img.src = captures[index].dataUrl;
        })(j, yOffset);
        yOffset += captures[j].height;
    }
}


function exportToPDF(dataUrl, width, height, filename) {
    var format = width > height ? 'l' : 'p';
    var pdf = new jspdf.jsPDF({orientation: format, unit: 'pt'});
    var pageW = pdf.internal.pageSize.getWidth();
    var pageH = pdf.internal.pageSize.getHeight();
    var scale = pageW / width;
    var scaledH = height * scale;

    if (scaledH <= pageH) {
        pdf.addImage(dataUrl, 'JPEG', 0, 0, pageW, scaledH);
    } else {
        var canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        var ctx = canvas.getContext('2d');
        var img = new Image();
        img.onload = function() {
            ctx.drawImage(img, 0, 0);
            var sliceH = pageH / scale;
            var pages = Math.ceil(height / sliceH);
            for (var i = 0; i < pages; i++) {
                if (i > 0) pdf.addPage();
                var sy = Math.round(i * sliceH);
                var sh = Math.round(Math.min(sliceH, height - sy));
                var sliceCanvas = document.createElement('canvas');
                sliceCanvas.width = width;
                sliceCanvas.height = sh;
                var sliceCtx = sliceCanvas.getContext('2d');
                sliceCtx.drawImage(canvas, 0, sy, width, sh, 0, 0, width, sh);
                pdf.addImage(sliceCanvas.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, pageW, sh * scale);
            }
            pdf.save(filename.replace(/\.[^.]+$/, '.pdf'));
        };
        img.src = dataUrl;
        return;
    }
    pdf.save(filename.replace(/\.[^.]+$/, '.pdf'));
}

document.getElementById('btn-download').addEventListener('click', function() {
    if (!captureData) return;

    var format = document.getElementById('select-format').value;
    var img = document.getElementById('preview-img');
    var url = img.src;

    var sourceName = captureData.sourceUrl
        ? captureData.sourceUrl.replace(/^https?:\/\//, '').replace(/[^a-z0-9]+/gi, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')
        : 'page';

    var filename = 'screencapture-' + sourceName + '-' + Date.now() + '.' + format;

    if (format === 'pdf') {
        exportToPDF(url, img.naturalWidth, img.naturalHeight, filename);
        return;
    }

    if (format === 'jpeg') {
        var c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        var ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);
        url = c.toDataURL('image/jpeg', 0.92);
    }

    chrome.downloads.download({
        url: url,
        filename: filename,
        saveAs: true
    });
});
