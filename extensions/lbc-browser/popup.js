const logEl = document.getElementById('log');
const show = (r) => { logEl.textContent = r?.log ? r.log.map(l => `${l.status}: ${l.message}`).join('\n') : JSON.stringify(r, null, 1); };
const send = async (action, payload = {}) => { const r = await chrome.runtime.sendMessage({ action, payload }); show(r); return r; };
document.getElementById('run').onclick = () => send('runTask', { text: document.getElementById('task').value });
document.getElementById('stop').onclick = () => send('stopTask');
document.getElementById('read').onclick = async () => { const r = await send('readPage'); if (r?.page) logEl.textContent = r.page.title + '\n' + r.page.url + '\n\n' + r.page.text.slice(0, 1200); };
document.getElementById('open').onclick = () => send('openTab', { url: 'https://lbchub.site' });
document.getElementById('grant').onclick = async () => {
  const ok = await chrome.permissions.request({ origins: ['https://*/*', 'http://*/*'] });
  logEl.textContent = ok ? 'Page access granted — agent can click/type/read on sites you approve.' : 'Not granted. Agent can still open/search tabs.';
};
send('taskStatus');

document.getElementById('side').onclick=async()=>{const w=await chrome.windows.getCurrent();await chrome.sidePanel.open({windowId:w.id});};
