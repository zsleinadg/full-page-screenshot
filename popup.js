const label = document.querySelector("p");
const port = chrome.runtime.connect({name:"progress"});
port.onMessage.addListener(({done,total,error}) => {
  if (error) {
    label.textContent = error;
    window.close();
    return;
  }
  const percent = Math.round(done*100/total);
  label.textContent = "Capturando " + done + " de " + total;
  document.querySelector("progress").value = percent;
  document.querySelector("output").value = percent + "%";
  if (done === total) window.close();
});
port.onDisconnect.addListener(() => {
  void chrome.runtime.lastError;
  label.textContent = "Conexão encerrada. Tente novamente.";
});
