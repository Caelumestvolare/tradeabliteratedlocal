// Python runs in a worker: no access to the page, its token or decrypted chats.
importScripts('https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js');
const ready = loadPyodide({ indexURL: 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/' });
onmessage = async ({ data }) => {
  let out = '';
  try {
    const py = await ready;
    py.setStdout({ batched: s => out += s + '\n' });
    py.setStderr({ batched: s => out += s + '\n' });
    const r = await py.runPythonAsync(data);
    if (r !== undefined) out += String(r);
  } catch (e) { out += e.message; }
  postMessage(out || '(no output)');
};
