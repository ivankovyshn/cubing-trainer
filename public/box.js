// A place in the browser where things stay under their names, however many there are.

export function openBox(name) {
  const open = () =>
    new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => request.result.createObjectStore('things');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  let opening = open();

  const once = async (mode, act) => {
    const transaction = (await opening).transaction('things', mode);
    const request = act(transaction.objectStore('things'));
    await new Promise((resolve, reject) => {
      transaction.oncomplete = resolve;
      transaction.onerror = transaction.onabort = () => reject(transaction.error);
    });
    return request.result;
  };
  const run = (mode, act) =>
    once(mode, act).catch(() => {
      opening = open(); // a phone closes it when the page has been in the background for long
      return once(mode, act);
    });
  return {
    get: (key) => run('readonly', (things) => things.get(key)),
    put: (key, thing) => run('readwrite', (things) => things.put(thing, key)),
    drop: (key) => run('readwrite', (things) => things.delete(key)),
    // Everything whose name begins the same way
    all: (start) => run('readonly', (things) => things.getAll(IDBKeyRange.bound(start, `${start}\uffff`))),
  };
}
