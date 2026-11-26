// Copy buttons for command blocks; the page works without this script.
for (const code of document.querySelectorAll('.code code')) {
  const button = Object.assign(document.createElement('button'), { className: 'copy', type: 'button', textContent: 'Copy' });
  button.addEventListener('click', async () => {
    const commands = code.innerText.split('\n').filter((line) => !line.startsWith('#')).join('\n').replace(/\n{2,}/g, '\n').trim();
    try { await navigator.clipboard.writeText(commands); button.textContent = 'Copied'; }
    catch { button.textContent = 'Select and copy'; }
    setTimeout(() => { button.textContent = 'Copy'; }, 1600);
  });
  code.parentElement.before(button);
}
